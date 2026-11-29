//! Unpaywall: the best free legal copy of a DOI, for the Read button (F-05).

use serde_json::Value;

use super::{Record, Source, encode_doi, text};
use crate::{Result, identity};

pub(super) fn url(doi: &str) -> String {
    format!("https://api.unpaywall.org/v2/{}", encode_doi(doi))
}

pub(super) fn parse(body: &str) -> Result<Record> {
    let answer: Value = serde_json::from_str(body)?;
    Ok(Record {
        sources: vec![Source::Unpaywall],
        doi: answer["doi"].as_str().and_then(identity::doi),
        best_oa_url: text(&answer["best_oa_location"]["url"]),
        ..Record::default()
    })
}
