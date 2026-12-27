# biovault-tauri

A thin layer that exposes `biovault-core` to the React interface as Tauri **commands** and **events**. No business logic lives here: if a function decides something about the vault, it belongs in the core.

## The boundary

From [04 · Core ↔ interface boundary](../../docs/04-architecture.md#core--interface-boundary):

- **Commands** (UI → core): request/response, typed end to end by tauri-specta, pinned exactly while it is a release candidate. This crate collects the commands and events and exports their TypeScript bindings; the core's types only derive `specta::Type`.
- **Events** (core → UI): `VaultChanged`, `SearchEvent`, `DetailsEvent`, `LookupEvent`, `ReadingEvent`, `ExportEvent` and `ImportEvent` so far (below); one for sync comes in P2. The UI re-queries what it shows; it never assumes.
- Long jobs (fingerprinting, sync, search fan-out) run on background threads in the core. This crate forwards their progress as events.

## What's here (steps 1.3 to 1.8)

[`src/lib.rs`](src/lib.rs): `builder()` returns the Tauri app with the vault opened at startup (`vault.db` in the app data folder, migrations included); if it can't be opened, the app still starts, the interface shows why, and `retry_vault` tries again. The 30-day purge runs at launch and once an hour (D241). `bindings()` lists the commands and events, which a test exports to [`app/src/bindings.gen.ts`](../../app/src/bindings.gen.ts) (CI fails on a stale file).

- **Commands** answer at once. The few that may wait for the vault while Settings is open are `(async)`, off the main thread, so the window never freezes with them (D253). Searching and lookups run on threads of their own and report as events: `SearchEvent` (each source's answer, with the results' "in vault" marks), `DetailsEvent` (the sources being asked about a paper; each answer writes only the fields it changed, D190), `LookupEvent` (Add by DOI or PMID's progress), and `VaultChanged`.
- **One `Sources`** for the whole app, opened again when the settings change.
- **Every write** of step 1.4 goes through `write`, which emits `VaultChanged` after it. Its commands follow the contract that came with the interface (D180, D188), less `unignore_suggestion`, which nothing called (D190).
- **Images** cross as text: `attach_image` takes the file in base64 and `attachment_image` gives a `data:` URL, both off the main thread. `open_attachment` opens a link in the browser and an image in your own viewer (D214).
- **The reading model** (`Reader`, D225) runs on a thread of its own from launch, woken by every `VaultChanged`, and reports as `ReadingEvent`. Its files are in `models/` beside the installed app (D226), or in the app data folder when there are none there. `related` and `search_vault` run off the main thread; `related` waits up to 0.8 s for a paper you've just saved to be read. The answers to suggestions send no `VaultChanged`, except a link.
- **The map** (D231): `map`, `save_places` and `show_leads`. The last two send no `VaultChanged`: the map shows them already.
- **Export and import** (D249): `export`, `choose_import` and `import_vault` open Windows' own dialog without holding the vault, then answer when it's over. One export and one import at a time; `cancel_export` and `cancel_import` stop them at the next step. The checked zip stays here until it's imported or let go of. On the phone there is no dialog yet, so they answer as if you had closed it.
- **Keys that were refused** (D159) are remembered here until they change, for Settings.
- **`open_notices`** opens `THIRD_PARTY_NOTICES.txt` beside the installed app; a build without `npm run installer` has none.
- **`online`** says whether the internet is there now; the shell asks at launch, on focus and every minute (D178).
- **`open_link`** opens http(s) pages in the system browser (tauri-plugin-opener), nothing else.
- [`build.rs`](build.rs) embeds the Common Controls v6 manifest in this crate's test binary, which Windows otherwise refuses to start.

## What it may depend on

`biovault-core`, Tauri (with tauri-plugin-opener and, on Windows, tauri-plugin-dialog) and tauri-specta. The dependency only points one way: `biovault-core` must never depend on this crate, or on Tauri.
