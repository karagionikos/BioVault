# core/: Rust crates

Everything BioVault *knows* lives here, written once for both devices: storage, sources, search, sync and on-device ML. The crates are members of the Cargo workspace whose root is the repository's `Cargo.toml` (D80).

| Crate | What it is | Depends on |
|---|---|---|
| [`biovault-core/`](biovault-core/README.md) | The library: all data, rules and logic. **No Tauri dependency.** | — |
| [`biovault-tauri/`](biovault-tauri/README.md) | Thin layer that exposes the core as Tauri commands and events | `biovault-core`, Tauri |
| [`sync-sim/`](sync-sim/README.md) | Sync simulator: 2–3 in-memory devices, random edits and syncs, convergence checks. Becomes a crate in P2 step 2.1 | `biovault-core` |

The app binary itself is [`app/src-tauri`](../app/src-tauri/README.md). It's also a workspace member and depends on `biovault-tauri`.

## Rules

1. **The core doesn't know about the UI.** `biovault-core` never depends on Tauri, so the interface could move to Flutter (via flutter_rust_bridge) without touching it ([04](../docs/04-architecture.md#the-rule-that-protects-the-project-the-core-doesnt-know-about-the-ui), D68).
2. **One write path.** Every change to the vault goes through `vault` → `oplog`. Two tables hold no vault data and are written directly: `local`, this device's own values (your email and keys, recent searches), and `api_cache`, the sources' saved answers.
3. **Ops from the first build.** The op log records every mutation from P1's first build, although sync arrives in P2. The desktop vault then syncs later without a migration ([05](../docs/05-sync-spec.md#operation)).
4. **Human-owned:** sync merge rules, conflict detection, the simulator's assertions, and the rule that AI never writes a takeaway ([10](../docs/10-roadmap.md#working-with-ai-agents-d77)).
5. **Gates:** `cargo test --workspace` on every change, and the simulator for any sync change ([09](../docs/09-testing-and-release.md#test-layers-d75)).
6. **Licenses:** no GPL/AGPL. Run `cargo deny check licenses advisories` from the root ([`deny.toml`](../deny.toml)); it also refuses a version with a known hole (D274). Give every BioVault crate `publish = false`; the check then skips our own, deliberately unlicensed crates.

## Where things stand

- **Step 1.1** (D89) created `biovault-core` and `biovault-tauri`, moved Spike 0's [`specter.rs`](biovault-core/src/ml/specter.rs) and [`lan.rs`](biovault-core/src/sync/lan.rs) into the core (D87), and added the SQLite schema, its migrations and op-log recording.
- **Step 1.2** (D90) added the source clients, the identity merge and the evidence labels.
- **Step 1.3** (D167) added papers in the vault (saving, adding by hand, label corrections), recent searches, the email and keys, and the typed commands and events the interface uses.
- **Step 1.4** (D188–D190) added findings, categories and their suggestions, a paper's derived status, and the op log's sets.
- **Step 1.5** (D214) added typed links, leads and attachments. The schema is at version 6.
- **Step 1.6** (D225, D226) added SPECTER2 reading the vault in the background, vault search, the Related score and the log of your answers. The schema is at version 7.
- **Step 1.7** (D231, D232): the map's commands and where each dot sits; a search names every match, for the map to light. The schema is at version 8.
- **Step 1.8** (D251–D253) added the settings that sync, the first run's steps, Trash with its 30-day purge, the stats, the four exports and the import. The schema is at version 9.

What each file does is in [`biovault-core/`](biovault-core/README.md). `sync-sim` joins the workspace in P2 step 2.1, when the simulator is built test-first.
