//! Category suggestions (F-09, D31, D175, D176): from a paper's OpenAlex topics and major MeSH
//! headings, the ones you've chosen a category for first. Nothing is added without your choice.

use std::cmp::Reverse;

use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::json;
use specta::Type;
use uuid::Uuid;

use crate::{
    Nullable, Result,
    categories::{self, NAME},
    db::id_at,
    oplog::{Action, Kind},
    vault::{Vault, Writer},
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum SuggestionSource {
    OpenalexTopic,
    Mesh,
}

impl SuggestionSource {
    /// As ops and tables name it (docs/03).
    fn key(self) -> &'static str {
        match self {
            SuggestionSource::OpenalexTopic => "openalex_topic",
            SuggestionSource::Mesh => "mesh",
        }
    }
}

/// A category suggestion (D175): learned, with `category` (yours, chosen `uses` times for this
/// topic or heading); or new, to go under `parent` (the top level when `null`).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Type)]
pub struct Suggestion {
    pub source: SuggestionSource,
    pub key: String,
    pub label: String,
    pub category: Nullable<Uuid>,
    pub parent: Nullable<Uuid>,
    pub uses: u32,
}

/// The suggestions shown, and those ignored on this paper (D176).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Type)]
pub struct Suggestions {
    pub shown: Vec<Suggestion>,
    pub ignored: Vec<Suggestion>,
}

/// The category you chose most for a topic or heading, and how often.
fn learned(conn: &Connection, source: &str, key: &str) -> Result<Option<(Uuid, u32)>> {
    let found = conn.query_row(
        "SELECT t.category_id, t.times_used FROM topic_mapping t
         JOIN category c ON c.id = t.category_id
         WHERE t.source = ?1 AND t.source_key = ?2 AND c.deleted_at IS NULL
         ORDER BY t.times_used DESC, c.created_at DESC LIMIT 1",
        [source, key],
        |row| Ok((id_at(row, 0)?.unwrap_or_default(), row.get(1)?)),
    );
    Ok(found.optional()?)
}

/// The adds that ignored a suggestion on a paper; with none, it isn't ignored.
fn ignores(conn: &Connection, paper: Uuid, source: &str, key: &str) -> Result<Vec<String>> {
    let mut stmt = conn.prepare_cached(
        "SELECT added FROM ignored_suggestion
         WHERE paper_id = ?1 AND source = ?2 AND source_key = ?3",
    )?;
    let adds = stmt.query_map([&paper.to_string(), source, key], |row| row.get(0))?;
    Ok(adds.collect::<rusqlite::Result<_>>()?)
}

fn unignore(w: &mut Writer, paper: Uuid, source: &str, key: &str) -> Result<()> {
    let adds = ignores(&w.tx, paper, source, key)?;
    if adds.is_empty() {
        return Ok(());
    }
    let member = json!({ "source": source, "key": key, "adds": adds });
    let set = Some("ignored_suggestions");
    w.op(Kind::Paper, paper, Action::RemoveMember, set, member, None)
}

impl Vault {
    /// A paper's suggestions: learned ones first, the most used leading, then its topics, best
    /// first, then its major MeSH headings (D175).
    pub fn suggest_categories(&self, paper: Uuid) -> Result<Suggestions> {
        let record = self.record_of(paper)?;
        let mut stmt = self.conn.prepare_cached(
            "SELECT id, name FROM category WHERE deleted_at IS NULL ORDER BY created_at",
        )?;
        let rows = stmt.query_map([], |row| {
            let name: String = row.get(1)?;
            Ok((id_at(row, 0)?.unwrap_or_default(), name.to_lowercase()))
        })?;
        let mine = rows.collect::<rusqlite::Result<Vec<(Uuid, String)>>>()?;
        // A topic's new category goes under yours named like its subfield, else its field. A MeSH
        // heading comes with no place in a tree, so it starts at the top level.
        let under = |name: &str| {
            let name = name.to_lowercase();
            mine.iter().find(|(_, n)| *n == name).map(|(id, _)| *id)
        };
        let mut topics = record.openalex_topics;
        topics.sort_by(|a, b| b.score.total_cmp(&a.score));
        let topics = topics.into_iter().map(|t| {
            let parent = under(&t.subfield).or_else(|| under(&t.field));
            (SuggestionSource::OpenalexTopic, t.id, t.name, parent)
        });
        let headings = (record.mesh_terms.into_iter().filter(|m| m.major))
            .map(|m| (SuggestionSource::Mesh, m.name.clone(), m.name, None));

        let mut all = Suggestions::default();
        for (source, key, label, parent) in topics.chain(headings) {
            let learned = learned(&self.conn, source.key(), &key)?;
            let ignored = !ignores(&self.conn, paper, source.key(), &key)?.is_empty();
            let suggestion = Suggestion {
                source,
                key,
                label,
                category: learned.map(|(id, _)| id),
                parent: parent.filter(|_| learned.is_none()),
                uses: learned.map_or(0, |(_, uses)| uses),
            };
            match ignored {
                true => all.ignored.push(suggestion),
                false => all.shown.push(suggestion),
            }
        }
        // Stable: topics and headings keep their own order after the learned ones.
        all.shown.sort_by_key(|s| Reverse(s.uses));
        Ok(all)
    }

    /// Adds a suggestion to the paper and learns it (D31): its learned category, or a new one
    /// under `parent`, called `name` if you renamed it. If you have a category of that name there,
    /// it's that one (D175). A topic's name can be longer than a category's: it's cut to fit.
    pub fn accept_suggestion(
        &mut self,
        paper: Uuid,
        source: SuggestionSource,
        key: &str,
        name: Option<&str>,
        parent: Option<Uuid>,
    ) -> Result<Uuid> {
        let all = self.suggest_categories(paper)?;
        let suggestion = (all.shown.into_iter().chain(all.ignored))
            .find(|s| s.source == source && s.key == key)
            .ok_or("That suggestion isn't there any more.")?;
        self.transact(|w| {
            let label: String = suggestion.label.chars().take(NAME).collect();
            let category = match (name, suggestion.category) {
                (None, Some(learned)) => learned,
                _ => categories::named_or_new(w, name.unwrap_or(&label), parent)?,
            };
            categories::add(w, paper, category, Some((source.key(), key)))?;
            unignore(w, paper, source.key(), key)?;
            Ok(category)
        })
    }

    /// Ignores a suggestion on this paper only (D176).
    pub fn ignore_suggestion(
        &mut self,
        paper: Uuid,
        source: SuggestionSource,
        key: &str,
    ) -> Result<()> {
        self.transact(|w| {
            if !ignores(&w.tx, paper, source.key(), key)?.is_empty() {
                return Ok(());
            }
            let member = json!({ "source": source.key(), "key": key });
            let set = Some("ignored_suggestions");
            w.op(Kind::Paper, paper, Action::AddMember, set, member, None)
        })
    }

    pub fn unignore_suggestion(
        &mut self,
        paper: Uuid,
        source: SuggestionSource,
        key: &str,
    ) -> Result<()> {
        self.transact(|w| unignore(w, paper, source.key(), key))
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;
    use crate::sources::{Mesh, Record, Topic};

    const TOPIC: SuggestionSource = SuggestionSource::OpenalexTopic;
    const MESH: SuggestionSource = SuggestionSource::Mesh;

    fn vault() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn topic(id: &str, name: &str, subfield: &str, score: f64) -> Topic {
        Topic {
            id: id.into(),
            name: name.into(),
            subfield: subfield.into(),
            field: "neuroscience".into(),
            domain: "Life Sciences".into(),
            score,
        }
    }

    fn paper(vault: &mut Vault, topics: Vec<Topic>) -> Uuid {
        let mesh = |name: &str, major| Mesh {
            name: name.into(),
            major,
        };
        let record = Record {
            openalex_topics: topics,
            mesh_terms: vec![mesh("Humans", false), mesh("Melatonin", true)],
            ..Record::default()
        };
        vault.save(&record).unwrap()
    }

    fn two_topics() -> Vec<Topic> {
        vec![
            topic("T2", "Sleep Disorders", "Neurology", 0.4),
            topic("T1", "Circadian Rhythms", "Endocrinology", 0.9),
        ]
    }

    fn keys(all: &[Suggestion]) -> Vec<&str> {
        all.iter().map(|s| s.key.as_str()).collect()
    }

    #[test]
    fn new_ones_find_their_place_and_learned_ones_come_first() {
        let mut vault = vault();
        let first = paper(&mut vault, two_topics());
        let field = vault.create_category("Neuroscience", None).unwrap();
        let subfield = vault.create_category("NEUROLOGY", None).unwrap();
        let shown = vault.suggest_categories(first).unwrap().shown;
        assert_eq!(keys(&shown), ["T1", "T2", "Melatonin"]);
        let parents: Vec<_> = shown.iter().map(|s| s.parent).collect();
        assert_eq!(parents, [Some(field), Some(subfield), None]);

        let sleep = vault
            .accept_suggestion(first, TOPIC, "T2", Some("Sleep"), Some(field))
            .unwrap();
        let accept = |vault: &mut Vault, paper| {
            let added = vault.accept_suggestion(paper, MESH, "Melatonin", None, None);
            added.unwrap()
        };
        let melatonin = accept(&mut vault, first);
        let categories = vault.processing(first).unwrap().categories;
        assert_eq!(categories, [sleep, melatonin]);

        let second = paper(&mut vault, two_topics());
        assert_eq!(accept(&mut vault, second), melatonin);
        let shown = vault.suggest_categories(second).unwrap().shown;
        assert_eq!(keys(&shown), ["Melatonin", "T2", "T1"]);
        let learned: Vec<_> = shown.iter().map(|s| (s.category, s.uses)).collect();
        assert_eq!(learned, [(Some(melatonin), 2), (Some(sleep), 1), (None, 0)]);
        // With its category in Trash, the heading is new again.
        vault.delete_category(melatonin).unwrap();
        let shown = vault.suggest_categories(second).unwrap().shown;
        assert_eq!(keys(&shown), ["T2", "T1", "Melatonin"]);
        assert_eq!(shown[2].category, None);
    }

    #[test]
    fn one_named_like_yours_is_yours_and_a_long_name_is_cut() {
        let mut vault = vault();
        let long = topic("T9", &"Long name ".repeat(8), "", 1.0);
        let id = paper(&mut vault, vec![long]);
        let mine = vault.create_category("melatonin", None).unwrap();
        let added = vault.accept_suggestion(id, MESH, "Melatonin", None, None);
        assert_eq!(added.unwrap(), mine);
        vault
            .accept_suggestion(id, TOPIC, "T9", None, None)
            .unwrap();
        let names: Vec<_> = vault.categories().unwrap();
        let cut = "Long name ".repeat(6);
        assert!(names.iter().any(|c| c.name == cut.trim_end()), "{names:?}");
        let other = vault.accept_suggestion(id, TOPIC, "T1", None, None);
        assert!(other.is_err(), "not one of this paper's");
    }

    #[test]
    fn an_ignored_one_stays_ignored_on_that_paper_until_you_add_it() {
        let mut vault = vault();
        let a = paper(&mut vault, two_topics());
        let b = paper(&mut vault, two_topics());
        vault.ignore_suggestion(a, TOPIC, "T1").unwrap();
        vault.ignore_suggestion(a, MESH, "Melatonin").unwrap();
        let all = vault.suggest_categories(a).unwrap();
        assert_eq!(keys(&all.shown), ["T2"]);
        assert_eq!(keys(&all.ignored), ["T1", "Melatonin"]);
        assert_eq!(vault.suggest_categories(b).unwrap().shown.len(), 3);
        vault.unignore_suggestion(a, TOPIC, "T1").unwrap();
        vault
            .accept_suggestion(a, MESH, "Melatonin", None, None)
            .unwrap();
        assert!(vault.suggest_categories(a).unwrap().ignored.is_empty());
    }
}
