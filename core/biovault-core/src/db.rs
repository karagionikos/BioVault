//! The SQLite file: opening it and bringing its schema up to date (docs/09 § Versioning).

use std::path::Path;

use rusqlite::Connection;

use crate::Result;

/// Each migration runs once, in order; `PRAGMA user_version` counts how many have run.
/// Once a vault you keep has run one, never edit it: add the next.
const MIGRATIONS: &[&str] = &[include_str!("../migrations/0001_initial.sql")];

/// The schema version this build writes. Devices sync only when theirs match (docs/05 § Versioning).
pub const SCHEMA_VERSION: u32 = MIGRATIONS.len() as u32;

/// Opens the vault file, creating it if needed, and runs the migrations it hasn't had yet.
pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> Result<()> {
    let version: u32 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
    // An older app would misread a newer schema, and could damage it.
    if version > SCHEMA_VERSION {
        return Err(format!(
            "this vault has schema version {version}, newer than this app's {SCHEMA_VERSION}: \
             update BioVault"
        )
        .into());
    }
    for (done, sql) in (version..).zip(&MIGRATIONS[version as usize..]) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", done + 1)?;
        tx.commit()?;
    }
    Ok(())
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
            for sql in &MIGRATIONS[..start as usize] {
                conn.execute_batch(sql).unwrap();
            }
            conn.pragma_update(None, "user_version", start).unwrap();
            migrate(&mut conn).unwrap();
            assert_eq!(user_version(&conn), SCHEMA_VERSION, "from version {start}");
        }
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
