//! Settings and the first run (D234, D235, D236). Your name, the contact email and the map's Leads
//! layer are the vault's, so they're ops and will sync (docs/03 § Settings). The API keys, an email
//! that isn't whole yet and which first-run steps are done stay on this device.

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::json;
use specta::Type;
use uuid::Uuid;

use crate::{
    Result,
    oplog::Kind,
    sources::{Config, Source},
    vault::{Vault, Writer},
};

/// The longest name, in characters.
const NAME: usize = 40;

/// Their keys in `local`.
const OPENALEX_KEY: &str = "openalex_api_key";
const NCBI_KEY: &str = "ncbi_api_key";
const EMAIL_DRAFT: &str = "email_draft";
/// The furthest step you finished.
const SETUP: &str = "setup";

/// The first run's steps (D235).
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, Type)]
pub enum SetupStep {
    Welcome,
    You,
    Keys,
    Done,
}

/// Settings and the first run (D234, D235): what's kept, and what still needs a look.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Type)]
pub struct SettingsForm {
    pub name: Option<String>,
    pub email: Option<String>,
    /// What Later kept of an email that isn't whole (D161): filled in next time, never used.
    pub email_draft: Option<String>,
    pub openalex_api_key: Option<String>,
    pub ncbi_api_key: Option<String>,
    /// The sources that refused their key, until it changes (D159): `OpenAlex`, `PubMed` for NCBI's.
    pub refused: Vec<Source>,
}

impl SettingsForm {
    /// What the source clients send.
    pub fn config(&self) -> Config {
        Config {
            email: self.email.clone(),
            ncbi_api_key: self.ncbi_api_key.clone(),
            openalex_api_key: self.openalex_api_key.clone(),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize, Type)]
pub enum Setting {
    Name,
    Email,
    OpenAlexKey,
    NcbiKey,
}

impl Vault {
    pub fn settings(&self) -> Result<SettingsForm> {
        let [name, email] = shared(&self.conn)?;
        Ok(SettingsForm {
            name,
            email,
            email_draft: self.local(EMAIL_DRAFT)?,
            openalex_api_key: self.local(OPENALEX_KEY)?,
            ncbi_api_key: self.local(NCBI_KEY)?,
            refused: Vec::new(), // the bridge fills it in: only a source can tell
        })
    }

    /// Keeps one setting, trimmed; with nothing in it, empties it. Its refusals are words to show.
    pub fn set_setting(&mut self, setting: Setting, value: Option<&str>) -> Result<()> {
        let value = value.map(str::trim).filter(|v| !v.is_empty());
        let now = self.settings()?;
        let (field, now) = match setting {
            Setting::OpenAlexKey => return self.set_local(OPENALEX_KEY, value),
            Setting::NcbiKey => return self.set_local(NCBI_KEY, value),
            Setting::Name => ("name", now.name),
            Setting::Email => ("email", now.email),
        };
        if setting == Setting::Name && value.is_some_and(|v| v.chars().count() > NAME) {
            return Err(format!("Use {NAME} characters or fewer.").into());
        }
        if setting == Setting::Email && !value.is_some_and(valid_email) {
            return Err("Enter a whole email, like name@example.org.".into());
        }
        if now.as_deref() != value {
            self.set_field(Kind::Setting, Uuid::nil(), field, json!(value))?;
        }
        match setting {
            Setting::Email => self.save_email_draft(None),
            _ => Ok(()),
        }
    }

    /// What Later kept of an email that isn't whole (D161). `None` or nothing in it clears it.
    pub fn save_email_draft(&self, text: Option<&str>) -> Result<()> {
        let text = text.map(str::trim).filter(|t| !t.is_empty());
        self.set_local(EMAIL_DRAFT, text)
    }

    /// The first run's first unfinished step: never past `You` without an email.
    pub fn setup(&self) -> Result<SetupStep> {
        let next = match self.local_json(SETUP)? {
            None => SetupStep::Welcome,
            Some(SetupStep::Welcome) => SetupStep::You,
            Some(SetupStep::You) => SetupStep::Keys,
            Some(SetupStep::Keys | SetupStep::Done) => SetupStep::Done,
        };
        match self.settings()?.email {
            Some(_) => Ok(next),
            None => Ok(next.min(SetupStep::You)),
        }
    }

    /// This step is done, and so is every one before it.
    pub fn finish_setup(&self, step: SetupStep) -> Result<()> {
        // `None` is less than any step.
        let furthest: Option<SetupStep> = self.local_json(SETUP)?;
        let furthest = furthest.max(Some(step));
        self.set_local_json(SETUP, &furthest)
    }

    /// What steps 1.3 and 1.7 kept on this device alone moves into the vault's settings, once.
    pub(crate) fn adopt_settings(&mut self) -> Result<()> {
        let (email, leads) = (self.local("contact_email")?, self.local("leads_shown")?);
        let draft: serde_json::Value = self.local_json("settings_draft")?;
        if email.is_none() && leads.is_none() && draft.is_null() {
            return Ok(());
        }
        self.transact(|w| {
            let mut set = |field, value| w.set_field(Kind::Setting, Uuid::nil(), field, value);
            if let Some(email) = email {
                set("email", json!(email))?;
            }
            if leads.as_deref() == Some("false") {
                set("leads_shown", json!(false))?;
            }
            if let Some(email) = draft["email"].as_str() {
                let sql = "INSERT OR REPLACE INTO local (key, value) VALUES (?1, ?2)";
                w.tx.execute(sql, (EMAIL_DRAFT, email))?;
            }
            w.tx.execute(
                "DELETE FROM local WHERE key IN ('contact_email', 'leads_shown', 'settings_draft')",
                [],
            )?;
            Ok(())
        })
    }
}

/// Your name and the contact email, which your devices share.
pub(crate) fn shared(conn: &Connection) -> Result<[Option<String>; 2]> {
    let sql = "SELECT name, email FROM setting";
    Ok(conn.query_row(sql, [], |row| Ok([row.get(0)?, row.get(1)?]))?)
}

/// After an import (D243): those of `yours` stay, and the file's fill in the rest.
pub(crate) fn keep(
    w: &mut Writer,
    yours: [Option<String>; 2],
    files: [Option<String>; 2],
) -> Result<()> {
    let now = shared(&w.tx)?;
    let all = yours.into_iter().zip(files).zip(now);
    for (field, ((yours, file), now)) in ["name", "email"].into_iter().zip(all) {
        let kept = yours.or(file);
        if kept != now {
            w.set_field(Kind::Setting, Uuid::nil(), field, json!(kept))?;
        }
        if field == "email" && kept.is_some() {
            w.tx.execute("DELETE FROM local WHERE key = ?1", [EMAIL_DRAFT])?;
        }
    }
    Ok(())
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

#[cfg(test)]
mod tests {
    use std::path::Path;

    use super::*;

    fn memory() -> Vault {
        Vault::open(Path::new(":memory:")).unwrap()
    }

    fn ops(vault: &Vault) -> Vec<String> {
        let sql = "SELECT kind || ' ' || action || ' ' || field FROM op_log ORDER BY id";
        let mut stmt = vault.conn.prepare(sql).unwrap();
        let rows = stmt.query_map([], |row| row.get(0)).unwrap();
        rows.map(rusqlite::Result::unwrap).collect()
    }

    /// D236: one field at a time, trimmed. Name and email are ops, keys never.
    #[test]
    fn a_setting_is_kept_trimmed_and_a_key_never_reaches_the_log() {
        let mut vault = memory();
        vault.save_email_draft(Some(" me@exa ")).unwrap();
        assert_eq!(
            vault.settings().unwrap().email_draft.as_deref(),
            Some("me@exa")
        );
        for (setting, value) in [
            (Setting::Name, " Nikos "),
            (Setting::Email, " me@example.org "),
            (Setting::OpenAlexKey, " abc "),
            (Setting::NcbiKey, "def"),
        ] {
            vault.set_setting(setting, Some(value)).unwrap();
            vault.set_setting(setting, Some(value)).unwrap(); // the same again writes nothing
        }
        let whole = SettingsForm {
            name: Some("Nikos".into()),
            email: Some("me@example.org".into()),
            email_draft: None, // a whole email takes its place
            openalex_api_key: Some("abc".into()),
            ncbi_api_key: Some("def".into()),
            refused: Vec::new(),
        };
        assert_eq!(vault.settings().unwrap(), whole);
        assert_eq!(
            ops(&vault),
            ["setting set_field name", "setting set_field email"]
        );

        vault.set_setting(Setting::Name, Some("  ")).unwrap();
        vault.set_setting(Setting::OpenAlexKey, None).unwrap();
        let now = vault.settings().unwrap();
        assert_eq!((now.name, now.openalex_api_key), (None, None));
    }

    #[test]
    fn an_email_that_isnt_whole_or_a_long_name_is_refused_and_the_old_one_stays() {
        let mut vault = memory();
        vault
            .set_setting(Setting::Email, Some("me@example.org"))
            .unwrap();
        vault
            .set_setting(Setting::Name, Some(&"ώ".repeat(NAME)))
            .unwrap();
        for (setting, value) in [
            (Setting::Email, None),
            (Setting::Email, Some(" ")),
            (Setting::Email, Some("me at example")),
            (Setting::Name, Some("x".repeat(NAME + 1).as_str())),
        ] {
            let why = vault.set_setting(setting, value).unwrap_err().to_string();
            assert!(why.ends_with('.'), "{why}"); // a sentence: the interface shows it
        }
        let now = vault.settings().unwrap();
        assert_eq!(now.email.as_deref(), Some("me@example.org"));
        assert_eq!(now.name.unwrap().chars().count(), NAME);
    }

    /// D235: each finished step is kept, and there's no going past `You` without an email.
    #[test]
    fn the_first_run_resumes_at_its_first_unfinished_step() {
        let mut vault = memory();
        assert_eq!(vault.setup().unwrap(), SetupStep::Welcome);
        vault.finish_setup(SetupStep::Welcome).unwrap();
        assert_eq!(vault.setup().unwrap(), SetupStep::You);
        vault.finish_setup(SetupStep::Keys).unwrap();
        assert_eq!(vault.setup().unwrap(), SetupStep::You); // no email yet
        vault
            .set_setting(Setting::Email, Some("me@example.org"))
            .unwrap();
        assert_eq!(vault.setup().unwrap(), SetupStep::Done);
        vault.finish_setup(SetupStep::Welcome).unwrap(); // after Back: nothing is undone
        assert_eq!(vault.setup().unwrap(), SetupStep::Done);
    }

    /// What steps 1.3 and 1.7 kept on the device moves into the vault's settings, once.
    #[test]
    fn a_vault_from_before_keeps_its_email_and_its_leads_layer() {
        let path = std::env::temp_dir().join(format!("biovault-test-{}.db", Uuid::now_v7()));
        let vault = Vault::open(&path).unwrap();
        for (key, value) in [
            ("contact_email", "me@example.org"),
            ("openalex_api_key", "abc"),
            ("leads_shown", "false"),
            (
                "settings_draft",
                r#"{"email":"me@exa","ncbi_api_key":null}"#,
            ),
        ] {
            vault.set_local(key, Some(value)).unwrap();
        }
        drop(vault);
        for _ in 0..2 {
            let vault = Vault::open(&path).unwrap();
            let now = vault.settings().unwrap();
            assert_eq!(now.email.as_deref(), Some("me@example.org"));
            assert_eq!(now.openalex_api_key.as_deref(), Some("abc"));
            assert_eq!(now.email_draft.as_deref(), Some("me@exa"));
            assert!(!vault.map().unwrap().leads_shown);
            assert_eq!(vault.setup().unwrap(), SetupStep::Welcome); // the three steps, once
            assert_eq!(
                ops(&vault),
                ["setting set_field email", "setting set_field leads_shown"]
            );
            assert_eq!(vault.local("contact_email").unwrap(), None);
        }
        std::fs::remove_file(path).unwrap();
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
