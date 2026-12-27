//! Device-local values (docs/03 § Settings): kept in the `local` table, never ops, never synced.
//! Recent searches (D146) are here; src/settings.rs and src/export.rs keep theirs here too.

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{Result, vault::Vault};

/// How many recent searches are kept (D146).
const RECENT: usize = 8;

/// A search you ran, for the Find papers page before a query (D146).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Type)]
pub struct RecentSearch {
    pub query: String,
    /// How many results it found.
    pub count: u32,
    /// When (Unix ms).
    pub at: f64,
}

impl Vault {
    /// A device-local value.
    pub fn local(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row("SELECT value FROM local WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .optional()?)
    }

    /// Sets a device-local value, or with `None` removes it.
    pub fn set_local(&self, key: &str, value: Option<&str>) -> Result<()> {
        match value {
            Some(value) => self.conn.execute(
                "INSERT OR REPLACE INTO local (key, value) VALUES (?1, ?2)",
                (key, value),
            )?,
            None => self
                .conn
                .execute("DELETE FROM local WHERE key = ?1", [key])?,
        };
        Ok(())
    }

    pub(crate) fn local_json<T: for<'de> Deserialize<'de> + Default>(
        &self,
        key: &str,
    ) -> Result<T> {
        Ok(self
            .local(key)?
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default())
    }

    pub(crate) fn set_local_json(&self, key: &str, value: &impl Serialize) -> Result<()> {
        self.set_local(key, Some(&serde_json::to_string(value)?))
    }

    /// Your last searches, newest first.
    pub fn recent_searches(&self) -> Result<Vec<RecentSearch>> {
        self.local_json("recent_searches")
    }

    /// Remembers a search and how many results it found; the same query again moves to the top.
    pub fn remember_search(&self, query: &str, count: u32, at: f64) -> Result<()> {
        let query = query.trim();
        if query.is_empty() {
            return Ok(());
        }
        let mut recent = self.recent_searches()?;
        recent.retain(|r| !r.query.eq_ignore_ascii_case(query));
        recent.insert(
            0,
            RecentSearch {
                query: query.to_owned(),
                count,
                at,
            },
        );
        recent.truncate(RECENT);
        self.set_local_json("recent_searches", &recent)
    }

    pub fn forget_search(&self, query: &str) -> Result<()> {
        let mut recent = self.recent_searches()?;
        recent.retain(|r| r.query != query);
        self.set_local_json("recent_searches", &recent)
    }

    pub fn clear_searches(&self) -> Result<()> {
        self.set_local("recent_searches", None)
    }

    /// Clear search history's Undo (D236): the list as it was.
    pub fn restore_searches(&self, searches: &[RecentSearch]) -> Result<()> {
        self.set_local_json("recent_searches", &searches)
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    fn memory() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    #[test]
    fn recent_searches_keep_the_last_eight_newest_first() {
        let vault = memory();
        for i in 0..10 {
            vault
                .remember_search(&format!("query {i}"), i, i as f64)
                .unwrap();
        }
        vault.remember_search("QUERY 5", 50, 99.0).unwrap(); // moves to the top
        let recent = vault.recent_searches().unwrap();
        assert_eq!(recent.len(), 8);
        assert_eq!((recent[0].query.as_str(), recent[0].count), ("QUERY 5", 50));
        assert_eq!(recent[1].query, "query 9");
        vault.forget_search("query 9").unwrap();
        assert_eq!(vault.recent_searches().unwrap().len(), 7);
        let before = vault.recent_searches().unwrap();
        vault.clear_searches().unwrap();
        assert!(vault.recent_searches().unwrap().is_empty());
        // Undo: as it was, dates included.
        vault.restore_searches(&before).unwrap();
        assert_eq!(vault.recent_searches().unwrap(), before);
        // Never an op.
        let ops: i64 = vault
            .conn
            .query_row("SELECT count(*) FROM op_log", [], |r| r.get(0))
            .unwrap();
        assert_eq!(ops, 0);
    }
}
