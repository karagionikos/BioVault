//! Device-local values (docs/03 § Settings): kept in the `local` table, never ops, never synced.
//! Recent searches (D146), and until step 1.8 the contact email and API keys of step 1.3's form,
//! with the draft its Later keeps (D151, D161).

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::{Result, sources::Config, vault::Vault};

/// How many recent searches are kept (D146).
const RECENT: usize = 8;

/// A search you ran, for the Find papers page before a query (D146).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, Type)]
pub struct RecentSearch {
    pub query: String,
    /// How many results it found.
    pub count: u32,
    /// When (Unix ms).
    pub at: f64,
}

/// Step 1.3's form (D151): the contact email and the API keys, as kept on this device.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, Type)]
pub struct Settings {
    pub email: Option<String>,
    pub openalex_api_key: Option<String>,
    pub ncbi_api_key: Option<String>,
}

impl Settings {
    /// What the source clients send.
    pub fn config(&self) -> Config {
        Config {
            email: self.email.clone(),
            ncbi_api_key: self.ncbi_api_key.clone(),
            openalex_api_key: self.openalex_api_key.clone(),
        }
    }

    /// Each value trimmed, and empty ones gone.
    fn tidy(&self) -> Settings {
        let tidy = |v: &Option<String>| {
            v.as_deref()
                .map(str::trim)
                .filter(|v| !v.is_empty())
                .map(str::to_owned)
        };
        Settings {
            email: tidy(&self.email),
            openalex_api_key: tidy(&self.openalex_api_key),
            ncbi_api_key: tidy(&self.ncbi_api_key),
        }
    }
}

/// An email the sources will take (D151, D178): one `@`, a name that doesn't start or end with a
/// dot, a domain of dot-separated parts (letters, digits, dashes) that ends in two or more letters,
/// no spaces and no "..". The form says the same before saving. Whether it exists, no one can tell.
pub fn valid_email(email: &str) -> bool {
    let Some((name, domain)) = email.split_once('@') else {
        return false;
    };
    let parts: Vec<&str> = domain.split('.').collect();
    let part_ok = |p: &&str| {
        !p.is_empty()
            && !p.starts_with('-')
            && !p.ends_with('-')
            && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    };
    !name.is_empty()
        && !name.starts_with('.')
        && !name.ends_with('.')
        && !domain.contains('@')
        && !email.contains("..")
        && !email.contains(char::is_whitespace)
        && parts.len() > 1
        && parts.iter().all(part_ok)
        && parts
            .last()
            .is_some_and(|tld| tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic()))
}

impl Vault {
    /// A device-local value.
    pub fn local(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .conn
            .query_row("SELECT value FROM local WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .optional()?)
    }

    /// Sets a device-local value, or with `None` removes it.
    pub fn set_local(&self, key: &str, value: Option<&str>) -> Result<()> {
        match value {
            Some(value) => self.conn.execute(
                "INSERT OR REPLACE INTO local (key, value) VALUES (?1, ?2)",
                (key, value),
            )?,
            None => self
                .conn
                .execute("DELETE FROM local WHERE key = ?1", [key])?,
        };
        Ok(())
    }

    fn local_json<T: for<'de> Deserialize<'de> + Default>(&self, key: &str) -> Result<T> {
        Ok(self
            .local(key)?
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default())
    }

    fn set_local_json(&self, key: &str, value: &impl Serialize) -> Result<()> {
        self.set_local(key, Some(&serde_json::to_string(value)?))
    }

    /// Your last searches, newest first.
    pub fn recent_searches(&self) -> Result<Vec<RecentSearch>> {
        self.local_json("recent_searches")
    }

    /// Remembers a search and how many results it found; the same query again moves to the top.
    pub fn remember_search(&self, query: &str, count: u32, at: f64) -> Result<()> {
        let query = query.trim();
        if query.is_empty() {
            return Ok(());
        }
        let mut recent = self.recent_searches()?;
        recent.retain(|r| !r.query.eq_ignore_ascii_case(query));
        recent.insert(
            0,
            RecentSearch {
                query: query.to_owned(),
                count,
                at,
            },
        );
        recent.truncate(RECENT);
        self.set_local_json("recent_searches", &recent)
    }

    pub fn forget_search(&self, query: &str) -> Result<()> {
        let mut recent = self.recent_searches()?;
        recent.retain(|r| r.query != query);
        self.set_local_json("recent_searches", &recent)
    }

    pub fn clear_searches(&self) -> Result<()> {
        self.set_local("recent_searches", None)
    }

    /// The saved email and keys (D151).
    pub fn settings(&self) -> Result<Settings> {
        Ok(Settings {
            email: self.local("contact_email")?,
            openalex_api_key: self.local("openalex_api_key")?,
            ncbi_api_key: self.local("ncbi_api_key")?,
        })
    }

    /// Saves the form (Save). The email must be valid; the keys may be missing. The draft goes.
    pub fn save_settings(&self, settings: &Settings) -> Result<()> {
        let settings = settings.tidy();
        match &settings.email {
            Some(email) if valid_email(email) => {}
            _ => return Err("the contact email isn't a valid address".into()),
        }
        self.set_local("contact_email", settings.email.as_deref())?;
        self.set_local("openalex_api_key", settings.openalex_api_key.as_deref())?;
        self.set_local("ncbi_api_key", settings.ncbi_api_key.as_deref())?;
        self.set_local("settings_draft", None)
    }

    /// What Later kept of the form (D161): filled in next time, never used to search.
    pub fn settings_draft(&self) -> Result<Option<Settings>> {
        Ok(self
            .local("settings_draft")?
            .and_then(|text| serde_json::from_str(&text).ok()))
    }

    pub fn save_settings_draft(&self, draft: &Settings) -> Result<()> {
        self.set_local_json("settings_draft", &draft.tidy())
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    fn memory() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    #[test]
    fn recent_searches_keep_the_last_eight_newest_first() {
        let vault = memory();
        for i in 0..10 {
            vault
                .remember_search(&format!("query {i}"), i, i as f64)
                .unwrap();
        }
        vault.remember_search("QUERY 5", 50, 99.0).unwrap(); // moves to the top
        let recent = vault.recent_searches().unwrap();
        assert_eq!(recent.len(), 8);
        assert_eq!((recent[0].query.as_str(), recent[0].count), ("QUERY 5", 50));
        assert_eq!(recent[1].query, "query 9");
        vault.forget_search("query 9").unwrap();
        assert_eq!(vault.recent_searches().unwrap().len(), 7);
        vault.clear_searches().unwrap();
        assert!(vault.recent_searches().unwrap().is_empty());
        // Never an op.
        let ops: i64 = vault
            .conn
            .query_row("SELECT count(*) FROM op_log", [], |r| r.get(0))
            .unwrap();
        assert_eq!(ops, 0);
    }

    /// D151, D161: Save needs a valid email and no OpenAlex key; Later keeps a draft that never
    /// becomes a setting.
    #[test]
    fn the_form_saves_with_a_valid_email_and_later_keeps_a_draft() {
        let vault = memory();
        let draft = Settings {
            email: Some(" me@example.org ".into()),
            ..Settings::default()
        };
        vault.save_settings_draft(&draft).unwrap();
        assert_eq!(vault.settings().unwrap(), Settings::default());
        assert_eq!(
            vault.settings_draft().unwrap().unwrap().email.as_deref(),
            Some("me@example.org")
        );
        let bad = Settings {
            email: Some("me at example".into()),
            ..Settings::default()
        };
        assert!(vault.save_settings(&bad).is_err());
        vault.save_settings(&draft).unwrap();
        let saved = vault.settings().unwrap();
        assert_eq!(saved.email.as_deref(), Some("me@example.org"));
        assert_eq!(saved.openalex_api_key, None);
        assert_eq!(vault.settings_draft().unwrap(), None);
    }

    #[test]
    fn emails() {
        for good in ["a@b.co", "first.last+tag@uni.example.ac.uk"] {
            assert!(valid_email(good), "{good}");
        }
        for bad in [
            "",
            "a",
            "a@b",
            "@b.co",
            "a@.co",
            "a@b.",
            "a b@c.de",
            "a@b@c.de",
            // D178: a domain ending in letters, no "..", no stray dots or dashes.
            "a@b.c",
            "a@example.123",
            "a@example..org",
            "a.@example.org",
            "a@-example.org",
        ] {
            assert!(!valid_email(bad), "{bad}");
        }
    }
}
