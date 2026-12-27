//! The op log (docs/05-sync-spec.md § Operation): every change to the vault is one operation,
//! stamped by a hybrid logical clock, stored in `op_log` and applied to its table in the same
//! transaction. P1 only records; P2 exchanges ops and merges them (human-owned, D77).

use std::{fmt, str::FromStr};

use rusqlite::{
    Connection, OptionalExtension, Transaction,
    types::{FromSql, FromSqlError, FromSqlResult, ToSql, ToSqlOutput, Value as Sql, ValueRef},
};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{Result, map::Place};

/// A hybrid logical clock stamp (docs/05 § HLC). Ordered by wall-clock milliseconds, then the
/// counter, then the device, so stamps from different devices never tie.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct Hlc {
    pub ms: u64,
    pub counter: u32,
    pub device: Uuid,
}

impl Hlc {
    /// The stamp after `last` on `device`: later than `last`, and never behind the wall clock.
    pub fn next(last: Option<Hlc>, now_ms: u64, device: Uuid) -> Hlc {
        match last {
            Some(last) if last.ms >= now_ms => match last.counter.checked_add(1) {
                Some(counter) => Hlc {
                    counter,
                    device,
                    ..last
                },
                None => Hlc {
                    ms: last.ms + 1,
                    counter: 0,
                    device,
                },
            },
            _ => Hlc {
                ms: now_ms,
                counter: 0,
                device,
            },
        }
    }
}

/// As stored in SQLite: `1764331200000-0000000000-<device>`. Fixed widths, so sorting the text
/// sorts by clock (13 digits of milliseconds last until the year 2286).
impl fmt::Display for Hlc {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{:013}-{:010}-{}", self.ms, self.counter, self.device)
    }
}

impl FromStr for Hlc {
    type Err = String;

    /// Accepts only the exact text `Display` writes, so text order and clock order always agree.
    fn from_str(s: &str) -> std::result::Result<Self, String> {
        let bad = || format!("not an HLC stamp: {s:?}");
        let (ms, rest) = s.split_once('-').ok_or_else(bad)?;
        let (counter, device) = rest.split_once('-').ok_or_else(bad)?;
        let hlc = Hlc {
            ms: ms.parse().map_err(|_| bad())?,
            counter: counter.parse().map_err(|_| bad())?,
            device: device.parse().map_err(|_| bad())?,
        };
        if hlc.to_string() != s {
            return Err(bad());
        }
        Ok(hlc)
    }
}

impl ToSql for Hlc {
    fn to_sql(&self) -> rusqlite::Result<ToSqlOutput<'_>> {
        Ok(self.to_string().into())
    }
}

impl FromSql for Hlc {
    fn column_result(value: ValueRef<'_>) -> FromSqlResult<Self> {
        value
            .as_str()?
            .parse()
            .map_err(|e: String| FromSqlError::Other(e.into()))
    }
}

/// What an op changes. Each kind is the table of the same name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Paper,
    Finding,
    Block,
    Link,
    Lead,
    Attachment,
    Category,
    /// Append-only: what you answered to a suggestion (D66).
    SuggestionEvent,
    /// The vault's settings (src/settings.rs): one row, with the nil id, that takes only `set_field`.
    Setting,
}

impl Kind {
    pub const ALL: [Kind; 9] = [
        Kind::Paper,
        Kind::Finding,
        Kind::Block,
        Kind::Link,
        Kind::Lead,
        Kind::Attachment,
        Kind::Category,
        Kind::SuggestionEvent,
        Kind::Setting,
    ];

    pub fn table(self) -> &'static str {
        match self {
            Kind::Paper => "paper",
            Kind::Finding => "finding",
            Kind::Block => "block",
            Kind::Link => "link",
            Kind::Lead => "lead",
            Kind::Attachment => "attachment",
            Kind::Category => "category",
            Kind::SuggestionEvent => "suggestion_event",
            Kind::Setting => "setting",
        }
    }
}

impl FromStr for Kind {
    type Err = String;

    fn from_str(s: &str) -> std::result::Result<Self, String> {
        Self::ALL
            .into_iter()
            .find(|kind| kind.table() == s)
            .ok_or_else(|| format!("unknown entity kind {s:?}"))
    }
}

/// The actions of docs/05.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Action {
    Create,
    SetField,
    Delete,
    Restore,
    /// Adds to one of a paper's sets (`apply_member`).
    AddMember,
    RemoveMember,
    /// Creates an entry of an append-only log, which no other op touches.
    Append,
}

impl Action {
    const ALL: [Action; 7] = [
        Action::Create,
        Action::SetField,
        Action::Delete,
        Action::Restore,
        Action::AddMember,
        Action::RemoveMember,
        Action::Append,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Action::Create => "create",
            Action::SetField => "set_field",
            Action::Delete => "delete",
            Action::Restore => "restore",
            Action::AddMember => "add_member",
            Action::RemoveMember => "remove_member",
            Action::Append => "append",
        }
    }
}

impl FromStr for Action {
    type Err = String;

    fn from_str(s: &str) -> std::result::Result<Self, String> {
        Self::ALL
            .into_iter()
            .find(|action| action.as_str() == s)
            .ok_or_else(|| format!("unknown action {s:?}"))
    }
}

/// One change, as stored in `op_log` (docs/05 § Operation).
#[derive(Clone, Debug, PartialEq)]
pub struct Op {
    pub id: Hlc,
    pub kind: Kind,
    pub entity: Uuid,
    pub action: Action,
    /// The field `set_field` writes, or the set `add_member` and `remove_member` change.
    pub field: Option<String>,
    /// `create`, `append`: the new entity's fields, as a JSON object. `set_field`: the new value.
    /// `add_member`, `remove_member`: the member (`apply_member`).
    pub value: Value,
    /// Text edits: the version the edit started from, so P2 can spot concurrent edits.
    pub base: Option<Hlc>,
}

/// Stores `op` and applies it, inside the caller's transaction: if applying fails, the caller's
/// rollback leaves neither the op nor its change behind.
pub(crate) fn record(tx: &Transaction, op: &Op) -> Result<()> {
    log(tx, op)?;
    apply(tx, op)
}

/// Stores `op`, already applied.
pub(crate) fn log(tx: &Transaction, op: &Op) -> Result<()> {
    let mut stmt = tx.prepare_cached(
        "INSERT INTO op_log (id, kind, entity, action, field, value, base)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
    )?;
    stmt.execute((
        &op.id,
        op.kind.table(),
        op.entity.to_string(),
        op.action.as_str(),
        &op.field,
        op.value.to_string(),
        &op.base,
    ))?;
    Ok(())
}

/// The whole log, in clock order.
pub(crate) fn all(conn: &Connection) -> Result<Vec<Op>> {
    let mut stmt = conn
        .prepare("SELECT id, kind, entity, action, field, value, base FROM op_log ORDER BY id")?;
    let mut rows = stmt.query([])?;
    let mut ops = Vec::new();
    while let Some(row) = rows.next()? {
        ops.push(Op {
            id: row.get(0)?,
            kind: row.get_ref(1)?.as_str()?.parse()?,
            entity: row.get_ref(2)?.as_str()?.parse()?,
            action: row.get_ref(3)?.as_str()?.parse()?,
            field: row.get(4)?,
            value: serde_json::from_str(row.get_ref(5)?.as_str()?)?,
            base: row.get(6)?,
        });
    }
    Ok(ops)
}

/// Columns an op never names: the base columns (filled in from the op itself) and `owner_id`.
const BASE: [&str; 6] = [
    "id",
    "created_at",
    "updated_at",
    "deleted_at",
    "created_by_device",
    "owner_id",
];

/// Applies one op to its table. Fails if the entity or the field doesn't exist.
pub(crate) fn apply(tx: &Transaction, op: &Op) -> Result<()> {
    let table = op.kind.table();
    let id = op.entity.to_string();
    let takes = match op.kind {
        Kind::SuggestionEvent => op.action == Action::Append,
        Kind::Setting => op.action == Action::SetField,
        _ => op.action != Action::Append,
    };
    if !takes {
        return Err(format!("{table} takes no {}", op.action.as_str()).into());
    }
    let changed = match op.action {
        Action::Create | Action::Append => {
            let fields = op
                .value
                .as_object()
                .ok_or("the value must be a JSON object")?;
            let mut columns = vec!["id", "created_at", "updated_at", "created_by_device"];
            let stamp = op.id.to_string();
            let mut values = vec![
                Sql::Text(id.clone()),
                Sql::Text(stamp.clone()),
                Sql::Text(stamp),
                Sql::Text(op.id.device.to_string()),
            ];
            for (field, value) in fields {
                check_field(tx, op.kind, field)?;
                columns.push(field);
                values.push(sql_value(value));
            }
            let columns: Vec<_> = columns.iter().map(|c| format!("\"{c}\"")).collect();
            let params = vec!["?"; values.len()].join(", ");
            let sql = format!(
                "INSERT INTO {table} ({}) VALUES ({params})",
                columns.join(", ")
            );
            tx.execute(&sql, rusqlite::params_from_iter(values))?
        }
        Action::SetField if op.field.as_deref() == Some("place") => apply_place(tx, op)?,
        Action::SetField => {
            let field = op.field.as_deref().ok_or("set_field: no field named")?;
            check_field(tx, op.kind, field)?;
            if let Some(name) = ring(tx, op)? {
                return Err(format!("Can't move {name} into its own sub-category").into());
            }
            let sql = format!("UPDATE {table} SET \"{field}\" = ?1, updated_at = ?2 WHERE id = ?3");
            tx.execute(&sql, (sql_value(&op.value), &op.id, &id))?
        }
        Action::Delete => tx.execute(
            &format!("UPDATE {table} SET deleted_at = ?1, updated_at = ?1 WHERE id = ?2"),
            (&op.id, &id),
        )?,
        Action::Restore => tx.execute(
            &format!("UPDATE {table} SET deleted_at = NULL, updated_at = ?1 WHERE id = ?2"),
            (&op.id, &id),
        )?,
        Action::AddMember | Action::RemoveMember => apply_member(tx, op)?,
    };
    if changed == 0 {
        return Err(format!("no {table} with id {id}").into());
    }
    derive_status(tx, op)
}

/// Where a paper's or a lead's dot sits on the map (D231). `x`, `y` and `pinned` are one value, so
/// they win or lose together, and a table of their own, since moving a dot is no edit of the paper.
fn apply_place(tx: &Transaction, op: &Op) -> Result<usize> {
    let table = op.kind.table();
    if ![Kind::Paper, Kind::Lead].contains(&op.kind) {
        return Err(format!("{table} has no place on the map").into());
    }
    let place = Place::deserialize(&op.value)?;
    let sql = format!(
        "INSERT OR REPLACE INTO map_position (node_kind, node_id, x, y, pinned)
         SELECT '{table}', id, ?2, ?3, ?4 FROM {table} WHERE id = ?1"
    );
    let values = (op.entity.to_string(), place.x, place.y, place.pinned);
    Ok(tx.prepare_cached(&sql)?.execute(values)?)
}

/// Adds to or removes from a paper's `categories`, `ignored_suggestions` or `not_related`, the
/// observed-remove sets of docs/05. The value names the member: `{"category"}`, `{"source", "key"}`,
/// or `{"kind", "id"}`, what the paper isn't related to. A category
/// added from a suggestion carries the suggestion too, which is how it's learned (D31). A remove
/// lists in `adds` the adds it had seen, and takes only those away.
fn apply_member(tx: &Transaction, op: &Op) -> Result<usize> {
    let text = |name: &str| op.value[name].as_str();
    let need = |name: &str| text(name).ok_or_else(|| format!("{}: no {name}", op.action.as_str()));
    let paper = op.entity.to_string();
    let (table, columns, member) = match (op.kind, op.field.as_deref()) {
        (Kind::Paper, Some("categories")) => (
            "membership",
            "paper_id, category_id",
            vec![paper.as_str(), need("category")?],
        ),
        (Kind::Paper, Some("ignored_suggestions")) => (
            "ignored_suggestion",
            "paper_id, source, source_key",
            vec![paper.as_str(), need("source")?, need("key")?],
        ),
        // Once per pair, the lower id first, as a two-way link is (docs/03).
        (Kind::Paper, Some("not_related")) => {
            let mut ends = [(paper.as_str(), "paper"), (need("id")?, need("kind")?)];
            ends.sort();
            let [(a, a_kind), (b, b_kind)] = ends;
            let columns = "a_id, a_kind, b_id, b_kind";
            ("not_related", columns, vec![a, a_kind, b, b_kind])
        }
        (kind, field) => return Err(format!("{} has no set {field:?}", kind.table()).into()),
    };
    // A set belongs to a paper that exists, as a field does.
    let exists: u32 = tx.query_row(
        "SELECT count(*) FROM paper WHERE id = ?1",
        [&paper],
        |row| row.get(0),
    )?;
    let values = |added: String| {
        let member = member.iter().map(|m| (*m).to_owned());
        rusqlite::params_from_iter(member.chain([added]))
    };
    let marks = vec!["?"; member.len()].join(", ");
    if op.action == Action::AddMember {
        tx.execute(
            &format!("INSERT INTO {table} ({columns}, added) VALUES ({marks}, ?)"),
            values(op.id.to_string()),
        )?;
        if let (Some(category), Some(source), Some(key)) =
            (text("category"), text("source"), text("key"))
        {
            tx.execute(
                "INSERT INTO topic_mapping VALUES (?1, ?2, ?3, 1)
                 ON CONFLICT DO UPDATE SET times_used = times_used + 1",
                (source, key, category),
            )?;
        }
    } else {
        let seen = op.value["adds"]
            .as_array()
            .ok_or("remove_member: no adds")?;
        for add in seen.iter().filter_map(Value::as_str) {
            tx.execute(
                &format!("DELETE FROM {table} WHERE ({columns}, added) = ({marks}, ?)"),
                values(add.to_owned()),
            )?;
        }
    }
    Ok(exists as usize)
}

/// The name of the category this op would put inside itself (docs/05 § Category tree moves). `apply`
/// refuses such an op, whatever wrote it; one that comes with others' ops is skipped.
pub(crate) fn ring(tx: &Transaction, op: &Op) -> Result<Option<String>> {
    if op.kind != Kind::Category || op.field.as_deref() != Some("parent_id") {
        return Ok(None);
    }
    let (id, parent) = (op.entity.to_string(), op.value.as_str());
    Ok(tx
        .query_row(
            "WITH RECURSIVE up (id) AS (
                 VALUES (?2) UNION SELECT c.parent_id FROM category c JOIN up ON c.id = up.id
             )
             SELECT name FROM category WHERE id = ?1 AND id IN (SELECT id FROM up)",
            (id, parent),
            |row| row.get(0),
        )
        .optional()?)
}

/// SQL: block `b` has more in it than spaces and empty lines. A macro, for `concat!`.
macro_rules! filled {
    () => {
        "trim(b.text, char(9, 10, 11, 12, 13, 32, 160, 8232, 8233, 65279)) <> ''"
    };
}
pub(crate) use filled;

/// What a paper needs to be processed (docs/03 § Derived status): a live finding with a takeaway
/// that isn't blank, and a live category.
pub(crate) const TAKEAWAY: &str = concat!(
    "EXISTS (
    SELECT 1 FROM finding f JOIN block b ON b.finding_id = f.id
    WHERE f.paper_id = paper.id AND f.deleted_at IS NULL AND b.deleted_at IS NULL
      AND b.kind = 'takeaway' AND ",
    filled!(),
    ")"
);
const CATEGORY: &str = "EXISTS (
    SELECT 1 FROM membership m JOIN category c ON c.id = m.category_id
    WHERE m.paper_id = paper.id AND c.deleted_at IS NULL)";

/// Works out `status` and `inbox_since` again for the papers `op` touches. Both come from the ops
/// alone, so every device that applies the same ops gets the same answer (docs/03, docs/05).
fn derive_status(tx: &Transaction, op: &Op) -> Result<()> {
    let papers = match (op.kind, op.action) {
        (Kind::Paper, Action::Create) => {
            tx.execute(
                "UPDATE paper SET inbox_since = created_at WHERE id = ?1",
                [op.entity.to_string()],
            )?;
            return Ok(());
        }
        (Kind::Paper, Action::AddMember | Action::RemoveMember) => "?1",
        (Kind::Finding, _) => "SELECT paper_id FROM finding WHERE id = ?1",
        (Kind::Block, _) => {
            "SELECT f.paper_id FROM finding f JOIN block b ON b.finding_id = f.id WHERE b.id = ?1"
        }
        (Kind::Category, _) => "SELECT paper_id FROM membership WHERE category_id = ?1",
        _ => return Ok(()),
    };
    let sql = format!(
        "UPDATE paper SET
             status = CASE WHEN {TAKEAWAY} AND {CATEGORY} THEN 'processed' ELSE 'inbox' END,
             inbox_since = CASE WHEN status = 'processed' AND NOT ({TAKEAWAY} AND {CATEGORY})
                                THEN ?2 ELSE inbox_since END
         WHERE id IN ({papers})"
    );
    tx.execute(&sql, (op.entity.to_string(), &op.id))?;
    Ok(())
}

/// An op may write the table's own columns, except the base ones and derived ones. Field names
/// go into SQL text, so this check is also what keeps an op from injecting SQL.
pub(crate) fn check_field(tx: &Transaction, kind: Kind, field: &str) -> Result<()> {
    // Generated columns (link.directed) aren't listed by table_info, so they're refused too.
    let exists: bool = tx.query_row(
        "SELECT count(*) FROM pragma_table_info(?1) WHERE name = ?2",
        (kind.table(), field),
        |row| row.get(0),
    )?;
    // Paper status is recomputed on each device, never synced as a decision (docs/03).
    let derived = kind == Kind::Paper && ["status", "inbox_since"].contains(&field);
    if !exists || derived || BASE.contains(&field) {
        return Err(format!(
            "{} has no field {field:?} that an op may write",
            kind.table()
        )
        .into());
    }
    Ok(())
}

/// A JSON value as SQLite stores it: scalars as themselves, arrays and objects as JSON text.
fn sql_value(value: &Value) -> Sql {
    match value {
        Value::Null => Sql::Null,
        Value::Bool(b) => Sql::Integer(i64::from(*b)),
        Value::Number(n) => match (n.as_i64(), n.as_f64()) {
            (Some(i), _) => Sql::Integer(i),
            (None, Some(f)) => Sql::Real(f),
            (None, None) => Sql::Null,
        },
        Value::String(s) => Sql::Text(s.clone()),
        Value::Array(_) | Value::Object(_) => Sql::Text(value.to_string()),
    }
}

/// The `base` of the op with this id: for a text edit, the version it started from.
#[cfg(test)]
pub(crate) fn base_of(conn: &rusqlite::Connection, version: &str) -> Option<String> {
    let sql = "SELECT base FROM op_log WHERE id = ?1";
    conn.query_row(sql, [version], |row| row.get(0)).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stamps_increase_even_when_the_wall_clock_goes_back() {
        let device = Uuid::now_v7();
        let a = Hlc::next(None, 1_000, device);
        let b = Hlc::next(Some(a), 1_000, device);
        let c = Hlc::next(Some(b), 400, device); // the wall clock jumped back
        let d = Hlc::next(Some(c), 2_000, device);
        assert_eq!((a.ms, a.counter), (1_000, 0));
        assert_eq!((b.ms, b.counter), (1_000, 1));
        assert_eq!((c.ms, c.counter), (1_000, 2));
        assert_eq!((d.ms, d.counter), (2_000, 0));
        assert!(a < b && b < c && c < d);

        let full = Hlc {
            ms: 5,
            counter: u32::MAX,
            device,
        };
        let next = Hlc::next(Some(full), 5, device);
        assert_eq!((next.ms, next.counter), (6, 0));
    }

    #[test]
    fn stamps_after_another_devices_stamp_come_later() {
        let (mine, theirs) = (Uuid::nil(), Uuid::max());
        let remote = Hlc {
            ms: 9_000,
            counter: 3,
            device: theirs,
        };
        let next = Hlc::next(Some(remote), 1_000, mine);
        assert!(next > remote, "{next} > {remote}");
    }

    #[test]
    fn text_order_is_clock_order() {
        let (a, b) = (Uuid::nil(), Uuid::max());
        let mut stamps = vec![
            Hlc {
                ms: 10,
                counter: 2,
                device: a,
            },
            Hlc {
                ms: 9,
                counter: 1_000,
                device: b,
            },
            Hlc {
                ms: 10,
                counter: 2,
                device: b,
            },
            Hlc {
                ms: 1_764_331_200_000,
                counter: 0,
                device: a,
            },
            Hlc {
                ms: 10,
                counter: 11,
                device: a,
            },
        ];
        let mut texts: Vec<String> = stamps.iter().map(Hlc::to_string).collect();
        stamps.sort();
        texts.sort();
        let parsed: Vec<Hlc> = texts.iter().map(|t| t.parse().unwrap()).collect();
        assert_eq!(parsed, stamps);
    }

    #[test]
    fn only_the_exact_text_form_parses() {
        let stamp = Hlc {
            ms: 42,
            counter: 7,
            device: Uuid::now_v7(),
        };
        assert_eq!(stamp.to_string().parse::<Hlc>(), Ok(stamp));
        let upper = stamp.to_string().to_uppercase();
        for bad in [
            "",
            "42-7-x",
            "0000000000042-7-00000000-0000-0000-0000-000000000000",
            &upper,
        ] {
            assert!(bad.parse::<Hlc>().is_err(), "{bad:?}");
        }
    }

    #[test]
    fn kinds_and_actions_round_trip_through_their_names() {
        for kind in Kind::ALL {
            assert_eq!(kind.table().parse(), Ok(kind));
        }
        for action in Action::ALL {
            assert_eq!(action.as_str().parse(), Ok(action));
        }
        assert!("papers".parse::<Kind>().is_err());
    }
}
