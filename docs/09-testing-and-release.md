# 09 · Testing & release

## Test layers (D75)

| Layer | What | Tooling (my call) | Gate |
|---|---|---|---|
| Core unit tests | vault rules (status derivation, AI-takeaway ban, category cycles), identity merge, label derivation, HLC, op apply, export round-trip. From 1.3: identifier recognition on every form D147 lists, and on text that only looks like one; your label corrections surviving Refresh details, and "Back to the sources' value" clearing them (D144); a hand-entered paper saved unverified with unknown labels (D147), its typed authors stored in the sources' order and its `url` kept (D149); bare digits counting as a PMID only after "PMID" or inside a PubMed or Europe PMC link, and always in the Add by DOI or PMID popover (D149); Undo after a save leaving the paper in Trash (D149); each registry's trial numbers found in PubMed's data banks and in abstracts, and only after the word "EudraCT" for an EudraCT number (D160) | `cargo test` | Every change |
| **Sync simulator** | 2–3 simulated devices, random offline edits, random/interrupted syncs; asserts convergence, no loss, no duplicates, idempotence ([05](05-sync-spec.md#the-sync-simulator-mandatory-d69)) | `sync-sim` crate + `proptest` | **Mandatory** for any sync change and for M2 |
| Source clients | Parse and merge saved sample responses (fixtures) from each API; never hit live servers in tests. From 1.3, streaming (D146): rows keep their order of arrival, a later source's copy merges into its row in place, a source past its time limit counts as failed and can be retried alone, and Load more asks each source for its next page; offline is told apart from other failures (D145). From 1.3 (D150): a structured abstract keeps each part with its label (PubMed's `Label`, Europe PMC's `<h4>`; the fixtures already hold one), and an unlabelled part stays unlabelled even when it starts with a word and a colon; the date Unpaywall answered is recorded when it answers, found or not, and kept when it fails or isn't asked; the details lookup reports each source as it answers, including one that joins once a DOI or PMID turns up (D153), and a retry asks only the failed ones. From 1.3 (D159): each failure keeps its kind, a lookup no source found with none failing reads as not found and one with a failure as an error, and a rejected key, a spent budget and a rejected email are told apart, each from a recorded answer of that source | Recorded JSON/XML fixtures | Every change |
| Export round-trip | JSON export → import into empty vault → identical canonical state | `cargo test` | Every change |
| ML checks | Quantized vs original fingerprints (cosine ≥ 0.99); reader evaluation set; link model vs v1 on held-out decisions ([08](08-ml.md)) | Python + a small Rust check | Model changes |
| UI | Component tests for logic-heavy pieces (merge display, processing rules, map state), in `app/src` next to what they test (`ui.test.tsx` renders components in jsdom with the core mocked; `lib/format.test.ts` checks the wording, links and filters). **Panels never rescale the map** (D134, from step 1.7, with the renderer): opening and closing each pane (the paper view, the list pane), folding the sidebar and resizing the window leave the camera's scale and a dot's on-screen position unchanged. **The map's keyboard model** (D171, from step 1.7): each arrow reaches the nearest paper or lead in its direction, within 45° either side; Enter opens the paper and keeps focus on the map; in focus mode the arrows stay among what is bright; Esc leaves focus mode before anything under it; each focused dot is announced in D171's words. **Keyboard model** (D140): Tab follows sidebar → list pane → main area → paper view → a toast's action; F6 and Shift F6 jump between those regions; Esc closes the topmost thing first (tooltip, menu or popover, dialog, focus mode, paper view, list pane); focus returns to the opener; the resize handle moves by 16 (Shift 64) with ← →, Home and End reach its limits. **The completion moment away from the map** (D136): processing on the Inbox page fills the row's dot and shows the toast; its "See it on the map" pans to the dot and never zooms (from step 1.7). **Adding papers** (D147): the manual form's validation (title, a four-digit year, a DOI with "10." and "/", an http(s) URL), focus moving to the first error, errors clearing as you type, and "Discard this paper?" when you leave with anything typed. **Pages** (D148): the paper view's drag stops where the list would drop under 320; below the S canvas the paper view lies over the list instead (D155; `app/scripts/layout.test.ts` checks the breakpoint against the tokens). **Paper lists** (D156): ↑ ↓ move between papers, → and Tab reach a row's actions, Enter opens; with the paper view open, ↑ ↓ swap it with no motion and focus stays in the list, and Enter or F6 moves in. **The paper view in 1.3** (D150): clicking an identifier copies its bare value and shows "Copied the DOI"; the details line names the sources still answering, drops each as it answers and goes when the last one does, with nothing above it moving; Read's words ("Read free copy", "Read at publisher", "Open link", or no button) appear only once Unpaywall has answered, or when the lookup ends if it failed or couldn't be asked (D153); a missing journal, year or author list leaves no stray "·" (D157); six or more authors fold to the first three, " … ", the last and the count; Delete closes the paper view, focus moves to the next row, and Undo reopens it. **Step 1.3's form** (D151): it opens at launch while the email or the OpenAlex key is missing, Save needs a valid email, and saving without an OpenAlex key works and brings the dialog back at the next launch; Later keeps a draft that fills the form next time (D161). **Failures** (D159): a failed save, a lookup that errors (told apart from not found), a source that needs you, and Refresh offline each show their own words; a lookup where only some sources failed names them (D164). **Counts** (D160): the merged total announced, and English grouping | Vitest + Testing Library | Logic changes |
| Visual checks | The F5 glyph test (D116, D117): the design brief's test strings (Greek, Latin Extended, sub- and superscripts, math signs, Vietnamese) set in every type style, with no missing glyphs; on Windows with ClearType, and on the phone from P2. **Reduced motion** (D124): with Windows' Animation effects off, slides become short cross-fades, the map's camera and Tidy up cut, faint → full cross-fades with no swell, and nothing loops | By eye, in the app | Font, type or motion changes, and every release |
| Accessibility | Contrast and focus checks against WCAG 2.2 AA. On tints (D154): grey and orange text step up (no product text under 4.5:1), and the focus ring inside a selected row has its 2 px `surface-raised` gap. Interface text is at least 12 px, except the map's category label and the folded sidebar's Inbox count (D158). Paper lists are `grid`s whose row actions a screen reader reaches (D156); the paper view's title is an `h2`, its section headers `h3`, its abstract labels `h4` (D157); identifier buttons are 24 tall (2.5.8, D157); tooltips stay while hovered (1.4.13, D161). **Known exception** (D161): the resize handle's 8 px edge is under 2.5.8's 24, with the keyboard and Settings' width preference (step 1.8) as the alternatives. **Not covered** (D163): Windows contrast themes. The offline card (D145) appears when the connection drops, is announced once, and leaves by itself when a request succeeds. In the paper view (D150): each identifier's accessible name includes its value ("Copy the DOI 10.1371/…"); the details line is `role="status"`, announced once when it appears and once when it goes; an abstract's labels are headings one level under the Abstract section's | By eye and with a screen reader, in the app; the offline card, the identifiers' names and the abstract's heading levels also in UI tests | UI changes, and every release |
| Manual device checklist | Short run-through on both devices per release (below) | — | Every release |

### Usability test (D154–D163)

The Post-Sitting 9 audit's plan (its report, §4). It runs on the 1.3 build once step 1.3 is done, and its findings feed CP-2 (sitting 15) and the plan for sittings 16–18 (D165).

- **Questions:** can a first-time user get from launch to a saved paper in the Inbox; do people understand where a paper went and how to get it back (Inbox, Trash, Undo); are the evidence labels read and understood at their size (D158); is More found without help; do failures say what to do next (D159); can a keyboard user triage the Inbox with the paper view open (D156).
- **Method:** moderated, remote, think-aloud sessions of 45 minutes, recorded with consent, on a Windows laptop at 1920 × 1080 and 150% (one session at 125%), with a fixed vault of 17 Inbox papers and the melatonin searches, so results don't change.
- **People:** six: two who read papers monthly, two who mostly read summaries, one keyboard-first or screen-reader user, one at 150% scaling or more.
- **Tasks:** set up free copies at first launch; find and keep two papers on melatonin for jet lag; add a paper by its PMID; add a paper with no DOI by hand; triage the Inbox (open three, delete one, change your mind); pick the strongest evidence of three papers; search and refresh with OpenAlex failing, then offline; the triage again by keyboard only.
- **Measures:** success (done, with help, not done), time and errors per task; the Single Ease Question after each, SUS at the end; every hesitation over 5 seconds. Issues are rated on the audit's severity scale and linked to its finding IDs.

### Manual release checklist (both devices)
1. Search a known topic; save two papers; one via DOI paste.
2. Process one paper: finding + takeaway + category; dot turns full.
3. Create a link from the "related" prompt; dismiss one suggestion.
4. Create a lead on the phone; resolve it on the desktop.
5. Sync (P2): edit the same takeaway on both while offline → conflict shown → resolve.
6. Delete and restore a paper from Trash.
7. Export JSON; Tidy up the map; restart; positions persist.

## Versioning

- **App version:** semantic versioning (`0.x` until M2).
- **Schema version:** integer, bumped with every migration; migrations run on startup and are tested from every previous version.
- **Protocol version:** integer for the sync message format.
- Devices sync only when protocol and schema versions match (F-24).

## Building & installing

| Target | Output | How you install |
|---|---|---|
| Windows | NSIS `-setup.exe` (Tauri also supports `.msi` via WiX) | Run the installer |
| Android | Signed release APK | Copy to phone or `adb install -r` over USB |

- **No auto-updater in v1** (D75). Tauri's updater only covers desktop and needs a hosted update location.
- **Release builds** can run locally; optionally on GitHub Actions (free minutes for public repositories). Signing secrets would then live in encrypted repository secrets, never in files.

## ⚠️ The Android signing key (F25)

- Generate **one** release keystore at the start of Phase 2.
- Store it **outside** the repository, plus an offline backup (e.g. a USB drive and a password manager entry for its passwords).
- Android updates an app in place only if the new APK is signed with the same key. Lose the key → you must uninstall → the phone's copy of the vault is wiped (the desktop copy survives; re-pair and resync).

## Repository hygiene

- `README.md` carries: what BioVault is, a **copyright notice**, and **"No license is granted; all rights reserved"** (D62, D63).
- `THIRD_PARTY_NOTICES.md`: every dependency and model with its license (SPECTER2 Apache-2.0 attribution, PixiJS/d3/perfect-freehand MIT, etc.). Add a check that rejects GPL/AGPL dependencies (e.g. `cargo-deny` for Rust, a license checker for npm).
- `.gitignore`: model weights, keystores, `.env`, app data, exports.
- Model files fetched by a script with checksums (`models/fetch.*`), not committed.

## Definition of done (any feature)
1. Its "done when" criteria in [02](02-features-and-flows.md) are met.
2. Tests at the right layers exist and pass (simulator if it touches sync).
3. It works on both devices (from P2 on).
4. Decision log / docs updated if it changed a decision.
