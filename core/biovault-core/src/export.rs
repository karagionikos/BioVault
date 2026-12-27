//! Taking your vault with you (F-14, D242–D245, docs/12): the whole vault as one zip that an import
//! reads back (src/import.rs), or your papers as Markdown notes, BibTeX or RIS. `Vault::export`
//! reads everything at once, so writing it holds up nothing you do meanwhile.

mod markdown;
mod references;

use std::{
    collections::HashMap,
    error::Error,
    fmt,
    fs::{self, File},
    io::{self, BufWriter, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use rusqlite::{Connection, types::ValueRef};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use specta::Type;
use uuid::Uuid;
use zip::{CompressionMethod, ZipWriter, write::SimpleFileOptions};

use crate::{
    Result, attachments, categories,
    db::{SCHEMA_VERSION, id_at},
    errors,
    oplog::Op,
    papers::{self, Paper},
    vault::Vault,
};

/// The version of the zip's own format (docs/12 § 1).
pub(crate) const VERSION: u32 = 1;

/// What the zip holds, beside `images/`.
pub(crate) const DATA: &str = "vault.json";
pub(crate) const LOG: &str = "log.jsonl";
pub(crate) const IMAGES: &str = "images/";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Type)]
pub enum ExportFormat {
    Vault,
    Markdown,
    BibTex,
    Ris,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
#[serde(tag = "kind")]
pub enum Exported {
    Saved {
        /// The file's or the folder's name.
        name: String,
        /// Images your vault has lost, which aren't in it (D245).
        missing: u32,
    },
    /// You closed Windows' dialog, or pressed Cancel. Nothing is left.
    Cancelled,
    Failed {
        why: ExportFailure,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum ExportFailure {
    DriveFull,
    NotAllowed,
    Other,
}

/// A long job's two lines to whoever started it: how far it is, and whether to stop.
pub struct Job<'a> {
    pub stop: &'a AtomicBool,
    /// Done, and out of how many.
    pub at: &'a mut dyn FnMut(f64, f64),
}

/// The job was told to stop.
#[derive(Debug)]
pub(crate) struct Stopped;

impl fmt::Display for Stopped {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("stopped")
    }
}

impl Error for Stopped {}

impl Job<'_> {
    /// Says how far it is, and fails with `Stopped` once it was told to stop.
    pub(crate) fn step(&mut self, done: f64, total: f64) -> Result<()> {
        (self.at)(done, total);
        match self.stop.load(Ordering::Relaxed) {
            true => Err(Stopped.into()),
            false => Ok(()),
        }
    }
}

/// Everything one export writes, read from the vault in one go.
pub struct Export {
    what: What,
    /// The folder the vault's images are in.
    files: PathBuf,
}

enum What {
    Vault(Box<Whole>),
    Notes(markdown::Notes),
    /// One file's text, and how many papers are in it.
    Text(String, usize),
}

struct Whole {
    /// `log.jsonl`.
    log: String,
    /// `vault.json`, but for `missing_images`: which those are shows only while writing.
    data: Data,
    /// Each image's hash and file name.
    images: Vec<(String, String)>,
}

/// A JSON object whose keys keep their order.
struct Data(Vec<(&'static str, Value)>);

impl Serialize for Data {
    fn serialize<S: serde::Serializer>(
        &self,
        serializer: S,
    ) -> std::result::Result<S::Ok, S::Error> {
        serializer.collect_map(self.0.iter().map(|(key, value)| (key, value)))
    }
}

/// `vault.json`'s lists, and the table each is.
pub(crate) const TABLES: [(&str, &str); 13] = [
    ("papers", "paper"),
    ("findings", "finding"),
    ("blocks", "block"),
    ("links", "link"),
    ("leads", "lead"),
    ("attachments", "attachment"),
    ("categories", "category"),
    ("memberships", "membership"),
    ("ignored_suggestions", "ignored_suggestion"),
    ("topic_mappings", "topic_mapping"),
    ("not_related", "not_related"),
    ("suggestion_events", "suggestion_event"),
    ("map_positions", "map_position"),
];

/// Columns that hold JSON, and columns that hold yes or no.
const JSON: [&str; 13] = [
    "authors",
    "abstract_parts",
    "pub_types",
    "mesh_terms",
    "openalex_topics",
    "referenced_works",
    "trial_ids",
    "sources",
    "label_study_type_own",
    "label_species_own",
    "label_peer_review_own",
    "label_retraction_own",
    "features",
];
const FLAGS: [&str; 6] = [
    "details_verified",
    "ai_generated",
    "found_via",
    "pinned",
    "directed",
    "leads_shown",
];

/// A table's rows, each an object by its columns.
pub(crate) fn rows(conn: &Connection, table: &str) -> Result<Vec<Value>> {
    let mut stmt = conn.prepare(&format!("SELECT * FROM {table} ORDER BY 1, 2, 3"))?;
    let columns: Vec<String> = stmt.column_names().map(str::to_owned).collect();
    let mut rows = stmt.query([])?;
    let mut all = Vec::new();
    while let Some(row) = rows.next()? {
        let mut object = Map::new();
        for (i, column) in columns.iter().enumerate() {
            let name = column.as_str();
            let value = match row.get_ref(i)? {
                ValueRef::Integer(n) if FLAGS.contains(&name) => json!(n != 0),
                ValueRef::Integer(n) => json!(n),
                ValueRef::Real(n) => json!(n),
                ValueRef::Text(text) => {
                    let text = std::str::from_utf8(text)?;
                    let nested = JSON
                        .contains(&name)
                        .then(|| serde_json::from_str(text).ok());
                    nested.flatten().unwrap_or_else(|| json!(text))
                }
                ValueRef::Null | ValueRef::Blob(_) => Value::Null,
            };
            object.insert(column.clone(), value);
        }
        all.push(object.into());
    }
    Ok(all)
}

/// A line of `log.jsonl`: an op as `op_log` has it.
#[derive(Serialize, Deserialize)]
pub(crate) struct Line {
    id: String,
    kind: String,
    entity: String,
    action: String,
    field: Option<String>,
    value: Value,
    base: Option<String>,
}

impl TryFrom<Line> for Op {
    type Error = Box<dyn Error + Send + Sync>;

    fn try_from(line: Line) -> Result<Op> {
        Ok(Op {
            id: line.id.parse()?,
            kind: line.kind.parse()?,
            entity: line.entity.parse()?,
            action: line.action.parse()?,
            field: line.field,
            value: line.value,
            base: line.base.map(|base| base.parse()).transpose()?,
        })
    }
}

fn log(conn: &Connection) -> Result<String> {
    let mut stmt = conn
        .prepare("SELECT id, kind, entity, action, field, value, base FROM op_log ORDER BY id")?;
    let mut rows = stmt.query([])?;
    let mut log = String::new();
    while let Some(row) = rows.next()? {
        let line = Line {
            id: row.get(0)?,
            kind: row.get(1)?,
            entity: row.get(2)?,
            action: row.get(3)?,
            field: row.get(4)?,
            value: serde_json::from_str(row.get_ref(5)?.as_str()?)?,
            base: row.get(6)?,
        };
        log.push_str(&serde_json::to_string(&line)?);
        log.push('\n');
    }
    Ok(log)
}

fn whole(conn: &Connection, app_version: &str) -> Result<Whole> {
    let now = SystemTime::now().duration_since(UNIX_EPOCH)?.as_millis() as u64;
    let mut data = vec![
        ("format", json!("biovault")),
        ("version", json!(VERSION)),
        ("schema", json!(SCHEMA_VERSION)),
        ("app_version", json!(app_version)),
        ("exported_at", json!(now)),
        ("settings", rows(conn, "setting")?.pop().unwrap_or_default()),
    ];
    for (key, table) in TABLES {
        data.push((key, rows(conn, table)?.into()));
    }
    let mut stmt = conn.prepare(
        "SELECT DISTINCT blob_hash, mime FROM attachment
         WHERE blob_hash IS NOT NULL ORDER BY blob_hash",
    )?;
    let images = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
    let images = images.collect::<rusqlite::Result<Vec<(String, String)>>>()?;
    Ok(Whole {
        log: log(conn)?,
        data: Data(data),
        images: (images.into_iter())
            .map(|(hash, mime)| {
                let file = attachments::file_name(&hash, &mime)?;
                Ok((hash, file))
            })
            .collect::<Result<_>>()?,
    })
}

/// The papers out of Trash, oldest saved first.
fn papers(conn: &Connection) -> Result<Vec<Paper>> {
    let mut stmt =
        conn.prepare("SELECT id FROM paper WHERE deleted_at IS NULL ORDER BY created_at")?;
    let ids = stmt.query_map([], |row| id_at(row, 0))?;
    let ids = ids.collect::<rusqlite::Result<Vec<_>>>()?;
    let found = ids
        .into_iter()
        .flatten()
        .map(|id| papers::find_by_id(conn, id));
    found.filter_map(Result::transpose).collect()
}

impl Vault {
    /// The name an export starts with, by this computer's date: "BioVault 2026-12-23.zip".
    pub fn export_name(&self, format: ExportFormat) -> Result<String> {
        let sql = "SELECT date('now', 'localtime')";
        let today: String = self.conn.query_row(sql, [], |row| row.get(0))?;
        Ok(match format {
            ExportFormat::Vault => format!("BioVault {today}.zip"),
            ExportFormat::Markdown => format!("BioVault notes {today}"),
            ExportFormat::BibTex => format!("BioVault papers {today}.bib"),
            ExportFormat::Ris => format!("BioVault papers {today}.ris"),
        })
    }

    /// Reads what the export writes. `app_version`: this build's.
    pub fn export(&self, format: ExportFormat, app_version: &str) -> Result<Export> {
        // One read of it all: another copy of the app may be writing.
        let _all = self.conn.unchecked_transaction()?;
        let what = match format {
            ExportFormat::Vault => What::Vault(Box::new(whole(&self.conn, app_version)?)),
            ExportFormat::Markdown => What::Notes(markdown::notes(self)?),
            ExportFormat::BibTex | ExportFormat::Ris => {
                let names: HashMap<Uuid, String> = (self.categories()?.into_iter())
                    .map(|category| (category.id, category.name))
                    .collect();
                let mut all = Vec::new();
                for paper in papers(&self.conn)? {
                    let of = categories::of_paper(&self.conn, paper.id)?;
                    let of = of.iter().filter_map(|id| names.get(id).cloned()).collect();
                    all.push((paper, of));
                }
                let text = match format {
                    ExportFormat::BibTex => references::bibtex(&all),
                    _ => references::ris(&all),
                };
                What::Text(text, all.len())
            }
        };
        Ok(Export {
            what,
            files: self.files.clone(),
        })
    }
}

impl Whole {
    /// Writes the zip, and says how many images the vault has lost.
    fn write(mut self, files: &Path, to: &Path, job: &mut Job) -> Result<usize> {
        let mut zip = ZipWriter::new(BufWriter::new(File::create_new(to)?));
        let packed = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        // An image is packed already, whatever its type.
        let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        let size = |(_, file): &(String, String)| {
            let file = fs::metadata(files.join(file));
            file.map_or(0, |file| file.len())
        };
        let data = serde_json::to_vec(&self.data)?.len();
        let total =
            (self.images.iter().map(size).sum::<u64>() as usize + self.log.len() + data) as f64;

        let mut done = 0;
        let mut put = |zip: &mut ZipWriter<_>, name: &str, options, data: &[u8]| -> Result<()> {
            job.step(done as f64, total)?;
            zip.start_file(name, options)?;
            for part in data.chunks(1 << 20) {
                zip.write_all(part)?;
                done += part.len();
                job.step((done as f64).min(total), total)?;
            }
            Ok(())
        };
        put(&mut zip, LOG, packed, self.log.as_bytes())?;
        let mut missing = Vec::new();
        for (hash, file) in &self.images {
            // Read again, not trusted: a damaged one would make the whole export one (D245).
            match fs::read(files.join(file)) {
                Ok(data) if attachments::hash(&data) == *hash => {
                    put(&mut zip, &format!("{IMAGES}{file}"), stored, &data)?;
                }
                _ => missing.push(hash),
            }
        }
        self.data.0.insert(5, ("missing_images", json!(missing)));
        put(&mut zip, DATA, packed, &serde_json::to_vec(&self.data)?)?;
        let file = zip.finish()?.into_inner().map_err(|e| e.into_error())?;
        file.sync_all()?;
        job.step(total, total)?;
        Ok(missing.len())
    }
}

impl Export {
    /// Writes it: a file at `to`, or for Markdown a folder of that name, or the next free one, where
    /// it says. Beside its name first, so what is there is whole; stopped or failed, nothing is left.
    /// Answers where it is.
    pub fn write(self, to: &Path, job: &mut Job) -> (Exported, Option<PathBuf>) {
        let folder = matches!(self.what, What::Notes(_));
        let part = free(&to.with_file_name(format!("{}.part", name(to))));
        let written = self.fill(&part, job).and_then(|missing| {
            let to = if folder { free(to) } else { to.to_owned() };
            put_in_place(&part, &to)?;
            Ok((to, missing))
        });
        match written {
            Ok((to, missing)) => {
                let saved = Exported::Saved {
                    name: name(&to),
                    missing: missing as u32,
                };
                (saved, Some(to))
            }
            Err(e) => {
                let _ = if folder {
                    fs::remove_dir_all(&part)
                } else {
                    fs::remove_file(&part)
                };
                let end = match e.is::<Stopped>() {
                    true => Exported::Cancelled,
                    false => Exported::Failed { why: failure(&*e) },
                };
                (end, None)
            }
        }
    }

    /// Writes it all at `to`, where there is nothing yet: how many images the vault has lost.
    fn fill(self, to: &Path, job: &mut Job) -> Result<usize> {
        match self.what {
            What::Vault(whole) => whole.write(&self.files, to, job),
            What::Notes(notes) => {
                fs::create_dir(to)?;
                notes.write(&self.files, to, job)
            }
            What::Text(text, papers) => {
                job.step(0.0, papers as f64)?;
                let mut file = File::create_new(to)?;
                file.write_all(text.as_bytes())?;
                file.sync_all()?;
                job.step(papers as f64, papers as f64)?;
                Ok(0)
            }
        }
    }
}

fn name(path: &Path) -> String {
    let name = path.file_name().unwrap_or_default();
    name.to_string_lossy().into_owned()
}

/// `path`, or with " (2)" and on after it: where nothing is yet.
fn free(path: &Path) -> PathBuf {
    let mut free = path.to_owned();
    let mut n = 1;
    while free.symlink_metadata().is_ok() {
        n += 1;
        free = path.with_file_name(format!("{} ({n})", name(path)));
    }
    free
}

/// Gives what is finished its name. Something else may still be reading it, like a virus scanner.
fn put_in_place(part: &Path, to: &Path) -> io::Result<()> {
    for _ in 0..20 {
        match fs::rename(part, to) {
            Err(e) if e.kind() == io::ErrorKind::PermissionDenied => {
                thread::sleep(Duration::from_millis(100));
            }
            done => return done,
        }
    }
    fs::rename(part, to)
}

/// Why it couldn't be saved.
fn failure(error: &(dyn Error + 'static)) -> ExportFailure {
    match errors::io(error).map(io::Error::kind) {
        Some(io::ErrorKind::StorageFull) => ExportFailure::DriveFull,
        Some(
            io::ErrorKind::PermissionDenied
            | io::ErrorKind::ReadOnlyFilesystem
            | io::ErrorKind::NotFound,
        ) => ExportFailure::NotAllowed,
        _ => ExportFailure::Other,
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use std::io::Read;

    use zip::result::ZipError;

    use super::*;
    use crate::{
        findings::BlockKind,
        links::{LinkType, NodeKind, NodeRef},
        map::{Place, Placed},
        oplog::Kind,
        papers::LabelKind,
        related::{Shown, SuggestedIn},
        settings::Setting,
        suggest::SuggestionSource,
    };

    pub const PNG: &[u8] = b"\x89PNG\r\n\x1a\nan image";

    /// A folder of its own for one test, gone with it.
    pub struct Dir(pub PathBuf);

    impl Dir {
        pub fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("biovault-test-{}", Uuid::now_v7()));
            fs::create_dir_all(&dir).unwrap();
            Dir(dir)
        }

        pub fn vault(&self, name: &str) -> Vault {
            let dir = self.0.join(name);
            fs::create_dir_all(&dir).unwrap();
            Vault::open(&dir.join("vault.db")).unwrap()
        }

        pub fn names(&self) -> Vec<String> {
            let all = fs::read_dir(&self.0).unwrap().map(|entry| entry.unwrap());
            let mut names: Vec<String> = all
                .map(|entry| entry.file_name().into_string().unwrap())
                .collect();
            names.sort();
            names
        }
    }

    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    pub fn node(kind: NodeKind, id: Uuid) -> NodeRef {
        NodeRef { kind, id }
    }

    pub fn paper(vault: &mut Vault, fields: Value) -> Uuid {
        let fields = fields.as_object().unwrap().clone();
        vault.create(Kind::Paper, fields).unwrap()
    }

    /// A vault with something of every kind in it, and Trash.
    pub fn fill(vault: &mut Vault) {
        for (setting, value) in [
            (Setting::Name, "Nikos"),
            (Setting::Email, "me@example.org"),
            (Setting::OpenAlexKey, "secret-key"),
        ] {
            vault.set_setting(setting, Some(value)).unwrap();
        }
        let authors = |names: &[&str]| -> Value {
            names.iter().map(|name| json!({ "name": name })).collect()
        };
        let auld = paper(
            vault,
            json!({"title": "Evidence for melatonin", "year": 2017, "journal": "Sleep Med Rev",
                   "authors": authors(&["F Auld", "EL Maschauer"]), "doi": "10.1016/j.smrv.1",
                   "abstract": "It works.", "mesh_terms": [{"name": "Rhythm", "major": true}]}),
        );
        let fatemeh = paper(
            vault,
            json!({"title": "Effect of melatonin", "year": 2022, "authors": authors(&["G Fatemeh"])}),
        );
        let trashed = paper(vault, json!({"title": "Not this one"}));
        vault
            .set_label(auld, LabelKind::Species, Some("human"))
            .unwrap();
        let one = vault.create_finding(auld, None, "Earlier onset.", "Small.");
        let one = one.unwrap().id;
        let note = vault.add_block(one, BlockKind::Note, None, None, "a note");
        let note = note.unwrap().id;
        let sub = vault.add_block(one, BlockKind::Note, None, Some(note), "a subnote");
        sub.unwrap();
        let sleep = vault.create_category("Sleep", None).unwrap();
        let rhythm = vault.create_category("Rhythm", Some(sleep)).unwrap();
        vault.add_to_category(fatemeh, sleep).unwrap();
        let mesh = SuggestionSource::Mesh;
        let learned = vault.accept_suggestion(auld, mesh, "Rhythm", None, Some(sleep));
        assert_eq!(learned.unwrap(), rhythm);
        let lead = vault.create_lead("0.3 mg beats 3 mg", Some("https://a.org/x"));
        let lead = node(NodeKind::Lead, lead.unwrap().id);
        let (on_auld, on_fatemeh) = (node(NodeKind::Paper, auld), node(NodeKind::Paper, fatemeh));
        let supports = LinkType::Supports;
        let made = vault.create_link(on_fatemeh, on_auld, supports, "same direction");
        made.unwrap();
        let related = LinkType::Related;
        vault.create_link(on_auld, lead, related, "").unwrap();
        vault
            .attach_image(node(NodeKind::Finding, one), "dose.png", PNG)
            .unwrap();
        for id in [auld, fatemeh, trashed] {
            vault.keep_for_test(id, "test", &[1.0, 0.0]);
        }
        vault.related(trashed, Some("test")).unwrap();
        let shown = Shown {
            node: on_fatemeh,
            rank: 1,
        };
        vault
            .dismiss_related(trashed, SuggestedIn::Processing, shown)
            .unwrap();
        let place = Place {
            x: 1,
            y: -2,
            pinned: true,
        };
        let node = on_auld;
        vault.save_places(&[Placed { node, place }]).unwrap();
        vault.show_leads(false).unwrap();
        vault.delete(Kind::Paper, trashed).unwrap();
    }

    /// Runs an export to the end, or until `stop` says so of how far it is.
    fn run(
        vault: &Vault,
        format: ExportFormat,
        to: &Path,
        stop: impl Fn(f64) -> bool,
    ) -> (Exported, Option<PathBuf>, Vec<(f64, f64)>) {
        let flag = AtomicBool::new(false);
        let mut steps = Vec::new();
        let mut at = |done, total| {
            steps.push((done, total));
            flag.store(stop(done), Ordering::Relaxed);
        };
        let export = vault.export(format, "0.1.0").unwrap();
        let mut job = Job {
            stop: &flag,
            at: &mut at,
        };
        let (end, path) = export.write(to, &mut job);
        (end, path, steps)
    }

    /// Exports the whole vault to `to`.
    pub fn zip_of(vault: &Vault, to: &Path) {
        let (end, _, _) = run(vault, ExportFormat::Vault, to, |_| false);
        assert!(matches!(end, Exported::Saved { .. }), "{end:?}");
    }

    fn entry(zip: &mut zip::ZipArchive<fs::File>, name: &str) -> Vec<u8> {
        let mut data = Vec::new();
        zip.by_name(name).unwrap().read_to_end(&mut data).unwrap();
        data
    }

    #[test]
    fn the_whole_vault_is_one_zip_of_its_data_its_log_and_its_images() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let to = dir.0.join("BioVault.zip");
        fs::write(&to, "an older one, that Windows asked about").unwrap();
        let (end, path, steps) = run(&vault, ExportFormat::Vault, &to, |_| false);
        let saved = Exported::Saved {
            name: "BioVault.zip".into(),
            missing: 0,
        };
        assert_eq!((end, path), (saved, Some(to.clone())));
        assert_eq!(dir.names(), ["BioVault.zip", "mine"]);
        let (done, total) = *steps.last().unwrap();
        assert_eq!(done, total); // bytes

        let mut zip = zip::ZipArchive::new(fs::File::open(&to).unwrap()).unwrap();
        let mut names: Vec<String> = (0..zip.len())
            .map(|i| zip.by_index(i).unwrap().name().unwrap().into_owned())
            .collect();
        names.sort();
        let image = format!("images/{}.png", attachments::hash(PNG));
        assert_eq!(names, [image.as_str(), "log.jsonl", "vault.json"]);
        assert_eq!(entry(&mut zip, &image), PNG);

        let data = String::from_utf8(entry(&mut zip, "vault.json")).unwrap();
        assert!(data.starts_with("{\"format\":\"biovault\",\"version\":1,\"schema\":"));
        let log = String::from_utf8(entry(&mut zip, "log.jsonl")).unwrap();
        let ops: i64 = (vault.conn)
            .query_row("SELECT count(*) FROM op_log", [], |row| row.get(0))
            .unwrap();
        assert_eq!(log.lines().count() as i64, ops);
        // API keys are in none of it.
        assert!(!data.contains("secret-key") && !log.contains("secret-key"));

        let data: Value = serde_json::from_str(&data).unwrap();
        assert_eq!(data["app_version"], "0.1.0");
        assert_eq!(data["missing_images"], json!([]));
        assert_eq!(data["settings"]["name"], "Nikos");
        assert_eq!(data["settings"]["leads_shown"], false);
        let len = |key: &str| data[key].as_array().unwrap().len();
        let lens = [
            ("papers", 3), // Trash too
            ("findings", 1),
            ("blocks", 4),
            ("links", 2),
            ("leads", 1),
            ("attachments", 2),
            ("categories", 2),
            ("memberships", 2),
            ("ignored_suggestions", 0),
            ("topic_mappings", 1),
            ("not_related", 1),
            ("suggestion_events", 1),
            ("map_positions", 1),
        ];
        for (key, n) in lens {
            assert_eq!(len(key), n, "{key}");
        }
        // Lists are lists and flags are flags, whatever a column holds.
        let papers = data["papers"].as_array().unwrap();
        let auld = papers.iter().find(|p| p["year"] == 2017).unwrap();
        assert_eq!(auld["authors"][0]["name"], "F Auld");
        assert_eq!(auld["label_species_own"]["value"], "human");
        assert_eq!(auld["details_verified"], false);
        assert_eq!(data["map_positions"][0]["pinned"], true);
        assert!(data["suggestion_events"][0]["features"].is_object());
    }

    /// D245: an image this vault has lost or found damaged is named, and not in the zip.
    #[test]
    fn a_lost_image_is_named_and_the_rest_is_saved() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        let a = paper(&mut vault, json!({"title": "A"}));
        let on_a = node(NodeKind::Paper, a);
        let mut attach = |more: &[u8]| {
            let image = [PNG, more].concat();
            let made = vault.attach_image(on_a, "x.png", &image).unwrap().unwrap();
            vault.image(made.id).unwrap().0
        };
        let files = [attach(b"1"), attach(b"2"), attach(b"3")];
        fs::remove_file(&files[0]).unwrap();
        fs::remove_file(&files[1]).unwrap();
        fs::write(&files[1], "something else").unwrap();

        let to = dir.0.join("x.zip");
        let (end, _, _) = run(&vault, ExportFormat::Vault, &to, |_| false);
        assert!(matches!(end, Exported::Saved { missing: 2, .. }), "{end:?}");
        let mut zip = zip::ZipArchive::new(fs::File::open(&to).unwrap()).unwrap();
        assert_eq!(zip.len(), 3);
        let data: Value = serde_json::from_slice(&entry(&mut zip, "vault.json")).unwrap();
        let mut lost: Vec<&str> = files[..2]
            .iter()
            .map(|file| file.file_stem().unwrap().to_str().unwrap())
            .collect();
        lost.sort();
        assert_eq!(data["missing_images"], json!(lost));
    }

    #[test]
    fn a_stopped_or_failed_export_leaves_nothing() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        for format in [
            ExportFormat::Vault,
            ExportFormat::Markdown,
            ExportFormat::BibTex,
            ExportFormat::Ris,
        ] {
            let to = dir.0.join("out");
            let (end, path, _) = run(&vault, format, &to, |_| true);
            assert_eq!((end, path), (Exported::Cancelled, None));
            // A place that isn't there any more: a drive you took out.
            let gone = dir.0.join("no such folder").join("out");
            let (end, path, _) = run(&vault, format, &gone, |_| false);
            let why = ExportFailure::NotAllowed;
            assert_eq!((end, path), (Exported::Failed { why }, None));
            assert_eq!(dir.names(), ["mine"], "{format:?}");
        }
    }

    #[test]
    fn a_failure_is_the_drives_the_places_or_neither() {
        let io = |code| crate::Result::<()>::Err(io::Error::from_raw_os_error(code).into());
        let zip = |code| {
            let error = ZipError::Io(io::Error::from_raw_os_error(code));
            crate::Result::<()>::Err(error.into())
        };
        for (error, expected) in [
            (io(112), ExportFailure::DriveFull),
            (zip(112), ExportFailure::DriveFull),
            (io(39), ExportFailure::DriveFull),
            (io(5), ExportFailure::NotAllowed),
            (zip(19), ExportFailure::NotAllowed), // the drive is write-protected
            (io(3), ExportFailure::NotAllowed),
            (io(1117), ExportFailure::Other), // the device failed
            (Err("something".into()), ExportFailure::Other),
        ] {
            let error = error.unwrap_err();
            assert_eq!(failure(&*error), expected, "{error}");
        }
    }

    #[test]
    fn the_names_that_windows_dialog_starts_with() {
        let vault = Vault::open(Path::new(":memory:")).unwrap();
        let today: String = (vault.conn)
            .query_row("SELECT date('now', 'localtime')", [], |row| row.get(0))
            .unwrap();
        for (format, name) in [
            (ExportFormat::Vault, format!("BioVault {today}.zip")),
            (ExportFormat::Markdown, format!("BioVault notes {today}")),
            (ExportFormat::BibTex, format!("BioVault papers {today}.bib")),
            (ExportFormat::Ris, format!("BioVault papers {today}.ris")),
        ] {
            assert_eq!(vault.export_name(format).unwrap(), name);
        }
    }

    /// Markdown never writes over a folder: Windows only asks about files.
    #[test]
    fn a_folder_of_that_name_gets_a_number() {
        let dir = Dir::new();
        let mut vault = dir.vault("mine");
        fill(&mut vault);
        let to = dir.0.join("BioVault notes 2026-12-23");
        for name in ["BioVault notes 2026-12-23", "BioVault notes 2026-12-23 (2)"] {
            let (end, path, steps) = run(&vault, ExportFormat::Markdown, &to, |_| false);
            let saved = Exported::Saved {
                name: name.into(),
                missing: 0,
            };
            assert_eq!((end, path), (saved, Some(dir.0.join(name))));
            assert_eq!(steps.last(), Some(&(2.0, 2.0))); // papers
        }
        assert_eq!(dir.names().len(), 3);
        let image = to.join("Images").join("dose.png");
        assert_eq!(fs::read(image).unwrap(), PNG);
        assert_eq!(fs::read_dir(to.join("Papers")).unwrap().count(), 2);
        assert_eq!(fs::read_dir(to.join("Leads")).unwrap().count(), 1);
    }
}
