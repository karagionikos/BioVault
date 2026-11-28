//! The vault: the one write path. Every change becomes an op (src/oplog.rs) that is recorded and
//! applied in one transaction, so the op log alone can rebuild the vault, and P2 can sync data
//! written before sync existed (docs/05 § Operation).

use std::{
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, OptionalExtension};
use serde_json::{Map, Value};
use uuid::Uuid;

use crate::{
    Result, db,
    oplog::{self, Action, Hlc, Kind, Op},
};

pub struct Vault {
    conn: Connection,
    device: Uuid,
    /// The newest stamp in the log: the clock continues from it.
    last: Option<Hlc>,
}

impl Vault {
    /// Opens the vault file (on first run: creates it and this device's id) and runs the
    /// migrations it hasn't had yet.
    pub fn open(path: &Path) -> Result<Self> {
        let conn = db::open(path)?;
        let stored: Option<String> = conn
            .query_row(
                "SELECT value FROM local WHERE key = 'device_id'",
                [],
                |row| row.get(0),
            )
            .optional()?;
        let device = match stored {
            Some(id) => id.parse()?,
            None => {
                let id = Uuid::now_v7();
                conn.execute(
                    "INSERT INTO local (key, value) VALUES ('device_id', ?1)",
                    [id.to_string()],
                )?;
                id
            }
        };
        // Resuming after the newest op keeps stamps increasing even if the wall clock went back.
        let last = conn.query_row("SELECT max(id) FROM op_log", [], |row| row.get(0))?;
        Ok(Self { conn, device, last })
    }

    /// This device's id: in every stamp it makes and in `created_by_device`.
    pub fn device(&self) -> Uuid {
        self.device
    }

    /// Creates an entity with these fields (column names of its table) and returns its new id.
    /// The feature functions of later steps build on these field-level writes.
    pub fn create(&mut self, kind: Kind, fields: Map<String, Value>) -> Result<Uuid> {
        let id = Uuid::now_v7();
        self.write(kind, id, Action::Create, None, Value::Object(fields))?;
        Ok(id)
    }

    /// Sets one field of an entity.
    pub fn set_field(&mut self, kind: Kind, id: Uuid, field: &str, value: Value) -> Result<()> {
        self.write(kind, id, Action::SetField, Some(field.to_owned()), value)
    }

    /// Moves an entity to Trash (soft delete, docs/03).
    pub fn delete(&mut self, kind: Kind, id: Uuid) -> Result<()> {
        self.write(kind, id, Action::Delete, None, Value::Null)
    }

    /// Brings an entity back from Trash.
    pub fn restore(&mut self, kind: Kind, id: Uuid) -> Result<()> {
        self.write(kind, id, Action::Restore, None, Value::Null)
    }

    fn write(
        &mut self,
        kind: Kind,
        entity: Uuid,
        action: Action,
        field: Option<String>,
        value: Value,
    ) -> Result<()> {
        let now_ms = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64;
        let id = Hlc::next(self.last, now_ms, self.device);
        self.last = Some(id);
        let op = Op {
            id,
            kind,
            entity,
            action,
            field,
            value,
            base: None,
        };
        let tx = self.conn.transaction()?;
        oplog::record(&tx, &op)?;
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use rusqlite::types::Value as Sql;
    use serde_json::json;

    use super::*;

    fn memory() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn fields(value: Value) -> Map<String, Value> {
        value.as_object().unwrap().clone()
    }

    fn count(vault: &Vault, sql: &str) -> i64 {
        vault.conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    /// Every row of `table`, in id order.
    fn rows(conn: &Connection, table: &str) -> Vec<Vec<Sql>> {
        let mut stmt = conn
            .prepare(&format!("SELECT * FROM {table} ORDER BY id"))
            .unwrap();
        let width = stmt.column_count();
        stmt.query_map([], |row| (0..width).map(|i| row.get(i)).collect())
            .unwrap()
            .map(|row| row.unwrap())
            .collect()
    }

    fn ops(conn: &Connection) -> Vec<Op> {
        let mut stmt = conn
            .prepare("SELECT id, kind, entity, action, field, value, base FROM op_log ORDER BY id")
            .unwrap();
        stmt.query_map([], |row| {
            let text = |i| row.get::<_, String>(i);
            Ok(Op {
                id: row.get(0)?,
                kind: text(1)?.parse().unwrap(),
                entity: text(2)?.parse().unwrap(),
                action: text(3)?.parse().unwrap(),
                field: row.get(4)?,
                value: serde_json::from_str(&text(5)?).unwrap(),
                base: row.get(6)?,
            })
        })
        .unwrap()
        .map(|row| row.unwrap())
        .collect()
    }

    #[test]
    fn every_write_is_one_op_and_changes_its_table() {
        let mut vault = memory();
        let paper = vault
            .create(Kind::Paper, fields(json!({"title": "Draft", "year": 2024})))
            .unwrap();
        vault
            .set_field(
                Kind::Paper,
                paper,
                "authors",
                json!([{"name": "A. Author"}]),
            )
            .unwrap();
        vault.delete(Kind::Paper, paper).unwrap();
        vault.restore(Kind::Paper, paper).unwrap();

        let log = ops(&vault.conn);
        let actions: Vec<_> = log.iter().map(|op| op.action).collect();
        use Action::*;
        assert_eq!(actions, [Create, SetField, Delete, Restore]);
        assert!(
            log.iter()
                .all(|op| op.entity == paper && op.id.device == vault.device)
        );

        let (title, year, authors, created_at, updated_at, deleted_at, device): (
            String,
            i64,
            String,
            Hlc,
            Hlc,
            Option<Hlc>,
            String,
        ) = vault
            .conn
            .query_row(
                "SELECT title, year, authors, created_at, updated_at, deleted_at, created_by_device
                 FROM paper",
                [],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                        r.get(6)?,
                    ))
                },
            )
            .unwrap();
        assert_eq!((title.as_str(), year), ("Draft", 2024));
        assert_eq!(authors, r#"[{"name":"A. Author"}]"#);
        assert_eq!((created_at, updated_at), (log[0].id, log[3].id));
        assert_eq!(deleted_at, None);
        assert_eq!(device, vault.device.to_string());
    }

    #[test]
    fn a_refused_write_records_nothing() {
        let mut vault = memory();
        let paper = vault.create(Kind::Paper, Map::new()).unwrap();
        let link = vault
            .create(
                Kind::Link,
                fields(json!({"from_kind": "paper", "from_id": paper.to_string(),
                              "to_kind": "paper", "to_id": paper.to_string(), "type": "supports"})),
            )
            .unwrap();
        let refused = [
            vault.set_field(Kind::Paper, paper, "no_such_field", json!(1)),
            vault.set_field(Kind::Paper, paper, "status", json!("processed")), // derived
            vault.set_field(Kind::Paper, paper, "created_at", json!("x")),     // base column
            vault.set_field(Kind::Paper, paper, "title\" = 'x', \"abstract", json!("x")),
            vault.set_field(Kind::Link, link, "directed", json!(false)), // generated column
            vault.set_field(Kind::Paper, Uuid::now_v7(), "title", json!("x")), // no such paper
            vault.delete(Kind::Lead, paper),                             // wrong kind
        ];
        assert!(refused.iter().all(Result::is_err));
        assert_eq!(count(&vault, "SELECT count(*) FROM op_log"), 2);
        assert_eq!(
            count(&vault, "SELECT count(*) FROM paper WHERE title = ''"),
            1
        );
    }

    /// D41: AI never writes a takeaway, whichever way the block gets there.
    #[test]
    fn ai_never_writes_a_takeaway() {
        let mut vault = memory();
        let block = |kind: &str, ai: bool| {
            fields(
                json!({"finding_id": Uuid::nil().to_string(), "kind": kind, "order": "a0",
                          "text": "x", "ai_generated": ai}),
            )
        };
        assert!(vault.create(Kind::Block, block("takeaway", true)).is_err());

        let note = vault.create(Kind::Block, block("note", true)).unwrap();
        assert!(
            vault
                .set_field(Kind::Block, note, "kind", json!("takeaway"))
                .is_err()
        );

        let takeaway = vault.create(Kind::Block, block("takeaway", false)).unwrap();
        let set_ai = vault.set_field(Kind::Block, takeaway, "ai_generated", json!(true));
        assert!(set_ai.is_err());

        assert_eq!(count(&vault, "SELECT count(*) FROM op_log"), 2);
        assert_eq!(
            count(&vault, "SELECT count(*) FROM block WHERE kind = 'takeaway'"),
            1
        );
    }

    /// What step 1.1 is for: the op log alone rebuilds the vault, so P2 can sync existing data.
    #[test]
    fn replaying_the_op_log_rebuilds_the_vault() {
        let mut vault = memory();
        let paper = vault
            .create(Kind::Paper, fields(json!({"title": "T", "doi": "10.1/x"})))
            .unwrap();
        let finding = vault
            .create(
                Kind::Finding,
                fields(json!({"paper_id": paper.to_string(), "order": "a0"})),
            )
            .unwrap();
        let block = vault
            .create(
                Kind::Block,
                fields(
                    json!({"finding_id": finding.to_string(), "kind": "takeaway",
                              "order": "a0"}),
                ),
            )
            .unwrap();
        vault
            .set_field(Kind::Block, block, "text", json!("Mine, not AI's."))
            .unwrap();
        let root = vault
            .create(
                Kind::Category,
                fields(json!({"name": "Sleep", "order": "a0"})),
            )
            .unwrap();
        let child = vault
            .create(
                Kind::Category,
                fields(json!({"name": "Melatonin", "order": "a0"})),
            )
            .unwrap();
        vault
            .set_field(Kind::Category, child, "parent_id", json!(root.to_string()))
            .unwrap();
        let lead = vault
            .create(Kind::Lead, fields(json!({"text": "Does it hold in mice?"})))
            .unwrap();
        vault
            .create(
                Kind::Link,
                fields(json!({"from_kind": "paper", "from_id": paper.to_string(),
                              "to_kind": "lead", "to_id": lead.to_string(), "type": "related",
                              "note": "maybe"})),
            )
            .unwrap();
        vault
            .create(
                Kind::Attachment,
                fields(
                    json!({"owner_kind": "paper", "owner_ref": paper.to_string(),
                              "kind": "url", "url": "https://example.org"}),
                ),
            )
            .unwrap();
        vault.delete(Kind::Lead, lead).unwrap();
        vault
            .set_field(Kind::Paper, paper, "details_verified", json!(true))
            .unwrap();

        let mut copy = memory();
        let tx = copy.conn.transaction().unwrap();
        for op in ops(&vault.conn) {
            oplog::record(&tx, &op).unwrap();
        }
        tx.commit().unwrap();

        for kind in Kind::ALL {
            let table = kind.table();
            assert!(
                !rows(&vault.conn, table).is_empty(),
                "{table}: nothing written"
            );
            assert_eq!(rows(&copy.conn, table), rows(&vault.conn, table), "{table}");
        }
        assert_eq!(rows(&copy.conn, "op_log"), rows(&vault.conn, "op_log"));
    }

    #[test]
    fn the_device_id_and_the_clock_survive_a_restart() {
        let path = std::env::temp_dir().join(format!("biovault-test-{}.db", Uuid::now_v7()));
        let (device, first) = {
            let mut vault = Vault::open(&path).unwrap();
            vault.create(Kind::Lead, Map::new()).unwrap();
            (vault.device, vault.last.unwrap())
        };
        let mut vault = Vault::open(&path).unwrap();
        assert_eq!(vault.device, device);
        assert_eq!(vault.last, Some(first));
        vault.create(Kind::Lead, Map::new()).unwrap();
        assert!(vault.last.unwrap() > first);
        drop(vault);
        std::fs::remove_file(path).unwrap();
    }
}
