//! Attachments (F-08, D202): links and images kept with a paper, a finding or a lead. A link's page
//! is never fetched. An image is a file named by its content's SHA-256 (docs/03), in `attachments/`
//! beside the vault file; the database holds the hash.

use std::{
    collections::{HashMap, HashSet},
    fs,
    io::Write,
    path::{Path, PathBuf},
};

use rusqlite::{Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::json;
use sha2::{Digest, Sha256};
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result,
    db::id_at,
    links::{self, NodeKind, NodeRef},
    oplog::{Hlc, Kind},
    vault::{Vault, Writer},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum AttachmentKind {
    Link,
    Image,
}

/// A link or an image kept with a paper, a finding or a lead (F-08, D202).
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Attachment {
    pub id: Uuid,
    /// Whose it is: a paper's list holds its findings' too.
    pub owner: NodeRef,
    pub kind: AttachmentKind,
    /// A link's address.
    pub url: Nullable<String>,
    /// An image's file name.
    pub name: String,
    /// An image's type, "image/png".
    pub mime: String,
    /// An image's size in bytes.
    pub size: u32,
    /// In your words.
    pub caption: String,
    /// The op that last wrote the caption, sent back with an edit of it (docs/05, D214).
    pub caption_version: String,
    /// Where you found the paper (D202): it comes first, "Found via reddit.com".
    pub found_via: bool,
    pub added_at: f64,
}

/// The images BioVault keeps, by how the file starts.
fn image_type(data: &[u8]) -> Option<&'static str> {
    match data {
        [0x89, b'P', b'N', b'G', b'\r', b'\n', 0x1a, b'\n', ..] => Some("image/png"),
        [0xff, 0xd8, 0xff, ..] => Some("image/jpeg"),
        [b'G', b'I', b'F', b'8', b'7' | b'9', b'a', ..] => Some("image/gif"),
        [
            b'R',
            b'I',
            b'F',
            b'F',
            _,
            _,
            _,
            _,
            b'W',
            b'E',
            b'B',
            b'P',
            ..,
        ] => Some("image/webp"),
        _ => None,
    }
}

/// An image's file: its hash, and the extension an image viewer goes by.
pub(crate) fn file_name(hash: &str, mime: &str) -> Result<String> {
    let extension = match mime {
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        _ => return Err("That isn't a PNG, JPEG, WebP or GIF image.".into()),
    };
    Ok(format!("{hash}.{extension}"))
}

pub(crate) fn hash(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}

/// A web address's site without "www.", as the interface reads it. `None`: it isn't one.
pub(crate) fn site(url: &str) -> Option<String> {
    let (scheme, rest) = url.split_once("://")?;
    let web = ["http", "https"]
        .iter()
        .any(|s| scheme.eq_ignore_ascii_case(s));
    if !web || url.contains(char::is_whitespace) {
        return None;
    }
    let host = rest.split(['/', '?', '#', '\\']).next()?;
    let host = host.rsplit('@').next()?.split(':').next()?.to_lowercase();
    // A name with a dot inside it: "localhost" and "." aren't sites.
    let real = host.trim_matches('.').contains('.');
    let site = host.strip_prefix("www.").unwrap_or(&host);
    real.then(|| site.to_owned())
}

const COLUMNS: &str =
    "SELECT id, owner_kind, owner_ref, kind, url, name, mime, size, caption, found_via,
         created_at, (
             SELECT max(o.id) FROM op_log o
             WHERE o.entity = attachment.id AND (o.action = 'create' OR o.field = 'caption')
         ) FROM attachment";

/// `None`: a kind this version doesn't know (a PDF, P3).
fn read(row: &Row) -> rusqlite::Result<Option<Attachment>> {
    let kind = match row.get::<_, String>(3)?.as_str() {
        "url" => AttachmentKind::Link,
        "image" => AttachmentKind::Image,
        _ => return Ok(None),
    };
    let owner = NodeKind::from_key(&row.get::<_, String>(1)?).zip(id_at(row, 2)?);
    let Some((owner_kind, owner)) = owner else {
        return Ok(None);
    };
    Ok(Some(Attachment {
        id: id_at(row, 0)?.unwrap_or_default(),
        owner: NodeRef {
            kind: owner_kind,
            id: owner,
        },
        kind,
        url: row.get(4)?,
        name: row.get(5)?,
        mime: row.get(6)?,
        size: row.get(7)?,
        caption: row.get(8)?,
        found_via: row.get(9)?,
        added_at: row.get::<_, Hlc>(10)?.ms as f64,
        caption_version: row.get(11)?,
    }))
}

/// One attachment, removed or not.
fn attachment(conn: &Connection, id: Uuid) -> Result<Attachment> {
    let mut stmt = conn.prepare_cached(&format!("{COLUMNS} WHERE id = ?1"))?;
    let found = stmt.query_row([id.to_string()], read).optional()?.flatten();
    Ok(found.ok_or("That attachment isn't there any more.")?)
}

/// An image's hash: what its file is named by.
pub(crate) fn blob(conn: &Connection, id: Uuid) -> Result<String> {
    let mut stmt = conn.prepare_cached("SELECT blob_hash FROM attachment WHERE id = ?1")?;
    let hash: Option<String> = stmt.query_row([id.to_string()], |row| row.get(0))?;
    Ok(hash.unwrap_or_default())
}

/// What one node has itself: found via first, then newest first.
pub(crate) fn of(conn: &Connection, node: Uuid) -> Result<Vec<Attachment>> {
    let mut stmt = conn.prepare_cached(&format!(
        "{COLUMNS} WHERE owner_ref = ?1 AND deleted_at IS NULL ORDER BY found_via DESC, created_at DESC"
    ))?;
    let found = stmt.query_map([node.to_string()], read)?;
    Ok(found
        .filter_map(rusqlite::Result::transpose)
        .collect::<rusqlite::Result<_>>()?)
}

/// Each paper's found-via site ("reddit.com").
pub(crate) fn found_via(conn: &Connection) -> Result<HashMap<Uuid, String>> {
    let mut stmt = conn.prepare_cached(
        "SELECT owner_ref, url FROM attachment
         WHERE found_via = 1 AND owner_kind = 'paper' AND kind = 'url' AND deleted_at IS NULL
         ORDER BY created_at",
    )?;
    let links = stmt.query_map([], |row| {
        Ok((id_at(row, 0)?.unwrap_or_default(), row.get::<_, String>(1)?))
    })?;
    let mut sites = HashMap::new();
    for link in links {
        let (paper, url) = link?;
        if let Some(site) = site(&url) {
            sites.insert(paper, site);
        }
    }
    Ok(sites)
}

/// The same owner doesn't get the same link twice.
fn check_new(w: &Writer, owner: NodeRef, url: &str) -> Result<()> {
    let has = of(&w.tx, owner.id)?;
    match has.iter().any(|a| a.url.as_deref() == Some(url)) {
        true => Err("This link is already attached.".into()),
        false => Ok(()),
    }
}

pub(crate) fn add_link(w: &mut Writer, owner: NodeRef, url: &str, found_via: bool) -> Result<Uuid> {
    links::check_node(w, owner)?;
    let url = url.trim();
    if site(url).is_none() {
        return Err("That isn't a link. A link starts with http:// or https://.".into());
    }
    check_new(w, owner, url)?;
    w.create(
        Kind::Attachment,
        json!({"owner_kind": owner.kind.kind().table(), "owner_ref": owner.id, "kind": "url",
               "url": url, "found_via": found_via}),
    )
}

/// Writes the file and waits until it's on the disk, since the op that names it will be. Read-only:
/// your image viewer opens this file, and saving over it would leave its name wrong.
pub(crate) fn keep(file: &Path, data: &[u8]) -> Result<()> {
    if fs::read(file).is_ok_and(|kept| kept == data) {
        return Ok(());
    }
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir)?;
    }
    // A damaged copy goes first: it's read-only.
    let _ = fs::remove_file(file);
    let mut out = fs::File::create(file)?;
    if let Err(e) = out.write_all(data).and_then(|()| out.sync_all()) {
        // Half a file on a full disk helps nobody, and the purge wouldn't know it.
        drop(out);
        let _ = fs::remove_file(file);
        return Err(e.into());
    }
    let mut rights = out.metadata()?.permissions();
    rights.set_readonly(true);
    Ok(fs::set_permissions(file, rights)?)
}

impl Vault {
    /// A paper's attachments (its own and its findings') or a lead's: found via first, then newest
    /// first.
    pub fn attachments(&self, node: NodeRef) -> Result<Vec<Attachment>> {
        let mut found = Vec::new();
        for id in links::nodes_of(&self.conn, node)? {
            found.extend(of(&self.conn, id)?);
        }
        found.sort_by(|a, b| {
            let by = |a: &Attachment| (a.found_via, a.added_at);
            by(b)
                .partial_cmp(&by(a))
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        Ok(found)
    }

    pub fn attachment(&self, id: Uuid) -> Result<Attachment> {
        attachment(&self.conn, id)
    }

    /// Keeps a link; nothing is fetched from its page (D65). Its refusals are the words to show.
    pub fn attach_link(
        &mut self,
        owner: NodeRef,
        url: &str,
        found_via: bool,
    ) -> Result<Attachment> {
        self.transact(|w| {
            let id = add_link(w, owner, url, found_via)?;
            attachment(&w.tx, id)
        })
    }

    /// Keeps an image: a PNG, JPEG, WebP or GIF by its content, whatever its name says. `None`: it
    /// isn't one.
    pub fn attach_image(
        &mut self,
        owner: NodeRef,
        name: &str,
        data: &[u8],
    ) -> Result<Option<Attachment>> {
        let Some(mime) = image_type(data) else {
            return Ok(None);
        };
        let size = u32::try_from(data.len())?;
        let hash = hash(data);
        let file = self.files.join(file_name(&hash, mime)?);
        let new = !file.exists();
        let done = self.transact(|w| {
            links::check_node(w, owner)?;
            keep(&file, data)?;
            let id = w.create(
                Kind::Attachment,
                json!({"owner_kind": owner.kind.kind().table(), "owner_ref": owner.id,
                       "kind": "image", "blob_hash": hash, "name": name.trim(), "mime": mime,
                       "size": size}),
            )?;
            attachment(&w.tx, id).map(Some)
        });
        if done.is_err() && new {
            let _ = fs::remove_file(&file);
        }
        done
    }

    /// An attached image's file and what's in it; refused when it's missing or damaged.
    pub fn image(&self, id: Uuid) -> Result<(PathBuf, Vec<u8>)> {
        let mime = attachment(&self.conn, id)?.mime;
        let kept = blob(&self.conn, id)?;
        let file = self.files.join(file_name(&kept, &mime)?);
        let data = fs::read(&file)?;
        match hash(&data) == kept {
            true => Ok((file, data)),
            false => Err("That image is damaged.".into()),
        }
    }

    /// An attachment's caption; empty clears it. `base` as `set_link_note`'s.
    pub fn set_caption(&mut self, id: Uuid, caption: &str, base: &str) -> Result<()> {
        let base = base.parse()?;
        self.transact(|w| {
            w.set_words(
                Kind::Attachment,
                id,
                "caption",
                links::words(caption)?,
                Some(base),
            )
        })
    }

    /// Removing's Undo. The row and its file are still there: a removal is a delete op, like any
    /// other, and only the purge 30 days later (docs/05, step 1.8) takes them away.
    pub fn restore_attachment(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| {
            let gone = attachment(&w.tx, id)?;
            if let Some(url) = &gone.url {
                check_new(w, gone.owner, url)?;
            }
            w.restore(Kind::Attachment, id)
        })
    }
}

/// The images an import copies, by their hashes: kept in `local`, since a cut-off import isn't in the
/// log.
pub(crate) const IMPORTING: &str = "importing";

/// Takes away the image files that no attachment names any more. Only those this vault's own log or
/// its last import once named: the folder may hold another vault's, whose file you moved away.
pub(crate) fn sweep(conn: &Connection, files: &Path) -> Result<()> {
    let hashes = |sql: &str| -> Result<HashSet<String>> {
        let mut stmt = conn.prepare(sql)?;
        let hashes = stmt.query_map([], |row| row.get(0))?;
        Ok(hashes.collect::<rusqlite::Result<_>>()?)
    };
    let Ok(folder) = fs::read_dir(files) else {
        return Ok(()); // no image yet
    };
    let mut left: Vec<PathBuf> = folder.flatten().map(|entry| entry.path()).collect();
    let named = |set: &HashSet<String>, file: &Path| {
        let stem = file.file_stem().and_then(|stem| stem.to_str());
        stem.is_some_and(|stem| set.contains(stem))
    };
    let kept = hashes("SELECT DISTINCT blob_hash FROM attachment WHERE blob_hash IS NOT NULL")?;
    left.retain(|file| !named(&kept, file));
    if left.is_empty() {
        return Ok(());
    }
    let ours = hashes(&format!(
        "SELECT value ->> 'blob_hash' FROM op_log
             WHERE kind = 'attachment' AND action = 'create' AND value ->> 'blob_hash' IS NOT NULL
             UNION SELECT image.value FROM local, json_each(local.value) image
             WHERE local.key = '{IMPORTING}'"
    ))?;
    for file in left.iter().filter(|file| named(&ours, file)) {
        // One that is open somewhere goes next time.
        let _ = fs::remove_file(file);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::oplog::base_of;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nan image";

    fn paper(vault: &mut Vault) -> NodeRef {
        NodeRef {
            kind: NodeKind::Paper,
            id: vault.create(Kind::Paper, Default::default()).unwrap(),
        }
    }

    #[test]
    fn links_are_checked_as_the_interface_does() {
        for (url, expected) in [
            ("https://www.reddit.com/r/sleep/1", Some("reddit.com")),
            ("HTTP://Example.org", Some("example.org")),
            ("https://me@example.org:8080?q=1", Some("example.org")),
            ("https://reddit", None),
            ("https://a b.org", None),
            ("https://", None),
            ("https://.", None),
            ("ftp://example.org", None),
            ("javascript:alert(1)//a.b", None),
            ("sleep foundation", None),
            ("example.org", None),
        ] {
            assert_eq!(site(url).as_deref(), expected, "{url}");
        }
    }

    #[test]
    fn an_image_that_couldnt_be_attached_leaves_no_file() {
        let dir = std::env::temp_dir().join(format!("biovault-test-{}", Uuid::now_v7()));
        fs::create_dir_all(&dir).unwrap();
        let mut vault = Vault::open(&dir.join("vault.db")).unwrap();
        let paper = paper(&mut vault);
        let refuse = "CREATE TRIGGER full BEFORE INSERT ON attachment
                      BEGIN SELECT RAISE(ABORT, 'full'); END";
        vault.conn.execute_batch(refuse).unwrap();
        assert!(vault.attach_image(paper, "x.png", PNG).is_err());
        let file = vault
            .files
            .join(file_name(&hash(PNG), "image/png").unwrap());
        assert!(!file.exists());
        // One that was there may be another vault's.
        fs::write(&file, PNG).unwrap();
        assert!(vault.attach_image(paper, "x.png", PNG).is_err());
        assert!(file.exists());
        drop(vault);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn found_via_comes_first_and_names_the_row() {
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let paper = paper(&mut vault);
        let finding = vault.create_finding(paper.id, None, "", "T").unwrap().id;
        let finding = NodeRef {
            kind: NodeKind::Finding,
            id: finding,
        };
        let found = vault.attach_link(paper, "https://www.reddit.com/a", true);
        let found = found.unwrap();
        let mut add = |owner, url: &str| vault.attach_link(owner, url, false);
        let a = add(paper, " https://a.org ").unwrap();
        assert_eq!(a.url.as_deref(), Some("https://a.org"));
        let b = add(finding, "https://a.org").unwrap(); // another owner
        let said = |refused: Result<Attachment>| refused.unwrap_err().to_string();
        assert_eq!(
            said(add(paper, "https://a.org")),
            "This link is already attached."
        );
        let not_one = "That isn't a link. A link starts with http:// or https://.";
        assert_eq!(said(add(paper, "a.org")), not_one);
        let nobody = NodeRef {
            id: Uuid::now_v7(),
            ..paper
        };
        assert!(add(nobody, "https://a.org").is_err());

        let shown = |vault: &Vault| -> Vec<Uuid> {
            let all = vault.attachments(paper).unwrap();
            all.iter().map(|a| a.id).collect()
        };
        let mut order = shown(&vault);
        assert_eq!(order.remove(0), found.id);
        order.sort();
        assert_eq!(order, [a.id, b.id]);
        let via = |vault: &Vault| vault.inbox().unwrap().remove(0).found_via;
        assert_eq!(via(&vault).as_deref(), Some("reddit.com"));

        // Removing and its Undo; not when the same link was added again meanwhile.
        vault.delete(Kind::Attachment, found.id).unwrap();
        assert_eq!((shown(&vault).len(), via(&vault)), (2, None));
        vault.restore_attachment(found.id).unwrap();
        assert_eq!(shown(&vault)[0], found.id);
        vault.delete(Kind::Attachment, a.id).unwrap();
        vault.attach_link(paper, "https://a.org", false).unwrap();
        assert!(vault.restore_attachment(a.id).is_err());

        // An edit of its caption carries the version it started from.
        let first = b.caption_version;
        vault.set_caption(b.id, " Mine ", &first).unwrap();
        let mine = vault.attachment(b.id).unwrap();
        assert_eq!(mine.caption, "Mine");
        assert!(mine.caption_version > first);
        assert_eq!(
            base_of(&vault.conn, &mine.caption_version),
            Some(first.clone())
        );
        vault.set_caption(b.id, "Later", &first).unwrap();
        let later = vault.attachment(b.id).unwrap().caption_version;
        assert_eq!(base_of(&vault.conn, &later), Some(first.clone()));
        assert!(vault.set_caption(b.id, "x", "no version").is_err());
        assert!(
            vault
                .set_caption(b.id, &"x".repeat(links::WORDS + 1), &first)
                .is_err()
        );
        // A finding in Trash takes its attachments with it.
        vault.delete(Kind::Finding, finding.id).unwrap();
        assert!(!shown(&vault).contains(&b.id));
    }

    #[test]
    fn an_image_is_kept_by_its_content_and_a_damaged_one_is_refused() {
        let dir = std::env::temp_dir().join(format!("biovault-test-{}", Uuid::now_v7()));
        fs::create_dir(&dir).unwrap();
        let mut vault = Vault::open(&dir.join("vault.db")).unwrap();
        let paper = paper(&mut vault);
        for (data, mime) in [
            (PNG, "image/png"),
            (b"\xff\xd8\xff\xe0", "image/jpeg"),
            (b"GIF89a..", "image/gif"),
            (b"RIFF\x04\0\0\0WEBPVP8 ", "image/webp"),
        ] {
            let kept = vault.attach_image(paper, "photo.txt", data).unwrap();
            let kept = kept.unwrap();
            assert_eq!((kept.mime.as_str(), kept.size), (mime, data.len() as u32));
            assert_eq!(vault.image(kept.id).unwrap().1, data);
        }
        for other in [&b""[..], b"%PDF-1.7", b"RIFF\x04\0\0\0WAVE", b"<svg>"] {
            let refused = vault.attach_image(paper, "x.png", other).unwrap();
            assert!(refused.is_none());
        }
        assert_eq!(vault.attachments(paper).unwrap().len(), 4);

        // The same image twice is one file, still there while a removal can be undone.
        let again = vault.attach_image(paper, "again.png", PNG).unwrap();
        let again = again.unwrap();
        assert_eq!(fs::read_dir(dir.join("attachments")).unwrap().count(), 4);
        let (file, _) = vault.image(again.id).unwrap();
        assert!(file.to_str().unwrap().ends_with(".png"));
        vault.delete(Kind::Attachment, again.id).unwrap();
        vault.restore_attachment(again.id).unwrap();
        assert!(vault.image(again.id).is_ok());

        // Your image viewer can't save over it. Damaged some other way, it's refused, and adding
        // the image again mends it.
        assert!(fs::write(&file, b"other").is_err());
        fs::remove_file(&file).unwrap();
        assert!(vault.image(again.id).is_err(), "missing");
        fs::write(&file, b"\x89PNG\r\n\x1a\nbroken").unwrap();
        assert!(vault.image(again.id).is_err(), "damaged");
        vault.attach_image(paper, "once more.png", PNG).unwrap();
        assert_eq!(vault.image(again.id).unwrap().1, PNG);
        drop(vault);
        fs::remove_dir_all(dir).unwrap();
    }
}
