//! OpenAlex: all-fields search beyond biomedicine, the topics hierarchy and the references.
//! Searches draw on a daily allowance, lookups of one work are free (docs/06, risk R-08), so
//! `details` looks works up one at a time and every answer is cached.

use serde_json::Value;

use super::{
    Author, Mesh, Notice, PAGE, Record, Source, Topic, encode, encode_doi, list, orcid, text,
};
use crate::{Result, identity};

const BASE: &str = "https://api.openalex.org/works";
/// Only the fields BioVault reads: a work is several times bigger in full.
const SELECT: &str = "id,doi,ids,display_name,publication_year,publication_date,authorships,\
                      primary_location,type,topics,referenced_works,abstract_inverted_index,mesh,\
                      is_retracted";

/// Page `number` of a search, counted from 1 (Load more asks for the next).
pub(super) fn search_url(query: &str, number: usize) -> String {
    let page = if number > 1 {
        format!("&page={number}")
    } else {
        String::new()
    };
    format!(
        "{BASE}?search={}&per_page={PAGE}{page}&select={SELECT}",
        encode(query)
    )
}

/// A search page's works and how many works match.
pub(super) fn page(body: &str) -> Result<(Vec<Record>, Option<u32>)> {
    let answer: Value = serde_json::from_str(body)?;
    let total = answer["meta"]["count"]
        .as_u64()
        .map(|n| n.min(u32::MAX as u64) as u32);
    Ok((parse(body)?, total))
}

/// One work, by DOI, PMID or OpenAlex ID.
pub(super) fn lookup_url(ids: &Record) -> Option<String> {
    let key = match (&ids.doi, &ids.pmid, &ids.openalex_id) {
        (Some(doi), _, _) => format!("doi:{}", encode_doi(doi)),
        (None, Some(pmid), _) => format!("pmid:{pmid}"),
        (None, None, Some(id)) => id.clone(),
        (None, None, None) => return None,
    };
    Some(format!("{BASE}/{key}?select={SELECT}"))
}

/// A search's works, or the one work a lookup returns.
pub(super) fn parse(body: &str) -> Result<Vec<Record>> {
    let answer: Value = serde_json::from_str(body)?;
    Ok(match answer["results"].as_array() {
        Some(works) => works.iter().map(work).collect(),
        None if answer["id"].is_string() => vec![work(&answer)],
        None => return Err("no work".into()),
    })
}

fn work(w: &Value) -> Record {
    let source = &w["primary_location"]["source"];
    let kind = w["type"].as_str();
    let preprint = match (kind, source["type"].as_str()) {
        (Some("preprint"), _) => Some(true),
        (_, Some("journal")) => Some(false),
        _ => None,
    };

    let authors = list(&w["authorships"])
        .iter()
        .map(|a| Author {
            name: text(&a["author"]["display_name"]).unwrap_or_default(),
            orcid: a["author"]["orcid"].as_str().and_then(orcid),
        })
        .collect();

    // One entry per descriptor and qualifier: kept once, major if any entry is.
    let mut mesh_terms: Vec<Mesh> = Vec::new();
    for m in list(&w["mesh"]) {
        let (Some(name), major) = (text(&m["descriptor_name"]), m["is_major_topic"] == true) else {
            continue;
        };
        match mesh_terms.iter_mut().find(|known| known.name == name) {
            Some(known) => known.major |= major,
            None => mesh_terms.push(Mesh { name, major }),
        }
    }

    let openalex_topics = list(&w["topics"])
        .iter()
        .map(|t| {
            let name = |v: &Value| text(&v["display_name"]).unwrap_or_default();
            Topic {
                id: t["id"]
                    .as_str()
                    .and_then(|id| id.rsplit('/').next())
                    .unwrap_or_default()
                    .to_owned(),
                name: name(t),
                subfield: name(&t["subfield"]),
                field: name(&t["field"]),
                domain: name(&t["domain"]),
                score: t["score"].as_f64().unwrap_or_default(),
            }
        })
        .collect();

    let r#abstract = unindex(&w["abstract_inverted_index"]);
    Record {
        sources: vec![Source::OpenAlex],
        doi: w["doi"].as_str().and_then(identity::doi),
        pmid: w["ids"]["pmid"].as_str().and_then(identity::pmid),
        pmcid: w["ids"]["pmcid"].as_str().and_then(identity::pmcid),
        openalex_id: w["id"].as_str().and_then(identity::openalex_id),
        title: super::strip_tags(w["display_name"].as_str().unwrap_or_default()),
        trial_ids: super::trial_ids(&r#abstract),
        r#abstract,
        authors,
        journal: text(&source["display_name"]),
        year: w["publication_year"].as_i64().map(|y| y as i32),
        pub_date: text(&w["publication_date"]),
        pub_types: kind.map(str::to_owned).into_iter().collect(),
        mesh_terms,
        openalex_topics,
        referenced_works: list(&w["referenced_works"])
            .iter()
            .filter_map(|id| id.as_str().and_then(identity::openalex_id))
            .collect(),
        preprint,
        // Only `true` says something: `false` can also mean OpenAlex hasn't heard (D178, 5.7).
        notices: (w["is_retracted"] == true)
            .then_some(Notice::Retracted)
            .into_iter()
            .collect(),
        ..Record::default()
    }
}

/// OpenAlex ships abstracts as an inverted index (word → positions); this puts the words back
/// in order.
fn unindex(index: &Value) -> String {
    let mut words: Vec<(u64, &str)> = index
        .as_object()
        .into_iter()
        .flatten()
        .flat_map(|(word, at)| {
            list(at)
                .iter()
                .filter_map(|p| p.as_u64())
                .map(move |p| (p, word.as_str()))
        })
        .collect();
    words.sort_unstable();
    words
        .into_iter()
        .map(|(_, word)| word)
        .collect::<Vec<_>>()
        .join(" ")
}
