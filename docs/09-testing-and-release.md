# 09 · Testing & release

## Test layers (D75)

| Layer | What | Tooling (my call) | Gate |
|---|---|---|---|
| Core unit tests | vault rules (status derivation, AI-takeaway ban, category cycles), identity merge, label derivation, HLC, op apply, export round-trip. From 1.3: identifier recognition on every form D147 lists, and on text that only looks like one; your label corrections surviving Refresh details, and "Back to the sources' value" clearing them (D144); a hand-entered paper saved unverified with unknown labels (D147), its typed authors stored in the sources' order and its `url` kept (D149); bare digits counting as a PMID only after "PMID" or inside a PubMed or Europe PMC link, and always in Paste DOI (D149); Undo after a save leaving the paper in Trash (D149) | `cargo test` | Every change |
| **Sync simulator** | 2–3 simulated devices, random offline edits, random/interrupted syncs; asserts convergence, no loss, no duplicates, idempotence ([05](05-sync-spec.md#the-sync-simulator-mandatory-d69)) | `sync-sim` crate + `proptest` | **Mandatory** for any sync change and for M2 |
| Source clients | Parse and merge saved sample responses (fixtures) from each API; never hit live servers in tests. From 1.3, streaming (D146): rows keep their order of arrival, a later source's copy merges into its row in place, a source past its time limit counts as failed and can be retried alone, and Load more asks each source for its next page; offline is told apart from other failures (D145). From 1.3 (D150): a structured abstract keeps each part with its label (PubMed's `Label`, Europe PMC's `<h4>`; the fixtures already hold one), and an unlabelled part stays unlabelled even when it starts with a word and a colon; the date Unpaywall answered is recorded when it answers, found or not, and kept when it fails or isn't asked; the details lookup reports each source as it answers, and a retry asks only the failed ones | Recorded JSON/XML fixtures | Every change |
| Export round-trip | JSON export → import into empty vault → identical canonical state | `cargo test` | Every change |
| ML checks | Quantized vs original fingerprints (cosine ≥ 0.99); reader evaluation set; link model vs v1 on held-out decisions ([08](08-ml.md)) | Python + a small Rust check | Model changes |
| UI | Component tests for logic-heavy pieces (merge display, processing rules, map state). **Panels never rescale the map** (D134, from step 1.7, with the renderer): opening and closing each pane (the paper view, the list pane), folding the sidebar and resizing the window leave the camera's scale and a dot's on-screen position unchanged. **Keyboard model** (D140): Tab follows sidebar → list pane → main area → paper view → a toast's action; F6 and Shift F6 jump between those regions; Esc closes the topmost thing first (tooltip, menu or popover, dialog, focus mode, paper view, list pane); focus returns to the opener; the resize handle moves by 16 (Shift 64) with ← →, Home and End reach its limits. **The completion moment away from the map** (D136): processing on the Inbox page fills the row's dot and shows the toast; its "See it on the map" pans to the dot and never zooms (from step 1.7). **Adding papers** (D147): the manual form's validation (title, a four-digit year, a DOI with "10." and "/", an http(s) URL), focus moving to the first error, errors clearing as you type, and "Discard this paper?" when you leave with anything typed. **Pages** (D148): the paper view's drag stops where the list would drop under 320. **The paper view in 1.3** (D150): clicking an identifier copies its bare value and shows "Copied the DOI"; the details line names the sources still answering, drops each as it answers and goes when the last one does, with nothing above it moving; Read's words ("Read free copy", "Read at publisher", "Open link", or no button) appear only once Unpaywall has answered; six or more authors fold to the first three, " … ", the last and the count; Delete closes the paper view, focus moves to the next row, and Undo reopens it. **Step 1.3's form** (D151): it opens at launch while the email or the OpenAlex key is missing, Save needs a valid email, and saving without an OpenAlex key works and brings the dialog back at the next launch | Vitest + Testing Library | Logic changes |
| Visual checks | The F5 glyph test (D116, D117): the design brief's test strings (Greek, Latin Extended, sub- and superscripts, math signs, Vietnamese) set in every type style, with no missing glyphs; on Windows with ClearType, and on the phone from P2. **Reduced motion** (D124): with Windows' Animation effects off, slides become short cross-fades, the map's camera and Tidy up cut, faint → full cross-fades with no swell, and nothing loops | By eye, in the app | Font, type or motion changes, and every release |
| Accessibility | Contrast and focus checks against WCAG 2.2 AA. **Known exception** (D145): the focus ring drawn inside a selected row (`accent` on the `selection` tint) is 2.88:1, under the 3:1 a focus indicator needs; Nikos kept it. Revisit if testing shows it's hard to see. The offline card (D145) appears when the connection drops, is announced once, and leaves by itself when a request succeeds. In the paper view (D150): each identifier's accessible name includes its value ("Copy the DOI 10.1371/…"); the details line is `role="status"`, announced once when it appears and once when it goes; an abstract's labels are headings one level under the Abstract section's | By eye and with a screen reader, in the app; the offline card, the identifiers' names and the abstract's heading levels also in UI tests | UI changes, and every release |
| Manual device checklist | Short run-through on both devices per release (below) | — | Every release |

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
