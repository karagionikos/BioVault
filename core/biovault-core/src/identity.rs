//! One identity per paper (docs/06 § Identity merge, D71): identifiers normalized, and the
//! records several sources return for one paper combined into one.

use serde::{Deserialize, Serialize};
use specta::Type;

use crate::sources::{Record, Source};

/// A DOI as BioVault keeps it: lowercase, without `https://doi.org/`, `doi:` or the full stop of the
/// sentence it was copied from.
pub fn doi(raw: &str) -> Option<String> {
    let lower = raw.trim().to_lowercase();
    let bare = [
        "https://doi.org/",
        "http://doi.org/",
        "https://dx.doi.org/",
        "http://dx.doi.org/",
        "doi.org/",
        "doi:",
    ]
    .iter()
    .find_map(|prefix| lower.strip_prefix(prefix))
    .unwrap_or(&lower)
    .trim()
    .trim_end_matches(['.', ',', ';']);
    (bare.starts_with("10.") && bare.contains('/')).then(|| bare.to_owned())
}

/// A PubMed ID: its digits, from the bare number or a `pubmed.ncbi.nlm.nih.gov/…` link.
pub fn pmid(raw: &str) -> Option<String> {
    digits(last_part(raw)).map(str::to_owned)
}

/// A PMC ID: `PMC` and its digits (OpenAlex links to it by the digits alone).
pub fn pmcid(raw: &str) -> Option<String> {
    let last = last_part(raw);
    let number = last
        .strip_prefix("PMC")
        .or_else(|| last.strip_prefix("pmc"))
        .unwrap_or(last);
    digits(number).map(|d| format!("PMC{d}"))
}

/// An OpenAlex work ID: `W` and its digits, without `https://openalex.org/`.
pub fn openalex_id(raw: &str) -> Option<String> {
    let number = last_part(raw).strip_prefix(['W', 'w'])?;
    digits(number).map(|d| format!("W{d}"))
}

fn last_part(raw: &str) -> &str {
    raw.trim()
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or_default()
}

fn digits(s: &str) -> Option<&str> {
    (!s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())).then_some(s)
}

/// Whether two records are one paper.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Same {
    /// They share a DOI, PMID, PMC ID or OpenAlex ID.
    Yes,
    /// No identifier says otherwise, and title, year (±1) and first author's surname match. The
    /// results list shows them as one paper but keeps them apart (`Record::likely`); joining
    /// them always asks you first ("Is this the same as …?", step 1.3).
    Likely,
    No,
}

pub fn same(a: &Record, b: &Record) -> Same {
    let keys = |r: &Record| {
        [
            r.doi.clone(),
            r.pmid.clone(),
            r.pmcid.clone(),
            r.openalex_id.clone(),
        ]
    };
    let both: Vec<(String, String)> = keys(a)
        .into_iter()
        .zip(keys(b))
        .filter_map(|(x, y)| x.zip(y))
        .collect();
    if both.iter().any(|(x, y)| x == y) {
        return Same::Yes;
    }
    // The same kind of identifier, with different values: two papers (a preprint and its
    // published version have different DOIs, for instance).
    if !both.is_empty() {
        return Same::No;
    }
    let years = matches!((a.year, b.year), (Some(x), Some(y)) if x.abs_diff(y) <= 1);
    let (title, author) = (title_key(a), surname(a));
    if years
        && !title.is_empty()
        && title == title_key(b)
        && author.is_some()
        && author == surname(b)
    {
        Same::Likely
    } else {
        Same::No
    }
}

/// The title lowercased, with everything but letters and digits stripped.
fn title_key(r: &Record) -> String {
    r.title
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect()
}

/// The first author's surname: the last word of the name, as `title_key` normalizes it.
fn surname(r: &Record) -> Option<String> {
    let last = r.authors.first()?.name.split_whitespace().last()?;
    let key: String = last
        .chars()
        .filter(|c| c.is_alphanumeric())
        .flat_map(char::to_lowercase)
        .collect();
    (!key.is_empty()).then_some(key)
}

/// Search results as they arrive (D146): one row per paper, in the order papers first arrived.
/// A later copy of a listed paper (`same` says Yes) joins its row in place; a likely match goes
/// into that row's `likely`, uncombined; any other paper joins the end. Nothing listed moves.
#[derive(Default)]
pub struct Rows {
    rows: Vec<Row>,
}

#[derive(Default)]
struct Row {
    /// The records of this paper, as they arrived.
    members: Vec<Record>,
    /// Its look-alikes: each the records of one paper.
    likely: Vec<Vec<Record>>,
    /// `members` combined, to match arrivals against.
    paper: Record,
}

impl Rows {
    /// Adds one source's records, in its own rank order.
    pub fn add(&mut self, records: Vec<Record>) {
        for record in records {
            self.add_one(record);
        }
    }

    fn add_one(&mut self, record: Record) {
        let matches: Vec<usize> = (0..self.rows.len())
            .filter(|&i| same(&self.rows[i].paper, &record) == Same::Yes)
            .collect();
        if let Some((&first, later)) = matches.split_first() {
            // A record that shares identifiers with two rows ties them: the later row joins the
            // first (rare: one row knew only the PMID, the other only the DOI).
            for &i in later.iter().rev() {
                let row = self.rows.remove(i);
                self.rows[first].members.extend(row.members);
                self.rows[first].likely.extend(row.likely);
            }
            let row = &mut self.rows[first];
            row.members.push(record);
            row.paper = by_preference(&row.members);
            return;
        }
        for row in &mut self.rows {
            if let Some(group) = row
                .likely
                .iter_mut()
                .find(|group| same(&by_preference(group), &record) == Same::Yes)
            {
                group.push(record);
                return;
            }
        }
        if let Some(row) = self
            .rows
            .iter_mut()
            .find(|row| same(&row.paper, &record) == Same::Likely)
        {
            row.likely.push(vec![record]);
            return;
        }
        let paper = by_preference(std::slice::from_ref(&record));
        self.rows.push(Row {
            members: vec![record],
            likely: Vec::new(),
            paper,
        });
    }

    /// One labelled record per row, its look-alikes inside it.
    pub fn records(&self) -> Vec<Record> {
        self.rows
            .iter()
            .map(|row| {
                let mut paper = row.paper.clone();
                paper.likely = row
                    .likely
                    .iter()
                    .map(|group| {
                        let mut alike = by_preference(group);
                        alike.labels = crate::labels::derive(&alike);
                        alike
                    })
                    .collect();
                paper.labels = crate::labels::derive(&paper);
                paper
            })
            .collect()
    }
}

/// `records` combined in the order of preference of their sources.
fn by_preference(records: &[Record]) -> Record {
    let mut all = records.to_vec();
    all.sort_by_key(|r| r.sources.first().copied());
    combine(all)
}

/// One paper from several records of it, in order of preference: each field comes from the
/// first record that has it. Sources, trial numbers, notices and look-alikes are pooled.
/// Preprint status prefers Europe PMC (docs/06).
pub(crate) fn combine(records: Vec<Record>) -> Record {
    let preprint = [
        Source::EuropePmc,
        Source::PubMed,
        Source::OpenAlex,
        Source::Crossref,
    ]
    .iter()
    .find_map(|source| {
        records
            .iter()
            .filter(|r| r.sources.contains(source))
            .find_map(|r| r.preprint)
    });
    let mut out = Record {
        preprint,
        ..Record::default()
    };
    for r in records {
        out.sources.extend(r.sources);
        first(&mut out.doi, r.doi);
        first(&mut out.pmid, r.pmid);
        first(&mut out.pmcid, r.pmcid);
        first(&mut out.openalex_id, r.openalex_id);
        first(&mut out.title, r.title);
        // The parts always come from the record the whole text came from (D153).
        if out.r#abstract.is_empty() && !r.r#abstract.is_empty() {
            out.r#abstract = r.r#abstract;
            out.abstract_parts = r.abstract_parts;
        }
        first(&mut out.authors, r.authors);
        first(&mut out.journal, r.journal);
        first(&mut out.year, r.year);
        first(&mut out.pub_date, r.pub_date);
        first(&mut out.pub_types, r.pub_types);
        first(&mut out.mesh_terms, r.mesh_terms);
        first(&mut out.openalex_topics, r.openalex_topics);
        first(&mut out.referenced_works, r.referenced_works);
        first(&mut out.best_oa_url, r.best_oa_url);
        first(&mut out.oa_checked_at, r.oa_checked_at);
        first(&mut out.url, r.url);
        out.trial_ids.extend(r.trial_ids);
        out.notices.extend(r.notices);
        out.likely.extend(r.likely);
    }
    out.sources.sort_unstable();
    out.sources.dedup();
    out.trial_ids.sort_unstable();
    out.trial_ids.dedup();
    out.notices.sort_unstable();
    out.notices.dedup();
    out
}

/// A result and its look-alikes as one paper, for "Same paper: join" (D142): their records
/// combined in order of preference and labelled again. Only a yes in the comparison joins them.
pub fn join_likely(record: &Record) -> Record {
    let mut parts = vec![Record {
        likely: Vec::new(),
        ..record.clone()
    }];
    parts.extend(record.likely.iter().cloned());
    let mut joined = by_preference(&parts);
    joined.likely.clear();
    joined.labels = crate::labels::derive(&joined);
    joined
}

/// Fills `slot` with `value` if `slot` is still empty.
fn first<T: Default + PartialEq>(slot: &mut T, value: T) {
    if *slot == T::default() {
        *slot = value;
    }
}

/// An identifier typed or pasted to add a paper (F-03, D147).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
#[serde(tag = "kind", content = "value")]
pub enum Identifier {
    Doi(String),
    Pmid(String),
    Pmcid(String),
    OpenAlex(String),
}

impl Identifier {
    /// A record that knows only this identifier, for `Sources::details` to look up.
    pub fn record(&self) -> Record {
        let mut record = Record::default();
        match self {
            Identifier::Doi(v) => record.doi = Some(v.clone()),
            Identifier::Pmid(v) => record.pmid = Some(v.clone()),
            Identifier::Pmcid(v) => record.pmcid = Some(v.clone()),
            Identifier::OpenAlex(v) => record.openalex_id = Some(v.clone()),
        }
        record
    }
}

/// Where the text was typed (D149): the search box searches bare digits, the Add by DOI or PMID
/// popover, which takes only identifiers, reads them as a PMID.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Input {
    SearchBox,
    Popover,
}

/// What `recognize` found: an identifier, or for 5 to 8 bare digits in the search box a PMID to
/// offer ("Add PMID … instead", while Enter still searches), or neither.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Type)]
pub struct Recognized {
    pub id: Option<Identifier>,
    pub maybe_pmid: Option<String>,
}

/// The identifier `text` holds, in any form D147 lists: a DOI (bare, `doi:`, a doi.org link, or
/// inside a publisher's link), a PMID ("PMID 23691095", a PubMed or Europe PMC link), a PMCID
/// (`PMC…`, a PubMed Central or Europe PMC link) or an OpenAlex work (`W…`, its link). Links are
/// read by their host, so a number at the end of another site's link is no PMID. The whole text
/// must be the identifier: a query that mentions one is still a query.
pub fn recognize(text: &str, input: Input) -> Recognized {
    let text = text.trim();
    let found = |id| Recognized {
        id: Some(id),
        maybe_pmid: None,
    };
    // A label before the identifier: "PMID 23691095", "PMID:23691095", "doi: 10.1/x".
    for label in ["pmcid", "pmid", "doi"] {
        let Some(rest) = after_label(text, label) else {
            continue;
        };
        let id = match label {
            "pmid" => digits(rest).map(|d| Identifier::Pmid(d.to_owned())),
            "pmcid" => pmcid(rest).map(Identifier::Pmcid),
            _ => doi(rest).map(Identifier::Doi),
        };
        return id.map(found).unwrap_or_default();
    }
    if text.is_empty() || text.contains(char::is_whitespace) {
        return Recognized::default();
    }
    if let Some(id) = from_link(text) {
        return found(id);
    }
    if let Some(d) = doi(text) {
        return found(Identifier::Doi(d));
    }
    let lower = text.to_ascii_lowercase();
    if lower.starts_with("pmc") && digits(&text[3..]).is_some() {
        return found(Identifier::Pmcid(format!("PMC{}", &text[3..])));
    }
    if lower.starts_with('w') && text.len() > 4 && digits(&text[1..]).is_some() {
        return found(Identifier::OpenAlex(format!("W{}", &text[1..])));
    }
    if digits(text).is_some() {
        return match input {
            Input::Popover if text.len() <= 9 => found(Identifier::Pmid(text.to_owned())),
            // A PMID has 5 to 8 digits these days; a year has 4.
            Input::SearchBox if (5..=8).contains(&text.len()) => Recognized {
                id: None,
                maybe_pmid: Some(text.to_owned()),
            },
            _ => Recognized::default(),
        };
    }
    let link = lower.contains("://") || lower.starts_with("www.");
    match doi_inside(text).filter(|_| link) {
        Some(d) => found(Identifier::Doi(d)),
        None => Recognized::default(),
    }
}

/// The single token after `label` and a colon or a space ("PMID: 1"), if `text` starts so.
fn after_label<'a>(text: &'a str, label: &str) -> Option<&'a str> {
    let head = text.get(..label.len())?;
    if !head.eq_ignore_ascii_case(label) {
        return None;
    }
    let rest = &text[label.len()..];
    // "doi.org/…" and "pmid23" aren't labels.
    if !rest.starts_with(|c: char| c == ':' || c.is_whitespace()) {
        return None;
    }
    let rest = rest.trim_start_matches(|c: char| c == ':' || c.is_whitespace());
    (!rest.is_empty() && !rest.contains(char::is_whitespace)).then_some(rest)
}

/// An identifier from a link, by its host: PubMed, PubMed Central, Europe PMC, OpenAlex and
/// doi.org.
fn from_link(text: &str) -> Option<Identifier> {
    let lower = text.to_ascii_lowercase();
    let rest = ["https://", "http://"]
        .iter()
        .find_map(|scheme| lower.strip_prefix(scheme))
        .unwrap_or(&lower);
    let rest = rest.strip_prefix("www.").unwrap_or(rest);
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let path = path.split(['?', '#']).next().unwrap_or_default();
    let segments: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
    let pmid_of = |s: &str| digits(s).map(|d| Identifier::Pmid(d.to_owned()));
    let pmcid_of = |s: &str| pmcid(s).map(Identifier::Pmcid);
    match (host, segments.as_slice()) {
        ("pubmed.ncbi.nlm.nih.gov", [id, ..]) | ("ncbi.nlm.nih.gov", ["pubmed", id, ..]) => {
            pmid_of(id)
        }
        ("ncbi.nlm.nih.gov", ["pmc", "articles", id, ..])
        | ("pmc.ncbi.nlm.nih.gov", ["articles", id, ..]) => pmcid_of(id),
        ("europepmc.org", ["article" | "abstract", "med", id, ..]) => pmid_of(id),
        ("europepmc.org", ["article" | "abstract", "pmc", id, ..]) => pmcid_of(id),
        ("openalex.org" | "api.openalex.org", [.., id]) => {
            openalex_id(id).map(Identifier::OpenAlex)
        }
        ("doi.org" | "dx.doi.org", _) => {
            doi(&format!("https://doi.org/{path}")).map(Identifier::Doi)
        }
        _ => None,
    }
}

/// A DOI inside a publisher's link: "…/doi/full/10.1002/jsr.14035", "…?id=10.1371/…".
fn doi_inside(text: &str) -> Option<String> {
    let decoded = text.replace("%2F", "/").replace("%2f", "/");
    decoded.match_indices("10.").find_map(|(at, _)| {
        let rest = &decoded[at..];
        let registrant = rest[3..].bytes().take_while(u8::is_ascii_digit).count();
        if registrant < 4 || rest.as_bytes().get(3 + registrant) != Some(&b'/') {
            return None;
        }
        let end = rest
            .find(|c: char| c.is_whitespace() || matches!(c, '&' | '#' | '"' | '<' | '>' | '?'))
            .unwrap_or(rest.len());
        let mut candidate = rest[..end].trim_end_matches(['.', ',', ';']);
        // bioRxiv and medRxiv write the version and the view on: "…/2020.03.22.002386v1.full.pdf".
        if ["biorxiv.org/", "medrxiv.org/"]
            .iter()
            .any(|host| text.contains(host))
        {
            let id = 3 + registrant + 1;
            let digits = |c: char| c.is_ascii_digit() || c == '.';
            candidate = &rest[..id + rest[id..].find(|c| !digits(c)).unwrap_or(rest.len() - id)];
        }
        // A publisher's view of the paper, after the DOI.
        for view in [
            ".pdf",
            "/full",
            "/abstract",
            "/pdf",
            "/epdf",
            "/fulltext",
            "/meta",
        ] {
            candidate = candidate.strip_suffix(view).unwrap_or(candidate);
        }
        doi(candidate)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        labels::Labels,
        sources::{AbstractPart, Author, Mesh},
    };

    fn paper(title: &str, year: i32, author: &str) -> Record {
        Record {
            title: title.into(),
            year: Some(year),
            authors: vec![Author {
                name: author.into(),
                orcid: None,
            }],
            ..Record::default()
        }
    }

    #[test]
    fn identifiers_are_normalized() {
        let doi_forms = [
            "10.1371/journal.pone.0063773",
            "https://doi.org/10.1371/JOURNAL.PONE.0063773",
            "http://dx.doi.org/10.1371/journal.pone.0063773",
            "doi:10.1371/journal.pone.0063773 ",
        ];
        for raw in doi_forms {
            assert_eq!(
                doi(raw).as_deref(),
                Some("10.1371/journal.pone.0063773"),
                "{raw}"
            );
        }
        assert_eq!(doi("not a doi"), None);
        assert_eq!(doi("10.1371"), None);
        assert_eq!(
            pmid("https://pubmed.ncbi.nlm.nih.gov/23691095").as_deref(),
            Some("23691095")
        );
        assert_eq!(pmid("PMC3656905"), None);
        let pmc = "https://www.ncbi.nlm.nih.gov/pmc/articles/3656905";
        assert_eq!(pmcid(pmc).as_deref(), Some("PMC3656905"));
        assert_eq!(pmcid("PMC3656905").as_deref(), Some("PMC3656905"));
        let work = "https://openalex.org/W2094472729";
        assert_eq!(openalex_id(work).as_deref(), Some("W2094472729"));
        assert_eq!(openalex_id("https://openalex.org/A5054768297"), None);
    }

    #[test]
    fn same_paper_by_identifier_or_likely_by_title_year_and_author() {
        let a = Record {
            pmid: Some("1".into()),
            ..paper("Meta-analysis: Melatonin.", 2013, "Eduardo Ferracioli-Oda")
        };
        let b = Record {
            pmid: Some("1".into()),
            ..Record::default()
        };
        assert_eq!(same(&a, &b), Same::Yes);

        // Case, punctuation and a year either side don't matter; the surname does.
        let c = paper("META-ANALYSIS — melatonin", 2014, "E. Ferracioli-Oda");
        assert_eq!(same(&a, &c), Same::Likely);
        assert_eq!(
            same(
                &a,
                &paper("Meta-analysis: Melatonin", 2015, "E Ferracioli-Oda")
            ),
            Same::No
        );
        assert_eq!(
            same(&a, &paper("Meta-analysis: Melatonin", 2013, "A. Qawasmi")),
            Same::No
        );

        // An identifier that differs overrules the title: a preprint and its published version.
        let preprint = Record {
            doi: Some("10.1101/x".into()),
            ..c.clone()
        };
        let published = Record {
            doi: Some("10.1371/y".into()),
            ..c
        };
        assert_eq!(same(&preprint, &published), Same::No);
    }

    fn merged(records: Vec<Record>) -> Vec<Record> {
        let mut rows = Rows::default();
        rows.add(records);
        rows.records()
    }

    #[test]
    fn rows_join_records_through_any_shared_identifier() {
        let pubmed = Record {
            sources: vec![Source::PubMed],
            pmid: Some("1".into()),
            mesh_terms: vec![Mesh {
                name: "Humans".into(),
                major: false,
            }],
            preprint: Some(false),
            ..paper("From PubMed", 2020, "A Author")
        };
        let europepmc = Record {
            sources: vec![Source::EuropePmc],
            pmid: Some("1".into()),
            doi: Some("10.1/x".into()),
            mesh_terms: vec![Mesh {
                name: "Mice".into(),
                major: true,
            }],
            preprint: Some(true),
            ..Record::default()
        };
        let openalex = Record {
            sources: vec![Source::OpenAlex],
            doi: Some("10.1/x".into()),
            openalex_id: Some("W1".into()),
            preprint: Some(false),
            ..paper("From OpenAlex", 2020, "A Author")
        };
        let other = Record {
            sources: vec![Source::OpenAlex],
            openalex_id: Some("W2".into()),
            ..paper("Another paper", 2020, "B Author")
        };
        // OpenAlex answered first, so its two rows lead; PubMed's copy joins the first in place.
        let merged = merged(vec![openalex, other.clone(), pubmed, europepmc]);
        assert_eq!(merged.len(), 2);
        let one = &merged[0];
        assert_eq!(
            one.sources,
            [Source::PubMed, Source::EuropePmc, Source::OpenAlex]
        );
        assert_eq!(
            (
                one.pmid.as_deref(),
                one.doi.as_deref(),
                one.openalex_id.as_deref()
            ),
            (Some("1"), Some("10.1/x"), Some("W1"))
        );
        assert_eq!(one.title, "From PubMed"); // PubMed first
        assert_eq!(one.mesh_terms[0].name, "Humans"); // PubMed's MeSH
        assert_eq!(one.preprint, Some(true)); // Europe PMC's preprint status
        assert_eq!(
            Record {
                labels: Labels::default(),
                ..merged[1].clone()
            },
            other
        );
    }

    /// D146: the list keeps the order rows arrived in, whatever later sources rank, and a
    /// look-alike stays apart inside the row it resembles.
    #[test]
    fn rows_keep_their_order_of_arrival() {
        let only = |source, id: &str, title: &str| Record {
            sources: vec![source],
            openalex_id: Some(id.into()),
            ..paper(title, 2020, "Z Author")
        };
        let mut rows = Rows::default();
        rows.add(vec![
            only(Source::OpenAlex, "W1", "First"),
            only(Source::OpenAlex, "W2", "Second"),
        ]);
        let pubmed = Record {
            sources: vec![Source::PubMed],
            pmid: Some("1".into()),
            ..paper("Melatonin for sleep", 2013, "E Ferracioli-Oda")
        };
        let duplicate = Record {
            sources: vec![Source::OpenAlex],
            openalex_id: Some("W9".into()),
            ..paper("Melatonin for Sleep", 2013, "Eduardo Ferracioli-Oda")
        };
        // PubMed ranks W2 first: it merges in place and nothing moves.
        let w2_from_pubmed = Record {
            sources: vec![Source::PubMed],
            pmid: Some("2".into()),
            ..only(Source::PubMed, "W2", "Second, as PubMed has it")
        };
        rows.add(vec![w2_from_pubmed, pubmed.clone()]);
        rows.add(vec![duplicate.clone()]);
        let records = rows.records();
        let titles: Vec<&str> = records.iter().map(|r| r.title.as_str()).collect();
        assert_eq!(
            titles,
            ["First", "Second, as PubMed has it", "Melatonin for sleep"]
        );
        assert_eq!(records[1].sources, [Source::PubMed, Source::OpenAlex]);
        let shown = &records[2];
        assert_eq!(shown.likely.len(), 1);
        assert_eq!(shown.likely[0].openalex_id.as_deref(), Some("W9"));
        assert_eq!(shown.openalex_id, None); // kept apart until you say they're the same
    }

    #[test]
    fn the_abstract_s_parts_come_with_its_text() {
        let part = |label: &str| AbstractPart {
            label: Some(label.into()),
            text: "x".into(),
        };
        let crossref = Record {
            sources: vec![Source::Crossref],
            r#abstract: "Crossref's".into(),
            abstract_parts: vec![part("Background")],
            ..Record::default()
        };
        let openalex = Record {
            sources: vec![Source::OpenAlex],
            r#abstract: "OpenAlex's".into(),
            ..Record::default()
        };
        let europepmc = Record {
            sources: vec![Source::EuropePmc],
            abstract_parts: vec![part("Orphan")], // parts without text never win
            ..Record::default()
        };
        let one = combine(vec![europepmc, openalex, crossref]);
        assert_eq!(
            (one.r#abstract.as_str(), one.abstract_parts.len()),
            ("OpenAlex's", 0)
        );
    }

    #[test]
    fn identifiers_are_recognised_in_every_form() {
        let doi = || Some(Identifier::Doi("10.1371/journal.pone.0063773".into()));
        let pmid = || Some(Identifier::Pmid("23691095".into()));
        let pmcid = || Some(Identifier::Pmcid("PMC3656905".into()));
        let preprint = || Some(Identifier::Doi("10.1101/2020.03.22.002386".into()));
        for (text, want) in [
            ("10.1371/journal.pone.0063773", doi()),
            (" doi:10.1371/journal.pone.0063773 ", doi()),
            ("DOI: 10.1371/journal.pone.0063773", doi()),
            ("https://doi.org/10.1371/journal.pone.0063773", doi()),
            ("doi.org/10.1371/JOURNAL.PONE.0063773", doi()),
            (
                "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0063773",
                doi(),
            ),
            (
                "https://onlinelibrary.wiley.com/doi/full/10.1371/journal.pone.0063773",
                doi(),
            ),
            (
                "https://www.example.org/x/10.1371%2Fjournal.pone.0063773/pdf",
                doi(),
            ),
            // Copied with its sentence's full stop, or a comma.
            ("10.1371/journal.pone.0063773.", doi()),
            ("doi:10.1371/journal.pone.0063773,", doi()),
            ("https://doi.org/10.1371/journal.pone.0063773.", doi()),
            (
                "https://link.springer.com/content/pdf/10.1371/journal.pone.0063773.pdf",
                doi(),
            ),
            (
                "https://onlinelibrary.wiley.com/doi/10.1371/journal.pone.0063773/full.",
                doi(),
            ),
            (
                "https://www.biorxiv.org/content/10.1101/2020.03.22.002386v1",
                preprint(),
            ),
            (
                "https://www.biorxiv.org/content/10.1101/2020.03.22.002386v1.full",
                preprint(),
            ),
            (
                "https://www.medrxiv.org/content/10.1101/2020.03.22.002386v12.full.pdf+html",
                preprint(),
            ),
            (
                "https://www.biorxiv.org/content/10.1101/2020.03.22.002386.abstract",
                preprint(),
            ),
            ("PMID 23691095", pmid()),
            ("pmid:23691095", pmid()),
            ("https://pubmed.ncbi.nlm.nih.gov/23691095/", pmid()),
            ("https://www.ncbi.nlm.nih.gov/pubmed/23691095", pmid()),
            ("https://europepmc.org/article/MED/23691095", pmid()),
            ("PMC3656905", pmcid()),
            ("pmcid: PMC3656905", pmcid()),
            ("https://pmc.ncbi.nlm.nih.gov/articles/PMC3656905/", pmcid()),
            (
                "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3656905",
                pmcid(),
            ),
            ("https://europepmc.org/article/PMC/PMC3656905", pmcid()),
            (
                "https://openalex.org/W2094472729",
                Some(Identifier::OpenAlex("W2094472729".into())),
            ),
            // Text that only looks like one.
            ("melatonin 10.1371/journal.pone.0063773", None),
            ("https://example.org/news/23691095", None),
            ("10.1371", None),
            ("PMID twelve", None),
            ("doi.org", None),
            ("Wnt signalling", None),
            ("", None),
        ] {
            let got = recognize(text, Input::Popover).id;
            assert_eq!(got, want, "{text:?}");
        }
    }

    /// D149: bare digits search in the search box (5 to 8 offer the PMID), and are a PMID in the
    /// Add by DOI or PMID popover.
    #[test]
    fn bare_digits_are_a_pmid_only_where_they_must_be() {
        let search = |text| recognize(text, Input::SearchBox);
        assert_eq!(search("2013"), Recognized::default());
        assert_eq!(search("53"), Recognized::default());
        assert_eq!(
            search("23691095"),
            Recognized {
                id: None,
                maybe_pmid: Some("23691095".into())
            }
        );
        assert_eq!(
            search("PMID 23691095").id,
            Some(Identifier::Pmid("23691095".into()))
        );
        assert_eq!(
            recognize("53", Input::Popover).id,
            Some(Identifier::Pmid("53".into()))
        );
    }
}
