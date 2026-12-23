//! What in your vault belongs with the paper you're on (F-11, D201, 08 §2): the hand-tuned score,
//! and the log of what you answered (D66), which one day trains your own link model.

use std::collections::{HashMap, HashSet};

use rusqlite::{Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result,
    db::id_at,
    leads::Lead,
    links::{self, End, LinkMade, LinkType, NodeKind, NodeRef},
    ml::reader::{cosines, fingerprint},
    oplog::{Action, Kind, filled},
    papers::PaperRow,
    sources::{Author, Mesh, Topic},
    vault::{Vault, Writer},
};

/// Why something is suggested (D201), from docs/08's features.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum Reason {
    SimilarMeaning,
    /// It cites this paper.
    CitesThis,
    /// This paper cites it.
    CitedByThis,
    /// `name`: the category.
    SameCategory,
    /// `name`: the author, as the sources name them.
    SharedAuthor,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Why {
    pub reason: Reason,
    pub name: Nullable<String>,
}

/// One suggestion: a paper, a finding or an open lead.
#[derive(Clone, Debug, Serialize, Type)]
pub struct RelatedItem {
    pub end: End,
    /// The paper, or the finding's; `null` for a lead.
    pub paper: Nullable<PaperRow>,
    /// The lead itself; `null` for a paper or a finding.
    pub lead: Nullable<Lead>,
    /// The strongest first, never empty.
    pub why: Vec<Why>,
}

/// Where a suggestion was shown, for the log (docs/03, Suggestion event).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum SuggestedIn {
    Processing,
    /// Opened from the hint at save.
    OnSave,
}

/// A suggestion as it was shown: which, and its place, from 1.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub struct Shown {
    pub node: NodeRef,
    pub rank: u32,
}

/// How much of your vault the reading model has read, for search by meaning and Related.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Type)]
pub struct Reading {
    /// `false`: the model's files are missing or don't match, so nothing is compared by meaning.
    pub model: bool,
    /// Papers read, of all your papers.
    pub read: u32,
    pub total: u32,
}

/// The most suggestions a paper gets.
const MOST: usize = 5;

/// docs/08's weights and the floors below, as one version: changing any of them makes a new one, so
/// the log says which made each suggestion.
const SCORER: &str = "v1";
const SIM: f64 = 0.60;
const CAT: f64 = 0.15;
const TOPIC: f64 = 0.10;
const CITE: f64 = 0.10;
const AUTHOR: f64 = 0.05;

/// How close is close enough (D225): the cosine itself, since `sim` only says who is closest *here*,
/// and in a small vault someone always is. A finding or a lead says less, so it scores a little lower.
/// shortcut: measured on 248 PubMed abstracts, not on your papers; check them on docs/08's
/// evaluation set once the vault has about 50.
const PAPER_FLOOR: f64 = 0.91;
const SHORT_FLOOR: f64 = 0.90;
/// Without a fingerprint: half of what the details alone can score.
const DETAILS_FLOOR: f64 = 0.20;

/// What a suggestion scored, and what the score saw then: the log keeps both (docs/08 §3).
#[derive(Clone, Debug)]
pub(crate) struct Scored {
    score: f64,
    features: Value,
}

/// What the score compares of a paper besides its meaning.
struct Details {
    openalex: Option<String>,
    year: Option<i32>,
    authors: Vec<Person>,
    /// OpenAlex topics and major MeSH headings.
    topics: HashSet<String>,
    references: HashSet<String>,
    /// Its categories and all above them.
    categories: HashSet<Uuid>,
}

/// A category's depth, from 1, its name and its parent.
type Tree = HashMap<Uuid, (u32, String, Option<Uuid>)>;

fn tree(conn: &Connection) -> Result<Tree> {
    let mut stmt = conn.prepare_cached(
        "WITH RECURSIVE live (id, depth, name, parent) AS (
             SELECT id, 1, name, NULL FROM category WHERE parent_id IS NULL AND deleted_at IS NULL
             UNION ALL SELECT c.id, l.depth + 1, c.name, l.id
                 FROM category c JOIN live l ON c.parent_id = l.id WHERE c.deleted_at IS NULL
         )
         SELECT id, depth, name, parent FROM live",
    )?;
    let rows = stmt.query_map([], |row| {
        let node = (row.get(1)?, row.get(2)?, id_at(row, 3)?);
        Ok((id_at(row, 0)?.unwrap_or_default(), node))
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Every live paper's details.
fn details(conn: &Connection, tree: &Tree) -> Result<HashMap<Uuid, Details>> {
    let mut filed: HashMap<Uuid, HashSet<Uuid>> = HashMap::new();
    let mut stmt = conn.prepare_cached("SELECT DISTINCT paper_id, category_id FROM membership")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let mut at = id_at(row, 1)?;
        let all = filed.entry(id_at(row, 0)?.unwrap_or_default()).or_default();
        while let Some((id, (.., parent))) = at.and_then(|id| Some((id, tree.get(&id)?))) {
            all.insert(id);
            at = *parent;
        }
    }
    fn json<T: for<'de> Deserialize<'de>>(row: &Row, i: usize) -> rusqlite::Result<Vec<T>> {
        let text = row.get_ref(i)?.as_str()?;
        Ok(serde_json::from_str(text).unwrap_or_default())
    }
    let mut stmt = conn.prepare_cached(
        "SELECT id, openalex_id, year, authors, openalex_topics, mesh_terms, referenced_works
         FROM paper WHERE deleted_at IS NULL",
    )?;
    let papers = stmt.query_map([], |row| {
        let id = id_at(row, 0)?.unwrap_or_default();
        let headings = json::<Mesh>(row, 5)?.into_iter().filter(|m| m.major);
        let topics = json::<Topic>(row, 4)?.into_iter().map(|t| t.id);
        let details = Details {
            openalex: row.get(1)?,
            year: row.get(2)?,
            authors: json::<Author>(row, 3)?
                .into_iter()
                .map(Person::from)
                .collect(),
            topics: topics.chain(headings.map(|m| m.name)).collect(),
            references: json(row, 6)?.into_iter().collect(),
            categories: filed.remove(&id).unwrap_or_default(),
        };
        Ok((id, details))
    })?;
    Ok(papers.collect::<rusqlite::Result<_>>()?)
}

/// An author, with the name's parts as they're compared: lowercase, initials apart.
struct Person {
    author: Author,
    surname: String,
    given: Vec<String>,
}

impl From<Author> for Person {
    fn from(author: Author) -> Self {
        let words = author.name.split([' ', '.', '-']).filter(|w| !w.is_empty());
        let mut given: Vec<String> = words
            .flat_map(
                |w| match w.chars().count() <= 3 && w.chars().all(char::is_uppercase) {
                    true => w.chars().map(String::from).collect(), // "MH"
                    false => vec![w.to_owned()],
                },
            )
            .map(|w| w.to_lowercase())
            .collect();
        Self {
            surname: given.pop().unwrap_or_default(),
            given,
            author,
        }
    }
}

impl Person {
    /// By ORCID when both have one, else the same surname, and given names that agree as far as
    /// both spell them: "Michael H. Bloch" is "MH Bloch".
    fn is(&self, other: &Person) -> bool {
        if let (Some(a), Some(b)) = (&self.author.orcid, &other.author.orcid) {
            return a == b;
        }
        let initial = |name: &str| name.chars().count() == 1;
        let agree = |a: &String, b: &String| match initial(a) || initial(b) {
            true => a.chars().next() == b.chars().next(),
            false => a == b,
        };
        !self.surname.is_empty()
            && self.surname == other.surname
            && self.given.is_empty() == other.given.is_empty()
            && self
                .given
                .iter()
                .zip(&other.given)
                .all(|(a, b)| agree(a, b))
    }
}

/// What the details add to the score, and the reasons they give, each with its share.
struct Compared {
    cat: f64,
    topic: f64,
    cite: f64,
    author: f64,
    shared_references: usize,
    year_gap: Option<u32>,
    why: Vec<(f64, Why)>,
}

impl Compared {
    fn score(&self) -> f64 {
        CAT * self.cat + TOPIC * self.topic + CITE * self.cite + AUTHOR * self.author
    }

    /// One cites the other.
    fn direct(&self) -> bool {
        self.cite == 1.0
    }
}

/// `it` against `this`, the paper you're on.
fn compare(this: &Details, it: &Details, tree: &Tree) -> Compared {
    let mut why = Vec::new();
    let mut say = |share, reason, name| why.push((share, Why { reason, name }));

    let cites = |a: &Details, b: &Details| {
        let id = b.openalex.as_ref();
        id.is_some_and(|id| a.references.contains(id))
    };
    let shared_references = this.references.intersection(&it.references).count();
    let mut cite = if shared_references >= 3 { 0.5 } else { 0.0 };
    for (cited, reason) in [
        (cites(it, this), Reason::CitesThis),
        (cites(this, it), Reason::CitedByThis),
    ] {
        if cited {
            cite = 1.0;
            say(CITE, reason, None);
        }
    }
    let shared = this.categories.intersection(&it.categories);
    let deepest = shared
        .filter_map(|id| tree.get(id))
        .max_by_key(|c| (c.0, &c.1));
    let cat = match deepest {
        Some((depth, name, _)) => {
            let cat = if *depth > 1 { 1.0 } else { 0.5 };
            say(CAT * cat, Reason::SameCategory, Some(name.clone()));
            cat
        }
        None => 0.0,
    };
    let known = |a: &&Person| it.authors.iter().any(|b| a.is(b));
    let author = match this.authors.iter().find(known) {
        Some(person) => {
            say(
                AUTHOR,
                Reason::SharedAuthor,
                Some(person.author.name.clone()),
            );
            1.0
        }
        None => 0.0,
    };
    let all = this.topics.union(&it.topics).count().max(1);
    Compared {
        cat,
        topic: this.topics.intersection(&it.topics).count() as f64 / all as f64,
        cite,
        author,
        shared_references,
        year_gap: this.year.zip(it.year).map(|(a, b)| a.abs_diff(b)),
        why,
    }
}

/// Everything that could be suggested, each with the paper whose details it has: live papers, live
/// findings with words in them, and leads (open or not: the resolved leave later).
fn candidates(conn: &Connection) -> Result<Vec<(NodeRef, Option<Uuid>)>> {
    let mut stmt = conn.prepare_cached(concat!(
        "SELECT 'paper', id, id FROM paper WHERE deleted_at IS NULL
         UNION ALL SELECT 'finding', f.id, p.id FROM finding f JOIN paper p ON p.id = f.paper_id
             WHERE f.deleted_at IS NULL AND p.deleted_at IS NULL AND EXISTS (
                 SELECT 1 FROM block b
                 WHERE b.finding_id = f.id AND b.deleted_at IS NULL AND ",
        filled!(),
        ")
         UNION ALL SELECT 'lead', id, NULL FROM lead WHERE deleted_at IS NULL",
    ))?;
    let nodes = stmt.query_map([], |row| {
        let kind = NodeKind::from_key(row.get_ref(0)?.as_str()?).unwrap_or(NodeKind::Lead);
        let id = id_at(row, 1)?.unwrap_or_default();
        Ok((NodeRef { kind, id }, id_at(row, 2)?))
    })?;
    Ok(nodes.collect::<rusqlite::Result<_>>()?)
}

/// What you set aside for this paper, from either end.
fn set_aside(conn: &Connection, paper: Uuid) -> Result<HashSet<Uuid>> {
    let mut stmt = conn.prepare_cached(
        "SELECT b_id FROM not_related WHERE a_id = ?1
         UNION SELECT a_id FROM not_related WHERE b_id = ?1",
    )?;
    let ids = stmt.query_map([paper.to_string()], |row| id_at(row, 0))?;
    let ids = ids.filter_map(rusqlite::Result::transpose);
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

/// Where `cosine` stands among `sorted`, its own included: 1 is the closest of its kind (docs/08's
/// "percentile within your vault").
fn percentile(sorted: &[f64], cosine: f64) -> f64 {
    sorted.partition_point(|c| *c <= cosine) as f64 / sorted.len().max(1) as f64
}

impl Vault {
    /// What in your vault belongs with a paper (F-11, D201): at most 5, the closest first. `model`:
    /// whose fingerprints to compare; with none, or for what it hasn't read, the details alone.
    /// What each scored is remembered, for the log.
    pub fn related(&mut self, paper: Uuid, model: Option<&str>) -> Result<Vec<RelatedItem>> {
        let tree = tree(&self.conn)?;
        let details = details(&self.conn, &tree)?;
        let this = details.get(&paper).ok_or(GONE)?;
        let vector = match model {
            Some(model) => fingerprint(&self.conn, paper, model)?.map(|vector| (model, vector)),
            None => None,
        };
        let cosines = match &vector {
            Some((model, vector)) => cosines(&self.conn, model, vector)?,
            None => HashMap::new(),
        };
        let mut nodes = candidates(&self.conn)?;
        nodes.retain(|(_, of)| *of != Some(paper));

        // Ranked within its kind: pooled with whole abstracts, a claim or a takeaway, which score
        // lower for being short, would hardly ever reach the top five (D225).
        let mut ranks: HashMap<NodeKind, Vec<f64>> = HashMap::new();
        for (node, _) in &nodes {
            ranks
                .entry(node.kind)
                .or_default()
                .extend(cosines.get(&node.id));
        }
        ranks
            .values_mut()
            .for_each(|all| all.sort_by(f64::total_cmp));

        let mut out = set_aside(&self.conn, paper)?;
        let whole = NodeRef {
            kind: NodeKind::Paper,
            id: paper,
        };
        for node in links::nodes_of(&self.conn, whole)? {
            for link in links::touching(&self.conn, node)? {
                out.extend([link.from.id, link.to.id]);
            }
        }

        let mut close = Vec::new();
        for (node, of) in nodes {
            if out.contains(&node.id) {
                continue;
            }
            let compared = of
                .and_then(|of| details.get(&of))
                .map(|it| compare(this, it, &tree));
            let cosine = cosines.get(&node.id).copied();
            let sim = cosine.map_or(0.0, |cosine| percentile(&ranks[&node.kind], cosine));
            let by_details = compared.as_ref().map_or(0.0, Compared::score);
            let is_paper = node.kind == NodeKind::Paper;
            let floor = if is_paper { PAPER_FLOOR } else { SHORT_FLOOR };
            let similar = cosine.is_some_and(|cosine| cosine >= floor);
            let direct = compared.as_ref().is_some_and(Compared::direct);
            // The sum of its parts may fall a hair short of the floor it equals.
            let unread = cosine.is_none() && by_details >= DETAILS_FLOOR - 1e-9;
            if !(similar || is_paper && (direct || unread)) {
                continue;
            }
            let score = SIM * sim + by_details;
            let feature = |of: fn(&Compared) -> f64| compared.as_ref().map(of);
            let features = json!({
                "model": vector.as_ref().map(|(model, _)| model),
                "cosine": cosine,
                "sim": sim,
                "cat": feature(|c| c.cat),
                "topic": feature(|c| c.topic),
                "cite": feature(|c| c.cite),
                "author": feature(|c| c.author),
                "shared_references": compared.as_ref().map(|c| c.shared_references),
                "year_gap": compared.as_ref().and_then(|c| c.year_gap),
            });
            let mut why = compared.map(|c| c.why).unwrap_or_default();
            if similar {
                let reason = Reason::SimilarMeaning;
                why.push((SIM * sim, Why { reason, name: None }));
            }
            why.sort_by(|a, b| b.0.total_cmp(&a.0));
            let why = why.into_iter().map(|(_, why)| why).collect();
            close.push((score, cosine, node, why, features));
        }
        // The closest of each kind score alike: the cosine tells them apart.
        close.sort_by(|a, b| {
            let nearer = b.1.unwrap_or_default().total_cmp(&a.1.unwrap_or_default());
            b.0.total_cmp(&a.0).then(nearer)
        });

        let mut items: Vec<RelatedItem> = Vec::new();
        for (score, _, node, why, features) in close {
            let Some(end) = links::end(&self.conn, node)? else {
                continue;
            };
            if end.resolved_by.is_some() {
                continue; // only open leads (D222)
            }
            let lead = match node.kind {
                NodeKind::Lead => Some(self.lead(node.id)?),
                _ => None,
            };
            self.suggested
                .insert((paper, node), Scored { score, features });
            items.push(RelatedItem {
                end,
                paper: None,
                lead,
                why,
            });
            if items.len() == MOST {
                break;
            }
        }
        let papers: Vec<Uuid> = items.iter().filter_map(|item| item.end.paper).collect();
        let papers = self.papers_by_id(&papers)?;
        for item in &mut items {
            item.paper = item.end.paper.and_then(|id| papers.get(&id).cloned());
        }
        Ok(items)
    }

    /// Links a suggestion as `create_link` does, from the paper to it (`swap`: the other way
    /// round), and logs the answer, in one transaction.
    pub fn link_related(
        &mut self,
        paper: Uuid,
        context: SuggestedIn,
        shown: Shown,
        kind: LinkType,
        swap: bool,
        note: &str,
    ) -> Result<LinkMade> {
        let scored = self.scored(paper, shown.node)?;
        let this = NodeRef {
            kind: NodeKind::Paper,
            id: paper,
        };
        let (from, to) = match swap {
            true => (shown.node, this),
            false => (this, shown.node),
        };
        self.transact(|w| {
            let decision = ("linked", Some(kind));
            let event = log(w, paper, context, shown, &scored, decision)?;
            links::make(w, (from, to), kind, note, Some(event))
        })
    }

    /// Not related: never suggested for this pair again, from either end.
    pub fn dismiss_related(
        &mut self,
        paper: Uuid,
        context: SuggestedIn,
        shown: Shown,
    ) -> Result<()> {
        let scored = self.scored(paper, shown.node)?;
        self.transact(|w| {
            if !adds(&w.tx, paper, shown.node.id)?.is_empty() {
                return Ok(());
            }
            let member = json!({ "kind": shown.node.kind.kind().table(), "id": shown.node.id });
            let set = Some("not_related");
            w.op(Kind::Paper, paper, Action::AddMember, set, member, None)?;
            log(w, paper, context, shown, &scored, ("dismissed", None))?;
            Ok(())
        })
    }

    /// Not related's Undo: the pair may be suggested again, and the log says it was taken back.
    pub fn restore_related(&mut self, paper: Uuid, node: NodeRef) -> Result<()> {
        self.transact(|w| {
            let adds = adds(&w.tx, paper, node.id)?;
            if adds.is_empty() {
                return Ok(());
            }
            let member = json!({ "kind": node.kind.kind().table(), "id": node.id, "adds": adds });
            let set = Some("not_related");
            w.op(Kind::Paper, paper, Action::RemoveMember, set, member, None)?;
            let last = "SELECT id FROM suggestion_event
                 WHERE (source_id, candidate_id, decision) = (?1, ?2, 'dismissed')
                 ORDER BY created_at DESC LIMIT 1";
            let last = (w.tx)
                .query_row(last, [paper.to_string(), node.id.to_string()], |row| {
                    id_at(row, 0)
                })
                .optional()?;
            match last.flatten() {
                Some(event) => log_again(w, event, "undone", None),
                None => Ok(()),
            }
        })
    }

    /// Logs the suggestions that were on the screen and got no answer.
    pub fn ignore_related(
        &mut self,
        paper: Uuid,
        context: SuggestedIn,
        shown: &[Shown],
    ) -> Result<()> {
        let scored = shown.iter().map(|s| Ok((*s, self.scored(paper, s.node)?)));
        let scored = scored.collect::<Result<Vec<_>>>()?;
        self.transact(|w| {
            for (shown, scored) in &scored {
                log(w, paper, context, *shown, scored, ("ignored", None))?;
            }
            Ok(())
        })
    }

    /// What a suggestion scored when `related` last gave it.
    fn scored(&self, paper: Uuid, node: NodeRef) -> Result<Scored> {
        let scored = self.suggested.get(&(paper, node));
        Ok(scored
            .cloned()
            .ok_or("That suggestion isn't there any more.")?)
    }
}

const GONE: &str = "That paper isn't there any more.";

/// The adds that set a pair aside; with none, it isn't.
fn adds(conn: &Connection, a: Uuid, b: Uuid) -> Result<Vec<String>> {
    let (a, b) = (a.min(b).to_string(), a.max(b).to_string());
    let mut stmt =
        conn.prepare_cached("SELECT added FROM not_related WHERE (a_id, b_id) = (?1, ?2)")?;
    let adds = stmt.query_map([a, b], |row| row.get(0))?;
    Ok(adds.collect::<rusqlite::Result<_>>()?)
}

/// Logs your answer with what the score saw (docs/08 §3).
fn log(
    w: &mut Writer,
    paper: Uuid,
    context: SuggestedIn,
    shown: Shown,
    scored: &Scored,
    (decision, link_type): (&str, Option<LinkType>),
) -> Result<Uuid> {
    let context = match context {
        SuggestedIn::Processing => "processing",
        SuggestedIn::OnSave => "on_save",
    };
    w.append(
        Kind::SuggestionEvent,
        json!({"context": context, "source_kind": "paper", "source_id": paper,
               "candidate_kind": shown.node.kind.kind().table(), "candidate_id": shown.node.id,
               "features": scored.features.to_string(), "score": scored.score,
               "scorer_version": SCORER, "rank": shown.rank, "decision": decision,
               "link_type": link_type.map(LinkType::key)}),
    )
}

/// Logs a later answer to a suggestion already answered: Undo, or an Undo taken back. It copies the
/// event it follows, so the last event of a pair says how it stands (D225).
pub(crate) fn log_again(
    w: &mut Writer,
    event: Uuid,
    decision: &str,
    link_type: Option<LinkType>,
) -> Result<()> {
    let fields = w.tx.query_row(
        "SELECT context, source_kind, source_id, candidate_kind, candidate_id, features, score,
             scorer_version, rank FROM suggestion_event WHERE id = ?1",
        [event.to_string()],
        |row| {
            let text = |i| row.get::<_, String>(i);
            Ok(
                json!({"context": text(0)?, "source_kind": text(1)?, "source_id": text(2)?,
                       "candidate_kind": text(3)?, "candidate_id": text(4)?, "features": text(5)?,
                       "score": row.get::<_, f64>(6)?, "scorer_version": text(7)?,
                       "rank": row.get::<_, u32>(8)?, "decision": decision,
                       "link_type": link_type.map(LinkType::key)}),
            )
        },
    )?;
    w.append(Kind::SuggestionEvent, fields)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    const MODEL: &str = "test";

    /// A vault with one paper, read as [1, 0]: another's cosine is its own first number.
    fn vault() -> (Vault, Uuid) {
        let mut vault = Vault::open(Path::new(":memory:")).unwrap();
        let paper = paper(&mut vault, json!({"title": "Here"}));
        read(&vault, paper, 1.0);
        (vault, paper)
    }

    fn paper(vault: &mut Vault, fields: Value) -> Uuid {
        let fields = fields.as_object().unwrap().clone();
        vault.create(Kind::Paper, fields).unwrap()
    }

    fn read(vault: &Vault, node: Uuid, cosine: f32) {
        vault.keep_for_test(node, MODEL, &[cosine, (1.0 - cosine * cosine).sqrt()]);
    }

    fn found(vault: &mut Vault, paper: Uuid, model: Option<&str>) -> Vec<(Uuid, Vec<Reason>)> {
        let items = vault.related(paper, model).unwrap().into_iter();
        items
            .map(|i| (i.end.id, i.why.iter().map(|w| w.reason).collect()))
            .collect()
    }

    /// The log, oldest first: the candidate, the decision, the link's type and the rank.
    fn answers(vault: &Vault) -> Vec<(Uuid, String, Option<String>, u32)> {
        let sql =
            "SELECT candidate_id, decision, link_type, rank FROM suggestion_event ORDER BY id";
        let mut stmt = vault.conn.prepare(sql).unwrap();
        let rows = stmt.query_map([], |row| {
            Ok((
                id_at(row, 0)?.unwrap(),
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
            ))
        });
        rows.unwrap().map(|row| row.unwrap()).collect()
    }

    #[test]
    fn only_what_is_close_enough_is_suggested() {
        let (mut vault, here) = vault();
        vault
            .set_field(Kind::Paper, here, "referenced_works", json!("[\"W7\"]"))
            .unwrap();
        let mut other = |title: &str, cosine: f32, fields: Value| {
            let id = paper(&mut vault, fields);
            vault
                .set_field(Kind::Paper, id, "title", json!(title))
                .unwrap();
            read(&vault, id, cosine);
            id
        };
        let near = other("Near", 0.95, json!({}));
        let trashed = other("In Trash", 0.99, json!({}));
        let linked = other("Linked", 0.98, json!({}));
        let cited = other("Far, but cited", 0.70, json!({"openalex_id": "W7"}));
        let far = other("Not quite", 0.905, json!({}));
        vault.delete(Kind::Paper, trashed).unwrap();

        // A finding and a lead need a little less than a paper.
        let of_far = vault.create_finding(far, None, "", "Mine").unwrap().id;
        read(&vault, of_far, 0.905);
        let blank = vault.create_finding(far, None, "", "\n").unwrap().id;
        read(&vault, blank, 0.99);
        let own = vault.create_finding(here, None, "", "Its own").unwrap().id;
        read(&vault, own, 0.99);
        let open = vault.create_lead("Open", None).unwrap().id;
        read(&vault, open, 0.902);
        let resolved = vault.create_lead("Resolved", None).unwrap().id;
        read(&vault, resolved, 0.99);
        let node = |kind, id| NodeRef { kind, id };
        for (from, to) in [
            (node(NodeKind::Paper, linked), node(NodeKind::Finding, own)),
            (node(NodeKind::Paper, near), node(NodeKind::Lead, resolved)),
        ] {
            vault.create_link(from, to, LinkType::Related, "").unwrap();
        }

        let mut suggested = found(&mut vault, here, Some(MODEL));
        assert_eq!(suggested.pop(), Some((cited, vec![Reason::CitedByThis])));
        suggested.sort_by_key(|(id, _)| *id);
        let mut close = [near, of_far, open].map(|id| (id, vec![Reason::SimilarMeaning]));
        close.sort_by_key(|(id, _)| *id);
        assert_eq!(suggested, close);

        // From the other end it reads the other way round; without the model, only what's certain.
        read(&vault, cited, 1.0);
        let back = found(&mut vault, cited, None);
        assert_eq!(back, [(here, vec![Reason::CitesThis])]);
    }

    #[test]
    fn the_strongest_reason_comes_first_and_the_score_is_docs_08s() {
        let (mut vault, here) = vault();
        let details = json!({
            "authors": "[{\"name\": \"Michael H. Bloch\", \"orcid\": null}]",
            "mesh_terms": "[{\"name\": \"Melatonin\", \"major\": true}]",
            "referenced_works": "[\"W1\", \"W2\", \"W3\"]",
        });
        let near = paper(&mut vault, details.clone());
        for (field, value) in details.as_object().unwrap() {
            vault
                .set_field(Kind::Paper, here, field, value.clone())
                .unwrap();
        }
        let top = vault.create_category("Sleep", None).unwrap();
        let [melatonin, insomnia] =
            ["Melatonin", "Insomnia"].map(|name| vault.create_category(name, Some(top)).unwrap());
        vault.add_to_category(here, melatonin).unwrap();
        vault.add_to_category(near, insomnia).unwrap();

        let score = |vault: &Vault| {
            let nodes = NodeRef {
                kind: NodeKind::Paper,
                id: near,
            };
            (vault.suggested[&(here, nodes)].score * 1000.0).round() / 1000.0
        };
        let why = |vault: &mut Vault| -> Vec<(Reason, Option<String>)> {
            let items = vault.related(here, Some(MODEL)).unwrap();
            items[0]
                .why
                .iter()
                .map(|w| (w.reason, w.name.clone()))
                .collect()
        };
        let bloch = (Reason::SharedAuthor, Some("Michael H. Bloch".to_owned()));
        let sleep = (Reason::SameCategory, Some("Sleep".to_owned()));
        // Not read yet: the details stand alone. They share only the top category (0.5).
        assert_eq!(why(&mut vault), [sleep.clone(), bloch.clone()]);
        assert_eq!(score(&vault), 0.275); // .15 × .5 + .10 × 1 + .10 × .5 + .05
        read(&vault, near, 0.93);
        let similar = (Reason::SimilarMeaning, None);
        assert_eq!(why(&mut vault), [similar.clone(), sleep, bloch.clone()]);
        assert_eq!(score(&vault), 0.875);
        // A category further down is the one they share.
        vault.add_to_category(near, melatonin).unwrap();
        let deeper = (Reason::SameCategory, Some("Melatonin".to_owned()));
        assert_eq!(why(&mut vault), [similar, deeper, bloch]);
        assert_eq!(score(&vault), 0.95);
    }

    #[test]
    fn names_agree_as_far_as_both_spell_them() {
        let person = |name: &str, orcid: Option<&str>| {
            Person::from(Author {
                name: name.into(),
                orcid: orcid.map(Into::into),
            })
        };
        let same = |a, b| person(a, None).is(&person(b, None));
        assert!(same("Michael H. Bloch", "MH Bloch"));
        assert!(same("M Bloch", "Michael H Bloch"));
        assert!(same("Eduardo Ferracioli-Oda", "E Ferracioli-Oda"));
        assert!(same("Cochrane", "Cochrane"));
        assert!(!same("Wei Wang", "Dan Wang"));
        assert!(!same("Michael H. Bloch", "Michael J. Bloch"));
        assert!(!same("Cochrane", "Archie Cochrane"));
        assert!(!same("", ""));
        let (a, b) = (person("Wei Wang", Some("1")), person("Wei Wang", Some("2")));
        assert!(!a.is(&b));
        assert!(a.is(&person("W. Wang", Some("1"))));
    }

    #[test]
    fn every_answer_is_logged_with_what_the_score_saw_and_undo_takes_it_back() {
        let (mut vault, here) = vault();
        let lead = vault.create_lead("A claim", None).unwrap().id;
        let other = paper(&mut vault, json!({"title": "Other", "year": 2020}));
        read(&vault, lead, 0.95);
        read(&vault, other, 0.94);
        let shown = |kind, id, rank| Shown {
            node: NodeRef { kind, id },
            rank,
        };
        let (claim, paper) = (
            shown(NodeKind::Lead, lead, 1),
            shown(NodeKind::Paper, other, 2),
        );
        let context = SuggestedIn::OnSave;
        // Nothing was suggested yet, so there's nothing to answer.
        assert!(vault.dismiss_related(here, context, paper).is_err());
        assert_eq!(found(&mut vault, here, Some(MODEL)).len(), 2);

        // Linked, the other way round: the lead is resolved, and the link knows where it came from.
        let made = vault.link_related(here, context, claim, LinkType::Supports, true, "Mine");
        let made = made.unwrap();
        assert_eq!((made.link.from.id, made.link.to.id), (lead, here));
        assert_eq!(
            (made.resolved, made.link.note.as_str()),
            (Some(lead), "Mine")
        );
        let from: (String, bool) = vault
            .conn
            .query_row(
                "SELECT origin, suggestion_event_id = (SELECT id FROM suggestion_event) FROM link",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(from, ("from_suggestion".to_owned(), true));
        // A refused link logs nothing.
        let twice = vault.link_related(here, context, claim, LinkType::Supports, true, "");
        assert!(twice.is_err());
        vault.delete_link(made.link.id).unwrap();
        vault.restore_link(made.link.id).unwrap();
        // A link you made yourself isn't an answer.
        let own = vault
            .create_link(claim.node, paper.node, LinkType::Related, "")
            .unwrap();
        vault.delete_link(own.link.id).unwrap();

        // Set aside from one end, gone from both, until Undo.
        vault.ignore_related(here, context, &[paper]).unwrap();
        vault.dismiss_related(here, context, paper).unwrap();
        vault.dismiss_related(here, context, paper).unwrap();
        assert_eq!(found(&mut vault, here, Some(MODEL)), []);
        let back: Vec<Uuid> = found(&mut vault, other, Some(MODEL))
            .into_iter()
            .map(|f| f.0)
            .collect();
        assert!(!back.contains(&here));
        vault.restore_related(here, paper.node).unwrap();
        vault.restore_related(here, paper.node).unwrap();
        assert_eq!(found(&mut vault, here, Some(MODEL)).len(), 1);

        let supports = || Some("supports".to_owned());
        let expected = [
            (lead, "linked", supports(), 1),
            (lead, "undone", None, 1),
            (lead, "linked", supports(), 1),
            (other, "ignored", None, 2),
            (other, "dismissed", None, 2),
            (other, "undone", None, 2),
        ];
        let expected =
            expected.map(|(id, decision, kind, rank)| (id, decision.to_owned(), kind, rank));
        assert_eq!(answers(&vault), expected);
        // Undo keeps what was seen when the answer was given.
        let kept: (u32, String, String) = vault
            .conn
            .query_row(
                "SELECT count(DISTINCT features || score || context || scorer_version), context,
                     features FROM suggestion_event WHERE candidate_id = ?1",
                [other.to_string()],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!((kept.0, kept.1.as_str()), (1, "on_save"));
        let features: Value = serde_json::from_str(&kept.2).unwrap();
        assert!((features["cosine"].as_f64().unwrap() - 0.94).abs() < 1e-6);
        assert_eq!(
            (&features["sim"], &features["model"]),
            (&json!(1.0), &json!(MODEL))
        );
    }

    /// An answer stays as it was given: no other op touches the log.
    #[test]
    fn the_log_is_append_only() {
        let (mut vault, here) = vault();
        let other = paper(&mut vault, json!({"title": "Other"}));
        read(&vault, other, 0.95);
        vault.related(here, Some(MODEL)).unwrap();
        let node = NodeRef {
            kind: NodeKind::Paper,
            id: other,
        };
        let shown = [Shown { node, rank: 1 }];
        vault
            .ignore_related(here, SuggestedIn::Processing, &shown)
            .unwrap();
        let sql = "SELECT id FROM suggestion_event";
        let event = vault
            .conn
            .query_row(sql, [], |row| id_at(row, 0))
            .unwrap()
            .unwrap();
        let kind = Kind::SuggestionEvent;
        assert!(
            vault
                .set_field(kind, event, "decision", json!("linked"))
                .is_err()
        );
        assert!(vault.delete(kind, event).is_err());
        assert!(vault.create(kind, Default::default()).is_err());
        assert!(
            vault
                .transact(|w| w.append(Kind::Paper, json!({})))
                .is_err()
        );
        assert_eq!(answers(&vault).len(), 1);
    }
}
