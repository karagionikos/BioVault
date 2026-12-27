# 04 · Architecture

## Stack (D68, D70, D71, D72)

| Layer | Choice | Why |
|---|---|---|
| App shell | **Tauri 2** (Windows + Android from one project) | One codebase; small, fast desktop app; Rust core shared across devices |
| Core | **Rust** | Written once for both devices: storage, sources, search, sync, ML inference |
| Interface | **React + TypeScript** | Familiar from previous Electron/React work; richest ecosystem for graph and canvas work |
| Database | **SQLite** (bundled) + built-in full-text search (FTS5) | Embedded, reliable, identical on both devices |
| Meaning search | In-memory vector comparison in Rust | ~1,000–3,000 fingerprints: microseconds; no vector DB needed |
| Embeddings | **SPECTER2** as ONNX, 8-bit, run in the Rust core | Paper-specialized; English; Apache-2.0 (D61) |
| Inference engine | **ONNX Runtime via `ort`** | Builds for Windows and Android from prebuilt libraries; 0.29 s per abstract on the phone. Pure-Rust `tract` was 33 s on the int8 model (D84) |
| Map | **d3-force** (layout) + **PixiJS** (drawing) | Full visual control; MIT licenses (D72) |
| Sketching (P3) | Own canvas + **perfect-freehand** | Light, MIT, strokes as point lists (D75) |
| Sync | **Own engine**: op log + hybrid logical clocks | Matches the merge rules exactly (D69) |
| Link model training | **Python** on desktop → exported model file | Familiar, fast experimentation (D70) |

**Dependency license policy (D63):** MIT, Apache-2.0, BSD, ISC, Zlib, MPL-2.0 (file-level) are fine with attribution. **No GPL/AGPL** — they conflict with all-rights-reserved distribution. Check every new dependency.

## Big picture

```mermaid
flowchart TB
  subgraph UI["React/TS interface (WebView)"]
    MapR[Map renderer<br/>d3-force + PixiJS]
    Screens[Screens: Inbox · Search · Paper · Vault · Settings]
    Sketch[Sketch canvas P3]
    Store[UI state store]
  end
  subgraph Core["Rust core (crate: biovault-core)"]
    API[Command & event API]
    Vault[vault: entities, status, trash]
    Ops["oplog: record and apply operations"]
    Search[search: FTS + meaning]
    Sources[sources: PubMed · Europe PMC · OpenAlex · Crossref · Unpaywall]
    Ident[identity: merge & dedupe]
    Labels[labels: evidence labels]
    Suggest[suggest: categories + related score]
    ML[ml: SPECTER2 + link model runner]
    Sync[sync: discovery · pairing · protocol]
    Export[export/import]
    DB[(SQLite)]
  end
  Screens <--> API
  MapR <--> API
  API --> Vault & Search & Sources & Suggest & Export & Sync
  Vault --> Ops --> DB
  Sources --> Ident --> Labels --> Vault
  Search --> DB
  Suggest --> ML
  Search --> ML
  Sync <--> Ops
```

## The rule that protects the project: the core doesn't know about the UI

- `biovault-core` is a plain Rust library with **no Tauri dependency**. A thin `biovault-tauri` crate exposes it as Tauri commands/events.
- If Tauri's Android side disappoints, swap the interface for Flutter via flutter_rust_bridge; the core — most of the hard work — carries over unchanged (D68).
- Everything that changes data goes through `vault` → `oplog`. The UI never writes to the database directly. That single path is what makes sync trustworthy.

## Core modules

| Module | Responsibility | Key interfaces |
|---|---|---|
| `vault` | Create/update/delete entities; derive paper status; trash & purge; enforce rules (no AI takeaways, category cycles) | `save_paper`, `add_finding`, `edit_block`, `create_link`, `assign_category`, `delete`, `restore` |
| `oplog` | Turn every mutation into an operation with an HLC stamp; apply local and remote ops deterministically | `record(op)`, `apply(ops)`, `ops_since(version_vector)` |
| `sources` | One client per API, rate-limited, cached, polite (email/tool parameters) | `search(query) -> stream<Result>`, `lookup(identifier)` |
| `identity` | Normalize identifiers; merge results from several sources into one paper | `merge(results) -> papers` |
| `labels` | Derive evidence labels from source metadata | `derive(paper) -> labels` |
| `search` | Keyword (FTS5) and meaning search over the vault | `search_vault(query, mode)` |
| `ml` | Load SPECTER2 variants; compute fingerprints; run the related score (hand-tuned v1, later your model) | `fingerprint(text, variant)`, `related(node, k)` |
| `suggest` | Category suggestions (topics/MeSH + learned mappings); related suggestions; log decisions | `suggest_categories(paper)`, `suggest_related(node)`, `log_decision` |
| `sync` | Discovery, pairing, sessions, protocol, blob transfer, version checks | see [05](05-sync-spec.md) |
| `export` | Your whole vault as a zip with `vault.json`, the op log and `images/`; Markdown, BibTeX/RIS. Import checks the zip first, then replays its log, all of it or nothing (D242, D243, D245, [12](12-export-formats.md)). Built in `export` and `import` (1.8) | `Vault::export(format)`, `import::check(path)`, `Vault::import(checked)` |

The interfaces are the plan's names. What is built, file by file, is in [`core/biovault-core/README.md`](../core/biovault-core/README.md): `vault`'s feature functions, for one, are split into `papers`, `findings`, `categories`, `links`, `leads`, `attachments`, `map`, `trash`, `stats` and `settings`.

## Core ↔ interface boundary

- **Commands** (UI → core): request/response, typed end to end by **tauri-specta** (my call, 2026-12-10, D167): the core's types derive `specta::Type`, which keeps the core free of Tauri, and `biovault-tauri` collects the commands and events and exports one TypeScript file with the types, a typed function per command (argument names, result and error included) and a typed listener per event. A test regenerates it and CI fails on a diff, as with the theme file. ts-rs was the alternative: stable, but types only, leaving every command name, argument and event name as hand-typed strings. tauri-specta is a release candidate, so it is pinned exactly (`=2.0.0-rc.30`, with `specta =2.0.0-rc.29` and `specta-typescript =0.0.16`) and moved to 2.0 once released; it needs Tauri ≥ 2.13 and Rust ≥ 1.95. It refuses to export `i64` and `u64` until each is marked; Unix-ms timestamps are marked as numbers, which hold them exactly.
- **Events** (core → UI): the UI re-queries what it shows; it never assumes. **Built in 1.3 (D167):** `VaultChanged` (something changed; it doesn't say what), `SearchEvent` (a search's update with its "in vault" marks), `DetailsEvent` (a paper's lookup as each source joins and answers) and `LookupEvent` (Add by DOI or PMID's progress). Since 1.6, `ReadingEvent` says how much of the vault the reading model has read, at most once a second (D223). One for sync comes in Phase 2. The commands are in `core/biovault-tauri/src/lib.rs`, the bindings in `app/src/bindings.gen.ts`. Since 1.4 a step's new commands start as a **contract**: the design side writes them by hand into the bindings with their rules, the interface is built against them, and the core is built to match (D180). Since 1.7, `map` answers everything the map draws at once, `savePlaces` keeps where dots sit and `showLeads` the Leads layer; `savePlaces` sends no `VaultChanged`, since the map shows the places already (D230, D231). Since 1.8, `ExportEvent` and `ImportEvent` say how far an export, a check or an import is, at most four times a second; those commands answer only when it's over, one at a time, and can be told to stop (D249).
- Long jobs (fingerprinting, sync, search fan-out) run on background threads in the core; the UI shows progress from events.

## Platform specifics

| Concern | Windows | Android |
|---|---|---|
| App data location | Tauri app data dir | App-private storage |
| Network discovery | mDNS works directly; the firewall must allow the app on the network's profile (the owner's Ethernet is "Public") | Needs the runtime permission `ACCESS_LOCAL_NETWORK` (Android 17, target SDK 37) and a `WifiManager.MulticastLock`; Spike 0 handled both in `MainActivity.kt`, no plugin (D85) |
| QR | Desktop **shows** the code | Phone **scans** with Tauri's official barcode-scanner plugin |
| Opening links | System browser (Tauri opener plugin) | System browser |
| An export's place, an import's file | Windows' own dialogs, opened from `biovault-tauri` (Tauri dialog plugin, D249) | None yet: a folder can't be picked there, so it comes with the phone's Settings |
| Images in | File picker, paste, or a drop on the paper view (D202) | Share sheet / file picker |
| Window | The app draws its own title bar (D192), so `decorations` is off. The window is allowed four things for it: to be dragged, minimised, maximised or restored, and closed. Tauri's own file drop is off (`dragDropEnabled`), since on Windows it takes over the page's drag and drop, which dropping an image, moving a block and moving a category need (D213) | The system's |
| Images shown | As `data:` URLs from the core, the one thing the CSP allows beside the app's own files (`img-src 'self' data:`, D213, D214) | Same |
| Background work | While the app is open | While the app is open (no background service in v1) |

## Spike 0 — prove the risky parts first (D68)

Before any feature work. **Result (2026-11-28): all four passed** (D84–D86). The plan was a throwaway branch; the code was merged into `main` as P1's starting point instead (D87). **Pass criteria:**

1. **Runs on both:** the same Tauri + React app builds and runs on your Windows PC and installs on your Android phone.
2. **SPECTER2 on the phone:** the 8-bit ONNX model loads in the Rust core on Android and fingerprints one title+abstract in **≤ 2 seconds** (my threshold; adjust after measuring). Record which engine (ort / tract) worked and the model's size on disk.
3. **Devices meet:** the phone discovers the desktop on your home network (desktop on Ethernet, phone on Wi-Fi) and they exchange one message over an encrypted connection.
4. **WebGL works:** a PixiJS scene with 1,000 dots and 3,000 lines pans/zooms smoothly inside the Android WebView.

If (1), (2) or (3) fails badly → switch the interface to Flutter (core stays Rust). If (4) fails → fall back to a Canvas renderer for the phone map.

## Repository layout (D71, D80)

```
biovault/
├─ Cargo.toml       # Cargo workspace root: members core/* + app/src-tauri (D80)
├─ core/            # Rust crates (members of the root workspace)
│  ├─ biovault-core/   # the library (no Tauri)
│  ├─ biovault-tauri/  # Tauri commands/events wrapper
│  └─ sync-sim/        # sync simulator test harness
├─ app/             # Tauri app: React/TS interface + platform config
│  ├─ src/             # screens, map renderer, theme
│  └─ src-tauri/       # Tauri app crate (workspace member): config, Android/Windows bundling
├─ ml/              # Python: link-model notebooks, training, export
├─ models/          # model files are NOT committed; checksums + SPECTER2's license
├─ docs/            # this blueprint
└─ README.md        # includes copyright + "no license granted" notice
```

One `Cargo.lock` and one `target/` for the whole repository; `cargo test --workspace` from the root runs every Rust test, the simulator included (D80).

Model weights and the Android signing key **never** go into the repository (D63, D75).
