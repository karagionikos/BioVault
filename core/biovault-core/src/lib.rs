//! BioVault's data, rules and logic, shared by the Windows and Android builds
//! (docs/04-architecture.md § Core modules). No Tauri in here (D68).

pub mod db;
pub mod identity;
pub mod labels;
pub mod local;
pub mod oplog;
pub mod papers;
pub mod sources;
pub mod vault;

pub mod ml {
    //! SPECTER2 fingerprints. Spike 0 code; P1 step 1.6 builds the `ml` module on it.
    pub mod specter;
}

pub mod sync {
    //! LAN discovery and encrypted sessions. Spike 0 code; P2 step 2.3 builds pairing on it.
    pub mod lan;
}

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
