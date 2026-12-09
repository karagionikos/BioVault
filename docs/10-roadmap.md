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
| 1.6 | ONNX Runtime environment in a `OnceLock`: two first calls at once make the second fail | `core/biovault-core/src/ml/specter.rs` | Give the environment one owner in the `ml` module |
| 1.6 | `ort` is a release candidate, pinned exactly (`=2.0.0-rc.15`), which needs Rust ≥ 1.92 | `core/biovault-core/Cargo.toml` | Move to `ort` 2.0 once released; set the Rust version it needs |
| 1.6 | Model files placed by hand; the app loads whatever is in the folder | [`models/`](../models/README.md) | Fetch script, and a checksum check before loading |
| 1.7 | Map colors hard-coded, not in the theme file (D75) | the spike's `app/src/MapView.tsx` (removed in 1.1, still in git history) | Read them from the theme |
| 1.7 | PixiJS redraws every frame, even when nothing moves | the spike's `app/src/MapView.tsx` | Render on demand, to spare the phone's battery. PixiJS itself was removed with the map test; add it back here |
| 1.7 | Only the camera moved: moving dots (layout settling, dragging), labels and desktop frame times weren't measured (D86) | — | Measure them on the phone and the desktop. The spike's test scene, frame statistics and pan/zoom math are in git history: `git show eb72b21:app/src/map.ts` |
| 1.8 | License notices not inside the app: ONNX Runtime's `ThirdPartyNotices.txt`, the BSD-3 texts of curve25519-dalek and tiny-lru, SPECTER2's Apache-2.0 text, the ISC notices of ring, rustls-webpki and untrusted, and webpki-roots' CDLA-Permissive-2.0 text (step 1.2) | [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md) | Bundle them and show them under Settings → About, before any build leaves your devices |
| 1.8 | Placeholder app icons (Tauri's logo) | `app/src-tauri/icons/` | Generate them from the Design System's app-icon master, exported to `app/app-icon.png`: Tauri's default input, so `npm run tauri icon` needs no arguments (D109) |
| 2.2 | Android draws under the status bar, so the main screen's heading sits under the clock (the removed map test was the only screen that padded for it) | `app/index.html`, `app/src/App.tsx` | Pad every phone screen by the safe-area insets |
| 2.3 | A new Noise key per launch; every peer accepted | `lan.rs` | Pairing with QR and pinned keys (F-21) |
| 2.3 | A denied "Nearby devices" permission is only hinted at in an error message | `lan.rs` (`NOT_FOUND`) | Check the permission and link to the setting (F-21, D85) |
| 2.3 | `MulticastLock` held for the app's whole life; the permission requested at every launch | `MainActivity.kt` | Hold the lock only while discovering; ask for the permission in context |
| 2.3 | IPv4 only, no manual `ip:port` fallback, and the listener serves one connection at a time | `lan.rs` | Add the fallback (F-21); serve connections side by side |
| 2.3 | Wi-Fi ↔ Wi-Fi untested (D85) | — | Test it |
| 2.4 | Model files reach the phone by `adb push` | [`models/`](../models/README.md) | Blob transfer or a download, checksum-verified |

### Carried over from step 1.2

Step 1.2 built F-01's core only (D90). These parts wait for the search screen: do them in 1.3, with the design's items after them, and answer the questions below when it starts.

| Step | Left from 1.2 | Where | What 1.3 does |
|---|---|---|---|
| 1.3 | No paging: each source gives its first 25 results only | `PAGE` in `core/biovault-core/src/sources.rs` (`shortcut:`) | "Load more" ([06](06-sources-and-search.md#search-flow-f-01)). PubMed pages with `retstart`, OpenAlex with `page`, Europe PMC only with the `cursorMark` its previous answer returned. Re-record the fixtures afterwards (`record_fixtures`) |
| 1.3 | No commands or events for search and save | `core/biovault-tauri` | Run `Sources::search` off the main thread (it returns when every source is done) and forward each `SearchUpdate` as a `search_results` event ([04](04-architecture.md#core--interface-boundary)). Keep one `Sources` for the whole app: the rate limits and the cache lock live in it |
| 1.3 | No source chips, filters or "in vault" marks | — | F-01 and [06](06-sources-and-search.md#search-flow-f-01): chips, filters (year, study type, species, peer-reviewed only, hide retracted), and each result marked "in vault · processed" or "in vault · inbox" by matching its identifiers against the vault |
| 1.3 | A `Record` can't be saved as a paper yet | `src/vault.rs` | A save function: the label columns from `Labels::…::as_str()`, `mesh_terms` as `[{name, major}]` ([03](03-data-model.md#paper)), and a stored name for each `Source` in `sources` (only display names exist so far) |
| 1.3 | Look-alikes are kept apart, and nothing asks about them yet | `Record::likely` in `sources.rs` | Saving a result that holds look-alikes asks "Is this the same as …?" and joins them only on a yes (D90 (10)). Saving and add by identifier first check the vault with `identity::same`: `Yes` opens the existing paper (F-03), `Likely` asks |
| 1.3 | "Refresh details" would replay cached lookups for up to 30 days | `Sources::details` and `get` in `sources.rs` | Let a refresh skip the cache (D90 (4)) |

**From the design sittings, for 1.3 (D144–D149)**

| Step | What the design needs | Where | What 1.3 does |
|---|---|---|---|
| 1.3 | Your label corrections, kept beside the sources' values (D144) | a migration (with `url`, D149), `src/vault.rs` | Per label (study type, species, peer review, retraction): your value, empty unless set, and when you set it. The `label_*` columns stay the computed values, so Refresh details rewrites only those. The shown value is yours, else the computed one, and filters use the shown value. "Back to the sources' value" empties yours. Plain last-writer-wins fields, so 05's rules don't change |
| 1.3 | The retraction banner's link (D144) | interface | `https://doi.org/<doi>`, else the PubMed page from the PMID, else the Europe PMC page from the PMCID, else no link |
| 1.3 | Rows keep their order of arrival (D146); today every answer re-interleaves and re-ranks the whole list | `Sources::search`, `identity::merge` | The first source's list in its own order; each later answer merges `Yes` copies into their rows in place, adds look-alikes to `likely`, and appends new papers. D90's agreement ranking goes ([06](06-sources-and-search.md#search-flow-f-01)) |
| 1.3 | A time limit per source, and a retry for one source (D146) | `Sources::search` | 15 s per source, retries included (my call; the design drew 10): past it the source counts as failed and a late answer is dropped. A search for one source alone, for Retry and for Load more's next page (with the paging row above) |
| 1.3 | Offline told apart from other failures (D145), and the kinds D159 names | `SearchUpdate::failed`, `details`' failed list, `HttpError`, `Sources::get` | Failures are strings today: `get` turns every `HttpError` into "Source: message", so its status code and its `retry` flag are lost. Keep their kind, so "every source failed with a network error" can show the offline card; the interface also listens to the WebView's online and offline events. A waiting search runs again when the connection returns. D159's kinds: no connection, timed out, server error (5xx), rate limited (429), rejected (401, 403), a source's answer unreadable, and Unpaywall without an email (`auth` already fails apart). A rejected OpenAlex key, its spent budget and a rejected Unpaywall email each need their source's real answer recorded first ([the open question](#carried-over-from-step-12)). A spent daily budget isn't worth the three retries a 429 gets today |
| 1.3 | Recent searches (D146) | device-local, the `local` table | The last 8 queries with their result count and date; remove one, clear all. Never an op and never synced |
| 1.3 | Identifiers recognised in any form D147 lists | `src/identity.rs` | One function that takes what was typed or pasted and returns the identifier it holds, if any. Today `doi()` needs the whole text to be a DOI, so a publisher link with a DOI inside isn't found, and `pmid()` takes any number at the end of any link. Read PubMed, Europe PMC and OpenAlex links by their host. Bare digits (D149): in the search box a PMID only after "PMID" or inside a PubMed or Europe PMC link, and 5 to 8 bare digits let the interface offer "Add PMID … instead"; in the Add by DOI or PMID popover (D159), always a PMID. So the function takes where the text came from |
| 1.3 | Adding by hand (D147, D149) | `src/vault.rs` | A paper with `details_verified = false` and unknown labels; the core checks the title, year and DOI rules too. Authors are stored in the sources' "Given Family" order. `identity::surname` takes a name's last word, so "Ferracioli-Oda E" as typed would never match its own PubMed record. The form's URL goes to the new `url` column ([03](03-data-model.md#paper)) |
| 1.3 | Undo after a save (D149) | `src/vault.rs`, interface | A delete: the paper goes to Trash, and "Moved to Trash · Undo" restores it. Nothing erases a `create` (05 unchanged). D161 asks for a true undo; [the open question](#carried-over-from-step-12) below |
| 1.3 | The paper view's limit on pages (D148) | `app/src/layout.css` | On a page the list keeps 320: the paper view stops at 760, or at the column (the canvas less two `space-6` margins) less 320. That gives 672 at S. **Written 2026-12-09,** with D155's overlay below it: the shell gives the canvas the class `page` on a page |

**From design sitting 9, for 1.3 (D150, D151, D153)**

| Step | What the design needs | Where | What 1.3 does |
|---|---|---|---|
| 1.3 | The paper view's contents (D150) | interface | [07](07-map-and-interface.md#other-screens-p1-unless-noted): the order; authors (up to 5, else the first three … the last · the count, opening in place); the identifiers as one mono line, each a button that copies the bare value; trial chips (three, then "and N more"); the abstract's labelled parts as headings; the header without Process; Read's three words, shown once Unpaywall has answered; More with Open in (only the sites that have the paper) |
| 1.3 | An abstract's labelled parts (D150; answered below) | `sources/pubmed.rs`, `europepmc.rs`, `crossref.rs`, `strip_tags`, `identity::combine`, a migration | Keep the parts as `[{label?, text}]` beside the whole text: PubMed's `Label` attribute, Europe PMC's `<h4>` text, Crossref's JATS section titles. `combine` takes the parts from the record its abstract came from. `abstract` stays as it is, so search, trial numbers and SPECTER2 don't change |
| 1.3 | When Unpaywall last answered (D150; answered below) | `Record`, `Sources::details`, a migration | A nullable paper field, `oa_checked_at` (Unix ms, D153): written whenever Unpaywall answers on a save or a refresh, found or not; kept when it fails or isn't asked. An answer from `api_cache` is dated when it was fetched (its expiry less the 7 days) |
| 1.3 | Details arriving, per source (D150) | `Sources::details`, `core/biovault-tauri` | `details` returns once, at the end; it doesn't report rounds. Report each answer as it comes, with the sources still pending, as `search`'s `on_update` does, and forward it as an event. The pending set can grow between rounds (PubMed joins once a PMID turns up; Crossref and Unpaywall once a DOI does): a source joins the line when its lookup starts and leaves when it answers (D153) |
| 1.3 | Read's address and timing (D153) | `Sources::details`, interface | No DOI but a PMCID: "Read free copy" opens the paper on PubMed Central, from the PMCID; with a DOI, Unpaywall decides. Read appears once Unpaywall has answered, or when the lookup ends if Unpaywall failed or couldn't be asked (no DOI, no email). Unpaywall failing on the first save: "Read at publisher", and the notice "Couldn't reach Unpaywall, so free copies weren't checked. The other details are up to date." with Retry |
| 1.3 | A refresh that failed (D150) | `Sources::details` | It already returns the failed sources and keeps what the paper held where no source answered. Retry asks only the failed sources; your corrected labels stay (the D144 row) |
| 1.3 | A hand-entered paper (D150) | interface, `src/vault.rs` | Edit details: the manual form, filled in. Add a DOI or PMID: the Add by DOI or PMID popover for this paper, where a found record joins this one (D144). Look it up again: `details`. A confirmed paper sets `details_verified` |
| 1.3 | Delete from the paper view (D150) | interface | To Trash; the paper view closes and focus moves to the next row; Undo restores it and opens it again |
| 1.3 | Step 1.3's form (D151) | the `local` table, `core/biovault-tauri` | The contact email and the keys in `local`. A changed value opens `Sources` again, since its `Config` is fixed when it opens. The dialog at launch while the email or the OpenAlex key is missing; the gear opens it until 1.8. Later keeps what was typed as a draft on the device, a setting only on Save (D161) |

**From the Post-Sitting 9 audit, for 1.3 (D154–D162)**

| Step | What the design needs | Where | What 1.3 does |
|---|---|---|---|
| 1.3 | The window and below the S canvas (D155) | `tauri.conf.json`, `app/src/layout.css` | **Done 2026-12-09:** `minHeight` 640 (and the default height 640, so the first launch fits too); on a page, under a column of 800 the paper view lies over the list |
| 1.3 | Paper lists are grids (D156) | interface | Results, the Inbox and the Vault list are `role="grid"`, one row per paper, with roving focus: ↑ ↓ between papers, → and Tab into the row's actions, ← and Shift Tab back, Enter opens, Home and End. With the paper view open, ↑ ↓ swap its content at once (no motion), scroll it to the top and keep focus in the list; Enter or F6 moves in. A click still moves focus to the paper's title. The largest change to what 1.3 builds |
| 1.3 | The paper view's structure (D157) | interface | The title an `h2`, each section header's button inside an `h3`, abstract labels `h4`; identifier buttons 24 tall, wrapped lines 24 apart; a long DOI may break after "/", ".", "(" or ":"; a missing journal or year drops with its separator, no authors reads "No authors listed"; the abstract capped at 64ch; a late notice keeps the reading position (scroll anchoring) |
| 1.3 | Labels and tints (D154, D158) | interface | Badges in the `badge` style as it comes, with no `text-transform`. On a tint, `text-tertiary` becomes `text-secondary` and `accent-text` becomes `text-primary` with an underline; a control's focus ring inside a selected row gets a 2 px `surface-raised` gap |
| 1.3 | Failure states (D159) | interface, the failure kinds above | A failed save ("Couldn't save · Retry"); a lookup that errors, told apart from not found ("Couldn't reach the sources. Your DOI may be fine." with Retry); a source that needs you (a notice naming the fix, with Sources and keys); Refresh offline (the offline notice). "Add by DOI or PMID", its not-found line naming the identifier, Add by hand first. The year filter's two messages. The vault error and failed writes can wait for the error shell |
| 1.3 | Counts and trial chips (D160) | interface, `trial_ids` | The merged count announced, the All chip's tooltip with the overlap (both from `SearchUpdate::results`, [the open question](#carried-over-from-step-12) below); English grouping (`Intl.NumberFormat("en")`); a row's metadata clamped to 2 lines; each trial number opens its registry, else WHO ICTRP |
| 1.3 | Smaller items and motion (D161, D162) | interface | Hoverable tooltips (they stay while the pointer is on the control or the tooltip); `danger-hover` and `danger-pressed` on the crimson button; the sidebar folds by transform and the page reflows once; tooltips warm up; menus scale from their trigger; buttons press to 0.97. `easing-exit` and `duration-spin` come with Export 3.2 |

**Open questions for 1.3**

| Question | Why 1.3 needs the answer | Decides | Proposal |
|---|---|---|---|
| Where do the contact email and the API keys live until 1.8? | Unpaywall refuses lookups without an email, so the Read button (F-05) never finds a free copy. Without a key, OpenAlex shares one small daily budget with everyone on the same IP address ($0.10 a day; a free key gets its own $1, per OpenAlex's notice on 2026-11-29) | Owner | **Answered (D92, D151), as proposed:** the device-local `local` table and a small temporary form in 1.3, which asks for no name (D102); the email moves to the synced settings in 1.8 ([03](03-data-model.md#settings)). Changed settings mean a new `Sources`: its `Config` is fixed when it opens. The form itself is D151's ([07](07-map-and-interface.md#other-screens-p1-unless-noted)) |
| How is a hand-corrected label stored? | F-05 marks corrected labels "edited by you", but `paper` has no field for it, and "Refresh details" derives every label again. For each label the interface needs the value shown and whether you set it, the source's own value (for "Back to <source>'s value"), where that value came from ("PubMed's publication types") and when you changed it (D137) | Agent | **Answered (D144):** your value and when you set it, per label, beside the sources' computed value; Refresh details keeps your correction. Where the value came from isn't recorded, so the hover gives one fixed line per kind of label. Built in 1.3 (the table above) |
| A bare number in the search box | D147 has the search box recognise a PMID, and Enter then adds instead of searching. A PMID is just digits, so a search for "2013" or "53" would be taken for one | Owner (design) | **Answered (D149), as proposed:** in the search box, digits count as a PMID only with "PMID" before them ("PMID 23691095", "PMID:23691095") or inside a PubMed or Europe PMC link, and 5 to 8 bare digits offer "Add PMID … instead". In Paste DOI, which only takes identifiers, bare digits stay a PMID |
| Where does a hand-entered paper's URL go? | D147's form has a URL field, and `paper` has no column for it (`best_oa_url` is Unpaywall's) | Agent | **Answered (D149), as proposed:** a nullable `url` column on `paper`, in 1.3's migration with the label corrections; Read opens it ("Open link", D150) when there's neither a free copy nor a DOI |
| What does Undo do after a save? | D147's "Saved to the Inbox · Undo". The one write path can't take back a `create`: a delete moves the paper to Trash for 30 days, and erasing it outright changes 05's rules (human-owned) | Owner | **Answered (D149), as proposed:** Undo deletes it, so it sits in Trash like anything deleted; "Moved to Trash · Undo" restores it |
| How does the core keep an abstract's labelled parts? | D150 draws each label as a heading. PubMed's parts are joined as "LABEL: text" lines (`sources/pubmed.rs`), so an unlabelled part that starts with a word and a colon can't be told apart; `strip_tags` turns Europe PMC's `<h4>` headings into spaces | Agent | **Answered (coding side, 2026-12-08; D153), as the design proposed:** the parts as `[{label?, text}]` beside the whole text, from one record ([03](03-data-model.md#paper)). Built in 1.3 (the table above) |
| When was Unpaywall last asked? | D150's "No free copy found · Unpaywall, checked <date>". The paper has `best_oa_url` only, and `api_cache` is device-local with an expiry, not a fetch time | Agent | **Answered (coding side, 2026-12-08; D153), as the design proposed:** a synced paper field, `oa_checked_at`, written when Unpaywall answers ([03](03-data-model.md#paper)). Built in 1.3 (the table above). D153 also settled the coding side's three flags: the details line names whoever is being asked now; no DOI, no "checked" line; Unpaywall failing on the first save gives "Read at publisher" and a notice naming it |
| Which trial numbers does the core keep, and where does each chip go? (D160) | D160 has each number open its own registry, else WHO ICTRP. Today the core keeps ClinicalTrials.gov numbers only: `trial_ids()` finds "NCT" and 8 digits in an abstract, and PubMed's `DataBankList` is read only for its "ClinicalTrials.gov" bank. PubMed names 20 registries there (NLM's list: ANZCTR, ChiCTR, CRiS, ClinicalTrials.gov, CTRI, DRKS, EudraCT, IRCT, ISRCTN, JapicCTI, JMACCT, JPRN, NTR, PACTR, ReBec, REPEC, RPCEC, SLCTR, TCTR, UMIN CTR) | Agent | **Answered (coding side, 2026-12-09):** keep every number PubMed's `DataBankList` gives, from all 20 registries, since each comes with its registry's name; and find in abstracts, beside NCT, the numbers with a prefix of their own (ISRCTN and 8 digits, ACTRN and 14, DRKS and 8, ChiCTR). An EudraCT number ("2004-000123-45") counts in an abstract only after the word "EudraCT". `trial_ids` stays a list of strings, its registry read from the number's form. Chips: NCT → `https://clinicaltrials.gov/study/<id>`; ISRCTN → `https://www.isrctn.com/<id>`; EudraCT → `https://www.clinicaltrialsregister.eu/ctr-search/search?query=<id>` (the register's trial pages need a country code the number doesn't carry); DRKS → `https://drks.de/search/en/trial/<id>`; every other number → `https://trialsearch.who.int/Trial2.aspx?TrialID=<id>`. Checked on 2026-12-09: the DRKS, EU register and ICTRP patterns load a real trial; ClinicalTrials.gov's and ISRCTN's pages couldn't be fetched outside a browser, so they're checked in the app. The fixtures hold only NCT numbers: 1.3 records a paper with another registry's |
| Can the core tell the failures D159 draws apart? | D159's lookup error ("Your DOI may be fine") and its source-needs-you notices | Agent | **Answered (coding side, 2026-12-09):** **Not found from an error, yes:** a 404 or an empty answer is "no such record", any other failure is listed by source. A lookup where no source found the paper and none failed is not found; where none found it and any failed, it's an error, since the failed source might have it. **The kinds, not yet:** `Sources::get` flattens each failure to a string, losing its status code, so 1.3 keeps the kind (the failures row above, with D145's offline). **A rejected key, a spent budget, a rejected email: not yet, and not from the status alone.** OpenAlex's spent budget and its per-second limit may both answer 429, and what OpenAlex and Unpaywall send for a bad key or a bad email isn't recorded: 1.3 records one answer of each (`record_fixtures`, with a bad key and a bad email) and reads the status and the body. Until then they show as "Couldn't reach <source>". Unpaywall without an email is told apart already |
| Does the core give the merged count and the overlap? (D160) | "67 papers from 3 sources" and "8 found by more than one source" | Agent | **Answered (coding side, 2026-12-09): yes, as data, no new field.** `SearchUpdate::results` is the merged list, so its length is the merged count; each result's `sources` lists who found it, so the overlap is the results with more than one. A look-alike is folded into the result it resembles (`likely`), and its sources count for that result, as the source chips already count them. The interface counts these from the update; each source's own total of hits (for "That's everything the sources found") comes with Load more's paging |
| Can Undo truly remove a save made seconds ago? (D161) | IX-2: today Undo moves the paper to Trash for 30 days (D149) | Owner (05 is human-owned) | **Proposed (coding side, 2026-12-09), can wait:** not within today's rules. The vault writes create, set_field, delete and restore; a purge happens on each device by itself, 30 days after the delete, and isn't an op (05). A true undo is a delete followed by a purge at once. With one device (all of Phase 1) that leaves nothing behind. Once devices pair (P2), a device that already has the paper keeps it in Trash until its own 30 days end; 05's tombstone already ignores any later op for it. The change is to 05's purge rule, so it's yours: decide it with sync in P2, and keep D149's Trash route in 1.3 |
| When does the usability test run? | The audit's plan (§4 of its report; [09](09-testing-and-release.md#usability-test-d154d163)) tests D156, D158 and D159 with six people. CP-1 comes before the build restarts | Owner | Open: at CP-1 on a clickable prototype from the boards, or on the 1.3 build once step 1.3 is done |
| Add by identifier: 06's lookup order, or `details`? | 06 lists an order (OpenAlex by DOI → PubMed by PMID → Crossref → Europe PMC); `Sources::details` asks every source at once, in rounds | Agent | Use `details` and update [06](06-sources-and-search.md#add-by-identifier-f-03) |
| TypeScript types: `ts-rs` or `specta`? | Not chosen yet ([04](04-architecture.md#core--interface-boundary)); 1.3 is the first step that sends real data to the interface | Agent | `ts-rs`: a stable release, where `specta` 2 is still a release candidate |
| The theme file | 1.3 builds the first screens, and every visual value comes from one theme file (D75), which doesn't exist yet; the visual design is yours (D60) | Owner | **Answered (D92):** no placeholder theme. 1.3 waits for its design and starts on the real tokens, generated into `app/src/theme/theme.gen.ts` from the Design System (D91). The generator itself is written before 1.3, as its own tooling task, against Export 0 (D101; see the Phase 1 table) |

## Phase 1 — Desktop vault (~150–250 h) → **M1 "it remembers for me"**
Suggested build order (each step usable on its own):

| Step | Work | Features |
|---|---|---|
| 1.1 | Repo, core skeleton, SQLite schema + migrations, **op log recording from day one** (so P2 sync works on existing data); the [Spike 0 carry-overs](#carried-over-from-spike-0) marked 1.1. **Built 2026-11-28 (D89)** | — |
| 1.2 | Source clients (PubMed, Europe PMC, OpenAlex, Crossref, Unpaywall) with fixtures; identity merge; evidence labels. **Built 2026-11-29 (D90)**: the core side; the search screen, paging and "in vault" marks come with 1.3 | F-01 (core) |
| Before 1.3 | **Theme generator** (D101), a tooling task between design sittings 2 and 4: `app/scripts/theme.ts` (`npm run theme`), its `package.json` entry, a Vitest test, Prettier and lint handling of `theme.gen.ts`, the CI regenerate-and-diff step and the README lines. Starts when sitting 2 hands over the F2 spec and **Export 0**, the first real `tokens.json`; written against that export, never a hand-written one. Handles two themes from the start, though only light exists yet (D104). Export 1 at sitting 4 runs through it. **Built 2026-12-05** to D110's contract (names D113, families D114), against Export 0. Its type part (fonts, `--font-`/`--type-` variables, `map-label-` styles) followed the same day, to D118, tested against the Design System's sitting 3 `tokens.json` (`app/scripts/fixtures/tokens-sitting-3.json`, the first with type). **Export 1 is in (2026-12-06, D125):** `app/src/theme/tokens.json` (126 tokens in 10 families, 15 type styles), the six font files and their `OFL.txt` in `app/src/assets/fonts/`, whole and unmodified (D116), and the `theme.gen.ts` generated from them. The pipeline now runs for real. **Export 1.1 is in (2026-12-06, D132):** `tokens.json` (128 tokens, 16 type styles; adds `size-map-min`, `duration-spin` and `greeting`, and darkens `border-control`), the regenerated `theme.gen.ts`, and the 60 UI icons in `app/src/assets/icons/`, unchanged and checked against the export's SHA-256 list (D128). The fonts are unchanged. **Export 2 is in (2026-12-07, D143):** `tokens.json` (132 tokens; adds `size-badge`, `size-badge-l`, `size-status-dot` and `size-resize-hit`, with no value changed), checked against its SHA-256, and the regenerated `theme.gen.ts`, four lines longer. Fonts and icons are unchanged. **Export 3 is in (2026-12-08, D152):** `tokens.json` (133 tokens; adds `size-page-max`, makes `selection` a solid `#d1cbbd` and the `greeting` style 40/48 regular), checked against its SHA-256, and the regenerated `theme.gen.ts`: four lines changed and one added. Fonts and icons are unchanged. **Export 3.2 is in (2026-12-09, after the Post-Sitting 9 audit):** `tokens.json` (135 tokens; adds `danger-hover` and `danger-pressed`, D161; `easing-exit` eases out and `duration-spin` is 700 ms, D162; the `badge` style is 12/16 with no tracking, set in sentence case, D158), checked against its SHA-256, and the regenerated `theme.gen.ts`: five lines changed and two added. Fonts and icons are unchanged | — |
| 1.3 | Search UI, save to Inbox, add by identifier, paper page, Read button, Scholar button. Until 1.7 the shell sits on the empty map ground, with no dots and no Map row (D111). The shell injects the theme file's `css`, registers its `fonts` with the FontFace API (D110, D118), and takes its two pane widths from `app/src/layout.css` (D121), with the page rule and the overlay below the S canvas (D148, D155). The window's 1280 × 640 minimum is already set in `tauri.conf.json` (D155). The Find papers page and its sidebar row (D122, D146), the Inbox page with the paper view over it (D135, D148), adding by identifier and by hand (D147, D149), the shell's states: offline, before 1.7 and first launch (D145), the paper view's 1.3 contents (D150, D153) and step 1.3's form for the email and keys (D151), with the audit's changes: paper lists as grids (D156), the failure states (D159), counts and trial registries (D160); the work list is [above](#carried-over-from-step-12). With sitting 9 and the Post-Sitting 9 audit the design set for 1.3 is complete (G1, D154–D163); 1.3 restarts once CP-1 confirms it (D152). The shell's parts and its **keyboard and focus model** (D140–D142, [07](07-map-and-interface.md#other-screens-p1-unless-noted)): the tab order, F6 between regions, the Esc order, focus moving to what opens and back to the opener, the resize handle's keys, and Ctrl Z while an undo toast is up. Their tests are in [09](09-testing-and-release.md#test-layers-d75) | F-01, F-02, F-03, F-05 |
| 1.4 | Findings as block stacks, processing, categories + suggestions + learned mappings, derived status. The Inbox page's leaving and coming back (D148): `inbox_since`, set at the first save and again when a paper goes back, and the Inbox sorted by it; a returning row says what the paper lacks now, since the reason isn't stored (D149, [03](03-data-model.md#paper)) | F-04, F-06, F-09 |
| 1.5 | Typed links, leads, attachments | F-07, F-08 |
| 1.6 | SPECTER2 on desktop, keyword + meaning vault search, "related" prompt, **decision logging** | F-10, F-11 |
| 1.7 | Map renderer: layout worker, stable positions, layers, focus mode, Tidy up | F-12 |
| 1.8 | Trash, export (JSON/Markdown/BibTeX-RIS) + JSON import, Stats, settings & first run | F-13…F-16 |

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
| Visual design / identity | Designed in the BioVault Design System (D91): the design 1.3 needs before 1.3, the rest before the step that needs it (D92). What any design must cover: [07](07-map-and-interface.md#design-brief) |
| Importing existing phone/paper notes | Not planned; add manually (my call) |
| Importing a Zotero/BibTeX library | Not in v1; candidate for P4 (my call) |
| Preprint → published version | Offer to merge when the published version appears; build alongside retraction alerts in P3 (my call) |
| Feed cadence, caps, notification style | Decide when building F-31 |
| Text recipe for fingerprinting findings | Settle with the reader evaluation set ([08](08-ml.md)) |
| Going public | Requires: final name check (F22), per-user API keys, iOS decision, a short privacy note |
