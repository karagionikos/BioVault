//! A paper's findings (F-06, D21, D96, D177, D184): each a stack of blocks, with at most one key
//! result, exactly one takeaway, and notes whose subnotes sit one level deep. Whether the paper is
//! processed follows from them and from its categories (`oplog::apply`).

use rusqlite::{Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result, categories,
    db::id_at,
    oplog::{Action, Kind},
    order::{last, place},
    vault::{Vault, Writer},
};

/// A block's kind (docs/03): at most one key result, exactly one takeaway, any number of notes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum BlockKind {
    KeyResult,
    Takeaway,
    Note,
}

impl BlockKind {
    fn key(self) -> &'static str {
        match self {
            BlockKind::KeyResult => "key_result",
            BlockKind::Takeaway => "takeaway",
            BlockKind::Note => "note",
        }
    }

    pub(crate) fn from_key(key: &str) -> Option<Self> {
        [Self::KeyResult, Self::Takeaway, Self::Note]
            .into_iter()
            .find(|kind| kind.key() == key)
    }
}

/// One block of a finding (D177): `version` is the op it shows, sent back with an edit (D89);
/// `parent` is a subnote's note (D96).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Block {
    pub id: Uuid,
    pub kind: BlockKind,
    pub text: String,
    pub parent: Nullable<Uuid>,
    pub version: String,
}

/// A finding: its blocks in order, each subnote right after its note (D96, D177).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Finding {
    pub id: Uuid,
    pub blocks: Vec<Block>,
}

/// A paper's findings and categories (S5, S6): what processing reads (D184).
#[derive(Clone, Debug, Serialize, Type)]
pub struct Processing {
    pub findings: Vec<Finding>,
    pub categories: Vec<Uuid>,
}

/// What `read_block` reads, in order. A block's version is the last op that wrote its text.
const BLOCK: &str = "SELECT b.id, b.kind, b.text, b.parent_id, (
         SELECT max(o.id) FROM op_log o
         WHERE o.entity = b.id AND (o.action = 'create' OR o.field = 'text')
     ) FROM block b";

/// `None`: a kind this version doesn't know (a sketch, P3).
fn read_block(row: &Row) -> rusqlite::Result<Option<Block>> {
    let Some(kind) = BlockKind::from_key(&row.get::<_, String>(1)?) else {
        return Ok(None);
    };
    Ok(Some(Block {
        id: id_at(row, 0)?.unwrap_or_default(),
        kind,
        text: row.get(2)?,
        parent: id_at(row, 3)?,
        version: row.get(4)?,
    }))
}

fn block(conn: &Connection, id: Uuid) -> Result<Block> {
    let sql = format!("{BLOCK} WHERE b.id = ?1");
    let found = conn
        .query_row(&sql, [id.to_string()], read_block)
        .optional()?;
    Ok(found.flatten().ok_or("That block isn't there any more.")?)
}

pub(crate) fn finding(conn: &Connection, id: Uuid) -> Result<Finding> {
    let mut stmt = conn.prepare_cached(&format!(
        "{BLOCK} WHERE b.finding_id = ?1 AND b.deleted_at IS NULL ORDER BY b.\"order\", b.id"
    ))?;
    let all = stmt
        .query_map([id.to_string()], read_block)?
        .filter_map(rusqlite::Result::transpose)
        .collect::<rusqlite::Result<Vec<Block>>>()?;
    let (subnotes, tops): (Vec<Block>, Vec<Block>) =
        all.into_iter().partition(|b| b.parent.is_some());
    let mut blocks = Vec::new();
    for top in tops {
        let under = Some(top.id);
        blocks.push(top);
        blocks.extend(subnotes.iter().filter(|s| s.parent == under).cloned());
    }
    Ok(Finding { id, blocks })
}

/// The ids and orders a query gives: what `place` reads.
fn siblings(
    conn: &Connection,
    sql: &str,
    params: &[&dyn rusqlite::ToSql],
) -> Result<Vec<(Uuid, String)>> {
    let mut stmt = conn.prepare_cached(sql)?;
    let rows = stmt.query_map(params, |row| {
        Ok((id_at(row, 0)?.unwrap_or_default(), row.get(1)?))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// A paper's live findings in order, without `but`.
pub(crate) fn findings_of(
    conn: &Connection,
    paper: Uuid,
    but: Option<Uuid>,
) -> Result<Vec<(Uuid, String)>> {
    siblings(
        conn,
        "SELECT id, \"order\" FROM finding
         WHERE paper_id = ?1 AND deleted_at IS NULL AND id IS NOT ?2 ORDER BY \"order\", id",
        &[&paper.to_string(), &but.map(|id| id.to_string())],
    )
}

/// A finding's live blocks under `parent` (`None`: its top level) in order, without `but`.
fn blocks_of(
    conn: &Connection,
    finding: Uuid,
    parent: Option<Uuid>,
    but: Option<Uuid>,
) -> Result<Vec<(Uuid, String)>> {
    siblings(
        conn,
        "SELECT id, \"order\" FROM block
         WHERE finding_id = ?1 AND parent_id IS ?2 AND deleted_at IS NULL AND id IS NOT ?3
         ORDER BY \"order\", id",
        &[
            &finding.to_string(),
            &parent.map(|id| id.to_string()),
            &but.map(|id| id.to_string()),
        ],
    )
}

/// The paper a finding belongs to, and whether the finding itself is in Trash.
pub(crate) fn home(conn: &Connection, finding: Uuid) -> Result<Option<(Uuid, bool)>> {
    let mut stmt =
        conn.prepare_cached("SELECT paper_id, deleted_at IS NOT NULL FROM finding WHERE id = ?1")?;
    let home = stmt.query_row([finding.to_string()], |row| {
        let trashed = row.get(1)?;
        Ok(id_at(row, 0)?.map(|paper| (paper, trashed)))
    });
    Ok(home.optional()?.flatten())
}

/// The paper a finding out of Trash belongs to.
pub(crate) fn paper_of(conn: &Connection, finding: Uuid) -> Result<Option<Uuid>> {
    let home = home(conn, finding)?.filter(|(_, trashed)| !trashed);
    Ok(home.map(|(paper, _)| paper))
}

/// A finding's place among its paper's, from 1; one in Trash, the place it would come back to.
pub(crate) fn number(conn: &Connection, finding: Uuid) -> Result<u32> {
    let mut stmt = conn.prepare_cached(
        "SELECT 1 + count(f.id) FROM finding me LEFT JOIN finding f
             ON f.paper_id = me.paper_id AND f.deleted_at IS NULL
             AND (f.\"order\", f.id) < (me.\"order\", me.id)
         WHERE me.id = ?1",
    )?;
    Ok(stmt.query_row([finding.to_string()], |row| row.get(0))?)
}

/// What speaks for a finding, its takeaway or, while that is empty, its key result, and whether
/// that's your words.
pub(crate) fn says(finding: &Finding) -> (String, bool) {
    let words = |kind| {
        let block = finding.blocks.iter().find(|b| b.kind == kind);
        block.map_or("", |b| b.text.trim())
    };
    match words(BlockKind::Takeaway) {
        "" => (words(BlockKind::KeyResult).to_owned(), false),
        takeaway => (takeaway.to_owned(), true),
    }
}

/// The finding a block belongs to, or the paper a finding does.
fn owner(conn: &Connection, kind: Kind, id: Uuid) -> Result<Uuid> {
    let column = match kind {
        Kind::Block => "finding_id",
        _ => "paper_id",
    };
    let sql = format!("SELECT {column} FROM {} WHERE id = ?1", kind.table());
    let owner = conn
        .query_row(&sql, [id.to_string()], |row| id_at(row, 0))
        .optional()?;
    Ok(owner
        .flatten()
        .ok_or("That finding isn't there any more.")?)
}

/// Where a block goes: its order after `after` among `parent`'s blocks. At the top level, naming
/// a subnote means its note, since a note is moved and followed with its subnotes.
fn spot(
    w: &Writer,
    finding: Uuid,
    parent: Option<Uuid>,
    but: Option<Uuid>,
    after: Option<Uuid>,
) -> Result<String> {
    let after = match (parent, after) {
        (None, Some(id)) => Some(block(&w.tx, id)?.parent.unwrap_or(id)),
        (_, after) => after,
    };
    place(&blocks_of(&w.tx, finding, parent, but)?, after)
}

/// A subnote hangs off a live, top-level note of its own finding (D96).
fn check_parent(w: &Writer, finding: Uuid, kind: BlockKind, parent: Option<Uuid>) -> Result<()> {
    let Some(parent) = parent else {
        return Ok(());
    };
    let tops = blocks_of(&w.tx, finding, None, None)?;
    let on_top = tops.iter().any(|(id, _)| *id == parent);
    if kind != BlockKind::Note || !on_top || block(&w.tx, parent)?.kind != BlockKind::Note {
        return Err("Only a note can be a subnote, and only of a top-level note.".into());
    }
    Ok(())
}

/// A finding has at most one key result (docs/03).
fn check_no_key_result(w: &Writer, id: Uuid) -> Result<()> {
    let blocks = finding(&w.tx, id)?.blocks;
    match blocks.iter().any(|b| b.kind == BlockKind::KeyResult) {
        true => Err("This finding has a key result already.".into()),
        false => Ok(()),
    }
}

impl Vault {
    /// A paper's findings in order, and its live categories (D184).
    pub fn processing(&self, paper: Uuid) -> Result<Processing> {
        let findings = findings_of(&self.conn, paper, None)?
            .into_iter()
            .map(|(id, _)| finding(&self.conn, id))
            .collect::<Result<_>>()?;
        Ok(Processing {
            findings,
            categories: categories::of_paper(&self.conn, paper)?,
        })
    }

    /// A finding after `after` (`None`: first) with both its blocks, either possibly empty (D184).
    pub fn create_finding(
        &mut self,
        paper: Uuid,
        after: Option<Uuid>,
        key_result: &str,
        takeaway: &str,
    ) -> Result<Finding> {
        self.transact(|w| {
            w.check_live(Kind::Paper, paper)?;
            let order = place(&findings_of(&w.tx, paper, None)?, after)?;
            let id = w.create(Kind::Finding, json!({"paper_id": paper, "order": order}))?;
            for (kind, text) in [
                (BlockKind::KeyResult, key_result),
                (BlockKind::Takeaway, takeaway),
            ] {
                let order = last(&blocks_of(&w.tx, id, None, None)?);
                w.create(
                    Kind::Block,
                    json!({"finding_id": id, "kind": kind.key(), "order": order, "text": text}),
                )?;
            }
            finding(&w.tx, id)
        })
    }

    /// A key result or a note after the block `after` (`None`: first); `parent`: the note a
    /// subnote hangs off (D96).
    pub fn add_block(
        &mut self,
        finding: Uuid,
        kind: BlockKind,
        after: Option<Uuid>,
        parent: Option<Uuid>,
        text: &str,
    ) -> Result<Block> {
        self.transact(|w| {
            w.check_live(Kind::Finding, finding)?;
            match kind {
                BlockKind::KeyResult => check_no_key_result(w, finding)?,
                BlockKind::Takeaway => return Err("A finding has one takeaway.".into()),
                BlockKind::Note => {}
            }
            check_parent(w, finding, kind, parent)?;
            let order = spot(w, finding, parent, None, after)?;
            let id = w.create(
                Kind::Block,
                json!({"finding_id": finding, "kind": kind.key(), "parent_id": parent,
                       "order": order, "text": text}),
            )?;
            block(&w.tx, id)
        })
    }

    /// A block's text. `base` is the version of the text the edit started from (D89); the answer
    /// carries the new one, which the next save of the same edit starts from. A block in Trash takes it too, so a save still on its way when
    /// you delete the block comes back with Undo (docs/05 § Merge rules, Deletion).
    pub fn set_block_text(&mut self, id: Uuid, text: &str, base: &str) -> Result<Block> {
        let base = base.parse()?;
        self.transact(|w| {
            if block(&w.tx, id)?.text != text {
                let (field, value) = (Some("text"), json!(text));
                w.op(Kind::Block, id, Action::SetField, field, value, Some(base))?;
            }
            block(&w.tx, id)
        })
    }

    /// Moves a block after `after` (`None`: first) among `parent`'s blocks (`None`: the top
    /// level). Its subnotes go with it.
    pub fn move_block(
        &mut self,
        id: Uuid,
        after: Option<Uuid>,
        parent: Option<Uuid>,
    ) -> Result<()> {
        self.transact(|w| {
            w.check_live(Kind::Block, id)?;
            let now = block(&w.tx, id)?;
            let finding = owner(&w.tx, Kind::Block, id)?;
            check_parent(w, finding, now.kind, parent)?;
            let has_subnotes = !blocks_of(&w.tx, finding, Some(id), None)?.is_empty();
            if parent == Some(id) || (parent.is_some() && has_subnotes) {
                return Err(
                    "A note can't go under itself, or under another with its subnotes.".into(),
                );
            }
            let order = spot(w, finding, parent, Some(id), after)?;
            if now.parent != parent {
                w.set_field(Kind::Block, id, "parent_id", json!(parent))?;
            }
            w.set_field(Kind::Block, id, "order", json!(order))
        })
    }

    /// Moves a block to Trash; never the takeaway, since a finding has exactly one.
    pub fn delete_block(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| match block(&w.tx, id)?.kind {
            BlockKind::Takeaway => Err("A takeaway can't be deleted.".into()),
            _ => w.delete(Kind::Block, id),
        })
    }

    /// Brings a block back. A subnote whose note is gone or became a subnote comes back as a note,
    /// so it never returns somewhere nothing shows it.
    pub fn restore_block(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| {
            let now = block(&w.tx, id)?;
            let finding = owner(&w.tx, Kind::Block, id)?;
            if now.kind == BlockKind::KeyResult {
                check_no_key_result(w, finding)?;
            }
            if check_parent(w, finding, now.kind, now.parent).is_err() {
                let order = last(&blocks_of(&w.tx, finding, None, None)?);
                w.set_field(Kind::Block, id, "parent_id", Value::Null)?;
                w.set_field(Kind::Block, id, "order", json!(order))?;
            }
            w.restore(Kind::Block, id)
        })
    }

    /// Moves a finding after `after` (`None`: first).
    pub fn move_finding(&mut self, id: Uuid, after: Option<Uuid>) -> Result<()> {
        self.transact(|w| {
            w.check_live(Kind::Finding, id)?;
            let paper = owner(&w.tx, Kind::Finding, id)?;
            let order = place(&findings_of(&w.tx, paper, Some(id))?, after)?;
            w.set_field(Kind::Finding, id, "order", json!(order))
        })
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::papers::Status;

    fn vault() -> (Vault, Uuid) {
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let paper = vault.create(Kind::Paper, Default::default()).unwrap();
        (vault, paper)
    }

    /// Each finding's blocks as "kind:text", a subnote's indented.
    fn shown(vault: &Vault, paper: Uuid) -> Vec<Vec<String>> {
        let line = |b: &Block| {
            let indent = if b.parent.is_some() { "  " } else { "" };
            format!("{indent}{}:{}", b.kind.key(), b.text)
        };
        let findings = vault.processing(paper).unwrap().findings;
        findings
            .iter()
            .map(|f| f.blocks.iter().map(line).collect())
            .collect()
    }

    fn note(vault: &mut Vault, finding: Uuid, after: Option<Uuid>, text: &str) -> Uuid {
        let note = vault.add_block(finding, BlockKind::Note, after, None, text);
        note.unwrap().id
    }

    #[test]
    fn a_finding_has_its_two_blocks_and_findings_keep_their_order() {
        let (mut vault, paper) = vault();
        let one = vault.create_finding(paper, None, "", "One").unwrap();
        let kinds: Vec<_> = one.blocks.iter().map(|b| b.kind).collect();
        assert_eq!(kinds, [BlockKind::KeyResult, BlockKind::Takeaway]);
        let three = vault.create_finding(paper, Some(one.id), "", "3").unwrap();
        let two = vault.create_finding(paper, Some(one.id), "", "2").unwrap();
        let order = |vault: &Vault| -> Vec<Uuid> {
            let findings = vault.processing(paper).unwrap().findings;
            findings.iter().map(|f| f.id).collect()
        };
        assert_eq!(order(&vault), [one.id, two.id, three.id]);
        vault.move_finding(three.id, None).unwrap();
        assert_eq!(order(&vault), [three.id, one.id, two.id]);
        vault.move_finding(three.id, Some(two.id)).unwrap();
        assert_eq!(order(&vault), [one.id, two.id, three.id]);
        vault.delete(Kind::Finding, two.id).unwrap();
        assert_eq!(order(&vault), [one.id, three.id]);
        vault.restore(Kind::Finding, two.id).unwrap();
        assert_eq!(order(&vault), [one.id, two.id, three.id]);
        assert!(vault.create_finding(Uuid::now_v7(), None, "", "").is_err());
    }

    #[test]
    fn blocks_move_with_their_subnotes_and_subnotes_go_one_level_deep() {
        let (mut vault, paper) = vault();
        let f = vault.create_finding(paper, None, "K", "T").unwrap();
        let (key, takeaway) = (f.blocks[0].id, f.blocks[1].id);
        let a = note(&mut vault, f.id, Some(takeaway), "a");
        let b = note(&mut vault, f.id, Some(a), "b");
        // Alt →: b under a. A new note placed after the subnote goes after the whole note.
        vault.move_block(b, None, Some(a)).unwrap();
        let c = note(&mut vault, f.id, Some(b), "c");
        let rows = |vault: &Vault| shown(vault, paper).remove(0);
        let first = ["key_result:K", "takeaway:T", "note:a", "  note:b", "note:c"];
        assert_eq!(rows(&vault), first);
        vault.move_block(a, Some(key), None).unwrap();
        let moved = ["key_result:K", "note:a", "  note:b", "takeaway:T", "note:c"];
        assert_eq!(rows(&vault), moved);
        // After `b` at the top level means after its note.
        vault.move_block(takeaway, Some(b), None).unwrap();
        assert_eq!(rows(&vault), moved);

        let refused = [
            (a, Some(c)),        // it has a subnote
            (c, Some(b)),        // two levels
            (c, Some(takeaway)), // not a note's
            (takeaway, Some(c)), // not a note
            (c, Some(c)),        // itself
        ];
        for (block, parent) in refused {
            assert!(vault.move_block(block, None, parent).is_err());
        }
        // Alt ←: b is a note again, right after a.
        vault.move_block(b, Some(a), None).unwrap();
        let back = ["key_result:K", "note:a", "note:b", "takeaway:T", "note:c"];
        assert_eq!(rows(&vault), back);
    }

    #[test]
    fn one_key_result_and_one_takeaway_through_delete_and_undo() {
        let (mut vault, paper) = vault();
        let f = vault.create_finding(paper, None, "K", "T").unwrap();
        let (key, takeaway) = (f.blocks[0].id, f.blocks[1].id);
        for kind in [BlockKind::KeyResult, BlockKind::Takeaway] {
            assert!(vault.add_block(f.id, kind, None, None, "").is_err());
        }
        assert!(vault.delete_block(takeaway).is_err());
        vault.delete_block(key).unwrap();
        vault
            .add_block(f.id, BlockKind::KeyResult, None, None, "K2")
            .unwrap();
        assert!(vault.restore_block(key).is_err(), "it has another one now");
        assert_eq!(shown(&vault, paper)[0], ["key_result:K2", "takeaway:T"]);
    }

    /// Undo never brings a subnote back to where nothing shows it.
    #[test]
    fn a_subnote_without_its_note_comes_back_as_a_note() {
        let (mut vault, paper) = vault();
        let f = vault.create_finding(paper, None, "", "T").unwrap();
        let a = note(&mut vault, f.id, None, "a");
        let sub = vault.add_block(f.id, BlockKind::Note, None, Some(a), "sub");
        let sub = sub.unwrap().id;
        // Deleting the note hides its subnote, and Undo shows both again.
        vault.delete_block(a).unwrap();
        assert_eq!(shown(&vault, paper)[0], ["key_result:", "takeaway:T"]);
        vault.restore_block(a).unwrap();
        let both = ["note:a", "  note:sub", "key_result:", "takeaway:T"];
        assert_eq!(shown(&vault, paper)[0], both);
        vault.delete_block(sub).unwrap();
        vault.delete_block(a).unwrap();
        vault.restore_block(sub).unwrap();
        let alone = ["key_result:", "takeaway:T", "note:sub"];
        assert_eq!(shown(&vault, paper)[0], alone);
    }

    #[test]
    fn a_text_edit_carries_the_version_it_started_from() {
        let (mut vault, paper) = vault();
        let f = vault.create_finding(paper, None, "", "").unwrap();
        let first = f.blocks[1].clone();
        let saved = vault.set_block_text(first.id, "Small", &first.version);
        let saved = saved.unwrap();
        assert!(saved.version > first.version);
        let sql = "SELECT base FROM op_log WHERE id = ?1";
        let base: String = vault
            .conn
            .query_row(sql, [&saved.version], |row| row.get(0))
            .unwrap();
        assert_eq!(base, first.version);
        // The same text again writes nothing, and a move isn't an edit of the text.
        let again = vault.set_block_text(first.id, "Small", &saved.version);
        assert_eq!(again.unwrap().version, saved.version);
        vault.move_block(first.id, None, None).unwrap();
        let shown_now = vault.processing(paper).unwrap().findings.remove(0);
        assert_eq!(shown_now.blocks[0].version, saved.version);
        assert!(vault.set_block_text(first.id, "x", "no version").is_err());
        let nothing = vault.set_block_text(Uuid::now_v7(), "x", &saved.version);
        assert!(nothing.is_err());
        // A save that arrives after the delete isn't lost.
        let n = note(&mut vault, f.id, None, "a");
        vault.delete_block(n).unwrap();
        vault.set_block_text(n, "a b", &saved.version).unwrap();
        vault.restore_block(n).unwrap();
        assert_eq!(shown(&vault, paper)[0][0], "note:a b");
    }

    /// docs/03 § Derived status and D149: processed needs both, and going back is dated.
    #[test]
    fn the_status_follows_the_takeaway_and_the_category() {
        let (mut vault, paper) = vault();
        let state = |vault: &Vault| {
            let paper = vault.paper(paper).unwrap();
            (paper.status, paper.back)
        };
        let (new, done, back) = (
            (Status::Inbox, false),
            (Status::Processed, false),
            (Status::Inbox, true),
        );
        let category = vault.create_category("Sleep", None).unwrap();
        vault.add_to_category(paper, category).unwrap();
        let f = vault.create_finding(paper, None, "", " \n\t").unwrap();
        assert_eq!(state(&vault), new, "a blank takeaway isn't one");
        let t = f.blocks[1].clone();
        let t = vault.set_block_text(t.id, "Small", &t.version).unwrap();
        assert_eq!(state(&vault), done);
        assert!(vault.inbox().unwrap().is_empty());

        // Each way back to the Inbox, and forward again.
        let emptied = vault.set_block_text(t.id, "", &t.version).unwrap();
        assert_eq!(state(&vault), back);
        let row = vault.inbox().unwrap().remove(0);
        assert!(row.back && row.inbox_since.unwrap() >= row.saved_at);
        assert_eq!((row.takeaway, row.findings), (false, 1));
        assert_eq!(row.categories, [category]);
        vault
            .set_block_text(t.id, "Small", &emptied.version)
            .unwrap();
        assert_eq!(state(&vault), done);
        vault.delete(Kind::Finding, f.id).unwrap();
        assert_eq!(state(&vault), back);
        vault.restore(Kind::Finding, f.id).unwrap();
        assert_eq!(state(&vault), done);
        vault.remove_from_category(paper, category).unwrap();
        assert_eq!(state(&vault), back);
        assert_eq!(vault.counts().unwrap().inbox, 1);
        // A newer save stays below it: the Inbox goes by when a paper entered it.
        let other = vault.create(Kind::Paper, Default::default()).unwrap();
        vault.add_to_category(paper, category).unwrap();
        vault.remove_from_category(paper, category).unwrap();
        let ids: Vec<_> = vault.inbox().unwrap().iter().map(|p| p.id).collect();
        assert_eq!(ids, [paper, other]);
        let all: Vec<_> = vault.papers().unwrap().iter().map(|p| p.id).collect();
        assert_eq!(all, [other, paper]);
    }
}
