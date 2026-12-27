//! Bringing a whole vault back from the zip an export saved (F-14, D243, D245, docs/12 § 5): read
//! and checked first, writing nothing, then its log is replayed in one go. The rules for the log are
//! docs/05's (human-owned).

use std::{
    collections::{BTreeMap, HashSet},
    error::Error,
    fmt,
    fs::File,
    io::{BufReader, Read},
    path::{Path, PathBuf},
};

use rusqlite::{Connection, ErrorCode, Transaction};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;
use uuid::Uuid;
use zip::ZipArchive;

use crate::{
    Result, attachments,
    db::{SCHEMA_VERSION, id_at},
    errors,
    export::{DATA, IMAGES, Job, LOG, Line, Stopped, TABLES, VERSION, rows},
    findings, links,
    oplog::{self, Action, Hlc, Kind, Op},
    papers, settings, stats,
    vault::{Vault, Writer},
};

/// The most any part may unpack to: a small zip can hold a huge one.
const MOST: u64 = 512 << 20;

/// How long an op takes to apply, as the bytes of an image read in that time: for the percentage.
const OP: f64 = 50_000.0;

/// What a whole vault's zip holds, out of Trash.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Contents {
    pub papers: u32,
    pub findings: u32,
    pub links: u32,
    pub leads: u32,
    pub categories: u32,
    pub images: u32,
    /// Images the vault had already lost when it was exported (D245).
    pub missing: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum ImportCheck {
    Ready {
        /// The file's name.
        name: String,
        /// Unix ms.
        exported_at: f64,
        contents: Contents,
    },
    Refused {
        why: ImportRefusal,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum ImportRefusal {
    NotBioVault,
    Damaged,
    Newer,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum Imported {
    Done {
        contents: Contents,
    },
    Cancelled,
    /// One of its operations can't be applied: the file is damaged (D245).
    Damaged,
    /// The vault isn't empty any more.
    NotEmpty,
}

/// A zip that was checked and can be imported.
pub struct Checked {
    path: PathBuf,
    /// The vault it holds, worked out from its log, in memory.
    vault: Vault,
    images: Vec<Image>,
    contents: Contents,
}

struct Image {
    hash: String,
    /// Its name in `images/`, and in a vault's own folder.
    file: String,
    size: f64,
}

/// Why a file is refused, when it isn't damage.
#[derive(Debug)]
struct Refusal(ImportRefusal);

impl fmt::Display for Refusal {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "refused: {:?}", self.0)
    }
}

impl Error for Refusal {}

/// How `vault.json` starts, whatever its version.
#[derive(Deserialize)]
#[serde(default)]
#[derive(Default)]
struct Head {
    format: String,
    version: u32,
    schema: u32,
}

/// What an import needs of `vault.json`: the log has the rest.
#[derive(Deserialize)]
struct Data {
    exported_at: f64,
    missing_images: HashSet<String>,
    attachments: Vec<Attached>,
}

#[derive(Deserialize)]
struct Attached {
    blob_hash: Option<String>,
    mime: Option<String>,
}

type Zip = ZipArchive<BufReader<File>>;

/// Reads and checks a zip. `None`: it was told to stop. With the file itself when it can be imported.
pub fn check(path: &Path, job: &mut Job) -> Result<Option<(ImportCheck, Option<Checked>)>> {
    let why = match read(path, job) {
        Ok((ready, file)) => return Ok(Some((ready, Some(file)))),
        Err(e) if e.is::<Stopped>() => return Ok(None),
        Err(e) if ours(&*e) => return Err(e),
        Err(e) => (e.downcast_ref()).map_or(ImportRefusal::Damaged, |Refusal(why)| *why),
    };
    Ok(Some((ImportCheck::Refused { why }, None)))
}

fn read(path: &Path, job: &mut Job) -> Result<(ImportCheck, Checked)> {
    let refuse = |why| Err(Refusal(why).into());
    job.step(0.0, 1.0)?;
    let mut zip = open(path)?;
    if zip.index_for_name(DATA).is_none() {
        return refuse(ImportRefusal::NotBioVault);
    }
    let data = part(&mut zip, DATA, MOST)?;
    let head: Head = match serde_json::from_slice(&data) {
        Err(e) if e.is_data() => return refuse(ImportRefusal::NotBioVault), // JSON, but not ours
        head => head?,
    };
    if head.format != "biovault" {
        return refuse(ImportRefusal::NotBioVault);
    }
    if head.version > VERSION || head.schema > SCHEMA_VERSION {
        return refuse(ImportRefusal::Newer);
    }
    let data: Data = serde_json::from_slice(&data)?;
    let log = part(&mut zip, LOG, MOST)?;
    let ops = std::str::from_utf8(&log)?.lines().map(|line| {
        let line: Line = serde_json::from_str(line)?;
        Op::try_from(line)
    });
    let mut ops = ops.collect::<Result<Vec<Op>>>()?;
    ops.sort_by_key(|op| op.id);
    ops.dedup_by_key(|op| op.id);
    // With a 14th digit, text order and clock order would part ways (src/oplog.rs).
    if ops.last().is_some_and(|op| op.id.ms > 9_999_999_999_999) {
        return Err("a stamp from after 2286".into());
    }

    let mut images = BTreeMap::new();
    for attached in data.attachments {
        let kept = |hash: &String| !data.missing_images.contains(hash);
        if let Some(hash) = attached.blob_hash.filter(kept) {
            let file = attachments::file_name(&hash, &attached.mime.unwrap_or_default())?;
            let size = zip.by_name(&format!("{IMAGES}{file}"))?.size() as f64;
            images.insert(hash.clone(), Image { hash, file, size });
        }
    }
    let images: Vec<Image> = images.into_values().collect();
    let mut progress = progress(&images, ops.len(), job);
    for image in &images {
        image.read(&mut zip)?;
        progress(image.size)?;
    }

    // Applied here first, in memory: a log that can't be is found before you're asked anything.
    let mut vault = Vault::open(Path::new(":memory:"))?;
    vault.transact(|w| {
        replay(&w.tx, &ops, || progress(OP))?;
        ops.iter().try_for_each(|op| oplog::log(&w.tx, op))
    })?;
    readable(&vault)?;
    let contents = contents(&vault.conn, &data.missing_images)?;
    let name = path.file_name().unwrap_or_default().to_string_lossy();
    let ready = ImportCheck::Ready {
        name: name.into_owned(),
        exported_at: data.exported_at,
        contents,
    };
    let file = Checked {
        path: path.to_owned(),
        vault,
        images,
        contents,
    };
    Ok((ready, file))
}

/// Says how far it is each time more is done.
fn progress<'a, 'b>(
    images: &[Image],
    ops: usize,
    job: &'a mut Job<'b>,
) -> impl FnMut(f64) -> Result<()> + use<'a, 'b> {
    let total = images.iter().map(|image| image.size).sum::<f64>() + ops as f64 * OP;
    let mut done = 0.0;
    move |more| {
        done += more;
        // Never past the end: the sizes are the file's word.
        match total > 0.0 {
            true => job.step(f64::min(done, total), total),
            false => job.step(1.0, 1.0),
        }
    }
}

fn open(path: &Path) -> Result<Zip> {
    ZipArchive::new(BufReader::new(File::open(path)?)).map_err(|e| match ours(&e) {
        true => e.into(),
        false => Refusal(ImportRefusal::NotBioVault).into(),
    })
}

/// A part of the zip, unpacked, as long as it is `most` bytes or fewer.
fn part(zip: &mut Zip, name: &str, most: u64) -> Result<Vec<u8>> {
    let mut data = Vec::new();
    zip.by_name(name)?.take(most + 1).read_to_end(&mut data)?;
    match data.len() as u64 > most {
        true => Err(format!("{name} is too big").into()),
        false => Ok(data),
    }
}

impl Image {
    /// Its data, as long as that is what its name says.
    fn read(&self, zip: &mut Zip) -> Result<Vec<u8>> {
        let data = part(zip, &format!("{IMAGES}{}", self.file), MOST)?;
        match attachments::hash(&data) == self.hash {
            true => Ok(data),
            false => Err(format!("{} is another image", self.file).into()),
        }
    }
}

/// Whether an error is this computer's (a full disk, a file it can't read), not the file's.
fn ours(error: &(dyn Error + 'static)) -> bool {
    use ErrorCode::*;
    // One that Windows gave has its number; one about what is in the zip has none.
    let io = errors::io(error).is_some_and(|e| e.raw_os_error().is_some());
    io || matches!(
        errors::sqlite(error),
        Some(
            DiskFull
                | SystemIoFailure
                | DatabaseBusy
                | DatabaseLocked
                | DatabaseCorrupt
                | OutOfMemory
                | ReadOnly
                | CannotOpen
                | PermissionDenied
        )
    )
}

/// Works everything out again from `ops`, which are in clock order. The search index is built once,
/// at the end: keeping it up to date with each op takes about five times as long (D245).
fn replay(tx: &Transaction, ops: &[Op], mut each: impl FnMut() -> Result<()>) -> Result<()> {
    let mut stmt = tx.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'trigger'")?;
    let triggers = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
    let triggers = triggers.collect::<rusqlite::Result<Vec<(String, String)>>>()?;
    for (name, _) in &triggers {
        tx.execute_batch(&format!("DROP TRIGGER {name}"))?;
    }
    for table in (TABLES.iter().map(|(_, table)| *table)).chain(["setting", "words"]) {
        tx.execute(&format!("DELETE FROM {table}"), [])?;
    }
    tx.execute("INSERT INTO setting DEFAULT VALUES", [])?;
    for op in ops {
        each()?;
        // Two devices' moves can make a ring between them: that one is skipped (docs/05).
        if oplog::ring(tx, op)?.is_none() {
            oplog::apply(tx, op)?;
        }
    }
    tx.execute("INSERT INTO words SELECT * FROM searchable", [])?;
    for (_, sql) in &triggers {
        tx.execute_batch(sql)?;
    }
    Ok(())
}

/// Reads all of it as the app will. A value it can't read would lock you out of your own vault.
fn readable(vault: &Vault) -> Result<()> {
    let conn = &vault.conn;
    let ids = |table: &str| -> Result<Vec<Uuid>> {
        let mut stmt = conn.prepare(&format!("SELECT id FROM {table}"))?;
        let ids = stmt.query_map([], |row| id_at(row, 0))?;
        Ok(ids
            .filter_map(rusqlite::Result::transpose)
            .collect::<rusqlite::Result<_>>()?)
    };
    for id in ids("paper")? {
        papers::find_by_id(conn, id)?;
    }
    for id in ids("finding")? {
        findings::finding(conn, id)?;
    }
    for id in ids("lead WHERE deleted_at IS NULL")? {
        vault.lead(id)?;
    }
    for id in ids("attachment")? {
        vault.attachment(id)?;
    }
    // An image's hash is a file's name.
    let odd = "SELECT count(*) FROM attachment
               WHERE length(blob_hash) <> 64 OR blob_hash GLOB '*[^0-9a-f]*'";
    if conn.query_row(odd, [], |row| row.get::<_, u32>(0))? > 0 {
        return Err("an image's hash isn't one".into());
    }
    vault.categories()?;
    vault.map()?;
    vault.trash()?;
    vault.stats()?;
    Ok(())
}

fn contents(conn: &Connection, missing: &HashSet<String>) -> Result<Contents> {
    let live = links::LIVE;
    let count = |what: &str| -> Result<u32> {
        let sql = format!("WITH {live} SELECT count(*) FROM {what}");
        Ok(conn.query_row(&sql, [], |row| row.get(0))?)
    };
    let mut stmt = conn.prepare(&format!(
        "WITH {live} SELECT DISTINCT blob_hash FROM attachment
         WHERE blob_hash IS NOT NULL AND deleted_at IS NULL
           AND owner_ref IN (SELECT id FROM live)"
    ))?;
    let images = stmt.query_map([], |row| row.get(0))?;
    let images = images.collect::<rusqlite::Result<HashSet<String>>>()?;
    Ok(Contents {
        papers: count("paper WHERE deleted_at IS NULL")?,
        findings: count("live WHERE paper <> id")?,
        links: count(
            "link WHERE deleted_at IS NULL AND from_id IN (SELECT id FROM live)
             AND to_id IN (SELECT id FROM live)",
        )?,
        leads: count("lead WHERE deleted_at IS NULL")?,
        categories: count("category WHERE deleted_at IS NULL")?,
        images: images.difference(missing).count() as u32,
        missing: missing.len() as u32,
    })
}

impl Vault {
    /// Imports a checked zip into this vault: all of it, or nothing.
    pub fn import(&mut self, file: &Checked, job: &mut Job) -> Result<Imported> {
        let files = self.files.clone();
        // Named before they're copied: the sweep takes them if this never ends, by a power cut say.
        let mut new = Vec::new();
        for image in &file.images {
            if !files.join(&image.file).exists() {
                new.push(&image.hash);
            }
        }
        self.set_local_json(attachments::IMPORTING, &new)?;
        let done = self.transact(|w| {
            if !stats::empty(&w.tx)? {
                return Ok(Imported::NotEmpty);
            }
            let yours = settings::shared(&w.tx)?;
            let mut ops = oplog::all(&w.tx)?;
            let had: HashSet<Hlc> = ops.iter().map(|op| op.id).collect();
            ops.extend(oplog::all(&file.vault.conn)?);
            ops.sort_by_key(|op| op.id);
            ops.dedup_by_key(|op| op.id);

            let mut progress = progress(&file.images, ops.len(), job);
            let mut zip = open(&file.path)?;
            for image in &file.images {
                let data = image.read(&mut zip)?;
                attachments::keep(&files.join(&image.file), &data)?;
                progress(image.size)?;
            }
            replay(&w.tx, &ops, || progress(OP))?;
            for op in ops.iter().filter(|op| !had.contains(&op.id)) {
                oplog::log(&w.tx, op)?;
            }
            w.catch_up()?;
            bring_back(w, &file.vault.conn)?;
            settings::keep(w, yours, settings::shared(&file.vault.conn)?)?;
            Ok(Imported::Done {
                contents: file.contents,
            })
        });
        match done {
            Ok(Imported::Done { .. }) => {
                self.suggested.clear();
                // One that fails runs again within the hour: the import is done all the same.
                let _ = self.purge();
                done
            }
            Err(e) => {
                let _ = self.transact(|w| attachments::sweep(&w.tx, &files)); // else the purge does
                match e {
                    e if e.is::<Stopped>() => Ok(Imported::Cancelled),
                    e if ours(&*e) => Err(e),
                    _ => Ok(Imported::Damaged),
                }
            }
            done => done,
        }
    }
}

/// What this vault changed or deleted of the file's since becomes as the file has it, by new ops:
/// its own ops here are later, so they won (docs/05, D245). Without any there is nothing to do.
fn bring_back(w: &mut Writer, file: &Connection) -> Result<()> {
    const KINDS: [Kind; 7] = [
        Kind::Category,
        Kind::Paper,
        Kind::Finding,
        Kind::Block,
        Kind::Lead,
        Kind::Link,
        Kind::Attachment,
    ];
    let by_id = |conn: &Connection, kind: Kind| -> Result<BTreeMap<Uuid, Value>> {
        let rows = rows(conn, kind.table())?.into_iter();
        rows.map(|row| Ok((id(&row["id"])?, row))).collect()
    };
    let mut theirs = Vec::new();
    for kind in KINDS {
        theirs.push((kind, by_id(file, kind)?));
    }
    let in_file: HashSet<Uuid> = theirs
        .iter()
        .flat_map(|(_, rows)| rows.keys().copied())
        .collect();

    for (kind, rows) in &theirs {
        let mut ours = by_id(&w.tx, *kind)?;
        if *kind == Kind::Category {
            // To the top first: one at a time, two that swapped places would make a ring.
            for (id, row) in rows {
                let now = &mut ours.get_mut(id).ok_or("an op is missing")?["parent_id"];
                if *now != row["parent_id"] && !now.is_null() {
                    w.set_field(*kind, *id, "parent_id", Value::Null)?;
                    *now = Value::Null;
                }
            }
        }
        for (id, row) in rows {
            let now = ours.get(id).ok_or("an op is missing")?;
            for (field, value) in row.as_object().into_iter().flatten() {
                if now[field] != *value && oplog::check_field(&w.tx, *kind, field).is_ok() {
                    w.set_field(*kind, *id, field, value.clone())?;
                }
            }
            match (row["deleted_at"].is_null(), now["deleted_at"].is_null()) {
                (true, false) => w.restore(*kind, *id)?,
                (false, true) => w.delete(*kind, *id)?,
                _ => {}
            }
        }
        // What was put on the file's own things here since goes to Trash.
        let on: &[&str] = match kind {
            Kind::Finding => &["paper_id"],
            Kind::Block => &["finding_id"],
            Kind::Link => &["from_id", "to_id"],
            Kind::Attachment => &["owner_ref"],
            _ => continue,
        };
        for (own, row) in ours.iter().filter(|(id, _)| !in_file.contains(id)) {
            let hangs = |on: &&str| id(&row[*on]).is_ok_and(|on| in_file.contains(&on));
            if row["deleted_at"].is_null() && on.iter().all(hangs) {
                w.delete(*kind, *own)?;
            }
        }
    }

    let (was, now) = (sets(file)?, sets(&w.tx)?);
    for (member, _) in was.iter().filter(|(member, _)| !now.contains_key(*member)) {
        let (paper, set, value) = member;
        let value = serde_json::from_str(value)?;
        w.op(
            Kind::Paper,
            *paper,
            Action::AddMember,
            Some(set),
            value,
            None,
        )?;
    }
    for (member, adds) in now.iter().filter(|(member, _)| !was.contains_key(*member)) {
        let (paper, set, value) = member;
        if in_file.contains(paper) {
            let mut value: Value = serde_json::from_str(value)?;
            value["adds"] = json!(adds);
            w.op(
                Kind::Paper,
                *paper,
                Action::RemoveMember,
                Some(set),
                value,
                None,
            )?;
        }
    }
    let places = rows(&w.tx, "map_position")?;
    for row in rows(file, "map_position")? {
        if !places.contains(&row) {
            let kind = row["node_kind"].as_str().unwrap_or_default().parse()?;
            let place = json!({"x": row["x"], "y": row["y"], "pinned": row["pinned"]});
            w.set_field(kind, id(&row["node_id"])?, "place", place)?;
        }
    }
    Ok(())
}

fn id(value: &Value) -> Result<Uuid> {
    Ok(value.as_str().unwrap_or_default().parse()?)
}

/// Each member of the papers' sets as its op names it (paper, set, value), and its adds.
type Sets = BTreeMap<(Uuid, &'static str, String), Vec<Value>>;

fn sets(conn: &Connection) -> Result<Sets> {
    let mut sets = Sets::new();
    let mut add = |paper: &Value, set, member: Value, row: &Value| -> Result<()> {
        let member = (id(paper)?, set, member.to_string());
        sets.entry(member).or_default().push(row["added"].clone());
        Ok(())
    };
    for row in rows(conn, "membership")? {
        let member = json!({"category": row["category_id"]});
        add(&row["paper_id"], "categories", member, &row)?;
    }
    for row in rows(conn, "ignored_suggestion")? {
        let member = json!({"source": row["source"], "key": row["source_key"]});
        add(&row["paper_id"], "ignored_suggestions", member, &row)?;
    }
    for row in rows(conn, "not_related")? {
        // The op is on a paper: either end can be one.
        let (paper, other) = match row["a_kind"] == "paper" {
            true => ("a", "b"),
            false => ("b", "a"),
        };
        let of = |end: &str, what: &str| &row[format!("{end}_{what}").as_str()];
        let member = json!({"kind": of(other, "kind"), "id": of(other, "id")});
        add(of(paper, "id"), "not_related", member, &row)?;
    }
    Ok(sets)
}

#[cfg(test)]
mod tests {
    use std::{
        collections::BTreeMap,
        fs,
        io::{Read, Write},
        sync::atomic::{AtomicBool, Ordering},
    };

    use serde_json::{Value, json};
    use uuid::Uuid;

    use super::*;
    use crate::{
        attachments,
        export::{
            TABLES, rows,
            tests::{Dir, PNG, fill, node, paper, zip_of},
        },
        links::{LinkType, NodeKind},
        oplog::Kind,
        settings::Setting,
    };

    /// Runs `f` with a job that is told to stop once `stop` says so of how far it is.
    fn job<T>(stop: impl Fn(f64) -> bool, f: impl FnOnce(&mut Job) -> T) -> (T, f64) {
        let flag = AtomicBool::new(false);
        let mut last = 0.0;
        let mut at = |done: f64, total: f64| {
            assert!(done <= total && done / total >= last, "{done} of {total}");
            last = done / total;
            flag.store(stop(last), Ordering::Relaxed);
        };
        let mut job = Job {
            stop: &flag,
            at: &mut at,
        };
        let done = f(&mut job);
        (done, last)
    }

    fn checked(path: &Path) -> (ImportCheck, Option<Checked>) {
        let (found, last) = job(|_| false, |job| check(path, job));
        let found = found.unwrap().unwrap();
        assert!(found.1.is_none() || last == 1.0);
        found
    }

    fn import(vault: &mut Vault, path: &Path) -> Imported {
        let file = checked(path).1.unwrap();
        let (done, last) = job(|_| false, |job| vault.import(&file, job));
        let done = done.unwrap();
        assert!(last == 1.0 || !matches!(done, Imported::Done { .. }));
        done
    }

    /// The same zip, with each part as `change` makes it; `None` leaves it out.
    fn changed(from: &Path, to: &Path, change: impl Fn(&str, Vec<u8>) -> Option<Vec<u8>>) {
        let mut old = zip::ZipArchive::new(fs::File::open(from).unwrap()).unwrap();
        let mut new = zip::ZipWriter::new(fs::File::create(to).unwrap());
        for i in 0..old.len() {
            let mut part = old.by_index(i).unwrap();
            let name = part.name().unwrap().into_owned();
            let mut data = Vec::new();
            part.read_to_end(&mut data).unwrap();
            if let Some(data) = change(&name, data) {
                let options = zip::write::SimpleFileOptions::default();
                new.start_file(name.as_str(), options).unwrap();
                new.write_all(&data).unwrap();
            }
        }
        new.finish().unwrap();
    }

    /// Everything the vault keeps that will sync, and what is worked out from it.
    fn state(vault: &Vault) -> BTreeMap<&'static str, Vec<Value>> {
        let all = TABLES.iter().map(|(_, table)| *table);
        let mut state: BTreeMap<_, _> = (all.chain(["setting", "op_log", "words"]))
            .map(|table| (table, rows(&vault.conn, table).unwrap()))
            .collect();
        let words = state.get_mut("words").unwrap();
        words.sort_by_key(Value::to_string);
        state
    }

    /// F-14's done-when, and docs/12: every row, stamp and image comes back as it was.
    #[test]
    fn an_empty_vault_becomes_the_exported_one() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let zip = dir.0.join("BioVault.zip");
        zip_of(&vault, &zip);

        let expected = Contents {
            papers: 2,
            findings: 1,
            links: 2,
            leads: 1,
            categories: 2,
            images: 1,
            missing: 0,
        };
        let ImportCheck::Ready {
            name,
            exported_at,
            contents,
        } = checked(&zip).0
        else {
            panic!("refused");
        };
        assert_eq!((name.as_str(), contents), ("BioVault.zip", expected));
        assert!(exported_at > 1.7e12);

        let mut new = dir.vault("new");
        let contents = expected;
        assert_eq!(import(&mut new, &zip), Imported::Done { contents });
        assert_eq!(state(&new), state(&vault));
        let image = attachments::file_name(&attachments::hash(PNG), "image/png").unwrap();
        assert_eq!(fs::read(new.files.join(image)).unwrap(), PNG);
        // Keys stay on their own computer, and this device keeps its id.
        assert_eq!(new.settings().unwrap().openalex_api_key, None);
        let made = paper(&mut new, json!({"title": "Next"}));
        let device = |vault: &Vault, id: Uuid| -> (String, String) {
            let sql = "SELECT created_by_device, created_at FROM paper WHERE id = ?1";
            let row = |row: &rusqlite::Row| Ok((row.get(0)?, row.get(1)?));
            vault.conn.query_row(sql, [id.to_string()], row).unwrap()
        };
        let old = state(&vault)["paper"][0]["created_by_device"].clone();
        let (by, at) = device(&new, made);
        assert_ne!(by, old.as_str().unwrap());
        let ops = state(&vault)["op_log"].clone();
        assert!(
            ops.iter()
                .all(|op| op["id"].as_str().unwrap() < at.as_str())
        );
        // And the words are kept again.
        assert_eq!(state(&new)["words"].len(), state(&vault)["words"].len() + 4);

        assert_eq!(import(&mut new, &zip), Imported::NotEmpty);
        assert_eq!(new.holdings().unwrap().papers, 3);
    }

    /// D243, docs/05: yours stay, by new ops when the file's are later; the file fills in the rest.
    #[test]
    fn a_name_or_an_email_you_have_stays() {
        let dir = Dir::new();
        let mut new = dir.vault("new");
        new.set_setting(Setting::Name, Some("Mine")).unwrap();
        new.save_email_draft(Some("me@exa")).unwrap();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let zip = dir.0.join("x.zip");
        zip_of(&vault, &zip);
        import(&mut new, &zip);
        let now = new.settings().unwrap();
        assert_eq!(now.name.as_deref(), Some("Mine"));
        assert_eq!(now.email.as_deref(), Some("me@example.org"));
        assert_eq!(now.email_draft, None);
        assert_eq!(rows(&new.conn, "setting").unwrap()[0]["leads_shown"], false);

        // One emptied since is filled in too, though that was later.
        let mut other = dir.vault("other");
        other.set_setting(Setting::Name, Some("Mine")).unwrap();
        other.set_setting(Setting::Name, None).unwrap();
        import(&mut other, &zip);
        assert_eq!(other.settings().unwrap().name.as_deref(), Some("Nikos"));
    }

    /// Bringing your own backup back: docs/05, approved on 2026-12-23. What is in Trash here and in
    /// the file becomes the file's, by new ops.
    #[test]
    fn what_you_deleted_comes_back_as_the_file_has_it() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let before = state(&vault);
        let zip = dir.0.join("x.zip");
        zip_of(&vault, &zip);

        // A change of every kind since, and one paper that isn't in the file.
        let id = |kind: Kind, field: &str, value: Value| -> Uuid {
            let rows = &before[kind.table()];
            let row = rows.iter().find(|row| row[field] == value).unwrap();
            row["id"].as_str().unwrap().parse().unwrap()
        };
        let auld = id(Kind::Paper, "year", json!(2017));
        let fatemeh = id(Kind::Paper, "year", json!(2022));
        let trashed = id(Kind::Paper, "title", json!("Not this one"));
        let (sleep, rhythm) = (
            id(Kind::Category, "name", json!("Sleep")),
            id(Kind::Category, "name", json!("Rhythm")),
        );
        let key = id(Kind::Block, "kind", json!("key_result"));
        let takeaway = id(Kind::Block, "kind", json!("takeaway"));
        let finding = id(Kind::Finding, "paper_id", json!(auld.to_string()));
        let link = id(Kind::Link, "type", json!("supports"));
        let lead = id(Kind::Lead, "text", json!("0.3 mg beats 3 mg"));
        let own = paper(&mut vault, json!({"title": "Newer"}));
        let own_link = vault
            .create_link(
                node(NodeKind::Paper, own),
                node(NodeKind::Paper, auld),
                LinkType::Related,
                "",
            )
            .unwrap();
        for (kind, id, field, value) in [
            (Kind::Paper, auld, "title", json!("Changed")),
            (Kind::Block, key, "text", json!("Changed")),
            (Kind::Lead, lead, "text", json!("Changed")),
            // Turned round: the way back mustn't make a ring on its way.
            (Kind::Category, rhythm, "parent_id", Value::Null),
            (
                Kind::Category,
                sleep,
                "parent_id",
                json!(rhythm.to_string()),
            ),
        ] {
            vault.set_field(kind, id, field, value).unwrap();
        }
        vault.create_finding(auld, None, "Later", "Later").unwrap();
        vault.delete(Kind::Block, takeaway).unwrap();
        vault.delete(Kind::Link, link).unwrap();
        let more = [PNG, b"2"].concat();
        let on_finding = node(NodeKind::Finding, finding);
        vault.attach_image(on_finding, "later.png", &more).unwrap();
        vault.add_to_category(fatemeh, rhythm).unwrap();
        vault.remove_from_category(fatemeh, sleep).unwrap();
        vault.restore(Kind::Paper, trashed).unwrap();
        for id in [auld, fatemeh, trashed, own] {
            vault.delete(Kind::Paper, id).unwrap();
        }
        vault.delete(Kind::Lead, lead).unwrap();
        vault.delete(Kind::Category, sleep).unwrap();
        vault.delete(Kind::Category, rhythm).unwrap();
        let log = state(&vault)["op_log"].clone();

        assert!(matches!(import(&mut vault, &zip), Imported::Done { .. }));
        let after = state(&vault);
        assert_eq!(after["op_log"][..log.len()], log); // new ops only
        // The same but for the stamps of what came back, and what the file never had is in Trash.
        let bare = |rows: &[Value]| -> Vec<Value> {
            let mut rows = rows.to_vec();
            for row in &mut rows {
                let row = row.as_object_mut().unwrap();
                for stamp in ["updated_at", "inbox_since", "added"] {
                    row.remove(stamp);
                }
                let deleted = row.get("deleted_at").is_some_and(|at| !at.is_null());
                row.insert("deleted_at".into(), json!(deleted));
            }
            rows
        };
        let findings = &before["finding"];
        for (_, table) in TABLES {
            let (was, now) = (bare(&before[table]), bare(&after[table]));
            for row in &was {
                assert!(now.contains(row), "{table}: {row} isn't back in {now:#?}");
            }
            let own = own.to_string();
            for row in now.iter().filter(|row| !was.contains(row)) {
                let on = |finding: &Value| finding["id"] == row["finding_id"];
                let hidden = row["deleted_at"] == true
                    || [&row["from_id"], &row["to_id"]].contains(&&json!(own))
                    || table == "block" && !findings.iter().any(on);
                assert!(hidden, "{table}: {row} is left");
            }
        }
        // The link to the paper that stays in Trash waits for it there.
        assert!(
            vault
                .links(node(NodeKind::Paper, auld))
                .unwrap()
                .iter()
                .all(|l| l.id != own_link.link.id)
        );
    }

    /// A log from 40 days ago: what was in Trash then is gone for good, and its image with it.
    #[test]
    fn the_purge_runs_right_after() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        let kept = paper(&mut vault, json!({"title": "Kept"}));
        let gone = paper(&mut vault, json!({"title": "Gone"}));
        let on_gone = node(NodeKind::Paper, gone);
        vault.attach_image(on_gone, "x.png", PNG).unwrap();
        vault.delete(Kind::Paper, gone).unwrap();
        let (now, old) = (dir.0.join("now.zip"), dir.0.join("old.zip"));
        zip_of(&vault, &now);
        changed(&now, &old, |name, data| {
            let mut text = match name {
                "log.jsonl" => String::from_utf8(data).unwrap(),
                _ => return Some(data),
            };
            for op in &state(&vault)["op_log"] {
                let id = op["id"].as_str().unwrap();
                let ms: u64 = id[..13].parse().unwrap();
                let older = format!("{:013}{}", ms - 40 * 24 * 60 * 60 * 1000, &id[13..]);
                text = text.replace(id, &older);
            }
            Some(text.into_bytes())
        });
        let mut new = dir.vault("new");
        import(&mut new, &old);
        assert_eq!(state(&new)["paper"].len(), 1);
        assert!(new.paper(kept).is_ok());
        assert_eq!(fs::read_dir(&new.files).unwrap().count(), 0);
    }

    /// docs/12's table, and an op that can't be applied or read.
    #[test]
    fn a_file_that_isnt_one_is_newer_or_is_damaged_is_refused() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let good = dir.0.join("good.zip");
        zip_of(&vault, &good);
        let bad = dir.0.join("bad.zip");

        fs::write(&bad, "a picture of a zip").unwrap();
        let not = ImportCheck::Refused {
            why: ImportRefusal::NotBioVault,
        };
        assert_eq!(checked(&bad).0, not);

        // Changes one part's text; without `from`, the part goes.
        let refused = |part: &str, from: &str, to: &str| -> ImportCheck {
            changed(&good, &bad, |name, data| {
                if !name.starts_with(part) {
                    return Some(data);
                }
                if from.is_empty() {
                    return None;
                }
                let text = String::from_utf8_lossy(&data);
                assert!(text.contains(from), "{part} has no {from}");
                Some(text.replacen(from, to, 1).into_bytes())
            });
            let (says, file) = checked(&bad);
            assert!(file.is_none(), "{part}: {from} to {to}");
            says
        };
        let schema = format!("\"schema\":{}", crate::db::SCHEMA_VERSION);
        use ImportRefusal::*;
        for (part, from, to, why) in [
            ("vault.json", "", "", NotBioVault),
            ("vault.json", "biovault", "othervault", NotBioVault),
            ("vault.json", "\"version\":1", "\"version\":2", Newer),
            ("vault.json", schema.as_str(), "\"schema\":99", Newer),
            ("vault.json", "\"schema\"", "schema", Damaged),
            ("vault.json", "missing_images", "x", Damaged),
            ("log.jsonl", "", "", Damaged),
            ("log.jsonl", "{", "", Damaged),
            ("images/", "", "", Damaged),
            ("images/", "an image", "an omage", Damaged),
            // Ops that parse, and can't be applied, or would leave what can't be read.
            ("log.jsonl", "\"journal\"", "\"journey\"", Damaged),
            ("log.jsonl", "\"create\"", "\"creates\"", Damaged),
            (
                "log.jsonl",
                "\"kind\":\"takeaway\"",
                "\"ai_generated\":true,\"kind\":\"takeaway\"",
                Damaged,
            ),
            ("log.jsonl", "\"from_id\":\"", "\"from_id\":\"x", Damaged),
            (
                "log.jsonl",
                "\"blob_hash\":\"",
                "\"blob_hash\":\"../",
                Damaged,
            ),
            // Past the 13 digits that keep text order and clock order the same.
            ("log.jsonl", "{\"id\":\"", "{\"id\":\"9", Damaged),
        ] {
            let expected = ImportCheck::Refused { why };
            assert_eq!(refused(part, from, to), expected, "{part}: {from} to {to}");
        }
        assert!(checked(&good).1.is_some());
        // One that can't even be read isn't the file's fault.
        let nowhere = dir.0.join("nowhere.zip");
        assert!(job(|_| false, |job| check(&nowhere, job)).0.is_err());
    }

    #[test]
    fn a_part_that_unpacks_to_more_than_its_limit_is_damaged() {
        let dir = Dir::new();
        let to = dir.0.join("x.zip");
        let mut new = zip::ZipWriter::new(fs::File::create(&to).unwrap());
        let options = zip::write::SimpleFileOptions::default();
        new.start_file("a", options).unwrap();
        new.write_all(&[0; 5000]).unwrap();
        new.finish().unwrap();
        let mut zip = open(&to).unwrap();
        assert_eq!(part(&mut zip, "a", 5000).unwrap().len(), 5000);
        assert!(!ours(&*part(&mut zip, "a", 4999).unwrap_err()));
    }

    #[test]
    fn a_stopped_check_or_import_leaves_nothing() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let zip = dir.0.join("x.zip");
        zip_of(&vault, &zip);
        let (stopped, _) = job(|_| true, |job| check(&zip, job));
        assert!(stopped.unwrap().is_none());

        let file = checked(&zip).1.unwrap();
        let mut new = dir.vault("new");
        let empty = state(&new);
        for at in [0.0, 0.5, 1.0] {
            let (stopped, _) = job(|far| far >= at, |job| new.import(&file, job));
            assert_eq!(stopped.unwrap(), Imported::Cancelled, "at {at}");
            assert_eq!(state(&new), empty);
            let images = fs::read_dir(&new.files).map_or(0, |files| files.count());
            assert_eq!(images, 0);
        }
        // The file is changed between the check and the import.
        changed(&zip, &dir.0.join("y.zip"), |name, data| match name {
            name if name.starts_with("images/") => Some(b"other".to_vec()),
            _ => Some(data),
        });
        fs::rename(dir.0.join("y.zip"), &zip).unwrap();
        let (damaged, _) = job(|_| false, |job| new.import(&file, job));
        assert_eq!(damaged.unwrap(), Imported::Damaged);
        fs::remove_file(&zip).unwrap();
        assert!(job(|_| false, |job| new.import(&file, job)).0.is_err());
        assert_eq!(state(&new), empty);
    }

    /// A power cut ends an import without its clean-up, as a panic does here: the purge takes away
    /// what it had copied, and nothing else.
    #[test]
    fn a_cut_off_import_leaves_no_image_for_long() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let zip = dir.0.join("x.zip");
        zip_of(&vault, &zip);
        let file = checked(&zip).1.unwrap();
        let mut new = dir.vault("new");
        fs::create_dir_all(&new.files).unwrap();
        let theirs = new.files.join(format!("{}.png", "0".repeat(64)));
        fs::write(&theirs, "another vault's").unwrap();
        let images = |vault: &Vault| fs::read_dir(&vault.files).unwrap().count();

        let cut = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let cut = |far| match far >= 0.9 {
                true => std::panic::resume_unwind(Box::new("the power went")),
                false => false,
            };
            job(cut, |job| new.import(&file, job)).0
        }));
        assert!(cut.is_err());
        assert!(images(&new) > 1);
        new.purge().unwrap();
        assert_eq!(images(&new), 1);
        assert!(theirs.exists());
    }

    /// docs/05: a move that would put a category inside itself is skipped, on every device alike.
    #[test]
    fn a_move_that_would_make_a_ring_is_skipped() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        let a = vault.create_category("A", None).unwrap();
        let b = vault.create_category("B", None).unwrap();
        let c = vault.create_category("C", Some(a)).unwrap();
        let into = json!(b.to_string());
        vault
            .set_field(Kind::Category, a, "parent_id", into)
            .unwrap();
        let (good, ring) = (dir.0.join("good.zip"), dir.0.join("ring.zip"));
        zip_of(&vault, &good);
        // The move says "into C" now, which is in A itself.
        changed(&good, &ring, |name, data| match name {
            "log.jsonl" => {
                let log = String::from_utf8(data).unwrap();
                let at = log.rfind(&b.to_string()).unwrap();
                let end = at + b.to_string().len();
                Some(format!("{}{c}{}", &log[..at], &log[end..]).into_bytes())
            }
            _ => Some(data),
        });
        let mut new = dir.vault("new");
        import(&mut new, &ring);
        let mut parents: Vec<_> = (new.categories().unwrap().into_iter())
            .map(|category| (category.name, category.parent))
            .collect();
        parents.sort();
        let expected = [("A", None), ("B", None), ("C", Some(a))];
        assert_eq!(
            parents,
            expected.map(|(name, parent)| (name.to_owned(), parent))
        );
    }

    /// How long each part takes at docs/03's target size, with 300 images of 1 MB (contract, § 6).
    #[test]
    #[ignore = "a speed check: cargo test --release -- --ignored a_large_vault"]
    fn a_large_vault_comes_back_in_time() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        let text = "To assess the effect of melatonin on sleep. ".repeat(40);
        let (mut noise, mut image) = (1_u64, PNG.to_vec());
        image.resize_with(1 << 20, || {
            noise = noise
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1);
            (noise >> 56) as u8
        });
        for n in 0_u32..1000 {
            let fields = json!({"title": format!("Melatonin {n}"), "abstract": text, "year": 2020});
            let id = paper(&mut vault, fields);
            for _ in 0..2 {
                let of = vault.create_finding(id, None, "Seven minutes faster", "It helps");
                let takeaway = of.unwrap().blocks.pop().unwrap();
                vault
                    .set_block_text(takeaway.id, "It helps a little", &takeaway.version)
                    .unwrap();
            }
            if n < 300 {
                image[100..104].copy_from_slice(&n.to_le_bytes());
                let of = node(NodeKind::Paper, id);
                vault.attach_image(of, "dose.png", &image).unwrap();
            }
        }
        let ops = oplog::all(&vault.conn).unwrap().len();
        let mut times = Vec::new();
        let mut time =
            |what: &'static str, at: std::time::Instant| times.push((what, at.elapsed()));
        let zip = dir.0.join("whole.zip");
        let at = std::time::Instant::now();
        zip_of(&vault, &zip);
        time("export", at);
        let at = std::time::Instant::now();
        let (_, file) = checked(&zip);
        time("check", at);
        let (mut new, file) = (dir.vault("new"), file.unwrap());
        let at = std::time::Instant::now();
        let (done, _) = job(|_| false, |job| new.import(&file, job));
        time("import", at);
        assert!(matches!(done.unwrap(), Imported::Done { .. }));
        let size = fs::metadata(&zip).unwrap().len() >> 20;
        println!("{ops} ops, {size} MB: {times:?}");
    }
}
