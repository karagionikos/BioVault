//! Europe PMC's REST search: life-science papers including preprints, with MeSH headings,
//! publication types and correction notices (`resultType=core`).

use serde_json::Value;

use super::{
    Author, Mesh, Notice, PAGE, Record, Source, encode, list, orcid, strip_tags, text, trial_ids,
};
use crate::{Result, identity};

const BASE: &str =
    "https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&resultType=core";

pub(super) fn search_url(query: &str) -> String {
    format!("{BASE}&pageSize={PAGE}&query={}", encode(query))
}

/// A search for exactly this paper, by its DOI, PMID or PMC ID.
pub(super) fn lookup_url(ids: &super::Record) -> Option<String> {
    let query = match (&ids.doi, &ids.pmid, &ids.pmcid) {
        (Some(doi), _, _) => format!("DOI:\"{doi}\""),
        (None, Some(pmid), _) => format!("EXT_ID:{pmid} AND SRC:MED"),
        (None, None, Some(pmcid)) => format!("PMCID:{pmcid}"),
        (None, None, None) => return None,
    };
    Some(format!("{BASE}&query={}", encode(&query)))
}

pub(super) fn parse(body: &str) -> Result<Vec<Record>> {
    let answer: Value = serde_json::from_str(body)?;
    let results = answer["resultList"]["result"]
        .as_array()
        .ok_or("Europe PMC: no result list in the answer")?;
    Ok(results.iter().map(record).collect())
}

fn record(r: &Value) -> Record {
    let pub_types = strings(&r["pubTypeList"]["pubType"]);
    let has_type = |name: &str| pub_types.iter().any(|t| t == name);
    // MED: from PubMed, PMC: from PubMed Central, PPR: from a preprint server.
    let preprint = match r["source"].as_str() {
        Some("PPR") => Some(true),
        Some("MED" | "PMC") => Some(has_type("Preprint")),
        _ => None,
    };
    let title = strip_tags(r["title"].as_str().unwrap_or_default());

    let mut notices: Vec<Notice> = list(&r["commentCorrectionList"]["commentCorrection"])
        .iter()
        .filter_map(|c| match c["type"].as_str()? {
            "Retraction in" | "Partial retraction in" => Some(Notice::Retracted),
            "Expression of concern in" => Some(Notice::ExpressionOfConcern),
            "Erratum in" => Some(Notice::Corrected),
            _ => None,
        })
        .collect();
    if has_type("Retracted Publication") {
        notices.push(Notice::Retracted);
    }
    // Preprint servers mark a withdrawn preprint by retitling it; Europe PMC has no field for it.
    if preprint == Some(true) && title.eq_ignore_ascii_case("withdrawn") {
        notices.push(Notice::Withdrawn);
    }

    let authors = list(&r["authorList"]["author"])
        .iter()
        .map(|a| {
            let name = match (a["firstName"].as_str(), a["lastName"].as_str()) {
                (Some(first), Some(last)) => format!("{first} {last}"),
                _ => text(&a["fullName"])
                    .or_else(|| text(&a["collectiveName"]))
                    .unwrap_or_default(),
            };
            let orcid = list(&a["authorId"])
                .iter()
                .chain([&a["authorId"]])
                .find(|id| id["type"] == "ORCID")
                .and_then(|id| orcid(id["value"].as_str()?));
            Author { name, orcid }
        })
        .collect();

    let mesh_terms = list(&r["meshHeadingList"]["meshHeading"])
        .iter()
        .filter_map(|m| {
            let major = m["majorTopic_YN"] == "Y"
                || list(&m["meshQualifierList"]["meshQualifier"])
                    .iter()
                    .any(|q| q["majorTopic_YN"] == "Y");
            Some(Mesh {
                name: text(&m["descriptorName"])?,
                major,
            })
        })
        .collect();

    let r#abstract = strip_tags(r["abstractText"].as_str().unwrap_or_default());
    Record {
        sources: vec![Source::EuropePmc],
        doi: r["doi"].as_str().and_then(identity::doi),
        pmid: r["pmid"].as_str().and_then(identity::pmid),
        pmcid: r["pmcid"].as_str().and_then(identity::pmcid),
        title,
        trial_ids: trial_ids(&r#abstract),
        r#abstract,
        authors,
        // Preprints have no journal: their server is the publisher.
        journal: text(&r["journalInfo"]["journal"]["title"])
            .or_else(|| text(&r["bookOrReportDetails"]["publisher"])),
        year: r["pubYear"].as_str().and_then(|y| y.parse().ok()),
        pub_date: text(&r["firstPublicationDate"]),
        pub_types,
        mesh_terms,
        preprint,
        notices,
        ..Record::default()
    }
}

/// A list of strings, or a single one.
fn strings(value: &Value) -> Vec<String> {
    match value {
        Value::String(s) => vec![s.clone()],
        _ => list(value)
            .iter()
            .filter_map(|v| v.as_str().map(str::to_owned))
            .collect(),
    }
}
