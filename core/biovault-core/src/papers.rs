//! Papers in the vault (F-01, F-03, F-05): saving a source's record, finding a paper you already
//! have, the lookup's details landing in place, your label corrections, papers entered by hand,
//! and what the Inbox and the paper view show. Every write goes through `Vault`, so each is an op.

use std::collections::HashMap;

use rusqlite::{Connection, OptionalExtension, Row, params_from_iter};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result, attachments,
    db::id_at,
    identity::{self, Same},
    labels::{Labels, PeerReview, Retraction, Species, StudyType},
    links,
    oplog::{Hlc, Kind, TAKEAWAY},
    sources::{AbstractPart, Author, Record, Source, Topic},
    vault::Vault,
};

/// A paper's derived status (docs/03): `Processed` from step 1.4, when processing exists.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Status {
    Inbox,
    Processed,
}

/// A paper as a list shows it (C6): the Inbox now, the vault list later.
#[derive(Clone, Debug, Serialize, Type)]
pub struct PaperRow {
    pub id: Uuid,
    pub title: String,
    pub authors: Vec<String>,
    pub journal: Option<String>,
    pub year: Option<i32>,
    /// The labels shown: yours where you corrected one, else the sources'.
    pub labels: Labels,
    pub status: Status,
    pub details_verified: bool,
    /// When it was saved (Unix ms, from its creation stamp).
    pub saved_at: f64,
    /// When it entered the Inbox (D149): its first save, or when it came back. The Inbox sorts by it.
    pub inbox_since: Option<f64>,
    /// Its categories (S8); a list shows them as chips.
    pub categories: Vec<Uuid>,
    /// How many findings it has (S8: "2 findings").
    pub findings: u32,
    /// Whether a finding has a non-empty takeaway: with `categories`, what it needs (D149).
    pub takeaway: bool,
    /// Back in the Inbox: `inbox_since` later than its first save (D149).
    pub back: bool,
    /// How many links it has, its findings' included ("1 finding · 3 links", D203).
    pub links: u32,
    /// Where you found it (D202): its "found via" link's site, "reddit.com".
    pub found_via: Nullable<String>,
}

/// A paper as the paper view shows it (F-05, D150).
#[derive(Clone, Debug, Serialize, Type)]
pub struct Paper {
    pub id: Uuid,
    pub record: Record,
    /// The labels shown: yours where you corrected one, else the sources' (`record.labels`).
    pub labels: Labels,
    pub own: OwnLabels,
    pub status: Status,
    pub details_verified: bool,
    pub saved_at: f64,
    pub deleted: bool,
    /// Back in the Inbox: `inbox_since` later than its first save (D149, D184).
    pub back: bool,
    /// Where Read goes (D150, D153).
    pub read: Option<ReadLink>,
}

/// Your corrections of a paper's labels (D144), each with when you made it.
#[derive(Clone, Debug, Default, Serialize, Type)]
pub struct OwnLabels {
    pub study_type: Option<Own<StudyType>>,
    pub species: Option<Own<Species>>,
    pub peer_review: Option<Own<PeerReview>>,
    pub retraction: Option<Own<Retraction>>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Type)]
pub struct Own<T> {
    pub value: T,
    /// When you set it (Unix ms).
    pub at: f64,
}

/// Which label a correction is for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum LabelKind {
    StudyType,
    Species,
    PeerReview,
    Retraction,
}

impl LabelKind {
    fn column(self) -> &'static str {
        match self {
            LabelKind::StudyType => "label_study_type_own",
            LabelKind::Species => "label_species_own",
            LabelKind::PeerReview => "label_peer_review_own",
            LabelKind::Retraction => "label_retraction_own",
        }
    }

    /// Whether `value` is one of this label's values (docs/03).
    fn allows(self, value: &str) -> bool {
        match self {
            LabelKind::StudyType => StudyType::ALL.iter().any(|l| l.as_str() == value),
            LabelKind::Species => Species::ALL.iter().any(|l| l.as_str() == value),
            LabelKind::PeerReview => PeerReview::ALL.iter().any(|l| l.as_str() == value),
            LabelKind::Retraction => Retraction::ALL.iter().any(|l| l.as_str() == value),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum ReadKind {
    /// "Read free copy": Unpaywall's, or PubMed Central's for a paper with a PMCID and no DOI.
    FreeCopy,
    /// "Read at publisher": the DOI's page.
    Publisher,
    /// "Open link": a hand-entered paper's `url`.
    Link,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct ReadLink {
    pub kind: ReadKind,
    pub url: String,
}

/// Where Read goes (D150, D153): the free copy, else (with no DOI) PubMed Central from the PMCID,
/// else the publisher from the DOI, else the paper's own link; with none of them, no Read.
pub fn read_link(record: &Record) -> Option<ReadLink> {
    let link = |kind, url: String| Some(ReadLink { kind, url });
    if let Some(url) = &record.best_oa_url {
        return link(ReadKind::FreeCopy, url.clone());
    }
    match (&record.doi, &record.pmcid, &record.url) {
        (Some(doi), _, _) => link(ReadKind::Publisher, format!("https://doi.org/{doi}")),
        (None, Some(pmcid), _) => link(
            ReadKind::FreeCopy,
            format!("https://pmc.ncbi.nlm.nih.gov/articles/{pmcid}/"),
        ),
        (None, None, Some(url)) => link(ReadKind::Link, url.clone()),
        (None, None, None) => None,
    }
}

/// Which paper you already have that a result is, if any.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Match {
    pub id: Uuid,
    /// `Yes` opens it; `Likely` asks "Is this the same as …?" first (D90, D142).
    pub same: Same,
    pub status: Status,
    /// It's in Trash.
    pub deleted: bool,
}

/// A paper entered by hand (D147), as the form has it: every field as typed.
#[derive(Clone, Debug, Default, Deserialize, Type)]
pub struct ManualPaper {
    pub title: String,
    /// "Surname and initials, separated by commas".
    pub authors: String,
    pub journal: String,
    pub year: String,
    pub doi: String,
    pub url: String,
    pub r#abstract: String,
    /// A PMID or PMCID no source has, kept as the paper's identifier (D147).
    pub pmid: Option<String>,
    pub pmcid: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum ManualField {
    Title,
    Year,
    Doi,
    Url,
}

/// A field of the form that needs a look, and how to fix it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct FieldError {
    pub field: ManualField,
    pub message: String,
}

/// The paper sharing an identifier, a live one first. Migration 0005 indexes the four columns.
const BY_IDENTIFIER: &str = "SELECT id, status, deleted_at IS NOT NULL FROM paper
     WHERE doi = ?1 OR pmid = ?2 OR pmcid = ?3 OR openalex_id = ?4
     ORDER BY deleted_at IS NOT NULL, created_at";

/// What `read_paper` reads, in order, of the papers `which` picks.
fn select(which: &str) -> String {
    format!("SELECT {COLUMNS} FROM paper {which}")
}

const COLUMNS: &str = "id, doi, pmid, pmcid, openalex_id, title, abstract, abstract_parts, \
     authors, journal, year, pub_date, pub_types, mesh_terms, openalex_topics, referenced_works, \
     label_study_type, label_species, label_peer_review, label_retraction, trial_ids, best_oa_url, \
     oa_checked_at, url, sources, status, details_verified, created_at, deleted_at, \
     label_study_type_own, label_species_own, label_peer_review_own, label_retraction_own, \
     inbox_since";

/// What a list shows of a paper: not its abstract and references, most of what a paper is (D232).
const ROW: &str = "id, title, authors, journal, year, status, details_verified, created_at, \
     inbox_since, label_study_type, label_species, label_peer_review, label_retraction, \
     label_study_type_own, label_species_own, label_peer_review_own, label_retraction_own, \
     (SELECT json_group_array(id) FROM ( \
         SELECT m.category_id AS id FROM membership m JOIN category c ON c.id = m.category_id \
         WHERE m.paper_id = paper.id AND c.deleted_at IS NULL \
         GROUP BY m.category_id ORDER BY min(m.added))), \
     (SELECT count(*) FROM finding f WHERE f.paper_id = paper.id AND f.deleted_at IS NULL)";

impl Vault {
    /// The paper you already have that `record` is: one sharing an identifier (`Yes`), else one
    /// with the same title, first author and year (`Likely`). A paper in Trash counts, so saving
    /// it again brings it back instead of making a second copy.
    pub fn find(&self, record: &Record) -> Result<Option<Match>> {
        if let Some(found) = self.sharing_an_identifier(record)? {
            return Ok(Some(found));
        }
        let Some(year) = record.year else {
            return Ok(None);
        };
        let mut near = self.conn.prepare_cached(&select(
            "WHERE year BETWEEN ?1 AND ?2 AND deleted_at IS NULL",
        ))?;
        let candidates = near.query_map([year - 1, year + 1], read_paper)?;
        for candidate in candidates {
            let paper = candidate?;
            if identity::same(&paper.record, record) == Same::Likely {
                return Ok(Some(Match {
                    id: paper.id,
                    same: Same::Likely,
                    status: paper.status,
                    deleted: false,
                }));
            }
        }
        Ok(None)
    }

    /// The paper you have, live or in Trash, that shares an identifier with `record`: one query
    /// on four columns, with no row read in full.
    fn sharing_an_identifier(&self, record: &Record) -> Result<Option<Match>> {
        let ids = [
            &record.doi,
            &record.pmid,
            &record.pmcid,
            &record.openalex_id,
        ];
        if ids.iter().all(|id| id.is_none()) {
            return Ok(None);
        }
        let mut by_id = self.conn.prepare_cached(BY_IDENTIFIER)?;
        let row = |row: &Row| -> rusqlite::Result<(String, String, bool)> {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?))
        };
        let Some((id, status, deleted)) = by_id.query_row(params_from_iter(ids), row).optional()?
        else {
            return Ok(None);
        };
        Ok(Some(Match {
            id: id.parse()?,
            same: Same::Yes,
            status: status_of(&status),
            deleted,
        }))
    }

    /// For each result, the paper you have that it is ("in vault · processed / inbox", D146):
    /// only a live paper sharing an identifier counts, so no look-alike scan runs here.
    pub fn marks(&self, results: &[Record]) -> Result<Vec<Option<Match>>> {
        results
            .iter()
            .map(|record| Ok(self.sharing_an_identifier(record)?.filter(|m| !m.deleted)))
            .collect()
    }

    /// Saves a source's record as a paper in the Inbox and returns its id. A paper you already
    /// have (`find` says Yes) isn't saved twice: it's returned as it is, or brought back from
    /// Trash. A likely match is the caller's question to ask first (D142).
    pub fn save(&mut self, record: &Record) -> Result<Uuid> {
        if let Some(had) = self.had(record)? {
            return Ok(had.id);
        }
        let mut fields = columns(record);
        fields.insert("details_verified".into(), json!(true));
        self.create(Kind::Paper, fields)
    }

    /// The paper sharing an identifier with `record`, back from Trash if it was there.
    fn had(&mut self, record: &Record) -> Result<Option<Match>> {
        let found = self.sharing_an_identifier(record)?;
        if let Some(found) = found.as_ref().filter(|m| m.deleted) {
            self.restore(Kind::Paper, found.id)?;
        }
        Ok(found)
    }

    /// Writes a lookup's answer into the paper: each column it changed since `before` (the answer
    /// before it, or the paper as the lookup found it), one op each, so an edit you made meanwhile
    /// stays. Never your label corrections (D144). `found`: a source has the paper, so a
    /// hand-entered one is confirmed (D150).
    pub fn update_details(
        &mut self,
        id: Uuid,
        before: &Record,
        record: &Record,
        found: bool,
    ) -> Result<()> {
        let paper = self.paper(id)?;
        let (before, now) = (columns(before), columns(&paper.record));
        self.transact(|w| {
            for (field, value) in columns(record) {
                if before[&field] != value && now[&field] != value {
                    w.set_field(Kind::Paper, id, &field, value)?;
                }
            }
            if found && !paper.details_verified {
                w.set_field(Kind::Paper, id, "details_verified", json!(true))?;
            }
            Ok(())
        })
    }

    /// "Same paper: join" (D142, D144): the paper you have and a source's record of it become one,
    /// the source's fields first; a hand-entered paper is confirmed.
    pub fn join(&mut self, id: Uuid, record: &Record) -> Result<()> {
        let mine = self.record_of(id)?;
        let source = Record {
            likely: Vec::new(),
            ..record.clone()
        };
        let mut joined = identity::combine(vec![source, mine.clone()]);
        joined.labels = crate::labels::derive(&joined);
        self.update_details(id, &mine, &joined, true)
    }

    /// Sets your value of a label (D144), or with `None` clears it ("Back to the sources' value").
    pub fn set_label(&mut self, id: Uuid, label: LabelKind, value: Option<&str>) -> Result<()> {
        let value = match value {
            Some(v) if label.allows(v) => json!({ "value": v, "at": now_ms() }).to_string(),
            Some(v) => return Err(format!("{v:?} isn't a value of {label:?}").into()),
            None => return self.set_field(Kind::Paper, id, label.column(), Value::Null),
        };
        self.set_field(Kind::Paper, id, label.column(), json!(value))
    }

    /// Saves a paper typed into the manual form (D147, D149): unverified, with unknown labels.
    /// The form's rules are checked here too: a title, a four-digit year, a DOI that starts "10."
    /// and has a "/", a link that starts with http(s). A paper you already have by its identifier
    /// isn't added twice, as in `save` (F-03). With its id, whether it was in your vault.
    pub fn add_manual(
        &mut self,
        paper: &ManualPaper,
    ) -> Result<std::result::Result<(Uuid, bool), Vec<FieldError>>> {
        let record = match manual_record(paper) {
            Ok(record) => record,
            Err(errors) => return Ok(Err(errors)),
        };
        if let Some(had) = self.had(&record)? {
            return Ok(Ok((had.id, !had.deleted)));
        }
        let mut fields = columns(&record);
        fields.insert("details_verified".into(), json!(false));
        Ok(Ok((self.create(Kind::Paper, fields)?, false)))
    }

    /// Edit details of a hand-entered paper: the form's fields, written where they changed. An
    /// identifier another paper in your vault has is refused (F-03).
    pub fn edit_manual(
        &mut self,
        id: Uuid,
        paper: &ManualPaper,
    ) -> Result<std::result::Result<(), Vec<FieldError>>> {
        let typed = match manual_record(paper) {
            Ok(record) => record,
            Err(errors) => return Ok(Err(errors)),
        };
        let before = self.record_of(id)?;
        // One it has already stays, even if two papers share it from before.
        let new =
            |typed: &Option<String>, had: &Option<String>| typed.clone().filter(|_| typed != had);
        let changed = Record {
            doi: new(&typed.doi, &before.doi),
            pmid: new(&typed.pmid, &before.pmid),
            pmcid: new(&typed.pmcid, &before.pmcid),
            ..Record::default()
        };
        let other = self.sharing_an_identifier(&changed)?;
        if other.is_some_and(|m| !m.deleted) {
            return Ok(Err(vec![FieldError {
                field: ManualField::Doi,
                message: "Another paper in your vault has this identifier.".into(),
            }]));
        }
        let record = Record {
            sources: before.sources.clone(),
            labels: before.labels,
            ..typed
        };
        self.update_details(id, &before, &record, false)?;
        Ok(Ok(()))
    }

    /// The paper's columns as a `Record`, labels as the sources computed them.
    pub fn record_of(&self, id: Uuid) -> Result<Record> {
        Ok(self.paper(id)?.record)
    }

    pub fn paper(&self, id: Uuid) -> Result<Paper> {
        let paper = find_by_id(&self.conn, id)?;
        Ok(paper.ok_or_else(|| format!("no paper with id {id}"))?)
    }

    /// The papers waiting in the Inbox, newest first by when they entered it, so one that comes
    /// back goes to the top (D149).
    pub fn inbox(&self) -> Result<Vec<PaperRow>> {
        let which = "WHERE deleted_at IS NULL AND status = 'inbox' ORDER BY inbox_since DESC";
        self.rows(which, [])
    }

    /// Every live paper, Inbox and processed, newest saved first (S8, D186).
    pub fn papers(&self) -> Result<Vec<PaperRow>> {
        self.rows("WHERE deleted_at IS NULL ORDER BY created_at DESC", [])
    }

    /// These papers' rows, by their id.
    pub(crate) fn papers_by_id(&self, ids: &[Uuid]) -> Result<HashMap<Uuid, PaperRow>> {
        let which = "WHERE id IN (SELECT value FROM json_each(?1))";
        let rows = self.rows(which, [json!(ids).to_string()])?;
        Ok(rows.into_iter().map(|row| (row.id, row)).collect())
    }

    fn rows(&self, which: &str, params: impl rusqlite::Params) -> Result<Vec<PaperRow>> {
        let select = format!("SELECT {ROW}, {TAKEAWAY} FROM paper {which}");
        let mut stmt = self.conn.prepare_cached(&select)?;
        let rows = stmt.query_map(params, read_row)?;
        let links = links::counts(&self.conn)?;
        let mut found_via = attachments::found_via(&self.conn)?;
        rows.map(|row| {
            let mut row = row?;
            row.links = links.get(&row.id).copied().unwrap_or_default();
            row.found_via = found_via.remove(&row.id);
            Ok(row)
        })
        .collect()
    }

    /// Home's stats line (D145): how many papers you have, how many wait in the Inbox, and when
    /// the last was saved (Unix ms).
    pub fn counts(&self) -> Result<Counts> {
        let (papers, inbox, last): (u32, u32, Option<Hlc>) = self.conn.query_row(
            "SELECT count(*), count(*) FILTER (WHERE status = 'inbox'), max(created_at)
             FROM paper WHERE deleted_at IS NULL",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )?;
        Ok(Counts {
            papers,
            inbox,
            last_saved: last.map(|hlc| hlc.ms as f64),
        })
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Counts {
    pub papers: u32,
    pub inbox: u32,
    pub last_saved: Option<f64>,
}

/// A paper, live or in Trash.
pub(crate) fn find_by_id(conn: &Connection, id: Uuid) -> Result<Option<Paper>> {
    let mut stmt = conn.prepare_cached(&select("WHERE id = ?1"))?;
    Ok(stmt.query_row([id.to_string()], read_paper).optional()?)
}

fn json<T: for<'de> Deserialize<'de> + Default>(row: &Row, i: usize) -> rusqlite::Result<T> {
    let text: String = row.get(i)?;
    Ok(serde_json::from_str(&text).unwrap_or_default())
}

/// The sources' labels from column `at`, your corrections from `own`, and what's shown of the two.
fn read_labels(row: &Row, at: usize, own: usize) -> rusqlite::Result<(Labels, OwnLabels, Labels)> {
    let label = |i: usize| row.get::<_, String>(at + i);
    let labels = Labels {
        study_type: StudyType::from_column(&label(0)?),
        species: Species::from_column(&label(1)?),
        peer_review: PeerReview::from_column(&label(2)?),
        retraction: Retraction::from_column(&label(3)?),
    };
    let yours = |i: usize| -> rusqlite::Result<Option<OwnText>> {
        let text: Option<String> = row.get(own + i)?;
        Ok(text.and_then(|t| serde_json::from_str(&t).ok()))
    };
    let own = OwnLabels {
        study_type: yours(0)?.map(|o| o.into(StudyType::from_column)),
        species: yours(1)?.map(|o| o.into(Species::from_column)),
        peer_review: yours(2)?.map(|o| o.into(PeerReview::from_column)),
        retraction: yours(3)?.map(|o| o.into(Retraction::from_column)),
    };
    let shown = Labels {
        study_type: own
            .study_type
            .as_ref()
            .map_or(labels.study_type, |o| o.value),
        species: own.species.as_ref().map_or(labels.species, |o| o.value),
        peer_review: own
            .peer_review
            .as_ref()
            .map_or(labels.peer_review, |o| o.value),
        retraction: own
            .retraction
            .as_ref()
            .map_or(labels.retraction, |o| o.value),
    };
    Ok((labels, own, shown))
}

/// Back in the Inbox: it entered later than its first save (D149).
fn is_back(status: Status, inbox_since: Option<Hlc>, created: Hlc) -> bool {
    status == Status::Inbox && inbox_since.is_some_and(|since| since > created)
}

/// A paper as a list shows it, read with `ROW`.
fn read_row(row: &Row) -> rusqlite::Result<PaperRow> {
    let status = status_of(&row.get::<_, String>(5)?);
    let (created, inbox_since): (Hlc, Option<Hlc>) = (row.get(7)?, row.get(8)?);
    let authors: Vec<Author> = json(row, 2)?;
    Ok(PaperRow {
        id: id_at(row, 0)?.unwrap_or_default(),
        title: row.get(1)?,
        authors: authors.into_iter().map(|a| a.name).collect(),
        journal: row.get(3)?,
        year: row.get(4)?,
        labels: read_labels(row, 9, 13)?.2,
        status,
        details_verified: row.get(6)?,
        saved_at: created.ms as f64,
        inbox_since: inbox_since.map(|since| since.ms as f64),
        categories: json(row, 17)?,
        findings: row.get(18)?,
        takeaway: row.get(19)?,
        back: is_back(status, inbox_since, created),
        // A list fills these in for all its rows at once (`rows`).
        links: 0,
        found_via: None,
    })
}

/// A whole paper, read with `COLUMNS`.
fn read_paper(row: &Row) -> rusqlite::Result<Paper> {
    let (labels, own, shown) = read_labels(row, 16, 29)?;
    let (preprint, notices) = labels.evidence();
    let sources: Vec<String> = json(row, 24)?;
    let record = Record {
        sources: sources.iter().filter_map(|s| Source::from_key(s)).collect(),
        doi: row.get(1)?,
        pmid: row.get(2)?,
        pmcid: row.get(3)?,
        openalex_id: row.get(4)?,
        title: row.get(5)?,
        r#abstract: row.get(6)?,
        abstract_parts: json::<Vec<AbstractPart>>(row, 7)?,
        authors: json::<Vec<Author>>(row, 8)?,
        journal: row.get(9)?,
        year: row.get(10)?,
        pub_date: row.get(11)?,
        pub_types: json(row, 12)?,
        mesh_terms: json(row, 13)?,
        openalex_topics: json::<Vec<Topic>>(row, 14)?,
        referenced_works: json(row, 15)?,
        labels,
        trial_ids: json(row, 20)?,
        best_oa_url: row.get(21)?,
        oa_checked_at: row.get(22)?,
        url: row.get(23)?,
        preprint,
        notices,
        ..Record::default()
    };
    let status = status_of(&row.get::<_, String>(25)?);
    let created: Hlc = row.get(27)?;
    let deleted: Option<String> = row.get(28)?;
    Ok(Paper {
        id: id_at(row, 0)?.unwrap_or_default(),
        read: read_link(&record),
        record,
        labels: shown,
        own,
        status,
        details_verified: row.get(26)?,
        saved_at: created.ms as f64,
        deleted: deleted.is_some(),
        back: is_back(status, row.get(33)?, created),
    })
}

/// A correction as stored: the label column's text and when.
#[derive(Deserialize)]
struct OwnText {
    value: String,
    at: f64,
}

impl OwnText {
    fn into<T>(self, parse: fn(&str) -> T) -> Own<T> {
        Own {
            value: parse(&self.value),
            at: self.at,
        }
    }
}

fn status_of(text: &str) -> Status {
    match text {
        "processed" => Status::Processed,
        _ => Status::Inbox,
    }
}

/// A record's columns, as ops write them (docs/03). Your corrections and `details_verified`
/// aren't among them: they're written on their own.
fn columns(r: &Record) -> Map<String, Value> {
    let sources: Vec<&str> = r.sources.iter().map(|s| s.key()).collect();
    let fields = json!({
        "doi": r.doi, "pmid": r.pmid, "pmcid": r.pmcid, "openalex_id": r.openalex_id,
        "title": r.title, "abstract": r.r#abstract, "abstract_parts": json!(r.abstract_parts).to_string(),
        "authors": json!(r.authors).to_string(), "journal": r.journal, "year": r.year,
        "pub_date": r.pub_date, "pub_types": json!(r.pub_types).to_string(),
        "mesh_terms": json!(r.mesh_terms).to_string(),
        "openalex_topics": json!(r.openalex_topics).to_string(),
        "referenced_works": json!(r.referenced_works).to_string(),
        "label_study_type": r.labels.study_type.as_str(),
        "label_species": r.labels.species.as_str(),
        "label_peer_review": r.labels.peer_review.as_str(),
        "label_retraction": r.labels.retraction.as_str(),
        "trial_ids": json!(r.trial_ids).to_string(), "best_oa_url": r.best_oa_url,
        "oa_checked_at": r.oa_checked_at, "url": r.url,
        "sources": json!(sources).to_string(),
    });
    match fields {
        Value::Object(map) => map,
        _ => unreachable!("json! of an object"),
    }
}

/// The form's paper as a record, or what needs a look.
fn manual_record(p: &ManualPaper) -> std::result::Result<Record, Vec<FieldError>> {
    let mut errors = Vec::new();
    let mut fail = |field, message: &str| {
        errors.push(FieldError {
            field,
            message: message.to_owned(),
        })
    };
    let title = p.title.trim();
    if title.is_empty() {
        fail(ManualField::Title, "Add the paper's title.");
    }
    let year = p.year.trim();
    // Four digits, from 1800 to next year: the year filter's range (D159, D178).
    let last = now_year() + 1;
    let year = match year {
        "" => None,
        y if y.len() == 4 && y.bytes().all(|b| b.is_ascii_digit()) => match y.parse::<i32>() {
            Ok(n) if (1800..=last).contains(&n) => Some(n),
            _ => {
                fail(
                    ManualField::Year,
                    &format!("Use a year from 1800 to {last}."),
                );
                None
            }
        },
        _ => {
            fail(ManualField::Year, "Use four digits, like 2013.");
            None
        }
    };
    let doi = match p.doi.trim() {
        "" => None,
        typed => {
            let doi = identity::doi(typed);
            if doi.is_none() {
                fail(
                    ManualField::Doi,
                    "A DOI starts with 10. and has a slash, like 10.1371/journal.pone.0063773.",
                );
            }
            doi
        }
    };
    let url = match p.url.trim() {
        "" => None,
        typed if typed.starts_with("https://") || typed.starts_with("http://") => {
            Some(typed.to_owned())
        }
        _ => {
            fail(
                ManualField::Url,
                "Use a link that starts with http:// or https://.",
            );
            None
        }
    };
    if !errors.is_empty() {
        return Err(errors);
    }
    let optional = |s: &str| Some(s.trim().to_owned()).filter(|s| !s.is_empty());
    Ok(Record {
        doi,
        pmid: p.pmid.as_deref().and_then(identity::pmid),
        pmcid: p.pmcid.as_deref().and_then(identity::pmcid),
        title: title.to_owned(),
        r#abstract: p.r#abstract.trim().to_owned(),
        authors: typed_authors(&p.authors),
        journal: optional(&p.journal),
        year,
        url,
        ..Record::default()
    })
}

/// Authors typed as "Surname Initials, …" ("Ferracioli-Oda E, Qawasmi A"), stored in the
/// sources' "Given Family" order ("E Ferracioli-Oda"), so the first-author match reads the
/// surname (D149). A name without initials stays as typed.
fn typed_authors(text: &str) -> Vec<Author> {
    let initials = |w: &str| {
        let letters: Vec<char> = w.chars().filter(|c| *c != '.').collect();
        (1..=3).contains(&letters.len()) && letters.iter().all(|c| c.is_uppercase())
    };
    text.split([',', ';'])
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .map(|name| {
            let words: Vec<&str> = name.split_whitespace().collect();
            let split = words
                .iter()
                .rposition(|w| !initials(w))
                .map_or(0, |i| i + 1);
            let (surname, given) = words.split_at(split);
            let name = if surname.is_empty() || given.is_empty() {
                words.join(" ")
            } else {
                format!("{} {}", given.join(" "), surname.join(" "))
            };
            Author { name, orcid: None }
        })
        .collect()
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

/// This year (UTC), for the manual form's year range (D178).
fn now_year() -> i32 {
    year_of_day(now_ms().div_euclid(86_400_000))
}

/// The year of a day counted from 1970-01-01 (the civil calendar, as in H. Hinnant's
/// `civil_from_days`).
fn year_of_day(days: i64) -> i32 {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(month <= 2)) as i32
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::sources::Mesh;

    fn memory() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn melatonin() -> Record {
        Record {
            sources: vec![Source::PubMed, Source::OpenAlex],
            doi: Some("10.1371/journal.pone.0063773".into()),
            pmid: Some("23691095".into()),
            title: "Meta-analysis: melatonin for the treatment of primary sleep disorders.".into(),
            r#abstract: "STUDY OBJECTIVES: To assess.".into(),
            abstract_parts: vec![AbstractPart {
                label: Some("STUDY OBJECTIVES".into()),
                text: "To assess.".into(),
            }],
            authors: vec![Author {
                name: "Eduardo Ferracioli-Oda".into(),
                orcid: None,
            }],
            journal: Some("PloS one".into()),
            year: Some(2013),
            mesh_terms: vec![Mesh {
                name: "Melatonin".into(),
                major: true,
            }],
            trial_ids: vec!["NCT01234567".into()],
            oa_checked_at: Some(1_765_000_000_000),
            preprint: Some(false),
            labels: Labels {
                study_type: StudyType::MetaAnalysis,
                species: Species::Human,
                peer_review: PeerReview::PeerReviewed,
                retraction: Retraction::Clear,
            },
            ..Record::default()
        }
    }

    #[test]
    fn a_saved_record_reads_back_whole_and_is_found_again() {
        let mut vault = memory();
        let record = melatonin();
        let id = vault.save(&record).unwrap();
        let paper = vault.paper(id).unwrap();
        assert_eq!(paper.record, record);
        assert!(paper.details_verified);
        assert_eq!(paper.status, Status::Inbox);
        assert_eq!(vault.inbox().unwrap().len(), 1);
        // Saving it again, or a copy that shares one identifier, finds the paper.
        let copy = Record {
            pmid: Some("23691095".into()),
            ..Record::default()
        };
        assert_eq!(vault.save(&copy).unwrap(), id);
        assert_eq!(vault.inbox().unwrap().len(), 1);
        let marks = vault.marks(&[copy, Record::default()]).unwrap();
        assert_eq!(marks[0].as_ref().map(|m| m.id), Some(id));
        assert_eq!(marks[1], None);
    }

    /// D149: Undo after a save moves the paper to Trash; saving it again brings it back.
    #[test]
    fn undo_leaves_the_paper_in_trash_and_a_new_save_restores_it() {
        let mut vault = memory();
        let id = vault.save(&melatonin()).unwrap();
        vault.delete(Kind::Paper, id).unwrap();
        assert!(vault.paper(id).unwrap().deleted);
        assert!(vault.inbox().unwrap().is_empty());
        assert_eq!(vault.save(&melatonin()).unwrap(), id);
        assert!(!vault.paper(id).unwrap().deleted);
    }

    #[test]
    fn a_likely_match_is_found_but_never_joined_by_itself() {
        let mut vault = memory();
        let id = vault.save(&melatonin()).unwrap();
        let alike = Record {
            sources: vec![Source::OpenAlex],
            openalex_id: Some("W1".into()),
            title: "META-ANALYSIS: Melatonin for the treatment of primary sleep disorders".into(),
            authors: vec![Author {
                name: "E Ferracioli-Oda".into(),
                orcid: None,
            }],
            year: Some(2014),
            ..Record::default()
        };
        let found = vault.find(&alike).unwrap().unwrap();
        assert_eq!((found.id, found.same), (id, Same::Likely));
        vault.join(id, &alike).unwrap();
        assert_eq!(
            vault.paper(id).unwrap().record.openalex_id.as_deref(),
            Some("W1")
        );
    }

    /// D144: your correction survives Refresh details, and "Back to the sources' value" clears it.
    #[test]
    fn your_label_corrections_survive_refresh_and_can_be_cleared() {
        let mut vault = memory();
        let id = vault.save(&melatonin()).unwrap();
        vault
            .set_label(id, LabelKind::StudyType, Some("systematic_review"))
            .unwrap();
        assert!(
            vault
                .set_label(id, LabelKind::StudyType, Some("bogus"))
                .is_err()
        );
        let refreshed = Record {
            labels: Labels {
                study_type: StudyType::Rct,
                ..melatonin().labels
            },
            ..melatonin()
        };
        vault
            .update_details(id, &melatonin(), &refreshed, true)
            .unwrap();
        let paper = vault.paper(id).unwrap();
        assert_eq!(paper.record.labels.study_type, StudyType::Rct); // the sources' value
        assert_eq!(paper.labels.study_type, StudyType::SystematicReview); // yours, shown
        let own = paper.own.study_type.unwrap();
        assert_eq!(own.value, StudyType::SystematicReview);
        assert!(own.at > 0.0);
        vault.set_label(id, LabelKind::StudyType, None).unwrap();
        let paper = vault.paper(id).unwrap();
        assert_eq!(paper.labels.study_type, StudyType::Rct);
        assert!(paper.own.study_type.is_none());
    }

    #[test]
    fn details_write_only_what_changed() {
        let mut vault = memory();
        let id = vault.save(&melatonin()).unwrap();
        let ops = |vault: &Vault| -> i64 {
            vault
                .conn
                .query_row("SELECT count(*) FROM op_log", [], |r| r.get(0))
                .unwrap()
        };
        let before = ops(&vault);
        let mut record = melatonin();
        record.best_oa_url = Some("https://example.org/free.pdf".into());
        vault
            .update_details(id, &melatonin(), &record, true)
            .unwrap();
        assert_eq!(ops(&vault), before + 1);
        let paper = vault.paper(id).unwrap();
        assert_eq!(paper.read.map(|r| r.kind), Some(ReadKind::FreeCopy));
    }

    /// A lookup's answers land one by one, while you may be editing: each writes only what it
    /// changed, so your edit stays, and an answer that goes back to the first value is written too.
    #[test]
    fn a_lookup_leaves_an_edit_made_meanwhile() {
        let mut vault = memory();
        let typed = |title: &str| ManualPaper {
            title: title.into(),
            ..ManualPaper::default()
        };
        let (id, _) = vault.add_manual(&typed("Tpyo")).unwrap().unwrap();
        let known = vault.record_of(id).unwrap(); // the lookup starts
        vault.edit_manual(id, &typed("Typo")).unwrap().unwrap();
        let nothing_found = Record {
            oa_checked_at: Some(5),
            ..known.clone()
        };
        vault
            .update_details(id, &known, &nothing_found, false)
            .unwrap();
        let record = vault.record_of(id).unwrap();
        assert_eq!(
            (record.title.as_str(), record.oa_checked_at),
            ("Typo", Some(5))
        );

        let titled = |title: &str| Record {
            title: title.into(),
            ..nothing_found.clone()
        };
        let (first, second) = (titled("From OpenAlex"), titled("Tpyo"));
        vault
            .update_details(id, &nothing_found, &first, true)
            .unwrap();
        vault.update_details(id, &first, &second, true).unwrap();
        assert_eq!(vault.record_of(id).unwrap().title, "Tpyo");
    }

    /// The README's rule: a change of several ops is recorded whole, or not at all.
    #[test]
    fn details_are_written_all_or_none() {
        let mut vault = memory();
        let id = vault.save(&melatonin()).unwrap();
        let refuse = "CREATE TEMP TRIGGER refuse BEFORE UPDATE OF year ON paper
                      BEGIN SELECT RAISE(ABORT, 'refused'); END";
        vault.conn.execute_batch(refuse).unwrap();
        let record = Record {
            title: "Another title".into(),
            year: Some(2014),
            ..melatonin()
        };
        assert!(
            vault
                .update_details(id, &melatonin(), &record, true)
                .is_err()
        );
        assert_eq!(vault.record_of(id).unwrap().title, melatonin().title);
    }

    /// A search marks up to 200 results at a time: each is looked up by an index, never by reading
    /// every paper.
    #[test]
    fn papers_are_found_by_their_identifiers_through_an_index() {
        let vault = memory();
        let sql = format!("EXPLAIN QUERY PLAN {BY_IDENTIFIER}");
        let mut plan = vault.conn.prepare(&sql).unwrap();
        let steps = plan
            .query_map(["a", "b", "c", "d"], |row| row.get::<_, String>(3))
            .unwrap();
        let steps: Vec<String> = steps.map(|step| step.unwrap()).collect();
        assert!(
            !steps.iter().any(|step| step.starts_with("SCAN")),
            "{steps:?}"
        );
    }

    /// D147, D149: a hand-entered paper is unverified with unknown labels, its typed authors are
    /// stored in the sources' order, and its link is kept. The form's rules hold in the core too.
    #[test]
    fn a_hand_entered_paper_is_unverified_and_keeps_its_link() {
        let mut vault = memory();
        let typed = ManualPaper {
            title: "  Meta-analysis: Melatonin for the treatment of primary sleep disorders  "
                .into(),
            authors: "Ferracioli-Oda E, Qawasmi A, Bloch MH, van der Berg J.A.".into(),
            year: "2013".into(),
            url: "https://example.org/paper".into(),
            ..ManualPaper::default()
        };
        let (id, had) = vault.add_manual(&typed).unwrap().unwrap();
        let paper = vault.paper(id).unwrap();
        assert!(!paper.details_verified && !had);
        assert_eq!(paper.record.labels, Labels::default());
        assert_eq!(
            paper.record.title,
            "Meta-analysis: Melatonin for the treatment of primary sleep disorders"
        );
        let names: Vec<&str> = paper
            .record
            .authors
            .iter()
            .map(|a| a.name.as_str())
            .collect();
        assert_eq!(
            names,
            [
                "E Ferracioli-Oda",
                "A Qawasmi",
                "MH Bloch",
                "J.A. van der Berg"
            ]
        );
        assert_eq!(
            paper.record.url.as_deref(),
            Some("https://example.org/paper")
        );
        assert_eq!(paper.read.map(|r| r.kind), Some(ReadKind::Link));
        // Its typed first author still matches the sources' record of the paper.
        assert_eq!(
            vault.find(&melatonin()).unwrap().map(|m| m.same),
            Some(Same::Likely)
        );

        let bad = ManualPaper {
            year: "13".into(),
            doi: "doi please".into(),
            url: "example.org".into(),
            ..ManualPaper::default()
        };
        let errors = vault.add_manual(&bad).unwrap().unwrap_err();
        let fields: Vec<ManualField> = errors.iter().map(|e| e.field).collect();
        use ManualField::*;
        assert_eq!(fields, [Title, Year, Doi, Url]);

        // Four digits aren't enough: 1800 to next year (D178).
        let old = ManualPaper {
            title: "A paper".into(),
            year: "1000".into(),
            ..ManualPaper::default()
        };
        let errors = vault.add_manual(&old).unwrap().unwrap_err();
        assert_eq!(errors.len(), 1);
        assert!(errors[0].message.starts_with("Use a year from 1800 to "));
    }

    /// F-03: typed by hand, a paper you have by its identifier is that one, never a copy.
    #[test]
    fn a_paper_you_have_is_not_typed_twice() {
        let mut vault = memory();
        let mine = vault.save(&melatonin()).unwrap();
        let by_doi = ManualPaper {
            title: "Typed by hand".into(),
            doi: "https://doi.org/10.1371/JOURNAL.pone.0063773.".into(),
            ..ManualPaper::default()
        };
        assert_eq!(vault.add_manual(&by_doi).unwrap(), Ok((mine, true)));
        let by_pmid = ManualPaper {
            title: "Typed by hand".into(),
            pmid: Some("23691095".into()),
            ..ManualPaper::default()
        };
        assert_eq!(vault.add_manual(&by_pmid).unwrap(), Ok((mine, true)));
        // From Trash it comes back, as a save does.
        vault.delete(Kind::Paper, mine).unwrap();
        assert_eq!(vault.add_manual(&by_doi).unwrap(), Ok((mine, false)));
        assert_eq!(vault.papers().unwrap().len(), 1);

        // Nor does a typed one become it: its identifier is refused, and nothing is written.
        let mut other = ManualPaper {
            title: "Another".into(),
            ..ManualPaper::default()
        };
        let (id, had) = vault.add_manual(&other).unwrap().unwrap();
        assert!(!had && id != mine);
        other.pmid = by_pmid.pmid;
        let errors = vault.edit_manual(id, &other).unwrap().unwrap_err();
        assert_eq!(errors[0].field, ManualField::Doi);
        assert_eq!(vault.record_of(id).unwrap().pmid, None);
        // One it has already doesn't stop another edit, whoever shares it.
        vault
            .set_field(Kind::Paper, id, "pmid", json!("23691095"))
            .unwrap();
        other.title = "Another title".into();
        assert_eq!(vault.edit_manual(id, &other).unwrap(), Ok(()));
        assert_eq!(vault.record_of(id).unwrap().title, "Another title");
    }

    #[test]
    fn years_of_days() {
        assert_eq!(year_of_day(0), 1970);
        assert_eq!(year_of_day(-1), 1969);
        assert_eq!(year_of_day(10_957), 2000); // 2000-01-01
        assert_eq!(year_of_day(20_818), 2026); // 2026-12-31
        assert_eq!(year_of_day(20_819), 2027); // 2027-01-01
    }

    #[test]
    fn read_goes_to_the_best_copy_there_is() {
        let kind = |record: Record| read_link(&record).map(|r| (r.kind, r.url));
        let pmc_only = Record {
            pmcid: Some("PMC3656905".into()),
            ..Record::default()
        };
        assert_eq!(
            kind(pmc_only.clone()),
            Some((
                ReadKind::FreeCopy,
                "https://pmc.ncbi.nlm.nih.gov/articles/PMC3656905/".into()
            ))
        );
        // With a DOI, Unpaywall decides: no free copy found means the publisher.
        let with_doi = Record {
            doi: Some("10.1/x".into()),
            ..pmc_only
        };
        assert_eq!(
            kind(with_doi),
            Some((ReadKind::Publisher, "https://doi.org/10.1/x".into()))
        );
        assert_eq!(kind(Record::default()), None);
    }

    #[test]
    fn counts_give_home_its_stats_line() {
        let mut vault = memory();
        assert_eq!(vault.counts().unwrap().papers, 0);
        vault.save(&melatonin()).unwrap();
        let counts = vault.counts().unwrap();
        assert_eq!((counts.papers, counts.inbox), (1, 1));
        assert!(counts.last_saved.is_some());
    }
}
