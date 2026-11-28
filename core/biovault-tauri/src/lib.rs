//! Exposes biovault-core to the interface as Tauri commands and events. No business logic here:
//! anything that decides something about the vault belongs in the core (D68).

use std::sync::Mutex;

use biovault_core::{db::SCHEMA_VERSION, vault::Vault};
use tauri::{Manager, State};

/// The open vault, or why it couldn't be opened, so the interface can say so.
type VaultState = Mutex<Result<Vault, String>>;

/// The Tauri app with the vault opened at startup and the core's commands registered.
pub fn builder() -> tauri::Builder<tauri::Wry> {
    tauri::Builder::default()
        .setup(|app| {
            let vault = open(app.handle()).map_err(|e| e.to_string());
            app.manage::<VaultState>(Mutex::new(vault));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![vault_status])
}

/// `vault.db` in the app data folder (app-private storage on Android). Runs the migrations.
fn open(app: &tauri::AppHandle) -> biovault_core::Result<Vault> {
    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    Vault::open(&dir.join("vault.db"))
}

/// The open vault's schema version, or why it couldn't be opened.
#[tauri::command]
fn vault_status(vault: State<'_, VaultState>) -> Result<u32, String> {
    let vault = vault.lock().map_err(|e| e.to_string())?;
    vault.as_ref().map(|_| SCHEMA_VERSION).map_err(Clone::clone)
}
