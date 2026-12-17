//! Source-client tests against recorded answers, never the live APIs (docs/09). The answers are
//! in `fixtures/sources/`, listed by request in `index.json`; `record_fixtures` re-records them.

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, AtomicUsize, Ordering},
};

use serde_json::json;

use super::*;
use crate::{
    identity::{self, Same},
    labels::{Labels, PeerReview, Retraction, Species, StudyType},
    vault::Vault,
};

const QUERY: &str = "melatonin for the treatment of primary sleep disorders";
/// Ferracioli-Oda et al. 2013, PLoS One: a meta-analysis that all five sources have.
const MELATONIN: &str = "10.1371/journal.pone.0063773";
/// Wakefield et al. 1998, The Lancet: retracted in 2010.
const RETRACTED: &str = "10.1016/s0140-6736(97)11096-0";
/// A PsyArXiv preprint, withdrawn.
const WITHDRAWN: &str = "10.31234/osf.io/zaquj_v1";

fn dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("fixtures/sources")
}

/// A request as recorded: without the etiquette parameters, which come from the settings.
fn recorded(url: &str) -> String {
    let Some((base, query)) = url.split_once('?') else {
        return url.to_owned();
    };
    let kept: Vec<&str> = query
        .split('&')
        .filter(|pair| {
            let key = pair.split('=').next().unwrap_or_default();
            !["tool", "email", "mailto", "api_key"].contains(&key)
        })
        .collect();
    if kept.is_empty() {
        base.to_owned()
    } else {
        format!("{base}?{}", kept.join("&"))
    }
}

/// Plays back `fixtures/sources/`. A request that wasn't recorded fails, so a test notices when a
/// client's requests change. While `offline` is on, requests to `host` fail as without a network;
/// while `slow` is on, they answer after 300 ms.
struct Replay {
    index: BTreeMap<String, Option<String>>,
    calls: AtomicUsize,
    host: &'static str,
    offline: AtomicBool,
    slow: AtomicBool,
}

impl Replay {
    fn new(offline: Option<&'static str>) -> Self {
        let index = fs::read_to_string(dir().join("index.json")).unwrap();
        Self {
            index: serde_json::from_str(&index).unwrap(),
            calls: AtomicUsize::new(0),
            host: offline.unwrap_or("nowhere"),
            offline: AtomicBool::new(offline.is_some()),
            slow: AtomicBool::new(false),
        }
    }
}

impl Http for Replay {
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        let failed = |kind, message: String| HttpError {
            kind,
            status: None,
            body: None,
            message,
        };
        if url.contains(self.host) {
            if self.offline.load(Ordering::SeqCst) {
                return Err(failed(Failure::Offline, "offline".into()));
            }
            if self.slow.load(Ordering::SeqCst) {
                thread::sleep(Duration::from_millis(300));
            }
        }
        match self.index.get(&recorded(url)) {
            Some(Some(file)) => Ok(Some(fs::read_to_string(dir().join(file)).unwrap())),
            Some(None) => Ok(None),
            None => Err(failed(
                Failure::ServerError,
                format!("no fixture for {url}"),
            )),
        }
    }
}

impl<T: Http> Http for Arc<T> {
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
        (**self).get(url)
    }
}

fn open(http: impl Http + 'static) -> Arc<Sources> {
    let config = Config {
        email: Some("tests@example.org".into()),
        ..Config::default()
    };
    open_with(http, config)
}

fn open_with(http: impl Http + 'static, config: Config) -> Arc<Sources> {
    let mut sources = Sources::open(Path::new(":memory:"), Box::new(http), config).unwrap();
    sources.backoff = Duration::from_millis(1);
    Arc::new(sources)
}

/// The requests the tests make; `record_fixtures` records exactly these: the first page, then
/// Load more.
fn search(sources: &Arc<Sources>) -> (Mutex<Search>, Vec<SearchUpdate>) {
    let mut updates = Vec::new();
    let search = Mutex::new(Search::new(QUERY));
    sources.run(&search, &Source::SEARCH, |update| updates.push(update));
    (search, updates)
}

fn load_more(sources: &Arc<Sources>, search: &Mutex<Search>) -> Vec<SearchUpdate> {
    let mut updates = Vec::new();
    sources.run(search, &Source::SEARCH, |update| updates.push(update));
    updates
}

fn details(sources: &Sources, doi: &str) -> DetailsUpdate {
    let known = Record {
        doi: Some(doi.into()),
        ..Record::default()
    };
    sources.details(&known, false, &Source::ALL, |_| {})
}

/// One source's own record of a paper, as `details` fetched it.
fn lookup(sources: &Sources, source: Source, paper: &Record) -> Vec<Record> {
    let url = lookup_url(source, paper).unwrap();
    sources.fetch(source, &url, LOOKUP_TTL, false).unwrap().0
}

/// The PMID of `MELATONIN`, the paper whose abstract the fixtures keep (see `without_abstracts`).
const MELATONIN_PMID: &str = "23691095";

/// `body` without the abstracts of every paper but `MELATONIN`, which is CC-BY: the others are
/// their publishers' text, and this repository is public. Everything else stays as recorded.
fn without_abstracts(body: &str) -> String {
    if !body.trim_start().starts_with('<') {
        let mut answer: Value = serde_json::from_str(body).unwrap();
        strip_abstracts(&mut answer);
        return serde_json::to_string(&answer).unwrap();
    }
    // PubMed's XML: cut out each other article's <Abstract> and <OtherAbstract>.
    let options = roxmltree::ParsingOptions {
        allow_dtd: true,
        ..Default::default()
    };
    let doc = roxmltree::Document::parse_with_options(body, options).unwrap();
    // An article's first <PMID> is its own (MedlineCitation's first child); cited ones follow.
    let own_pmid = |article: &roxmltree::Node| {
        let pmid = article.descendants().find(|n| n.has_tag_name("PMID"));
        pmid.and_then(|n| n.text()) == Some(MELATONIN_PMID)
    };
    let cuts: Vec<_> = doc
        .descendants()
        .filter(|n| n.has_tag_name("PubmedArticle") && !own_pmid(n))
        .flat_map(|article| article.descendants())
        .filter(|n| n.has_tag_name("Abstract") || n.has_tag_name("OtherAbstract"))
        .map(|n| n.range())
        .collect();
    let mut out = body.to_owned();
    for cut in cuts.into_iter().rev() {
        out.replace_range(cut, "");
    }
    out
}

/// Europe PMC's `abstractText`, Crossref's `abstract` and OpenAlex's `abstract_inverted_index`,
/// removed from every record whose DOI isn't `MELATONIN`.
fn strip_abstracts(value: &mut Value) {
    match value {
        Value::Object(fields) => {
            let doi = ["doi", "DOI"]
                .iter()
                .find_map(|key| fields.get(*key)?.as_str())
                .and_then(identity::doi);
            if doi.as_deref() != Some(MELATONIN) {
                for key in ["abstractText", "abstract", "abstract_inverted_index"] {
                    fields.remove(key);
                }
            }
            fields.values_mut().for_each(strip_abstracts);
        }
        Value::Array(items) => items.iter_mut().for_each(strip_abstracts),
        _ => {}
    }
}

/// A paper whose PubMed record lists trial numbers from registries other than ClinicalTrials.gov
/// (D164): its `DataBankList` names ISRCTN.
const TRIALS_PMID: &str = "32184313";

/// Re-records the fixtures from the live APIs, after a client's requests change:
/// `cargo test -p biovault-core record_fixtures -- --ignored`. The contact email is
/// `BIOVAULT_EMAIL`, else a placeholder (Unpaywall wants one); it isn't stored in the fixtures.
/// Abstracts are cut as they're recorded (`without_abstracts`).
#[test]
#[ignore = "calls the live APIs"]
fn record_fixtures() {
    struct Recorder {
        web: Web,
        index: Mutex<BTreeMap<String, Option<String>>>,
    }
    impl Http for Recorder {
        fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
            let body = self.web.get(url)?.map(|body| without_abstracts(&body));
            let mut index = self.index.lock().unwrap();
            let key = recorded(url);
            let file = body.as_ref().map(|body| {
                let host = key.split('/').nth(2).unwrap_or_default();
                let kind = if body.trim_start().starts_with('<') {
                    "xml"
                } else {
                    "json"
                };
                let name = format!("{:02}-{host}.{kind}", index.len() + 1);
                fs::write(dir().join(&name), body).unwrap();
                name
            });
            index.insert(key, file);
            let listing = serde_json::to_string_pretty(&*index).unwrap();
            fs::write(dir().join("index.json"), listing + "\n").unwrap();
            Ok(body)
        }
    }
    for entry in fs::read_dir(dir()).unwrap() {
        let path = entry.unwrap().path();
        if path.is_file() {
            fs::remove_file(path).unwrap();
        }
    }
    let email = std::env::var("BIOVAULT_EMAIL").unwrap_or("fixtures@example.org".into());
    let recorder = Recorder {
        web: Web::default(),
        index: Mutex::default(),
    };
    let config = Config {
        email: Some(email),
        ..Config::default()
    };
    let mut sources = Sources::open(Path::new(":memory:"), Box::new(recorder), config).unwrap();
    // Europe PMC's search sometimes takes longer than the app waits; the recording may wait.
    sources.limit = Duration::from_secs(120);
    let sources = Arc::new(sources);
    let (search_, updates) = search(&sources);
    assert!(
        updates.last().unwrap().failed.is_empty(),
        "{:?}",
        updates.last()
    );
    let more = load_more(&sources, &search_);
    assert!(more.last().unwrap().failed.is_empty(), "{:?}", more.last());
    for doi in [MELATONIN, RETRACTED, WITHDRAWN] {
        let found = details(&sources, doi);
        assert!(found.failed.is_empty(), "{doi}: {:?}", found.failed);
    }
    let trial = Record {
        pmid: Some(TRIALS_PMID.into()),
        ..Record::default()
    };
    let found = sources.details(&trial, false, &Source::ALL, |_| {});
    assert!(found.failed.is_empty(), "{:?}", found.failed);
}

/// How the sources answer a key or an email they refuse (D159, D164), recorded into
/// `fixtures/errors/`: `cargo test -p biovault-core record_error_fixtures -- --ignored`. Each file
/// holds the status and the body, so `refused_keys_and_emails_are_told_apart` reads them as the
/// app would.
#[test]
#[ignore = "calls the live APIs"]
fn record_error_fixtures() {
    let errors = dir().join("../errors");
    fs::create_dir_all(&errors).unwrap();
    let web = Web::default();
    let requests = [
        (
            "openalex-refused-key",
            format!("{}&api_key=not-a-real-key", openalex::search_url(QUERY, 1)),
        ),
        (
            "unpaywall-refused-email",
            format!("{}?email=not-an-email", unpaywall::url(MELATONIN)),
        ),
    ];
    for (name, url) in requests {
        let answer = match web.get(&url) {
            Ok(body) => json!({"status": 200, "body": body}),
            Err(e) => json!({"status": e.status, "body": e.body, "message": e.message}),
        };
        let text = serde_json::to_string_pretty(&answer).unwrap();
        fs::write(errors.join(format!("{name}.json")), text + "\n").unwrap();
    }
}

/// F-01's "done when": the same paper from all three sources shows once, and results appear
/// as each source answers. D146: the rows keep the order they arrived in.
#[test]
fn a_search_shows_a_paper_found_by_all_three_sources_once() {
    let (_, updates) = search(&open(Replay::new(None)));
    let pending: Vec<usize> = updates.iter().map(|u| u.pending.len()).collect();
    assert_eq!(pending, [3, 2, 1, 0]);
    let first = &updates[1].results;
    let from_first: Vec<&Source> = first.iter().flat_map(|r| &r.sources).collect();
    assert!(
        from_first.iter().all(|s| *s == from_first[0]),
        "one source first"
    );

    let last = updates.last().unwrap();
    assert!(last.failed.is_empty(), "{:?}", last.failed);
    // The first source's rows lead, in its own order: later answers merged into them in place.
    for (i, row) in first.iter().enumerate() {
        assert_eq!(
            identity::same(&last.results[i], row),
            Same::Yes,
            "row {i} moved"
        );
    }
    let melatonin = Record {
        doi: Some(MELATONIN.into()),
        ..Record::default()
    };
    let hits: Vec<&Record> = last
        .results
        .iter()
        .filter(|r| identity::same(r, &melatonin) == Same::Yes)
        .collect();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].sources, Source::SEARCH);
    assert_eq!(hits[0].labels.study_type, StudyType::MetaAnalysis);
    // OpenAlex also lists two reprints (FOCUS, 2014 and 2018) with the same title and authors:
    // their own DOIs keep them apart, so nothing else is taken for this paper.
    let alike = last
        .results
        .iter()
        .filter(|r| identity::same(r, hits[0]) != Same::No);
    assert_eq!(alike.count(), 1);
    // Each source says how many hits it has, and that there's more to load.
    assert_eq!(last.pages.len(), 3);
    assert!(last.pages.iter().all(|p| p.more && p.total > Some(25)));
}

/// D146: Load more asks each source for its next page, and the first page's rows stay put.
#[test]
fn load_more_appends_each_source_s_next_page() {
    let sources = open(Replay::new(None));
    let (search_, updates) = search(&sources);
    let first = updates.last().unwrap().results.clone();
    let more = load_more(&sources, &search_);
    let last = more.last().unwrap();
    assert!(last.failed.is_empty(), "{:?}", last.failed);
    assert!(last.results.len() > first.len());
    for (i, row) in first.iter().enumerate() {
        assert_eq!(identity::same(&last.results[i], row), Same::Yes, "row {i}");
    }
}

#[test]
fn a_failing_source_leaves_a_notice_and_the_others_results() {
    let (_, updates) = search(&open(Replay::new(Some("europepmc"))));
    let last = updates.last().unwrap();
    assert!(last.pending.is_empty());
    assert_eq!(last.failed.len(), 1);
    assert_eq!(
        (last.failed[0].source, last.failed[0].kind),
        (Source::EuropePmc, Failure::Offline)
    );
    let melatonin = last
        .results
        .iter()
        .find(|r| r.doi.as_deref() == Some(MELATONIN));
    assert_eq!(
        melatonin.unwrap().sources,
        [Source::PubMed, Source::OpenAlex]
    );
}

/// D146: a source past its time limit counts as failed and its late answer is dropped; Retry
/// asks it alone, and its rows join without moving the others.
#[test]
fn a_slow_source_times_out_and_can_be_retried_alone() {
    let replay = Arc::new(Replay::new(Some("europepmc")));
    replay.offline.store(false, Ordering::SeqCst);
    replay.slow.store(true, Ordering::SeqCst);
    // A key lets PubMed's two requests go 100 ms apart, well inside the limit.
    let config = Config {
        ncbi_api_key: Some("test".into()),
        ..Config::default()
    };
    let mut sources =
        Sources::open(Path::new(":memory:"), Box::new(Arc::clone(&replay)), config).unwrap();
    sources.limit = Duration::from_millis(250);
    let sources = Arc::new(sources);
    let (search_, updates) = search(&sources);
    let last = updates.last().unwrap();
    assert_eq!(
        last.failed
            .iter()
            .map(|f| (f.source, f.kind))
            .collect::<Vec<_>>(),
        [(Source::EuropePmc, Failure::TimedOut)]
    );
    let before = last.results.clone();
    thread::sleep(Duration::from_millis(300)); // the late answer arrives and is dropped
    assert_eq!(search_.lock().unwrap().update().results.len(), before.len());

    replay.slow.store(false, Ordering::SeqCst);
    let mut retried = Vec::new();
    sources.run(&search_, &[Source::EuropePmc], |u| retried.push(u));
    assert_eq!(retried[0].pending, [Source::EuropePmc]); // asked alone
    let last = retried.last().unwrap();
    assert!(last.failed.is_empty());
    for (i, row) in before.iter().enumerate() {
        assert_eq!(identity::same(&last.results[i], row), Same::Yes, "row {i}");
    }
    assert!(
        last.results
            .iter()
            .any(|r| r.sources.contains(&Source::EuropePmc))
    );
}

#[test]
fn details_combine_every_source_and_label_the_paper() {
    let found = details(&open(Replay::new(None)), MELATONIN);
    assert!(found.failed.is_empty(), "{:?}", found.failed);
    assert!(found.found);
    let paper = found.record;
    assert_eq!(paper.sources, Source::ALL);
    let ids = (
        paper.pmid.as_deref(),
        paper.pmcid.as_deref(),
        paper.openalex_id.as_deref(),
    );
    assert_eq!(
        ids,
        (Some("23691095"), Some("PMC3656905"), Some("W2094472729"))
    );
    assert!(
        paper.title.starts_with("Meta-analysis: melatonin"),
        "{}",
        paper.title
    ); // PubMed's
    assert!(
        paper.r#abstract.starts_with("STUDY OBJECTIVES: "),
        "{}",
        paper.r#abstract
    );
    // D150: PubMed's labelled parts, from the record the text came from.
    let first = &paper.abstract_parts[0];
    assert_eq!(first.label.as_deref(), Some("STUDY OBJECTIVES"));
    assert!(!first.text.starts_with("STUDY OBJECTIVES"));
    assert!(paper.r#abstract.contains(&first.text));
    assert_eq!(paper.authors[0].name, "Eduardo Ferracioli-Oda");
    assert_eq!(paper.year, Some(2013));
    assert!(
        paper
            .mesh_terms
            .iter()
            .any(|m| m.name == "Melatonin" && m.major)
    );
    assert!(
        paper
            .openalex_topics
            .iter()
            .any(|t| t.field == "Neuroscience")
    );
    assert!(!paper.referenced_works.is_empty());
    assert!(paper.best_oa_url.is_some());
    assert!(paper.oa_checked_at.is_some()); // D153: Unpaywall answered
    let labels = Labels {
        study_type: StudyType::MetaAnalysis,
        species: Species::Human,
        peer_review: PeerReview::PeerReviewed,
        retraction: Retraction::Clear,
    };
    assert_eq!(paper.labels, labels);
}

/// D153: the lookup reports each source as it joins and answers. Looking up by DOI, PubMed can't
/// be asked until another source gives the PMID, so it joins partway.
#[test]
fn details_report_each_source_as_it_joins_and_answers() {
    let sources = open(Replay::new(None));
    let known = Record {
        doi: Some(MELATONIN.into()),
        ..Record::default()
    };
    let mut seen: Vec<Vec<Source>> = Vec::new();
    let last = sources.details(&known, false, &Source::ALL, |u| {
        seen.push(u.pending.clone())
    });
    assert!(!seen[0].contains(&Source::PubMed));
    assert_eq!(seen[0].len(), 4);
    assert!(seen.iter().any(|pending| pending.contains(&Source::PubMed)));
    assert!(last.pending.is_empty());
    // Each update after the first is one answer (and maybe a source joining).
    assert_eq!(seen.len(), 1 + 5);

    // A Retry asks only the sources named.
    let mut asked = Vec::new();
    sources.details(&last.record, false, &[Source::Unpaywall], |u| {
        asked.extend(u.pending.clone())
    });
    asked.dedup();
    assert_eq!(asked, [Source::Unpaywall]);
}

/// D153: when Unpaywall fails or can't be asked, the date of its last answer stays as it was.
#[test]
fn unpaywall_s_date_is_kept_when_it_isn_t_asked() {
    let sources = open_with(Replay::new(None), Config::default());
    let known = Record {
        doi: Some(MELATONIN.into()),
        oa_checked_at: Some(1_700_000_000_000),
        best_oa_url: Some("https://example.org/old.pdf".into()),
        ..Record::default()
    };
    let found = sources.details(&known, false, &Source::ALL, |_| {});
    assert_eq!(
        found
            .failed
            .iter()
            .map(|f| (f.source, f.kind))
            .collect::<Vec<_>>(),
        [(Source::Unpaywall, Failure::NoEmail)]
    );
    assert_eq!(found.record.oa_checked_at, Some(1_700_000_000_000));
    assert_eq!(
        found.record.best_oa_url.as_deref(),
        Some("https://example.org/old.pdf")
    );
    assert_eq!(found.record.pmid.as_deref(), Some("23691095")); // the others answered
}

#[test]
fn every_client_reads_the_same_paper() {
    let sources = open(Replay::new(None));
    let paper = details(&sources, MELATONIN).record;
    for source in Source::ALL {
        let records = lookup(&sources, source, &paper);
        assert_eq!(records.len(), 1, "{source:?}");
        let r = &records[0];
        assert_eq!(r.doi.as_deref(), Some(MELATONIN), "{source:?}");
        if source == Source::Unpaywall {
            assert!(r.best_oa_url.is_some());
            continue;
        }
        let title = r.title.to_lowercase();
        assert!(
            title.starts_with("meta-analysis: melatonin"),
            "{source:?}: {title}"
        );
        assert_eq!(r.year, Some(2013), "{source:?}");
        assert!(r.authors[0].name.ends_with("Ferracioli-Oda"), "{source:?}");
        assert_eq!(r.preprint, Some(false), "{source:?}");
        // The Results section, behind a bare `<` in Europe PMC's marked-up abstract. Crossref
        // has no abstract of this paper.
        let results = "p<0.001) and increasing total sleep time";
        assert!(
            source == Source::Crossref || r.r#abstract.contains(results),
            "{source:?}: {}",
            r.r#abstract
        );
    }
    // D150: Europe PMC's `<h4>` headings become labelled parts.
    let europepmc = &lookup(&sources, Source::EuropePmc, &paper)[0];
    assert!(
        europepmc.abstract_parts.len() > 1,
        "{:?}",
        europepmc.abstract_parts
    );
    assert!(europepmc.abstract_parts.iter().all(|p| p.label.is_some()));
}

#[test]
fn online_asks_once_and_tells_offline_from_an_error_answer() {
    struct Answers(Mutex<Vec<std::result::Result<Option<String>, HttpError>>>);
    impl Http for Answers {
        fn get(&self, _: &str) -> std::result::Result<Option<String>, HttpError> {
            self.0.lock().unwrap().remove(0)
        }
    }
    let error = |kind| HttpError {
        kind,
        status: None,
        body: None,
        message: String::new(),
    };
    let sources = open(Answers(Mutex::new(vec![
        Ok(Some("{}".into())),
        Err(HttpError::status(503, String::new())),
        Err(error(Failure::Offline)),
        Err(error(Failure::TimedOut)),
    ])));
    assert!(sources.online());
    // A source that answers, even with an error, means the internet is there (D178).
    assert!(sources.online());
    assert!(!sources.online());
    assert!(!sources.online());
}

/// A dead uplink swallows requests instead of refusing them: the check doesn't wait out the
/// request's own 30 s (D178).
#[test]
fn online_gives_up_on_a_connection_that_never_answers() {
    struct Dead;
    impl Http for Dead {
        fn get(&self, _: &str) -> std::result::Result<Option<String>, HttpError> {
            thread::sleep(Duration::from_secs(2));
            Ok(Some("{}".into()))
        }
    }
    let mut sources = open(Dead);
    Arc::get_mut(&mut sources).unwrap().limit = Duration::from_millis(20);
    let asked = Instant::now();
    assert!(!sources.online());
    assert!(asked.elapsed() < Duration::from_secs(1));
}

#[test]
fn a_retracted_paper_is_labelled_retracted() {
    let sources = open(Replay::new(None));
    let found = details(&sources, RETRACTED);
    assert!(found.failed.is_empty(), "{:?}", found.failed);
    let paper = found.record;
    assert_eq!(paper.labels.retraction, Retraction::Retracted);
    // Each source that reports retractions reports this one.
    for source in [
        Source::PubMed,
        Source::EuropePmc,
        Source::OpenAlex,
        Source::Crossref,
    ] {
        let records = lookup(&sources, source, &paper);
        let retracted = records
            .iter()
            .any(|r| r.notices.contains(&Notice::Retracted));
        assert!(retracted, "{source:?}");
    }
}

/// A saved paper keeps its labels, not the notices behind them, so a lookup must not read a source
/// that didn't answer as one that found nothing: a retracted paper would stop saying so.
#[test]
fn a_partial_lookup_never_clears_a_label() {
    let online = open(Replay::new(None));
    let retry = [Source::Unpaywall];
    for doi in [RETRACTED, WITHDRAWN, MELATONIN] {
        let full = details(&online, doi).record;
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let id = vault.save(&full).unwrap();
        let saved = vault.record_of(id).unwrap();
        assert_eq!(saved.labels, full.labels, "{doi}");
        let after = |sources: &Sources, only: &[Source]| {
            let last = sources.details(&saved, true, only, |update| {
                // Nor for a moment, between two answers.
                assert_eq!(update.record.labels.retraction, saved.labels.retraction);
            });
            last.record.labels
        };
        assert_eq!(
            after(&online, &retry),
            saved.labels,
            "{doi}: Unpaywall alone"
        );
        for host in ["eutils", "ebi.ac.uk", "openalex", "crossref"] {
            let some = open(Replay::new(Some(host)));
            let now = after(&some, &Source::ALL);
            assert_eq!(now.retraction, saved.labels.retraction, "{doi}: no {host}");
            assert_eq!(
                now.peer_review, saved.labels.peer_review,
                "{doi}: no {host}"
            );
        }

        // Joining a look-alike no source flags keeps it too.
        let alike = Record {
            sources: vec![Source::PubMed],
            ..Record::default()
        };
        vault.join(id, &alike).unwrap();
        let joined = vault.record_of(id).unwrap().labels;
        assert_eq!(joined.retraction, saved.labels.retraction, "{doi}: joined");
    }
}

/// When every source that reports notices has answered and none does, the old label goes.
#[test]
fn a_whole_lookup_can_clear_a_label() {
    let sources = open(Replay::new(None));
    let full = details(&sources, MELATONIN).record;
    let mut wrong = full.clone();
    wrong.labels.retraction = Retraction::Retracted;
    let mut vault = Vault::open(Path::new(":memory:")).unwrap();
    let id = vault.save(&wrong).unwrap();
    let known = vault.record_of(id).unwrap();
    let last = sources.details(&known, true, &Source::ALL, |_| {});
    assert_eq!(last.record.labels, full.labels);
}

#[test]
fn a_withdrawn_preprint_is_labelled_withdrawn() {
    let found = details(&open(Replay::new(None)), WITHDRAWN);
    assert!(found.failed.is_empty(), "{:?}", found.failed);
    let labels = (
        found.record.labels.peer_review,
        found.record.labels.retraction,
    );
    assert_eq!(
        labels,
        (PeerReview::Preprint, Retraction::WithdrawnPreprint)
    );
    assert_eq!(found.record.labels.study_type, StudyType::PreprintOther);
}

/// D164: PubMed's data banks give every registry's numbers, not other banks'.
#[test]
fn every_registry_s_trial_numbers_are_kept() {
    let sources = open(Replay::new(None));
    let trial = Record {
        pmid: Some(TRIALS_PMID.into()),
        ..Record::default()
    };
    let found = sources.details(&trial, false, &Source::ALL, |_| {});
    assert!(
        found
            .record
            .trial_ids
            .iter()
            .any(|id| id.starts_with("ISRCTN")),
        "{:?}",
        found.record.trial_ids
    );
    let xml = r#"<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID>1</PMID><Article>
        <ArticleTitle>T</ArticleTitle><DataBankList>
        <DataBank><DataBankName>ISRCTN</DataBankName><AccessionNumberList>
        <AccessionNumber>ISRCTN12345678</AccessionNumber></AccessionNumberList></DataBank>
        <DataBank><DataBankName>GENBANK</DataBankName><AccessionNumberList>
        <AccessionNumber>AB123456</AccessionNumber></AccessionNumberList></DataBank>
        <DataBank><DataBankName>UMIN CTR</DataBankName><AccessionNumberList>
        <AccessionNumber>UMIN000012345</AccessionNumber></AccessionNumberList></DataBank>
        </DataBankList></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>"#;
    let record = &pubmed::parse(xml).unwrap()[0];
    assert_eq!(record.trial_ids, ["ISRCTN12345678", "UMIN000012345"]);
}

#[test]
fn answers_are_cached_without_the_contact_email() {
    let replay = Arc::new(Replay::new(None));
    let sources = open(Arc::clone(&replay));
    let expired = "INSERT INTO api_cache (url, body, expires_at) VALUES ('old', '{}', 1)";
    sources.cache.lock().unwrap().execute(expired, []).unwrap();
    search(&sources);
    let calls = replay.calls.load(Ordering::SeqCst);
    assert_eq!(calls, 4); // esearch, efetch, Europe PMC, OpenAlex
    search(&sources);
    assert_eq!(replay.calls.load(Ordering::SeqCst), calls);
    // Refresh details skips the cache (D90 (4)).
    details(&sources, MELATONIN);
    let looked_up = replay.calls.load(Ordering::SeqCst);
    details(&sources, MELATONIN);
    assert_eq!(replay.calls.load(Ordering::SeqCst), looked_up);
    let known = Record {
        doi: Some(MELATONIN.into()),
        ..Record::default()
    };
    sources.details(&known, true, &Source::ALL, |_| {});
    assert_eq!(
        replay.calls.load(Ordering::SeqCst),
        looked_up + (looked_up - calls)
    );

    let cache = sources.cache.lock().unwrap();
    let mut urls = cache.prepare("SELECT url FROM api_cache").unwrap();
    let urls: Vec<String> = urls
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(|url| url.unwrap())
        .collect();
    assert!(!urls.contains(&"old".to_owned()), "{urls:?}"); // the expired answer went
    assert!(
        urls.iter().all(|url| !url.contains("example.org")),
        "{urls:?}"
    );
}

#[test]
fn unpaywall_needs_a_contact_email() {
    let sources = open_with(Replay::new(None), Config::default());
    let found = details(&sources, MELATONIN);
    assert_eq!(found.failed.len(), 1, "{:?}", found.failed);
    assert_eq!(
        (found.failed[0].source, found.failed[0].kind),
        (Source::Unpaywall, Failure::NoEmail)
    );
    assert_eq!(found.record.best_oa_url, None);
    assert_eq!(found.record.oa_checked_at, None);
    assert_eq!(found.record.pmid.as_deref(), Some("23691095")); // the others answered
}

#[test]
fn a_failed_request_is_tried_again() {
    /// Can't connect once, then answers.
    struct Flaky(AtomicUsize);
    impl Http for Flaky {
        fn get(&self, _: &str) -> std::result::Result<Option<String>, HttpError> {
            match self.0.fetch_add(1, Ordering::SeqCst) {
                0 => Err(HttpError {
                    kind: Failure::Offline,
                    status: None,
                    body: None,
                    message: "connection refused".into(),
                }),
                _ => Ok(Some("{}".into())),
            }
        }
    }
    let sources = open(Flaky(AtomicUsize::new(0)));
    let body = sources.get(
        Source::EuropePmc,
        "https://example.org/x",
        SEARCH_TTL,
        false,
        |body| Ok(body.to_owned()),
    );
    assert_eq!(body.unwrap().map(|(b, _)| b).as_deref(), Some("{}"));
}

#[test]
fn an_error_answer_is_asked_again_not_cached() {
    /// NCBI failing inside a normal answer (HTTP 200), then answering.
    struct Hiccup(AtomicUsize);
    impl Http for Hiccup {
        fn get(&self, _: &str) -> std::result::Result<Option<String>, HttpError> {
            let answer = match self.0.fetch_add(1, Ordering::SeqCst) {
                0 => r#"{"esearchresult": {"ERROR": "Search Backend failed"}}"#,
                _ => r#"{"esearchresult": {"count": "1", "idlist": ["23691095"]}}"#,
            };
            Ok(Some(answer.into()))
        }
    }
    let sources = open(Hiccup(AtomicUsize::new(0)));
    let url = pubmed::search_url(QUERY, 0);
    let first = sources.get(Source::PubMed, &url, SEARCH_TTL, false, pubmed::ids);
    let error = first.unwrap_err();
    assert_eq!(error.kind, Failure::Unreadable);
    assert!(error.message.contains("Search Backend failed"), "{error}");
    let second = sources.get(Source::PubMed, &url, SEARCH_TTL, false, pubmed::ids);
    assert_eq!(
        second.unwrap().map(|(ids, _)| ids),
        Some((vec!["23691095".to_owned()], Some(1)))
    );

    let efetch_error =
        "<eFetchResult><ERROR>Supplied id parameter is empty.</ERROR></eFetchResult>";
    let error = pubmed::parse(efetch_error).unwrap_err().to_string();
    assert!(error.contains("id parameter is empty"), "{error}");
}

/// D159, D164: each failure keeps its kind, from the status and, where the status isn't enough,
/// the body the source sent, as recorded by `record_error_fixtures`.
#[test]
fn refused_keys_and_emails_are_told_apart() {
    let kind = |status, body: &str| HttpError::status(status, body.into()).kind;
    assert_eq!(kind(429, ""), Failure::RateLimited);
    assert_eq!(kind(503, ""), Failure::ServerError);
    assert_eq!(kind(401, ""), Failure::Rejected);
    let errors = dir().join("../errors");
    for name in ["openalex-refused-key", "unpaywall-refused-email"] {
        let text = fs::read_to_string(errors.join(format!("{name}.json"))).unwrap();
        let answer: Value = serde_json::from_str(&text).unwrap();
        let status = answer["status"].as_u64().unwrap() as u16;
        let body = answer["body"].as_str().unwrap_or_default();
        assert_eq!(
            kind(status, body),
            Failure::Rejected,
            "{name}: {status} {body}"
        );
    }
}

#[test]
fn each_source_keeps_to_its_rate_limit() {
    let sources = open(Replay::new(None));
    let start = Instant::now();
    for _ in 0..3 {
        sources.wait_turn(Source::PubMed); // 3 a second without an API key
    }
    assert!(start.elapsed() >= Duration::from_millis(680));
    let start = Instant::now();
    sources.wait_turn(Source::OpenAlex); // not held up by PubMed's turns
    assert!(start.elapsed() < Duration::from_millis(100));
}

#[test]
fn helpers() {
    assert_eq!(encode("a b/c(1)"), "a%20b%2Fc%281%29");
    assert_eq!(encode_doi(RETRACTED), "10.1016/s0140-6736%2897%2911096-0");
    assert_eq!(strip_tags("<h4>Aims</h4>To <i>test</i>."), "Aims To test.");
    assert_eq!(
        strip_tags("<jats:p>In <jats:italic>vitro</jats:italic></jats:p>"),
        "In vitro"
    );
    assert_eq!(
        strip_tags("p &lt; 0.05 &amp;lt; R&amp;D"),
        "p < 0.05 &lt; R&D"
    );
    // A bare `<` opens no tag: nothing up to the next `>` may vanish.
    let bare = "p<0.001 and n <or= 65, P < .05.<h4>Results</h4>x<y>1";
    assert_eq!(
        strip_tags(bare),
        "p<0.001 and n <or= 65, P < .05. Results x 1"
    );
    assert_eq!(strip_tags("5 < 6 <"), "5 < 6 <");
    let text = "NCT01234567, NCT0123456, NCT012345678 and (NCT07654321)";
    assert_eq!(trial_ids(text), ["NCT01234567", "NCT07654321"]);
}

/// D160, D164: numbers with a registry's own prefix are found in abstracts; an EudraCT number
/// only after its word.
#[test]
fn trial_numbers_from_every_registry_in_an_abstract() {
    let text = "Registered as ISRCTN12345678, ACTRN12610000123456 and DRKS00012345; also \
                ChiCTR2000029308 and ChiCTR-TRC-12002405. EudraCT number: 2004-000123-45. \
                Not these: XISRCTN12345678, 2019-001234-56, DRKS0001234.";
    assert_eq!(
        trial_ids(text),
        [
            "ISRCTN12345678",
            "ACTRN12610000123456",
            "DRKS00012345",
            "ChiCTR2000029308",
            "ChiCTR-TRC-12002405",
            "2004-000123-45"
        ]
    );
}

/// A letter of several bytes ("–", "≥") near the word "EudraCT" mustn't crash the reading.
#[test]
fn trial_numbers_next_to_letters_of_several_bytes() {
    for pad in 0..8 {
        let text = format!("EudraCT{}: 2004-000123-45 – ≥ µg", " ".repeat(pad));
        assert_eq!(trial_ids(&text), ["2004-000123-45"], "{pad}");
        let text = format!("EudraCT {}–––––––––––––– µ ≥", "x".repeat(30 + pad));
        assert!(trial_ids(&text).is_empty());
    }
}

/// D150: a structured abstract's parts; an abstract without headings has none.
#[test]
fn labelled_parts_of_a_structured_abstract() {
    let parts = labelled_parts(
        "Lead in.<h4>Methods</h4>We <i>did</i> it.<h4>Results</h4>It worked.",
        "<h4>",
        "</h4>",
    );
    let got: Vec<(Option<&str>, &str)> = parts
        .iter()
        .map(|p| (p.label.as_deref(), p.text.as_str()))
        .collect();
    assert_eq!(
        got,
        [
            (None, "Lead in."),
            (Some("Methods"), "We did it."),
            (Some("Results"), "It worked.")
        ]
    );
    let jats = "<jats:title>Abstract</jats:title><jats:p>Just text.</jats:p>";
    assert!(labelled_parts(jats, "<jats:title>", "</jats:title>").is_empty());
    assert!(labelled_parts("Plain text.", "<h4>", "</h4>").is_empty());
}
