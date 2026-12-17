//! The source clients (docs/06 § The sources): PubMed, Europe PMC, OpenAlex, Crossref and
//! Unpaywall. Each submodule builds its requests and turns the answers into `Record`s; `Sources`
//! sends them politely (rate-limited per source, retried with backoff, cached in `api_cache`),
//! runs the merged search of F-01 page by page (`Search`), and the full lookup made on save.

mod crossref;
mod europepmc;
mod openalex;
mod pubmed;
mod unpaywall;

use std::{
    collections::BTreeMap,
    fmt,
    path::Path,
    sync::{Arc, Mutex, PoisonError, mpsc},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;

use crate::{Result, db, identity, labels::Labels};

/// Where a record came from. The order is the order of preference when records are combined
/// (src/identity.rs): PubMed first, so its MeSH terms and publication types win (docs/06).
#[derive(
    Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Type,
)]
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

    /// The name `paper.sources` stores (docs/03): stable, unlike the display name.
    pub fn key(self) -> &'static str {
        match self {
            Source::PubMed => "pubmed",
            Source::EuropePmc => "europepmc",
            Source::OpenAlex => "openalex",
            Source::Crossref => "crossref",
            Source::Unpaywall => "unpaywall",
        }
    }

    pub fn from_key(key: &str) -> Option<Source> {
        Source::ALL.into_iter().find(|s| s.key() == key)
    }
}

/// One paper as a source describes it, or as several sources do once merged. The fields are the
/// paper's columns (docs/03), plus the signals its labels are derived from.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, Type)]
// TypeScript has a `Record` of its own. Only the name in the bindings changes: a JSON object
// carries no type name.
#[serde(rename = "SourceRecord")]
pub struct Record {
    /// The sources that returned it, in `Source` order.
    pub sources: Vec<Source>,
    pub doi: Option<String>,
    pub pmid: Option<String>,
    pub pmcid: Option<String>,
    pub openalex_id: Option<String>,
    pub title: String,
    /// The whole text: search, trial numbers and SPECTER2 read it.
    pub r#abstract: String,
    /// A structured abstract's labelled parts, from the record `abstract` came from (D150,
    /// D153). Empty for an unstructured one.
    pub abstract_parts: Vec<AbstractPart>,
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
    /// Trial registration numbers, every registry's, as their registries write them (D164).
    pub trial_ids: Vec<String>,
    /// The best free legal copy (Unpaywall).
    pub best_oa_url: Option<String>,
    /// When Unpaywall last answered for this paper, found or not (Unix ms, D153).
    #[specta(type = Option<f64>)]
    pub oa_checked_at: Option<i64>,
    /// A hand-entered paper's link (D149).
    pub url: Option<String>,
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

/// One part of a structured abstract: "Results" and its text.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, Type)]
pub struct AbstractPart {
    pub label: Option<String>,
    pub text: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, Type)]
pub struct Author {
    pub name: String,
    pub orcid: Option<String>,
}

/// A MeSH heading. `major`: a major topic of the paper (the descriptor or one of its qualifiers),
/// which category suggestions use (docs/06, step 1.4).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, Type)]
pub struct Mesh {
    pub name: String,
    pub major: bool,
}

/// An OpenAlex topic with its place in the hierarchy (docs/03).
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, Type)]
pub struct Topic {
    pub id: String,
    pub name: String,
    pub subfield: String,
    pub field: String,
    pub domain: String,
    pub score: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Type)]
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

/// A request that got no usable answer.
#[derive(Debug)]
pub struct HttpError {
    pub kind: Failure,
    /// The HTTP status, when the source answered with an error.
    pub status: Option<u16>,
    /// What the source said, when it answered with an error.
    pub body: Option<String>,
    pub message: String,
}

impl HttpError {
    /// An error answer: its kind from the status (and, for the cases that need it, the body).
    pub fn status(status: u16, body: String) -> Self {
        let kind = match status {
            429 => Failure::RateLimited,
            401 | 403 => Failure::Rejected,
            // Unpaywall answers an email it won't take with 422 (recorded in fixtures/errors).
            422 if body.contains("email") => Failure::Rejected,
            _ => Failure::ServerError,
        };
        Self {
            kind,
            status: Some(status),
            message: format!("HTTP {status}"),
            body: Some(body),
        }
    }

    /// Worth trying again: no connection, a server error, or too many requests. A timeout isn't:
    /// it already waited the whole 30 s, so asking again only makes the wait longer.
    fn retry(&self) -> bool {
        matches!(
            self.kind,
            Failure::Offline | Failure::ServerError | Failure::RateLimited
        )
    }
}

/// Why a source gave no answer (D145, D159, D164). The interface words each one; until a real
/// answer of a spent OpenAlex budget is recorded, it reads as `RateLimited`, "Couldn't reach".
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Failure {
    /// No connection: the network or the source's host can't be reached.
    Offline,
    TimedOut,
    /// HTTP 5xx, or another error status.
    ServerError,
    /// HTTP 429.
    RateLimited,
    /// The source refused the API key or the contact email (HTTP 401, 403; Unpaywall's 422).
    Rejected,
    /// An answer BioVault can't read.
    Unreadable,
    /// Unpaywall can't be asked without a contact email.
    NoEmail,
}

/// A source that failed, and why.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Type)]
pub struct SourceError {
    pub source: Source,
    pub kind: Failure,
    pub message: String,
}

impl SourceError {
    fn new(source: Source, kind: Failure, message: impl Into<String>) -> Self {
        Self {
            source,
            kind,
            message: message.into(),
        }
    }
}

impl fmt::Display for SourceError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{}: {}", self.source.name(), self.message)
    }
}

impl std::error::Error for SourceError {}

/// The network, over HTTPS.
pub struct Web(ureq::Agent);

impl Default for Web {
    fn default() -> Self {
        let config = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(30)))
            .user_agent(concat!("BioVault/", env!("CARGO_PKG_VERSION")))
            // Error answers are read too: a refused key says so in its body (D164).
            .http_status_as_error(false)
            .build();
        Self(config.into())
    }
}

impl Http for Web {
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
        let failed = |kind, e: ureq::Error| HttpError {
            kind,
            status: None,
            body: None,
            message: e.to_string(),
        };
        let mut response = self.0.get(url).call().map_err(|e| match e {
            ureq::Error::Timeout(_) => failed(Failure::TimedOut, e),
            e => failed(Failure::Offline, e),
        })?;
        let status = response.status().as_u16();
        let body = response.body_mut().read_to_string().map_err(|e| match e {
            ureq::Error::Timeout(_) => failed(Failure::TimedOut, e),
            e => failed(Failure::Offline, e),
        })?;
        match status {
            200..=299 => Ok(Some(body)),
            404 => Ok(None),
            _ => Err(HttpError::status(status, body)),
        }
    }
}

/// What a search has so far (F-01): every result merged and labelled, in the order rows first
/// arrived (D146), the sources that failed (with why), the sources still running, and each
/// source's paging once it has answered.
#[derive(Clone, Debug, Default, Serialize, Type)]
pub struct SearchUpdate {
    pub results: Vec<Record>,
    pub failed: Vec<SourceError>,
    pub pending: Vec<Source>,
    pub pages: Vec<SourcePage>,
}

/// A source's place in a search: how many hits it reports, and whether Load more can ask it for
/// another page ("That's everything the sources found" once none can).
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct SourcePage {
    pub source: Source,
    pub total: Option<u32>,
    pub more: bool,
}

/// One page of one source's results.
struct Page {
    records: Vec<Record>,
    total: Option<u32>,
    /// How to ask for the next page; `None` once the source has given everything.
    next: Option<String>,
}

/// A search on the Find papers page: its query, its rows in the order they arrived, and where
/// each source is. `Sources::run` asks it for more: the first page, Load more, or a Retry.
pub struct Search {
    query: String,
    rows: identity::Rows,
    /// Each source's next page once it has answered: `None` when it has given everything.
    next: BTreeMap<Source, Option<String>>,
    pages: BTreeMap<Source, SourcePage>,
    failed: Vec<SourceError>,
    pending: Vec<Source>,
}

impl Search {
    pub fn new(query: &str) -> Self {
        Self {
            query: query.trim().to_owned(),
            rows: identity::Rows::default(),
            next: BTreeMap::new(),
            pages: BTreeMap::new(),
            failed: Vec::new(),
            pending: Vec::new(),
        }
    }

    pub fn update(&self) -> SearchUpdate {
        SearchUpdate {
            results: self.rows.records(),
            failed: self.failed.clone(),
            pending: self.pending.clone(),
            pages: self.pages.values().cloned().collect(),
        }
    }

    fn answer(&mut self, source: Source, page: std::result::Result<Page, SourceError>) {
        self.pending.retain(|s| *s != source);
        match page {
            Ok(page) => {
                self.rows.add(page.records);
                self.pages.insert(
                    source,
                    SourcePage {
                        source,
                        total: page.total,
                        more: page.next.is_some(),
                    },
                );
                self.next.insert(source, page.next);
            }
            Err(e) => self.failed.push(e),
        }
    }
}

/// What a lookup of one paper has so far (on save, Add by DOI or PMID and Refresh details,
/// docs/06): the paper as every source that answered describes it, merged and labelled; the
/// sources being asked now; those that failed. `found`: some source has the paper.
#[derive(Clone, Debug, Default, Serialize, Type)]
pub struct DetailsUpdate {
    pub record: Record,
    pub pending: Vec<Source>,
    pub failed: Vec<SourceError>,
    pub found: bool,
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

/// How long a search waits for a source, retries included (D146, the coding side's call; the
/// design drew 10 s). Past it the source counts as failed and a late answer is dropped.
const SOURCE_LIMIT: Duration = Duration::from_secs(15);

/// Results asked of each source per page (docs/06: 25 per source, then Load more).
const PAGE: usize = 25;

pub struct Sources {
    http: Box<dyn Http>,
    config: Config,
    /// Its own connection to the vault file: the cache is written from the search threads.
    cache: Mutex<Connection>,
    /// When each source may next be called, indexed by `Source as usize`.
    next: [Mutex<Instant>; 5],
    /// `SOURCE_LIMIT`; shorter in tests.
    limit: Duration,
    /// `FIRST_RETRY`; shorter in tests.
    backoff: Duration,
}

/// What `Sources::online` asks (D178): one work's id from OpenAlex, its smallest answer. Lookups of
/// one work are free (docs/06).
const PROBE: &str = "https://api.openalex.org/works/W2094472729?select=id";
/// How long `online` waits for it. A dead uplink swallows requests, and waiting out a request's own
/// 30 s would leave the offline card that late.
const PROBE_LIMIT: Duration = Duration::from_secs(5);

impl Sources {
    /// Whether the internet is there now (D178): one small request, never cached. Any answer
    /// counts, an error status too; only no connection, or no answer in time, is offline.
    pub fn online(self: &Arc<Self>) -> bool {
        let (tx, rx) = mpsc::channel();
        let me = Arc::clone(self);
        // Not scoped: a late request is left to finish on its own, as in `run`.
        thread::spawn(move || {
            let _ = tx.send(me.http.get(PROBE));
        });
        match rx.recv_timeout(PROBE_LIMIT.min(self.limit)) {
            Ok(Ok(_)) => true,
            Ok(Err(e)) => !matches!(e.kind, Failure::Offline | Failure::TimedOut),
            Err(_) => false,
        }
    }

    /// Opens the cache in the vault file at `path`, running its migrations.
    pub fn open(path: &Path, http: Box<dyn Http>, config: Config) -> Result<Self> {
        Ok(Self {
            http,
            config,
            cache: Mutex::new(db::open(path)?),
            next: std::array::from_fn(|_| Mutex::new(Instant::now())),
            limit: SOURCE_LIMIT,
            backoff: FIRST_RETRY,
        })
    }

    /// A new search for `query` across PubMed, Europe PMC and OpenAlex (F-01): `on_update` gets
    /// the rows so far each time a source answers or fails. Returns once every source is done,
    /// with the search, so Load more and Retry can ask it again (`run`).
    pub fn search(
        self: &Arc<Self>,
        query: &str,
        on_update: impl FnMut(SearchUpdate),
    ) -> Mutex<Search> {
        let search = Mutex::new(Search::new(query));
        self.run(&search, &Source::SEARCH, on_update);
        search
    }

    /// Asks each of `which` for its next page of `search`: the first page if it hasn't answered
    /// yet (or failed), the next one after that (Load more); a source that has given everything,
    /// or is being asked already, is skipped. The sources run side by side and a failing one
    /// never blocks the others. A source past `SOURCE_LIMIT` counts as failed, and its late
    /// answer is dropped. `on_update` gets the whole search after each change.
    pub fn run(
        self: &Arc<Self>,
        search: &Mutex<Search>,
        which: &[Source],
        mut on_update: impl FnMut(SearchUpdate),
    ) {
        let lock = || search.lock().unwrap_or_else(PoisonError::into_inner);
        let (query, asks) = {
            let mut s = lock();
            let asks: Vec<(Source, Option<String>)> = which
                .iter()
                .copied()
                .filter(|source| !s.pending.contains(source))
                .filter_map(|source| match s.next.get(&source) {
                    None => Some((source, None)),
                    Some(Some(cursor)) => Some((source, Some(cursor.clone()))),
                    Some(None) => None,
                })
                .collect();
            for (source, _) in &asks {
                s.pending.push(*source);
                s.failed.retain(|f| f.source != *source);
            }
            (s.query.clone(), asks)
        };
        if asks.is_empty() {
            return;
        }
        on_update(lock().update());
        let (tx, rx) = mpsc::channel();
        for (source, cursor) in &asks {
            let (me, tx, query, source, cursor) = (
                Arc::clone(self),
                tx.clone(),
                query.clone(),
                *source,
                cursor.clone(),
            );
            // Not scoped: a source past its limit is left to finish on its own.
            thread::spawn(move || {
                let _ = tx.send((source, me.search_one(source, &query, cursor.as_deref())));
            });
        }
        drop(tx);
        let deadline = Instant::now() + self.limit;
        let mut waiting: Vec<Source> = asks.iter().map(|(source, _)| *source).collect();
        while !waiting.is_empty() {
            let answer = rx.recv_timeout(deadline.saturating_duration_since(Instant::now()));
            let mut s = lock();
            match answer {
                Ok((source, page)) => {
                    waiting.retain(|w| *w != source);
                    s.answer(source, page);
                }
                Err(_) => {
                    let limit = self.limit.as_secs();
                    for source in waiting.drain(..) {
                        let late = SourceError::new(
                            source,
                            Failure::TimedOut,
                            format!("no answer within {limit} s"),
                        );
                        s.answer(source, Err(late));
                    }
                }
            }
            let update = s.update();
            drop(s);
            on_update(update);
        }
    }

    /// The full record of one paper from every source that has it (on save, Add by DOI or PMID
    /// and "Refresh details", docs/06), merged and labelled. `known` needs at least one
    /// identifier; an identifier one source returns lets the sources that need it join (PubMed is
    /// looked up by PMID only, Crossref and Unpaywall by DOI). Only the sources in `only` are
    /// asked (a Retry asks the failed ones). `fresh` skips the cache (Refresh details, D90 (4)).
    /// What `known` holds stays where no source gives something newer. `on_update` hears each
    /// source join and answer (D153); the last update is returned.
    pub fn details(
        &self,
        known: &Record,
        fresh: bool,
        only: &[Source],
        mut on_update: impl FnMut(&DetailsUpdate),
    ) -> DetailsUpdate {
        let mut ids = known.clone();
        let mut found: Vec<Record> = Vec::new();
        // Unpaywall's answer, when it gave one: the free copy (or none) and when it answered.
        let mut unpaywall: Option<(Option<String>, i64)> = None;
        let mut update = DetailsUpdate {
            record: known.clone(),
            ..DetailsUpdate::default()
        };
        let mut started: Vec<Source> = Vec::new();
        thread::scope(|scope| {
            let (tx, rx) = mpsc::channel();
            let mut running = 0;
            loop {
                for &source in only {
                    if started.contains(&source) {
                        continue;
                    }
                    let Some(url) = lookup_url(source, &ids) else {
                        continue;
                    };
                    started.push(source);
                    update.pending.push(source);
                    running += 1;
                    let ttl = match source {
                        Source::Unpaywall => UNPAYWALL_TTL,
                        _ => LOOKUP_TTL,
                    };
                    let tx = tx.clone();
                    scope.spawn(move || {
                        let _ = tx.send((source, self.fetch(source, &url, ttl, fresh)));
                    });
                }
                on_update(&update);
                if running == 0 {
                    break;
                }
                let Ok((source, answer)) = rx.recv() else {
                    break; // a lookup thread panicked; what arrived stays
                };
                running -= 1;
                update.pending.retain(|s| *s != source);
                match answer {
                    Ok((mut records, at)) => {
                        // Another paper: OpenAlex answers a preprint's DOI with its published
                        // version, which has its own DOI. Joining them is the user's call (P3).
                        records.retain(|r| identity::same(r, &ids) == identity::Same::Yes);
                        if source == Source::Unpaywall {
                            let copy = records.first().and_then(|r| r.best_oa_url.clone());
                            unpaywall = Some((copy, at));
                        }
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
                        // Unpaywall only knows the free copy: it alone doesn't find a paper.
                        update.found |= source != Source::Unpaywall && !records.is_empty();
                        found.extend(records);
                    }
                    Err(e) => update.failed.push(e),
                }
                update.record = combined(&found, known, &unpaywall);
            }
        });
        update
    }

    fn search_one(
        &self,
        source: Source,
        query: &str,
        cursor: Option<&str>,
    ) -> std::result::Result<Page, SourceError> {
        let unreadable = |e: Box<dyn std::error::Error + Send + Sync>| {
            SourceError::new(
                source,
                Failure::Unreadable,
                format!("unreadable answer: {e}"),
            )
        };
        match source {
            Source::PubMed => {
                let start = cursor.and_then(|c| c.parse().ok()).unwrap_or(0);
                let url = pubmed::search_url(query, start);
                let ids = self.get(source, &url, SEARCH_TTL, false, pubmed::ids)?;
                let ((ids, total), _) = ids.ok_or_else(|| unreadable("no answer".into()))?;
                if ids.is_empty() {
                    return Ok(Page {
                        records: Vec::new(),
                        total,
                        next: None,
                    });
                }
                let next = (start + ids.len() < total.unwrap_or(0) as usize)
                    .then(|| (start + PAGE).to_string());
                let (records, _) =
                    self.fetch(source, &pubmed::fetch_url(&ids), SEARCH_TTL, false)?;
                Ok(Page {
                    records,
                    total,
                    next,
                })
            }
            Source::EuropePmc => {
                let url = europepmc::search_url(query, cursor);
                let page = self.get(source, &url, SEARCH_TTL, false, europepmc::page)?;
                let ((records, total, next_cursor), _) =
                    page.ok_or_else(|| unreadable("no answer".into()))?;
                // The cursor stays put on the last page.
                let next = next_cursor
                    .filter(|next| records.len() == PAGE && Some(next.as_str()) != cursor);
                Ok(Page {
                    records,
                    total,
                    next,
                })
            }
            Source::OpenAlex => {
                let number: usize = cursor.and_then(|c| c.parse().ok()).unwrap_or(1);
                let url = openalex::search_url(query, number);
                let page = self.get(source, &url, SEARCH_TTL, false, openalex::page)?;
                let ((records, total), _) = page.ok_or_else(|| unreadable("no answer".into()))?;
                let next = (number * PAGE < total.unwrap_or(0) as usize && !records.is_empty())
                    .then(|| (number + 1).to_string());
                Ok(Page {
                    records,
                    total,
                    next,
                })
            }
            Source::Crossref | Source::Unpaywall => Err(SourceError::new(
                source,
                Failure::Unreadable,
                format!("{} isn't searched", source.name()),
            )),
        }
    }

    /// The records at `url` (none if the source has no such record), and when they were fetched.
    fn fetch(
        &self,
        source: Source,
        url: &str,
        ttl: Duration,
        fresh: bool,
    ) -> std::result::Result<(Vec<Record>, i64), SourceError> {
        let records = self.get(source, url, ttl, fresh, |body| match source {
            Source::PubMed => pubmed::parse(body),
            Source::EuropePmc => europepmc::parse(body),
            Source::OpenAlex => openalex::parse(body),
            Source::Crossref => crossref::parse(body).map(|r| vec![r]),
            Source::Unpaywall => unpaywall::parse(body).map(|r| vec![r]),
        })?;
        Ok(records.unwrap_or_else(|| (Vec::new(), now_ms())))
    }

    /// GETs `url` from `source` and parses the answer, from the cache while fresh unless `fresh`
    /// asks the source again. Returns the answer and when it was fetched. Only an answer that
    /// parses is cached: NCBI reports some errors inside a normal answer (HTTP 200), and the next
    /// search must ask again. `url` carries no contact email or API key: they're added here, so
    /// they never reach the cache. The cache is a convenience: if it can't be read or written,
    /// the source is asked as if it were empty.
    fn get<T>(
        &self,
        source: Source,
        url: &str,
        ttl: Duration,
        fresh: bool,
        parse: impl Fn(&str) -> Result<T>,
    ) -> std::result::Result<Option<(T, i64)>, SourceError> {
        let cache = || self.cache.lock().unwrap_or_else(PoisonError::into_inner);
        let now = now_ms();
        let ttl_ms = ttl.as_millis() as i64;
        if !fresh {
            let cached: Option<(String, i64)> = cache()
                .query_row(
                    "SELECT body, expires_at FROM api_cache WHERE url = ?1 AND expires_at > ?2",
                    (url, now),
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()
                .unwrap_or_default();
            // One this build can't read (an older app's answer) is fetched again.
            if let Some((parsed, expires_at)) =
                cached.and_then(|(body, at)| Some((parse(&body).ok()?, at)))
            {
                return Ok(Some((parsed, expires_at - ttl_ms)));
            }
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
                Err(e) if e.retry() && attempt < RETRIES => {
                    thread::sleep(self.backoff * 2u32.pow(attempt));
                    attempt += 1;
                }
                Err(e) => return Err(SourceError::new(source, e.kind, e.message)),
            }
        };
        let Some(body) = body else {
            return Ok(None);
        };
        let parsed = parse(&body).map_err(|e| {
            SourceError::new(
                source,
                Failure::Unreadable,
                format!("unreadable answer: {e}"),
            )
        })?;
        let store = cache();
        // Expired answers leave as new ones arrive, so the cache stays near an hour of searches.
        // shortcut: this scans every row (8 ms for 12 MB on the desktop); index `expires_at` in
        // a migration if it ever shows on the phone.
        let _ = store.execute("DELETE FROM api_cache WHERE expires_at <= ?1", [now]);
        let _ = store.execute(
            "INSERT OR REPLACE INTO api_cache (url, body, expires_at) VALUES (?1, ?2, ?3)",
            (url, &body, now + ttl_ms),
        );
        Ok(Some((parsed, now)))
    }

    /// The etiquette parameters of docs/06, as `&key=value` pairs.
    fn auth(&self, source: Source) -> std::result::Result<String, SourceError> {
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
                None => {
                    return Err(SourceError::new(
                        source,
                        Failure::NoEmail,
                        "Unpaywall needs a contact email",
                    ));
                }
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

/// The paper as the sources found it, merged in order of preference with `known` last, and
/// labelled. When Unpaywall answered, its answer decides the free copy, found or not.
fn combined(found: &[Record], known: &Record, unpaywall: &Option<(Option<String>, i64)>) -> Record {
    let mut all = found.to_vec();
    all.sort_by_key(|record| record.sources.first().copied());
    all.push(known.clone());
    let mut record = identity::combine(all);
    if let Some((copy, at)) = unpaywall {
        record.best_oa_url.clone_from(copy);
        record.oa_checked_at = Some(*at);
    }
    record.labels = crate::labels::derive(&record);
    record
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

/// Trial registration numbers in `text` (D160, D164): ClinicalTrials.gov's (`NCT` and 8 digits)
/// and those with a prefix of their own: ISRCTN and 8 digits, ACTRN and 14, DRKS and 8, ChiCTR
/// (`ChiCTR2000029308`, `ChiCTR-TRC-12002405`). An EudraCT number (`2004-000123-45`) counts only
/// after the word "EudraCT", since its bare form could be anything.
fn trial_ids(text: &str) -> Vec<String> {
    let bytes = text.as_bytes();
    let digits_at = |from: usize| {
        bytes[from.min(bytes.len())..]
            .iter()
            .take_while(|b| b.is_ascii_digit())
            .count()
    };
    // Not inside a longer word or number.
    let starts_word = |at: usize| at == 0 || !bytes[at - 1].is_ascii_alphanumeric();
    let mut ids = Vec::new();
    for (prefix, length) in [("NCT", 8), ("ISRCTN", 8), ("ACTRN", 14), ("DRKS", 8)] {
        for (at, _) in text.match_indices(prefix) {
            let end = at + prefix.len();
            if starts_word(at) && digits_at(end) == length {
                ids.push(text[at..end + length].to_owned());
            }
        }
    }
    for (at, _) in text.match_indices("ChiCTR") {
        let mut end = at + "ChiCTR".len();
        // An optional "-TRC-" (two to four capitals between hyphens).
        if let Some(rest) = text[end..].strip_prefix('-') {
            let letters = rest.bytes().take_while(u8::is_ascii_uppercase).count();
            if (2..=4).contains(&letters) && rest[letters..].starts_with('-') {
                end += letters + 2;
            }
        }
        let digits = digits_at(end);
        if starts_word(at) && (8..=10).contains(&digits) {
            ids.push(text[at..end + digits].to_owned());
        }
    }
    let lower = text.to_ascii_lowercase();
    for (at, _) in lower.match_indices("eudract") {
        // The number follows within a few words: "EudraCT number: 2004-000123-45". Counted in
        // letters, not bytes: a byte count can end inside a letter such as "–" and crash.
        let window: String = text[at..].chars().take(48).collect();
        let found = window.char_indices().find_map(|(i, _)| {
            let candidate = window.get(i..i + 14)?;
            let b = candidate.as_bytes();
            let shape = b.iter().enumerate().all(|(j, c)| match j {
                4 | 11 => *c == b'-',
                _ => c.is_ascii_digit(),
            });
            let after = window
                .as_bytes()
                .get(i + 14)
                .is_none_or(|c| !c.is_ascii_digit());
            let before = i == 0 || !window.as_bytes()[i - 1].is_ascii_digit();
            (shape && after && before).then(|| candidate.to_owned())
        });
        ids.extend(found);
    }
    ids
}

/// A structured abstract's parts, from markup where `open`…`close` wraps each heading (Europe
/// PMC's `<h4>`, Crossref's `<jats:title>`): text before the first heading is an unlabelled part;
/// a lone "Abstract" heading isn't a label. An abstract with no labelled part has no parts.
fn labelled_parts(markup: &str, open: &str, close: &str) -> Vec<AbstractPart> {
    let mut pieces = markup.split(open);
    let mut parts: Vec<AbstractPart> = Vec::new();
    let lead = strip_tags(pieces.next().unwrap_or_default());
    if !lead.is_empty() {
        parts.push(AbstractPart {
            label: None,
            text: lead,
        });
    }
    for piece in pieces {
        let (label, text) = piece.split_once(close).unwrap_or(("", piece));
        let (label, text) = (strip_tags(label), strip_tags(text));
        if text.is_empty() {
            continue; // a heading whose text is in the sections below it
        }
        let label = (!label.is_empty() && !label.eq_ignore_ascii_case("abstract")).then_some(label);
        parts.push(AbstractPart { label, text });
    }
    if parts.iter().any(|p| p.label.is_some()) {
        parts
    } else {
        Vec::new()
    }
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
