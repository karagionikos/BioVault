//! Leads (F-08, D27, D206–D209): a claim you heard, kept until you find its paper. A lead names the
//! link that resolved it, and is resolved while that link shows: deleting the link, or either end of
//! it, opens the lead again, and bringing it back resolves it again, with nothing written to the
//! lead. Re-open is the one thing that sets a lead open by itself.

use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use serde_json::json;
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result, attachments,
    db::id_at,
    links::{self, Link, NodeKind, NodeRef},
    oplog::{Hlc, Kind},
    vault::{Vault, Writer},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum LeadState {
    Open,
    Resolved,
}

/// A lead (F-08, D27): a claim you heard, kept until you find its paper.
#[derive(Clone, Debug, PartialEq, Serialize, Type)]
pub struct Lead {
    pub id: Uuid,
    pub text: String,
    /// The op that last wrote the claim, sent back with an edit of it (docs/05, D214).
    pub text_version: String,
    pub state: LeadState,
    /// When you noted it (Unix ms, from its creation stamp).
    pub noted_at: f64,
    pub resolved_at: Nullable<f64>,
    /// The link that resolved it: how, and by what (D208). `null`: open, or that link is gone.
    pub resolved_by: Nullable<Link>,
    pub attachments: u32,
    pub deleted: bool,
}

/// A lead as stored, live or in Trash.
pub(crate) struct Stored {
    id: Uuid,
    pub text: String,
    text_version: String,
    /// `status` as written: `resolved` counts only while its link shows (`resolver`).
    resolved: bool,
    link: Option<Uuid>,
    created_at: Hlc,
    pub deleted: bool,
}

pub(crate) fn stored(conn: &Connection, id: Uuid) -> Result<Option<Stored>> {
    let mut stmt = conn.prepare_cached(
        "SELECT text, status = 'resolved', resolved_link_id, created_at, deleted_at IS NOT NULL, (
             SELECT max(o.id) FROM op_log o
             WHERE o.entity = lead.id AND (o.action = 'create' OR o.field = 'text')
         )
         FROM lead WHERE id = ?1",
    )?;
    let lead = stmt.query_row([id.to_string()], |row| {
        Ok(Stored {
            id,
            text: row.get(0)?,
            resolved: row.get(1)?,
            link: id_at(row, 2)?,
            created_at: row.get(3)?,
            deleted: row.get(4)?,
            text_version: row.get(5)?,
        })
    });
    Ok(lead.optional()?)
}

/// The link that resolves the lead now: it's out of Trash, and so is what it joins the lead to.
pub(crate) fn resolver(conn: &Connection, lead: &Stored) -> Result<Option<links::Stored>> {
    let Some(id) = lead.link.filter(|_| lead.resolved) else {
        return Ok(None);
    };
    let Some(link) = links::stored(conn, id)?.filter(|l| !l.deleted) else {
        return Ok(None);
    };
    let other = match link.from.id == lead.id {
        true => link.to,
        false => link.from,
    };
    Ok(links::shows(conn, other)?.then_some(link))
}

pub(crate) fn state(resolver: Option<Uuid>) -> LeadState {
    match resolver {
        Some(_) => LeadState::Resolved,
        None => LeadState::Open,
    }
}

/// Resolves the open lead that this new link joins to a paper or a finding, if it does.
pub(crate) fn resolve(w: &mut Writer, link: Uuid) -> Result<Option<Uuid>> {
    let Some(made) = links::stored(&w.tx, link)? else {
        return Ok(None);
    };
    let lead = match (made.from.kind, made.to.kind) {
        (NodeKind::Lead, NodeKind::Lead) => return Ok(None),
        (NodeKind::Lead, _) => made.from.id,
        (_, NodeKind::Lead) => made.to.id,
        _ => return Ok(None),
    };
    let now = stored(&w.tx, lead)?.ok_or(GONE)?;
    if resolver(&w.tx, &now)?.is_some() {
        return Ok(None);
    }
    w.set_field(Kind::Lead, lead, "status", json!("resolved"))?;
    let at = json!(made.created_at.to_string());
    w.set_field(Kind::Lead, lead, "resolved_at", at)?;
    w.set_field(Kind::Lead, lead, "resolved_link_id", json!(link))?;
    Ok(Some(lead))
}

const GONE: &str = "That lead isn't there any more.";

/// A claim by F-08's rules: trimmed, 1 to 1,000 characters.
fn claim(text: &str) -> Result<&str> {
    match links::words(text)? {
        "" => Err("A lead needs its claim.".into()),
        text => Ok(text),
    }
}

fn whole(conn: &Connection, lead: Stored) -> Result<Lead> {
    let by = resolver(conn, &lead)?;
    Ok(Lead {
        id: lead.id,
        text: lead.text,
        text_version: lead.text_version,
        state: state(by.as_ref().map(|link| link.id)),
        noted_at: lead.created_at.ms as f64,
        resolved_at: by.as_ref().map(|link| link.created_at.ms as f64),
        resolved_by: match by {
            Some(link) => links::link(conn, link.id)?,
            None => None,
        },
        attachments: attachments::of(conn, lead.id)?.len() as u32,
        deleted: lead.deleted,
    })
}

impl Vault {
    /// Every open lead (F-08), newest noted first.
    pub fn leads(&self) -> Result<Vec<Lead>> {
        let mut stmt = self.conn.prepare_cached(
            "SELECT id FROM lead WHERE deleted_at IS NULL ORDER BY created_at DESC",
        )?;
        let ids = stmt.query_map([], |row| id_at(row, 0))?;
        let mut open = Vec::new();
        for id in ids {
            let lead = stored(&self.conn, id?.unwrap_or_default())?.ok_or(GONE)?;
            if resolver(&self.conn, &lead)?.is_none() {
                open.push(whole(&self.conn, lead)?);
            }
        }
        Ok(open)
    }

    /// One lead, open or resolved. One in Trash is still answered: `deleted`.
    pub fn lead(&self, id: Uuid) -> Result<Lead> {
        whole(&self.conn, stored(&self.conn, id)?.ok_or(GONE)?)
    }

    /// A new lead with its claim's first words. `url`: the link it started from (D209), kept as
    /// its first attachment.
    pub fn create_lead(&mut self, text: &str, url: Option<&str>) -> Result<Lead> {
        let id = self.transact(|w| {
            let id = w.create(Kind::Lead, json!({ "text": claim(text)? }))?;
            if let Some(url) = url {
                let owner = NodeRef {
                    kind: NodeKind::Lead,
                    id,
                };
                attachments::add_link(w, owner, url, false)?;
            }
            Ok(id)
        })?;
        self.lead(id)
    }

    /// The claim. `base` is the version the edit started from, so two devices' edits are both kept
    /// (docs/05); the answer carries the new one, which the next save of the same edit starts from.
    pub fn set_lead_text(&mut self, id: Uuid, text: &str, base: &str) -> Result<Lead> {
        let base = base.parse()?;
        self.transact(|w| w.set_words(Kind::Lead, id, "text", claim(text)?, Some(base)))?;
        self.lead(id)
    }

    /// Open again (D208). It keeps its links, and the one that resolved it, for Undo.
    pub fn reopen_lead(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| w.set_words(Kind::Lead, id, "status", "open", None))
    }

    /// Re-open's Undo: resolved again, by the link and at the time it had.
    pub fn undo_reopen(&mut self, id: Uuid) -> Result<()> {
        self.transact(|w| {
            let lead = stored(&w.tx, id)?.ok_or(GONE)?;
            match lead.link {
                Some(_) => w.set_words(Kind::Lead, id, "status", "resolved", None),
                None => Err("Nothing has resolved this lead.".into()),
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::links::LinkType;
    use crate::oplog::base_of;

    fn node(kind: NodeKind, id: Uuid) -> NodeRef {
        NodeRef { kind, id }
    }

    /// A vault with a paper, its finding and an open lead.
    fn vault() -> (Vault, NodeRef, NodeRef, NodeRef) {
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let paper = vault.create(Kind::Paper, Default::default()).unwrap();
        let finding = vault.create_finding(paper, None, "", "Small").unwrap().id;
        let lead = vault.create_lead(" Early beats high. ", None).unwrap();
        assert_eq!(lead.text, "Early beats high.");
        assert_eq!((lead.state, lead.resolved_by), (LeadState::Open, None));
        let lead = node(NodeKind::Lead, lead.id);
        let paper = node(NodeKind::Paper, paper);
        (vault, paper, node(NodeKind::Finding, finding), lead)
    }

    /// The link that resolves it, if it's resolved.
    fn by(vault: &Vault, lead: NodeRef) -> Option<Uuid> {
        let shown = vault.lead(lead.id).unwrap();
        let by = shown.resolved_by.map(|link| link.id);
        let open = vault.leads().unwrap().iter().any(|l| l.id == lead.id);
        assert_eq!(shown.state, state(by));
        assert_eq!(shown.resolved_at.is_some(), by.is_some());
        assert_eq!(open, by.is_none() && !shown.deleted);
        by
    }

    #[test]
    fn a_paper_or_a_finding_resolves_it_from_either_end_and_with_any_type() {
        for (from_lead, to_finding, kind) in [
            (false, false, LinkType::Supports),
            (true, false, LinkType::Extends),
            (false, true, LinkType::Contradicts),
            (true, true, LinkType::Related),
        ] {
            let (mut vault, paper, finding, lead) = vault();
            let other = if to_finding { finding } else { paper };
            let (from, to) = if from_lead {
                (lead, other)
            } else {
                (other, lead)
            };
            let made = vault.create_link(from, to, kind, "").unwrap();
            assert_eq!(made.resolved, Some(lead.id));
            assert_eq!(by(&vault, lead), Some(made.link.id));
            let ends = [made.link.from, made.link.to];
            let end = ends.iter().find(|e| e.kind == NodeKind::Lead).unwrap();
            assert_eq!(end.lead, Some(LeadState::Resolved));
            assert_eq!(end.resolved_by, Some(made.link.id));
        }
        let (mut vault, _, _, lead) = vault();
        let other = vault.create_lead("Another", None).unwrap().id;
        let other = node(NodeKind::Lead, other);
        let made = vault.create_link(lead, other, LinkType::Related, "");
        assert_eq!(made.unwrap().resolved, None);
        assert_eq!((by(&vault, lead), by(&vault, other)), (None, None));
    }

    #[test]
    fn it_opens_again_with_its_link_and_resolves_again_when_the_link_is_back() {
        let (mut vault, paper, finding, lead) = vault();
        let first = vault.create_link(finding, lead, LinkType::Supports, "");
        let first = first.unwrap().link.id;
        // A link added to a resolved lead changes nothing.
        let second = vault.create_link(paper, lead, LinkType::Related, "");
        let second = second.unwrap();
        assert_eq!(second.resolved, None);
        assert_eq!(by(&vault, lead), Some(first));
        let when = vault.lead(lead.id).unwrap().resolved_at;

        vault.delete(Kind::Link, second.link.id).unwrap();
        assert_eq!(
            by(&vault, lead),
            Some(first),
            "not the one that resolved it"
        );
        vault.delete(Kind::Link, first).unwrap();
        assert_eq!(by(&vault, lead), None);
        vault.restore_link(first).unwrap();
        assert_eq!(by(&vault, lead), Some(first));
        assert_eq!(vault.lead(lead.id).unwrap().resolved_at, when);
        // The link goes to Trash with what it joins (D53).
        for (kind, id) in [(Kind::Finding, finding.id), (Kind::Paper, paper.id)] {
            vault.delete(kind, id).unwrap();
            assert_eq!(by(&vault, lead), None);
            vault.restore(kind, id).unwrap();
            assert_eq!(by(&vault, lead), Some(first));
        }
        // Opened by its link's delete, another link resolves it, and Undo doesn't take it back.
        vault.delete(Kind::Link, first).unwrap();
        let third = vault
            .create_link(paper, lead, LinkType::Extends, "")
            .unwrap();
        assert_eq!(third.resolved, Some(lead.id));
        vault.restore_link(first).unwrap();
        assert_eq!(by(&vault, lead), Some(third.link.id));
    }

    #[test]
    fn re_open_keeps_its_links_and_undo_resolves_it_as_it_was() {
        let (mut vault, paper, _, lead) = vault();
        assert!(vault.undo_reopen(lead.id).is_err());
        let link = vault.create_link(paper, lead, LinkType::Supports, "");
        let link = link.unwrap().link.id;
        let was = vault.lead(lead.id).unwrap();
        vault.reopen_lead(lead.id).unwrap();
        assert_eq!(by(&vault, lead), None);
        assert_eq!(vault.links(lead).unwrap().len(), 1);
        // Its link coming back from Trash doesn't resolve what you opened yourself.
        vault.delete(Kind::Link, link).unwrap();
        vault.restore_link(link).unwrap();
        assert_eq!(by(&vault, lead), None);
        vault.undo_reopen(lead.id).unwrap();
        assert_eq!(vault.lead(lead.id).unwrap(), was);
    }

    #[test]
    fn a_claims_edit_carries_the_version_it_started_from() {
        let (mut vault, paper, _, lead) = vault();
        let first = vault.lead(lead.id).unwrap().text_version;
        let second = vault.set_lead_text(lead.id, "Second", &first).unwrap();
        let second = second.text_version;
        assert!(second > first);
        assert_eq!(base_of(&vault.conn, &second), Some(first.clone()));
        // Resolving it, or saving the same words again, isn't an edit.
        vault
            .create_link(paper, lead, LinkType::Supports, "")
            .unwrap();
        let again = vault.set_lead_text(lead.id, " Second ", &second).unwrap();
        assert_eq!(again.state, LeadState::Resolved);
        assert_eq!(again.text_version, second);
        // One that started before "Second" says so, which is how two edits are told apart (P2).
        let third = vault.set_lead_text(lead.id, "Third", &first).unwrap();
        assert_eq!(base_of(&vault.conn, &third.text_version), Some(first));
        assert!(vault.set_lead_text(lead.id, "x", "no version").is_err());
    }

    #[test]
    fn the_claim_is_never_empty_and_trash_keeps_its_state() {
        let (mut vault, paper, _, lead) = vault();
        let version = vault.lead(lead.id).unwrap().text_version;
        let long = "x".repeat(links::WORDS + 1);
        for text in ["", " \n", long.as_str()] {
            assert!(vault.create_lead(text, None).is_err());
            assert!(vault.set_lead_text(lead.id, text, &version).is_err());
        }
        assert_eq!(vault.leads().unwrap().len(), 1);
        let saved = vault.set_lead_text(lead.id, &long[1..], &version);
        assert_eq!(saved.unwrap(), vault.lead(lead.id).unwrap());
        assert_eq!(vault.lead(lead.id).unwrap().text, long[1..]);

        let link = vault.create_link(paper, lead, LinkType::Supports, "");
        let link = link.unwrap().link.id;
        vault.delete(Kind::Lead, lead.id).unwrap();
        let gone = vault.lead(lead.id).unwrap();
        assert!(gone.deleted && gone.state == LeadState::Resolved);
        assert!(vault.links(paper).unwrap().is_empty(), "with its links");
        vault.restore(Kind::Lead, lead.id).unwrap();
        assert_eq!(by(&vault, lead), Some(link));
        assert!(vault.lead(Uuid::now_v7()).is_err());
    }

    #[test]
    fn a_lead_starts_with_the_link_it_came_from() {
        let (mut vault, ..) = vault();
        let url = "https://www.reddit.com/r/sleep/1";
        let lead = vault.create_lead("Cherries help", Some(url)).unwrap();
        assert_eq!(lead.attachments, 1);
        let node = node(NodeKind::Lead, lead.id);
        let kept = vault.attachments(node).unwrap().remove(0);
        assert_eq!((kept.url.as_deref(), kept.found_via), (Some(url), false));
        // A link that isn't one leaves no lead behind.
        assert!(vault.create_lead("Cherries", Some("reddit")).is_err());
        assert_eq!(vault.leads().unwrap().len(), 2);
    }
}
