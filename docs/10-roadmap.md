# 10 · Roadmap

**No dates, no rush (D76).** The plan is expressed in phases, milestones and rough hours of work. Hours are for one developer learning Rust along the way; heavy use of AI coding agents (D77) will likely bring them down — except for the human-owned parts.

```mermaid
flowchart LR
  P0["P0 · Spike 0<br/>~15–30 h"] --> P1["P1 · Desktop vault<br/>~150–250 h"]
  P1 --> M1{{"M1 · it remembers for me"}}
  M1 --> P2["P2 · Android + sync<br/>~100–180 h"]
  P2 --> M2{{"M2 · one vault, two devices"}}
  M2 --> P3["P3 · Next<br/>7 features, in order"]
  P3 --> P4["P4 · Later<br/>parked ideas"]
```

## Phase 0 — Spike 0 (~15–30 h)
Prove the risky parts ([04](04-architecture.md#spike-0--prove-the-risky-parts-first-d68)). **Closed 2026-11-28:** all four passed, and the code stays on `main` as P1's starting point (D87).
- [x] Tauri + React app runs on Windows and installs on Android (2026-11-26: Windows 10 release build + NSIS installer; Android 17 phone, arm64 debug APK)
- [x] SPECTER2 (8-bit ONNX) fingerprints one abstract on the phone in ≤ 2 s; engine chosen (ort / tract); model size noted (2026-11-28: 0.29 s for a 331-token abstract on the Snapdragon 7s Gen 3 phone; engine `ort`; 132.6 MB per variant; D84)
- [x] Phone discovers desktop on the LAN (Ethernet ↔ Wi-Fi) and exchanges an encrypted message (2026-11-28: mDNS via `mdns-sd`, Noise XX via `snow` over TCP; both directions, same handshake code on both screens; Wi-Fi ↔ Wi-Fi takes the same path but is untested; D85)
- [x] PixiJS: 1,000 dots / 3,000 lines smooth in the Android WebView (2026-11-28: WebGL at full resolution, a scripted 10 s pan/zoom ran at 69 fps average with 95% of frames within 16.7 ms and the worst at 22.2 ms; no Canvas fallback needed; D86)
- **Exit:** all pass → P1. Interface fails badly → Flutter for the UI, Rust core unchanged.

### Carried over from Spike 0

The spike took shortcuts to prove things fast. Each one is removed in the step listed here (D87): when you start a step, do its rows first.

| Step | Shortcut | Where | What the step does |
|---|---|---|---|
| ✅ 1.1 | Test screen: the three test buttons, the `platform` command, `spike_report`, the map test | `app/src/App.tsx`, `app/src/MapView.tsx`, `app/src-tauri/src/` | Remove it; move `specter.rs` and `lan.rs` into `biovault-core` (D87). **Done:** the shell only shows whether the vault opened; the files are now `core/biovault-core/src/ml/specter.rs` and `src/sync/lan.rs`; the spike's camera math and measuring helpers (`app/src/map.ts`) went too, and are in git history for 1.7 (D89) |
| ✅ 1.1 | Content Security Policy off (`"csp": null`) | `app/src-tauri/tauri.conf.json` | Set a real CSP before step 1.3 shows text fetched from the sources. **Done:** `default-src 'self'`, plus `connect-src` for Tauri's IPC. `tauri dev` on the desktop loads Vite's server and doesn't apply it; any `tauri build` does (D89) |
| ✅ 1.1 | Debug builds optimize every dependency (`opt-level = 3`), so the debug APK times like a release build | root `Cargo.toml` | Keep or drop it; dropping it needs a new phone timing (D84). **Kept**, so D84's timings stay valid |
| ✅ 1.1 | No `staticlib` in the app crate's `crate-type` (iOS only; on Windows it built a huge `.lib`) | `app/src-tauri/Cargo.toml` | Keep it out when the crates are created. **Done:** the new crates are plain libraries |
| ✅ 1.1 | 19 moderate `npm audit` advisories, all inside the dev-only license checker | `app/package.json` | Re-check; update or replace the checker. **Replaced:** 5.0.1 was already the newest and still had them, so `app/scripts/licenses.ts` (no dependencies) checks what `npm query .prod` lists; `npm audit` finds 0 (D89) |
| ✅ 1.6 | ONNX Runtime environment in a `OnceLock`: two first calls at once make the second fail | `core/biovault-core/src/ml/specter.rs` | Give the environment one owner in the `ml` module **Done 2026-12-23 (D225):** whoever is first makes it, the others wait |
| Any | `ort` is a release candidate, pinned exactly (`=2.0.0-rc.15`), which needs Rust ≥ 1.92 | `core/biovault-core/Cargo.toml` | Move to `ort` 2.0 once released; set the Rust version it needs. Not released yet on 2026-12-23 |
| ✅ 1.6 | Model files placed by hand | [`models/`](../models/README.md) | A fetch script, once it's decided where from: your own export, or a copy you store. **Done 2026-12-23 (D225, D226):** checked against their checksums before loading, and inside the Windows installer, so nothing is fetched. The phone's way is the 2.4 row |
| ✅ 1.7 | Map colors hard-coded, not in the theme file (D75) | the spike's `app/src/MapView.tsx` (removed in 1.1, still in git history) | Read them from the theme **Done 2026-12-23 (D230):** `app/src/map/tokens.ts`, with step 1.7's patch |
| ✅ 1.7 | PixiJS redraws every frame, even when nothing moves | the spike's `app/src/MapView.tsx` | Render on demand, to spare the phone's battery. PixiJS itself was removed with the map test; add it back here **Done 2026-12-23 (D230):** `engine.ts` draws only when something changed, and a test holds it |
| ✅ 1.7 | Only the camera moved: moving dots (layout settling, dragging), labels and desktop frame times weren't measured (D86) | — | Measure them on the phone and the desktop. The spike's test scene, frame statistics and pan/zoom math are in git history: `git show eb72b21:app/src/map.ts` **Done on the desktop 2026-12-23 (D231):** 75 frames a second, none dropped, at 1,000 papers and 3,000 links. The phone is a 2.2 row [below](#carried-over-from-the-step-17-handover) |
| ✅ 1.8 | License notices not inside the app: ONNX Runtime's `ThirdPartyNotices.txt`, the BSD-3 texts of curve25519-dalek and tiny-lru, SPECTER2's Apache-2.0 text, the ISC notices of ring, rustls-webpki and untrusted, and webpki-roots' CDLA-Permissive-2.0 text (step 1.2) | [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) | Write their full texts, with the fonts' and the icons', into `THIRD_PARTY_NOTICES.txt` when the app is built, and install it beside the app. One line in Settings → About opens it; the app itself shows no license text (D239). Before any build leaves your devices. **Done 2026-12-27 (D251):** `npm run installer` writes the file, from the table and from every package's own license files |
| ✅ 1.8 | Placeholder app icons (Tauri's logo) | `app/src-tauri/icons/` | Generate them from the Design System's app-icon master, exported to `app/app-icon.png`: Tauri's default input, so `npm run tauri icon` needs no arguments (D109) **Done 2026-12-22 (D191, D213):** on Windows, with step 1.5's patch. Android's launcher icon needs layers of its own and is [a row below](#carried-over-from-the-step-15-handover) |
| 2.2 | Android draws under the status bar, so the main screen's heading sits under the clock (the removed map test was the only screen that padded for it) | `app/index.html`, `app/src/App.tsx` | Pad every phone screen by the safe-area insets |
| 2.3 | A new Noise key per launch; every peer accepted | `lan.rs` | Pairing with QR and pinned keys (F-21) |
| 2.3 | A denied "Nearby devices" permission is only hinted at in an error message | `lan.rs` (`NOT_FOUND`) | Check the permission and link to the setting (F-21, D85) |
| 2.3 | `MulticastLock` held for the app's whole life; the permission requested at every launch | `MainActivity.kt` | Hold the lock only while discovering; ask for the permission in context |
| 2.3 | IPv4 only, no manual `ip:port` fallback, and the listener serves one connection at a time | `lan.rs` | Add the fallback (F-21); serve connections side by side |
| 2.3 | Wi-Fi ↔ Wi-Fi untested (D85) | — | Test it |
| 2.4 | Model files reach the phone by `adb push` | [`models/`](../models/README.md) | Blob transfer or a download, checksum-verified |

### Carried over from step 1.2

Step 1.2 built F-01's core only (D90). These parts wait for the search screen: do them in 1.3, with the design's items below. Mark a row ✅ when it's done, as in the Spike 0 table.

| Step | Left from 1.2 | Where | What 1.3 does |
|---|---|---|---|
| ✅ 1.3 | No paging: each source gives its first 25 results only | `PAGE` in `core/biovault-core/src/sources.rs` (`shortcut:`) | "Load more" (D146, [06](06-sources-and-search.md#search-flow-f-01)). PubMed pages with `retstart`, OpenAlex with `page`, Europe PMC only with the `cursorMark` its previous answer returned. Each source's total of hits comes with it ("That's everything the sources found"). Re-record the fixtures afterwards (`record_fixtures`) **Done 2026-12-10 (D167):** `Search` keeps each source's next page; the second page of every source is recorded |
| ✅ 1.3 | No commands or events for search and save | `core/biovault-tauri` | tauri-specta ([04](04-architecture.md#core--interface-boundary)): Tauri to 2.13 (the crates and `@tauri-apps/*`), `rust-version` to 1.95, the three crates pinned exactly with their license rows, and a test that regenerates the bindings, diffed in CI. Keep one `Sources` for the whole app: the rate limits and the cache lock live in it. Run `Sources::search` and `details` off the main thread and forward each update as an event (`search_results`, and one for details) **Done 2026-12-10 (D167):** 24 commands and 4 events, exported to `app/src/bindings.gen.ts`; `build.rs` gives the bridge's test binary the Windows manifest it needs to start |
| ✅ 1.3 | No source chips, filters or "in vault" marks | — | F-01 and [06](06-sources-and-search.md#search-flow-f-01): chips, filters (year, study type, species, peer-reviewed only, hide retracted), and each result marked "in vault · processed" or "in vault · inbox" by matching its identifiers against the vault **Done 2026-12-10 (D167):** `app/src/pages/FindPapers.tsx`, filters in `app/src/lib/results.ts`, the marks from `Vault::marks` |
| ✅ 1.3 | A `Record` can't be saved as a paper yet | `src/vault.rs` | A save function: the label columns from `Labels::…::as_str()`, `mesh_terms` as `[{name, major}]` ([03](03-data-model.md#paper)), and a stored name for each `Source` in `sources` (only display names exist so far) **Done 2026-12-10 (D167):** `Vault::save` in `src/papers.rs`; `Source::key()` is the stored name |
| ✅ 1.3 | Look-alikes are kept apart, and nothing asks about them yet | `Record::likely` in `sources.rs` | Saving a result that holds look-alikes asks "Is this the same as …?" and joins them only on a yes (D90 (10)). Saving and add by identifier first check the vault with `identity::same`: `Yes` opens the existing paper (F-03), `Likely` asks **Done 2026-12-10 (D167):** `Vault::find` and `join`, `identity::join_likely`, the comparison dialog |
| ✅ 1.3 | "Refresh details" would replay cached lookups for up to 30 days | `Sources::details` and `get` in `sources.rs` | Let a refresh skip the cache (D90 (4)) **Done 2026-12-10 (D167):** `details(…, fresh: true)` |

### From the design, for 1.3

What the design sittings, the Post-Sitting 9 audit and the answers after it need from 1.3 (D144–D164). The design itself is in [07](07-map-and-interface.md#other-screens-p1-unless-noted), [06](06-sources-and-search.md) and the Design System (Export 3.2); the rows say what to build and where. Core rows first, then the interface.

| Step | What the design needs | Where | What 1.3 does |
|---|---|---|---|
| ✅ 1.3 | Your label corrections, kept beside the sources' values (D144) | one migration, with the paper's other new columns (`url`, the abstract's parts, `oa_checked_at`); `src/vault.rs` | Per label (study type, species, peer review, retraction): your value, empty unless set, and when you set it. The `label_*` columns stay the computed values, so Refresh details rewrites only those. The shown value is yours, else the computed one, and filters use the shown value. "Back to the sources' value" empties yours. Plain last-writer-wins fields, so 05's rules don't change **Done 2026-12-10 (D167):** migration 0003: `label_*_own` (`{value, at}`), `url`, `abstract_parts`, `oa_checked_at`; `Vault::set_label` |
| ✅ 1.3 | Rows keep their order of arrival (D146); today every answer re-ranks the whole list | `Sources::search`, `identity::merge` | The first source's list in its own order; each later answer merges `Yes` copies into their rows in place, adds look-alikes to `likely`, and appends new papers. D90's agreement ranking goes ([06](06-sources-and-search.md#search-flow-f-01)) **Done 2026-12-10 (D167):** `identity::Rows` |
| ✅ 1.3 | A time limit per source, and a retry for one source (D146) | `Sources::search` | 15 s per source, retries included: past it the source counts as failed and a late answer is dropped. A search for one source alone, for Retry and for Load more's next page **Done 2026-12-10 (D167):** Europe PMC's search sometimes needs longer (carried over from 1.3) |
| ✅ 1.3 | Failures told apart (D145, D159, D164) | `SearchUpdate::failed`, `details`' failed list, `HttpError`, `Sources::get` | Today `get` turns every `HttpError` into "Source: message", losing its status code and its `retry` flag. Keep the kind: no connection, timed out, server error (5xx), rate limited (429), rejected (401, 403), an unreadable answer, and Unpaywall without an email (`auth` already fails apart). Not found means no source found it and none failed. For a rejected OpenAlex key, its spent budget and a rejected Unpaywall email, record one real answer of each first (`record_fixtures`, with a bad key and a bad email) and read the status and the body; until then each is "Couldn't reach <source>". A spent daily budget isn't worth the three retries a 429 gets today **Done 2026-12-10 (D167):** `Failure` on each `SourceError`. Recorded in `fixtures/errors/`: OpenAlex refuses a bad key with 401, Unpaywall a bad email with 422, both now "didn't accept your key/email". A spent budget still isn't recorded (carried over) |
| ✅ 1.3 | Details arriving, per source (D150, D153) | `Sources::details`, `core/biovault-tauri` | `details` returns once, at the end. Report each answer with the sources still pending, as `search`'s `on_update` does, and forward it as an event. A source joins when its lookup starts (PubMed once a PMID turns up; Crossref and Unpaywall once a DOI does) and leaves when it answers. A failed refresh keeps what arrived and your corrected labels; Retry asks only the failed sources. Add by identifier uses `details` too ([06](06-sources-and-search.md#add-by-identifier-f-03)) **Done 2026-12-10 (D167):** a source starts as soon as its identifier turns up; `DetailsEvent` |
| ✅ 1.3 | Read's address and timing (D153) | `Sources::details`, interface | No DOI but a PMCID: "Read free copy" opens the paper on PubMed Central; with a DOI, Unpaywall decides. Read appears once Unpaywall has answered, or when the lookup ends if Unpaywall failed or couldn't be asked (no DOI, no email). Unpaywall failing on the first save: "Read at publisher", and a notice naming it, with Retry **Done 2026-12-10 (D167):** `papers::read_link`; the timing in `readReady` (`app/src/lib/format.ts`) |
| ✅ 1.3 | An abstract's labelled parts (D150, D153) | `sources/pubmed.rs`, `europepmc.rs`, `crossref.rs`, `strip_tags`, `identity::combine` | `[{label?, text}]` beside the whole text: PubMed's `Label` attribute (today joined as "LABEL: text" lines), Europe PMC's `<h4>` text (today `strip_tags` turns it into spaces; the fixtures have some), Crossref's JATS section titles. `combine` takes the parts from the record its abstract came from. `abstract` stays as it is, so search, trial numbers and SPECTER2 don't change **Done 2026-12-10 (D167):** `labelled_parts`, PubMed's `Label` |
| ✅ 1.3 | When Unpaywall last answered (D150, D153) | `Record`, `Sources::details` | `oa_checked_at` (Unix ms): written whenever Unpaywall answers on a save or a refresh, found or not; kept when it fails or isn't asked. An answer from `api_cache` is dated when it was fetched (its expiry less the 7 days) **Done 2026-12-10 (D167).** |
| ✅ 1.3 | Every registry's trial numbers (D160, D164) | `trial_ids`, `sources/pubmed.rs` | Today NCT only. Keep PubMed's whole `DataBankList`, and find ISRCTN, ACTRN, DRKS and ChiCTR numbers in abstracts, and EudraCT numbers after the word "EudraCT" ([06](06-sources-and-search.md#trial-numbers-d160-d164)). Record a fixture with another registry's number. Check the ClinicalTrials.gov and ISRCTN chip addresses in the app (the others loaded real trials on 2026-12-09) **Done 2026-12-10 (D167):** the fixture is PMID 32184313 (ISRCTN12861060). The ClinicalTrials.gov and ISRCTN addresses load (HTTP 200) with a browser's user agent |
| ✅ 1.3 | Identifiers recognised in any form (D147, D149) | `src/identity.rs` | One function that takes the text and where it came from (the search box or the popover) and returns the identifier it holds, if any. Today `doi()` needs the whole text to be a DOI, so a publisher link with a DOI inside isn't found, and `pmid()` takes any number at the end of any link. Read PubMed, Europe PMC and OpenAlex links by their host; bare digits as [06](06-sources-and-search.md#add-by-identifier-f-03) says **Done 2026-12-10 (D167):** `identity::recognize` |
| ✅ 1.3 | Adding by hand (D147, D149, D150) | `src/vault.rs`, interface | A paper with `details_verified = false` and unknown labels; the core checks the title, year and DOI rules too. Authors are stored in the sources' "Given Family" order, since `identity::surname` takes a name's last word ("Ferracioli-Oda E" as typed would never match its PubMed record). The form's URL goes to `url`. The paper view offers Edit details, Add a DOI or PMID (a found record joins this one, D144) and Look it up again; a confirmed paper sets `details_verified` **Done 2026-12-10 (D167):** `Vault::add_manual` and `edit_manual`; Add a DOI or PMID writes the identifier into the paper and looks it up |
| ✅ 1.3 | Undo after a save, and Delete (D149, D150) | `src/vault.rs`, interface | Both move the paper to Trash, and "Moved to Trash · Undo" restores it. From the paper view, the view closes and focus moves to the next row; Undo opens it again. Nothing erases a `create`; a true undo waits for Phase 2 (D164, [05](05-sync-spec.md#merge-rules-per-data-type)) **Done 2026-12-10 (D167).** |
| ✅ 1.3 | Recent searches (D146) | device-local, the `local` table | The last 8 queries with their result count and date; remove one, clear all. Never an op and never synced **Done 2026-12-10 (D167):** `src/local.rs` |
| ✅ 1.3 | Step 1.3's form (D151, D161) | the `local` table, `core/biovault-tauri`, interface | The contact email and the keys in `local`. A changed value opens `Sources` again, since its `Config` is fixed when it opens. The dialog at launch while the email or the OpenAlex key is missing; the gear opens it until 1.8. Later keeps what was typed as a draft on the device, a setting only on Save **Done 2026-12-10 (D167):** `app/src/dialogs/SettingsDialog.tsx`; keys show as dots and their last 4 |
| ✅ 1.3 | The window, the paper view's limit on pages, and below the S canvas (D148, D155) | `tauri.conf.json`, `app/src/layout.css` | **Done 2026-12-09:** `minHeight` 640 (and the default height 640, so the first launch fits too). On a page the list keeps 320: the paper view stops at 760, or at the column less 320 (672 at S); under a column of 800 it lies over the list. The rule reads the class `page`, which the shell puts on the canvas (next row) |
| ✅ 1.3 | The shell (D111, D121, D140–D142, D145) | `app/src/` | On the empty map ground until 1.7, with no dots and no Map row. It injects the theme file's `css`, registers its `fonts` with the FontFace API (D110, D118), takes its pane widths from `layout.css` and gives the canvas the class `page` on a page. Its keyboard and focus model from the start: the tab order, F6 between regions, the Esc order, focus to what opens and back to the opener, the resize handle's keys, Ctrl Z while an undo toast is up (tests in [09](09-testing-and-release.md#test-layers-d75)). Its states: offline (the WebView's online and offline events; a waiting search runs again when the connection returns), before 1.7, and first launch **Done 2026-12-10 (D167):** `app/src/App.tsx`. The theme is a constructed stylesheet, since the CSP refuses inline `<style>`. The Vault and Categories rows stay hidden until their steps (carried over) |
| ✅ 1.3 | Paper lists are grids (D156) | interface | Results, the Inbox and the Vault list are `role="grid"`, one row per paper, with roving focus: ↑ ↓ between papers, → and Tab into the row's actions, ← and Shift Tab back, Enter opens, Home and End. With the paper view open, ↑ ↓ swap its content at once (no motion), scroll it to the top and keep focus in the list; Enter or F6 moves in. A click still moves focus to the paper's title. The largest change to what 1.3 builds **Done 2026-12-10 (D167):** `app/src/components/PaperList.tsx` |
| ✅ 1.3 | The Find papers and Inbox pages, and adding papers (D122, D135, D146, D147, D148) | interface | The Find papers page and its sidebar row; the Inbox page with the paper view over it; the Add by DOI or PMID popover, the search box's recognition, the manual form and their outcomes ([06](06-sources-and-search.md#add-by-identifier-f-03)) **Done 2026-12-10 (D167):** a long Inbox draws only what's on screen (`content-visibility`) |
| ✅ 1.3 | The paper view's contents and structure (D144, D150, D157) | interface | As [07](07-map-and-interface.md#other-screens-p1-unless-noted) lists them: the order; authors (up to 5, else the first three … the last · the count, opening in place); the identifiers as one mono line of copy buttons, 24 tall; trial chips (three, then "and N more"); the title an `h2`, section headers `h3`, abstract labels `h4`; the abstract capped at 64ch; the header without Process; More with Open in (only the sites that have the paper); the retraction banner's link ([06](06-sources-and-search.md#evidence-labels-d24-d25-f11)); a late notice keeps the reading position **Done 2026-12-10 (D167):** `app/src/components/PaperView.tsx` |
| ✅ 1.3 | Labels and tints (D154, D158) | interface | Badges in the `badge` style as it comes, with no `text-transform`. On a tint, `text-tertiary` becomes `text-secondary` and `accent-text` becomes `text-primary` with an underline; a control's focus ring inside a selected row gets a 2 px `surface-raised` gap **Done 2026-12-10 (D167).** |
| ✅ 1.3 | Failure states (D159, D164) | interface, the failure kinds above | A failed save ("Couldn't save · Retry"); a lookup error told apart from not found, naming the failed sources when only some failed; a source that needs you (a notice naming the fix, with Sources and keys); Refresh offline (the offline notice); the year filter's two messages. The vault error and failed writes can wait for the error shell **Done 2026-12-10 (D167):** the vault error is a plain error block for now (carried over) |
| ✅ 1.3 | Counts (D160) | interface | From `SearchUpdate::results`: its length is the merged count, announced; the results with more than one source are the overlap in the All chip's tooltip; a look-alike counts with its result. English grouping (`Intl.NumberFormat("en")`); a row's metadata clamped to 2 lines **Done 2026-12-10 (D167).** |
| ✅ 1.3 | Smaller items and motion (D161, D162) | interface | Hoverable tooltips (they stay while the pointer is on the control or the tooltip); `danger-hover` and `danger-pressed` on the crimson button; the sidebar folds by transform and the page reflows once; tooltips warm up; menus scale from their trigger; buttons press to 0.97 **Done 2026-12-10 (D167).** |

### Carried over from step 1.3

What step 1.3 left, each for the step that removes it (D167). When you start a step, do its rows first.

| Step | Left from 1.3 | Where | What the step does |
|---|---|---|---|
| ✅ 1.4 | The sidebar's Categories row is hidden: there's nothing to show yet | `app/src/App.tsx` | Show it with the category tree. Its design is done (D173, the CategoryTree card); add its keys to the Keyboard shortcuts dialog (D178) **Done 2026-12-17 (D188):** sitting 13's patch, with the Vault row (D186) |
| ✅ 1.4 | Categories are written with no checks: no name rules, no cycle check | `src/vault.rs` | The core enforces D174's names (trimmed, 1 to 60 characters, unique among live siblings in any case) and refuses a move into the category itself or under it. Delete takes the sub-categories along, and papers left without a live category go back to the Inbox. `order` is still written; the interface sorts by name (D173) **Done 2026-12-17 (D188):** `src/categories.rs`; the cycle check is in `oplog::apply`, so it holds for a synced op too |
| ✅ 1.4 | No category suggestions yet | a new `suggest` module in `biovault-core` | `suggest_categories` returns each topic with its subfield and field, and a new category is placed as D175 says ([06](06-sources-and-search.md#category-suggestions-d31)) **Done 2026-12-17 (D188):** `src/suggest.rs` |
| ✅ 1.4 | Ignored suggestions have nowhere to go | a migration; `src/oplog.rs` | The per-paper set of ignored suggestions, with add and remove ops (D176, [03](03-data-model.md#ignored-suggestion-d176), [05](05-sync-spec.md#merge-rules-per-data-type)) **Done 2026-12-17 (D188):** migration 0004, `add_member` and `remove_member` |
| ✅ 1.4 | The Inbox sorts by `created_at`, and nothing leaves it | `Vault::inbox` in `src/papers.rs` | `inbox_since`, leaving and coming back (D148, D149) **Done 2026-12-17 (D188):** derived in `oplog::apply` with the status |
| ✅ 1.4, before Export 3.3 | The theme generator knows neither `map-size` nor `number`, and writes a `map-` token as a CSS variable only if it is a colour | `app/scripts/theme-generator.ts` | Add the two families and write every `map-` token as a CSS variable (D172); update its two tests **Done 2026-12-14 (D172):** sitting 10's `generator-sitting-10.diff`; "writes every family as the spec says" covers the two families, and `theme.gen.ts` is regenerated from Export 3.2, which gives the map's alphas, durations and easings CSS variables too. Sitting 10's `tokens.json` generates with no errors. The repo keeps no copy of `F2-token-spec.md` |
| ✅ 1.4, after Export 3.3 | The shell's dotted ground uses stand-ins (2 every 24: `--border-width-focus` and `--space-6`) | `app/src/app.css` (the `.home` ground) | Read `--map-grid-dot-radius` and `--map-grid-pitch` (1.2 every 14, D169) **Done 2026-12-17 (D188):** `app/src/app.css` |
| ✅ 1.4, after Export 3.3 | Four values read the export's names with a fallback until it lands: `size-scrollbar` (`space-2`), the `wordmark` and `rail-count` styles (the panel title's and the badge's), and `size-popover-l` (`size-toast`) | `app/src/app.css` | Export 3.3 carries them with sitting 10's tokens: 180 tokens, 18 type styles (D168, D172, D178). Run `npm run theme`; nothing else has to change, and the fallbacks can go. Checked on 2026-12-15 with the three tokens added to sitting 10's file: no errors, and every name the styles read is there **Done 2026-12-17 (D188):** Export 3.3 came inside sitting 13's patch (D187); the fallbacks are gone |
| ✅ After the usability test | Its 72 findings (D178, D179) | `app/src/`, `core/` | Fix or keep each one **Done 2026-12-15 (D178):** `usability-fixes.diff`, with the six things the check on Windows found (the decision log, after D179) |
| ✅ After the usability test | A retracted paper only OpenAlex returns says "Retraction status unknown" (finding 5.7) | `core/biovault-core/src/sources/openalex.rs` | Read OpenAlex's own flag **Done 2026-12-15:** `is_retracted`, true → Retracted; the OpenAlex fixtures recorded again ([06](06-sources-and-search.md#evidence-labels-d24-d25-f11)) |
| ✅ 1.6 | The sidebar's Vault row and Home's scope switch (My vault · Find papers) are hidden; Home's box searches the sources only | `app/src/App.tsx`, `app/src/pages/Home.tsx` | Show them with vault search (D99, D122) **Done 2026-12-23 (D225):** with step 1.6's patch |
| ✅ 1.8 | The vault error is a plain error block: no Try again, no Show the vault's folder; a failed write has no toast with Retry | `app/src/App.tsx`, the commands | The error shell (D159). **Done 2026-12-27 (D251):** both buttons, and the toast with Retry |
| Any | A spent OpenAlex budget isn't told apart from its per-second limit (both may be 429), so it reads "Couldn't reach OpenAlex" and still gets three retries | `HttpError::status` in `src/sources.rs` | Record one real answer when it happens (`record_error_fixtures`), then name it (D164). OpenAlex's answers carry what's left of the day's budget in a header, `X-RateLimit-Remaining-USD` (seen 2026-12-15), which may tell the two apart |
| Any | Europe PMC's search sometimes takes 10 s or more (seen 2026-12-10), so the 15 s limit cuts it off now and then; lookups after a save have no limit of their own and can hold the details line for 30 s | `SOURCE_LIMIT`, `Web` in `src/sources.rs` | Watch it in use; raise the limit or add one to lookups if it bothers you |
| Any | tauri-specta, specta and specta-typescript are release candidates, pinned exactly | `core/biovault-tauri/Cargo.toml`, `core/biovault-core/Cargo.toml` | Move to 2.0 once released ([04](04-architecture.md#core--interface-boundary)) |
| After the usability test (nobody reported it) | A result waits to grow while the pointer is on it, not also while it's on screen (D146) | `app/src/pages/FindPapers.tsx` (`shortcut:`) | Hold rows in view too, if growing rows bother people |
| ✅ Design side | The Add by DOI or PMID popover's 360 has no token; it borrows `size-toast` | `app/src/app.css` (`shortcut:`) | A size token in the next export **Done 2026-12-14 (D168):** `size-popover-l` (360) is in the Design System and ships with Export 3.3; `app/src/app.css` reads it already, with `size-toast` until then (D178) |

### Carried over from the step 1.4 handover

Sitting 13's interface patch is applied and the core's commands are built to its contract (D180, D188). Nikos parked what was still pending on 2026-12-17, for when the step's development started; the 1.4 rows were done first, the same day (D189).

| Step | Pending | Where | What to do |
|---|---|---|---|
| ✅ 1.4, first · human-owned | While you type, every autosave carries the version the block showed when the edit began, so the second one's `base` isn't the op it overwrites, which 05's rule reads as a concurrent edit | `BlockField` in `app/src/components/Findings.tsx` (`if (!focused.current)`) | Send the version the interface's own last save returned: one line, with a test of two saves in one edit. 05's rule stays as written, and a sync arriving mid-edit is still caught. Ops keep the `base` they were recorded with, so it goes in before you write findings you mean to keep **Done 2026-12-17 (D189), approved by Nikos:** saves also go one at a time, and coming back to a block before the list reloads keeps your own last version |
| ✅ 1.4 · human-owned | Two parts of D188 waited for Nikos's review: the set ops, and learned suggestions counted from the add ops | D188 (1) and (2); `apply_member` in `core/biovault-core/src/oplog.rs` | Review them, then write the set ops' values into [05](05-sync-spec.md#operation), which the handover left as it was **Done 2026-12-17 (D189):** both approved as built; the values are in 05, with the clock order they rely on |
| ✅ 1.4 | The upgrade to schema 4 ran in tests and on new vaults only, and an older build refuses a vault once it's upgraded | `migrations/0004_processing_and_categories.sql` | Open a copy of a real 1.3 vault with the new build first, and keep a copy of `vault.db` **Done 2026-12-17 (D189):** a vault written by the 1.3 code and a copy of Nikos's own (schema 1, empty) both open, with nothing changed but the new columns |
| ✅ 1.4 | The interface refuses names the core allows: it also ignores accents and leading zeros ("Café" and "Cafe", "Phase 2" and "Phase 02"), where D174 ignores case only | `nameProblem` in `app/src/lib/processing.ts` | Compare names as the core does (`named` in `src/categories.rs`); keep the collation for sorting **Done 2026-12-17 (D189):** `sameName`; the picker's Create uses it too, where "Cafe" filed the paper under "Café" |
| ✅ 1.4 | While the moment waits for you to leave the takeaway, the checklist already tells screen readers "Processed." | `checklistWords` in `app/src/lib/processing.ts`, `Checklist` | Say it when the moment plays (D184) **Done 2026-12-17 (D189):** as the status's text, not its label, so a change is announced |
| ✅ 1.4 | A paper row's dot and title sit 3 to the right of the board (in the build since 1.3) | `.paper-row` in `app/src/app.css` | Bring them to the PaperRow card **Done 2026-12-17 (D189):** the dot's column is the dot's own width: 16 and 38 from the row's edge |
| ✅ 1.8 | The list pane's right edge can't be dragged, as the ResizeHandle and ListPane cards have it (320 to 480, D238) | `ResizeHandle` in `app/src/components/PaperView.tsx`, `app/src/layout.css` | Add it with Settings' width preference (D161, D189, D238). **Done 2026-12-27 (D251):** one `ResizeHandle` for both panes |
| ✅ Design side | Step 1.4's command contract still lists `unignoreSuggestion`, which nothing called | `command-contract.md` | Take it out (D190) **Done 2026-12-21 (D205)** |
| ✅ Design side | The PaperRow card lists Process among an Inbox row's actions; sitting 13's boards and the build show More only | PaperRow card | Say which (D189) **Done 2026-12-21 (D205):** More only |
| ✅ 1.8 | Restore exists as Undo only | `restore_category`, `restore_block`, `restore_finding` | Trash calls the same functions, so a category restored there follows D181's rules too. Each answers everything it brought back, so Undo deletes exactly that (D245). **Done 2026-12-27 (D251):** `src/trash.rs` |
| ✅ Any | A list row is read with the whole paper, its abstract included: 0.07 s for 1,000 papers, 0.37 s for 5,000 | `Vault::rows` in `src/papers.rs` | Read only what a row shows, if a large vault feels slow. The map asks for all of them after every change, and they are more than half of its 0.1 s (D231) **Done 2026-12-23 (D232):** `map` takes 40 ms at most with 1,000 papers |

### Carried over from the step 1.5 handover

Step 1.5's interface patch is applied, the core's commands are built to its contract, and both were tried on Windows (D213, D214). What is left:

| Step | Pending | Where | What to do |
|---|---|---|---|
| ✅ 1.5 · human-owned | 05 named a link's note in two rows, "last writer wins" and "keep both", and the interface sent no `base` with it | [05](05-sync-spec.md#merge-rules-per-data-type); `src/links.rs`; `setLinkNote`, `changeLink` | Nikos picks one. **Done 2026-12-22 (D214): keep both.** Each edit of a note carries the version it started from |
| ✅ 1.5 · human-owned | 05 didn't name a lead's claim or an attachment's caption, and neither carried the version an edit started from | [05](05-sync-spec.md#merge-rules-per-data-type); `src/leads.rs`, `src/attachments.rs`; `setLeadText`, `setCaption` | Nikos picks their rule. **Done 2026-12-22 (D214): keep both,** as a link's note |
| ✅ Design side | Step 1.5's command contract has `setLinkNote`, `changeLink`, `setLeadText` and `setCaption` without `base`, and a `Link`, `Lead` and `Attachment` without their text's version | `command-contract.md` | Add them (D214), so a later patch doesn't take them out **Done 2026-12-23 (D219)** |
| ✅ 1.5 | The build hasn't been compared card by card with sittings 11, 14 and 15; step 1.4's comparison found several things its patch had missed (D189) | The cards D191–D213 name | Compare them, and fix or record each difference **Done 2026-12-23 (D215, D220):** the design side compared 49 screens with their boards, the coding side the step's cards and the app in its real window |
| ✅ 1.5 | While a dialog is open, its scrim covers the title bar: the window can't be moved, minimised or closed with the mouse, "Before you search" at first launch included. Alt F4 and Alt Space weren't tried | `.scrim` in `app/src/app.css`, `TitleBar` | Say how the band looks above a scrim; then it's a small change **Done 2026-12-23 (D219, D220):** the band dims with the page and keeps working; the focus stays in the dialog |
| ✅ Design side | Step 1.5's command contract has `attachImage` refuse a file that isn't an image | `command-contract.md` | It answers `null` for one, and fails only when the image couldn't be kept (D221), so a later patch doesn't take it back **Done 2026-12-23 (D224)** |
| Any | Hovering Maximise doesn't open Windows 11's Snap Layouts, as D192 allows | `app/src-tauri/` | The window answers Windows' hit test for that button as `HTMAXBUTTON`; only Windows code can (D213) |
| ✅ 1.6 | Link to… doesn't fold accents: "cafe" doesn't find "Café" | `has` in `src/links.rs` (`shortcut:`) | Use vault search's matching once it exists **Done 2026-12-23 (D226):** both compare words through `plain` in `src/find.rs`, and the marks follow |
| ✅ 1.8 | A removed attachment keeps its row and its file | `src/attachments.rs` | The 30-day purge removes the row, and the file once no attachment names it (D214). Its sweep starts from the folder, not from the rows: a file no row names goes too, since an image is written before its row, and a failed write leaves it behind (D221). **Done 2026-12-27 (D251):** `attachments::sweep` |
| Any | A middle name spelled like a surname's particle joins the surname: "Hung Van Nguyen" reads "Van Nguyen H" | `shortName` in `app/src/lib/format.ts` (`shortcut:`) | Keep the family name that PubMed, Europe PMC and Crossref send, if it bothers you (D220) |
| P2 | Two versions of a link's note, a lead's claim or an attachment's caption need a design: side by side, pick one or merge them | Step 2.5's conflict screen | Design it before sync's conflict screen is built (D214, D219) |
| P2 | Android's launcher icon is still Tauri's | `app/src-tauri/gen/android/` | The mark in adaptive layers (D191) |

### Carried over from the step 1.6 handover

Step 1.6's interface patch is applied, the core's commands are built to its contract, and both were tried on Windows (D224, D225). What is left:

| Step | Pending | Where | What to do |
|---|---|---|---|
| ✅ 1.6, first · human-owned | 05 doesn't have the `not_related` set or say what `append` does | `apply_member` and `apply` in `core/biovault-core/src/oplog.rs` | Review them, then write them into [05](05-sync-spec.md#operation), as D188's were **Done 2026-12-23 (D226):** both approved as built; 05 has them |
| ✅ 1.6 · human-owned | The log's last event of a pair says how a suggestion stands, an Undo included | [08](08-ml.md#3--decision-logging--from-day-one-d66) | Confirm that training will read it so, before there are many events **Done 2026-12-23 (D226):** Nikos confirmed it: the last answer counts, and an Undo is no answer |
| M1 | How close counts as related was measured on 248 PubMed abstracts, not on your papers | `PAPER_FLOOR`, `SHORT_FLOOR` in `src/related.rs`; `FLOOR` in `src/find.rs` | Check them on docs/08's evaluation set once your vault has about 50 papers, during M1's two weeks (Nikos, D226). A new floor is a new `SCORER` version |
| ✅ 1.6 | The build hasn't been compared card by card with sitting 15's Related and search boards | The cards D222–D224 name | Compare them, and fix or record each difference (D189, D220) **Done 2026-12-23 (D226)** |
| ✅ 1.6 | A half-typed word is found only when it starts a stem: "sorenes" finds nothing until "soreness" | `Vault::search` in `src/find.rs` | An index without stems beside this one, if it bothers you **Done 2026-12-23 (D226),** without an index: the texts themselves are read for the words it starts |
| Any | A filter narrows the 200 results a search sends, so in a large vault a match past the 200th isn't found by filtering (D226) | `MOST` in `src/find.rs`; `app/src/pages/ListPane.tsx` | Send the filters with the search, if it bothers you. The map does light every match, filtered or not (D232) |
| 2.2, first | The Android app closes at start: "Didn't find class app.tauri.opener.OpenerPlugin". The plugin came with step 1.3, and its Android half isn't built in, because only `biovault-tauri` depends on it (D227) | `app/src-tauri/Cargo.toml` | Add `tauri-plugin-opener` there too: with that line it started on the phone on 2026-12-23. The dialog plugin (1.8) is left out of the Android build for the same reason; the phone's own way to save and pick a file comes with its Settings (D251) |
| P2 | On the phone the reading models take 300 MB, and 180 after a quiet minute (D227) | `rest` and `IDLE` in `src/ml/reader.rs` | Let both go when the app goes to the background, if Android closes it too often |
| ✅ 1.8 | The purge leaves a purged item's search words, fingerprint and not-related pairs behind | `src/find.rs`, `src/ml/reader.rs`, `src/related.rs` | Remove them with it. **Done 2026-12-27 (D251):** they go in the same transaction |

### Carried over from the step 1.7 handover

Step 1.7's interface patch is applied, the core's commands are built to its contract, and both were tried on Windows (D230, D231). What is left:

| Step | Pending | Where | What to do |
|---|---|---|---|
| ✅ 1.7, first · human-owned | 05 says a dot's place is last writer wins, but not that `x`, `y` and `pinned` are one value, nor how it's logged | `apply_place` in `core/biovault-core/src/oplog.rs` | Review it, then write it into [05](05-sync-spec.md#operation), as D188's and D226's were. Before you lay out a vault you mean to keep: ops keep the form they were recorded in **Done 2026-12-23 (D231):** approved by Nikos as built; 05 has it |
| ✅ 1.7 | The build hasn't been compared card by card with sittings 10 and 11's boards | The cards D228–D230 name | Compare them, and fix or record each difference (D189, D220, D226) **Done 2026-12-23 (D232)** |
| ✅ 1.8 | Whether the Leads layer shows is kept on this device, where the contract has a synced setting | `Vault::show_leads` in `src/map.rs` | Move it to the synced settings, with the contact email (D151, D231). **Done 2026-12-27 (D251):** one of the three settings that will sync; what the device had kept moves there once |
| ✅ 1.8 | The purge leaves a purged paper's or lead's place behind | `map_position` | Remove it with it (contract, §3). **Done 2026-12-27 (D251):** it goes with it |
| 2.2 | The map's frame times and battery use weren't measured on the phone | `app/src/map/` | Measure them there (D86), with the phone map |
| P2 | Two devices that each lay out a different vault before their first sync end up with a mix of two layouts: the same on both, but untidy | `usePlaces.ts`; [05](05-sync-spec.md#merge-rules-per-data-type) | Look at it with sync. Until then Tidy up mends it (D231) |
| P2 | Tidy up adds about 0.3 MB to the log for every 1,000 dots, and the log is kept in full | `Vault::save_places` | If it bothers you: one op for all of them takes a quarter of that, but no longer belongs to one entity, which 05's rules count on (D231) |

## Phase 1 — Desktop vault (~150–250 h) → **M1 "it remembers for me"**

**How design reaches development (D180, D198):** once all of a step's design is done, at the last sitting before development continues on it, the design side hands over one tested patch of the interface, built from the boards and cards, with its export inside. New core commands are written by hand into the patch's `bindings.gen.ts` and listed with their rules in a `command-contract.md`. The coding side applies the patch, builds the core to the contract, and runs `cargo test`: the regenerated bindings should match the patch's, and any difference is a question about the contract.

**The order from here (D228):** step 1.7's development (done), sitting 16 (first run, Settings and Stats; done 2026-12-23, D234–D240), sitting 17 (Trash, Export and import; done 2026-12-23, D241–D244), sitting 18 (step 1.8's patch; done 2026-12-23, D246–D250), step 1.8's development (done 2026-12-27, D251). Gate G4, that Phase 1's design is complete, closes when Nikos confirms it. Then M1's two-week test.

Suggested build order (each step usable on its own):

| Step | Work | Features |
|---|---|---|
| 1.1 | Repo, core skeleton, SQLite schema + migrations, **op log recording from day one** (so P2 sync works on existing data); the [Spike 0 carry-overs](#carried-over-from-spike-0) marked 1.1. **Built 2026-11-28 (D89)** | — |
| 1.2 | Source clients (PubMed, Europe PMC, OpenAlex, Crossref, Unpaywall) with fixtures; identity merge; evidence labels. **Built 2026-11-29 (D90)**: the core side; the search screen, paging and "in vault" marks come with 1.3 | F-01 (core) |
| Before 1.3 | **Theme generator** (`npm run theme`, D101, D110): writes `app/src/theme/theme.gen.ts` from the Design System's `tokens.json`; CI regenerates it and fails on a diff. Fonts and icons ship whole beside it (D116, D128). **Built 2026-12-05**, now on Export 5 (D249) | — |
| 1.3 | Search UI, save to Inbox, add by identifier and by hand, paper view, Read button, Scholar button; the shell with its keyboard and focus model; step 1.3's form for the email and keys. The design is complete and confirmed (G1, CP-1, D166). What to build: the [carry-overs from 1.2](#carried-over-from-step-12) and [the design's items](#from-the-design-for-13). **Built 2026-12-10 (D167).** The usability test ran on it, and its fixes are in since 2026-12-15 (D165, D178, D179, [09](09-testing-and-release.md#usability-test-d154d163)) | F-01, F-02, F-03, F-05 |
| 1.4 | Findings as block stacks, processing, categories + suggestions + learned mappings, derived status; the Inbox page's leaving and coming back (`inbox_since`, D148, D149). Its design is sittings 10, 12 and 13 (D168–D187; G2 confirmed 2026-12-17), handed over as `step-1.4-interface.patch` with `command-contract.md` and Export 3.3 (D180, D187). **Built 2026-12-17 (D188, D189; reviewed, D190):** the patch and the core's commands, then the [handover's rows](#carried-over-from-the-step-14-handover) and what was missing against the cards. Sitting 11 follows, for step 1.7 (D168) | F-04, F-06, F-09 |
| 1.5 | Typed links, leads, attachments; the app's own title bar and its icon. Its design is sittings 11 (the shell's part), 14 and 15 (D191–D193, D199–D209, D212; G3 confirmed 2026-12-22), handed over as `step-1.5-interface.patch` with `command-contract.md` and Export 4 (D204, D213). **Built 2026-12-23 (D214, D220):** the patch and the core's commands, then CP-2's patch (D215–D219) and what was missing against the cards; what's left for later steps is in the [handover's rows](#carried-over-from-the-step-15-handover) | F-07, F-08 |
| 1.6 | SPECTER2 on desktop, keyword + meaning vault search, "related" prompt, **decision logging**. Its design is D201, D211 and D222–D224, handed over as `step-1.6-interface.patch` with `command-contract.md`. **Built 2026-12-23 (D225–D227):** the patch and the core's commands, then the [handover's rows](#carried-over-from-the-step-16-handover) and SPECTER2's files in the installer, then the fixes of a review | F-10, F-11 |
| 1.7 | Map renderer: layout worker, stable positions, layers, focus mode, Tidy up. Its design is D169–D172, D194–D196, D210 and D228–D230, handed over as `step-1.7-interface.patch` with `command-contract.md`. **Built 2026-12-23 (D231, D232):** the patch and the core's commands, then what was missing against the cards; what's left for later steps is in the [handover's rows](#carried-over-from-the-step-17-handover) | F-12 |
| 1.8 | Trash, with the purge when BioVault starts and once an hour after (D241); export (your whole vault as one zip, Markdown, BibTeX/RIS) + import (D242–D245, [12](12-export-formats.md)); Stats, settings & first run. Its design is D234–D250, handed over as sitting 18's patch with `command-contract.md`. **Built 2026-12-27 (D251)** | F-13…F-16 |

**M1 test:** for two weeks, every paper you read goes through BioVault instead of phone notes or paper. Stats show what share got processed.

> It's fine to stay on M1 for months. The desktop vault alone delivers most of the value.

## Phase 2 — Android + sync (~100–180 h) → **M2 "one vault, two devices"**

| Step | Work | Features |
|---|---|---|
| 2.1 | **Sync simulator first** (test-first): HLC, version vectors, merge rules against simulated devices | F-22 (core) |
| 2.2 | Android build: phone layouts, Inbox home, phone map | F-20 |
| 2.3 | Discovery, QR pairing, encrypted sessions, manual-address fallback | F-21 |
| 2.4 | Real protocol over the network; blob transfer; version check | F-22, F-24 |
| 2.5 | Conflict resolution UI; sync health in Stats; signing key + release APK | F-23, F-25 |

**M2 test:** a week of daily use on both devices with zero lost or duplicated edits; simulator green.

## Phase 3 — Next (in this order, D77)

| # | Feature | Rough hours |
|---|---|---|
| 1 | Timelapse button (F-30) | 10–20 |
| 2 | Topic feed with "why" + retraction alerts (F-31, F-32) | 40–70 |
| 3 | Suggestion layer + keyword hubs (F-33) | 20–40 |
| 4 | Your own link model (F-34) — when ~200 links / ~300 decisions exist | 30–60 |
| 5 | Sketching (F-35) | 30–50 |
| 6 | In-app open-access reader + your own PDFs (F-36) | 40–80 |
| 7 | Bring-your-own-model connector (F-37) | 15–30 |

## Phase 4 — Later (parked, D56)
Path view · timeline layout · ClinicalTrials.gov as a searchable source · custom link types · highlight-to-finding in PDFs.

## Working with AI agents (D77)

- **Agent-ready by design:** every feature in [02](02-features-and-flows.md) has "done when" criteria; hand agents one step at a time with the relevant doc sections.
- **Human-owned** (agents assist; you design, review every line, and must understand it):
  1. Sync merge rules, conflict detection, the simulator's assertions ([05](05-sync-spec.md)).
  2. Link-model features, evaluation protocol and the replace-or-not decision ([08](08-ml.md)).
  3. The rule that AI never writes a takeaway (enforced in core).
- **Guardrails:** core tests + simulator must pass before merging; no new dependency without a license check (D63).

## Open items (deliberately left for later)

| Item | Status |
|---|---|
| Visual design / identity | Designed in the BioVault Design System (D91), each step's part before that step (D92); 1.3's to 1.7's are done (D166, D187, D213, D224, D230); each comes with its step's patch (D198). What any design must cover: [07](07-map-and-interface.md#design-brief) |
| Importing existing phone/paper notes | Not planned; add manually (my call) |
| Importing a Zotero/BibTeX library | Not in v1; candidate for P4 (my call) |
| Preprint → published version | Offer to merge when the published version appears; build alongside retraction alerts in P3 (my call) |
| Feed cadence, caps, notification style | Decide when building F-31 |
| Two devices creating the same category name under one parent | A Phase 2 merge rule, Nikos's to decide (D174, [05](05-sync-spec.md#merge-rules-per-data-type)) |
| Text recipe for fingerprinting findings | Settle with the reader evaluation set ([08](08-ml.md)) |
| Going public | Requires: final name check (F22), per-user API keys, iOS decision, a short privacy note |
