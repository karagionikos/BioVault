//! Typed links (F-07, D199, D200): what a link joins and how each end reads, what Link to… offers,
//! and making, changing and deleting one. A link shows only while both its ends are out of Trash,
//! so it goes there with either of them and comes back with it (D53).

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, Params, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result,
    db::id_at,
    find, findings,
    labels::Retraction,
    leads::{self, LeadState},
    oplog::{Hlc, Kind},
    papers::{self, Status},
    related,
    sources::Author,
    vault::{Vault, Writer},
};

/// The longest note, caption or claim, in characters (D199, D206).
pub(crate) const WORDS: usize = 1000;

/// How many papers Link to… lists for an empty field (D199).
const RECENT: usize = 5;

/// The most papers (with their findings), and the most leads, that Link to… lists for a query.
const MOST: usize = 100;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
pub enum NodeKind {
    Paper,
    Finding,
    Lead,
}

impl NodeKind {
    pub(crate) fn kind(self) -> Kind {
        match self {
            NodeKind::Paper => Kind::Paper,
            NodeKind::Finding => Kind::Finding,
            NodeKind::Lead => Kind::Lead,
        }
    }

    /// `None`: a kind this version doesn't know.
    pub(crate) fn from_key(key: &str) -> Option<Self> {
        [Self::Paper, Self::Finding, Self::Lead]
            .into_iter()
            .find(|kind| kind.kind().table() == key)
    }
}

/// What a link joins, or an attachment belongs to (docs/03, NODE_REF).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
pub struct NodeRef {
    pub kind: NodeKind,
    pub id: Uuid,
}

/// In MapLink's order; the first two are one-way.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum LinkType {
    Supports,
    Extends,
    Contradicts,
    SameMechanism,
    Related,
}

impl LinkType {
    const ALL: [LinkType; 5] = [
        LinkType::Supports,
        LinkType::Extends,
        LinkType::Contradicts,
        LinkType::SameMechanism,
        LinkType::Related,
    ];

    pub(crate) fn key(self) -> &'static str {
        match self {
            LinkType::Supports => "supports",
            LinkType::Extends => "extends",
            LinkType::Contradicts => "contradicts",
            LinkType::SameMechanism => "same_mechanism",
            LinkType::Related => "related",
        }
    }

    fn one_way(self) -> bool {
        matches!(self, LinkType::Supports | LinkType::Extends)
    }

    /// Its name, as the interface has it (app/src/lib/links.ts).
    pub(crate) fn name(self) -> &'static str {
        match self {
            LinkType::Supports => "Supports",
            LinkType::Extends => "Extends",
            LinkType::Contradicts => "Contradicts",
            LinkType::SameMechanism => "Same mechanism",
            LinkType::Related => "Related",
        }
    }
}

/// One end of a link, with what a list says about it. `text`: a paper's title, a finding's takeaway
/// (its key result while that is empty) or a lead's claim.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct End {
    pub kind: NodeKind,
    pub id: Uuid,
    pub text: String,
    /// The paper it is, or belongs to; `null` for a lead.
    pub paper: Nullable<Uuid>,
    /// A finding's place among its paper's, from 1.
    pub number: Nullable<u32>,
    /// Its paper's authors and year, for "Ferracioli-Oda 2013".
    pub authors: Vec<String>,
    pub year: Nullable<i32>,
    /// Its paper's status and retraction label, for the dot and the badge; `none` for a lead (D216).
    pub status: Nullable<Status>,
    pub retraction: Retraction,
    /// A lead's state, and the link that resolved it.
    pub lead: Nullable<LeadState>,
    pub resolved_by: Nullable<Uuid>,
}

/// A typed link (docs/03). A two-way type reads the same from both ends.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Link {
    pub id: Uuid,
    pub kind: LinkType,
    pub from: End,
    pub to: End,
    /// In your words.
    pub note: String,
    /// The op that last wrote the note, sent back with an edit of it (docs/05, D214).
    pub note_version: String,
    pub created_at: f64,
}

/// A row of Link to…: the end, and the types the two already share.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct LinkTarget {
    pub end: End,
    pub linked: Vec<LinkType>,
}

/// A new link, and the open lead it resolved, if it did (D208).
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct LinkMade {
    pub link: Link,
    pub resolved: Nullable<Uuid>,
}

/// A link as stored, live or in Trash.
pub(crate) struct Stored {
    pub id: Uuid,
    pub kind: LinkType,
    pub from: NodeRef,
    pub to: NodeRef,
    pub note: String,
    pub note_version: String,
    pub created_at: Hlc,
    pub deleted: bool,
}

const STORED: &str = "SELECT id, type, from_kind, from_id, to_kind, to_id, note, created_at,
         deleted_at IS NOT NULL, (
             SELECT max(o.id) FROM op_log o
             WHERE o.entity = link.id AND (o.action = 'create' OR o.field = 'note')
         ) FROM link";

/// `None`: a type or an end this version doesn't know.
fn read(row: &Row) -> rusqlite::Result<Option<Stored>> {
    let node = |i: usize| -> rusqlite::Result<Option<NodeRef>> {
        let kind = NodeKind::from_key(&row.get::<_, String>(i)?);
        Ok(kind
            .zip(id_at(row, i + 1)?)
            .map(|(kind, id)| NodeRef { kind, id }))
    };
    let kind: String = row.get(1)?;
    let kind = LinkType::ALL.into_iter().find(|k| k.key() == kind);
    let (Some(kind), Some(from), Some(to)) = (kind, node(2)?, node(4)?) else {
        return Ok(None);
    };
    Ok(Some(Stored {
        id: id_at(row, 0)?.unwrap_or_default(),
        kind,
        from,
        to,
        note: row.get(6)?,
        created_at: row.get(7)?,
        deleted: row.get(8)?,
        note_version: row.get(9)?,
    }))
}

pub(crate) fn stored(conn: &Connection, id: Uuid) -> Result<Option<Stored>> {
    let mut stmt = conn.prepare_cached(&format!("{STORED} WHERE id = ?1"))?;
    Ok(stmt.query_row([id.to_string()], read).optional()?.flatten())
}

/// The links out of Trash that touch this very node, newest first.
pub(crate) fn touching(conn: &Connection, node: Uuid) -> Result<Vec<Stored>> {
    let of = "(from_id = ?1 OR to_id = ?1) AND deleted_at IS NULL ORDER BY created_at DESC";
    list(conn, of, [node.to_string()])
}

/// Every link out of Trash, oldest first.
pub(crate) fn all(conn: &Connection) -> Result<Vec<Stored>> {
    list(conn, "deleted_at IS NULL ORDER BY created_at", [])
}

fn list(conn: &Connection, which: &str, params: impl Params) -> Result<Vec<Stored>> {
    let mut stmt = conn.prepare_cached(&format!("{STORED} WHERE {which}"))?;
    let links = stmt.query_map(params, read)?;
    Ok(links
        .filter_map(rusqlite::Result::transpose)
        .collect::<rusqlite::Result<_>>()?)
}

/// The types two nodes already share, whichever way each points, without the link `but`.
fn shared(conn: &Connection, a: NodeRef, b: NodeRef, but: Option<Uuid>) -> Result<Vec<LinkType>> {
    let links = touching(conn, a.id)?.into_iter();
    Ok(links
        .filter(|l| (l.from == b || l.to == b) && Some(l.id) != but)
        .map(|l| l.kind)
        .collect())
}

/// Whether two nodes have a link of this type already, without `but`.
pub(crate) fn taken(
    conn: &Connection,
    (a, b): (NodeRef, NodeRef),
    kind: LinkType,
    but: Option<Uuid>,
) -> Result<bool> {
    Ok(shared(conn, a, b, but)?.contains(&kind))
}

fn check_free(
    conn: &Connection,
    ends: (NodeRef, NodeRef),
    kind: LinkType,
    but: Option<Uuid>,
) -> Result<()> {
    match taken(conn, ends, kind, but)? {
        true => Err("These two already share a link of that type.".into()),
        false => Ok(()),
    }
}

/// A node with what a list says about it. `None`: it's in Trash, or its paper is.
pub(crate) fn end(conn: &Connection, node: NodeRef) -> Result<Option<End>> {
    let shown = any_end(conn, node)?.filter(|(_, trashed)| !trashed);
    Ok(shown.map(|(end, _)| end))
}

/// The same for a node that may be in Trash, and whether it is, or its paper. `None`: it's gone for
/// good.
pub(crate) fn any_end(conn: &Connection, node: NodeRef) -> Result<Option<(End, bool)>> {
    if node.kind == NodeKind::Lead {
        let Some(lead) = leads::stored(conn, node.id)? else {
            return Ok(None);
        };
        let trashed = lead.deleted;
        let by = leads::resolver(conn, &lead)?.map(|link| link.id);
        let end = End {
            kind: node.kind,
            id: node.id,
            text: lead.text,
            paper: None,
            number: None,
            authors: Vec::new(),
            year: None,
            status: None,
            retraction: Retraction::Clear,
            lead: Some(leads::state(by)),
            resolved_by: by,
        };
        return Ok(Some((end, trashed)));
    }
    let home = match node.kind {
        NodeKind::Finding => findings::home(conn, node.id)?,
        _ => Some((node.id, false)),
    };
    let Some((of, trashed)) = home else {
        return Ok(None);
    };
    let Some(paper) = papers::find_by_id(conn, of)? else {
        return Ok(None);
    };
    let (text, number) = match node.kind {
        NodeKind::Finding => {
            let (text, _) = findings::says(&findings::finding(conn, node.id)?);
            (text, Some(findings::number(conn, node.id)?))
        }
        _ => (paper.record.title, None),
    };
    let end = End {
        kind: node.kind,
        id: node.id,
        text,
        paper: Some(paper.id),
        number,
        authors: paper.record.authors.into_iter().map(|a| a.name).collect(),
        year: paper.record.year,
        status: Some(paper.status),
        retraction: paper.labels.retraction,
        lead: None,
        resolved_by: None,
    };
    Ok(Some((end, trashed || paper.deleted)))
}

/// The link with both its ends, if it and they are out of Trash.
fn whole(conn: &Connection, link: Stored) -> Result<Option<Link>> {
    if link.deleted {
        return Ok(None);
    }
    let (Some(from), Some(to)) = (end(conn, link.from)?, end(conn, link.to)?) else {
        return Ok(None);
    };
    Ok(Some(Link {
        id: link.id,
        kind: link.kind,
        from,
        to,
        note: link.note,
        note_version: link.note_version,
        created_at: link.created_at.ms as f64,
    }))
}

pub(crate) fn link(conn: &Connection, id: Uuid) -> Result<Option<Link>> {
    let link = stored(conn, id)?;
    Ok(link.map(|l| whole(conn, l)).transpose()?.flatten())
}

/// The nodes whose links and attachments a list shows: a paper with its findings, or one node.
pub(crate) fn nodes_of(conn: &Connection, node: NodeRef) -> Result<Vec<Uuid>> {
    let mut nodes = vec![node.id];
    if node.kind == NodeKind::Paper {
        nodes.extend(
            findings::findings_of(conn, node.id, None)?
                .iter()
                .map(|(id, _)| *id),
        );
    }
    Ok(nodes)
}

/// SQL: every node out of Trash (`shows`), with its paper. For a `WITH`.
pub(crate) const LIVE: &str = "live (id, paper) AS (
    SELECT id, id FROM paper WHERE deleted_at IS NULL
    UNION ALL SELECT f.id, p.id FROM finding f JOIN paper p ON p.id = f.paper_id
        WHERE f.deleted_at IS NULL AND p.deleted_at IS NULL
    UNION ALL SELECT id, NULL FROM lead WHERE deleted_at IS NULL)";

/// How many links each paper has, its findings' included, each link once.
pub(crate) fn counts(conn: &Connection) -> Result<HashMap<Uuid, u32>> {
    let mut stmt = conn.prepare_cached(&format!(
        "WITH {LIVE} SELECT a.paper, b.paper FROM link k
         JOIN live a ON a.id = k.from_id JOIN live b ON b.id = k.to_id
         WHERE k.deleted_at IS NULL",
    ))?;
    let ends = stmt.query_map([], |row| Ok([id_at(row, 0)?, id_at(row, 1)?]))?;
    let mut counts = HashMap::new();
    for papers in ends {
        let papers: HashSet<Uuid> = papers?.into_iter().flatten().collect();
        for paper in papers {
            *counts.entry(paper).or_default() += 1;
        }
    }
    Ok(counts)
}

/// Your words as kept: trimmed, at most `WORDS` characters.
pub(crate) fn words(text: &str) -> Result<&str> {
    let text = text.trim();
    match text.chars().count() > WORDS {
        true => Err("Use 1,000 characters or fewer.".into()),
        false => Ok(text),
    }
}

/// Whether a node is out of Trash, and its paper too.
pub(crate) fn shows(conn: &Connection, node: NodeRef) -> Result<bool> {
    let sql = match node.kind {
        NodeKind::Paper => "SELECT count(*) FROM paper WHERE id = ?1 AND deleted_at IS NULL",
        NodeKind::Finding => {
            "SELECT count(*) FROM finding f JOIN paper p ON p.id = f.paper_id
             WHERE f.id = ?1 AND f.deleted_at IS NULL AND p.deleted_at IS NULL"
        }
        NodeKind::Lead => "SELECT count(*) FROM lead WHERE id = ?1 AND deleted_at IS NULL",
    };
    let mut stmt = conn.prepare_cached(sql)?;
    Ok(stmt.query_row([node.id.to_string()], |row| row.get(0))?)
}

pub(crate) fn check_node(w: &Writer, node: NodeRef) -> Result<()> {
    match shows(&w.tx, node)? {
        true => Ok(()),
        false => Err(format!("That {} isn't there any more.", node.kind.kind().table()).into()),
    }
}

/// A two-way link is stored once, the lower id first (docs/03).
fn in_order(kind: LinkType, from: NodeRef, to: NodeRef) -> (NodeRef, NodeRef) {
    match !kind.one_way() && to.id < from.id {
        true => (to, from),
        false => (from, to),
    }
}

/// Whether every one of `typed`, plain, starts a word of `text`, as Link to… marks them.
fn has(text: &str, typed: &[String]) -> bool {
    let words: Vec<String> = find::words(text).map(find::plain).collect();
    typed
        .iter()
        .all(|typed| words.iter().any(|word| word.starts_with(typed.as_str())))
}

const GONE: &str = "That link isn't there any more.";

/// Makes a link (`Vault::create_link`). `event`: the answer to a suggestion it came from (D66).
pub(crate) fn make(
    w: &mut Writer,
    (from, to): (NodeRef, NodeRef),
    kind: LinkType,
    note: &str,
    event: Option<Uuid>,
) -> Result<LinkMade> {
    check_node(w, from)?;
    check_node(w, to)?;
    if from == to {
        return Err("A link joins two different things.".into());
    }
    for (a, b) in [(from, to), (to, from)] {
        let whose = a.kind == NodeKind::Finding && b.kind == NodeKind::Paper;
        if whose && findings::paper_of(&w.tx, a.id)? == Some(b.id) {
            return Err("A finding is part of its paper already.".into());
        }
    }
    check_free(&w.tx, (from, to), kind, None)?;
    let (from, to) = in_order(kind, from, to);
    let mut fields = json!({"from_kind": from.kind.kind().table(), "from_id": from.id,
                            "to_kind": to.kind.kind().table(), "to_id": to.id,
                            "type": kind.key(), "note": words(note)?});
    if let Some(event) = event {
        fields["origin"] = json!("from_suggestion");
        fields["suggestion_event_id"] = json!(event);
    }
    let id = w.create(Kind::Link, fields)?;
    let resolved = leads::resolve(w, id)?;
    let link = link(&w.tx, id)?.ok_or(GONE)?;
    Ok(LinkMade { link, resolved })
}

/// The answer to a suggestion that a link came from, if it did.
fn event_of(w: &Writer, link: Uuid) -> Result<Option<Uuid>> {
    let sql = "SELECT suggestion_event_id FROM link WHERE id = ?1";
    let event = w.tx.query_row(sql, [link.to_string()], |row| id_at(row, 0));
    Ok(event.optional()?.flatten())
}

/// Moves a link to Trash. One made from a suggestion takes that answer back in the log too.
pub(crate) fn delete(w: &mut Writer, id: Uuid) -> Result<()> {
    w.delete(Kind::Link, id)?;
    match event_of(w, id)? {
        Some(event) => related::log_again(w, event, "undone", None),
        None => Ok(()),
    }
}

/// Brings a link back from Trash. A lead it resolved is resolved again, since it still names this
/// link (src/leads.rs), and the suggestion it was made from is linked again in the log.
pub(crate) fn restore(w: &mut Writer, link: &Stored) -> Result<()> {
    w.restore(Kind::Link, link.id)?;
    match event_of(w, link.id)? {
        Some(event) => related::log_again(w, event, "linked", Some(link.kind)),
        None => Ok(()),
    }
}

impl Vault {
    /// A paper's links (its own and its findings') or a lead's, newest first (D200).
    pub fn links(&self, node: NodeRef) -> Result<Vec<Link>> {
        let mut found = Vec::new();
        for node in nodes_of(&self.conn, node)? {
            found.extend(touching(&self.conn, node)?);
        }
        found.sort_by_key(|l| std::cmp::Reverse(l.created_at));
        // A link between two findings of this paper was found from both.
        found.dedup_by_key(|l| l.id);
        let links = found.into_iter().map(|l| whole(&self.conn, l));
        links.filter_map(Result::transpose).collect()
    }

    /// What Link to… lists (D199): papers by title, author and year, newest saved first, each
    /// followed by its findings that match by their words, then leads by their claim. A finding
    /// that matches brings its paper's row, since its own names only its number. With an empty
    /// query: `recent`, topped up to 5 with the newest saved.
    pub fn link_targets(
        &self,
        from: NodeRef,
        query: &str,
        recent: &[Uuid],
    ) -> Result<Vec<LinkTarget>> {
        let start = end(&self.conn, from)?.ok_or("That isn't there any more.")?;
        let words: Vec<String> = find::words(query).map(find::plain).collect();
        let nodes = match (query.trim().is_empty(), words.is_empty()) {
            (true, _) => self.recent_papers(start.paper, recent)?,
            (_, true) => Vec::new(), // only punctuation
            _ => self.matching(from, start.paper, &words)?,
        };
        let mut links: HashMap<NodeRef, Vec<LinkType>> = HashMap::new();
        for link in touching(&self.conn, from.id)? {
            let other = if link.from == from {
                link.to
            } else {
                link.from
            };
            links.entry(other).or_default().push(link.kind);
        }
        let mut targets = Vec::new();
        for node in nodes {
            if let Some(end) = end(&self.conn, node)? {
                let linked = links.remove(&node).unwrap_or_default();
                targets.push(LinkTarget { end, linked });
            }
        }
        Ok(targets)
    }

    /// `recent` in its order, then the newest saved: 5 live papers, none of them `home`.
    fn recent_papers(&self, home: Option<Uuid>, recent: &[Uuid]) -> Result<Vec<NodeRef>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id FROM paper WHERE deleted_at IS NULL ORDER BY created_at DESC",
        )?;
        let live = stmt.query_map([], |row| id_at(row, 0))?;
        let live: Vec<Uuid> = live
            .filter_map(rusqlite::Result::transpose)
            .collect::<rusqlite::Result<_>>()?;
        let known: HashSet<&Uuid> = live.iter().collect();
        let mut seen: HashSet<Uuid> = home.into_iter().collect();
        let papers = recent.iter().filter(|id| known.contains(id)).chain(&live);
        Ok(papers
            .filter(|id| seen.insert(**id))
            .take(RECENT)
            .map(|id| NodeRef {
                kind: NodeKind::Paper,
                id: *id,
            })
            .collect())
    }

    /// The nodes that match every word, without `from` and `home` with its findings.
    fn matching(
        &self,
        from: NodeRef,
        home: Option<Uuid>,
        words: &[String],
    ) -> Result<Vec<NodeRef>> {
        let node = |kind, id| NodeRef { kind, id };
        let mut stmt = self.conn.prepare_cached(
            "SELECT f.id, f.paper_id, group_concat(b.text, ' ') FROM finding f
             JOIN block b ON b.finding_id = f.id
             WHERE f.deleted_at IS NULL AND b.deleted_at IS NULL
             GROUP BY f.id ORDER BY f.\"order\", f.id",
        )?;
        let mut rows = stmt.query([])?;
        let mut findings: HashMap<Option<Uuid>, Vec<NodeRef>> = HashMap::new();
        while let Some(row) = rows.next()? {
            if has(&row.get::<_, String>(2)?, words) {
                let id = id_at(row, 0)?.unwrap_or_default();
                let of = findings.entry(id_at(row, 1)?).or_default();
                of.push(node(NodeKind::Finding, id));
            }
        }
        let mut found = Vec::new();
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, title, authors, year FROM paper
             WHERE deleted_at IS NULL ORDER BY created_at DESC",
        )?;
        let mut rows = stmt.query([])?;
        let mut papers = 0;
        while let Some(row) = rows.next()? {
            let id = id_at(row, 0)?;
            if papers == MOST {
                break;
            }
            if id == home {
                continue;
            }
            let of = findings.remove(&id).unwrap_or_default();
            let authors: Vec<Author> =
                serde_json::from_str(&row.get::<_, String>(2)?).unwrap_or_default();
            let names: Vec<String> = authors.into_iter().map(|a| a.name).collect();
            let year = row.get::<_, Option<i32>>(3)?;
            let year = year.map(|y| y.to_string()).unwrap_or_default();
            let text = format!("{} {} {year}", row.get::<_, String>(1)?, names.join(" "));
            if !of.is_empty() || has(&text, words) {
                found.push(node(NodeKind::Paper, id.unwrap_or_default()));
                found.extend(of);
                papers += 1;
            }
        }
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, text FROM lead WHERE deleted_at IS NULL ORDER BY created_at DESC",
        )?;
        let mut rows = stmt.query([])?;
        let mut leads = 0;
        while let Some(row) = rows.next()? {
            if leads == MOST {
                break;
            }
            let lead = node(NodeKind::Lead, id_at(row, 0)?.unwrap_or_default());
            if lead != from && has(&row.get::<_, String>(1)?, words) {
                found.push(lead);
                leads += 1;
            }
        }
        Ok(found)
    }

    /// Links two ends; `from` is the one the arrow leaves. A paper or a finding linked to an open
    /// lead resolves it, from either end and with any type (D208).
    pub fn create_link(
        &mut self,
        from: NodeRef,
        to: NodeRef,
        kind: LinkType,
        note: &str,
    ) -> Result<LinkMade> {
        self.transact(|w| make(w, (from, to), kind, note, None))
    }

    /// Change type… and Swap direction (D200): the link keeps its id, its place and its date.
    /// `swap` turns a one-way type round and does nothing to a two-way one. `note`: only if you
    /// edited it, or an old one would write over a newer; `base` as `set_link_note`'s.
    pub fn change_link(
        &mut self,
        id: Uuid,
        kind: LinkType,
        swap: bool,
        note: Option<&str>,
        base: &str,
    ) -> Result<()> {
        let base = base.parse()?;
        self.transact(|w| {
            w.check_live(Kind::Link, id)?;
            let now = stored(&w.tx, id)?.ok_or(GONE)?;
            check_free(&w.tx, (now.from, now.to), kind, Some(id))?;
            let (from, to) = match swap && kind.one_way() {
                true => (now.to, now.from),
                false => in_order(kind, now.from, now.to),
            };
            if kind != now.kind {
                w.set_field(Kind::Link, id, "type", json!(kind.key()))?;
            }
            if from != now.from {
                // All four together: a change on another device can't leave one end of each (P2).
                for (kind_field, id_field, node) in
                    [("from_kind", "from_id", from), ("to_kind", "to_id", to)]
                {
                    let node_kind = json!(node.kind.kind().table());
                    w.set_field(Kind::Link, id, kind_field, node_kind)?;
                    w.set_field(Kind::Link, id, id_field, json!(node.id))?;
                }
            }
            match note {
                Some(note) => w.set_words(Kind::Link, id, "note", words(note)?, Some(base)),
                None => Ok(()),
            }
        })
    }

    /// A link's note; empty clears it. `base` is the version the edit started from, so two devices'
    /// edits are both kept (docs/05).
    pub fn set_link_note(&mut self, id: Uuid, note: &str, base: &str) -> Result<()> {
        let base = base.parse()?;
        self.transact(|w| w.set_words(Kind::Link, id, "note", words(note)?, Some(base)))
    }

    pub fn delete_link(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| delete(w, id))
    }

    /// Brings a link back from Trash, unless the two got one of its type meanwhile.
    pub fn restore_link(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| {
            let link = stored(&w.tx, id)?.ok_or(GONE)?;
            check_free(&w.tx, (link.from, link.to), link.kind, Some(id))?;
            restore(w, &link)
        })
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::{oplog::base_of, papers::LabelKind};

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn paper(vault: &mut Vault, title: &str, author: &str, year: i32) -> NodeRef {
        let authors = json!([{ "name": author, "orcid": null }]).to_string();
        let fields = json!({"title": title, "authors": authors, "year": year});
        let id = vault.create(Kind::Paper, fields.as_object().unwrap().clone());
        NodeRef {
            kind: NodeKind::Paper,
            id: id.unwrap(),
        }
    }

    fn finding(vault: &mut Vault, paper: NodeRef, key: &str, takeaway: &str) -> NodeRef {
        let last = vault.processing(paper.id).unwrap().findings;
        let after = last.last().map(|f| f.id);
        let id = vault.create_finding(paper.id, after, key, takeaway);
        NodeRef {
            kind: NodeKind::Finding,
            id: id.unwrap().id,
        }
    }

    fn lead(vault: &mut Vault, text: &str) -> NodeRef {
        NodeRef {
            kind: NodeKind::Lead,
            id: vault.create_lead(text, None).unwrap().id,
        }
    }

    fn at(end: &End) -> NodeRef {
        NodeRef {
            kind: end.kind,
            id: end.id,
        }
    }

    #[test]
    fn a_paper_lists_its_own_links_and_its_findings_and_each_end_says_what_it_is() {
        let mut vault = vault();
        let a = paper(&mut vault, "Melatonin for sleep", "E Ferracioli-Oda", 2013);
        let b = paper(&mut vault, "Efficacy of melatonin", "F Auld", 2017);
        let (_, f2) = (
            finding(&mut vault, a, "K1", "One"),
            finding(&mut vault, a, "Key result", " "),
        );
        let first = vault.create_link(a, b, LinkType::Supports, " Same effect. ");
        let first = first.unwrap().link;
        assert_eq!(first.note, "Same effect.");
        let second = vault.create_link(b, f2, LinkType::Extends, "").unwrap();
        // Between two of its own findings, it's still one link.
        let own = finding(&mut vault, a, "", "Three");
        let third = vault.create_link(own, f2, LinkType::Related, "").unwrap();

        let ids = |links: Vec<Link>| links.iter().map(|l| l.id).collect::<Vec<_>>();
        let all = [third.link.id, second.link.id, first.id];
        assert_eq!(ids(vault.links(a).unwrap()), all, "newest first");
        assert_eq!(ids(vault.links(b).unwrap()), all[1..]);
        assert_eq!(ids(vault.links(f2).unwrap()), all[..2]);
        let end = second.link.to;
        assert_eq!((end.text.as_str(), end.number), ("Key result", Some(2)));
        assert_eq!((end.paper, end.year), (Some(a.id), Some(2013)));
        assert_eq!(end.authors, ["E Ferracioli-Oda"]);

        // The lists' count, and what Trash hides: the other paper, one finding, the link itself.
        let counts = |vault: &Vault| {
            let papers = vault.papers().unwrap();
            [a, b].map(|n| papers.iter().find(|p| p.id == n.id).map_or(0, |p| p.links))
        };
        assert_eq!(counts(&vault), [3, 2]);
        vault.delete(Kind::Paper, b.id).unwrap();
        assert_eq!(counts(&vault), [1, 0]);
        assert_eq!(ids(vault.links(a).unwrap()), all[..1]);
        vault.restore(Kind::Paper, b.id).unwrap();
        vault.delete(Kind::Finding, f2.id).unwrap();
        assert_eq!(counts(&vault), [1, 1]);
        vault.delete(Kind::Link, first.id).unwrap();
        assert!(vault.links(a).unwrap().is_empty());
        vault.restore(Kind::Finding, f2.id).unwrap();
        vault.restore_link(first.id).unwrap();
        assert_eq!(counts(&vault), [3, 2]);
        assert_eq!(ids(vault.links(a).unwrap()), all, "in its place");
    }

    /// The badge names the label, so a withdrawn preprint is never called retracted (D216).
    #[test]
    fn an_end_carries_its_papers_retraction_label_yours_first_and_a_lead_none() {
        let mut vault = vault();
        let a = paper(&mut vault, "A", "A", 2013);
        let b = paper(&mut vault, "B", "B", 2014);
        let f = finding(&mut vault, b, "", "T");
        let l = lead(&mut vault, "Claim");
        vault
            .set_label(b.id, LabelKind::Retraction, Some("withdrawn_preprint"))
            .unwrap();
        let made = vault.create_link(a, b, LinkType::Supports, "").unwrap();
        assert_eq!(made.link.to.retraction, Retraction::WithdrawnPreprint);
        let made = vault.create_link(f, l, LinkType::Supports, "").unwrap();
        assert_eq!(made.link.from.retraction, Retraction::WithdrawnPreprint);
        assert_eq!(made.link.to.retraction, Retraction::Clear);
    }

    #[test]
    fn a_link_is_refused_twice_to_itself_and_to_its_own_paper() {
        let mut vault = vault();
        let a = paper(&mut vault, "A", "A", 2013);
        let b = paper(&mut vault, "B", "B", 2014);
        let f = finding(&mut vault, a, "", "T");
        let made = vault.create_link(a, b, LinkType::Supports, "").unwrap();
        let long = "x".repeat(WORDS + 1);
        vault.create_link(b, a, LinkType::Related, "").unwrap();
        vault.delete(Kind::Paper, b.id).unwrap();
        assert!(vault.create_link(a, b, LinkType::Extends, "").is_err());
        vault.restore(Kind::Paper, b.id).unwrap();
        for (from, to, kind, note) in [
            (a, b, LinkType::Supports, ""),
            (b, a, LinkType::Supports, ""), // the other way round
            (a, b, LinkType::Related, ""),
            (a, a, LinkType::Related, ""),
            (f, a, LinkType::Related, ""),
            (a, f, LinkType::Extends, ""),
            (a, b, LinkType::Extends, long.as_str()),
        ] {
            assert!(vault.create_link(from, to, kind, note).is_err(), "{kind:?}");
        }
        assert_eq!(vault.links(a).unwrap().len(), 2);
        // Undo of a delete, after the two got the same type again.
        vault.delete(Kind::Link, made.link.id).unwrap();
        vault.create_link(b, a, LinkType::Supports, "").unwrap();
        assert!(vault.restore_link(made.link.id).is_err());
        assert_eq!(vault.links(a).unwrap().len(), 2);
    }

    #[test]
    fn a_notes_edit_carries_the_version_it_started_from() {
        let mut vault = vault();
        let a = paper(&mut vault, "A", "A", 2013);
        let b = paper(&mut vault, "B", "B", 2014);
        let first = vault.create_link(a, b, LinkType::Supports, "First");
        let first = first.unwrap().link;
        let id = first.id;
        let now = |vault: &Vault| vault.links(a).unwrap().pop().unwrap();
        vault
            .set_link_note(id, "Second", &first.note_version)
            .unwrap();
        let second = now(&vault);
        assert!(second.note_version > first.note_version);
        assert_eq!(
            base_of(&vault.conn, &second.note_version),
            Some(first.note_version.clone())
        );
        // A new type alone leaves the note, and its version, as they are.
        vault
            .change_link(id, LinkType::Extends, true, None, &first.note_version)
            .unwrap();
        let turned = now(&vault);
        assert_eq!(turned.kind, LinkType::Extends);
        assert_eq!(turned.note, "Second");
        assert_eq!(turned.note_version, second.note_version);
        // One that started before "Second" says so, which is how two edits are told apart (P2).
        vault
            .change_link(
                id,
                LinkType::Supports,
                false,
                Some("Third"),
                &first.note_version,
            )
            .unwrap();
        let third = now(&vault);
        assert_eq!(third.note, "Third");
        assert_eq!(
            base_of(&vault.conn, &third.note_version),
            Some(first.note_version)
        );
        assert!(vault.set_link_note(id, "x", "no version").is_err());
    }

    #[test]
    fn change_type_and_swap_keep_the_link_and_its_place() {
        let mut vault = vault();
        let a = paper(&mut vault, "A", "A", 2013);
        let b = paper(&mut vault, "B", "B", 2014);
        assert!(a.id < b.id);
        let made = vault.create_link(b, a, LinkType::Extends, "Mine").unwrap();
        let (id, v) = (made.link.id, &made.link.note_version);
        let now = |vault: &Vault| {
            let link = vault.links(a).unwrap().pop().unwrap();
            assert_eq!(link.id, id);
            (link.kind, at(&link.from), at(&link.to), link.note)
        };
        let mine = || "Mine".to_owned();
        vault
            .change_link(id, LinkType::Extends, true, None, v)
            .unwrap();
        assert_eq!(now(&vault), (LinkType::Extends, a, b, mine()));
        vault
            .change_link(id, LinkType::Supports, true, None, v)
            .unwrap();
        assert_eq!(now(&vault), (LinkType::Supports, b, a, mine()));
        // Two-way: once, the lower id first, and Swap does nothing.
        vault
            .change_link(id, LinkType::Related, true, Some("New"), v)
            .unwrap();
        assert_eq!(now(&vault), (LinkType::Related, a, b, "New".to_owned()));
        let ops = |vault: &Vault| -> u32 {
            let sql = "SELECT count(*) FROM op_log";
            vault.conn.query_row(sql, [], |row| row.get(0)).unwrap()
        };
        let before = ops(&vault);
        vault
            .change_link(id, LinkType::Related, true, Some("New"), v)
            .unwrap();
        vault.set_link_note(id, "New", v).unwrap();
        assert_eq!(ops(&vault), before, "nothing changed, nothing written");
        vault.set_link_note(id, " ", v).unwrap();
        assert_eq!(now(&vault).3, "");
        vault.create_link(a, b, LinkType::Contradicts, "").unwrap();
        assert!(
            vault
                .change_link(id, LinkType::Contradicts, false, None, v)
                .is_err()
        );
        assert!(
            vault
                .change_link(Uuid::now_v7(), LinkType::Related, false, None, v)
                .is_err()
        );
    }

    #[test]
    fn link_to_finds_papers_with_their_findings_then_leads() {
        let mut vault = vault();
        let old = paper(
            &mut vault,
            "Melatonin for sleep",
            "Eduardo Ferracioli-Oda",
            2013,
        );
        let own = finding(&mut vault, old, "", "Melatonin helps a little");
        let auld = paper(&mut vault, "Efficacy of melatonin", "Fiona Auld", 2017);
        let minutes = finding(&mut vault, auld, "7 minutes", "Small effect");
        let guide = paper(&mut vault, "Insomnia guideline", "Dieter Riemann", 2023);
        let claim = lead(&mut vault, "Melatonin works better early");
        let gone = paper(&mut vault, "Melatonin in mice", "X", 2017);
        vault.delete(Kind::Paper, gone.id).unwrap();
        vault
            .create_link(auld, old, LinkType::Supports, "")
            .unwrap();

        let find = |vault: &Vault, from, query: &str, recent: &[NodeRef]| {
            let recent: Vec<Uuid> = recent.iter().map(|n| n.id).collect();
            let found = vault.link_targets(from, query, &recent).unwrap();
            found.iter().map(|t| at(&t.end)).collect::<Vec<_>>()
        };
        assert_eq!(find(&vault, guide, "melat", &[]), [auld, old, own, claim]);
        // From a finding: its paper and that paper's findings stay out; from a lead, itself.
        assert_eq!(find(&vault, own, "MELATONIN", &[]), [auld, claim]);
        assert_eq!(find(&vault, claim, "melatonin", &[]), [auld, old, own]);
        // Every word, at the start of a word, in the title, the authors or the year.
        assert_eq!(find(&vault, guide, "auld 2017,", &[]), [auld]);
        assert_eq!(find(&vault, guide, "oda sleep", &[]), [old]);
        assert!(find(&vault, guide, "latonin", &[]).is_empty());
        assert!(find(&vault, guide, "auld 2013", &[]).is_empty());
        assert!(find(&vault, guide, "“”", &[]).is_empty());
        // Without its accents, typed or not, and by every part of a joined word (D226).
        let muller = paper(&mut vault, "Café-au-lait spots", "Jörg Müller", 2001);
        for query in ["cafe muller", "Café Müll", "lait", "au-lait 2001"] {
            assert_eq!(find(&vault, guide, query, &[]), [muller], "{query}");
        }
        vault.delete(Kind::Paper, muller.id).unwrap();
        // A finding brings its paper's row.
        assert_eq!(find(&vault, guide, "minutes", &[]), [auld, minutes]);
        // Nothing typed: the papers opened last, then the newest saved.
        assert_eq!(find(&vault, guide, " ", &[gone, old, old]), [old, auld]);
        assert_eq!(find(&vault, claim, "", &[old]), [old, guide, auld]);
        // The types a pair shares, whichever end you start from.
        let linked = |vault: &Vault, from| {
            let targets = vault.link_targets(from, "melatonin", &[]).unwrap();
            targets[0].linked.clone()
        };
        assert_eq!(linked(&vault, old), [LinkType::Supports]);
        assert!(linked(&vault, guide).is_empty());
    }
}
