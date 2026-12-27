# biovault-core

The library: BioVault's data, rules and logic, shared by the Windows and Android builds. It's a plain Rust crate with **no Tauri dependency** (D68).

## What's built (steps 1.1 to 1.8, D89, D90, D167, D188, D189, D190, D214, D225, D226, D231, D232, D251)

| File | What it does |
|---|---|
| [`src/db.rs`](src/db.rs) | Opens the SQLite file and runs the [migrations](migrations/) it hasn't had. `PRAGMA user_version` is the schema version; a vault from a newer app is refused, not opened |
| [`src/oplog.rs`](src/oplog.rs) | The hybrid logical clock (`Hlc`), the op format of [05](../../docs/05-sync-spec.md#operation), and `record` / `apply`, which also holds a paper's sets (its categories, its ignored suggestions, what isn't related to it) and where a dot sits on the map, keeps the suggestion log append-only, refuses a category cycle, and works out `status` and `inbox_since` after each op that can change them |
| [`src/vault.rs`](src/vault.rs) | `Vault`: open, and the field-level writes `create`, `set_field`, `delete`, `restore` that the feature functions build on. A change of several ops goes through `transact`: all of them are recorded, or none |
| [`src/sources.rs`](src/sources.rs) and [`src/sources/`](src/sources/) | The clients for PubMed, Europe PMC, OpenAlex, Crossref and Unpaywall, each turning its answers into a `Record` (with a structured abstract's labelled parts and every registry's trial numbers). `Sources` calls them politely (rate limit per source, 3 retries with backoff, answers cached in `api_cache`). A `Search` runs F-01 page by page (`run`: the first page, Load more, or Retry for one source), each source within 15 s; `details` is the lookup made on save, Add by DOI or PMID and Refresh details, reporting each source as it joins and answers. Each failure keeps its kind (`Failure`). `online` asks OpenAlex for one work's id to tell whether the internet is there (D178) |
| [`src/identity.rs`](src/identity.rs) | Normalized identifiers and `recognize` (an identifier in any form typed or pasted, D147, D149); `same` (one paper, likely one, or two) and `Rows`, which keeps a search's papers in their order of arrival, merging a later copy into its row in place (D146). A likely match is shown with the paper but kept apart in `Record::likely`, for the save to ask about |
| [`src/papers.rs`](src/papers.rs) | Papers in the vault: `save` a source's record, `find` the paper you have that a record is, a lookup's details, each field it changed and nothing else (`update_details`), your label corrections (D144), papers entered by hand, Read's address, and what the Inbox and the paper view show |
| [`src/findings.rs`](src/findings.rs) | A paper's findings and their blocks: create, edit with its `base` (D89), move, subnotes one level deep, Trash and Undo |
| [`src/categories.rs`](src/categories.rs) | The category tree: the name rules (D174), counts, moves, deleting with the sub-tree and restoring it (D181), and the papers in each |
| [`src/suggest.rs`](src/suggest.rs) | Category suggestions from a paper's topics and MeSH headings, learned ones first, and the ignored ones (D175, D176) |
| [`src/links.rs`](src/links.rs) | Typed links between papers, findings and leads: making, changing and deleting them, one of a type per pair, what Link to… finds, and which links show (none with an end in Trash) |
| [`src/leads.rs`](src/leads.rs) | Leads: their claim, and their state, worked out from the link that resolved them (D208, D214) |
| [`src/attachments.rs`](src/attachments.rs) | Links and images on a paper, finding or lead. Images are files named by their SHA-256, in `attachments/` beside `vault.db`, checked each time they're read. Nothing is fetched from a link's page (D202) |
| [`src/order.rs`](src/order.rs) | Fractional indexes: the text a finding, block or category is ordered by |
| [`src/local.rs`](src/local.rs) | Device-local values, never ops: recent searches (D146), and what `settings`, `stats` and `export` keep on this device |
| [`src/settings.rs`](src/settings.rs) | Settings and the first run (D234–D236): your name, the email and the Leads layer, which will sync, as one entity's fields; the API keys, an email half typed and the finished steps, on this device only |
| [`src/trash.rs`](src/trash.rs) | Trash (D241): what you deleted by itself, Restore with everything it brings back, its Undo, and the 30-day purge |
| [`src/stats.rs`](src/stats.rs) | Stats (D240), and what there is to export or import into |
| [`src/export.rs`](src/export.rs) and [`src/export/`](src/export/) | The four exports of [12](../../docs/12-export-formats.md): the whole vault's zip, Markdown notes, BibTeX and RIS. A file has its name only once it's complete |
| [`src/import.rs`](src/import.rs) | The way back (D243, D245): a zip is checked and its log tried out in memory, then replayed into the vault, all of it or nothing |
| [`src/errors.rs`](src/errors.rs) | A failure's words where the interface shows them: a full disk, and why a vault can't be opened (D159) |
| [`src/labels.rs`](src/labels.rs) | The evidence labels of a merged record: study type, species, peer review, retraction; and the evidence a saved label stands for, so a partial lookup never clears it (D190) |
| [`src/find.rs`](src/find.rs) | Vault search: by words (the FTS5 table `words`) and by meaning, one list, each result with where it matched ([06](../../docs/06-sources-and-search.md#vault-search-f-10)) |
| [`src/related.rs`](src/related.rs) | What belongs with a paper: docs/08's score, what is close enough to show, why, and the log of your answers (D66, D225) |
| [`src/map.rs`](src/map.rs) | The map: everything it draws in one answer, in the same order on every device, and where each dot sits (D73, D231). It never works out a position: the interface does |
| [`src/ml/specter.rs`](src/ml/specter.rs) | SPECTER2: loads a model whose checksum matches [`models/SHA256SUMS`](../../models/SHA256SUMS), and turns a text into its fingerprint |
| [`src/ml/reader.rs`](src/ml/reader.rs) | Reads the vault in the background: papers first, then findings and leads once you've stopped typing; says how far it is, and lets its model go after a quiet minute (D227) |
| [`src/sync/lan.rs`](src/sync/lan.rs) | Spike 0 code, moved here unchanged apart from the test helpers; its shortcuts are listed in [10](../../docs/10-roadmap.md#carried-over-from-spike-0) |

**Schema v9.** Version 9 ([`migrations/0009_settings.sql`](migrations/0009_settings.sql)) adds `setting`, the one row your devices will share. **Schema v8.** Version 8 ([`migrations/0008_map_positions.sql`](migrations/0008_map_positions.sql)) adds `map_position`, where each paper's and lead's dot sits. **Schema v7.** Version 7 ([`migrations/0007_related_and_vault_search.sql`](migrations/0007_related_and_vault_search.sql)) adds `not_related`, `suggestion_event`, `fingerprint`, and the search table `words`, which triggers keep from the view `searchable`. **Schema v6.** Version 6 ([`migrations/0006_links_leads_and_attachments.sql`](migrations/0006_links_leads_and_attachments.sql)) adds `lead.resolved_link_id`, an attachment's `name`, `mime`, `size` and `found_via`, and indexes on links' ends and attachments' owners. **Schema v5.** Version 5 ([`migrations/0005_paper_identifier_indexes.sql`](migrations/0005_paper_identifier_indexes.sql)) indexes a paper's DOI, PMID, PMCID and OpenAlex id, which every search result is looked up by. **Schema v4.** Version 4 ([`migrations/0004_processing_and_categories.sql`](migrations/0004_processing_and_categories.sql)) adds `paper.inbox_since` and `block.parent_id`, the sets `membership` and `ignored_suggestion` (a row per add), `topic_mapping`, and indexes. **Schema v3.** Version 3 ([`migrations/0003_paper_details_and_label_corrections.sql`](migrations/0003_paper_details_and_label_corrections.sql)) adds to `paper` the hand-entered paper's `url`, the abstract's parts, `oa_checked_at` and your four label corrections (`label_*_own`, `{value, at}` or null). **Schema v2.** Version 1 ([`migrations/0001_op_log_and_core_entities.sql`](migrations/0001_op_log_and_core_entities.sql)) holds the op log, one device-local table (this device's id) and seven entities: paper, finding, block, link, lead, attachment, category. The rest of [03](../../docs/03-data-model.md) arrives with the step that builds it, as a new migration: the sync tables (P2). The block's `sketch` (P3) and `base_version` columns wait too. Version 2 ([`0002_api_cache.sql`](migrations/0002_api_cache.sql)) adds `api_cache`, the source clients' device-local cache: it holds no vault data, so `Sources` writes it directly, through its own connection to the file, not through the op log.

**How a write works.** In one transaction that takes the write lock first, `Vault` reads the newest stamp in `op_log`, stamps the change with the next HLC, stores the op and applies it to its table. The clock lives in the log, not in memory, so two copies of the app open on one file (Windows allows that) still stamp in commit order. If applying fails (an unknown entity or field, a base or derived column, a broken constraint), the transaction rolls back and no op is recorded. Replaying the op log into an empty vault rebuilds it exactly; a test holds that.

**Rules for the steps that add to it**

- Every data change goes through `Vault`, so it becomes an op. Nothing else writes to an entity table. (`api_cache` is no entity: the source clients write it. Nor are `fingerprint` and `words`, which each device derives from its texts.)
- A new table or column is a new migration, named `NNNN_what_it_adds.sql` in snake_case, NNNN being the schema version it produces (e.g. `0002_api_cache.sql`), and listed in `MIGRATIONS` in `src/db.rs`. A test checks both. Migrations are append-only: never edit one, add the next (D89).
- Columns that are derived (`paper.status`, `paper.inbox_since`) or device-local must be refused by `oplog::check_field`; generated columns are refused already.
- Text edits (block text, link notes, leads' claims, attachments' captions) must carry `base`, the version the edit started from, from step 1.4 on: P2's conflict detection needs it (human-owned, [05](../../docs/05-sync-spec.md#operation)). The interface sends it: the version the block showed, then the one its own last save returned (D189), as a lead's claim does; for a link's note and a caption, the version shown when you opened it (D214). The core never looks it up at save time (D89).
- `suggestion_event` takes `append` and nothing else: an answer is never changed, only followed by another (D225).
- A dot's place is the field `place` of its paper or lead, one value (`{x, y, pinned}`) in one op, kept in `map_position` and through Trash. It doesn't touch the paper's `updated_at` (D231).
- A change to the score's weights or floors in `src/related.rs` is a new `SCORER` version.
- A setting that syncs is a column of `setting`, changed by `set_field` only, on the one id every device has (D251). One that stays on this device goes through `local.rs`.
- A new entity table goes into `TABLES` in `src/export.rs`, so an export holds it, and the purge in `src/trash.rs` must know it.
- An error a person should read is a whole sentence; every other one has no full stop (contract of step 1.8, § 6).
- Words you type are compared through `words` and `plain` in `src/find.rs` (no case, no accents), in Link to… too (D226).
- A new text field you can search by goes into the view `searchable` and its table's triggers (a migration), and into `MatchedIn::FIELDS` in `src/find.rs`.
- An answer's field that can be empty but is always sent is `Nullable`, not `Option`: tauri-specta would export a second type for it.

## Planned modules

From [04 · Core modules](../../docs/04-architecture.md#core-modules). Each becomes a module under `src/`. `sources`, `identity`, `labels`, `suggest`, `ml` and `search` (in `find` and `related`) are built (above); `vault` grows with its steps. Its feature functions are in files of their own: `papers`, `findings`, `categories`, `links`, `leads`, `attachments`, `map`, `trash`, `settings` and `stats`. `export` is built in `export` and `import`.

| Module | Responsibility | Phase |
|---|---|---|
| `oplog` | Turn every mutation into an HLC-stamped operation; apply local and remote ops deterministically | P1 records · P2 exchanges |
| `sync` | Discovery, pairing, encrypted sessions, protocol, blob transfer, version checks | P2 |

Specs: data in [03](../../docs/03-data-model.md), sync in [05](../../docs/05-sync-spec.md), sources and labels in [06](../../docs/06-sources-and-search.md), ML in [08](../../docs/08-ml.md).

## Invariants the code must hold

- IDs are UUIDv7. `created_at` and `updated_at` are hybrid-logical-clock stamps. Deletes are soft: `deleted_at` is set ([03](../../docs/03-data-model.md#base-rules-for-every-synced-entity)).
- Changes are field-level operations, never whole-entity overwrites.
- Paper status is **derived**: `processed` ⇔ at least one live finding with a non-empty takeaway **and** at least one live category (one in Trash doesn't count, D174). It's recomputed locally and never synced as a decision.
- A `takeaway` block can never be AI-written (`ai_generated` must be false). This is enforced here, not in the UI (D41): a `CHECK` on the `block` table refuses it on every write, local or synced.
- A category move that would create a cycle is refused, both when you edit and when an op is applied.
- Every suggestion shown writes an append-only `suggestion_event` with a feature snapshot (D66).
- API keys come from device-local settings, never from code (D49).

## Tests that live here

- Unit tests: status derivation, the AI-takeaway ban, category cycles, identity merge, label derivation, HLC, op apply, and the JSON export round-trip. Since 1.1: HLC, migrations from every earlier version, op recording and refusal, the AI-takeaway ban, and the op-log replay. Since 1.4: the status and `inbox_since` through every way in and out of the Inbox, the sets and their replay, category names, cycles and restores, learned suggestions, and fractional orders. Since the review (D190): a lookup never clears a label by not answering, and leaves an edit made meanwhile. Since 1.5: a pair's links and their direction, links hidden with an end in Trash, a lead's state through every way it opens and resolves, what Link to… finds, and an image refused, kept, damaged and mended. Since 1.6: what is close enough to suggest and why, every answer and Undo in the log, search by each field, and what is read again after a change. Since 1.7: what the map draws and what Trash takes off it, places kept, skipped and refused, and the same map in the same order after a replay. Since 1.8: a vault exported and imported gives the same state, every refusal and every way an import stops leaves the vault as it was, what each Restore brings back and its Undo, the purge and what it takes along, and the three formats line by line.
- **Run by hand** (`cargo test -p biovault-core --lib -- --ignored <name>`): `the_real_models` and `int8_matches` need the model files in `models/`; `a_thousand_papers` checks search, Related, the map and a Tidy up at 1,000 papers, and `a_large_vault` an export, its check and its import with 300 MB of images, with `--release`.
- Source-client tests against recorded API responses (fixtures), never live servers ([09](../../docs/09-testing-and-release.md#test-layers-d75)). The answers are in [`fixtures/sources/`](fixtures/sources/), listed by request in `index.json`; a request that wasn't recorded fails the test. After changing a client's requests, re-record them from the live APIs with `cargo test -p biovault-core record_fixtures -- --ignored` (set `BIOVAULT_EMAIL` to send your contact email; a placeholder is used otherwise and nothing of it is stored). The recorder removes every abstract but the CC-BY test paper's: the others are their publishers' text, and the repository is public. Europe PMC's search sometimes takes 10 s or more, so a recording can fail on a timeout: run it again. How the sources refuse a key or an email is in [`fixtures/errors/`](fixtures/errors/), recorded by `record_error_fixtures` (same command, that name).
