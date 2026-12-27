//! The counts behind Settings' three figures (D240), and what the vault holds (D242, D243).

use std::collections::HashMap;

use rusqlite::Connection;
use serde::Serialize;
use specta::Type;
use uuid::Uuid;

use crate::{
    Result,
    db::id_at,
    links::{self, LIVE},
    papers::Status,
    vault::Vault,
};

/// The counts behind Settings' three figures (D240), Trash left out. The interface works them out.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Stats {
    pub papers: u32,
    pub processed: u32,
    /// For each processed paper, the links that touch it or one of its findings, added up: a link
    /// between two of them counts for both.
    pub links: u32,
    /// Related suggestions you've seen (D222), and those of them you linked and didn't undo.
    pub suggested: u32,
    pub linked: u32,
}

/// What decides whether there's something to export, and whether an import may start (D242, D243).
/// Trash left out.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Type)]
pub struct Holdings {
    pub papers: u32,
    pub leads: u32,
    pub categories: u32,
    /// When you last exported your whole vault, on this device (Unix ms).
    pub last_exported: Option<f64>,
}

/// Whether an import may start: nothing is out of Trash.
pub(crate) fn empty(conn: &Connection) -> Result<bool> {
    Ok(live(conn, "paper")? + live(conn, "lead")? + live(conn, "category")? == 0)
}

fn live(conn: &Connection, table: &str) -> Result<u32> {
    let sql = format!("SELECT count(*) FROM {table} WHERE deleted_at IS NULL");
    Ok(conn.query_row(&sql, [], |row| row.get(0))?)
}

const LAST_EXPORTED: &str = "last_exported";

impl Vault {
    pub fn stats(&self) -> Result<Stats> {
        let papers = self.papers()?;
        let processed: Vec<Uuid> = (papers.iter())
            .filter(|p| p.status == Status::Processed)
            .map(|p| p.id)
            .collect();
        let links = links::counts(&self.conn)?;
        // How each pair stands: what its last answer says (src/related.rs, `log_again`).
        let mut pairs: HashMap<[Uuid; 2], bool> = HashMap::new();
        let mut stmt = self.conn.prepare_cached(&format!(
            "WITH {LIVE} SELECT e.source_id, e.candidate_id, e.decision = 'linked'
             FROM suggestion_event e
             JOIN live a ON a.id = e.source_id JOIN live b ON b.id = e.candidate_id
             ORDER BY e.created_at"
        ))?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let mut pair = [id_at(row, 0)?, id_at(row, 1)?].map(Option::unwrap_or_default);
            pair.sort();
            pairs.insert(pair, row.get(2)?);
        }
        Ok(Stats {
            papers: papers.len() as u32,
            processed: processed.len() as u32,
            links: processed.iter().filter_map(|id| links.get(id)).sum(),
            suggested: pairs.len() as u32,
            linked: pairs.values().filter(|linked| **linked).count() as u32,
        })
    }

    pub fn holdings(&self) -> Result<Holdings> {
        Ok(Holdings {
            papers: live(&self.conn, "paper")?,
            leads: live(&self.conn, "lead")?,
            categories: live(&self.conn, "category")?,
            last_exported: self.local_json(LAST_EXPORTED)?,
        })
    }

    /// Your whole vault was exported just now (Unix ms).
    pub fn exported_at(&self, at: f64) -> Result<()> {
        self.set_local_json(LAST_EXPORTED, &at)
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use serde_json::json;

    use super::*;
    use crate::{
        links::{LinkType, NodeKind, NodeRef},
        oplog::Kind,
        related::{Shown, SuggestedIn},
    };

    #[test]
    fn the_counts_leave_out_trash_and_count_a_link_for_each_processed_end() {
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let none = Stats {
            papers: 0,
            processed: 0,
            links: 0,
            suggested: 0,
            linked: 0,
        };
        assert_eq!(vault.stats().unwrap(), none);
        assert!(empty(&vault.conn).unwrap());

        let sleep = vault.create_category("Sleep", None).unwrap();
        let papers: Vec<NodeRef> = (0..5)
            .map(|i| {
                let fields = json!({"title": format!("P{i}")})
                    .as_object()
                    .unwrap()
                    .clone();
                let id = vault.create(Kind::Paper, fields).unwrap();
                vault.keep_for_test(id, "test", &[1.0, 0.0]);
                if i < 3 {
                    vault.create_finding(id, None, "", "Mine").unwrap();
                    vault.add_to_category(id, sleep).unwrap();
                }
                NodeRef {
                    kind: NodeKind::Paper,
                    id,
                }
            })
            .collect();
        let [a, b, c, d, e] = papers[..] else {
            panic!("five")
        };
        let on = SuggestedIn::Processing;
        let shown = |node| Shown { node, rank: 1 };
        // From a: b linked, c linked and undone, d set aside, e seen. From b: e seen again.
        vault.related(a.id, Some("test")).unwrap();
        vault
            .link_related(a.id, on, shown(b), LinkType::Supports, false, "")
            .unwrap();
        let undone = vault.link_related(a.id, on, shown(c), LinkType::Related, false, "");
        vault.delete_link(undone.unwrap().link.id).unwrap();
        vault.dismiss_related(a.id, on, shown(d)).unwrap();
        vault.ignore_related(a.id, on, &[shown(e)]).unwrap();
        vault.related(e.id, Some("test")).unwrap();
        vault.ignore_related(e.id, on, &[shown(a)]).unwrap(); // the same pair, from its other end
        vault.create_link(a, d, LinkType::Extends, "").unwrap(); // d is in the Inbox

        let all = Stats {
            papers: 5,
            processed: 3,
            links: 3, // a has two of them, b one
            suggested: 4,
            linked: 1,
        };
        assert_eq!(vault.stats().unwrap(), all);
        vault.delete(Kind::Paper, b.id).unwrap();
        let without = Stats {
            papers: 4,
            processed: 2,
            links: 1,
            suggested: 3,
            linked: 0,
        };
        assert_eq!(vault.stats().unwrap(), without);

        vault.exported_at(5.0).unwrap();
        let holds = Holdings {
            papers: 4,
            leads: 0,
            categories: 1,
            last_exported: Some(5.0),
        };
        assert_eq!(vault.holdings().unwrap(), holds);
        assert!(!empty(&vault.conn).unwrap());
    }
}
