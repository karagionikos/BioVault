//! The vault: the one write path. Every change becomes an op (src/oplog.rs) that is recorded and
//! applied in one transaction, so the op log alone can rebuild the vault, and P2 can sync data
//! written before sync existed (docs/05 § Operation).

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, OptionalExtension, Transaction, TransactionBehavior};
use serde_json::{Map, Value};
use uuid::Uuid;

use crate::{
    Result, db,
    links::NodeRef,
    oplog::{self, Action, Hlc, Kind, Op},
    related::Scored,
};

pub struct Vault {
    pub(crate) conn: Connection,
    /// Where attached images are kept, beside the vault file (src/attachments.rs).
    pub(crate) files: PathBuf,
    /// This device's id: in every stamp it makes and in `created_by_device`.
    device: Uuid,
    /// What `related` last answered, by paper and suggestion: an answer is logged with what the
    /// score saw then (src/related.rs).
    pub(crate) suggested: HashMap<(Uuid, NodeRef), Scored>,
}

impl Vault {
    /// Opens the vault file (on first run: creates it and this device's id) and runs the
    /// migrations it hasn't had yet.
    pub fn open(path: &Path) -> Result<Self> {
        let conn = db::open(path)?;
        // OR IGNORE: if two copies of the app start the first run at once, both keep one id.
        conn.execute(
            "INSERT OR IGNORE INTO local (key, value) VALUES ('device_id', ?1)",
            [Uuid::now_v7().to_string()],
        )?;
        let device: String = conn.query_row(
            "SELECT value FROM local WHERE key = 'device_id'",
            [],
            |row| row.get(0),
        )?;
        Ok(Self {
            conn,
            files: path.with_file_name("attachments"),
            device: device.parse()?,
            suggested: HashMap::new(),
        })
    }

    /// Creates an entity with these fields (column names of its table) and returns its new id.
    /// The feature functions of later steps build on these field-level writes.
    pub fn create(&mut self, kind: Kind, fields: Map<String, Value>) -> Result<Uuid> {
        self.transact(|w| w.create(kind, Value::Object(fields)))
    }

    /// Sets one field of an entity.
    pub fn set_field(&mut self, kind: Kind, id: Uuid, field: &str, value: Value) -> Result<()> {
        self.transact(|w| w.set_field(kind, id, field, value))
    }

    /// Moves an entity to Trash (soft delete, docs/03).
    pub fn delete(&mut self, kind: Kind, id: Uuid) -> Result<()> {
        self.transact(|w| w.delete(kind, id))
    }

    /// Brings an entity back from Trash.
    pub fn restore(&mut self, kind: Kind, id: Uuid) -> Result<()> {
        self.transact(|w| w.restore(kind, id))
    }

    /// Runs `f`'s writes in one transaction: all of them are recorded, or none.
    pub(crate) fn transact<T>(&mut self, f: impl FnOnce(&mut Writer) -> Result<T>) -> Result<T> {
        let now_ms = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64;
        // The clock lives in the log, not in memory: with the write lock taken first, every copy
        // of the app open on this file, and every restart, continues from the newest stamp.
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let last = tx.query_row("SELECT max(id) FROM op_log", [], |row| row.get(0))?;
        let mut writer = Writer {
            tx,
            last,
            now_ms,
            device: self.device,
        };
        let done = f(&mut writer)?;
        writer.tx.commit()?;
        Ok(done)
    }
}

/// One transaction's writes, each an op stamped after the one before it. Reads that decide a write
/// go through `tx` too, so nothing changes between the two.
pub(crate) struct Writer<'a> {
    pub tx: Transaction<'a>,
    last: Option<Hlc>,
    now_ms: u64,
    device: Uuid,
}

impl Writer<'_> {
    pub fn create(&mut self, kind: Kind, fields: Value) -> Result<Uuid> {
        let id = Uuid::now_v7();
        self.op(kind, id, Action::Create, None, fields, None)?;
        Ok(id)
    }

    /// Adds an entry to an append-only log.
    pub fn append(&mut self, kind: Kind, fields: Value) -> Result<Uuid> {
        let id = Uuid::now_v7();
        self.op(kind, id, Action::Append, None, fields, None)?;
        Ok(id)
    }

    pub fn set_field(&mut self, kind: Kind, id: Uuid, field: &str, value: Value) -> Result<()> {
        self.op(kind, id, Action::SetField, Some(field), value, None)
    }

    /// Sets a text you wrote, unless it says that already. An entity in Trash takes it too: a save
    /// still on its way when you delete it comes back with Undo. `base`: as `op`'s.
    pub fn set_words(
        &mut self,
        kind: Kind,
        id: Uuid,
        field: &str,
        text: &str,
        base: Option<Hlc>,
    ) -> Result<()> {
        let sql = format!("SELECT \"{field}\" FROM {} WHERE id = ?1", kind.table());
        let now: Option<String> = self
            .tx
            .query_row(&sql, [id.to_string()], |row| row.get(0))
            .optional()?;
        match now.as_deref() == Some(text) {
            true => Ok(()),
            false => self.op(kind, id, Action::SetField, Some(field), text.into(), base),
        }
    }

    pub fn delete(&mut self, kind: Kind, id: Uuid) -> Result<()> {
        self.op(kind, id, Action::Delete, None, Value::Null, None)
    }

    pub fn restore(&mut self, kind: Kind, id: Uuid) -> Result<()> {
        self.op(kind, id, Action::Restore, None, Value::Null, None)
    }

    /// `base`: for a text edit, the version it started from, as the interface sent it (D89).
    pub fn op(
        &mut self,
        kind: Kind,
        entity: Uuid,
        action: Action,
        field: Option<&str>,
        value: Value,
        base: Option<Hlc>,
    ) -> Result<()> {
        let op = Op {
            id: Hlc::next(self.last, self.now_ms, self.device),
            kind,
            entity,
            action,
            field: field.map(str::to_owned),
            value,
            base,
        };
        oplog::record(&self.tx, &op)?;
        self.last = Some(op.id);
        Ok(())
    }

    /// Refuses an entity that isn't there or is in Trash.
    pub fn check_live(&self, kind: Kind, id: Uuid) -> Result<()> {
        let table = kind.table();
        let live: bool = self.tx.query_row(
            &format!("SELECT count(*) FROM {table} WHERE id = ?1 AND deleted_at IS NULL"),
            [id.to_string()],
            |row| row.get(0),
        )?;
        match live {
            true => Ok(()),
            false => Err(format!("That {table} isn't there any more.").into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use rusqlite::types::Value as Sql;
    use serde_json::json;

    use super::*;
    use crate::{
        links::{LinkType, NodeKind, NodeRef},
        map::{Place, Placed},
        papers::Status,
        related::{Shown, SuggestedIn},
        suggest::SuggestionSource,
    };

    fn memory() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn fields(value: Value) -> Map<String, Value> {
        value.as_object().unwrap().clone()
    }

    fn count(vault: &Vault, sql: &str) -> i64 {
        vault.conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    /// Every row of `table`, in order.
    fn rows(conn: &Connection, table: &str) -> Vec<Vec<Sql>> {
        let mut stmt = conn
            .prepare(&format!("SELECT * FROM {table} ORDER BY 1, 2, 3"))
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
            vault.set_field(Kind::Paper, paper, "inbox_since", json!("x")), // derived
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
        // A lead with its link, resolved by a paper whose link is turned round and re-opened.
        let url = Some("https://example.org/talk");
        let claim = vault.create_lead("Early beats high.", url).unwrap().id;
        let node = |kind, id| NodeRef { kind, id };
        let (from, to) = (node(NodeKind::Paper, paper), node(NodeKind::Lead, claim));
        let made = vault.create_link(from, to, LinkType::Supports, "").unwrap();
        let (link, version) = (made.link.id, made.link.note_version);
        vault
            .change_link(link, LinkType::Extends, true, Some("Mine"), &version)
            .unwrap();
        vault.reopen_lead(claim).unwrap();
        vault.undo_reopen(claim).unwrap();
        vault
            .set_field(Kind::Paper, paper, "details_verified", json!(true))
            .unwrap();
        // The sets, and the status they bring: processed, back in the Inbox, processed again.
        let mesh = json!([{"name": "Melatonin", "major": true}, {"name": "Sleep", "major": true}]);
        vault
            .set_field(Kind::Paper, paper, "mesh_terms", mesh)
            .unwrap();
        let source = SuggestionSource::Mesh;
        for _ in 0..2 {
            let added = vault.accept_suggestion(paper, source, "Melatonin", None, None);
            vault.remove_from_category(paper, added.unwrap()).unwrap();
        }
        vault.add_to_category(paper, child).unwrap();
        vault.ignore_suggestion(paper, source, "Sleep").unwrap();
        let shown = vault.paper(paper).unwrap();
        assert_eq!(shown.status, Status::Processed);
        // Suggestions answered: one linked and undone, one set aside, brought back and set aside.
        let refs = json!("[\"W1\", \"W2\"]");
        vault
            .set_field(Kind::Paper, paper, "referenced_works", refs)
            .unwrap();
        let [one, two] = ["W1", "W2"].map(|id| {
            let cited = fields(json!({"title": id, "openalex_id": id}));
            let id = vault.create(Kind::Paper, cited).unwrap();
            let node = node(NodeKind::Paper, id);
            Shown { node, rank: 1 }
        });
        assert_eq!(vault.related(paper, None).unwrap().len(), 2);
        let on = SuggestedIn::Processing;
        let made = vault.link_related(paper, on, one, LinkType::Related, false, "");
        vault.delete_link(made.unwrap().link.id).unwrap();
        vault.dismiss_related(paper, on, two).unwrap();
        vault.restore_related(paper, two.node).unwrap();
        vault.dismiss_related(paper, on, two).unwrap();
        // Two dots on the map, one of them moved.
        for (node, x) in [(from, 1), (to, 2), (from, -3)] {
            let place = Place {
                x,
                y: 0,
                pinned: x < 0,
            };
            vault.save_places(&[Placed { node, place }]).unwrap();
        }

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
        // The search table last: triggers keep it, on every device.
        for set in [
            "membership",
            "ignored_suggestion",
            "topic_mapping",
            "not_related",
            "map_position",
            "words",
        ] {
            assert!(!rows(&vault.conn, set).is_empty(), "{set}: nothing written");
            assert_eq!(rows(&copy.conn, set), rows(&vault.conn, set), "{set}");
        }
        assert_eq!(rows(&copy.conn, "op_log"), rows(&vault.conn, "op_log"));
        // In the same order too: the layout starts from it, so both devices get the same map (D231).
        let map = |vault: &Vault| serde_json::to_string(&vault.map().unwrap()).unwrap();
        assert_eq!(map(&copy), map(&vault));
    }

    /// Two copies of the app on one file (Windows lets you start it twice), a stamp from a fast
    /// clock, then a restart: one device id, and stamps that rise in commit order.
    #[test]
    fn copies_and_restarts_share_the_clock_and_the_device_id() {
        let path = std::env::temp_dir().join(format!("biovault-test-{}.db", Uuid::now_v7()));
        let open = || {
            let path = path.clone();
            std::thread::spawn(move || Vault::open(&path).unwrap())
        };
        let (a, b) = (open(), open()); // both run the first-run migration at once
        let (mut a, mut b) = (a.join().unwrap(), b.join().unwrap());
        // As if copy b had just synced an op from a device whose clock runs a day ahead (P2).
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
        let ahead = Hlc {
            ms: now.as_millis() as u64 + 86_400_000,
            counter: 0,
            device: Uuid::max(),
        };
        b.conn
            .execute(
                "INSERT INTO op_log (id, kind, entity, action, value)
                 VALUES (?1, 'lead', ?2, 'create', '{}')",
                (&ahead, Uuid::now_v7().to_string()),
            )
            .unwrap();
        for _ in 0..50 {
            a.create(Kind::Lead, Map::new()).unwrap();
            b.create(Kind::Lead, Map::new()).unwrap();
        }
        drop((a, b));
        let mut vault = Vault::open(&path).unwrap();
        vault.create(Kind::Lead, Map::new()).unwrap();

        let stamps: Vec<Hlc> = vault
            .conn
            .prepare("SELECT id FROM op_log ORDER BY rowid")
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .map(|row| row.unwrap())
            .collect();
        assert_eq!(stamps.len(), 102);
        assert!(
            stamps.windows(2).all(|w| w[0] < w[1]),
            "out of commit order"
        );
        assert!(stamps[1..].iter().all(|stamp| stamp.device == vault.device));
        drop(vault);
        std::fs::remove_file(path).unwrap();
    }
}
