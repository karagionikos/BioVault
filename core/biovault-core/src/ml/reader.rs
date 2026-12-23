//! Reads the vault with SPECTER2 in the background (docs/08 §1): papers first, the newest leading,
//! then findings and leads once nothing has changed for a moment. What it has read is kept by the
//! text's hash, so only a text that changed is read again, whatever wrote it.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{
        Mutex, MutexGuard, PoisonError,
        mpsc::{Receiver, RecvTimeoutError},
    },
    thread::sleep,
    time::{Duration, Instant, SystemTime},
};

use rusqlite::Connection;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::specter::{self, PROXIMITY, QUERY, Specter};
use crate::{Result, db::id_at, oplog::filled, related::Reading, vault::Vault};

/// How long nothing changes before findings and leads are read: you've stopped typing.
const SETTLE: Duration = Duration::from_secs(3);
/// How often missing model files are looked for.
const RETRY: Duration = Duration::from_secs(5);
/// Progress is said at most this often.
const SAY: Duration = Duration::from_secs(1);
/// How long nothing changes before the model that reads papers is let go. Both take 300 MB on a phone.
const IDLE: Duration = Duration::from_secs(if cfg!(test) { 1 } else { 60 });
/// How long Related waits for the paper you've just saved to be read: it answers within a second.
const WAIT: Duration = Duration::from_millis(800);

/// The app's vault, or why it couldn't be opened.
pub type Shared = Mutex<std::result::Result<Vault, String>>;

fn locked<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn with<T>(vault: &Shared, f: impl FnOnce(&Vault) -> Result<T>) -> Result<T> {
    f(locked(vault).as_ref().map_err(|e| e.clone())?)
}

/// A text the model hasn't read as it is now.
struct Unread {
    node: Uuid,
    text: String,
    hash: String,
}

/// Each live paper, newest first: title and abstract (docs/08 §1).
const PAPERS: &str = "SELECT id, title || '[SEP]' || abstract FROM paper
     WHERE deleted_at IS NULL AND title || abstract != '' ORDER BY created_at DESC";

/// Each live finding with words in it (key result, then takeaway and notes), and each lead's claim.
const THE_REST: &str = concat!(
    "SELECT id, key_result || '[SEP]' || yours FROM (
         SELECT f.id AS id,
             coalesce(group_concat(b.text, ' ') FILTER (WHERE b.kind = 'key_result'), '')
                 AS key_result,
             coalesce(group_concat(b.text, ' ' ORDER BY b.kind != 'takeaway', b.\"order\", b.id)
                 FILTER (WHERE b.kind IN ('takeaway', 'note')), '') AS yours
         FROM finding f JOIN paper p ON p.id = f.paper_id
         JOIN block b ON b.finding_id = f.id
         WHERE f.deleted_at IS NULL AND p.deleted_at IS NULL AND b.deleted_at IS NULL AND ",
    filled!(),
    "    GROUP BY f.id
     )
     UNION ALL SELECT id, text FROM lead WHERE deleted_at IS NULL"
);

impl Vault {
    /// Of the texts `sql` gives, those `model` hasn't read as they are now, and how many there are.
    fn unread(&self, sql: &str, model: &str) -> Result<(Vec<Unread>, usize)> {
        let mut stmt = self
            .conn
            .prepare_cached("SELECT node_id, content_hash FROM fingerprint WHERE model = ?1")?;
        let read = stmt.query_map([model], |row| Ok((id_at(row, 0)?, row.get(1)?)))?;
        let read = read.collect::<rusqlite::Result<HashMap<Option<Uuid>, String>>>()?;
        let mut stmt = self.conn.prepare_cached(sql)?;
        let mut rows = stmt.query([])?;
        let (mut unread, mut all) = (Vec::new(), 0);
        while let Some(row) = rows.next()? {
            let (id, text) = (id_at(row, 0)?, row.get::<_, String>(1)?);
            let hash = format!("{:x}", Sha256::digest(&text));
            all += 1;
            if read.get(&id) != Some(&hash) {
                let node = id.unwrap_or_default();
                unread.push(Unread { node, text, hash });
            }
        }
        Ok((unread, all))
    }

    /// Keeps a fingerprint. Not an op: each device reads for itself (docs/03).
    fn keep(&self, node: Uuid, model: &str, hash: &str, vector: &[f32]) -> Result<()> {
        let bytes: Vec<u8> = vector.iter().flat_map(|x| x.to_le_bytes()).collect();
        self.conn.execute(
            "INSERT OR REPLACE INTO fingerprint (node_id, model, content_hash, vector)
             VALUES (?1, ?2, ?3, ?4)",
            (node.to_string(), model, hash, bytes),
        )?;
        Ok(())
    }

    #[cfg(test)]
    pub(crate) fn keep_for_test(&self, node: Uuid, model: &str, vector: &[f32]) {
        self.keep(node, model, "", vector).unwrap();
    }
}

/// What `model` made of one paper, finding or lead, if it has read it.
pub(crate) fn fingerprint(conn: &Connection, node: Uuid, model: &str) -> Result<Option<Vec<f32>>> {
    let mut stmt =
        conn.prepare_cached("SELECT vector FROM fingerprint WHERE (node_id, model) = (?1, ?2)")?;
    let mut rows = stmt.query((node.to_string(), model))?;
    let Some(row) = rows.next()? else {
        return Ok(None);
    };
    Ok(Some(floats(row.get_ref(0)?.as_blob()?).collect()))
}

fn floats(bytes: &[u8]) -> impl Iterator<Item = f32> + '_ {
    let (floats, _) = bytes.as_chunks::<4>();
    floats.iter().map(|b| f32::from_le_bytes(*b))
}

/// How close everything `model` has read is to `vector`: the cosine, since both are unit length.
pub(crate) fn cosines(
    conn: &Connection,
    model: &str,
    vector: &[f32],
) -> Result<HashMap<Uuid, f64>> {
    let mut stmt =
        conn.prepare_cached("SELECT node_id, vector FROM fingerprint WHERE model = ?1")?;
    let mut rows = stmt.query([model])?;
    let mut all = HashMap::new();
    while let Some(row) = rows.next()? {
        let other = floats(row.get_ref(1)?.as_blob()?);
        let cosine: f32 = vector.iter().zip(other).map(|(a, b)| a * b).sum();
        all.insert(id_at(row, 0)?.unwrap_or_default(), f64::from(cosine));
    }
    Ok(all)
}

/// The files' sizes and dates: a set that was refused isn't read again until one of them changes.
fn stamp(dir: &Path) -> Vec<Option<(u64, SystemTime)>> {
    let files = std::fs::read_dir(dir).into_iter().flatten().flatten();
    files
        .map(|file| {
            let data = file.metadata().ok()?;
            Some((data.len(), data.modified().ok()?))
        })
        .collect()
}

/// The reading model at work: how far it is, and the query model for search.
pub struct Reader {
    dir: PathBuf,
    now: Mutex<Reading>,
    query: Mutex<Option<Specter>>,
}

impl Reader {
    /// `dir`: where the model files are.
    pub fn new(dir: PathBuf) -> Self {
        let model = specter::installed(&dir);
        Self {
            dir,
            now: Mutex::new(Reading {
                model,
                ..Reading::default()
            }),
            query: Mutex::new(None),
        }
    }

    pub fn now(&self) -> Reading {
        *locked(&self.now)
    }

    /// The model whose fingerprints are compared, unless its files are missing.
    pub fn model(&self) -> Option<&'static str> {
        self.now().model.then(specter::model)
    }

    /// What you search for, read. `None`: the query model isn't there, or not yet.
    pub fn query(&self, text: &str) -> Option<Vec<f32>> {
        let mut query = locked(&self.query);
        query.as_mut()?.fingerprint(text).ok()
    }

    /// Waits a moment for a paper that's still to be read, as right after its save.
    pub fn wait_for(&self, vault: &Shared, paper: Uuid) {
        let until = Instant::now() + WAIT;
        while let Some(model) = self.model()
            && Instant::now() < until
            && with(vault, |v| Ok(fingerprint(&v.conn, paper, model)?.is_none())).unwrap_or(false)
        {
            sleep(Duration::from_millis(25));
        }
    }

    /// Reads for as long as the app runs, on a thread of its own. `woken`: something changed.
    /// `tell`: hears how far it is, as the interface does.
    pub fn run(&self, vault: &Shared, woken: Receiver<()>, tell: impl Fn(Reading)) {
        let (mut model, mut refused) = (None, None);
        loop {
            while woken.try_recv().is_ok() {}
            if model.is_none() {
                model = self.load(&mut refused, &tell);
            }
            if let Some(model) = &mut model {
                self.papers(model, vault, &woken, &tell);
            }
            let wait = if model.is_some() { SETTLE } else { RETRY };
            match woken.recv_timeout(wait) {
                Ok(()) => continue,
                Err(RecvTimeoutError::Disconnected) => return,
                Err(RecvTimeoutError::Timeout) => {}
            }
            let Some(reads) = &mut model else {
                continue;
            };
            let (rest, _) =
                with(vault, |v| v.unread(THE_REST, specter::model())).unwrap_or_default();
            let mut changed = false;
            for text in rest {
                changed = woken.try_recv().is_ok();
                if changed || read(reads, vault, &text).is_err() {
                    break;
                }
            }
            if !changed && !Self::rest(&mut model, vault, &woken) {
                return;
            }
        }
    }

    /// Waits until something changes. After a quiet while `model` goes, until there's something for
    /// it to read. `false`: the app closes.
    fn rest(model: &mut Option<Specter>, vault: &Shared, woken: &Receiver<()>) -> bool {
        match woken.recv_timeout(IDLE) {
            Err(RecvTimeoutError::Timeout) => *model = None,
            woken => return woken.is_ok(),
        }
        let any = |sql| {
            with(vault, |v| {
                Ok(!v.unread(sql, specter::model())?.0.is_empty())
            })
        };
        while woken.recv().is_ok() {
            if any(PAPERS).unwrap_or(false) || any(THE_REST).unwrap_or(false) {
                return true;
            }
        }
        false
    }

    /// Loads the model that reads papers, and the query model the first time, if their files are
    /// there and right, and says so when that changed.
    fn load(
        &self,
        refused: &mut Option<Vec<Option<(u64, SystemTime)>>>,
        tell: &impl Fn(Reading),
    ) -> Option<Specter> {
        let files = stamp(&self.dir);
        if refused.as_ref() == Some(&files) {
            return None;
        }
        let load = || -> Result<Specter> {
            let model = Specter::load(&self.dir, PROXIMITY)?;
            if locked(&self.query).is_none() {
                *locked(&self.query) = Some(Specter::load(&self.dir, QUERY)?);
            }
            Ok(model)
        };
        let model = specter::installed(&self.dir)
            .then(load)
            .and_then(Result::ok);
        *refused = model.is_none().then_some(files);
        let found = Reading {
            model: model.is_some(),
            ..self.now()
        };
        if found != self.now() {
            self.say(found, tell);
        }
        model
    }

    /// Reads the papers that are new or changed, starting over when something changes meanwhile:
    /// the paper you've just saved goes first.
    fn papers(
        &self,
        model: &mut Specter,
        vault: &Shared,
        woken: &Receiver<()>,
        tell: &impl Fn(Reading),
    ) {
        let mut said: Option<Instant> = None;
        while let Ok((unread, total)) = with(vault, |v| v.unread(PAPERS, specter::model())) {
            let mut now = Reading {
                model: true,
                read: (total - unread.len()) as u32,
                total: total as u32,
            };
            if unread.is_empty() {
                match said {
                    Some(_) => self.say(now, tell),
                    None => *locked(&self.now) = now,
                }
                return;
            }
            for text in unread {
                if said.is_none_or(|at| at.elapsed() >= SAY) {
                    self.say(now, tell);
                    said = Some(Instant::now());
                }
                if read(model, vault, &text).is_err() {
                    return; // until something changes: the same text would only fail again
                }
                now.read += 1;
                if woken.try_recv().is_ok() {
                    break;
                }
            }
        }
    }

    fn say(&self, now: Reading, tell: &impl Fn(Reading)) {
        *locked(&self.now) = now;
        tell(now);
    }
}

/// Reads one text, without holding the vault meanwhile, and keeps what the model made of it.
fn read(model: &mut Specter, vault: &Shared, text: &Unread) -> Result<()> {
    let vector = model.fingerprint(&text.text)?;
    with(vault, |v| {
        v.keep(text.node, specter::model(), &text.hash, &vector)
    })
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc;

    use serde_json::json;

    use super::*;
    use crate::{findings::BlockKind, oplog::Kind};

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn paper(vault: &mut Vault, title: &str, text: &str) -> Uuid {
        let fields = json!({ "title": title, "abstract": text });
        vault
            .create(Kind::Paper, fields.as_object().unwrap().clone())
            .unwrap()
    }

    #[test]
    fn a_text_is_read_when_it_is_new_and_when_it_changed() {
        let mut vault = vault();
        let texts = |vault: &Vault, sql| -> Vec<String> {
            vault
                .unread(sql, "m")
                .unwrap()
                .0
                .into_iter()
                .map(|u| u.text)
                .collect()
        };
        let read_all = |vault: &Vault, sql| {
            for u in vault.unread(sql, "m").unwrap().0 {
                vault.keep(u.node, "m", &u.hash, &[1.0]).unwrap();
            }
        };
        let old = paper(&mut vault, "Old", "First.");
        paper(&mut vault, "New", "");
        assert_eq!(texts(&vault, PAPERS), ["New[SEP]", "Old[SEP]First."]);
        read_all(&vault, PAPERS);
        assert!(texts(&vault, PAPERS).is_empty());
        vault
            .set_field(Kind::Paper, old, "year", json!(2020))
            .unwrap();
        assert!(texts(&vault, PAPERS).is_empty());
        vault
            .set_field(Kind::Paper, old, "abstract", json!("Second."))
            .unwrap();
        assert_eq!(texts(&vault, PAPERS), ["Old[SEP]Second."]);
        // Another model has read nothing.
        assert_eq!(vault.unread(PAPERS, "other").unwrap().0.len(), 2);

        // A finding reads as docs/08 § 1 has it, whatever order its blocks are in.
        let finding = vault.create_finding(old, None, "Result", "Mine").unwrap();
        let note = vault.add_block(finding.id, BlockKind::Note, None, None, "A note");
        vault
            .create_finding(old, Some(finding.id), "", " \n")
            .unwrap();
        vault.create_lead("A claim", None).unwrap();
        let mut rest = texts(&vault, THE_REST);
        rest.sort();
        assert_eq!(rest, ["A claim", "Result[SEP]Mine A note"]);
        read_all(&vault, THE_REST);
        vault.delete_block(note.unwrap().id).unwrap();
        assert_eq!(texts(&vault, THE_REST), ["Result[SEP]Mine"]);
        vault.delete(Kind::Paper, old).unwrap();
        assert!(texts(&vault, THE_REST).is_empty());
    }

    #[test]
    fn without_its_files_nothing_is_read_and_nothing_waits() {
        let reader = Reader::new(std::env::temp_dir().join("biovault-no-models"));
        let mut vault = vault();
        let id = paper(&mut vault, "Unread", "");
        let vault: Shared = Mutex::new(Ok(vault));
        assert_eq!((reader.model(), reader.query("sleep")), (None, None));
        let at = Instant::now();
        reader.wait_for(&vault, id);
        assert!(at.elapsed() < WAIT / 2);
    }

    #[test]
    #[ignore = "needs the exported models in models/ (run ml/src/export_specter2.py)"]
    fn the_real_models_are_let_go_until_something_is_unread() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../models");
        let mut model = Some(Specter::load(&dir, PROXIMITY).unwrap());
        let vault: Shared = Mutex::new(Ok(vault()));
        let (wake, woken) = mpsc::channel();
        // Something changed meanwhile: it stays.
        wake.send(()).unwrap();
        assert!(Reader::rest(&mut model, &vault, &woken) && model.is_some());
        std::thread::scope(|scope| {
            let (model, vault) = (&mut model, &vault);
            let resting = scope.spawn(move || Reader::rest(model, vault, &woken));
            sleep(IDLE + Duration::from_millis(300));
            wake.send(()).unwrap(); // a change with nothing to read
            sleep(Duration::from_millis(300));
            assert!(!resting.is_finished());
            paper(locked(vault).as_mut().unwrap(), "New", "");
            wake.send(()).unwrap();
            assert!(resting.join().unwrap());
        });
        assert!(model.is_none());
    }

    #[test]
    #[ignore = "needs the exported models in models/ (run ml/src/export_specter2.py)"]
    fn the_real_models_read_a_vault_and_what_you_save_meanwhile() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../models");
        let mut vault = vault();
        let sore = paper(
            &mut vault,
            "Cold-water immersion and delayed onset muscle soreness",
            "Cold water after exercise lowered soreness at 24 and 48 hours.",
        );
        paper(
            &mut vault,
            "Income tax reform in postwar Britain",
            "A history of fiscal policy.",
        );
        let lead = vault.create_lead("Ice baths ease sore muscles after training", None);
        let lead = lead.unwrap().id;
        let (vault, reader) = (Mutex::new(Ok(vault)), Reader::new(dir));
        assert!(reader.now().model);
        let told = Mutex::new(Vec::new());
        let (wake, woken) = mpsc::channel();
        let change = |f: &dyn Fn(&mut Vault) -> Uuid| f(locked(&vault).as_mut().unwrap());
        let has = |id| {
            with(&vault, |v| fingerprint(&v.conn, id, specter::model()))
                .unwrap()
                .is_some()
        };
        std::thread::scope(|scope| {
            let (reader, vault, told) = (&reader, &vault, &told);
            scope.spawn(move || reader.run(vault, woken, |now| locked(told).push(now)));
            let until = |done: &dyn Fn() -> bool| {
                let limit = Instant::now() + Duration::from_secs(60);
                while !done() {
                    assert!(Instant::now() < limit, "still reading");
                    sleep(Duration::from_millis(20));
                }
            };
            until(&|| has(lead));
            let read = Reading {
                model: true,
                read: 2,
                total: 2,
            };
            assert_eq!(reader.now(), read);
            let started = Reading { read: 0, ..read };
            let steps = locked(told).clone();
            assert_eq!((steps.first(), steps.last()), (Some(&started), Some(&read)));

            // Saved while it rests: Related has it in time.
            let new =
                change(&|v| paper(v, "Massage and muscle soreness after exercise", "It eased."));
            wake.send(()).unwrap();
            let at = Instant::now();
            reader.wait_for(vault, new);
            assert!(has(new) && at.elapsed() < WAIT);
            until(&|| {
                reader.now()
                    == Reading {
                        model: true,
                        read: 3,
                        total: 3,
                    }
            });

            // After a quiet while its model is gone (D227), and back in time for what you save next.
            sleep(SETTLE + IDLE + Duration::from_millis(500));
            let rested = change(&|v| {
                paper(
                    v,
                    "Monetary policy in interwar France",
                    "Gold and exchange rates.",
                )
            });
            wake.send(()).unwrap();
            let at = Instant::now();
            reader.wait_for(vault, rested);
            println!("read {:?} after a rest", at.elapsed());
            assert!(has(rested) && at.elapsed() < WAIT);

            let query = reader.query("muscle recovery").unwrap();
            let near = with(vault, |v| cosines(&v.conn, specter::model(), &query)).unwrap();
            let mut order: Vec<_> = near.iter().collect();
            order.sort_by(|a, b| b.1.total_cmp(a.1));
            println!("{:.3?}", order.iter().map(|(_, c)| **c).collect::<Vec<_>>());
            assert!(near[&sore] > 0.76 && *order[3].1 < 0.76, "{order:?}");
            drop(wake); // the app closes
        });
    }
}
