//! Crossref: DOI metadata, and the retraction and correction notices of a DOI (`updated-by`,
//! which includes Retraction Watch's data).

use serde_json::Value;

use super::{
    Author, Notice, Record, Source, encode_doi, labelled_parts, list, orcid, strip_tags, text,
};
use crate::{Result, identity};

pub(super) fn url(doi: &str) -> String {
    format!("https://api.crossref.org/works/{}", encode_doi(doi))
}

pub(super) fn parse(body: &str) -> Result<Record> {
    let answer: Value = serde_json::from_str(body)?;
    let m = &answer["message"];
    let first = |v: &Value| list(v).first().and_then(text);

    let notices = list(&m["updated-by"])
        .iter()
        .filter_map(|update| match update["type"].as_str()? {
            "retraction" | "partial_retraction" | "removal" => Some(Notice::Retracted),
            "withdrawal" => Some(Notice::Withdrawn),
            "expression_of_concern" => Some(Notice::ExpressionOfConcern),
            "correction" | "corrigendum" | "erratum" => Some(Notice::Corrected),
            _ => None,
        })
        .collect();

    let authors = list(&m["author"])
        .iter()
        .map(|a| {
            let name = match (text(&a["given"]), text(&a["family"])) {
                (Some(given), Some(family)) => format!("{given} {family}"),
                (given, family) => family.or(given).or(text(&a["name"])).unwrap_or_default(),
            };
            Author {
                name,
                orcid: a["ORCID"].as_str().and_then(orcid),
            }
        })
        .collect();

    // [[year, month, day]], month and day optional.
    let date: Vec<i64> = list(&m["issued"]["date-parts"])
        .first()
        .map(|parts| list(parts).iter().filter_map(Value::as_i64).collect())
        .unwrap_or_default();
    let pub_date = date.first().map(|year| {
        let rest: String = date[1..].iter().map(|n| format!("-{n:02}")).collect();
        format!("{year}{rest}")
    });

    let markup = m["abstract"].as_str().unwrap_or_default();
    let r#abstract = strip_tags(markup);
    Ok(Record {
        sources: vec![Source::Crossref],
        doi: m["DOI"].as_str().and_then(identity::doi),
        title: first(&m["title"])
            .map(|t| strip_tags(&t))
            .unwrap_or_default(),
        trial_ids: super::trial_ids(&r#abstract),
        r#abstract,
        abstract_parts: labelled_parts(markup, "<jats:title>", "</jats:title>"),
        authors,
        // Preprints have no container; their server is the group.
        journal: first(&m["container-title"]).or_else(|| text(&m["group-title"])),
        year: date.first().map(|y| *y as i32),
        pub_date,
        preprint: match m["type"].as_str() {
            Some("posted-content") => Some(true),
            Some("journal-article") => Some(false),
            _ => None,
        },
        notices,
        ..Record::default()
    })
}
