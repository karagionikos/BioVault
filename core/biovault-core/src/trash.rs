//! Trash (F-13, D241): what you deleted by itself, bringing it back with what it belongs to, and
//! deleting for good what has been there for 30 days. What went with something else isn't listed: it
//! comes and goes with it.

use std::{
    collections::HashSet,
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, OptionalExtension, Transaction};
use serde::{Deserialize, Serialize};
use specta::Type;
use uuid::Uuid;

use crate::{
    Result, attachments, categories,
    db::id_at,
    findings,
    labels::Retraction,
    leads,
    links::{self, End, LinkType, NodeKind, NodeRef},
    oplog::{Hlc, Kind},
    papers::{self, Paper, Status},
    vault::{Vault, Writer},
};

/// How long something stays in Trash.
const KEPT: u64 = 30 * 24 * 60 * 60 * 1000;

const GONE: &str = "It isn't in Trash any more: its 30 days are over.";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum TrashKind {
    Paper,
    Finding,
    Link,
    Lead,
    Category,
}

impl TrashKind {
    const ALL: [TrashKind; 5] = [
        TrashKind::Paper,
        TrashKind::Finding,
        TrashKind::Link,
        TrashKind::Lead,
        TrashKind::Category,
    ];

    fn kind(self) -> Kind {
        match self {
            TrashKind::Paper => Kind::Paper,
            TrashKind::Finding => Kind::Finding,
            TrashKind::Link => Kind::Link,
            TrashKind::Lead => Kind::Lead,
            TrashKind::Category => Kind::Category,
        }
    }
}

/// Something that was, or is again, in Trash.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct TrashRef {
    pub kind: TrashKind,
    pub id: Uuid,
}

/// Something you deleted (F-13, D241).
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct TrashItem {
    pub id: Uuid,
    /// When (Unix ms). It goes for good 30 days later.
    pub deleted_at: f64,
    pub what: Trashed,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum Trashed {
    Paper {
        title: String,
        authors: Vec<String>,
        year: Option<i32>,
        /// As it was when you deleted it.
        status: Status,
        retraction: Retraction,
        /// What comes back with it.
        findings: u32,
        links: u32,
    },
    Finding {
        /// Its takeaway, or its key result while that is empty.
        text: String,
        yours: bool,
        /// The paper it's from.
        authors: Vec<String>,
        year: Option<i32>,
        paper_trashed: bool,
    },
    /// Its ends as a list says them. `trashed`: which of the two are in Trash too, or their paper is.
    Link {
        link: LinkType,
        from: End,
        to: End,
        from_trashed: bool,
        to_trashed: bool,
    },
    Lead {
        text: String,
        links: u32,
    },
    Category {
        name: String,
        /// The category it's in, and whether that one is in Trash too.
        parent: Option<String>,
        parent_trashed: bool,
        papers: u32,
        categories: u32,
    },
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum Restored {
    Back {
        /// Everything it brought back, itself first: what Undo deletes again (D245).
        brought: Vec<TrashRef>,
        /// Where a paper went: `Inbox` or `Processed`. `null` for the rest.
        status: Option<Status>,
        /// A category's new name, when its own was taken meanwhile (D181).
        renamed: Option<String>,
    },
    /// It can't come back, and why, in words to show. It stays in Trash.
    Refused { why: String },
}

impl Vault {
    /// What you deleted by itself, last deleted first.
    pub fn trash(&self) -> Result<Vec<TrashItem>> {
        let mut found = Vec::new();
        for kind in TrashKind::ALL {
            for (id, deleted_at) in deleted(&self.conn, kind)? {
                if let Some(what) = trashed(&self.conn, TrashRef { kind, id })? {
                    found.push((
                        deleted_at,
                        TrashItem {
                            id,
                            deleted_at: deleted_at.ms as f64,
                            what,
                        },
                    ));
                }
            }
        }
        // By the whole stamp: things deleted in the same millisecond keep their order too.
        found.sort_by_key(|(deleted_at, _)| std::cmp::Reverse(*deleted_at));
        Ok(found.into_iter().map(|(_, item)| item).collect())
    }

    /// Brings it back, with what it belongs to when that's in Trash too, by Undo's own rules
    /// (D181, D200): all of it or nothing.
    pub fn restore_from_trash(&mut self, item: TrashRef) -> Result<Restored> {
        self.transact(|w| restore(w, item))
    }

    /// Restore's Undo: exactly these go to Trash again, as a new delete (D245).
    pub fn undo_restore(&mut self, brought: &[TrashRef]) -> Result<()> {
        self.transact(|w| {
            for item in brought {
                // What is in Trash by now keeps its date, and what is gone is gone.
                if in_trash(&w.tx, *item)? != Some(false) {
                    continue;
                }
                match item.kind {
                    TrashKind::Link => links::delete(w, item.id)?,
                    TrashKind::Category => {
                        categories::delete(w, item.id)?;
                    }
                    kind => w.delete(kind.kind(), item.id)?,
                }
            }
            Ok(())
        })
    }

    /// Deletes for good what has been in Trash for 30 days, with what hangs on it, and says whether
    /// there was any. Not an op (docs/05 § Merge rules): the log keeps it all, so an id it knows
    /// and no table has was purged.
    pub fn purge(&mut self) -> Result<bool> {
        self.purge_at(SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64)
    }

    fn purge_at(&mut self, now_ms: u64) -> Result<bool> {
        let removed = self.transact(|w| purge(&w.tx, now_ms.saturating_sub(KEPT)))?;
        // Only once the rows are gone for sure, and under the lock, so nothing is being attached.
        let files = self.files.clone();
        self.transact(|w| attachments::sweep(&w.tx, &files))?;
        Ok(removed)
    }
}

/// What is in Trash, without the categories that went with the one they're in.
fn deleted(conn: &Connection, kind: TrashKind) -> Result<Vec<(Uuid, Hlc)>> {
    let went = match kind {
        TrashKind::Category => {
            "AND NOT EXISTS (SELECT 1 FROM category above
                 WHERE above.id = gone.parent_id AND above.deleted_at < gone.deleted_at)"
        }
        _ => "",
    };
    let mut stmt = conn.prepare_cached(&format!(
        "SELECT id, deleted_at FROM {} gone WHERE deleted_at IS NOT NULL {went}",
        kind.kind().table()
    ))?;
    let rows = stmt.query_map([], |row| {
        Ok((id_at(row, 0)?.unwrap_or_default(), row.get(1)?))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// `None`: it's gone for good.
fn in_trash(conn: &Connection, item: TrashRef) -> Result<Option<bool>> {
    let table = item.kind.kind().table();
    let sql = format!("SELECT deleted_at IS NOT NULL FROM {table} WHERE id = ?1");
    let trashed = conn.query_row(&sql, [item.id.to_string()], |row| row.get(0));
    Ok(trashed.optional()?)
}

/// The links that come back with these nodes: neither deleted themselves, nor with an end that stays
/// in Trash.
fn links_back(conn: &Connection, nodes: &[Uuid]) -> Result<u32> {
    let mut back = HashSet::new();
    for node in nodes {
        for link in links::touching(conn, *node)? {
            let shows = |end: NodeRef| -> Result<bool> {
                Ok(nodes.contains(&end.id) || links::shows(conn, end)?)
            };
            if shows(link.from)? && shows(link.to)? {
                back.insert(link.id);
            }
        }
    }
    Ok(back.len() as u32)
}

fn names(paper: &Paper) -> Vec<String> {
    let authors = paper.record.authors.iter();
    authors.map(|author| author.name.clone()).collect()
}

/// A row's words. `None`: what it needs to say isn't there.
fn trashed(conn: &Connection, TrashRef { kind, id }: TrashRef) -> Result<Option<Trashed>> {
    Ok(match kind {
        TrashKind::Paper => {
            let Some(paper) = papers::find_by_id(conn, id)? else {
                return Ok(None);
            };
            let of = NodeRef {
                kind: NodeKind::Paper,
                id,
            };
            let nodes = links::nodes_of(conn, of)?;
            Some(Trashed::Paper {
                authors: names(&paper),
                year: paper.record.year,
                status: paper.status,
                retraction: paper.labels.retraction,
                findings: nodes.len() as u32 - 1,
                links: links_back(conn, &nodes)?,
                title: paper.record.title,
            })
        }
        TrashKind::Finding => {
            let Some((of, _)) = findings::home(conn, id)? else {
                return Ok(None);
            };
            let (text, yours) = findings::says(&findings::finding(conn, id)?);
            papers::find_by_id(conn, of)?.map(|paper| Trashed::Finding {
                text,
                yours,
                authors: names(&paper),
                year: paper.record.year,
                paper_trashed: paper.deleted,
            })
        }
        TrashKind::Link => {
            let Some(link) = links::stored(conn, id)? else {
                return Ok(None);
            };
            let ends = (
                links::any_end(conn, link.from)?,
                links::any_end(conn, link.to)?,
            );
            let (Some((from, from_trashed)), Some((to, to_trashed))) = ends else {
                return Ok(None);
            };
            Some(Trashed::Link {
                link: link.kind,
                from,
                to,
                from_trashed,
                to_trashed,
            })
        }
        TrashKind::Lead => {
            let links = links_back(conn, &[id])?;
            leads::stored(conn, id)?.map(|lead| Trashed::Lead {
                text: lead.text,
                links,
            })
        }
        TrashKind::Category => {
            let Some(category) = categories::find(conn, id)? else {
                return Ok(None);
            };
            let above = category.parent.map(|parent| categories::find(conn, parent));
            let above = above.transpose()?.flatten();
            let mut all = categories::went_with(conn, id)?;
            let subs = all.len() as u32;
            all.push(id);
            Some(Trashed::Category {
                name: category.name,
                parent_trashed: above.as_ref().is_some_and(|c| c.deleted_at.is_some()),
                parent: above.map(|c| c.name),
                papers: categories::papers_in(conn, &all)?.len() as u32,
                categories: subs,
            })
        }
    })
}

fn restore(w: &mut Writer, item: TrashRef) -> Result<Restored> {
    let mut brought = vec![item];
    let mut renamed = None;
    match (in_trash(&w.tx, item)?, item.kind) {
        (None, _) => return Ok(Restored::Refused { why: GONE.into() }),
        (Some(false), _) => {} // back already, by a toast's Undo
        (_, TrashKind::Category) => {
            let mut above = categories::find(&w.tx, item.id)?.and_then(|c| c.parent);
            while let Some(id) = above {
                let Some(parent) = categories::find(&w.tx, id)?.filter(|c| c.deleted_at.is_some())
                else {
                    break;
                };
                let kind = TrashKind::Category;
                brought.push(TrashRef { kind, id });
                above = parent.parent;
            }
            renamed = categories::restore(w, item.id)?.renamed;
        }
        (_, TrashKind::Link) => {
            let link = links::stored(&w.tx, item.id)?.ok_or(GONE)?;
            if links::taken(&w.tx, (link.from, link.to), link.kind, Some(link.id))? {
                let a = if link.kind == LinkType::Extends {
                    "an"
                } else {
                    "a"
                };
                let why = format!("These two already have {a} {} link.", link.kind.name());
                return Ok(Restored::Refused { why });
            }
            links::restore(w, &link)?;
            for end in [link.from, link.to] {
                bring_node(w, end, &mut brought)?;
            }
        }
        (_, kind) => {
            w.restore(kind.kind(), item.id)?;
            if kind == TrashKind::Finding {
                let finding = NodeRef {
                    kind: NodeKind::Finding,
                    id: item.id,
                };
                bring_node(w, finding, &mut brought)?;
            }
        }
    }
    let status = match item.kind {
        TrashKind::Paper => papers::find_by_id(&w.tx, item.id)?.map(|paper| paper.status),
        _ => None,
    };
    Ok(Restored::Back {
        brought,
        status,
        renamed,
    })
}

/// Brings a node back if it's in Trash, and its paper, adding them to `brought`.
fn bring_node(w: &mut Writer, node: NodeRef, brought: &mut Vec<TrashRef>) -> Result<()> {
    let kind = match node.kind {
        NodeKind::Paper => TrashKind::Paper,
        NodeKind::Finding => TrashKind::Finding,
        NodeKind::Lead => TrashKind::Lead,
    };
    let item = TrashRef { kind, id: node.id };
    if in_trash(&w.tx, item)? == Some(true) {
        w.restore(kind.kind(), node.id)?;
        brought.push(item);
    }
    match node.kind {
        NodeKind::Finding => match findings::home(&w.tx, node.id)? {
            Some((id, _)) => {
                let kind = NodeKind::Paper;
                bring_node(w, NodeRef { kind, id }, brought)
            }
            None => Ok(()),
        },
        _ => Ok(()),
    }
}

/// Every table a vault's content is in, with what a row of it needs to be there. In this order, since
/// one hangs on another. Not `suggestion_event`: the link model reads those whatever became of the
/// papers (D66). Nor a category whose parent went: it comes back to the top level (D181).
const HANGS: [(&str, &str); 12] = [
    ("finding", "paper_id IN (SELECT id FROM paper)"),
    ("block", "finding_id IN (SELECT id FROM finding)"),
    (
        "block",
        "parent_id IS NULL OR parent_id IN (SELECT id FROM block)",
    ),
    ("link", "from_id IN node AND to_id IN node"),
    ("attachment", "owner_ref IN node"),
    (
        "membership",
        "paper_id IN (SELECT id FROM paper) AND category_id IN (SELECT id FROM category)",
    ),
    ("ignored_suggestion", "paper_id IN (SELECT id FROM paper)"),
    ("topic_mapping", "category_id IN (SELECT id FROM category)"),
    ("not_related", "a_id IN node AND b_id IN node"),
    ("map_position", "node_id IN node"),
    ("fingerprint", "node_id IN node"),
    ("words", "node IN node OR node IN (SELECT id FROM block)"),
];

/// Deletes for good what went to Trash before `before` (Unix ms), and whatever hangs on it.
fn purge(tx: &Transaction, before: u64) -> Result<bool> {
    let mut removed = 0;
    for kind in Kind::ALL {
        if ![Kind::SuggestionEvent, Kind::Setting].contains(&kind) {
            let sql = format!("DELETE FROM {} WHERE deleted_at < ?1", kind.table());
            removed += tx.execute(&sql, [format!("{before:013}")])?;
        }
    }
    if removed == 0 {
        return Ok(false);
    }
    for (table, needs) in HANGS {
        tx.execute(
            &format!(
                "WITH node (id) AS (
                     SELECT id FROM paper UNION ALL SELECT id FROM finding
                     UNION ALL SELECT id FROM lead
                 ) DELETE FROM {table} WHERE NOT ({needs})"
            ),
            [],
        )?;
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use serde_json::{Value, json};

    use super::*;
    use crate::{
        findings::BlockKind,
        related::{Shown, SuggestedIn},
    };

    const DAY: u64 = 24 * 60 * 60 * 1000;

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn now() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_millis() as u64
    }

    fn at(kind: TrashKind, id: Uuid) -> TrashRef {
        TrashRef { kind, id }
    }

    fn node(kind: NodeKind, id: Uuid) -> NodeRef {
        NodeRef { kind, id }
    }

    fn paper(vault: &mut Vault, title: &str) -> Uuid {
        let authors = json!([{"name": format!("A {title}")}]);
        let fields = json!({"title": title, "year": 2017, "authors": authors});
        let fields = fields.as_object().unwrap().clone();
        vault.create(Kind::Paper, fields).unwrap()
    }

    fn finding(vault: &mut Vault, paper: Uuid, takeaway: &str) -> Uuid {
        let last = vault.processing(paper).unwrap().findings.pop();
        let made = vault.create_finding(paper, last.map(|f| f.id), "Key", takeaway);
        made.unwrap().id
    }

    fn link(vault: &mut Vault, from: NodeRef, to: NodeRef) -> Uuid {
        let made = vault.create_link(from, to, LinkType::Supports, "");
        made.unwrap().link.id
    }

    /// The ids listed, last deleted first.
    fn listed(vault: &Vault) -> Vec<Uuid> {
        vault.trash().unwrap().iter().map(|i| i.id).collect()
    }

    fn what(vault: &Vault, id: Uuid) -> Trashed {
        let all = vault.trash().unwrap();
        let item = all.into_iter().find(|i| i.id == id);
        item.expect("in Trash").what
    }

    fn back(vault: &mut Vault, kind: TrashKind, id: Uuid) -> Vec<TrashRef> {
        match vault.restore_from_trash(at(kind, id)).unwrap() {
            Restored::Back { brought, .. } => brought,
            Restored::Refused { why } => panic!("{why}"),
        }
    }

    fn count(vault: &Vault, sql: &str) -> i64 {
        vault.conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    #[test]
    fn it_lists_what_you_deleted_by_itself_and_what_comes_back_with_it() {
        let mut vault = vault();
        let (a, b) = (paper(&mut vault, "Auld"), paper(&mut vault, "Riemann"));
        let (one, two) = (finding(&mut vault, a, "Mine"), finding(&mut vault, a, " "));
        let lead = vault.create_lead("Early beats high.", None).unwrap().id;
        let (on_a, on_b) = (node(NodeKind::Paper, a), node(NodeKind::Paper, b));
        link(&mut vault, node(NodeKind::Finding, one), on_b);
        let to_lead = link(&mut vault, on_a, node(NodeKind::Lead, lead));
        let gone = link(&mut vault, on_b, on_a);
        assert!(vault.trash().unwrap().is_empty());

        vault.delete(Kind::Finding, two).unwrap();
        vault.delete_link(gone).unwrap();
        vault.delete(Kind::Lead, lead).unwrap();
        vault.delete(Kind::Paper, a).unwrap();
        // Its first finding and its links went with the paper: no rows of their own.
        assert_eq!(listed(&vault), [a, lead, gone, two]);
        let all = vault.trash().unwrap();
        assert!(all.windows(2).all(|w| w[0].deleted_at >= w[1].deleted_at));
        assert_eq!(
            what(&vault, a),
            Trashed::Paper {
                title: "Auld".into(),
                authors: vec!["A Auld".into()],
                year: Some(2017),
                status: Status::Inbox,
                retraction: Retraction::Unknown,
                // The second finding and the deleted link stay in Trash, and the lead is there too.
                findings: 1,
                links: 1,
            }
        );
        // The takeaway is blank, so its key result speaks for it, and it isn't in your words.
        assert_eq!(
            what(&vault, two),
            Trashed::Finding {
                text: "Key".into(),
                yours: false,
                authors: vec!["A Auld".into()],
                year: Some(2017),
                paper_trashed: true,
            }
        );
        let Trashed::Link {
            from,
            to,
            from_trashed,
            to_trashed,
            ..
        } = what(&vault, gone)
        else {
            panic!("a link")
        };
        assert_eq!((from.id, from_trashed), (b, false));
        assert_eq!((to.id, to.text.as_str(), to_trashed), (a, "Auld", true));
        // The link to it comes back only once its paper is back too.
        let claim = |links| Trashed::Lead {
            text: "Early beats high.".into(),
            links,
        };
        assert_eq!(what(&vault, lead), claim(0));
        vault.restore(Kind::Paper, a).unwrap();
        assert_eq!(what(&vault, lead), claim(1));
        assert!(vault.links(on_a).unwrap().iter().all(|l| l.id != to_lead));
    }

    #[test]
    fn a_finding_brings_its_paper_and_undo_deletes_exactly_what_came_back() {
        let mut vault = vault();
        let a = paper(&mut vault, "Auld");
        let (one, two) = (finding(&mut vault, a, "One"), finding(&mut vault, a, "Two"));
        vault.delete(Kind::Finding, two).unwrap();
        vault.delete(Kind::Paper, a).unwrap();
        let before = vault.trash().unwrap();
        let brought = back(&mut vault, TrashKind::Finding, two);
        assert_eq!(
            brought,
            [at(TrashKind::Finding, two), at(TrashKind::Paper, a)]
        );
        assert!(listed(&vault).is_empty());
        let ids: Vec<Uuid> = (vault.processing(a).unwrap().findings.iter())
            .map(|f| f.id)
            .collect();
        assert_eq!(ids, [one, two]);

        vault.undo_restore(&brought).unwrap();
        assert_eq!(listed(&vault), [a, two]);
        // A new delete, so the 30 days start again.
        let after = vault.trash().unwrap();
        assert!(after[1].deleted_at >= before[0].deleted_at);
        // Deleting it again by itself first isn't undone twice: its date stays.
        vault.undo_restore(&brought).unwrap();
        assert_eq!(vault.trash().unwrap(), after);
    }

    #[test]
    fn a_restored_paper_says_where_it_went() {
        let mut vault = vault();
        let a = paper(&mut vault, "Auld");
        finding(&mut vault, a, "Mine");
        let status = |vault: &mut Vault| {
            vault.delete(Kind::Paper, a).unwrap();
            match vault.restore_from_trash(at(TrashKind::Paper, a)).unwrap() {
                Restored::Back { status, .. } => status,
                Restored::Refused { why } => panic!("{why}"),
            }
        };
        assert_eq!(status(&mut vault), Some(Status::Inbox));
        let sleep = vault.create_category("Sleep", None).unwrap();
        vault.add_to_category(a, sleep).unwrap();
        assert_eq!(status(&mut vault), Some(Status::Processed));
    }

    #[test]
    fn a_link_brings_both_its_ends_unless_the_two_have_one_of_its_type() {
        let mut vault = vault();
        let (a, b) = (paper(&mut vault, "Auld"), paper(&mut vault, "Riemann"));
        let one = finding(&mut vault, a, "One");
        let (from, to) = (node(NodeKind::Finding, one), node(NodeKind::Paper, b));
        let first = link(&mut vault, from, to);
        vault.delete_link(first).unwrap();
        for (kind, id) in [(Kind::Finding, one), (Kind::Paper, a), (Kind::Paper, b)] {
            vault.delete(kind, id).unwrap();
        }
        let brought = back(&mut vault, TrashKind::Link, first);
        assert_eq!(
            brought,
            [
                at(TrashKind::Link, first),
                at(TrashKind::Finding, one),
                at(TrashKind::Paper, a),
                at(TrashKind::Paper, b)
            ]
        );
        assert_eq!(vault.links(to).unwrap().len(), 1);

        vault.delete_link(first).unwrap();
        let second = link(&mut vault, from, to);
        let ops = "SELECT count(*) FROM op_log";
        let before = count(&vault, ops);
        let refused = vault.restore_from_trash(at(TrashKind::Link, first));
        let why = "These two already have a Supports link.".to_owned();
        assert_eq!(refused.unwrap(), Restored::Refused { why });
        assert_eq!((count(&vault, ops), listed(&vault)), (before, vec![first]));
        vault.delete_link(second).unwrap();
        back(&mut vault, TrashKind::Link, first);
    }

    #[test]
    fn a_category_brings_its_parents_and_its_own_sub_categories() {
        let mut vault = vault();
        let sleep = vault.create_category("Sleep", None).unwrap();
        let rhythm = vault.create_category("Rhythm", Some(sleep)).unwrap();
        let light = vault.create_category("Light", Some(rhythm)).unwrap();
        let old = vault.create_category("Old", Some(rhythm)).unwrap();
        let a = paper(&mut vault, "Auld");
        vault.add_to_category(a, light).unwrap();
        vault.add_to_category(a, rhythm).unwrap();
        vault.delete_category(old).unwrap();
        vault.delete_category(rhythm).unwrap();
        vault.delete_category(sleep).unwrap();
        // Light went with Rhythm. Old and Rhythm were deleted by themselves.
        assert_eq!(listed(&vault), [sleep, rhythm, old]);
        assert_eq!(
            what(&vault, rhythm),
            Trashed::Category {
                name: "Rhythm".into(),
                parent: Some("Sleep".into()),
                parent_trashed: true,
                papers: 1,
                categories: 1,
            }
        );
        let brought = back(&mut vault, TrashKind::Category, rhythm);
        let ours = [
            at(TrashKind::Category, rhythm),
            at(TrashKind::Category, sleep),
        ];
        assert_eq!(brought, ours);
        assert_eq!(listed(&vault), [old]);
        assert_eq!(vault.categories().unwrap().len(), 3);
        // §6.1 of the contract: the sub-category isn't named, and Undo takes it along.
        vault.undo_restore(&brought).unwrap();
        assert_eq!(listed(&vault), [sleep, rhythm, old]);

        vault.create_category("sleep", None).unwrap();
        let renamed = vault.restore_from_trash(at(TrashKind::Category, sleep));
        let Restored::Back { renamed, .. } = renamed.unwrap() else {
            panic!("refused")
        };
        assert_eq!(renamed.as_deref(), Some("Sleep (2)"));
    }

    /// Everything that hangs on it goes with it, whatever table it's in (docs/10, step 1.8's rows).
    #[test]
    fn after_30_days_it_goes_for_good_with_all_that_hangs_on_it() {
        let mut vault = vault();
        let (a, b) = (paper(&mut vault, "Auld"), paper(&mut vault, "Riemann"));
        let one = finding(&mut vault, a, "Mine");
        let theirs = finding(&mut vault, b, "Stays");
        let lead = vault.create_lead("A claim", None).unwrap().id;
        let (on_a, on_b) = (node(NodeKind::Paper, a), node(NodeKind::Paper, b));
        link(&mut vault, on_a, on_b);
        link(
            &mut vault,
            node(NodeKind::Finding, one),
            node(NodeKind::Lead, lead),
        );
        vault.attach_link(on_a, "https://a.org/x", false).unwrap();
        let on_one = node(NodeKind::Finding, one);
        vault.attach_link(on_one, "https://a.org/y", false).unwrap();
        let sleep = vault.create_category("Sleep", None).unwrap();
        let light = vault.create_category("Light", Some(sleep)).unwrap();
        for paper in [a, b] {
            vault.add_to_category(paper, sleep).unwrap();
            vault.add_to_category(paper, light).unwrap();
            vault.keep_for_test(paper, "test", &[1.0, 0.0]);
        }
        vault.keep_for_test(one, "test", &[1.0, 0.0]);
        vault.related(b, Some("test")).unwrap();
        let shown = Shown {
            node: on_one,
            rank: 1,
        };
        vault
            .dismiss_related(b, SuggestedIn::Processing, shown)
            .unwrap();
        let place = json!({"x": 1, "y": 2, "pinned": false});
        vault.set_field(Kind::Paper, a, "place", place).unwrap();
        let events = count(&vault, "SELECT count(*) FROM suggestion_event");

        vault.delete(Kind::Paper, a).unwrap();
        vault.delete_category(sleep).unwrap();
        assert!(!vault.purge_at(now() + 29 * DAY).unwrap());
        assert_eq!(listed(&vault), [sleep, a]);
        assert!(vault.purge_at(now() + 31 * DAY).unwrap());
        assert!(listed(&vault).is_empty());
        assert!(!vault.purge_at(now() + 31 * DAY).unwrap());

        for table in [
            "link",
            "attachment",
            "category",
            "membership",
            "not_related",
            "map_position",
        ] {
            let rows = count(&vault, &format!("SELECT count(*) FROM {table}"));
            assert_eq!(rows, 0, "{table}");
        }
        // The other paper, its finding, the lead, their words and what was read of them stay.
        for (table, rows) in [
            ("paper", 1),
            ("finding", 1),
            ("lead", 1),
            ("fingerprint", 1),
        ] {
            let found = count(&vault, &format!("SELECT count(*) FROM {table}"));
            assert_eq!(found, rows, "{table}");
        }
        assert_eq!(
            count(
                &vault,
                "SELECT count(*) FROM words WHERE words MATCH 'mine'"
            ),
            0
        );
        assert_eq!(
            count(
                &vault,
                "SELECT count(*) FROM words WHERE words MATCH 'stays'"
            ),
            1
        );
        assert_eq!(vault.processing(b).unwrap().findings[0].id, theirs);
        assert_eq!(
            count(&vault, "SELECT count(*) FROM suggestion_event"),
            events
        );
        // The one other reason a Restore is refused.
        let gone = vault.restore_from_trash(at(TrashKind::Paper, a)).unwrap();
        assert_eq!(gone, Restored::Refused { why: GONE.into() });
    }

    /// A note and its subnotes, and an attachment, are never listed, but they go too.
    #[test]
    fn deleted_notes_and_attachments_go_for_good_without_a_row() {
        let mut vault = vault();
        let a = paper(&mut vault, "Auld");
        let one = finding(&mut vault, a, "Mine");
        let note = vault.add_block(one, BlockKind::Note, None, None, "note");
        let note = note.unwrap().id;
        let sub = vault.add_block(one, BlockKind::Note, None, Some(note), "sub");
        sub.unwrap();
        let on_a = node(NodeKind::Paper, a);
        let kept = vault.attach_link(on_a, "https://a.org/x", false).unwrap();
        vault.delete_block(note).unwrap();
        vault.delete(Kind::Attachment, kept.id).unwrap();
        assert!(listed(&vault).is_empty());
        assert!(vault.purge_at(now() + 31 * DAY).unwrap());
        assert_eq!(count(&vault, "SELECT count(*) FROM block"), 2);
        assert_eq!(count(&vault, "SELECT count(*) FROM attachment"), 0);
    }

    /// The folder's files: one goes once no attachment names it, and only if this vault's log did.
    /// Another vault's stay, as when `vault.db` was moved away to start an empty one.
    #[test]
    fn an_images_file_goes_with_its_last_attachment() {
        const PNG: &[u8] = b"\x89PNG\r\n\x1a\nan image";
        let dir = std::env::temp_dir().join(format!("biovault-test-{}", Uuid::now_v7()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut vault = Vault::open(&dir.join("vault.db")).unwrap();
        let (a, b) = (paper(&mut vault, "Auld"), paper(&mut vault, "Riemann"));
        let mut attach = |paper| {
            let owner = node(NodeKind::Paper, paper);
            vault.attach_image(owner, "x.png", PNG).unwrap().unwrap().id
        };
        let (one, two) = (attach(a), attach(b));
        let (file, _) = vault.image(one).unwrap();
        let theirs = file.with_file_name(format!("{}.png", "0".repeat(64)));
        std::fs::write(&theirs, PNG).unwrap();

        vault.delete(Kind::Attachment, one).unwrap();
        vault.purge_at(now() + 31 * DAY).unwrap();
        assert!(file.exists(), "the other attachment still names it");
        vault.delete(Kind::Attachment, two).unwrap();
        vault.purge_at(now()).unwrap();
        assert!(file.exists(), "Undo still needs it");
        vault.purge_at(now() + 31 * DAY).unwrap();
        assert!(!file.exists());
        assert!(theirs.exists());
        drop(vault);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_thing_in_trash_with_a_value_of_another_kind_is_refused_and_not_lost() {
        let mut vault = vault();
        let a = paper(&mut vault, "Auld");
        vault.delete(Kind::Paper, a).unwrap();
        let wrong = vault.restore_from_trash(at(TrashKind::Lead, a)).unwrap();
        assert_eq!(wrong, Restored::Refused { why: GONE.into() });
        assert_eq!(listed(&vault), [a]);
        let _: Value = serde_json::to_value(vault.trash().unwrap()).unwrap();
    }
}
