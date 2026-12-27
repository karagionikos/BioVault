//! Errors in words. A refusal is a sentence already, and the interface shows it; a technical error
//! isn't one (it ends without a full stop), and stays out of its messages (the command contract, §6).

use std::{error::Error, io};

use rusqlite::ErrorCode;
use zip::result::ZipError;

pub(crate) fn sqlite(error: &(dyn Error + 'static)) -> Option<ErrorCode> {
    match error.downcast_ref()? {
        rusqlite::Error::SqliteFailure(e, _) => Some(e.code),
        _ => None,
    }
}

/// The error of a file or a disk, also one that a zip ran into.
pub(crate) fn io<'a>(error: &'a (dyn Error + 'static)) -> Option<&'a io::Error> {
    match error.downcast_ref() {
        Some(ZipError::Io(io)) => Some(io),
        _ => error.downcast_ref(),
    }
}

fn io_kind(error: &(dyn Error + 'static)) -> Option<io::ErrorKind> {
    io(error).map(io::Error::kind)
}

/// What the interface gets for a failed read or write.
pub fn say(error: &(dyn Error + 'static)) -> String {
    match sqlite(error) == Some(ErrorCode::DiskFull)
        || io_kind(error) == Some(io::ErrorKind::StorageFull)
    {
        true => "Your disk is full.".into(),
        false => error.to_string(),
    }
}

/// Why the vault can't be opened, to show as it is (D159).
pub fn say_unopened(error: &(dyn Error + 'static)) -> String {
    use ErrorCode::*;
    let words = match (sqlite(error), io_kind(error)) {
        (Some(DatabaseBusy | DatabaseLocked), _) => {
            "Another copy of BioVault has it open. Close it, then try again."
        }
        (Some(NotADatabase | DatabaseCorrupt), _) => "Its file is damaged.",
        (Some(CannotOpen | PermissionDenied | ReadOnly), _)
        | (_, Some(io::ErrorKind::PermissionDenied | io::ErrorKind::NotFound)) => {
            "Windows doesn't let BioVault open its file."
        }
        _ => return say(error),
    };
    words.into()
}

#[cfg(test)]
mod tests {
    use rusqlite::ffi;

    use super::*;
    use crate::vault::Vault;

    fn sqlite(code: i32) -> Box<dyn Error + Send + Sync> {
        rusqlite::Error::SqliteFailure(ffi::Error::new(code), None).into()
    }

    #[test]
    fn a_full_disk_has_its_words_and_a_technical_error_is_no_sentence() {
        let full = io::Error::from(io::ErrorKind::StorageFull);
        for error in [sqlite(ffi::SQLITE_FULL), full.into()] {
            assert_eq!(say(&*error), "Your disk is full.");
        }
        let refusal: Box<dyn Error + Send + Sync> = "Use 60 characters or fewer.".into();
        assert_eq!(say(&*refusal), "Use 60 characters or fewer.");
        for error in [
            sqlite(ffi::SQLITE_CORRUPT),
            io::Error::from_raw_os_error(5).into(),
            "a stop from outside.".into(),
        ] {
            assert!(!sentence(&say(&*error)), "{error}");
        }
    }

    /// As the interface tells one (app/src/lib/kept.ts).
    fn sentence(text: &str) -> bool {
        text.starts_with(char::is_uppercase) && text.ends_with('.')
    }

    #[test]
    fn why_a_vault_cant_be_opened() {
        let busy = say_unopened(&*sqlite(ffi::SQLITE_BUSY));
        let expected = "Another copy of BioVault has it open. Close it, then try again.";
        assert_eq!(busy, expected);

        let path = std::env::temp_dir().join(format!("biovault-test-{}.db", uuid::Uuid::now_v7()));
        std::fs::write(
            &path,
            "not a database, but long enough to be read as one ".repeat(50),
        )
        .unwrap();
        let why = say_unopened(&*Vault::open(&path).err().unwrap());
        assert_eq!(why, "Its file is damaged.");
        std::fs::remove_file(&path).unwrap();

        drop(Vault::open(&path).unwrap());
        let conn = rusqlite::Connection::open(&path).unwrap();
        conn.pragma_update(None, "user_version", 999).unwrap();
        drop(conn);
        let why = say_unopened(&*Vault::open(&path).err().unwrap());
        assert_eq!(
            why,
            "A newer BioVault has changed it: update BioVault first."
        );
        std::fs::remove_file(&path).unwrap();

        let nowhere = std::env::temp_dir().join("no such folder").join("vault.db");
        let why = say_unopened(&*Vault::open(&nowhere).err().unwrap());
        assert_eq!(why, "Windows doesn't let BioVault open its file.");
    }
}
