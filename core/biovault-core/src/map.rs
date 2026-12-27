//! The map (F-12, docs/07): everything it draws in one answer, and where each dot sits (D73).

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result,
    db::id_at,
    findings::BlockKind,
    leads::LeadState,
    links::{self, LinkType, NodeKind, NodeRef},
    oplog::Kind,
    papers::PaperRow,
    vault::Vault,
};

/// What the map draws. Nothing in Trash, and no link with an end in Trash.
#[derive(Clone, Debug, Serialize, Type)]
pub struct VaultMap {
    pub papers: Vec<MapPaper>,
    /// Open and resolved.
    pub leads: Vec<MapLead>,
    pub findings: Vec<MapFinding>,
    pub links: Vec<MapLink>,
    /// The Leads layer (D195): on until you switch it off.
    pub leads_shown: bool,
}

/// Where a dot sits, in px at zoom 1. `pinned`: you put it there (D73).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Place {
    pub x: i32,
    pub y: i32,
    pub pinned: bool,
}

/// A paper's or a lead's place, to keep.
#[derive(Clone, Copy, Debug, Deserialize, Type)]
pub struct Placed {
    pub node: NodeRef,
    pub place: Place,
}

#[derive(Clone, Debug, Serialize, Type)]
pub struct MapPaper {
    pub row: PaperRow,
    /// `null`: not on the map yet. The interface places it and sends that back.
    pub place: Nullable<Place>,
}

#[derive(Clone, Debug, Serialize, Type)]
pub struct MapLead {
    pub id: Uuid,
    pub text: String,
    pub state: LeadState,
    pub resolved_at: Nullable<f64>,
    pub links: u32,
    pub place: Nullable<Place>,
}

/// A finding, in its paper's order.
#[derive(Clone, Debug, Serialize, Type)]
pub struct MapFinding {
    pub id: Uuid,
    pub paper: Uuid,
    /// Its place among the paper's, from 1.
    pub number: u32,
    /// The first 80 characters of its takeaway, or of its key result while that is empty.
    pub text: String,
    pub notes: Vec<MapNote>,
}

#[derive(Clone, Debug, Serialize, Type)]
pub struct MapNote {
    pub id: Uuid,
    /// Its first 80 characters.
    pub text: String,
    /// The note a subnote hangs off (D96).
    pub parent: Nullable<Uuid>,
}

#[derive(Clone, Debug, Serialize, Type)]
pub struct MapLink {
    pub id: Uuid,
    pub kind: LinkType,
    pub from: NodeRef,
    pub to: NodeRef,
}

impl Vault {
    /// Everything the map draws, in the same order on every device: the interface's layout starts
    /// from that order, so the same vault gets the same map (D231).
    pub fn map(&self) -> Result<VaultMap> {
        let places = places(&self.conn)?;
        let papers: Vec<MapPaper> = self
            .papers()?
            .into_iter()
            .map(|row| MapPaper {
                place: places.get(&row.id).copied(),
                row,
            })
            .collect();
        let findings = findings(&self.conn)?;
        let mut leads = leads(&self.conn)?;

        let live: HashSet<Uuid> = (papers.iter().map(|p| p.row.id))
            .chain(findings.iter().map(|f| f.id))
            .chain(leads.iter().map(|(lead, _)| lead.id))
            .collect();
        let mut links = links::all(&self.conn)?;
        links.retain(|l| live.contains(&l.from.id) && live.contains(&l.to.id));

        // A lead is resolved while the link that resolved it shows (D208).
        let made: HashMap<Uuid, u64> = links.iter().map(|l| (l.id, l.created_at.ms)).collect();
        let mut touching: HashMap<Uuid, u32> = HashMap::new();
        for end in links.iter().flat_map(|l| [l.from.id, l.to.id]) {
            *touching.entry(end).or_default() += 1;
        }
        for (lead, by) in &mut leads {
            lead.place = places.get(&lead.id).copied();
            lead.links = touching.get(&lead.id).copied().unwrap_or(0);
            if let Some(ms) = by.and_then(|link| made.get(&link)) {
                lead.state = LeadState::Resolved;
                lead.resolved_at = Some(*ms as f64);
            }
        }
        Ok(VaultMap {
            papers,
            leads: leads.into_iter().map(|(lead, _)| lead).collect(),
            findings,
            links: links
                .into_iter()
                .map(|l| MapLink {
                    id: l.id,
                    kind: l.kind,
                    from: l.from,
                    to: l.to,
                })
                .collect(),
            leads_shown: self.leads_shown()?,
        })
    }

    /// Where dots sit now, all of them or none. A dot that is there already writes nothing, and one
    /// this vault doesn't know is skipped. One in Trash keeps its place too, for when it's restored.
    pub fn save_places(&mut self, places: &[Placed]) -> Result<()> {
        self.transact(|w| {
            for Placed { node, place } in places {
                if node.kind == NodeKind::Finding {
                    return Err("A finding's place is its paper's.".into());
                }
                let kind = node.kind.kind();
                let sql = format!(
                    "SELECT m.x, m.y, m.pinned
                     FROM {} n LEFT JOIN map_position m ON m.node_id = n.id WHERE n.id = ?1",
                    kind.table()
                );
                let now = (w.tx.prepare_cached(&sql)?)
                    .query_row([node.id.to_string()], |row| place_at(row, 0))
                    .optional()?;
                if now.is_some_and(|now| now != Some(*place)) {
                    w.set_field(kind, node.id, "place", json!(place))?;
                }
            }
            Ok(())
        })
    }

    /// The Leads layer, one of the vault's settings (src/settings.rs).
    pub fn show_leads(&mut self, shown: bool) -> Result<()> {
        if self.leads_shown()? == shown {
            return Ok(());
        }
        self.set_field(Kind::Setting, Uuid::nil(), "leads_shown", json!(shown))
    }

    fn leads_shown(&self) -> Result<bool> {
        let sql = "SELECT leads_shown FROM setting";
        Ok(self.conn.query_row(sql, [], |row| row.get(0))?)
    }
}

/// `None`: no place yet.
fn place_at(row: &Row, i: usize) -> rusqlite::Result<Option<Place>> {
    let Some(x) = row.get(i)? else {
        return Ok(None);
    };
    Ok(Some(Place {
        x,
        y: row.get(i + 1)?,
        pinned: row.get(i + 2)?,
    }))
}

fn places(conn: &Connection) -> Result<HashMap<Uuid, Place>> {
    let mut stmt = conn.prepare_cached("SELECT node_id, x, y, pinned FROM map_position")?;
    let rows = stmt.query_map([], |row| Ok(id_at(row, 0)?.zip(place_at(row, 1)?)))?;
    Ok(rows
        .filter_map(rusqlite::Result::transpose)
        .collect::<rusqlite::Result<_>>()?)
}

/// Every live finding of a live paper, with its live notes.
fn findings(conn: &Connection) -> Result<Vec<MapFinding>> {
    let mut stmt = conn.prepare_cached(
        "SELECT f.id, f.paper_id, b.id, b.kind, b.text, b.parent_id
         FROM finding f
         JOIN paper p ON p.id = f.paper_id AND p.deleted_at IS NULL
         LEFT JOIN block b ON b.finding_id = f.id AND b.deleted_at IS NULL
         WHERE f.deleted_at IS NULL
         ORDER BY f.paper_id, f.\"order\", f.id, b.\"order\", b.id",
    )?;
    let mut rows = stmt.query([])?;
    let mut all: Vec<MapFinding> = Vec::new();
    while let Some(row) = rows.next()? {
        let id = id_at(row, 0)?.unwrap_or_default();
        if all.last().is_none_or(|f| f.id != id) {
            let paper = id_at(row, 1)?.unwrap_or_default();
            let before = all.last().filter(|f| f.paper == paper);
            all.push(MapFinding {
                id,
                paper,
                number: before.map_or(1, |f| f.number + 1),
                text: String::new(),
                notes: Vec::new(),
            });
        }
        let finding = all.last_mut().expect("pushed above");
        let kind: Option<String> = row.get(3)?;
        // No block, or a kind this version doesn't know.
        let Some(kind) = kind.as_deref().and_then(BlockKind::from_key) else {
            continue;
        };
        let text = start(row.get_ref(4)?.as_str()?);
        match kind {
            BlockKind::Takeaway if !text.is_empty() => finding.text = text,
            BlockKind::KeyResult if finding.text.is_empty() => finding.text = text,
            BlockKind::Note => finding.notes.push(MapNote {
                id: id_at(row, 2)?.unwrap_or_default(),
                text,
                parent: id_at(row, 5)?,
            }),
            _ => {}
        }
    }
    // A subnote stays when its note goes to Trash, and shows again only with it.
    for finding in &mut all {
        let notes: HashSet<Uuid> = finding.notes.iter().map(|n| n.id).collect();
        finding
            .notes
            .retain(|n| n.parent.is_none_or(|note| notes.contains(&note)));
    }
    Ok(all)
}

/// A text's first 80 characters.
fn start(text: &str) -> String {
    text.trim().chars().take(80).collect()
}

/// Every live lead as if open, with the link it says resolved it.
fn leads(conn: &Connection) -> Result<Vec<(MapLead, Option<Uuid>)>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, text, CASE status WHEN 'resolved' THEN resolved_link_id END
         FROM lead WHERE deleted_at IS NULL ORDER BY created_at",
    )?;
    let rows = stmt.query_map([], |row| {
        let lead = MapLead {
            id: id_at(row, 0)?.unwrap_or_default(),
            text: row.get(1)?,
            state: LeadState::Open,
            resolved_at: None,
            links: 0,
            place: None,
        };
        Ok((lead, id_at(row, 2)?))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

#[cfg(test)]
mod tests {
    use std::{path::Path, time::Instant};

    use serde_json::Value;

    use super::*;
    use crate::oplog::{Hlc, Kind};

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn node(kind: NodeKind, id: Uuid) -> NodeRef {
        NodeRef { kind, id }
    }

    fn paper(vault: &mut Vault, title: &str) -> NodeRef {
        let fields = json!({ "title": title }).as_object().unwrap().clone();
        node(NodeKind::Paper, vault.create(Kind::Paper, fields).unwrap())
    }

    fn finding(vault: &mut Vault, paper: NodeRef, key: &str, takeaway: &str) -> NodeRef {
        let last = vault.processing(paper.id).unwrap().findings.pop();
        let made = vault.create_finding(paper.id, last.map(|f| f.id), key, takeaway);
        node(NodeKind::Finding, made.unwrap().id)
    }

    fn lead(vault: &mut Vault, text: &str) -> NodeRef {
        node(NodeKind::Lead, vault.create_lead(text, None).unwrap().id)
    }

    fn at(x: i32, y: i32, pinned: bool) -> Place {
        Place { x, y, pinned }
    }

    fn ops(vault: &Vault) -> i64 {
        let sql = "SELECT count(*) FROM op_log";
        vault.conn.query_row(sql, [], |row| row.get(0)).unwrap()
    }

    /// Where the map says a dot is.
    fn place(vault: &Vault, dot: NodeRef) -> Option<Place> {
        let map = vault.map().unwrap();
        let papers = map.papers.iter().map(|p| (p.row.id, p.place));
        let leads = map.leads.iter().map(|l| (l.id, l.place));
        let found = papers.chain(leads).find(|(id, _)| *id == dot.id);
        found.expect("on the map").1
    }

    #[test]
    fn a_finding_says_its_takeaway_or_its_key_result_and_carries_its_notes() {
        let mut vault = vault();
        let a = paper(&mut vault, "A");
        let one = finding(&mut vault, a, "The number", &format!(" {}", "é".repeat(90)));
        let two = finding(&mut vault, a, "\n The number ", " \n");
        let gone = finding(&mut vault, a, "", "Gone");
        let four = finding(&mut vault, a, "", "");
        vault.delete(Kind::Finding, gone.id).unwrap();
        let mut note = |text: &str, parent| {
            let made = vault.add_block(two.id, BlockKind::Note, None, parent, text);
            made.unwrap().id
        };
        let kept = note(&"n".repeat(90), None);
        let under = note("Under it", Some(kept));
        // A subnote stays when its note goes to Trash, and nothing shows it then.
        let trashed = note("In Trash", None);
        note("Under one in Trash", Some(trashed));
        vault.delete(Kind::Block, trashed).unwrap();

        let map = vault.map().unwrap();
        let shown: Vec<_> = map
            .findings
            .iter()
            .map(|f| (f.id, f.paper, f.number, f.text.as_str()))
            .collect();
        let long = "é".repeat(80);
        assert_eq!(
            shown,
            [
                (one.id, a.id, 1, long.as_str()),
                (two.id, a.id, 2, "The number"),
                (four.id, a.id, 3, ""),
            ]
        );
        let notes: Vec<_> = map.findings[1]
            .notes
            .iter()
            .map(|n| (n.id, n.text.as_str(), n.parent))
            .collect();
        assert_eq!(notes.len(), 2, "{notes:?}");
        assert!(notes.contains(&(kept, "n".repeat(80).as_str(), None)));
        assert!(notes.contains(&(under, "Under it", Some(kept))));
        assert!(map.findings[0].notes.is_empty());
    }

    #[test]
    fn nothing_in_trash_is_on_it_nor_a_link_with_an_end_there() {
        let mut vault = vault();
        let (a, b) = (paper(&mut vault, "A"), paper(&mut vault, "B"));
        let f = finding(&mut vault, b, "", "T");
        let l = lead(&mut vault, "Claim");
        let mut link = |from, to| {
            let made = vault.create_link(from, to, LinkType::Supports, "");
            made.unwrap().link.id
        };
        let (ab, af, al, fl) = (link(a, b), link(a, f), link(a, l), link(f, l));
        // What the map shows: how many of each, and the links by their ids.
        let shown = |vault: &Vault| {
            let map = vault.map().unwrap();
            let mut links: Vec<Uuid> = map.links.iter().map(|l| l.id).collect();
            links.sort();
            let dots = [map.papers.len(), map.findings.len(), map.leads.len()];
            (dots, links)
        };
        let whole = ([2, 1, 1], vec![ab, af, al, fl]);
        assert_eq!(shown(&vault), whole);
        for (kind, id, left) in [
            (Kind::Paper, b.id, ([1, 0, 1], vec![al])),
            (Kind::Finding, f.id, ([2, 0, 1], vec![ab, al])),
            (Kind::Lead, l.id, ([2, 1, 0], vec![ab, af])),
            (Kind::Link, ab, ([2, 1, 1], vec![af, al, fl])),
        ] {
            vault.delete(kind, id).unwrap();
            assert_eq!(shown(&vault), left, "without {kind:?}");
            vault.restore(kind, id).unwrap();
            assert_eq!(shown(&vault), whole);
        }
        let map = vault.map().unwrap();
        let drawn = map.links.iter().find(|l| l.id == af).unwrap();
        assert_eq!((drawn.from, drawn.to), (a, f));
        assert_eq!(drawn.kind, LinkType::Supports);
    }

    /// The map works a lead's state out for all of them at once: it must say what the lead does.
    #[test]
    fn a_leads_state_on_the_map_is_the_leads_own() {
        let mut vault = vault();
        let a = paper(&mut vault, "A");
        let (l, other) = (lead(&mut vault, "Claim"), lead(&mut vault, "Another"));
        let check = |vault: &Vault, links: [u32; 2]| {
            for (dot, links) in [l, other].into_iter().zip(links) {
                let own = vault.lead(dot.id).unwrap();
                let map = vault.map().unwrap();
                let shown = map.leads.iter().find(|m| m.id == dot.id).unwrap();
                assert_eq!(shown.text, own.text);
                assert_eq!(
                    (shown.state, shown.resolved_at),
                    (own.state, own.resolved_at)
                );
                assert_eq!(shown.links, links);
            }
            vault.lead(l.id).unwrap().state
        };
        assert_eq!(check(&vault, [0, 0]), LeadState::Open);
        let made = vault.create_link(a, l, LinkType::Supports, "").unwrap();
        vault.create_link(l, other, LinkType::Related, "").unwrap();
        assert_eq!(check(&vault, [2, 1]), LeadState::Resolved);
        vault.delete(Kind::Paper, a.id).unwrap();
        assert_eq!(check(&vault, [1, 1]), LeadState::Open);
        vault.restore(Kind::Paper, a.id).unwrap();
        vault.reopen_lead(l.id).unwrap();
        assert_eq!(check(&vault, [2, 1]), LeadState::Open);
        vault.undo_reopen(l.id).unwrap();
        vault.delete(Kind::Link, made.link.id).unwrap();
        assert_eq!(check(&vault, [1, 1]), LeadState::Open);
    }

    #[test]
    fn a_dot_keeps_its_place_through_trash_and_a_moved_one_isnt_edited() {
        let mut vault = vault();
        let (a, b) = (paper(&mut vault, "A"), paper(&mut vault, "B"));
        let l = lead(&mut vault, "Claim");
        assert_eq!(place(&vault, a), None);
        let edited = |vault: &Vault| -> Hlc {
            let sql = "SELECT updated_at FROM paper WHERE id = ?1";
            let id = a.id.to_string();
            vault.conn.query_row(sql, [id], |row| row.get(0)).unwrap()
        };
        let (before, was) = (ops(&vault), edited(&vault));
        let places = [(a, at(-12, 40, false)), (l, at(7, 0, true))];
        let places = places.map(|(node, place)| Placed { node, place });
        vault.save_places(&places).unwrap();
        assert_eq!(ops(&vault), before + 2, "one operation a dot");
        assert_eq!(edited(&vault), was);
        assert_eq!(place(&vault, a), Some(at(-12, 40, false)));
        assert_eq!(place(&vault, l), Some(at(7, 0, true)));
        assert_eq!(place(&vault, b), None);

        vault.save_places(&places).unwrap();
        assert_eq!(ops(&vault), before + 2, "where it was: nothing written");
        let moved = at(3, 4, true);
        let to = |place| [Placed { node: a, place }];
        vault.save_places(&to(moved)).unwrap();
        vault.delete(Kind::Paper, a.id).unwrap();
        vault.restore(Kind::Paper, a.id).unwrap();
        assert_eq!(place(&vault, a), Some(moved));
    }

    #[test]
    fn what_the_core_doesnt_know_is_skipped_and_a_finding_refuses_the_whole_write() {
        let mut vault = vault();
        let a = paper(&mut vault, "A");
        let f = finding(&mut vault, a, "", "T");
        let to = |node, x| Placed {
            node,
            place: at(x, 0, false),
        };
        let unknown = node(NodeKind::Paper, Uuid::now_v7());
        let wrong_kind = node(NodeKind::Lead, a.id);
        let before = ops(&vault);
        vault
            .save_places(&[to(unknown, 1), to(a, 2), to(wrong_kind, 3)])
            .unwrap();
        assert_eq!(place(&vault, a), Some(at(2, 0, false)));
        assert_eq!(ops(&vault), before + 1);
        assert!(vault.save_places(&[to(a, 4), to(f, 5)]).is_err());
        assert_eq!(place(&vault, a), Some(at(2, 0, false)));
        assert_eq!(ops(&vault), before + 1);
    }

    #[test]
    fn the_leads_layer_is_on_until_you_switch_it_off() {
        let mut vault = vault();
        assert!(vault.map().unwrap().leads_shown);
        for shown in [false, true] {
            vault.show_leads(shown).unwrap();
            assert_eq!(vault.map().unwrap().leads_shown, shown);
        }
    }

    /// The contract's limit at docs/03's target size: `map()` under 100 ms. And what a Tidy up of
    /// all of it costs: its time, and what it adds to the log for good (docs/05).
    #[test]
    #[ignore = "a speed check: cargo test --release -- --ignored a_thousand"]
    fn a_thousand_papers_are_drawn_in_time() {
        let mut vault = vault();
        let names: Vec<Value> = (0..8)
            .map(|i| json!({"name": format!("G{i} S{i}")}))
            .collect();
        let refs: Vec<String> = (0..50).map(|i| format!("W{i}")).collect();
        let mut dots = Vec::new();
        for n in 0..1000 {
            let fields = json!({"title": format!("Melatonin for the treatment of sleep {n}"),
                "abstract": "To assess the effect. ".repeat(80), "year": 2020,
                "authors": json!(names).to_string(), "referenced_works": json!(refs).to_string()});
            let id = vault.create(Kind::Paper, fields.as_object().unwrap().clone());
            let a = node(NodeKind::Paper, id.unwrap());
            for _ in 0..2 {
                let of = finding(&mut vault, a, "Seven minutes faster", "It helps a little");
                vault
                    .add_block(of.id, BlockKind::Note, None, None, "Check the dose")
                    .unwrap();
            }
            dots.push(a);
        }
        for n in 0..100 {
            dots.push(lead(&mut vault, &format!("Claim {n}")));
        }
        for n in 0..3000 {
            let (from, to) = (dots[n % 1100], dots[(n * 7 + n / 1100 + 1) % 1100]);
            if from != to {
                let kind = [LinkType::Supports, LinkType::Extends, LinkType::Contradicts][n % 3];
                let _ = vault.create_link(from, to, kind, "");
            }
        }
        let mut slowest = [0, 0];
        let size = |vault: &Vault| -> i64 {
            let sql = "SELECT page_count * page_size FROM pragma_page_count, pragma_page_size";
            vault.conn.query_row(sql, [], |row| row.get(0)).unwrap()
        };
        let mut grew = 0;
        for round in 0..5 {
            let before = size(&vault);
            let place = |(i, node): (usize, &NodeRef)| Placed {
                node: *node,
                place: at(i as i32 - 500, round * 10, false),
            };
            let places: Vec<Placed> = dots.iter().enumerate().map(place).collect();
            let started = Instant::now();
            vault.save_places(&places).unwrap();
            slowest[1] = started.elapsed().as_millis().max(slowest[1]);
            grew = size(&vault) - before;
            let started = Instant::now();
            let map = vault.map().unwrap();
            let sent = serde_json::to_string(&map).unwrap().len();
            slowest[0] = started.elapsed().as_millis().max(slowest[0]);
            assert!(map.links.len() > 2900 && map.findings.len() == 2000);
            println!("map {} KB, {} links", sent / 1024, map.links.len());
        }
        println!("map, a Tidy up: {slowest:?} ms, {} KB more", grew / 1024);
        assert!(slowest[0] < 100 && slowest[1] < 200, "{slowest:?}");
    }
}
