//! One identity per paper (docs/06 § Identity merge, D71): identifiers normalized, and the
//! records several sources return for one paper combined into one.

use std::collections::BTreeMap;

use crate::sources::{Record, Source};

/// A DOI as BioVault keeps it: lowercase, without `https://doi.org/` or `doi:`.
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
    .trim();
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
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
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

/// Merges records into one per paper, as the results list shows them: records that share an
/// identifier are combined; a likely match (`Same::Likely`) goes into the better-ranked paper's
/// `likely`, uncombined.
///
/// `records` come in rank order (src/sources.rs interleaves the sources' lists). Papers come out
/// ranked by their best position divided by the number of sources that returned them, look-alikes
/// included, so sources agreeing on a paper lift it (docs/06, my call).
pub fn merge(records: Vec<Record>) -> Vec<Record> {
    // Records sharing an identifier get one group number: the smallest position among them.
    let mut group: Vec<usize> = (0..records.len()).collect();
    for i in 0..records.len() {
        for j in 0..i {
            if same_ids(&records[i], &records[j]) {
                let (keep, drop) = (group[i].min(group[j]), group[i].max(group[j]));
                group
                    .iter_mut()
                    .filter(|g| **g == drop)
                    .for_each(|g| *g = keep);
            }
        }
    }
    let mut groups: BTreeMap<usize, Vec<Record>> = BTreeMap::new();
    for (record, g) in records.into_iter().zip(group) {
        groups.entry(g).or_default().push(record);
    }

    // Groups in order of their best position, so a likely match goes to the better-ranked paper.
    let mut papers: Vec<(usize, Record)> = Vec::new();
    for (best, mut members) in groups {
        members.sort_by_key(|r| r.sources.first().copied());
        let paper = combine(members);
        match papers
            .iter_mut()
            .find(|(_, p)| same(p, &paper) == Same::Likely)
        {
            Some((_, kept)) => kept.likely.push(paper),
            None => papers.push((best, paper)),
        }
    }
    let score = |(best, paper): &(usize, Record)| {
        let mut found_by: Vec<Source> = paper
            .likely
            .iter()
            .flat_map(|l| l.sources.clone())
            .collect();
        found_by.extend(&paper.sources);
        found_by.sort_unstable();
        found_by.dedup();
        (*best + 1) as f64 / found_by.len().max(1) as f64
    };
    papers.sort_by(|a, b| score(a).total_cmp(&score(b)));
    papers.into_iter().map(|(_, paper)| paper).collect()
}

fn same_ids(a: &Record, b: &Record) -> bool {
    let shared = |x: &Option<String>, y: &Option<String>| x.is_some() && x == y;
    shared(&a.doi, &b.doi)
        || shared(&a.pmid, &b.pmid)
        || shared(&a.pmcid, &b.pmcid)
        || shared(&a.openalex_id, &b.openalex_id)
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
    let mut out = Record::default();
    for r in records {
        out.sources.extend(r.sources);
        first(&mut out.doi, r.doi);
        first(&mut out.pmid, r.pmid);
        first(&mut out.pmcid, r.pmcid);
        first(&mut out.openalex_id, r.openalex_id);
        first(&mut out.title, r.title);
        first(&mut out.r#abstract, r.r#abstract);
        first(&mut out.authors, r.authors);
        first(&mut out.journal, r.journal);
        first(&mut out.year, r.year);
        first(&mut out.pub_date, r.pub_date);
        first(&mut out.pub_types, r.pub_types);
        first(&mut out.mesh_terms, r.mesh_terms);
        first(&mut out.openalex_topics, r.openalex_topics);
        first(&mut out.referenced_works, r.referenced_works);
        first(&mut out.best_oa_url, r.best_oa_url);
        first(&mut out.preprint, r.preprint);
        out.trial_ids.extend(r.trial_ids);
        out.notices.extend(r.notices);
        out.likely.extend(r.likely);
    }
    out.preprint = preprint.or(out.preprint);
    out.sources.sort_unstable();
    out.sources.dedup();
    out.trial_ids.sort_unstable();
    out.trial_ids.dedup();
    out.notices.sort_unstable();
    out.notices.dedup();
    out
}

/// Fills `slot` with `value` if `slot` is still empty.
fn first<T: Default + PartialEq>(slot: &mut T, value: T) {
    if *slot == T::default() {
        *slot = value;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sources::{Author, Mesh};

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

    #[test]
    fn merge_joins_records_through_any_shared_identifier() {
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
        // Rank order: OpenAlex's first, then the others.
        let merged = merge(vec![openalex, other.clone(), pubmed, europepmc]);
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
        assert_eq!(merged[1], other);
    }

    #[test]
    fn merge_shows_a_likely_match_once_and_ranks_agreement_up() {
        let only = |source, id: &str, title: &str| Record {
            sources: vec![source],
            openalex_id: Some(id.into()),
            ..paper(title, 2020, "Z Author")
        };
        let alone = only(Source::OpenAlex, "W1", "First in OpenAlex");
        let single = only(Source::PubMed, "W2", "Second, PubMed alone");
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
        let merged = merge(vec![
            alone.clone(),
            single.clone(),
            pubmed.clone(),
            duplicate.clone(),
        ]);
        // Third in rank order, but two sources found it: (2 + 1) / 2 beats `single`'s (1 + 1) / 1.
        assert_eq!(merged.len(), 3);
        assert_eq!(merged[0], alone);
        assert_eq!(merged[2], single);
        // Shown once, but the look-alike stays apart until you say they're the same.
        let shown = &merged[1];
        assert_eq!(
            (shown.sources.as_slice(), shown.openalex_id.as_deref()),
            (&[Source::PubMed][..], None)
        );
        assert_eq!(shown.likely, [duplicate]);
        assert_eq!(
            Record {
                likely: Vec::new(),
                ..shown.clone()
            },
            pubmed
        );
    }
}
