//! Source-client tests against recorded answers, never the live APIs (docs/09). The answers are
//! in `fixtures/sources/`, listed by request in `index.json`; `record_fixtures` re-records them.

use std::{
    fs,
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    },
};

use super::*;
use crate::{
    identity::{self, Same},
    labels::{Labels, PeerReview, Retraction, Species, StudyType},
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
/// client's requests change. `offline`: requests to this host fail, as without a network.
struct Replay {
    index: BTreeMap<String, Option<String>>,
    calls: AtomicUsize,
    offline: Option<&'static str>,
}

impl Replay {
    fn new(offline: Option<&'static str>) -> Self {
        let index = fs::read_to_string(dir().join("index.json")).unwrap();
        Self {
            index: serde_json::from_str(&index).unwrap(),
            calls: AtomicUsize::new(0),
            offline,
        }
    }
}

impl Http for Replay {
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
        self.calls.fetch_add(1, Ordering::SeqCst);
        let failed = |message: String| HttpError {
            retry: false,
            message,
        };
        if self.offline.is_some_and(|host| url.contains(host)) {
            return Err(failed("offline".into()));
        }
        match self.index.get(&recorded(url)) {
            Some(Some(file)) => Ok(Some(fs::read_to_string(dir().join(file)).unwrap())),
            Some(None) => Ok(None),
            None => Err(failed(format!("no fixture for {url}"))),
        }
    }
}

impl<T: Http> Http for Arc<T> {
    fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
        (**self).get(url)
    }
}

fn open(http: impl Http + 'static) -> Sources {
    let config = Config {
        email: Some("tests@example.org".into()),
        ..Config::default()
    };
    Sources::open(Path::new(":memory:"), Box::new(http), config).unwrap()
}

/// The requests the tests make; `record_fixtures` records exactly these.
fn search(sources: &Sources) -> Vec<SearchUpdate> {
    let mut updates = Vec::new();
    sources.search(QUERY, |update| updates.push(update.clone()));
    updates
}

fn details(sources: &Sources, doi: &str) -> (Record, Vec<(Source, String)>) {
    sources.details(&Record {
        doi: Some(doi.into()),
        ..Record::default()
    })
}

/// One source's own record of a paper, as `details` fetched it.
fn lookup(sources: &Sources, source: Source, paper: &Record) -> Vec<Record> {
    let url = lookup_url(source, paper).unwrap();
    sources.fetch(source, &url, LOOKUP_TTL).unwrap()
}

/// Re-records the fixtures from the live APIs, after a client's requests change:
/// `cargo test -p biovault-core record_fixtures -- --ignored`. The contact email is
/// `BIOVAULT_EMAIL`, else a placeholder (Unpaywall wants one); it isn't stored in the fixtures.
#[test]
#[ignore = "calls the live APIs"]
fn record_fixtures() {
    struct Recorder {
        web: Web,
        index: Mutex<BTreeMap<String, Option<String>>>,
    }
    impl Http for Recorder {
        fn get(&self, url: &str) -> std::result::Result<Option<String>, HttpError> {
            let body = self.web.get(url)?;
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
    let _ = fs::remove_dir_all(dir());
    fs::create_dir_all(dir()).unwrap();
    let email = std::env::var("BIOVAULT_EMAIL").unwrap_or("fixtures@example.org".into());
    let recorder = Recorder {
        web: Web::default(),
        index: Mutex::default(),
    };
    let config = Config {
        email: Some(email),
        ..Config::default()
    };
    let sources = Sources::open(Path::new(":memory:"), Box::new(recorder), config).unwrap();
    let last = search(&sources).pop().unwrap();
    assert!(last.failed.is_empty(), "{:?}", last.failed);
    for doi in [MELATONIN, RETRACTED, WITHDRAWN] {
        let (_, failed) = details(&sources, doi);
        assert!(failed.is_empty(), "{doi}: {failed:?}");
    }
}

/// F-01's "done when": the same paper from all three sources shows once, and results appear
/// as each source answers.
#[test]
fn a_search_shows_a_paper_found_by_all_three_sources_once() {
    let updates = search(&open(Replay::new(None)));
    let pending: Vec<usize> = updates.iter().map(|u| u.pending.len()).collect();
    assert_eq!(pending, [2, 1, 0]);
    let first: Vec<&Source> = updates[0].results.iter().flat_map(|r| &r.sources).collect();
    assert!(first.iter().all(|s| *s == first[0]), "one source first");

    let last = updates.last().unwrap();
    assert!(last.failed.is_empty(), "{:?}", last.failed);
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
    // OpenAlex also lists two reprints (FOCUS, 2014 and 2018) with the same title and authors:
    // their own DOIs keep them apart, so nothing else is taken for this paper.
    let alike = last
        .results
        .iter()
        .filter(|r| identity::same(r, hits[0]) != Same::No);
    assert_eq!(alike.count(), 1);
    // First in PubMed's ranking and found by all three: first in the list.
    assert_eq!(last.results[0].doi.as_deref(), Some(MELATONIN));
    assert_eq!(last.results[0].labels.study_type, StudyType::MetaAnalysis);
}

#[test]
fn a_failing_source_leaves_a_notice_and_the_others_results() {
    let updates = search(&open(Replay::new(Some("europepmc"))));
    let last = updates.last().unwrap();
    assert!(last.pending.is_empty());
    assert_eq!(last.failed.len(), 1);
    assert_eq!(last.failed[0].0, Source::EuropePmc);
    assert!(last.failed[0].1.contains("offline"), "{}", last.failed[0].1);
    let melatonin = last
        .results
        .iter()
        .find(|r| r.doi.as_deref() == Some(MELATONIN));
    assert_eq!(
        melatonin.unwrap().sources,
        [Source::PubMed, Source::OpenAlex]
    );
}

#[test]
fn details_combine_every_source_and_label_the_paper() {
    let (paper, failed) = details(&open(Replay::new(None)), MELATONIN);
    assert!(failed.is_empty(), "{failed:?}");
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
    let labels = Labels {
        study_type: StudyType::MetaAnalysis,
        species: Species::Human,
        peer_review: PeerReview::PeerReviewed,
        retraction: Retraction::Clear,
    };
    assert_eq!(paper.labels, labels);
}

#[test]
fn every_client_reads_the_same_paper() {
    let sources = open(Replay::new(None));
    let (paper, _) = details(&sources, MELATONIN);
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
    }
}

#[test]
fn a_retracted_paper_is_labelled_retracted() {
    let sources = open(Replay::new(None));
    let (paper, failed) = details(&sources, RETRACTED);
    assert!(failed.is_empty(), "{failed:?}");
    assert_eq!(paper.labels.retraction, Retraction::Retracted);
    // Each source that reports retractions reports this one.
    for source in [Source::PubMed, Source::EuropePmc, Source::Crossref] {
        let records = lookup(&sources, source, &paper);
        let retracted = records
            .iter()
            .any(|r| r.notices.contains(&Notice::Retracted));
        assert!(retracted, "{source:?}");
    }
}

#[test]
fn a_withdrawn_preprint_is_labelled_withdrawn() {
    let (paper, failed) = details(&open(Replay::new(None)), WITHDRAWN);
    assert!(failed.is_empty(), "{failed:?}");
    let labels = (paper.labels.peer_review, paper.labels.retraction);
    assert_eq!(
        labels,
        (PeerReview::Preprint, Retraction::WithdrawnPreprint)
    );
    assert_eq!(paper.labels.study_type, StudyType::PreprintOther);
}

#[test]
fn answers_are_cached_without_the_contact_email() {
    let replay = Arc::new(Replay::new(None));
    let sources = open(Arc::clone(&replay));
    search(&sources);
    let calls = replay.calls.load(Ordering::SeqCst);
    assert_eq!(calls, 4); // esearch, efetch, Europe PMC, OpenAlex
    search(&sources);
    assert_eq!(replay.calls.load(Ordering::SeqCst), calls);

    let cache = sources.cache.lock().unwrap();
    let mut urls = cache.prepare("SELECT url FROM api_cache").unwrap();
    let urls: Vec<String> = urls
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(|url| url.unwrap())
        .collect();
    assert_eq!(urls.len(), 4);
    assert!(
        urls.iter().all(|url| !url.contains("example.org")),
        "{urls:?}"
    );
}

#[test]
fn unpaywall_needs_a_contact_email() {
    let http = Box::new(Replay::new(None));
    let sources = Sources::open(Path::new(":memory:"), http, Config::default()).unwrap();
    let (paper, failed) = details(&sources, MELATONIN);
    assert_eq!(failed.len(), 1, "{failed:?}");
    assert_eq!(failed[0].0, Source::Unpaywall);
    assert_eq!(paper.best_oa_url, None);
    assert_eq!(paper.pmid.as_deref(), Some("23691095")); // the others answered
}

#[test]
fn a_failed_request_is_tried_again() {
    /// Times out once, then answers.
    struct Flaky(AtomicUsize);
    impl Http for Flaky {
        fn get(&self, _: &str) -> std::result::Result<Option<String>, HttpError> {
            match self.0.fetch_add(1, Ordering::SeqCst) {
                0 => Err(HttpError {
                    retry: true,
                    message: "timed out".into(),
                }),
                _ => Ok(Some("{}".into())),
            }
        }
    }
    let sources = open(Flaky(AtomicUsize::new(0)));
    let body = sources.get(Source::EuropePmc, "https://example.org/x", SEARCH_TTL);
    assert_eq!(body.unwrap().as_deref(), Some("{}"));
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
    let text = "NCT01234567, NCT0123456, NCT012345678 and (NCT07654321)";
    assert_eq!(trial_ids(text), ["NCT01234567", "NCT07654321"]);
}
