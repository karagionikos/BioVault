//! Your categories (F-09, D30, D173, D174, D181): a tree of any depth, the papers in it, and what
//! deleting and restoring a category does. A refusal's message is the one the interface shows.

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{Value, json};
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result,
    db::id_at,
    oplog::{Action, Hlc, Kind},
    order::last,
    vault::{Vault, Writer},
};

/// The longest name, in characters (D174).
pub(crate) const NAME: usize = 60;

const GONE: &str = "That category isn't there any more.";

/// A category in the tree (C8, D173): `count` is its papers and its sub-categories', each once.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct CategoryNode {
    pub id: Uuid,
    pub name: String,
    pub parent: Nullable<Uuid>,
    pub count: u32,
}

/// What a category's delete did (D174): the categories it took to Trash, and the papers back in the Inbox.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct CategoryDeleted {
    pub categories: u32,
    pub papers_back: u32,
}

/// What a restore did (D181): `renamed` when its name was taken under its parent ("Sleep (2)").
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct CategoryRestored {
    pub name: String,
    pub renamed: Nullable<String>,
}

/// The ids a query gives.
fn ids(conn: &Connection, sql: &str, params: impl rusqlite::Params) -> Result<Vec<Uuid>> {
    let mut stmt = conn.prepare_cached(sql)?;
    let ids = stmt.query_map(params, |row| id_at(row, 0))?;
    Ok(ids
        .filter_map(rusqlite::Result::transpose)
        .collect::<rusqlite::Result<_>>()?)
}

/// A paper's live categories, in the order you added them.
pub(crate) fn of_paper(conn: &Connection, paper: Uuid) -> Result<Vec<Uuid>> {
    ids(
        conn,
        "SELECT m.category_id FROM membership m JOIN category c ON c.id = m.category_id
         WHERE m.paper_id = ?1 AND c.deleted_at IS NULL
         GROUP BY m.category_id ORDER BY min(m.added)",
        [paper.to_string()],
    )
}

/// The live categories directly under `parent`, without `but`: id, name, order.
fn children(
    conn: &Connection,
    parent: Option<Uuid>,
    but: Option<Uuid>,
) -> Result<Vec<(Uuid, String, String)>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, name, \"order\" FROM category
         WHERE parent_id IS ?1 AND deleted_at IS NULL AND id IS NOT ?2 ORDER BY \"order\", id",
    )?;
    let params = [parent, but].map(|id| id.map(|id| id.to_string()));
    let rows = stmt.query_map(params, |row| {
        let id = id_at(row, 0)?.unwrap_or_default();
        Ok((id, row.get(1)?, row.get(2)?))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// The order after every category under `parent`. The interface sorts by name; the order is
/// written so one of your own can come later without a migration (D173).
fn at_the_end(conn: &Connection, parent: Option<Uuid>, but: Option<Uuid>) -> Result<String> {
    let orders: Vec<_> = children(conn, parent, but)?
        .into_iter()
        .map(|(id, _, order)| (id, order))
        .collect();
    Ok(last(&orders))
}

/// The live category called `name` under `parent`, in any case: its id and its name as written.
fn named(
    conn: &Connection,
    name: &str,
    parent: Option<Uuid>,
    but: Option<Uuid>,
) -> Result<Option<(Uuid, String)>> {
    let name = name.to_lowercase();
    let mut children = children(conn, parent, but)?.into_iter();
    let found = children.find(|(_, theirs, _)| theirs.to_lowercase() == name);
    Ok(found.map(|(id, theirs, _)| (id, theirs)))
}

/// `name` by D174's rules: trimmed, 1 to 60 characters, and the only one under its parent.
fn checked(
    conn: &Connection,
    name: &str,
    parent: Option<Uuid>,
    but: Option<Uuid>,
) -> Result<String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("A category needs a name.".into());
    }
    if name.chars().count() > NAME {
        return Err("Use 60 characters or fewer.".into());
    }
    match named(conn, name, parent, but)? {
        Some((_, taken)) => Err(format!("There's already a category called {taken} here.").into()),
        None => Ok(name.to_owned()),
    }
}

/// `name`, or "Sleep (2)", the next free number, if it's taken under `parent` (D181). A long name
/// loses characters before its suffix, so it stays within 60.
fn free_name(conn: &Connection, name: &str, parent: Option<Uuid>) -> Result<String> {
    let mut free = name.to_owned();
    let mut n = 1;
    while named(conn, &free, parent, None)?.is_some() {
        n += 1;
        let suffix = format!(" ({n})");
        let kept: String = name.chars().take(NAME - suffix.len()).collect();
        free = format!("{}{suffix}", kept.trim_end());
    }
    Ok(free)
}

fn create(w: &mut Writer, name: &str, parent: Option<Uuid>) -> Result<Uuid> {
    if let Some(parent) = parent {
        w.check_live(Kind::Category, parent)?;
    }
    let name = checked(&w.tx, name, parent, None)?;
    let order = at_the_end(&w.tx, parent, None)?;
    w.create(
        Kind::Category,
        json!({"name": name, "parent_id": parent, "order": order}),
    )
}

/// The category called `name` under `parent`, made if you have none there.
pub(crate) fn named_or_new(w: &mut Writer, name: &str, parent: Option<Uuid>) -> Result<Uuid> {
    match named(&w.tx, name.trim(), parent, None)? {
        Some((id, _)) => Ok(id),
        None => create(w, name, parent),
    }
}

/// Puts the paper in the category. `from`: the suggestion it came from (source and key), which
/// the op carries, so it's learned (D31).
pub(crate) fn add(
    w: &mut Writer,
    paper: Uuid,
    category: Uuid,
    from: Option<(&str, &str)>,
) -> Result<()> {
    w.check_live(Kind::Paper, paper)?;
    w.check_live(Kind::Category, category)?;
    let mut member = json!({ "category": category });
    if let Some((source, key)) = from {
        member["source"] = json!(source);
        member["key"] = json!(key);
    }
    let set = Some("categories");
    w.op(Kind::Paper, paper, Action::AddMember, set, member, None)
}

pub(crate) struct Found {
    pub name: String,
    pub parent: Option<Uuid>,
    pub deleted_at: Option<Hlc>,
}

/// A category, live or in Trash.
pub(crate) fn find(conn: &Connection, id: Uuid) -> Result<Option<Found>> {
    let sql = "SELECT name, parent_id, deleted_at FROM category WHERE id = ?1";
    let found = conn.query_row(sql, [id.to_string()], |row| {
        Ok(Found {
            name: row.get(0)?,
            parent: id_at(row, 1)?,
            deleted_at: row.get(2)?,
        })
    });
    Ok(found.optional()?)
}

/// One category back from Trash, after its parents if they're there too (the parents only). A
/// parent purged for good leaves it at the top level (D181).
fn bring_back(w: &mut Writer, id: Uuid) -> Result<CategoryRestored> {
    let found = find(&w.tx, id)?.ok_or(GONE)?;
    let mut parent = found.parent;
    if found.deleted_at.is_some() {
        if let Some(above) = parent {
            if find(&w.tx, above)?.is_some() {
                bring_back(w, above)?;
            } else {
                w.set_field(Kind::Category, id, "parent_id", Value::Null)?;
                parent = None;
            }
        }
        let free = free_name(&w.tx, &found.name, parent)?;
        if free != found.name {
            w.set_field(Kind::Category, id, "name", json!(free))?;
            w.restore(Kind::Category, id)?;
            return Ok(CategoryRestored {
                name: found.name,
                renamed: Some(free),
            });
        }
        w.restore(Kind::Category, id)?;
    }
    Ok(CategoryRestored {
        name: found.name,
        renamed: None,
    })
}

/// The sub-categories that went to Trash with this one: later than it, in the same go (`delete`).
pub(crate) fn went_with(conn: &Connection, id: Uuid) -> Result<Vec<Uuid>> {
    let deleted_at = find(conn, id)?.and_then(|c| c.deleted_at);
    ids(
        conn,
        "WITH RECURSIVE sub (id) AS (
             SELECT id FROM category WHERE parent_id = ?1 AND deleted_at > ?2 UNION
             SELECT c.id FROM category c JOIN sub ON c.parent_id = sub.id
             WHERE c.deleted_at > ?2
         ) SELECT id FROM sub",
        (id.to_string(), deleted_at),
    )
}

/// The papers out of Trash in any of these categories, each once.
pub(crate) fn papers_in(conn: &Connection, categories: &[Uuid]) -> Result<HashSet<Uuid>> {
    let mut papers = HashSet::new();
    for category in categories {
        papers.extend(ids(
            conn,
            "SELECT p.id FROM membership m JOIN paper p ON p.id = m.paper_id
             WHERE m.category_id = ?1 AND p.deleted_at IS NULL",
            [category.to_string()],
        )?);
    }
    Ok(papers)
}

/// Moves a category and everything under it to Trash: how many that is.
pub(crate) fn delete(w: &mut Writer, id: Uuid) -> Result<u32> {
    let all = ids(
        &w.tx,
        "WITH RECURSIVE sub (id) AS (
             VALUES (?1) UNION
             SELECT c.id FROM category c JOIN sub ON c.parent_id = sub.id
             WHERE c.deleted_at IS NULL
         ) SELECT id FROM sub",
        [id.to_string()],
    )?;
    // The category itself first: `went_with` tells by the dates what went with it.
    for id in &all {
        w.delete(Kind::Category, *id)?;
    }
    Ok(all.len() as u32)
}

/// Brings a category back with what went with it (`Vault::restore_category`).
pub(crate) fn restore(w: &mut Writer, id: Uuid) -> Result<CategoryRestored> {
    let with_it = went_with(&w.tx, id)?;
    let restored = bring_back(w, id)?;
    for id in with_it {
        w.restore(Kind::Category, id)?;
    }
    Ok(restored)
}

fn processed(conn: &Connection) -> Result<u32> {
    let sql = "SELECT count(*) FROM paper WHERE status = 'processed' AND deleted_at IS NULL";
    Ok(conn.query_row(sql, [], |row| row.get(0))?)
}

impl Vault {
    /// Every live category, with its papers and its sub-categories' counted once each (D173).
    pub fn categories(&self) -> Result<Vec<CategoryNode>> {
        let mut stmt = self
            .conn
            .prepare_cached("SELECT id, name, parent_id FROM category WHERE deleted_at IS NULL")?;
        let rows = stmt.query_map([], |row| {
            Ok(CategoryNode {
                id: id_at(row, 0)?.unwrap_or_default(),
                name: row.get(1)?,
                parent: id_at(row, 2)?,
                count: 0,
            })
        })?;
        let mut nodes = rows.collect::<rusqlite::Result<Vec<_>>>()?;
        let above: HashMap<Uuid, Option<Uuid>> = nodes.iter().map(|n| (n.id, n.parent)).collect();
        let mut papers: HashMap<Uuid, HashSet<Uuid>> = HashMap::new();
        let mut stmt = self.conn.prepare_cached(
            "SELECT DISTINCT m.category_id, m.paper_id FROM membership m
             JOIN paper p ON p.id = m.paper_id WHERE p.deleted_at IS NULL",
        )?;
        let mut members = stmt.query([])?;
        while let Some(row) = members.next()? {
            let (mut at, paper) = (id_at(row, 0)?, id_at(row, 1)?.unwrap_or_default());
            // Up to the top, or to a category that has the paper already: all above it do too.
            while let Some(id) = at.filter(|id| above.contains_key(id)) {
                if !papers.entry(id).or_default().insert(paper) {
                    break;
                }
                at = above[&id];
            }
        }
        for node in &mut nodes {
            node.count = papers.get(&node.id).map_or(0, |p| p.len() as u32);
        }
        Ok(nodes)
    }

    pub fn create_category(&mut self, name: &str, parent: Option<Uuid>) -> Result<Uuid> {
        self.transact(|w| create(w, name, parent))
    }

    pub fn rename_category(&mut self, id: Uuid, name: &str) -> Result<()> {
        self.transact(|w| {
            w.check_live(Kind::Category, id)?;
            let now = find(&w.tx, id)?.ok_or(GONE)?;
            let name = checked(&w.tx, name, now.parent, Some(id))?;
            match name == now.name {
                true => Ok(()),
                false => w.set_field(Kind::Category, id, "name", json!(name)),
            }
        })
    }

    /// Moves a category under `parent` (`None`: the top level), with everything in it. The op log
    /// refuses a move into itself or its own sub-categories; a taken name is refused as on create.
    pub fn move_category(&mut self, id: Uuid, parent: Option<Uuid>) -> Result<()> {
        self.transact(|w| {
            w.check_live(Kind::Category, id)?;
            if let Some(parent) = parent {
                w.check_live(Kind::Category, parent)?;
            }
            let now = find(&w.tx, id)?.ok_or(GONE)?;
            if now.parent == parent {
                return Ok(());
            }
            let order = at_the_end(&w.tx, parent, None)?;
            w.set_field(Kind::Category, id, "parent_id", json!(parent))?;
            checked(&w.tx, &now.name, parent, Some(id))?;
            w.set_field(Kind::Category, id, "order", json!(order))
        })
    }

    /// Moves a category and everything under it to Trash (D174). The papers stay; one left with no
    /// live category goes back to the Inbox.
    pub fn delete_category(&mut self, id: Uuid) -> Result<CategoryDeleted> {
        self.transact(|w| {
            w.check_live(Kind::Category, id)?;
            let before = processed(&w.tx)?;
            Ok(CategoryDeleted {
                categories: delete(w, id)?,
                papers_back: before - processed(&w.tx)?,
            })
        })
    }

    /// Brings a category back with the sub-categories that went to Trash with it, not ones deleted
    /// before (D181). Deleting never touched its papers' memberships, so they're back too.
    pub fn restore_category(&mut self, id: Uuid) -> Result<CategoryRestored> {
        self.transact(|w| restore(w, id))
    }

    pub fn add_to_category(&mut self, paper: Uuid, category: Uuid) -> Result<()> {
        self.transact(|w| match of_paper(&w.tx, paper)?.contains(&category) {
            true => Ok(()),
            false => add(w, paper, category, None),
        })
    }

    /// Takes the paper out of the category. The op names the adds it saw (docs/05).
    pub fn remove_from_category(&mut self, paper: Uuid, category: Uuid) -> Result<()> {
        self.transact(|w| {
            let adds: Vec<String> = {
                let sql = "SELECT added FROM membership WHERE paper_id = ?1 AND category_id = ?2";
                let mut stmt = w.tx.prepare_cached(sql)?;
                let params = [paper, category].map(|id| id.to_string());
                let adds = stmt.query_map(params, |row| row.get(0))?;
                adds.collect::<rusqlite::Result<_>>()?
            };
            if adds.is_empty() {
                return Ok(());
            }
            let (set, member) = (
                Some("categories"),
                json!({ "category": category, "adds": adds }),
            );
            w.op(Kind::Paper, paper, Action::RemoveMember, set, member, None)
        })
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn processed_paper(vault: &mut Vault, categories: &[Uuid]) -> Uuid {
        let paper = vault.create(Kind::Paper, Default::default()).unwrap();
        vault.create_finding(paper, None, "", "Mine").unwrap();
        for category in categories {
            vault.add_to_category(paper, *category).unwrap();
        }
        paper
    }

    /// The tree as paths with their counts, sorted.
    fn tree(vault: &Vault) -> Vec<String> {
        let nodes = vault.categories().unwrap();
        let path = |node: &CategoryNode| {
            let (mut names, mut at) = (vec![node.name.clone()], node.parent);
            while let Some(up) = at.and_then(|id| nodes.iter().find(|n| n.id == id)) {
                names.insert(0, up.name.clone());
                at = up.parent;
            }
            format!("{} {}", names.join("/"), node.count)
        };
        let mut lines: Vec<String> = nodes.iter().map(path).collect();
        lines.sort();
        lines
    }

    fn refusal<T: std::fmt::Debug>(result: Result<T>) -> String {
        result.unwrap_err().to_string()
    }

    #[test]
    fn names_follow_the_rules() {
        let mut vault = vault();
        let sleep = vault.create_category("  Sleep ", None).unwrap();
        assert_eq!(tree(&vault), ["Sleep 0"]);
        let blank = refusal(vault.create_category(" \n", None));
        assert_eq!(blank, "A category needs a name.");
        let sixty = "é".repeat(60);
        vault.create_category(&sixty, None).unwrap();
        let long = refusal(vault.create_category(&format!("{sixty}x"), None));
        assert_eq!(long, "Use 60 characters or fewer.");
        let taken = "There's already a category called Sleep here.";
        assert_eq!(refusal(vault.create_category("SLEEP", None)), taken);

        // The same name under another parent is fine; moving it up beside the other isn't, and a
        // refused move leaves nothing half done.
        let under = vault.create_category("Sleep", Some(sleep)).unwrap();
        assert_eq!(refusal(vault.move_category(under, None)), taken);
        assert!(tree(&vault).contains(&"Sleep/Sleep 0".to_owned()));
        // Its own name in another case is free to it.
        vault.rename_category(sleep, "sleep").unwrap();
        let other = vault.create_category("Exercise", None).unwrap();
        assert!(vault.rename_category(other, "Sleep").is_err());
        assert!(vault.create_category("X", Some(Uuid::now_v7())).is_err());
    }

    #[test]
    fn no_category_moves_into_itself() {
        let mut vault = vault();
        let a = vault.create_category("A", None).unwrap();
        let b = vault.create_category("B", Some(a)).unwrap();
        let c = vault.create_category("C", Some(b)).unwrap();
        for parent in [a, b, c] {
            let refused = refusal(vault.move_category(a, Some(parent)));
            assert_eq!(refused, "Can't move A into its own sub-category");
            // Nor through the op alone, as one from another device would come.
            let op = vault.set_field(Kind::Category, a, "parent_id", json!(parent));
            assert!(op.is_err());
        }
        vault.move_category(c, Some(a)).unwrap();
        vault.move_category(b, Some(c)).unwrap();
        assert_eq!(tree(&vault), ["A 0", "A/C 0", "A/C/B 0"]);
    }

    #[test]
    fn a_count_has_each_paper_once_per_sub_tree() {
        let mut vault = vault();
        let sleep = vault.create_category("Sleep", None).unwrap();
        let rhythm = vault.create_category("Rhythm", Some(sleep)).unwrap();
        let low = vault.create_category("Melatonin", Some(rhythm)).unwrap();
        processed_paper(&mut vault, &[low, sleep, rhythm]);
        let trashed = processed_paper(&mut vault, &[low]);
        processed_paper(&mut vault, &[rhythm]);
        vault.delete(Kind::Paper, trashed).unwrap();
        let counts = ["Sleep 2", "Sleep/Rhythm 2", "Sleep/Rhythm/Melatonin 1"];
        assert_eq!(tree(&vault), counts);
    }

    #[test]
    fn a_delete_takes_the_sub_tree_and_undo_brings_it_back() {
        let mut vault = vault();
        let sleep = vault.create_category("Sleep", None).unwrap();
        let rhythm = vault.create_category("Rhythm", Some(sleep)).unwrap();
        let old = vault.create_category("Old", Some(sleep)).unwrap();
        let exercise = vault.create_category("Exercise", None).unwrap();
        let paper = processed_paper(&mut vault, &[rhythm]);
        processed_paper(&mut vault, &[sleep]);
        processed_paper(&mut vault, &[rhythm, exercise]);
        vault.delete_category(old).unwrap(); // on its own, before
        let deleted = vault.delete_category(sleep).unwrap();
        assert_eq!((deleted.categories, deleted.papers_back), (2, 2));
        assert_eq!(tree(&vault), ["Exercise 1"]);
        assert!(vault.paper(paper).unwrap().back);

        let restored = vault.restore_category(sleep).unwrap();
        assert_eq!((restored.name.as_str(), restored.renamed), ("Sleep", None));
        assert_eq!(tree(&vault), ["Exercise 1", "Sleep 3", "Sleep/Rhythm 2"]);
        assert_eq!(vault.counts().unwrap().inbox, 0);
    }

    /// D181: a taken name, parents in Trash, and a parent purged for good.
    #[test]
    fn a_restore_finds_a_free_name_and_its_parents() {
        let mut vault = vault();
        let first = vault.create_category("Sleep", None).unwrap();
        vault.delete_category(first).unwrap();
        vault.create_category("sleep", None).unwrap();
        vault.create_category("Sleep (2)", None).unwrap();
        let back = vault.restore_category(first).unwrap();
        assert_eq!(back.renamed.as_deref(), Some("Sleep (3)"));

        let long = "x".repeat(60);
        let a = vault.create_category(&long, None).unwrap();
        vault.delete_category(a).unwrap();
        vault.create_category(&long, None).unwrap();
        let back = vault.restore_category(a).unwrap();
        assert_eq!(back.renamed, Some(format!("{} (2)", "x".repeat(56))));

        // The parents only, not their other sub-categories.
        let top = vault.create_category("Top", None).unwrap();
        let mid = vault.create_category("Mid", Some(top)).unwrap();
        let low = vault.create_category("Low", Some(mid)).unwrap();
        vault.create_category("Other", Some(top)).unwrap();
        vault.delete_category(top).unwrap();
        vault.restore_category(low).unwrap();
        let mut now = tree(&vault);
        now.retain(|line| line.starts_with("Top"));
        assert_eq!(now, ["Top 0", "Top/Mid 0", "Top/Mid/Low 0"]);

        // As if the purge of step 1.8 had removed its parent.
        vault.delete_category(mid).unwrap();
        let purge = "DELETE FROM category WHERE id = ?1";
        vault.conn.execute(purge, [mid.to_string()]).unwrap();
        vault.restore_category(low).unwrap();
        assert!(tree(&vault).contains(&"Low 0".to_owned()));
    }

    /// docs/05: a remove takes away the adds it had seen, so an add from another device survives.
    #[test]
    fn a_remove_names_the_adds_it_saw() {
        let mut vault = vault();
        let sleep = vault.create_category("Sleep", None).unwrap();
        let paper = processed_paper(&mut vault, &[sleep]);
        vault.add_to_category(paper, sleep).unwrap(); // already there: no op
        let adds = |vault: &Vault| -> Vec<String> {
            let mut stmt = vault.conn.prepare("SELECT added FROM membership").unwrap();
            let adds = stmt.query_map([], |row| row.get(0)).unwrap();
            adds.map(|add| add.unwrap()).collect()
        };
        let seen = adds(&vault);
        assert_eq!(seen.len(), 1);
        // Another device adds it too; then a remove arrives that had seen only this one's add.
        vault.transact(|w| add(w, paper, sleep, None)).unwrap();
        let member = json!({ "category": sleep, "adds": seen });
        let (action, set) = (Action::RemoveMember, Some("categories"));
        vault
            .transact(|w| w.op(Kind::Paper, paper, action, set, member, None))
            .unwrap();
        assert_eq!(adds(&vault).len(), 1);
        assert_eq!(vault.processing(paper).unwrap().categories, [sleep]);

        vault.remove_from_category(paper, sleep).unwrap();
        vault.remove_from_category(paper, sleep).unwrap(); // gone already: no op
        assert!(adds(&vault).is_empty());
    }
}
