//! BioVault's data, rules and logic, shared by the Windows and Android builds
//! (docs/04-architecture.md § Core modules). No Tauri in here (D68).

pub mod attachments;
pub mod categories;
pub mod db;
pub mod findings;
pub mod identity;
pub mod labels;
pub mod leads;
pub mod links;
pub mod local;
pub mod oplog;
mod order;
pub mod papers;
pub mod sources;
pub mod suggest;
pub mod vault;

pub mod ml {
    //! SPECTER2 fingerprints. Spike 0 code; P1 step 1.6 builds the `ml` module on it.
    pub mod specter;
}

pub mod sync {
    //! LAN discovery and encrypted sessions. Spike 0 code; P2 step 2.3 builds pairing on it.
    pub mod lan;
}

/// An `Option` in an answer: always sent, `null` when there's none. Spelled `Option`, specta reads
/// it as a field that may be missing, and exports a second type for answers nobody sends back.
pub type Nullable<T> = Option<T>;

pub type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;
