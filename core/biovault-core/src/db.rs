//! The SQLite file: opening it and bringing its schema up to date (docs/09 § Versioning).

use std::path::Path;

use rusqlite::{Connection, Row, TransactionBehavior, types::Type};
use uuid::Uuid;

use crate::Result;

/// `migrations!["0001_x", …]`: each name with the SQL of `migrations/<name>.sql`.
macro_rules! migrations {
    ($($name:literal),* $(,)?) => {
        &[$(($name, include_str!(concat!("../migrations/", $name, ".sql")))),*]
    };
}

/// Each migration runs once, in order; `PRAGMA user_version` counts how many have run.
/// Files are named `NNNN_what_it_adds.sql`: the schema version they produce, then what they add
/// in snake_case (e.g. `0002_api_cache`). Append-only (D89): never edit one, add the next.
const MIGRATIONS: &[(&str, &str)] = migrations![
    "0001_op_log_and_core_entities",
    "0002_api_cache",
    "0003_paper_details_and_label_corrections",
    "0004_processing_and_categories",
    "0005_paper_identifier_indexes",
    "0006_links_leads_and_attachments",
    "0007_related_and_vault_search",
    "0008_map_positions",
];

/// The schema version this build writes. Devices sync only when theirs match (docs/05 § Versioning).
pub const SCHEMA_VERSION: u32 = MIGRATIONS.len() as u32;

/// Opens the vault file, creating it if needed, and runs the migrations it hasn't had yet.
pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    migrate(&mut conn)?;
    Ok(conn)
}

/// The id in column `i`, if it has one.
pub(crate) fn id_at(row: &Row, i: usize) -> rusqlite::Result<Option<Uuid>> {
    let text: Option<String> = row.get(i)?;
    text.map(|t| t.parse())
        .transpose()
        .map_err(|e| rusqlite::Error::FromSqlConversionFailure(i, Type::Text, Box::new(e)))
}

fn migrate(conn: &mut Connection) -> Result<()> {
    loop {
        // Write lock first, then read the version: two copies of the app opening the file at
        // once run each migration once between them.
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        let version: u32 = tx.pragma_query_value(None, "user_version", |row| row.get(0))?;
        // An older app would misread a newer schema, and could damage it.
        if version > SCHEMA_VERSION {
            return Err(format!(
                "this vault has schema version {version}, newer than this app's \
                 {SCHEMA_VERSION}: update BioVault"
            )
            .into());
        }
        let Some((_, sql)) = MIGRATIONS.get(version as usize) else {
            return Ok(());
        };
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version + 1)?;
        tx.commit()?;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn user_version(conn: &Connection) -> u32 {
        conn.pragma_query_value(None, "user_version", |row| row.get(0))
            .unwrap()
    }

    /// docs/09: migrations are tested from every previous version.
    #[test]
    fn migrates_from_every_earlier_version() {
        for start in 0..=SCHEMA_VERSION {
            let mut conn = Connection::open_in_memory().unwrap();
            for (_, sql) in &MIGRATIONS[..start as usize] {
                conn.execute_batch(sql).unwrap();
            }
            conn.pragma_update(None, "user_version", start).unwrap();
            migrate(&mut conn).unwrap();
            assert_eq!(user_version(&conn), SCHEMA_VERSION, "from version {start}");
        }
    }

    /// Version 4: a paper saved before it entered the Inbox when it was saved (D149).
    #[test]
    fn papers_saved_before_processing_keep_their_place_in_the_inbox() {
        let mut conn = Connection::open_in_memory().unwrap();
        for (_, sql) in &MIGRATIONS[..3] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 3).unwrap();
        conn.execute_batch(
            "INSERT INTO paper (id, created_at, updated_at, created_by_device)
             VALUES ('p', 'saved', 'edited', 'd')",
        )
        .unwrap();
        migrate(&mut conn).unwrap();
        let since: String = conn
            .query_row("SELECT inbox_since FROM paper", [], |row| row.get(0))
            .unwrap();
        assert_eq!(since, "saved");
    }

    /// Version 7: what a vault already has can be found by its words.
    #[test]
    fn a_vault_from_before_search_can_be_searched_whole() {
        let mut conn = Connection::open_in_memory().unwrap();
        for (_, sql) in &MIGRATIONS[..6] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 6).unwrap();
        conn.execute_batch(
            "INSERT INTO paper (id, title, authors, created_at, updated_at, created_by_device)
             VALUES ('p', 'Sleeping late', '[{\"name\": \"D Riemann\"}]', '1', '1', 'd');
             INSERT INTO lead (id, text, created_at, updated_at, created_by_device)
             VALUES ('l', 'Sleep first', '2', '2', 'd');",
        )
        .unwrap();
        migrate(&mut conn).unwrap();
        let found = |word: &str| -> String {
            let sql = "SELECT group_concat(node || ' ' || field, ', ' ORDER BY node DESC)
                       FROM words WHERE words MATCH ?1";
            conn.query_row(sql, [word], |row| row.get(0)).unwrap()
        };
        assert_eq!(found("sleep"), "p title, l claim");
        assert_eq!(found("riemann"), "p authors");
    }

    /// The naming rule above, and no file in migrations/ left out of the list.
    #[test]
    fn migrations_are_named_by_the_version_they_produce() {
        for (version, (name, _)) in (1..).zip(MIGRATIONS) {
            let (number, what) = name.split_once('_').unwrap_or_default();
            assert_eq!(number, format!("{version:04}"), "{name}");
            let snake = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_';
            assert!(!what.is_empty() && what.chars().all(snake), "{name}");
        }
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("migrations");
        let mut files: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        files.sort();
        let listed: Vec<String> = MIGRATIONS
            .iter()
            .map(|(name, _)| format!("{name}.sql"))
            .collect();
        assert_eq!(
            files, listed,
            "every file in migrations/ is listed in MIGRATIONS, in order"
        );
    }

    #[test]
    fn refuses_a_vault_from_a_newer_app() {
        let mut conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", SCHEMA_VERSION + 1)
            .unwrap();
        let err = migrate(&mut conn).unwrap_err().to_string();
        assert!(err.contains("update BioVault"), "{err}");
        assert_eq!(user_version(&conn), SCHEMA_VERSION + 1);
    }
}
