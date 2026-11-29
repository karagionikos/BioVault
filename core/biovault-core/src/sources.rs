//! The source clients (docs/06 § The sources): PubMed, Europe PMC, OpenAlex, Crossref and
//! Unpaywall. Each submodule builds its requests and turns the answers into `Record`s; `Sources`
//! sends them politely (rate-limited per source, retried with backoff, cached in `api_cache`) and
//! runs the merged search of F-01 and the full lookup made on save.

mod crossref;
mod europepmc;
mod openalex;
mod pubmed;
mod unpaywall;

use std::{
    collections::BTreeMap,
    path::Path,
    sync::{Mutex, PoisonError, mpsc},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;

use crate::{Result, db, identity, labels::Labels};

/// Where a record came from. The order is the order of preference when records are combined
/// (src/identity.rs): PubMed first, so its MeSH terms and publication types win (docs/06).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Source {
    PubMed,
    EuropePmc,
    OpenAlex,
    Crossref,
    Unpaywall,
}

impl Source {
    pub const ALL: [Source; 5] = [
        Source::PubMed,
        Source::EuropePmc,
        Source::OpenAlex,
        Source::Crossref,
        Source::Unpaywall,
    ];
    /// The sources a search queries (F-01). Crossref and Unpaywall are only looked up.
    pub const SEARCH: [Source; 3] = [Source::PubMed, Source::EuropePmc, Source::OpenAlex];

    pub fn name(self) -> &'static str {
        match self {
            Source::PubMed => "PubMed",
            Source::EuropePmc => "Europe PMC",
            Source::OpenAlex => "OpenAlex",
            Source::Crossref => "Crossref",
            Source::Unpaywall => "Unpaywall",
        }
    }
}

/// One paper as a source describes it, or as several sources do once merged. The fields are the
/// paper's columns (docs/03), plus the signals its labels are derived from.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Record {
    /// The sources that returned it, in `Source` order.
    pub sources: Vec<Source>,
    pub doi: Option<String>,
    pub pmid: Option<String>,
    pub pmcid: Option<String>,
    pub openalex_id: Option<String>,
    pub title: String,
    pub r#abstract: String,
    pub authors: Vec<Author>,
    pub journal: Option<String>,
    pub year: Option<i32>,
    pub pub_date: Option<String>,
    /// Raw publication types: PubMed's, else Europe PMC's, else OpenAlex's type.
    pub pub_types: Vec<String>,
    pub mesh_terms: Vec<Mesh>,
    pub openalex_topics: Vec<Topic>,
    /// OpenAlex IDs of the works it cites.
    pub referenced_works: Vec<String>,
    /// ClinicalTrials.gov numbers (NCT…) found in its metadata.
    pub trial_ids: Vec<String>,
    /// The best free legal copy (Unpaywall).
    pub best_oa_url: Option<String>,
    /// `Some(true)`: from a preprint server. `Some(false)`: published in a journal.
    pub preprint: Option<bool>,
    /// Retractions, corrections and the like that a source reports.
    pub notices: Vec<Notice>,
    /// Look-alikes shown as this paper in the results (`identity::Same::Likely`). Their
    /// identifiers and fields stay out of it: saving asks "Is this the same as …?" first, and
    /// only a yes joins them (D90). A result's source chips count their sources too.
    pub likely: Vec<Record>,
    /// Derived once the records are merged (src/labels.rs).
    pub labels: Labels,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Author {
    pub name: String,
    pub orcid: Option<String>,
}

/// A MeSH heading. `major`: a major topic of the paper (the descriptor or one of its qualifiers),
/// which category suggestions use (docs/06, step 1.4).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Mesh {
    pub name: String,
    pub major: bool,
}

/// An OpenAlex topic with its place in the hierarchy (docs/03).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Topic {
    pub id: String,
    pub name: String,
    pub subfield: String,
    pub field: String,
    pub domain: String,
    pub score: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Notice {
    Retracted,
    Withdrawn,
    ExpressionOfConcern,
    Corrected,
}

/// The device-local settings the clients need (D49: keys never come from code).
#[derive(Clone, Debug, Default)]
pub struct Config {
    /// Sent as NCBI's `email`, Crossref's `mailto` and Unpaywall's `email`. Unpaywall requires it.
    pub email: Option<String>,
    pub ncbi_api_key: Option<String>,
    pub openalex_api_key: Option<String>,
}

/// One HTTP GET. The app uses `Web`; tests replay recorded answers (docs/09).
pub trait Http: Send + Sync {
    /// The body, or `Ok(None)` when the source has no such record (HTTP 404).
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError>;
}

#[derive(Debug)]
pub struct HttpError {
    /// Worth trying again: no connection, HTTP 429 or a server error.
    pub retry: bool,
    pub message: String,
}

/// The network, over HTTPS.
pub struct Web(ureq::Agent);

impl Default for Web {
    fn default() -> Self {
        let config = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(30)))
            .user_agent(concat!("BioVault/", env!("CARGO_PKG_VERSION")))
            .build();
        Self(config.into())
    }
}

impl Http for Web {
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
        let answer = self
            .0
            .get(url)
            .call()
            .and_then(|mut response| response.body_mut().read_to_string());
        match answer {
            Ok(body) => Ok(Some(body)),
            Err(ureq::Error::StatusCode(404)) => Ok(None),
            Err(e) => {
                let retry = match &e {
                    ureq::Error::StatusCode(code) => *code == 429 || *code >= 500,
                    // It already waited the whole 30 s: asking again only makes the wait longer.
                    ureq::Error::Timeout(_) => false,
                    _ => true,
                };
                Err(HttpError {
                    retry,
                    message: e.to_string(),
                })
            }
        }
    }
}

/// What a search has so far (F-01): every result merged and labelled, the sources that failed
/// (with why), and the sources still running.
#[derive(Clone, Debug, Default)]
pub struct SearchUpdate {
    pub results: Vec<Record>,
    pub failed: Vec<(Source, String)>,
    pub pending: Vec<Source>,
}

/// How long answers stay cached (docs/06, my call): searches an hour (one search stores about
/// 1.2 MB, and SQLite never hands that space back), lookups 30 days, Unpaywall's free copies
/// 7 days.
const SEARCH_TTL: Duration = Duration::from_secs(3600);
const LOOKUP_TTL: Duration = Duration::from_secs(30 * 24 * 3600);
const UNPAYWALL_TTL: Duration = Duration::from_secs(7 * 24 * 3600);

/// A failed request is tried again up to 3 times, after 0.5, 1 and 2 s.
const RETRIES: u32 = 3;
const FIRST_RETRY: Duration = Duration::from_millis(500);

/// Results asked of each source per search (docs/06: first 25 per source).
/// shortcut: no "Load more" yet, step 1.3 adds paging with the search screen.
const PAGE: usize = 25;

pub struct Sources {
    http: Box<dyn Http>,
    config: Config,
    /// Its own connection to the vault file: the cache is written from the search threads.
    cache: Mutex<Connection>,
    /// When each source may next be called, indexed by `Source as usize`.
    next: [Mutex<Instant>; 5],
}

impl Sources {
    /// Opens the cache in the vault file at `path`, running its migrations.
    pub fn open(path: &Path, http: Box<dyn Http>, config: Config) -> Result<Self> {
        Ok(Self {
            http,
            config,
            cache: Mutex::new(db::open(path)?),
            next: std::array::from_fn(|_| Mutex::new(Instant::now())),
        })
    }

    /// Queries PubMed, Europe PMC and OpenAlex at once (F-01). `on_update` gets the merged,
    /// labelled results each time a source answers or fails, so they appear progressively and
    /// a failing source never blocks the others. Returns once every source is done.
    pub fn search(&self, query: &str, mut on_update: impl FnMut(&SearchUpdate)) {
        let (tx, rx) = mpsc::channel();
        thread::scope(|scope| {
            for source in Source::SEARCH {
                let tx = tx.clone();
                scope.spawn(move || tx.send((source, self.search_one(source, query))));
            }
            drop(tx);
            let mut lists = BTreeMap::new();
            let mut update = SearchUpdate {
                pending: Source::SEARCH.to_vec(),
                ..SearchUpdate::default()
            };
            for (source, result) in rx {
                update.pending.retain(|s| *s != source);
                match result {
                    Ok(records) => {
                        lists.insert(source, records);
                    }
                    Err(e) => update.failed.push((source, e.to_string())),
                }
                update.results = labelled(identity::merge(interleave(&lists)));
                on_update(&update);
            }
        });
    }

    /// The full record of one paper from every source that has it (on save and "Refresh
    /// details", docs/06), merged and labelled, with the sources that failed. `known` needs at
    /// least one identifier; an identifier one source returns lets the next round ask the
    /// sources that need it (PubMed is looked up by PMID only). What `known` already holds stays
    /// where no source gives something newer.
    pub fn details(&self, known: &Record) -> (Record, Vec<(Source, String)>) {
        let (mut found, mut failed, mut tried) = (Vec::new(), Vec::new(), Vec::new());
        let mut ids = known.clone();
        loop {
            let round: Vec<(Source, String)> = Source::ALL
                .into_iter()
                .filter(|source| !tried.contains(source))
                .filter_map(|source| Some((source, lookup_url(source, &ids)?)))
                .collect();
            if round.is_empty() {
                break;
            }
            let answers: Vec<(Source, Result<Vec<Record>>)> = thread::scope(|scope| {
                let running: Vec<_> = round
                    .iter()
                    .map(|(source, url)| {
                        let ttl = match source {
                            Source::Unpaywall => UNPAYWALL_TTL,
                            _ => LOOKUP_TTL,
                        };
                        (*source, scope.spawn(move || self.fetch(*source, url, ttl)))
                    })
                    .collect();
                running
                    .into_iter()
                    .map(|(source, thread)| (source, thread.join().unwrap()))
                    .collect()
            });
            for (source, answer) in answers {
                tried.push(source);
                match answer {
                    Ok(mut records) => {
                        // Another paper: OpenAlex answers a preprint's DOI with its published
                        // version, which has its own DOI. Joining them is the user's call (P3).
                        records.retain(|r| identity::same(r, &ids) == identity::Same::Yes);
                        for record in &records {
                            for (slot, value) in [
                                (&mut ids.doi, &record.doi),
                                (&mut ids.pmid, &record.pmid),
                                (&mut ids.pmcid, &record.pmcid),
                                (&mut ids.openalex_id, &record.openalex_id),
                            ] {
                                if slot.is_none() {
                                    slot.clone_from(value);
                                }
                            }
                        }
                        found.extend(records);
                    }
                    Err(e) => failed.push((source, e.to_string())),
                }
            }
        }
        found.sort_by_key(|record| record.sources.first().copied());
        found.push(known.clone());
        let mut record = identity::combine(found);
        record.labels = crate::labels::derive(&record);
        (record, failed)
    }

    fn search_one(&self, source: Source, query: &str) -> Result<Vec<Record>> {
        let url = match source {
            Source::PubMed => {
                let ids = self.get(source, &pubmed::search_url(query), SEARCH_TTL, pubmed::ids)?;
                let ids = ids.ok_or("PubMed: no answer")?;
                if ids.is_empty() {
                    return Ok(Vec::new());
                }
                pubmed::fetch_url(&ids)
            }
            Source::EuropePmc => europepmc::search_url(query),
            Source::OpenAlex => openalex::search_url(query),
            Source::Crossref | Source::Unpaywall => {
                return Err(format!("{} isn't searched", source.name()).into());
            }
        };
        self.fetch(source, &url, SEARCH_TTL)
    }

    /// The records at `url`; none if the source has no such record.
    fn fetch(&self, source: Source, url: &str, ttl: Duration) -> Result<Vec<Record>> {
        let records = self.get(source, url, ttl, |body| match source {
            Source::PubMed => pubmed::parse(body),
            Source::EuropePmc => europepmc::parse(body),
            Source::OpenAlex => openalex::parse(body),
            Source::Crossref => crossref::parse(body).map(|r| vec![r]),
            Source::Unpaywall => unpaywall::parse(body).map(|r| vec![r]),
        })?;
        Ok(records.unwrap_or_default())
    }

    /// GETs `url` from `source` and parses the answer, from the cache while fresh. Only an answer
    /// that parses is cached: NCBI reports some errors inside a normal answer (HTTP 200), and the
    /// next search must ask again. `url` carries no contact email or API key: they're added
    /// here, so they never reach the cache.
    fn get<T>(
        &self,
        source: Source,
        url: &str,
        ttl: Duration,
        parse: impl Fn(&str) -> Result<T>,
    ) -> Result<Option<T>> {
        let cache = || self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        let now = now_ms();
        let cached: Option<String> = cache()
            .query_row(
                "SELECT body FROM api_cache WHERE url = ?1 AND expires_at > ?2",
                (url, now),
                |row| row.get(0),
            )
            .optional()?;
        // One this build can't read (an older app's answer) is fetched again.
        if let Some(parsed) = cached.and_then(|body| parse(&body).ok()) {
            return Ok(Some(parsed));
        }
        let auth = self.auth(source)?;
        let full = if url.contains('?') {
            format!("{url}{auth}")
        } else {
            format!("{url}{}", auth.replacen('&', "?", 1))
        };
        let mut attempt = 0;
        let body = loop {
            self.wait_turn(source);
            match self.http.get(&full) {
                Ok(body) => break body,
                Err(e) if e.retry && attempt < RETRIES => {
                    thread::sleep(FIRST_RETRY * 2u32.pow(attempt));
                    attempt += 1;
                }
                Err(e) => return Err(format!("{}: {}", source.name(), e.message).into()),
            }
        };
        let Some(body) = body else {
            return Ok(None);
        };
        let parsed =
            parse(&body).map_err(|e| format!("{}: unreadable answer: {e}", source.name()))?;
        let store = cache();
        // Expired answers leave as new ones arrive, so the cache stays near an hour of searches.
        // shortcut: this scans every row (8 ms for 12 MB on the desktop); index `expires_at` in
        // a migration if it ever shows on the phone.
        store.execute("DELETE FROM api_cache WHERE expires_at <= ?1", [now])?;
        store.execute(
            "INSERT OR REPLACE INTO api_cache (url, body, expires_at) VALUES (?1, ?2, ?3)",
            (url, &body, now + ttl.as_millis() as i64),
        )?;
        Ok(Some(parsed))
    }

    /// The etiquette parameters of docs/06, as `&key=value` pairs.
    fn auth(&self, source: Source) -> Result<String> {
        let pair = |key: &str, value: &Option<String>| {
            value
                .as_deref()
                .map(|v| format!("&{key}={}", encode(v)))
                .unwrap_or_default()
        };
        let c = &self.config;
        Ok(match source {
            Source::PubMed => format!(
                "&tool=biovault{}{}",
                pair("email", &c.email),
                pair("api_key", &c.ncbi_api_key)
            ),
            Source::EuropePmc => String::new(),
            Source::OpenAlex => pair("api_key", &c.openalex_api_key),
            Source::Crossref => pair("mailto", &c.email),
            Source::Unpaywall => match &c.email {
                Some(_) => pair("email", &c.email),
                None => return Err("Unpaywall needs a contact email (Settings)".into()),
            },
        })
    }

    /// Waits until `source` may be called again, keeping to its rate limit.
    fn wait_turn(&self, source: Source) {
        let interval = Duration::from_millis(match source {
            // NCBI: 3 requests a second without an API key, 10 with one.
            Source::PubMed if self.config.ncbi_api_key.is_none() => 340,
            // Crossref: 5 a second in the public pool, 10 in the polite pool (with a mailto).
            Source::Crossref if self.config.email.is_none() => 200,
            _ => 100,
        });
        let slot = {
            let mut next = self.next[source as usize]
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            let slot = (*next).max(Instant::now());
            *next = slot + interval;
            slot
        };
        thread::sleep(slot.saturating_duration_since(Instant::now()));
    }
}

/// The URL that looks up the paper with these identifiers in `source`, if it can.
fn lookup_url(source: Source, ids: &Record) -> Option<String> {
    match source {
        Source::PubMed => ids.pmid.clone().map(|pmid| pubmed::fetch_url(&[pmid])),
        Source::EuropePmc => europepmc::lookup_url(ids),
        Source::OpenAlex => openalex::lookup_url(ids),
        Source::Crossref => ids.doi.as_deref().map(crossref::url),
        Source::Unpaywall => ids.doi.as_deref().map(unpaywall::url),
    }
}

fn labelled(mut records: Vec<Record>) -> Vec<Record> {
    for record in &mut records {
        record.labels = crate::labels::derive(record);
    }
    records
}

/// Each source's results in rank order, taken in turns (each source's first, then each one's
/// second, …): the order `identity::merge` ranks from.
fn interleave(lists: &BTreeMap<Source, Vec<Record>>) -> Vec<Record> {
    let longest = lists.values().map(Vec::len).max().unwrap_or(0);
    (0..longest)
        .flat_map(|i| lists.values().filter_map(move |list| list.get(i).cloned()))
        .collect()
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

/// Percent-encodes `s` for a URL: only RFC 3986's unreserved characters stay as they are.
fn encode(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// A DOI in a URL path: encoded, but its slashes kept, as the sources expect.
fn encode_doi(doi: &str) -> String {
    encode(doi).replace("%2F", "/")
}

/// Text without its HTML/JATS tags (Europe PMC and Crossref mark up titles and abstracts), and
/// with XML's escapes undone. A tag that ends a block (a heading, a paragraph) leaves a space;
/// inline formatting doesn't. A `<` that opens no tag stays text: abstracts write `p<0.001`, and
/// MEDLINE writes ≤ as `<or=`.
fn strip_tags(s: &str) -> String {
    const INLINE: [&str; 12] = [
        "i", "b", "u", "em", "strong", "sup", "sub", "sc", "span", "a", "italic", "bold",
    ];
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(start) = rest.find('<') {
        out.push_str(&rest[..start]);
        rest = &rest[start + 1..];
        // A tag: `<`, maybe `/`, a name (`h4`, `jats:italic`), then `>`, `/` or a space.
        let inside = rest.strip_prefix('/').unwrap_or(rest);
        let name_end = inside
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == ':'))
            .unwrap_or(inside.len());
        let name = &inside[..name_end];
        let opens = name.starts_with(|c: char| c.is_ascii_alphabetic())
            && inside[name_end..]
                .starts_with(|c: char| matches!(c, '>' | '/') || c.is_whitespace());
        match rest.find('>').filter(|_| opens) {
            Some(end) => {
                let name = name.strip_prefix("jats:").unwrap_or(name);
                if !INLINE.contains(&name.to_ascii_lowercase().as_str()) {
                    out.push(' ');
                }
                rest = &rest[end + 1..];
            }
            None => out.push('<'),
        }
    }
    out.push_str(rest);
    let text = out.split_whitespace().collect::<Vec<_>>().join(" ");
    // `&amp;` last, so `&amp;lt;` becomes the text `&lt;`.
    [
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&quot;", "\""),
        ("&#39;", "'"),
        ("&amp;", "&"),
    ]
    .iter()
    .fold(text, |text, (escaped, plain)| text.replace(escaped, plain))
}

/// ClinicalTrials.gov numbers in `text`: `NCT` and 8 digits.
fn trial_ids(text: &str) -> Vec<String> {
    let bytes = text.as_bytes();
    let mut ids = Vec::new();
    for (at, _) in text.match_indices("NCT") {
        let digits = &bytes[at + 3..(at + 11).min(bytes.len())];
        let ends = bytes.get(at + 11).is_none_or(|b| !b.is_ascii_digit());
        if digits.len() == 8 && digits.iter().all(u8::is_ascii_digit) && ends {
            ids.push(text[at..at + 11].to_owned());
        }
    }
    ids
}

/// `value` if it's a JSON array, else nothing.
fn list(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

/// `value` if it's a non-empty JSON string.
fn text(value: &Value) -> Option<String> {
    value.as_str().filter(|s| !s.is_empty()).map(str::to_owned)
}

/// An ORCID iD without its `https://orcid.org/` prefix.
fn orcid(raw: &str) -> Option<String> {
    let id = raw.trim().rsplit('/').next()?;
    (!id.is_empty()).then(|| id.to_owned())
}

#[cfg(test)]
mod tests;
