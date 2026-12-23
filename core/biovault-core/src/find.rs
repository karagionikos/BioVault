//! Vault search (F-10, D211): by your words and by meaning, one list.

use std::collections::{BTreeSet, HashMap, HashSet};

use rusqlite::Connection;
use serde::Serialize;
use serde_json::json;
use specta::Type;
use tokenizers::NormalizedString;
use uuid::Uuid;

use crate::{
    Nullable, Result, db::id_at, findings, leads::Lead, ml::reader::cosines, papers::PaperRow,
    vault::Vault,
};

/// Text with the words that matched marked.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Piece {
    pub text: String,
    pub hit: bool,
}

/// Where the words were found. `Meaning`: none of them is in it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Type)]
pub enum MatchedIn {
    Title,
    Abstract,
    KeyResult,
    Takeaway,
    Note,
    Claim,
    Authors,
    Year,
    Meaning,
}

impl MatchedIn {
    /// The search table's fields (migration 0007), the one a row says first leading.
    const FIELDS: [(&str, MatchedIn); 8] = [
        ("title", MatchedIn::Title),
        ("claim", MatchedIn::Claim),
        ("takeaway", MatchedIn::Takeaway),
        ("key_result", MatchedIn::KeyResult),
        ("note", MatchedIn::Note),
        ("abstract", MatchedIn::Abstract),
        ("authors", MatchedIn::Authors),
        ("year", MatchedIn::Year),
    ];
}

/// A result: a paper (its findings' matches are its own) or a lead.
#[derive(Clone, Debug, Serialize, Type)]
pub struct VaultHit {
    pub paper: Nullable<PaperRow>,
    pub lead: Nullable<Lead>,
    /// The title, or the claim, whole.
    pub title: Vec<Piece>,
    pub matched: MatchedIn,
    /// The finding it's in, and its place among the paper's, from 1.
    pub finding: Nullable<Uuid>,
    pub number: Nullable<u32>,
    /// Up to about 160 characters around the words, "…" where it's cut. Empty for `Claim`, `Year` and `Meaning`.
    pub snippet: Vec<Piece>,
}

#[derive(Clone, Debug, Serialize, Type)]
pub struct VaultFound {
    /// The best match first, at most 200.
    pub hits: Vec<VaultHit>,
    /// More matched than the 200 shown.
    pub more: bool,
}

const MOST: usize = 200;

/// How close in meaning is close enough, and the most that meaning alone adds (D225).
/// shortcut: one floor on the plain cosine lets some unrelated papers in, so only the closest 20
/// count; subtracting the average fingerprint first told them apart better (docs/08 § 1), if this
/// brings too much noise in a large vault.
const FLOOR: f64 = 0.76;
const BY_MEANING: usize = 20;

/// How long a snippet is, and how much of it comes before the first match, in characters.
const SNIPPET: usize = 160;
const BEFORE: usize = 50;

/// Where a text belongs: the paper or the lead it's found as, the finding it's in, and its place
/// in reading order.
struct Place {
    item: Uuid,
    finding: Option<Uuid>,
    at: usize,
}

/// Every live text's place by the id the search table and the fingerprints use: a paper, a lead, a
/// block (its words), a finding (its meaning). `within`: only these papers', and no leads.
fn places(conn: &Connection, within: Option<&HashSet<Uuid>>) -> Result<HashMap<Uuid, Place>> {
    let mut stmt = conn.prepare_cached(
        "SELECT id, id, NULL, 0 FROM paper WHERE deleted_at IS NULL
         UNION ALL SELECT id, id, NULL, 1 FROM lead WHERE deleted_at IS NULL
         UNION ALL SELECT * FROM (
             SELECT b.id, p.id, f.id, 0 FROM block b
             JOIN finding f ON f.id = b.finding_id JOIN paper p ON p.id = f.paper_id
             WHERE b.deleted_at IS NULL AND f.deleted_at IS NULL AND p.deleted_at IS NULL
             ORDER BY f.\"order\", f.id, b.\"order\", b.id
         )",
    )?;
    let mut rows = stmt.query([])?;
    let mut places = HashMap::new();
    while let Some(row) = rows.next()? {
        let id = |i| Ok::<_, rusqlite::Error>(id_at(row, i)?.unwrap_or_default());
        let (item, finding, lead) = (id(1)?, id_at(row, 2)?, row.get(3)?);
        if within.is_some_and(|papers| lead || !papers.contains(&item)) {
            continue;
        }
        let at = places.len();
        for node in [Some(id(0)?), finding].into_iter().flatten() {
            places.entry(node).or_insert(Place { item, finding, at });
        }
    }
    Ok(places)
}

/// The papers filed in a category, and with `sub` in those under it.
fn filed(conn: &Connection, category: Uuid, sub: bool) -> Result<HashSet<Uuid>> {
    let mut stmt = conn.prepare_cached(
        "WITH RECURSIVE under (id) AS (
             SELECT ?1 UNION SELECT c.id FROM category c JOIN under u ON c.parent_id = u.id
                 WHERE ?2 AND c.deleted_at IS NULL
         )
         SELECT paper_id FROM membership WHERE category_id IN (SELECT id FROM under)",
    )?;
    let ids = stmt.query_map((category.to_string(), sub), |row| id_at(row, 0))?;
    let ids = ids.filter_map(rusqlite::Result::transpose);
    Ok(ids.collect::<rusqlite::Result<_>>()?)
}

fn is_accent(c: char) -> bool {
    ('\u{300}'..='\u{36f}').contains(&c)
}

/// A text's words: letters and digits with their accents.
pub(crate) fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric() && !is_accent(c))
        .filter(|word| word.contains(char::is_alphanumeric))
}

/// A word without its case and accents.
pub(crate) fn plain(word: &str) -> String {
    if word.is_ascii() {
        return word.to_ascii_lowercase();
    }
    let mut word = NormalizedString::from(word);
    word.nfd().filter(|c| !is_accent(c)).lowercase();
    word.get().to_owned()
}

/// A word quoted for SQLite, or it would read some as its own (OR, NOT).
fn quoted(word: &str) -> String {
    format!("\"{word}\"")
}

/// The items `term` is in, by its stem, with how well its best field matches.
fn matching(
    conn: &Connection,
    places: &HashMap<Uuid, Place>,
    term: &str,
) -> Result<HashMap<Uuid, f64>> {
    let mut stmt =
        conn.prepare_cached("SELECT node, -bm25(words) FROM words WHERE words MATCH ?1")?;
    let mut rows = stmt.query([term])?;
    let mut found = HashMap::new();
    while let Some(row) = rows.next()? {
        if let Some(place) = places.get(&id_at(row, 0)?.unwrap_or_default()) {
            let score: f64 = row.get(1)?;
            let best = found.entry(place.item).or_insert(score);
            *best = best.max(score);
        }
    }
    Ok(found)
}

/// A half-typed word for SQLite: its start, and the words it starts whose stem is shorter than it
/// is ("sorenes" of "sore"), which the index can't find by their start (D226).
fn started(conn: &Connection, places: &HashMap<Uuid, Place>, typed: &str) -> Result<String> {
    let start = format!("{}*", quoted(typed));
    let found = matching(conn, places, &start)?;
    let typed = plain(typed);
    let mut stmt = conn.prepare_cached("SELECT node, text FROM words")?;
    let mut rows = stmt.query([])?;
    let mut any = BTreeSet::from([start]);
    while let Some(row) = rows.next()? {
        let place = places.get(&id_at(row, 0)?.unwrap_or_default());
        if place.is_some_and(|place| !found.contains_key(&place.item)) {
            let text = row.get_ref(1)?.as_str().unwrap_or_default(); // a paper without an abstract
            let of = words(text).map(plain).filter(|w| w.starts_with(&typed));
            any.extend(of.map(|word| quoted(&word)));
        }
    }
    Ok(any.into_iter().collect::<Vec<_>>().join(" OR "))
}

/// Adds a word's matches to those of the words before it: an item has every word.
fn both(before: &HashMap<Uuid, f64>, word: &HashMap<Uuid, f64>) -> HashMap<Uuid, f64> {
    let both = before
        .iter()
        .filter_map(|(id, a)| Some((*id, a + word.get(id)?)));
    both.collect()
}

/// `scored` as a list, the best first; the newest of equals (ids are made in time order).
fn ranked(scored: HashMap<Uuid, f64>) -> Vec<(Uuid, f64)> {
    let mut all: Vec<_> = scored.into_iter().collect();
    all.sort_by(|a, b| b.1.total_cmp(&a.1).then(b.0.cmp(&a.0)));
    all
}

/// What `highlight` puts around each match: characters no text has.
const MARKS: [char; 2] = ['\u{1}', '\u{2}'];

/// A highlighted text's characters, each with whether it's in a match.
fn marked(text: &str) -> Vec<(char, bool)> {
    let mut hit = false;
    let mut marked = Vec::new();
    for c in text.chars() {
        match MARKS.iter().position(|mark| *mark == c) {
            Some(end) => hit = end == 0,
            None if c.is_whitespace() => marked.push((' ', hit)),
            None => marked.push((c, hit)),
        }
    }
    marked
}

fn pieces(marked: impl IntoIterator<Item = (char, bool)>) -> Vec<Piece> {
    let mut pieces: Vec<Piece> = Vec::new();
    for (c, hit) in marked {
        match pieces.last_mut().filter(|piece| piece.hit == hit) {
            Some(piece) => piece.text.push(c),
            None => pieces.push(Piece {
                text: c.to_string(),
                hit,
            }),
        }
    }
    pieces
}

/// About `SNIPPET` characters around the first match, cut between words.
fn snippet(text: &str) -> Vec<Piece> {
    let all = marked(text);
    let first = all.iter().position(|(_, hit)| *hit).unwrap_or(0);
    let mut from = first
        .saturating_sub(BEFORE)
        .min(all.len().saturating_sub(SNIPPET));
    let mut to = (from + SNIPPET).min(all.len());
    let space = |i: &usize| all[*i].0 == ' ';
    if from > 0 {
        from = (from..first).find(space).map_or(first, |i| i + 1);
    }
    if to < all.len() {
        to = (first..to).rev().find(space).unwrap_or(to);
    }
    let cut = |cut: bool| cut.then_some(('…', false));
    pieces(
        cut(from > 0)
            .into_iter()
            .chain(all[from..to].iter().copied())
            .chain(cut(to < all.len())),
    )
}

/// The authors, one per line, as a row writes them: all of them, the matching ones' surnames marked.
fn names(text: &str) -> Vec<Piece> {
    let mut all = Vec::new();
    for (i, line) in text.lines().enumerate() {
        if i > 0 {
            all.extend([(',', false), (' ', false)]);
        }
        let marked = marked(line);
        let hit = marked.iter().any(|(_, hit)| *hit);
        let name: String = marked.into_iter().map(|(c, _)| c).collect();
        let short = short_name(&name);
        let surname = match short == name {
            true => short.len(),
            false => short.rfind(' ').unwrap_or(short.len()),
        };
        all.extend(short.char_indices().map(|(at, c)| (c, hit && at < surname)));
    }
    pieces(all)
}

/// "Michael H. Bloch" as "Bloch MH": `shortName` of app/src/lib/format.ts, whose tests this passes.
fn short_name(name: &str) -> String {
    const PARTICLES: [&str; 14] = [
        "van", "von", "der", "den", "de", "da", "di", "du", "le", "la", "dos", "del", "ten", "ter",
    ];
    const GROUP: [&str; 17] = [
        "group",
        "consortium",
        "collaboration",
        "investigators",
        "society",
        "committee",
        "network",
        "team",
        "association",
        "working",
        "study",
        "and",
        "of",
        "for",
        "on",
        "the",
        "&",
    ];
    let words: Vec<&str> = name.split_whitespace().collect();
    let group = |word: &&str| {
        let mut parts = word.split(|c: char| !c.is_alphanumeric());
        parts.any(|part| GROUP.contains(&part.to_lowercase().as_str()))
    };
    if words.len() < 2 || words.len() > 5 || words.iter().any(group) {
        return words.join(" ");
    }
    let mut split = words.len() - 1;
    while split > 0 && PARTICLES.contains(&words[split - 1]) {
        split -= 1;
    }
    // "Franco De Crescenzo", but "Di Wang": a capitalised one needs a given name before it.
    while split > 1 && PARTICLES.contains(&words[split - 1].to_lowercase().as_str()) {
        split -= 1;
    }
    let (given, surname) = words.split_at(split);
    let mut initials = String::new();
    for part in given.iter().flat_map(|w| w.split('-')) {
        let part = part.replace('.', "");
        match part.chars().count() <= 3 && part.chars().all(char::is_uppercase) {
            true => initials.push_str(&part),
            false => initials.extend(part.chars().next().into_iter().flat_map(char::to_uppercase)),
        }
    }
    match initials.is_empty() {
        true => surname.join(" "),
        false => format!("{} {initials}", surname.join(" ")),
    }
}

/// The best field of an item that has any of the words.
struct Best {
    /// Its place in `MatchedIn::FIELDS`, then in reading order: the lowest is the one a row says.
    order: (usize, usize),
    matched: MatchedIn,
    finding: Option<Uuid>,
    /// Highlighted.
    text: String,
}

impl Vault {
    /// Vault search (F-10, D211). An item matches when it has every word of the query, by its stem
    /// and without its accents, in any of its fields; the last one, still being typed, also by its
    /// start while it matches nothing whole. Those come first, then what only means the same.
    /// `meaning`: the query as the query model read it, and the model it's compared with.
    /// `category`: only papers filed there, and with `sub` under it.
    pub fn search(
        &self,
        query: &str,
        meaning: Option<(&str, &[f32])>,
        category: Option<Uuid>,
        sub: bool,
    ) -> Result<VaultFound> {
        let mut typed: Vec<&str> = words(query).collect();
        let Some(last) = typed.pop() else {
            return Ok(VaultFound {
                hits: Vec::new(),
                more: false,
            });
        };
        let conn = &self.conn;
        let within = category
            .map(|category| filed(conn, category, sub))
            .transpose()?;
        let places = places(conn, within.as_ref())?;

        let mut terms: Vec<String> = typed.into_iter().map(quoted).collect();
        let mut before = None;
        for term in &terms {
            let found = matching(conn, &places, term)?;
            before = Some(before.map_or_else(|| found.clone(), |before| both(&before, &found)));
        }
        let with_before = |found: HashMap<Uuid, f64>| match &before {
            Some(before) => both(before, &found),
            None => found,
        };
        terms.push(quoted(last));
        let mut words = with_before(matching(conn, &places, &quoted(last))?);
        if words.is_empty() {
            let start = started(conn, &places, last)?;
            words = with_before(matching(conn, &places, &start)?);
            terms.push(start);
        }

        let mut nearest: HashMap<Uuid, (f64, Option<Uuid>)> = HashMap::new();
        if let Some((model, vector)) = meaning {
            for (node, cosine) in cosines(conn, model, vector)? {
                let Some(place) = places.get(&node).filter(|_| cosine >= FLOOR) else {
                    continue;
                };
                let best = nearest.entry(place.item).or_insert((cosine, place.finding));
                if cosine > best.0 {
                    *best = (cosine, place.finding);
                }
            }
        }
        let by_meaning = ranked(nearest.iter().map(|(id, near)| (*id, near.0)).collect());

        // Two rankings whose scores don't compare: each item counts by its places in them
        // (reciprocal rank fusion). What has your words comes before what doesn't.
        let mut order: HashMap<Uuid, f64> = HashMap::new();
        for (rank, (id, _)) in ranked(words).into_iter().enumerate() {
            order.insert(id, 1.0 + 1.0 / (60 + rank) as f64);
        }
        for (rank, (id, _)) in by_meaning.into_iter().take(BY_MEANING).enumerate() {
            *order.entry(id).or_default() += 1.0 / (60 + rank) as f64;
        }
        let more = order.len() > MOST;
        let shown: Vec<Uuid> = ranked(order)
            .into_iter()
            .map(|(id, _)| id)
            .take(MOST)
            .collect();

        let (titles, mut best) = self.fields(&places, &shown, &terms.join(" OR "))?;
        let mut papers = self.papers_by_id(&shown)?;
        let mut hits = Vec::new();
        for id in shown {
            let paper = papers.remove(&id);
            let lead = match paper {
                Some(_) => None,
                None => Some(self.lead(id)?),
            };
            let title = paper
                .as_ref()
                .map(|p| &p.title)
                .or(lead.as_ref().map(|l| &l.text));
            let title = titles
                .get(&id)
                .or(title)
                .map(String::as_str)
                .unwrap_or_default();
            let (matched, finding, text) = match best.remove(&id) {
                Some(best) => (best.matched, best.finding, best.text),
                None => {
                    let finding = nearest.get(&id).and_then(|near| near.1);
                    (MatchedIn::Meaning, finding, String::new())
                }
            };
            let number = match finding {
                Some(finding) => findings::findings_of(conn, id, None)?
                    .iter()
                    .position(|(id, _)| *id == finding)
                    .map(|i| i as u32 + 1),
                None => None,
            };
            hits.push(VaultHit {
                title: pieces(marked(title)),
                matched,
                finding,
                number,
                snippet: match matched {
                    MatchedIn::Claim | MatchedIn::Year | MatchedIn::Meaning => Vec::new(),
                    MatchedIn::Authors => names(&text),
                    _ => snippet(&text),
                },
                paper,
                lead,
            });
        }
        Ok(VaultFound { hits, more })
    }

    /// Of the items shown, the titles and claims that have any of the words, and the field each
    /// item's row says.
    fn fields(
        &self,
        places: &HashMap<Uuid, Place>,
        shown: &[Uuid],
        any: &str,
    ) -> Result<(HashMap<Uuid, String>, HashMap<Uuid, Best>)> {
        let shown: HashSet<&Uuid> = shown.iter().collect();
        let texts = places
            .iter()
            .filter(|(_, place)| shown.contains(&place.item));
        let texts: Vec<&Uuid> = texts.map(|(node, _)| node).collect();
        let mut stmt = self.conn.prepare_cached(
            "SELECT node, field, highlight(words, 2, char(1), char(2)) FROM words
             WHERE words MATCH ?1 AND node IN (SELECT value FROM json_each(?2))",
        )?;
        let mut rows = stmt.query([any, &json!(texts).to_string()])?;
        let (mut titles, mut fields) = (HashMap::new(), HashMap::new());
        while let Some(row) = rows.next()? {
            let place = &places[&id_at(row, 0)?.unwrap_or_default()];
            let field: String = row.get(1)?;
            let Some(rank) = MatchedIn::FIELDS.iter().position(|(key, _)| *key == field) else {
                continue; // a sketch (P3)
            };
            let (_, matched) = MatchedIn::FIELDS[rank];
            let best = Best {
                order: (rank, place.at),
                matched,
                finding: place.finding,
                text: row.get(2)?,
            };
            if matches!(matched, MatchedIn::Title | MatchedIn::Claim) {
                titles.insert(place.item, best.text.clone());
            }
            match fields.get(&place.item) {
                Some(Best { order, .. }) if *order <= best.order => {}
                _ => _ = fields.insert(place.item, best),
            }
        }
        Ok((titles, fields))
    }
}

#[cfg(test)]
mod tests {
    use std::{path::Path, time::Instant};

    use serde_json::Value;

    use super::*;
    use crate::{findings::BlockKind, oplog::Kind};

    const MODEL: &str = "test";

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn paper(vault: &mut Vault, fields: Value) -> Uuid {
        let fields = fields.as_object().unwrap().clone();
        vault.create(Kind::Paper, fields).unwrap()
    }

    fn search(vault: &Vault, query: &str) -> Vec<VaultHit> {
        vault.search(query, None, None, false).unwrap().hits
    }

    fn ids(hits: &[VaultHit]) -> Vec<Uuid> {
        let id =
            |hit: &VaultHit| (hit.paper.as_ref().map(|p| p.id)).or(hit.lead.as_ref().map(|l| l.id));
        hits.iter().filter_map(id).collect()
    }

    /// Pieces as one line, the marked words in brackets.
    fn line(pieces: &[Piece]) -> String {
        let piece = |p: &Piece| match p.hit {
            true => format!("[{}]", p.text),
            false => p.text.clone(),
        };
        pieces.iter().map(piece).collect()
    }

    #[test]
    fn every_word_is_found_by_its_stem_in_any_field() {
        let mut vault = vault();
        let riemann = paper(
            &mut vault,
            json!({"title": "Insomnia and Café visits", "year": 2023,
                   "abstract": "Patients slept badly.",
                   "authors": "[{\"name\": \"Dieter Riemann\"}, {\"name\": \"Colin A. Espie\"}]"}),
        );
        let other = paper(
            &mut vault,
            json!({"title": "Diets", "abstract": "No sleep here."}),
        );
        let blank = vault
            .create_finding(other, None, "Less", "Nothing")
            .unwrap()
            .id;
        let finding = vault.create_finding(other, Some(blank), "Fasting works", "Eat early");
        let finding = finding.unwrap().id;
        let note = vault.add_block(finding, BlockKind::Note, None, None, "Ask about glucose");
        let lead = vault.create_lead("Naps help insomniacs", None).unwrap().id;

        let one = |query: &str| {
            let hits = search(&vault, query);
            assert_eq!(hits.len(), 1, "{query}");
            let hit = &hits[0];
            (
                ids(&hits)[0],
                hit.matched,
                hit.number,
                line(&hit.title),
                line(&hit.snippet),
            )
        };
        let whole = "Insomnia and Café visits".to_owned();
        let sleep = "Patients [slept] badly.".to_owned();
        assert_eq!(
            one("slept"),
            (riemann, MatchedIn::Abstract, None, whole.clone(), sleep)
        );
        let title = "Insomnia and [Café] [visits]".to_owned();
        assert_eq!(
            one("CAFE visit"),
            (riemann, MatchedIn::Title, None, title.clone(), title)
        );
        let names = "[Riemann] D, Espie CA".to_owned();
        assert_eq!(
            one("riemann 2023"),
            (riemann, MatchedIn::Authors, None, whole.clone(), names)
        );
        assert_eq!(
            one("2023"),
            (riemann, MatchedIn::Year, None, whole, String::new())
        );
        // Across fields, the row says the title.
        assert_eq!(one("riemann, insomnia!").1, MatchedIn::Title);
        // A finding's words are its paper's, and the row opens it.
        let glucose = "Ask about [glucose]".to_owned();
        let diets = || "Diets".to_owned();
        assert_eq!(
            one("glucose"),
            (other, MatchedIn::Note, Some(2), diets(), glucose)
        );
        assert_eq!(search(&vault, "glucose")[0].finding, Some(finding));
        let early = "Eat [early]".to_owned();
        assert_eq!(
            one("early fasting"),
            (other, MatchedIn::Takeaway, Some(2), diets(), early)
        );
        let claim = "[Naps] help insomniacs".to_owned();
        assert_eq!(
            one("nap"),
            (lead, MatchedIn::Claim, None, claim, String::new())
        );
        // The word you're typing is found by its start, until it's a word of its own.
        assert_eq!(one("glucos").0, other);
        assert_eq!(one("insomnia caf").0, riemann);
        assert_eq!(search(&vault, "sle").len(), 2);
        for nothing in [
            "",
            " ?! ",
            "sleep nowhere",
            "\"",
            "glucose OR nap",
            "nap NOT glucose",
        ] {
            assert!(search(&vault, nothing).is_empty(), "{nothing}");
        }

        // Your edits, Trash and Undo are followed at once.
        let note = note.unwrap();
        vault
            .set_block_text(note.id, "Ask about insulin", &note.version)
            .unwrap();
        assert!(search(&vault, "glucose").is_empty());
        assert_eq!(ids(&search(&vault, "insulin")), [other]);
        vault.delete(Kind::Finding, finding).unwrap();
        assert!(search(&vault, "insulin").is_empty());
        vault.restore(Kind::Finding, finding).unwrap();
        assert_eq!(ids(&search(&vault, "insulin")), [other]);
        vault.delete(Kind::Paper, other).unwrap();
        assert!(search(&vault, "insulin").is_empty());
    }

    /// Its stem is "sore": from "soren" on, only the word as it's spelled starts so (D226).
    #[test]
    fn a_word_is_found_at_every_letter_you_type() {
        let mut vault = vault();
        let sore = paper(&mut vault, json!({"title": "Muscle soreness"}));
        let block = vault.create_finding(sore, None, "", "Dizziness").unwrap();
        let line_of = |vault: &Vault, query: &str| {
            let hits = search(vault, query);
            assert_eq!(ids(&hits), [sore], "{query}");
            line(&hits[0].title)
        };
        for end in 1..="soreness".len() {
            let typed = format!("muscle {}", &"soreness"[..end]);
            assert_eq!(line_of(&vault, &typed), "[Muscle] [soreness]", "{typed}");
        }
        assert!(search(&vault, "sorenest").is_empty());
        // Beside a word whose stem starts so.
        let soren = paper(&mut vault, json!({"title": "Sorensen's score"}));
        assert_eq!(ids(&search(&vault, "soren")).len(), 2);
        vault.delete(Kind::Paper, soren).unwrap();
        // As it's spelled now, not before an edit.
        line_of(&vault, "dizzine");
        let takeaway = block.blocks.iter().find(|b| b.text == "Dizziness").unwrap();
        vault
            .set_block_text(takeaway.id, "Happiness", &takeaway.version)
            .unwrap();
        assert!(search(&vault, "dizzine").is_empty());
        line_of(&vault, "happine");
    }

    #[test]
    fn a_category_keeps_the_search_to_its_papers() {
        let mut vault = vault();
        let [a, b, _] =
            ["A", "B", "C"].map(|t| paper(&mut vault, json!({"title": format!("Sleep {t}")})));
        vault.create_lead("Sleep more", None).unwrap();
        let top = vault.create_category("Top", None).unwrap();
        let under = vault.create_category("Under", Some(top)).unwrap();
        vault.add_to_category(a, top).unwrap();
        vault.add_to_category(b, under).unwrap();
        let within = |category, sub| {
            let mut found = ids(&vault.search("sleep", None, category, sub).unwrap().hits);
            found.sort();
            found
        };
        assert_eq!(within(None, true).len(), 4);
        assert_eq!(within(Some(top), false), [a]);
        assert_eq!(within(Some(top), true), [a, b]);
        assert_eq!(within(Some(under), true), [b]);
    }

    #[test]
    fn what_only_means_the_same_comes_after_your_words() {
        let mut vault = vault();
        let papers = ["Soreness", "Muscle pain", "Muscle recovery", "Taxes"]
            .map(|title| paper(&mut vault, json!({ "title": title })));
        let [sore, pain, recovery, taxes] = papers;
        let of = vault
            .create_finding(sore, None, "", "Cold baths")
            .unwrap()
            .id;
        for (node, cosine) in [
            (sore, 0.78),
            (of, 0.85),
            (pain, 0.80),
            (recovery, 0.5),
            (taxes, 0.7),
        ] {
            vault.keep_for_test(node, MODEL, &[cosine, 0.0]);
        }
        let meaning = Some((MODEL, &[1.0, 0.0][..]));
        let hits = vault
            .search("muscle recovery", meaning, None, false)
            .unwrap()
            .hits;
        assert_eq!(ids(&hits), [recovery, sore, pain]);
        assert_eq!(hits[0].matched, MatchedIn::Title);
        // By the finding that is closest, where the row opens.
        assert_eq!(
            (hits[1].matched, hits[1].finding, hits[1].number),
            (MatchedIn::Meaning, Some(of), Some(1))
        );
        assert!(hits[1].snippet.is_empty());
        // One of your words is in it: that's what the row says.
        assert_eq!(
            (hits[2].matched, line(&hits[2].title)),
            (MatchedIn::Title, "[Muscle] pain".to_owned())
        );
    }

    #[test]
    fn a_snippet_is_cut_between_words_around_the_first_match() {
        let long = format!(
            "{}\u{1}here\u{2} {}",
            "before ".repeat(40),
            "after ".repeat(40)
        );
        let cut = line(&snippet(&long));
        assert!(
            cut.starts_with("…before ") && cut.ends_with(" after…"),
            "{cut}"
        );
        assert!(
            cut.contains(" [here] ") && cut.chars().count() <= SNIPPET + 4,
            "{cut}"
        );
        // At the end it reaches back instead, and a short text stays whole.
        let end = line(&snippet(&format!("{}\u{1}here\u{2}", "before ".repeat(40))));
        assert!(
            end.ends_with(" [here]") && end.chars().count() > 150,
            "{end}"
        );
        assert_eq!(line(&snippet("All\nof \u{1}it\u{2}")), "All of [it]");
        // One endless word is cut where it must be.
        assert!(line(&snippet(&"x".repeat(500))).ends_with("x…"));
    }

    /// The cases of `shortName` in app/src/lib/format.test.ts: a row and a snippet say one name.
    #[test]
    fn names_read_as_the_interface_writes_them() {
        for (name, short) in [
            ("Eduardo Ferracioli-Oda", "Ferracioli-Oda E"),
            ("E Ferracioli-Oda", "Ferracioli-Oda E"),
            ("Michael H. Bloch", "Bloch MH"),
            ("J.A. van der Berg", "van der Berg JA"),
            ("Franco De Crescenzo", "De Crescenzo F"),
            ("Eus J.W. Van Someren", "Van Someren EJW"),
            ("Di Wang", "Wang D"),
            ("Jean-Pierre Dupont", "Dupont JP"),
            (
                "European Sleep Research Society",
                "European Sleep Research Society",
            ),
            ("Cochrane", "Cochrane"),
            ("ΑΒ Παπαδόπουλος", "Παπαδόπουλος ΑΒ"),
        ] {
            assert_eq!(short_name(name), short);
        }
    }

    /// The contract's limits at docs/03's target size: search under 300 ms, Related under a second.
    #[test]
    #[ignore = "a speed check: cargo test --release -- --ignored a_thousand"]
    fn a_thousand_papers_answer_in_time() {
        let mut vault = vault();
        let words = [
            "sleep",
            "melatonin",
            "exercise",
            "memory",
            "insulin",
            "cortex",
            "trial",
        ];
        let word = |n: usize| words[(n * n + n / 7) % words.len()];
        let vector = |n: usize| -> Vec<f32> {
            let v: Vec<f32> = (0..768).map(|i| ((n * 31 + i * 17) as f32).sin()).collect();
            let norm = v.iter().map(|x| x * x).sum::<f32>().sqrt();
            v.iter().map(|x| x / norm).collect()
        };
        let mut first = None;
        for n in 0..1000 {
            let text: Vec<&str> = (0..250).map(|i| word(n + i)).collect();
            let names: Vec<Value> = (0..8)
                .map(|i| json!({"name": format!("Given{i} Surname{}", n * i)}))
                .collect();
            let refs: Vec<String> = (0..50)
                .map(|i| format!("W{}", (n * 7 + i) % 5000))
                .collect();
            let id = paper(
                &mut vault,
                json!({"title": format!("{} and {} {n}", word(n), word(n + 1)), "year": 2020,
                       "abstract": text.join(" "), "authors": json!(names).to_string(),
                       "referenced_works": json!(refs).to_string()}),
            );
            first.get_or_insert(id);
            vault.keep_for_test(id, MODEL, &vector(n));
            for i in 0..2 {
                let finding = vault.create_finding(id, None, word(n + i), "Mine, about sleep");
                vault.keep_for_test(finding.unwrap().id, MODEL, &vector(n + 1000 * (i + 1)));
            }
        }
        let query = vector(5);
        let mut slowest = [0, 0, 0, 0];
        let own = vault
            .create_finding(first.unwrap(), None, "", "Mine")
            .unwrap();
        let (block, mut version) = (own.blocks[0].id, own.blocks[0].version.clone());
        for _ in 0..5 {
            let at = Instant::now();
            let found = vault
                .search("sleep melaton", Some((MODEL, &query)), None, false)
                .unwrap();
            slowest[0] = at.elapsed().as_millis().max(slowest[0]);
            assert!(found.more && found.hits.len() == MOST);
            // Matches nothing, so every text is read.
            let at = Instant::now();
            assert!(search(&vault, "sleep zzz").is_empty());
            slowest[0] = at.elapsed().as_millis().max(slowest[0]);
            let at = Instant::now();
            vault.related(first.unwrap(), Some(MODEL)).unwrap();
            slowest[1] = at.elapsed().as_millis().max(slowest[1]);
            let at = Instant::now();
            let from = crate::links::NodeRef {
                kind: crate::links::NodeKind::Finding,
                id: own.id,
            };
            vault.link_targets(from, "sleep surname7", &[]).unwrap();
            slowest[2] = at.elapsed().as_millis().max(slowest[2]);
            let at = Instant::now();
            let text = format!("Typed {}", slowest[2]);
            version = vault
                .set_block_text(block, &text, &version)
                .unwrap()
                .version;
            slowest[3] = at.elapsed().as_millis().max(slowest[3]);
        }
        println!("search, related, Link to…, a save: {slowest:?} ms");
        assert!(slowest[0] < 250 && slowest[1] < 900, "{slowest:?}");
        assert!(slowest[2] < 250 && slowest[3] < 50, "{slowest:?}");
    }
}
