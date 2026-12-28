# BioVault (working name) — Decision Log

Running record of the blueprint interview. Updated every round; synced to the BioVault project at topic boundaries.
Legend: ✅ decided · 🟡 provisional (my proposal, awaiting confirmation) · ❓ open · ⚠️ risk / flag · 💡 idea parked · ❌ dropped

---

## Project one-liner (draft v4)
A personal research vault for life-science and health research, running on desktop and phone: it helps its owner remember what they read, what they took from it, and how findings across papers connect — surfacing papers through in-app search and a topic feed, and organizing saves into an evolving, categorized evidence map. Research only: it never tells anyone what to do.

## Decisions

### Topic 1 — Vision, purpose & positioning (Round 1)
- ✅ D1 Motivation: personal interest in reading research; core pain = findings get noted down inconsistently (or not at all) and then forgotten.
- ✅ D2 User #1 is the builder himself. No revenue plans. Goal: functional and fun. Scaling to real users is a "maybe, later".
- ✅ D3 Standalone new project — earlier app ideas' decisions do NOT carry over.
- ✅ D4 Core loop: **Collect & connect** is the heart, fed by **Discover**, with a light **Understand** layer (summary + evidence info per paper). **Apply** is out — permanently (see D22).
- ✅ D5 Differentiator: a *personal evidence map* — saved papers, connected, with evidence info visible.
- ✅ D6 Evidence info shown in scientific terms — no simplified grades or lay rewrites.
- ✅ D7 Door to real users kept open only where free (account-ready data model). No sharing/social/moderation, no compliance work until a deliberate decision to go public.

### Topic 2 — User #1: reading habits & the forgetting problem (Rounds 2–3)
- ✅ D8 Discovery channels: PubMed, ClinicalTrials.gov, OpenFDA, journals (e.g. The Lancet), Google Scholar; Reddit and podcasts as leads.
- ✅ D9 Reads mainly on **desktop**, secondarily on phone. Abstract first; full text when it seems useful.
- ✅ D10 Notes today are scattered across phone and paper.
- ✅ D11 What gets forgotten: key findings, own takeaway, and connections between papers. Actively cross-references papers for connected findings.
- ✅ D12 Retrieval: (1) search, (2) "you saved something related before" prompt when saving. (Unprompted resurfacing later dropped — D57.)
- ✅ D13 Interests: curiosity-driven, broad — neuroscience, drug-related studies, kinesiology, psychology, muscle physiology, biomechanics, and more.
- ✅ D14 Fun = building + look & feel + exploring the map; **building** is the one to protect.
- ✅ D15 Working name **BioVault**; "biohacking" dropped as the framing.
- ✅ D16 Categories emerge from saves; no pre-built taxonomy tree.
- ✅ D17 Tech choices may favor learning value, guarded by an early "usable on my real papers" milestone.
- ✅ D18 Platform: one codebase running on desktop (web) and phone, built and tested desktop-first. Phone: quick saves, reviewing takeaways, prompts. Full graph on desktop, simpler view on phone.
- ✅ D19 Saved research items = papers that can be searched and found in the app.
- ✅ D20 User-added content: links, screenshots, etc. (shape → D27).
- ✅ D21 Connections: hybrid. Papers hold one or more findings (key result + own takeaway); links can join whole papers or specific findings; every link has a type (supports / contradicts / same mechanism / extends / related) and an optional note. Graph shows papers by default, expands into findings. Automatic links later, as suggestions kept visibly separate.
- ✅ D22 No self-experiment features — by principle. Research only; applying findings is the user's own choice outside the app.

### Topic 3 — Content: sources, trust & what goes in (Round 4, 2026-11-23)
- ✅ D23 In-app search: **Europe PMC** (life sciences, preprints, OA full text) + **OpenAlex** (all fields, citations, DOI lookup). User also wants **PubMed** and **Google Scholar** → see Q13b. Trials: registration number + link-out on papers that report a trial; ClinicalTrials.gov search is a later candidate. OpenFDA: not searchable; save FDA pages as user-added links.
- ✅ D24 Trust: **no approved-journal list.** Every paper carries evidence labels (study type, human/animal/in-vitro, peer-reviewed vs preprint, year, retraction/correction status; sample size via extraction → Topic 5). Feed defaults stricter (peer-reviewed only) than search (everything, labeled). **Retraction alerts**: saved papers re-checked against Crossref/Retraction Watch data.
- ✅ D25 Animal/in-vitro studies and preprints: **included, labeled, filterable.** Withdrawn preprints flagged like retractions.
- ✅ D26 Full text: **phase 1** = abstract + details in-app, "Read" opens best free copy (Unpaywall) or publisher page. **Later (committed by end of roadmap)** = in-app OA reader + attach own PDFs to any paper, stored privately.
- ✅ D27 User-added content: **attached by default** (to a paper or finding) **or standalone as a "lead"** — a claim/link waiting for its paper. Leads look different on the map, carry no evidence labels, and resolve when a paper is linked.
- ✅ D28 Papers search can't find: paste DOI / PubMed ID / URL → resolved automatically; no identifier → manual entry marked "details unverified".
- ✅ D29 (Q13b) Search sources: **PubMed (direct, free API key) + Europe PMC + OpenAlex**, one search box, results merged so each paper appears once (matched by DOI / PubMed ID), source chips to narrow. **Google Scholar outside the app**: "Open in Google Scholar" button runs the current query in the browser; finds come in by pasting DOI/URL.

### Topic 4 — Categories & the graph (Round 5, 2026-11-23)
- ✅ D30 Categories: **nested, several per paper** (e.g. Neuroscience › Neuroplasticity › BDNF). Also seen as more functional and visually appealing.
- ✅ D31 Category assignment: **suggested** from OpenAlex topics and MeSH terms; one tap to accept / rename / ignore. Suggestions **learn** from past mappings (OpenAlex topic → user category). Nothing filed silently.
- ✅ D32 Map content: **toggleable layers.** Base = papers + typed links, colored by category. Optional layers: category/keyword hubs, findings, leads, automatic suggestions (citations, similarity; dashed). Each link type has its own line style.
- ✅ D33 Map views: **Global view is the signature view** — "fun to watch the graph grow as your knowledge does". 🟡 (my proposal) Local neighborhood = a focus mode opened by tapping a node, not a separate destination; category = filter. On phone, global view shows dots + colors, labels appear on zoom.
- ✅ D34 Scale target: ~1,000 saved papers and a few thousand links over the first year or two (confirmed realistic).
- ✅ D35 Link directions: supports / extends are one-way; contradicts / same mechanism / related are two-way. Five fixed types in v1; custom types later if needed. (No objection.)
- ✅ D36 Leads drawn as a different shape; fade once resolved. (No objection.)
- 🟡 D37 (my call) Every paper, finding, lead, category and link stores when it was created/changed — enables a future "growth replay" of the map at no extra cost.

### Topic 5 — Interests, recommendations & AI (Round 6, 2026-11-23)
- ✅ D38 Interest model: **explicit + learned + explainable.** Followed topics/keywords/authors/saved searches + user categories decide what enters the feed; saves and links re-rank it; every item shows *why* it's there. Content-based (single user).
- ✅ D39 "Related" = **metadata signals + meaning-similarity (text embeddings), combined into one score.** Embeddings also cover the user's own findings and takeaways; enables search-by-meaning inside the vault. Powers: on-save "related" prompt, feed ranking, dashed suggestion links. Embedding model runs locally, free.
- ✅ D40 **No built-in generative AI** (no running costs wanted). Generative features (detail extraction, key-result drafts, link-type suggestions, ask-your-vault) only ever arrive through a bring-your-own-model connector.
- ✅ D41 **Principle: AI never writes the user's takeaway** — writing it is what makes it stick. (Stated in Round 6; no objection.)
- ✅ D42 **Local app, no hosting.** Running cost target: €0. 🟡 Refines D18: the desktop side becomes an installed desktop app rather than a website (→ Topic 9).
- ✅ D43 **Bring-your-own-model connector** for users who want AI (shape & timing → Q29).

### Topic 8 — Devices, sync, backup & AI connector (Round 7, 2026-11-23)
- ✅ D44 Devices: **Android** phone, **Windows** desktop. (Free, permanent sideloading on Android; iOS out of scope unless BioVault goes public.)
- ✅ D45 **Peer-to-peer sync between equal devices** — no home base; desktop and phone are equal full replicas, both can create and edit; each works fully offline and they merge changes when they meet.
- ✅ D46 Sync over the **local network only**: any mix of connections on the same home network (desktop on Ethernet ↔ phone on Wi-Fi included). **No VPN, now or later.**
- ✅ D47 Backups/export: **manual export only** — the two equal replicas are seen as each other's backup. (Safety net + formats → Q28b.)
- ✅ D48 BYO-model connector: **one OpenAI-compatible setting** (server address + key + model name; covers local runners like Ollama/LM Studio and most hosted providers). Built **after the core is solid.** All AI features off by default.
- ✅ D49 API keys (NCBI, OpenAlex) stored in app settings, not in code. (No objection.)
- ✅ D50 Desktop side = installed Windows app (confirms D42 refinement of D18).
- 🟡 D51 (my calls) Sync mechanics: automatic discovery on the home network; first-time pairing by scanning a QR code shown on the other device; encrypted connection; fallback = enter the other device's address. Merge rules: own text (takeaways, notes) edited on both sides → keep both versions and ask; other fields → latest edit wins; links and category memberships → merged.
- ✅ D52 (Q27b) **Same compact model on both devices**; whichever device saves a paper computes its fingerprint, which syncs like any other data. Both devices must run the identical model. (Model choice → Q27c.)
- ✅ D53 (Q28b) **30-day trash** on both devices (deleted papers/findings/links/categories restorable). Manual export in **JSON** (full, restorable), **Markdown with [[links]]** (Obsidian) and **BibTeX/RIS** (Zotero). No automatic backups.

### Topic 6 — First-version scope, screens & key flows (Round 8, 2026-11-23)
- ✅ D54 **First version** (desktop first, then Android + sync): merged search (PubMed + Europe PMC + OpenAlex), "Open in Google Scholar", add by DOI/PubMed ID/URL, manual entry; paper page (abstract, evidence labels, "Read" link); findings + takeaways, typed links, leads, attachments; nested categories with suggestions; global map + focus mode + layers (base, findings, leads); "related" prompt; vault search by keyword and meaning; Android app + LAN sync; manual export + 30-day trash.
- ✅ D55 **Next**: topic feed with "why"; retraction alerts; suggestion layer (citations/similar, dashed) + keyword-hub layer; BYO-model connector; in-app OA reader + attach own PDFs.
- ✅ D56 **Later (parked)**: path view, timeline layout, ClinicalTrials.gov search, custom link types. (Growth replay promoted — D74.)
- ❌ D57 **Dropped altogether**: browser extension; unprompted resurfacing.
- ✅ D58 Home screens: **desktop = global map** with side panels (search, inbox, categories; paper panel on click). **Phone = Inbox**, tabs: Inbox · Search · Map · Vault.
- ✅ D59 **Save → Inbox → Process.** Saving drops a paper into the Inbox; processing = at least one finding with own takeaway + a category; the "related" prompt appears during processing. Unprocessed papers = faint dots on the map; processing turns them into full dots with links — the map grows with understanding, not bookmarks.
- ✅ D60 **Visual design is the user's to do later** (nothing designed yet). 🟡 (my call) The blueprint leaves the visual identity open and lists the visual elements any design must cover (layers, link line styles, faint vs full dots, lead shape, category colors, phone zoom behavior).

### Topic 8 follow-up (Round 9, 2026-11-23)
- ✅ D61 (Q27c) Findings and takeaways are always written in **English** (terminology). Wants to build **his own linking model**; fallback = **SPECTER2**. (Feasible shape → Q27d.)

### Topic 7 — Safety, licensing & naming (Round 9, 2026-11-23)
- ✅ D62 (Q33) **Public, source-available, all rights reserved** — code viewable on GitHub, no open-source license granted. May go private later depending on goals.
- 🟡 D63 (my calls on D62) README carries a copyright notice + "no license is granted" statement. Known consequences: GitHub's terms let other users view and fork a public repo on GitHub; going private later doesn't recall existing public forks or local clones. Avoid GPL/AGPL dependencies (they'd conflict with all-rights-reserved distribution); keep attribution notices for Apache/MIT dependencies (e.g. SPECTER2).
- ✅ D64 (Q34) **Keep "BioVault"**; rename later only if needed. Name kept in one place in code.
- ✅ D65 Research-only notice in About + first launch; good-citizen API use (app name + contact email where asked, rate limits, local caching); nothing shared → copyright stays simple; no analytics/telemetry/crash reports leave devices; model licenses noted in repo. (Proposed in Round 9; no objection.)

### Follow-ups (Round 10, 2026-11-23)
- ✅ D66 (Q27d) **Own link model, built from scratch, on top of SPECTER2** (option C). SPECTER2 reads papers; the own model decides "would I link these?" from fingerprint similarity + shared-detail signals, trained on own links and accept/dismiss decisions. Replaces the hand-tuned score of D39. Arrives in **Next**; v1 ships SPECTER2 + hand-tuned score and **records every accept/dismiss from day one**. No SPECTER2 fine-tuning planned. Predicting link *type* (supports vs contradicts) is out of scope for it.
- ✅ D67 (Q35) **Sketching** in findings: freehand + drawing over attached screenshots; sketch blocks live inside findings (findings = block stacks from day one); drawn with a finger on the phone and a mouse on desktop; stored as pen strokes; arrives in **Next**. **Sketches are notes only** — never used for links, "related" suggestions, fingerprints or search.

### Topic 9 — Tech architecture & stack (Round 11, 2026-11-24)
- ✅ D68 (Q36) **Tauri 2: Rust core + React/TypeScript interface**, one codebase for Windows + Android. Safeguards: the Rust core stays independent of the UI (Flutter via flutter_rust_bridge is the fallback UI); **Spike 0** before features proves (1) the app runs on both devices, (2) SPECTER2 fingerprints a paper on the phone in reasonable time, (3) devices discover each other on the LAN and exchange a message.
- ✅ D69 (Q37) **Own sync engine**: operation log stamped with hybrid logical clocks, exchanged between devices; merge rules per D51/D53; category moves that would create a cycle are rejected. Precise merge spec + a **two-device sync simulation test harness** are mandatory.
- ✅ D70 (Q38) Own link model **trained in Python on the desktop** (user has Python experience), exported as a small model file run by the Rust core on both devices; the model file syncs like data. Hand-written training math (Rust) = optional later exercise.
- ✅ D71 (my calls, Round 11; no objection) SQLite on both devices inside the Rust core + built-in full-text search; no vector database (in-memory comparison at this scale); SPECTER2 as ONNX, 8-bit, two variants (papers / short text & queries), inference engine (ONNX Runtime via ort, or pure-Rust tract) chosen in Spike 0; search-result identity merge DOI → PubMed ID → PMC ID → OpenAlex ID → title+year; pairing = desktop shows QR, phone scans (Tauri mobile barcode-scanner plugin); monorepo core/ app/ ml/ docs/.

### Topic 9 continued (Round 12, 2026-11-24)
- ✅ D72 (Q39) **Own map renderer**: layout physics with d3-force, drawing with PixiJS (both MIT). Full control over faint/full dots, lead shapes, per-type line styles, growth animation.
- ✅ D73 (Q40) **Stable, shared map**: dot positions saved and synced like data (same map on both devices, day to day); new dots settle near what they link to; dragging pins a dot; **"Tidy up"** button re-runs the layout on demand.
- ✅ D74 **"Graph view timelapse" button** wanted (promotes the parked growth replay to a real feature; phase → Q42). 🟡 (my call) Replay reveals dots and lines in the order they were created, at their current positions, showing faint → full as papers get processed; play/pause, speed and a scrubber.
- ✅ D75 (my calls, Round 12; no objection) Sketch canvas built in-house on perfect-freehand (MIT), strokes as point lists, screenshot as background layer (no tldraw, no Excalidraw). Testing: Rust unit tests; mandatory sync simulator; API clients against saved sample responses; light UI component tests + manual per-release checklist on both devices; link model must beat the hand-tuned score on held-out links before replacing it. Windows = NSIS setup .exe; Android = signed APK via USB/file; signing key generated once, kept out of the repo, backed up. No auto-updater in v1. Version check before every sync. All colors/sizes/line styles in one theme file.

### Topic 10 — Time, roadmap & success (Round 13, 2026-11-24)
- ✅ D76 (Q41) **No timeframe, no target date, no rush — enjoyment first.** Weekly hours limited and variable; busy periods expected but work continues through them. → Plan in hours per phase, not calendar dates.
- ✅ D77 (Q42) **Phase plan accepted**: Phase 0 Spike 0 → Phase 1 desktop vault (M1 "it remembers for me") → Phase 2 Android + sync (M2 "one vault, two devices") → Phase 3 Next, in order: timelapse, feed + retraction alerts, suggestion layer + keyword hubs, own link model, sketching, in-app OA reader + own PDFs, BYO-model connector → Phase 4 Later. Development will lean heavily on AI agents, so real hours will likely come in under the estimates. 🟡 (my call) Blueprint written "agent-ready": every feature has "done when" criteria; the sync merge rules and link-model evaluation are marked human-owned (agents assist, you design and review).
- ✅ D78 (Q43) **Success = (a) + (b):** app-counted measures (share of saved papers processed, links per processed paper, share of "related" suggestions accepted) + zero lost edits across syncs (simulator and real use). 🟡 (my call) Shown in a small private Stats section in Settings (Phase 1; sync health added in Phase 2).
- ✅ D79 Blueprint format: zip of linked Markdown docs with Mermaid diagrams, laid out to drop into the repo's docs/ folder; also saved to the BioVault project. Self-review as an outside developer before handover. (Proposed Round 13; no objection.)

### Repo setup (2026-11-24)
- ✅ D80 **Cargo workspace root at the repository root.** One root `Cargo.toml` (virtual workspace) lists `core/biovault-core`, `core/biovault-tauri`, `core/sync-sim` and `app/src-tauri`: one `Cargo.lock`, one `target/`, `cargo test --workspace` from the root. `core/` holds the Rust crates. Refines D71 (blueprint 04 had drawn `core/` itself as the workspace).
- ✅ D81 **Initial repository = hygiene files + planned folders holding READMEs only.** Root: README (copyright + no-license notice), `.gitignore`, `.gitattributes`, `THIRD_PARTY_NOTICES.md`, `deny.toml` (GPL/AGPL license check); `core/`, `app/`, `ml/`, `models/` hold only READMEs; this blueprint and log in `docs/`. No code or config until Spike 0 (throwaway branch) and P1 step 1.1. CI, agent instructions (AGENTS.md / CLAUDE.md), issue/PR templates and editor/format config deferred — Nikos adds them himself later. The license check also allows **Unicode-3.0** and **CDLA-Permissive-2.0**, permissive licenses that Tauri and ort's build tooling pull in (copyright applies to BioVault's own code).
- ✅ D82 (2026-11-25) **Tooling deferred by D81 added:** GitHub Actions CI (`.github/workflows/ci.yml`), `AGENTS.md` + `CLAUDE.md` (CLAUDE.md imports AGENTS.md), issue forms keyed to F-IDs with "done when" boxes, a PR checklist mirroring the Definition of done ([09](09-testing-and-release.md#definition-of-done-any-feature)), and editor/format config for VS Code. CI runs `cargo fmt --check`, clippy (`-D warnings`) and `cargo test --workspace` on a **Windows** runner (the desktop target, no Linux WebKit libraries needed), `cargo deny check licenses`, and in `app/` the npm scripts typecheck, lint, format:check, test and licenses; each job switches on when `Cargo.toml` / `app/package.json` exists. **ESLint** (Nikos's choice over oxlint, which Vite's template now ships) with typescript-eslint, which supports TypeScript only up to 6.0, so TypeScript is pinned to `~6.0` until it supports 7. Prettier is scoped to `app/` so the blueprint's Markdown keeps its style. Line endings: LF in every checkout (`.gitattributes` `eol=lf`), which rustfmt, Prettier and `.editorconfig` all expect.
- ✅ D83 (2026-11-25) **No outside contributions.** Pull requests from anyone but Nikos aren't accepted: with all rights reserved and no contributor agreement, their code can't be merged into BioVault (follows from D62, D63). Stated in the README (§ Copyright and license) and at the top of the PR template. Issues stay open.

### Spike 0 (2026-11-28)
- 🟡 D84 (my call, by the Spike 0 rule in [04](04-architecture.md#spike-0--prove-the-risky-parts-first-d68)) **Inference engine = ONNX Runtime via `ort`** (2.0.0-rc.15, ONNX Runtime 1.31, prebuilt static library that `ort-sys` downloads at build time for both `x86_64-pc-windows-msvc` and `aarch64-linux-android`; Tauri bundles the `libc++_shared.so` it needs). Measured on the owner's phone (Snapdragon 7s Gen 3, Android 17, debug APK with optimized dependencies): **0.29 s** for a 331-token title + abstract, 0.50 s at the 512-token limit, 0.76 s to load the model; desktop 0.20 s. **tract** (0.23, pure Rust) builds for Android with no native code and gave correct fingerprints, but took **33 s per abstract on the desktop**: it runs the int8 `MatMulInteger` ops without optimized kernels. Untested alternative: tract with weight-only int8. **Model:** dynamic int8 except the feed-forward output projections of layers 8–10, which stay fp32: plain int8 everywhere reached only cosine 0.988 against fp32, below the 0.99 bar in [08](08-ml.md#1--specter2-on-both-devices-d52-d61-d71); with those three kept, 0.998 (proximity) and 0.997 (adhoc query). **132.6 MB per variant**, 265 MB for both, and both run at the same speed, so the phone keeps both variants (the proximity-only fallback isn't needed). `ort` 2.0 is still a release candidate and rc.15 needs Rust ≥ 1.92. ONNX Runtime's own `ThirdPartyNotices.txt` must ship with the app; nothing bundles it yet (P1 step 1.8, [10](10-roadmap.md#carried-over-from-spike-0)).
- 🟡 D85 (my call, by the Spike 0 rule in [04](04-architecture.md#spike-0--prove-the-risky-parts-first-d68)) **LAN discovery with `mdns-sd`, sessions with Noise via `snow`** (0.22 and 0.10, both pure Rust; `snow` built without its `std` feature, which would also compile `ring`). Pattern `Noise_XX_25519_ChaChaPoly_BLAKE2s` over TCP with 2-byte length-prefixed frames. Measured 2026-11-28: desktop on Ethernet (Windows 10) and phone on Wi-Fi (Android 17) found each other through `_biovault._tcp.local.` in both directions and exchanged one message each way, with the same 6-digit code (from the handshake hash) on both screens. Findings for F-21: (1) **Android 17 blocks all LAN traffic** (mDNS, outgoing and incoming TCP) for apps targeting SDK 37 until the runtime permission `ACCESS_LOCAL_NETWORK` (Nearby devices group) is granted: declare it and request it before discovery. The prompt is the "Nearby devices" one ("find, connect to and determine the relative position of nearby devices"). While it is denied, nothing fails visibly: the phone just sees an empty network, so the app has to check the permission itself rather than infer it from network errors. Granting it later in Settings works at once, without restarting the app (tested in both directions). (2) The `MulticastLock` works from `MainActivity.kt`; no Kotlin plugin needed. (3) mDNS answers each address family in its own packet and `mdns-sd` re-resolves on every new address, so the first "resolved" event can hold only IPv6 addresses: wait for the family you connect over. (4) The desktop's Ethernet was on Windows' "Public" profile, so the firewall must allow the app there (or the network be set to Private); first-run guidance should say so. Wi-Fi ↔ Wi-Fi takes the same code path (listen on every interface, advertise on each) but is untested. Not in the spike: pairing and key pinning, the manual `ip:port` fallback, IPv6.
- 🟡 D86 (my call, by the Spike 0 rule in [04](04-architecture.md#spike-0--prove-the-risky-parts-first-d68)) **PixiJS stays the map renderer on the phone; the Canvas fallback isn't needed.** PixiJS 8.23 with its default WebGL renderer (WebGPU not tried) drew 1,000 dots and 3,000 lines in the Android WebView of the owner's phone (Snapdragon 7s Gen 3, Android 17, 120 Hz display) at full resolution (1224 × 2720, device pixel ratio 3, antialiasing on). A scripted 10 s pan/zoom (one lap around the map while zooming ¼× → 4× and back, twice) measured **69 fps average, 95% of frames within 16.7 ms, worst frame 22.2 ms**, the same on a second run; dragging with a finger pans it. The owner then tried it by hand: pinch-zoom works on the phone, and the desktop holds a steady frame rate. Pass bar (my call): at least 55 fps average and 95% of frames within 20 ms. The frame times follow the display (60 Hz at rest, 90 Hz while a finger is down), not the GPU. How it was drawn: the dots and the lines are each one `Graphics` built once, and pan and zoom only move their container. **Not covered:** dots that move (the layout settling, a drag), which rebuild the line geometry every frame, so P1 step 1.7 measures that; labels; frame-time numbers on the desktop (only tried by hand). Finding for the phone layout: Android draws the app under the status bar (edge-to-edge) and the system takes touches in that strip. `viewport-fit=cover` with `env(safe-area-inset-top)` works in the Tauri WebView.
- ✅ D87 (2026-11-28) **Phase 0 closed; the Spike 0 code stays on `main` as P1's starting point.** All four checks passed (D84–D86). The plan was a throwaway branch (D81, [04](04-architecture.md#spike-0--prove-the-risky-parts-first-d68)); Nikos merged the spike into `main` instead (PRs #2–#5), so the workspace, CI, the Android project, the export script and the measured setup carry into P1. Refines D81. 🟡 (my call) The code is a starting point, not P1's design: step 1.1 creates the real crates, moves `specter.rs` and `lan.rs` (they already hold no Tauri code) out of the app crate into `biovault-core`, and removes the test screen (the buttons in `App.tsx`, the `platform` command, `spike_report`, the map test). Every shortcut the spike took is listed, with the step that removes it, in [10 § Carried over from Spike 0](10-roadmap.md#carried-over-from-spike-0).
- ✅ D88 (picked 2026-11-26, recorded at the Phase 0 close) **App identifier `com.karagionikos.biovault`** (my pick in Spike 0; Nikos agreed). It is the Tauri `identifier` and the Android package name (`applicationId`); debug builds add `.debug`, so a debug and a release build can sit side by side on the phone. Keep it: a new identifier makes the phone treat BioVault as a different app, and reinstalling wipes the phone's copy of the vault (F25).

### P1 step 1.1 (2026-11-28)
- ✅ D89 (my calls; the **human-owned** parts reviewed by Nikos on 2026-11-28, see (8), D77) **Core skeleton, schema v1, op-log recording.** (1) **Crates:** `biovault-core` and `biovault-tauri` join the workspace; `sync-sim` joins in P2 step 2.1, when it's built (D80 lists it; only the timing moves). `specter.rs` is now `biovault-core/src/ml/specter.rs` and `lan.rs` `src/sync/lan.rs`; `spike_report` and the test screen are gone, and the app shell only shows whether the vault opened (`vault_status`). (2) **SQLite** through `rusqlite` 0.43 with SQLite 3.54 compiled in (FTS5 included), STRICT tables. **Migrations** are SQL files run in order; `PRAGMA user_version` is the schema version (F-24), and a vault with a newer schema is refused ("update BioVault") rather than opened. (3) **Schema v1** = the op log, a device-local key/value table holding this device's id (a UUIDv7 made on first run), and the seven entities whose ops need only create / set_field / delete / restore: paper, finding, block, link, lead, attachment, category. Tables with their own rules arrive with their steps as new migrations (memberships and topic mappings 1.4, fingerprints and suggestion events 1.6, map positions 1.7, settings and purge queue 1.8, sync tables P2). Enums are TEXT checked by the core, not by CHECK constraints, so a new value needs no table rebuild. The attachment's parent is `owner_ref`: 03 called it `owner_id`, which the base column for the user already uses (03 updated). `link.directed` is a generated column, computed from `type`. (4) **Human-owned: the takeaway rule (D41)** is a CHECK on `block`, `kind <> 'takeaway' OR ai_generated = 0`, so it holds on every write path, including ops applied during sync; a refused write records no op. (5) **Human-owned: HLC encoding.** Stamps are stored as text `{ms:013}-{counter:010}-{device uuid}`; the fixed widths make text order equal clock order, and parsing accepts only that exact form. When the counter would overflow, the stamp moves to the next millisecond. There is no clock in memory: each write takes the database's write lock, then continues from the newest stamp in the log, so stamps rise in commit order across restarts, a wall clock that went back, and two copies of the app open on one file (Windows allows that). Migrations likewise take the write lock before reading the version, so two copies opening a new file at once run each migration once (both from a review on 2026-11-28; a test runs two copies). (6) **Human-owned: ops.** The format of [05](05-sync-spec.md#operation); actions so far create, set_field, delete, restore, stored under the names of 05 (`add_member`, `remove_member`, `append` come with their features). Each write is one op, stored and applied in one transaction: if applying fails (unknown entity or field, a base or derived column such as `paper.status`, a constraint), nothing is recorded. Field names are checked against the table's columns before they reach SQL text. `base` is empty for now; text edits must carry it from step 1.4 on. A test replays the op log into an empty vault and gets identical tables. (7) **Spike 0 carry-overs (1.1):** `opt-level = 3` for debug dependencies kept, so D84's timings stay valid; a real CSP (`default-src 'self'`, `connect-src ipc: http://ipc.localhost`; checked in a `tauri build`, where Tauri sends it as a header; `tauri dev` on the desktop doesn't apply it); the new crates are plain libraries (no `staticlib`); the npm license check is now `app/scripts/licenses.ts` (no dependencies, reads `npm query .prod`), because `license-checker-rseidelsohn` 5.0.1, already the newest, still pulled in 19 `npm audit` advisories. PixiJS left with the map test and comes back in 1.7; so did `app/src/map.ts` (camera math, test scene, frame statistics), as nothing used it: 1.7 can restore it with `git show eb72b21:app/src/map.ts`. (8) **Nikos's review (2026-11-28)** kept all of the above: the HLC text form; the CHECK alone enforces D41 (no second check in Rust, since no screen lets AI write a takeaway); a create op carries the starting fields, each counting as written at the create's stamp; the attachment's parent stays `owner_ref`; the other tables come with their steps. He also decided: **the base of a text edit comes from the interface**, the version it showed when the edit began, sent with the save (if the core looked it up at save time, a sync arriving mid-edit would let the save silently overwrite the other device's text); and **migrations are append-only from now on**, named `NNNN_what_it_adds.sql` with NNNN the schema version they produce. A test checks the names and that every file is listed.

### P1 step 1.2 (2026-11-29)
- 🟡 D90 (my calls, five of them settled by Nikos on 2026-11-29, see (10); nothing human-owned) **Source clients, identity merge, evidence labels** (F-01, core side). (1) **Modules** `sources` (one submodule per source), `identity` and `labels` in `biovault-core`. The Tauri commands and events come with the search screen in 1.3, and so do paging ("Load more"), the filters and the "in vault" marks (nothing can be saved before 1.3). (2) **HTTP:** `ureq` 3 (blocking) with rustls, ring and webpki-roots, so TLS needs no OpenSSL on Android; ring's C code builds with the NDK (`cargo check --target aarch64-linux-android`). PubMed's `efetch` answers only in XML, read with `roxmltree`. A search runs the three sources on three threads and hands back a `SearchUpdate` each time one answers or fails: every result so far, merged and labelled, the failed sources with why, the ones still running. (3) **Etiquette:** PubMed is searched with `sort=relevance` (its Best Match) and sent `tool=biovault` plus the contact email; NCBI 3 requests/s (10 with an API key), Crossref 5/s (10 with the email, its polite pool), the others 10/s. A request is tried again 3 times, after 0.5, 1 and 2 s, when there's no connection, HTTP 429 or a server error; one that timed out (30 s) isn't, so a hanging source fails within half a minute instead of two. HTTP 404 means no such record. OpenAlex is asked only for the fields BioVault reads (`select`), and lookups use its single-work endpoint, which is free, not a filtered search. Unpaywall requires the contact email: without one it's reported as failed. (4) **Cache:** schema v2 adds `api_cache`, device-local, written directly rather than through the op log since it holds no vault data. Each answer is stored under its request *without* the email and API keys, so secrets never land in the vault file. Only an answer that parses is cached: NCBI reports failures inside normal HTTP 200 answers (an `ERROR` field from `esearch`, an `<eFetchResult><ERROR>` document from `efetch`), and those must be asked again, not replayed for a day. A cached answer this build can't read is fetched again. Lifetimes: searches 1 hour, lookups 30 days, Unpaywall 7 days. 06 first said 24 h for searches, but one search stores about 1.2 MB and SQLite never shrinks its file, so a day of searching would have swelled the vault file by tens of MB, and by more with the app left open, as expired answers were only deleted at startup (found in the audit). Expired answers now leave each time a new one is stored; that scans the table (8 ms for a 12 MB cache on the desktop), so `expires_at` gets an index only if the phone needs one. "Not found" isn't cached. "Refresh details" (1.3) will have to skip the cache. (5) **Identity:** `same` says yes when two records share a DOI, PMID, PMC ID or OpenAlex ID; no when an identifier of the same kind differs, whatever the titles; else *likely* on the fuzzy rule of 06. Recording the fixtures showed why the middle rule matters: OpenAlex lists two reprints of the test paper (FOCUS, 2014 and 2018) with its exact title and authors but their own DOIs. `merge` groups records that share an identifier (transitively), then shows a likely match as the better-ranked paper, kept apart in its `likely` list (see (10)): that's the results list. Fields come from the first record in the order PubMed, Europe PMC, OpenAlex, Crossref, Unpaywall that has them, so PubMed gives MeSH and publication types; topics and references come from OpenAlex (the only source of them); preprint status asks Europe PMC first, then PubMed, OpenAlex, Crossref; sources, trial numbers and notices are pooled. Ranking: a paper's best position in the sources' interleaved lists, divided by how many sources returned it, its look-alikes' sources included. (6) **Details on save:** rounds of lookups, each source asked once, by the identifiers known so far (PubMed only by PMID, so it often comes in the second round). An answer whose identifiers conflict with those known is dropped: OpenAlex and Unpaywall answer a preprint's DOI with its published version, and joining the two is left to the offer to merge planned for P3 (Open items in 10). (7) **Labels:** study type takes the strongest design listed: meta-analysis, systematic review, RCT, clinical trial, observational, case report, review, then other (editorials, letters, protocols, errata, guidelines). PubMed's "Scoping Review" counts as a review. Generic types ("Journal Article", `research-article`, OpenAlex's `article`) say nothing, so unknown; a preprint with no design is `preprint_other`. Europe PMC's JATS article types and OpenAlex's types are read too, as fallbacks. Species: *Humans* and *Animals* → mixed; either alone → human or animal; in-vitro MeSH (*In Vitro Techniques*, *Cells, Cultured*, *Cell Line*, *Cell Line, Tumor*, *Cell Culture Techniques*, *Primary Cell Culture*, *Organ Culture Techniques*, *Organoids*) → in vitro only without either check tag (see (10)). Retraction, strongest first: retracted, withdrawn preprint, expression of concern, correction; "none" only when PubMed, Europe PMC or Crossref has the paper, else unknown. A partial retraction counts as retracted, a journal's "withdrawal" too (the stronger warning). Europe PMC has no field for withdrawn preprints (the recon fact above assumed one): their servers retitle them "WITHDRAWN", and that's what's read. MeSH headings keep a `major` flag for 1.4's category suggestions (03 updated). (8) **Fixtures:** `fixtures/sources/`, recorded from the live APIs by an ignored test (`record_fixtures`) with a placeholder contact email, and with every abstract removed except the CC-BY test paper's: the others are their publishers' text, and the repository is public (found in the audit; the paper is credited in THIRD_PARTY_NOTICES); `index.json` maps each request, without the etiquette parameters, to its answer, and a test fails on any request that wasn't recorded. Three papers: Ferracioli-Oda et al. 2013 (a meta-analysis in all five sources), Wakefield et al. 1998 (retracted, plus an expression of concern and a correction), a withdrawn PsyArXiv preprint; plus one search ("melatonin for the treatment of primary sleep disorders") that finds the first paper in all three search sources. 1.2 MB, mostly the three 25-result search pages. (9) **Dependencies:** `ureq` 3.5 and `roxmltree` 0.21, all permissive; webpki-roots is CDLA-Permissive-2.0, already allowed (D81). Their ISC and CDLA notices join 1.8's list of texts to bundle. Markup is stripped from Europe PMC and Crossref text only where a `<` opens a tag: abstracts write `p<0.001` and MEDLINE `<or=`, and the first version of the stripper dropped everything from such a `<` to the next `>` (72 of 266 words of the test paper's abstract; found in review). (10) **Nikos decided (2026-11-29):** a search result that holds a likely match **asks on save** ("Is this the same as …?") before the look-alike's identifiers and fields join the paper, so a fuzzy match never enters the vault unasked; until 1.3 builds that prompt, the core keeps look-alikes in `Record::likely`, uncombined. For species the **check tags win**: a human cell-line study reads human, not in vitro (my proposal was in vitro, the weaker evidence level). Kept as proposed: a preprint titled exactly "WITHDRAWN" is a withdrawn preprint; a partial retraction reads retracted; the fixtures keep the real 25-result pages (1.2 MB once the abstracts are out).

### Design Q&A (2026-11-30)
- ✅ D91 **Design lives in the BioVault Design System; the theme file is generated from it.** The Claude Design System artifact "BioVault" is the only place design is made. It holds every color, size, font, line style, motion timing and map number as a token (motion as the `duration` and `easing` token families), each component as a spec (a README with its states and the theme keys it reads, plus a live preview), the icons, the fonts and the app-icon master. Figma isn't used. The Design canvas only arranges screens and map studies from the installed Design System and never introduces a value. Agents write the app's React components from the specs; the Design System holds no component code. After each design phase, `tokens.json`, the fonts, the icons and the app-icon master are exported into the repo (`app/src/theme/tokens.json`, `app/src/assets/…`). `npm run theme` (`app/scripts/theme.ts`) then generates `app/src/theme/theme.gen.ts`: CSS variables for the panels and plain values for the map renderer. CI regenerates it and fails on any difference, and both files are committed. Changes go one way: the Design System first, never the theme file by hand. Refines D60 and D75.
- ✅ D92 **Design before step 1.3; no placeholder theme.** Development pauses until the design that 1.3 needs is done: the direction, the foundations, the core components, and the shell, search, add-by-identifier, Inbox and paper screens. Step 1.3 then starts on the real tokens, with no placeholder theme and no re-skin. Map design and the 1.4+ items continue alongside development, each finished before its step. First run (F-16) stays at 1.8; until then, 1.3 uses a small temporary form for the contact email and API keys (the roadmap's proposal). Answers two open questions for 1.3: "The theme file" and "Where do the contact email and the API keys live until 1.8?"
- ✅ D93 **The map stays home; Nikos designs the desktop shell.** The map remains the desktop home and the signature view (D33, D58). Nikos's own shell design, brought to design sitting 1, replaces D58's three-pane layout (side panels for search, Inbox and categories, and a paper panel on click). While you process a paper, the map stays visible so you see its dot fill (D59). Design starts at Nikos's full screen (1920 × 1080, 100 %, maximized), with smaller sizes after. Refines D58.
- ✅ D94 **Map color says what a node is, not its category.** Papers are one main color: muted while in the Inbox, solid once processed. Everything you add yourself (findings, notes, sketches, leads and your links) is one neutral contrasting color. Warning colors (retraction) stay separate and are only marks, never fills. There are no per-category colors on the map, no category color picker and no category nodes. Categories show through node labels (D97), filters, the category tree and the layout's weak category force. The optional `category.color` column (schema v1) stays unused. Changes D32 ("colored by category") and item 4 of 07's design brief.
- ✅ D95 **A paper's dot grows with its connections.** Size follows the number of typed links in both directions, on a square-root scale with a soft cap; Inbox dots stay at the base size. The look is fixed: no display or force sliders. Settles 07's "size could reflect number of findings/links".
- ✅ D96 **Everything you add appears on the map.** Findings, notes and sketches are small nodes tied to their paper, or to their finding when a paper has several. A note's subnotes hang off it, one level deep. These nodes are always shown; zooming in adds their details, not their presence. The findings-layer switch goes; the leads layer keeps its switch. Typed links still join papers, findings and leads only. The tie from a small node to its parent isn't a typed link, so sketches still never feed links, "related" or search, and D67 holds. 🟡 (my call) Small nodes sit in slots around their parent, outside the d3-force simulation, and their positions come from the parent. So the layout's cost follows the paper count, and D73's position table keeps papers and leads only. Step 1.7 re-measures speed with the real mix. Subnotes need a parent reference on note and sketch blocks, a migration with step 1.4. Changes D21 ("paper-level view by default") and D32's findings layer.
- ✅ D97 **Map labels: category and short title, then author and year.** Zoomed in, a paper's label shows its category (the deepest category of the first one you picked) with a short title of about 40 characters. Closer in, author and year join. Small nodes stay unlabeled until their paper is focused. Refines 07's zoom behavior.
- ✅ D98 **Map gestures: drag pins, Shift-drag links.** D73 stays: dragging a dot moves and pins it. Shift-dragging from one dot to another draws a link, then you pick its type; a "Link to…" action does the same from the keyboard. Settles the clash between D73's drag-to-pin and F-07's drag-to-link.
- ✅ D99 **One search box for papers and the vault.** Online search (F-01) and vault search (F-10) share one search box with a scope switch (Find papers / My vault). The placeholder always names the current scope, and `/` opens the box on the last scope used.
- ✅ D100 **Bundled fonts may use SIL OFL-1.1.** This applies to font files only. Each font's copyright notice and license text ship with the app, and no font is sold on its own. Prefer fonts without a Reserved Font Name, since a subset counts as a modified font. Bundled fonts cover Latin (with Latin Extended-A and -B and Latin Extended Additional), Greek, sub- and superscripts and math symbols; other scripts fall back to system fonts. Font files come from the Design System (D91), not npm, so `npm run licenses` and `deny.toml` don't change. Refines D63.

### Design sitting 1 (2026-12-04)
- ✅ D101 **The theme generator is its own tooling task, between sittings 2 and 4.** `app/scripts/theme.ts` (`npm run theme`) is written outside step 1.3: it is tooling for the design exports, not a 1.3 screen, so D92's pause holds. At the end of sitting 2 the coding agent gets the finished F2 spec (token names; which families become CSS variables and which become plain map values; theme key names) and a real `tokens.json` exported from the Design System with sitting 2's colour tokens (**Export 0**). The script is written against that export, never against a hand-written file. At sitting 4, Export 1 runs through `npm run theme` for real, proving the pipeline early. A naming problem found when the generator meets an export is fixed in the Design System and re-exported; `tokens.json` and `theme.gen.ts` are never edited by hand. Not design's job: the script, its `package.json` entry, its Vitest test, Prettier and lint handling of the generated file, the CI step and the README lines; screens reading the CSS variables, font loading and the map reading its values stay 1.3 work. Rejected: (B) exports 1 and 2 only copy files and the script becomes the first 1.3 task, which would hide a naming mistake for nine sittings; (C) every export moves to sitting 9, the simplest but with feedback last. Supersedes the design–dev map's export-timing proposal. Refines D91, D92.
- ✅ D102 **Desktop shell: a sidebar and the map, with Home over the blurred map.** Nikos's design. A persistent frame of a narrow left sidebar and the map filling the rest. **Sidebar:** logo and a collapse toggle at the top (collapsed shows icons only); the tools as icon + label rows (Home, Map, Inbox with its count always visible per F-04, Vault, Categories); at the foot, the vault's name and a settings button (no accounts, D42). **Home:** the map rendered behind everything, blurred and faded; one centred search box, with a heading above it and a stats line below (papers · Inbox · last saved). The heading rotates general prompts with a personalised greeting ("Good evening, Nikos"), about one greeting in three. Inside the box sit a + button, the scope switch (D99), and a Send button that shows only after typing. **The + menu:** "Paste DOI" takes identifiers (DOI, PMID, PMCID). "Add link" takes any URL: a paper's URL resolves to the paper (F-03), and any other link is saved as a lead holding it (D27). Until leads arrive (step 1.5), Add link takes paper URLs only. "New note" and "New sketch" are designed now and hidden until sketching (P3 #5), where what they create is decided (notes and sketches live inside findings today, D67, D96). **Map:** a click anywhere on the blurred map outside the box fades the blur while the box slides down and docks bottom-centre as a one-line bar (no + and no scope switch there; the placeholder names the scope, D99). Vault search there highlights matches on the map. The sidebar's Home row plays the same motion in reverse. Clicking or typing in the search box never triggers the transition. `/` opens the search box, with no visible hint. **Paper view:** a panel on the right over the live map, so the dot stays in sight while processing (D93). **Your name:** there is none until Settings and first run arrive (step 1.8). Until then Home shows only general prompts, and the sidebar reads "Your vault". The name setting itself is designed with first run and Settings. One blur over the whole Home map is allowed; blur on individual dots stays ruled out (D72). The native Windows title bar stays (AS-4). Replaces D58's three-pane desktop layout (D93). Still open, with their sittings: where "Find papers" results appear (4 or 8); the minimum window size and the smaller sizes (4).
- ✅ D103 **Visual direction: Field notebook.** (F1) A light paper ground, ink-dark text and an annotated, written-in feel: your own words set apart like writing on ruled lines, the map drawn like ink on paper. From Nikos's references (the Perplexity and Claude home screens): the narrow sidebar (logo at the top, a short tool list, the user at the bottom), one large centred input with an action row inside it, a calm neutral palette, generous whitespace and little noise, plus Claude's personalised greeting. Seven principles (the map is the vault; faint to full is the reward; your words look like yours; ink where it means something; evidence in scientific terms; calm by default; honest about gaps) and the updated do/don't list are in the Design System README. Chosen over Night atlas (dark neutral) and Lab instrument (dark, tactile); all three stay on the canvas "BioVault · Phase 1". Fonts, colours, icons, the logo and component styles are provisional and will still change. Settles brief §2 and AS-2.
- ✅ D104 **Light theme first; a dark theme will follow.** (Q-1) Phase 1 is designed in light only. A dark theme is committed, not optional (changes brief §7: "only if wanted"); its timing is open. Colours are therefore named by role, so dark is a second set of values for the same names. `theme choice` is already a synced setting (03).
- ✅ D105 **Empty states are text plus a matching icon.** (A3) No illustrations. Each empty state gets one short line of copy and an icon from the UI icon set. A3 is folded in: the empty-state icons are drawn with the icon set (A1, sitting 5), C15's empty-state block gets an icon slot instead of an image slot (sitting 7), and sitting 18 keeps only the app icon and wordmark (A2) and the final export.
- ✅ D106 **How design work is kept during the sittings.** (1) The F1 direction sketches carried throwaway values on the Design canvas, the one exception to "the canvas never introduces a value" (D91). Nothing from them is copied into tokens: Field notebook is rebuilt as tokens from sitting 2. (2) There is one Design System, "BioVault" (created 2026-12-02); two empty duplicates were deleted. (3) Its first write (sitting 1) is the identity README only, with no token names. Its cover is added after sitting 3, once colour and type exist. Refines D91.
- ✅ D107 **Map controls and the retraction mark, decided early.** Nikos's call at sitting 1; C17 and C20 still specify them at sittings 10–11. **Toolbar (top right):** one horizontal row of two buttons, Timelapse and an options menu holding the rest (layers, filters, Tidy up, Frame all). No zoom buttons: zoom with the wheel, a pinch, or the + and − keys. Timelapse is Phase 3 (D74, D77): the button is designed now and hidden until P3 #1, so Phase 1 builds show only the options menu. **Legend:** behind a bottom-left button that opens and closes it. **Retracted or withdrawn papers:** a faint red ring around the dot, also in the legend, replacing AS-12's mark. A ring around a paper means retraction only (selection is a soft halo), so the mark keeps working without colour (a hard rule); C17 confirms it in greyscale. Changes C20 ("zoom + and −") and AS-12.
- ✅ D108 **A processed paper shows its findings before its abstract.** In the paper view, a processed paper's Findings come right after its labels and actions, above Categories and the Abstract: your own understanding is what you come back for, and it keeps the takeaway in view. Previews and Inbox papers lead with the abstract, which is what you read to decide. Once processing starts, the finding editor appears above the abstract, so the order flips at the moment the paper becomes yours. Refines S5 and S6.

### Design sitting 2 (2026-12-05)
- ✅ D109 **Export paths; the app-icon master goes to `app/app-icon.png`.** The Design System's exports land in the repo as follows. `tokens.json` → `app/src/theme/tokens.json`, the only input to `npm run theme`; the Design System's compiled `tokens.css` is ignored. Fonts → `app/src/assets/fonts/`. Icons → `app/src/assets/icons/`. The app-icon master (a 1024 × 1024 PNG) → `app/app-icon.png`: Tauri's default input, so `npm run tauri icon` needs no arguments and writes `app/src-tauri/icons/` (step 1.8). The master stays out of `app/src/`, so the web bundle never carries it. Refines D91, which put the master under `app/src/assets/…`.
- ✅ D110 **The theme generator's contract.** Agreed with the coding side and settled by Nikos on 2026-12-04. **Names:** only `a–z`, `0–9` and `-`, for tokens, theme ids, font-family keys and type styles; unique across families except type styles. **Routing by name:** a `map-` name goes to the map object; a `map-` colour is also a CSS variable, so screen parts that mirror map marks (legend swatches, the Inbox/processed dot, the hover card) use the same token; every other name becomes a CSS variable `--<name>` only. `map-label-` is reserved for the map's label styles and colours (D97). **Values:** each family has one form. Colours are hex only (`#rrggbb`, `#rrggbbaa`) or a reference `{name}`. An alpha that differs between themes is folded into the colour as 8-digit hex; otherwise it is a single `opacity` number. **References** (colours only) stay `var(--other)` in the CSS and are resolved per theme for the map, since PixiJS can't read `var()`. **Output, `theme.gen.ts`:**
  - `themeIds`.
  - `css`, with no comments: values that don't vary by theme in `:root`; the first theme as `:root, [data-theme="light"]`; each later theme in its own `[data-theme]` block.
  - `map`, one object per theme, `as const`, keyed by exact token names (`map.light["map-paper"]`): numbers for sizes, alphas and durations (`px` and `ms` stripped), `[x1, y1, x2, y2]` arrays for `map-` easing tokens, hex strings for colours.
  - `fonts`: family, weight, style and the file via Vite `?url`. Step 1.3 registers them with the FontFace API; there is no `@font-face` in the CSS.
  - Font stacks become `--font-<key>`. Each type style becomes `--type-<style>-family`, `-size`, `-line-height`, `-weight` and `-tracking`, with no CSS classes. `map-label-…` styles go to the map object instead.
  - Usage notes become TSDoc above each key.

  **Strict, with no warnings mode:** one run lists every error, and CI fails on an unknown family, a value in the wrong form, a duplicate name, a missing, self- or looping reference, a colour missing from a theme, an illegal character, or any unexpected key. The Design System's housekeeping keys (`name`, `version`, `meta`, `themes`, `note`, `usage`, `sample`) are known. Spec: `F2-token-spec.md`. Refines D91, D101.
- ✅ D111 **Until the map renderer exists (step 1.7), the shell sits on an empty map ground.** Steps 1.3–1.6 run inside the shell (D102) before there is a map. Until 1.7, Home's search box and the paper view sit on the plain map ground with no dots, and the sidebar's Map row stays hidden. The faint → full moment shows from 1.7 on. There is no extra map work before 1.7, and nothing is in daily use before M1. Designed as an S1 state at sitting 8. Refines D102.
- ✅ D112 **The light colour system (F3).** Nikos chose role by role on 2026-12-05, starting from the Field notebook sketches; 36 colour tokens, each with a usage note, are in the BioVault Design System. **Grounds:** `surface-app` #f4f1e9, `surface-sidebar` #ede9de (the darkest ground: every text colour is checked on it), `surface-raised` #fdfcf8, `surface-panel` #fbf9f3, `map-ground` #f7f4ec with a dot grid `map-grid` #e4decf. **Lines:** `border-subtle` #d8d2c4; `border-control` #958d80, 3.2:1 on raised (the 3:1 soft goal). **Text:** `text-primary` #1d1b18, `text-secondary` #55504a, `text-tertiary` #6b655b, `text-disabled` #a39c90, `text-inverse` #ffffff. **Accent:** burnt orange `accent` #b85a1a, with `accent-hover` and `accent-pressed` 8% and 16% darker and `accent-subtle` a 10% tint. Orange words use `accent-text` #a65016, because the accent itself is 3.8:1 as text. `focus-ring` → `{accent}`. **Neutral states:** `selection` is `border-subtle` at 60%; `scrim` is ink at 25%. **Your words:** `your-words-text` #3b3631 on ruled lines `your-words-rule` → `{border-subtle}`. **Map base:** `map-paper` ink blue #1f3a78, `map-user` warm graphite #8c8275. **Warnings and status:**
  - `danger` cool crimson #b8323f, also `error` → `{danger}`, so there is one red;
  - `caution` yellow #b8a81a for fills, borders and icons, with `caution-text` #6e6410 for its words;
  - `notice` slate #4a5568;
  - `success` deep teal-green #1f6b5d, the more harmonic with the ink blue of Nikos's two;
  - `info` → `{text-secondary}`.

  🟡 (my call) The scrim and `caution-text` were picked by me at Nikos's request. `surface-hover` and `surface-pressed` (ink at 5% and 9%), `danger-subtle` (8%) and `caution-subtle` (18%) are derived the same way as the accent's states. Every reading-text pair passes 4.5:1 on every ground; the table is in the Design System README. The warning tiers differ in lightness (danger 0.13, caution 0.38), but `danger`, `success` and `notice` sit close and rely on their icons and words, which are always shown. Replaces sitting 1's provisional colours. Refines D103, D104.
- ✅ D113 **Token names: roles only, one grammar (F2).** Colour has no raw palette layer: each role holds its hex per theme, and roles that share a value reference each other. A dark theme gives every role a second value; names never change. Names follow `<group>-<role>[-<variant>][-<state>]` for the interface and `map-<thing>[-<variant>]-<property>` for the map, in lower case. The rules:
  - a name says what a token does, never its lightness or hue;
  - a colour too light for words gets a `-text` sibling;
  - a tint used as a fill is `-subtle`, in 8-digit hex;
  - states are tokens (`-hover`, `-pressed`), never ad-hoc tints;
  - scales count in steps of the base unit (`space-4` = 16 px).

  The naming guide, with 15 worked examples, is in `F2-token-spec.md`. Refines D110.
- ✅ D114 **Families by value form; the Design System page's own file shape; Export 0.**
  - **Families:** beyond the built-ins (`color`, `shadow`, `spacing`, `radius`, `type`), six families grouped by value form, each with one validator: `size` (px), `border-width` (px), `opacity` (0–1), `z-index` (integer), `duration` (ms) and `easing` (cubic-bezier). Map numbers sit in them under `map-` names. 🟡 (my call) If a family nears the Design System's 60-token limit, its `map-` tokens move to a family of their own (`map-size`). Each family's theme-file key is listed in the spec.
  - **The page check (2026-12-05):** a token edited by hand on the Design System page survived with `duration` and `easing` intact ("No motion family" in its notes means only that it has no special motion view). When the page saves, it rewrites the file: it adds empty built-in families (`type`, `spacing`, `radius`), may drop a family's `note`, and reorders top-level keys. So the generator accepts empty families, treats notes as optional and never depends on key order. Its output order is the spec's family order, then each token's order in the file.
  - **Export 0** (the 36 colour roles, in the page's file shape) was delivered with the final spec on 2026-12-05.

  Refines D110.

### Design sitting 3 (2026-12-05)
- ✅ D115 **The map palette (F4).** Nikos picked each item on 2026-12-05 from a comparison sheet that showed every option in colour and in greyscale. He took the sitting-1 sketch's value everywhere except dimming. All 12 new colours and 2 alphas are in the BioVault Design System, each with a usage note.
  - **Papers:**
    - Inbox: `map-paper-muted-fill` #1f3a7833 (ink blue at 20%) inside `map-paper-muted-stroke` #1f3a78b3 (70%, 4.4:1 on the map ground).
    - Selected: a soft halo, `map-paper-selected-halo` #1f3a7829 (16%).
    - Retracted or withdrawn: a faint ring, `map-paper-retracted-ring` #b8323f80 (crimson at 50%, 2.2:1). It is faint on purpose; the paper view and the hover card say it in words.
    - Dimmed (focus mode, filtered out): the whole object fades to `map-dimmed-alpha` 0.25, fill and outline together, the same in every theme.
  - **Hover and new papers have no colour state.** Hover shows the pointer and the hover card only (Android has no hover). A newly added paper arrives with motion only (F8, sitting 4).
  - **Your additions (graphite):**
    - Findings: `map-finding-fill` → `{map-user}`.
    - Notes and sketches: `map-note-fill` #8c8275b3 (70%), one step quieter than findings.
    - An open lead ◇: `map-lead-fill` #8c827524 (14%) inside `map-lead-stroke` → `{map-user}`. A resolved lead fades to `map-lead-resolved-alpha` 0.4.
    - The tether from a finding or note to its paper: `map-tether-stroke` #8c827559 (35%). Tethers are not typed links.
  - **Labels:**
    - The short title: `map-label-text` → `{text-secondary}` (7.3:1).
    - The category line: `map-label-category-text` → `{text-tertiary}` (5.3:1).
    - The halo behind both: `map-label-halo` → `{map-ground}`.
  - **Checks:**
    - In greyscale (CIE L\*), solid papers read 26, the Inbox outline 48 around a fill of 83, and dimmed papers 80 with no outline. Solid, Inbox and dimmed tell apart without colour, and the Inbox outline is what separates Inbox from dimmed.
    - The graphite additions differ from every paper state by ΔE 14 or more, and by shape.
    - The only warning colour on the map is the retraction ring, which differs from every other map mark by ΔE 20 or more.
    - `notice` (slate) and `map-paper` are ΔE 13 apart but never meet: corrections show only in the paper view, as a badge with words.

  🟡 (my call) I named the tokens under D113, with `map-dimmed-alpha` in place of the sheet's working name `map-dim-alpha`. **Parked for sitting 10:** Nikos wants a smaller selection halo, about half the sketch's spread. The radius is geometry, which sitting 10 sets with the dot sizes, the ring's width and offset, the tether's width and the dot grid's pitch; the halo's colour stays. Link colours are also left to sitting 10 (C18). Refines D94, D107, D112.
- ✅ D116 **Fonts (F5): Source Sans 3, Source Serif 4 and Source Code Pro, shipped whole and unchanged as WOFF2.** Nikos picked the three on 2026-12-05 after a comparison of candidates set in BioVault content:
  - **Source Sans 3** for the interface, counts and years;
  - **Source Serif 4** for paper titles, abstracts and your words;
  - **Source Code Pro** for identifiers only (DOI, PMID, PMCID, arXiv).

  **Licence:** all three are SIL OFL-1.1 with the Reserved Font Name "Source". The Google Fonts copy of Source Serif 4's OFL.txt leaves the RFN out, but the font's own copyright string and Adobe's licence both declare it. Under the OFL FAQ (2.2, and "Webfonts and Reserved Font Names" on openfontlicense.org), a subset is a Modified Version, which may not use the reserved name. A WOFF2 that changes nothing but the compression keeps the name. So, by Nikos's choice, the fonts ship whole: the Google Fonts release of each, compressed to WOFF2 with no other change (fontTools 4.67.0; the glyph outlines and every table except the ones WOFF2 itself rewrites are unchanged; the empty DSIG stub is dropped). Only the file names are ours.

  **Files:** six variable fonts (weights 200–900), one upright and one italic per family. The serif also has optical sizes from 8 to 60. Total about 1.2 MB: Sans 165 + 135 KB, Serif 418 + 338 KB, Code 88 + 73 KB.

  **Stacks:**
  - `sans`: `'Source Sans 3', sans-serif`
  - `serif`: `'Source Serif 4', 'Source Sans 3', serif`
  - `mono`: `'Source Code Pro', 'Source Sans 3', monospace`

  The serif and the mono fall back to the bundled sans for the few glyphs they lack. Scripts that none of the three covers fall back to Windows' fonts.

  **Coverage:** Source Sans 3 has every glyph of the test, plus Greek, Vietnamese and all of Latin Extended-A. The serif and the mono have Greek and Vietnamese and lack only ⁻ from the test, which comes from the sans. Rare letters missing from all three (the digraph letters Ǆ–ǌ, Ǩ) fall back to Windows' fonts.

  **Tabular figures:** the sans and the serif set tabular figures by default, so counts and years line up without a feature setting. The sans also has a slashed zero (`zero`) and proportional figures (`pnum`).

  **Glyph test:** rendered on Nikos's Windows machine on 2026-12-05, in the built-in browser (Chromium, ClearType). Every type style set the brief's test strings cleanly, with no missing glyphs.

  🟡 (my call) The files are named `SourceSans3-VF.woff2`, `SourceSans3-Italic-VF.woff2`, `SourceSerif4-VF.woff2`, `SourceSerif4-Italic-VF.woff2`, `SourceCodePro-VF.woff2` and `SourceCodePro-Italic-VF.woff2`, without the brackets in the Google Fonts file names. D100 allows OFL-1.1 and only prefers fonts without an RFN; shipping whole meets the RFN's terms. Refines D100.
- ✅ D117 **The type scale (F5).** Nikos chose density M on 2026-12-05 (body 14, abstract 16), after a sheet that set three densities in the real fonts. Sizes are px / line height px.

  | Style | Family, weight | Size | Use |
  |---|---|---|---|
  | `panel-title` | sans 600 | 20/26 | Panel and dialog titles, the Home greeting |
  | `section-header` | sans 600, capitals, 0.72 px | 12/16 | Findings, Abstract, sidebar groups |
  | `paper-title-row` | serif 500 | 16/22 | A paper in a list or result row |
  | `paper-title-panel` | serif 600 | 24/30 | The paper view's heading |
  | `body` | sans 400 | 14/20 | Interface text, finding cards, menus |
  | `abstract` | serif 400 | 16/26 | Abstracts; your words in italic |
  | `metadata` | sans 400 | 13/18 | Authors · journal · year |
  | `caption` | sans 400 | 12/16 | Hints, timestamps |
  | `button` | sans 600 | 14/20 | Button labels |
  | `input` | sans 400 | 14/20 | Text fields, the search box |
  | `keycap` | sans 600 | 12/16 | Shortcut keys |
  | `badge` | sans 600, capitals, 0.44 px | 11/14 | Evidence labels, status tags |
  | `identifier` | mono 400 | 13/18 | DOI, PMID, PMCID, arXiv ids |
  | `map-label-title` | sans 400 | 12/16 | Map label: the short title |
  | `map-label-category` | sans 600, capitals, 0.66 px | 11/14 | Map label: the category line |

  Nikos also chose:
  - capitals with extra spacing for section headers, badges and the map's category line;
  - the serif for paper titles in rows, so a paper always appears in the reading face and things you click in the sans.

  **Rules:**
  - Interface text is at least 12 px and badges at least 11 px.
  - Nothing under 16 px is lighter than 400, for ClearType.
  - Italic appears only in the serif: your words, plus species and gene names.
  - Capitals are not a token. Components set them with CSS `text-transform`, and the map renderer upper-cases the category line.
  - Map labels get their zoom bands at sitting 11. These two styles are the base.

  🟡 (my call) `keycap`, `identifier` and the two map label styles were added beyond the brief's style list. Your words use the `abstract` style in italic rather than a style of their own. Refines D97.
- ✅ D118 **Type in `tokens.json` and in the theme file.** This refines D110 for the generator's type part, which is written before Export 1 (sitting 4).
  - **Forms:**
    - `fontSize`, `lineHeight` and `letterSpacing` are `<n>px`, the same form as the other length families.
    - `fontWeight` is a number.
    - Family keys are `sans`, `serif` and `mono`, which give `--font-sans`, `--font-serif` and `--font-mono`.
    - `type.fonts[]` entries hold `family`, `file`, `weight` (`"200 900"`, a range, because the fonts are variable) and `style` (`normal` or `italic`). `file` is a bare name in the Design System's `fonts/` folder and in `app/src/assets/fonts/` (D109).
  - **Known keys:**
    - on `type`: `fonts`, `families`, `groups` and an optional `note`;
    - on a group: `name`, `family` and `styles`;
    - on a style: `name`, `fontSize`, `lineHeight`, `fontWeight`, and optionally `letterSpacing`, `family`, `usage` and `sample`.

    Group names are display names (Interface, Reading, Identifiers, Map labels) and are not output.
  - **Map label styles:** a style whose name starts with `map-label-` goes to the map object as `{ family, size, weight, lineHeight, letterSpacing }`. The numbers are in px, and `letterSpacing` appears only when the style sets it (new; Nikos agreed). `family` is the resolved stack. A type style may not share its name with a `map-` token, because both land in the same map object, so that is an error.
  - **The `opacity` family:** it now holds its first tokens, `map-dimmed-alpha` and `map-lead-resolved-alpha`. They are numbers in the map object, with no CSS variable, under D110's routing.

  `F2-token-spec.md` §6 is updated. Refines D110, D114.

### Design sitting 4 (2026-12-06)
- ✅ D119 **Space, size and shape (F6).** Nikos chose each item on 2026-12-06 from a sheet set in BioVault's colours and fonts.
  - **Spacing:** ten steps on the 4 px base, `space-1` to `space-16` (4, 8, 12, 16, 20, 24, 32, 40, 48, 64).
  - **Corners, soft:**
    - `radius-s` 4: badges, tags, keycaps, menu rows;
    - `radius-m` 6: buttons, inputs, map controls;
    - `radius-l` 8: cards, menus, toasts, the docked bar;
    - `radius-xl` 12: the Home box and dialogs;
    - `radius-round`: toggles and pills.
  - **Controls:** `size-control-s/m/l` are 28, 32 (the default) and 40 px. On the map, the toolbar and the Legend button are 32 high and the docked search bar is 40 (Nikos's pick over my 40/48).
  - **Defaults shown on the sheet, kept without objection:**
    - lines are 1 px (`border-width-hairline`);
    - the focus ring is 2 px (`border-width-focus`), drawn 2 px outside the control (`size-focus-offset`);
    - icons are 16, 20 and 24 px, and 48 px above an empty state (D105);
    - the desktop hit area is at least 24 px (AS-5), with a 48 px token reserved for Android (Phase 2).

  🟡 (my call) I added overlay widths so that C15 and C16 need no new values:
  - menus at least 200 px (`size-menu-min`);
  - the open legend, the hover card and the widest tooltip 280 px (`size-popover`);
  - toasts 360 px (`size-toast`);
  - dialogs 480 px, or 640 with a form or a list (`size-dialog`, `size-dialog-l`).

  Map geometry stays at sitting 10. Refines D114.
- ✅ D120 **Depth and layers: a mix.** Nikos chose the mix on 2026-12-06. Things printed on the page have a 1 px `border-subtle` line and no shadow: cards, rows, the sidebar and the panels' edges. Things that float over the map or the page cast a soft, warm shadow made of ink.
  - **Shadows** (themed, like colours):
    - `shadow-float`: the Home box, the docked bar, the map toolbar, the Legend button;
    - `shadow-panel` and `shadow-list-pane`: the two panes' edges over the live map;
    - `shadow-popover`: menus, popovers, tooltips, the open legend, toasts;
    - `shadow-dialog`: dialogs, over the scrim.
  - **Layers, bottom to top:** `z-map` 0, `z-chrome` 10, `z-panel` 20, `z-popover` 30, `z-dialog` 40 (with the scrim), `z-toast` 50.

  Refines D103.
- ✅ D121 **The shell grid (F7).**
  - **Window sizes:** designed at 1920 × 1010 (a 1920 × 1080 screen at 100%), checked at 1536 × 800 (125%) and 1280 × 680 (150%). The window can't be made smaller than 1280 × 720.
  - **Sidebar:** 240 open, 56 collapsed.
  - **Paper view:** a third of the canvas right of the sidebar, held between 480 and 760, so 560 at full size. Dragging its edge changes its share, and the share is remembered on the device.
  - **Vault list pane:** a quarter of the canvas, between 320 and 400.
  - **Home box:** at most 720 wide, centred, never closer than 64 to either side. The map behind Home is blurred by 6 px (`size-home-blur`) and faded to 0.6 (`opacity-home-map`).
  - **Docked search bar:** 40 high and 360 to 600 wide, centred over the visible map, 24 above the bottom, and never over the Legend button.
  - **Map toolbar:** 16 from the visible map's top-right corner.
  - **Legend button:** 16 from the left and 24 from the bottom. It shows its icon alone when the visible map is under 640.

  **Nothing collapses by itself** (Nikos, 2026-12-06): everything narrows together as the window narrows, and only you fold the sidebar. Nikos confirmed my reading: the panel keeps its third, the map takes the rest.
  - At 1280 with the paper view open, the map keeps 560.
  - With both panes open at that size, the map keeps 240. The docked bar then spans the map less 16 on each side, and the Legend button sits above it.

  The artboards are on the design canvas, page "Shell grid & motion" (L, M and S, Map and Home, the worst case, and Home with Find papers chosen).

  🟡 (my call) The Home blur and fade are the sitting-1 sketch's values, without its slight desaturation. Refines D102; settles the brief's "minimum window and smaller sizes".
- ✅ D122 **Find papers is a page of its own.** Nikos decided on 2026-12-06:
  - Find papers results get a dedicated page that fills the canvas right of the sidebar. The map isn't shown there.
  - The sidebar gains a **Find papers** row after Map: Home · Map · Find papers · Inbox · Vault · Categories.
  - On Home, choosing Find papers in the scope switch fades the blurred map away, leaving the empty dotted page, and selects the Find papers row. Of three treatments, Nikos took "the map steps out" (`duration-slow`, `easing-enter`).
  - The search box and the docked bar keep their behaviour. On the map, the docked bar searches your vault only and highlights the matches; new papers are found from the Find papers row or from Home.

  The page's layout, and how a result opens, are S2's at sitting 8. This settles the open item on the map's search scope (sitting 2). Refines D99, D102.
- ✅ D123 **The vault list opens as a pane beside the sidebar (Q-4).** The Vault and Categories rows open a list pane between the sidebar and the map: a quarter of the canvas, 320 to 400 px. Filtering it highlights the matches on the map. A paper opens in the paper view as usual, so the map never leaves. Nikos chose this on 2026-12-06. Its contents are S8's (sitting 8 or later). Refines D102.
- ✅ D124 **Motion (F8).** Nikos chose each item on 2026-12-06 from live, looping demos.
  - **Tempo: calm.**
    - `duration-fast` 160: menus, hovers, the Send button.
    - `duration-base` 240: panels, panes, toasts, dialogs, list items, the sidebar fold.
    - `duration-slow` 360: Home ↔ Map, the map stepping out.
    - Exits run a quarter faster: `duration-fast-exit` 120 and `duration-base-exit` 180.
  - **Easing: soft arrival.** `easing-enter` is `cubic-bezier(0.2, 0, 0, 1)` and `easing-exit` is `cubic-bezier(0.4, 0, 1, 1)`. The map has the same pair, plus `map-easing-settle` `cubic-bezier(0.65, 0, 0.35, 1)`.
  - **Faint → full: fill and settle.** The fill rises from muted to solid in `map-duration-fill` 480. Meanwhile the dot swells to about 120% and settles, in `map-duration-settle` 720 in all: up for the first 40% with the enter curve, back with the settle curve. The storyboard (4 frames, from the Design System's tokens) is on the canvas.
  - **Home ↔ Map:** the box and the blur move together, in 360 ms, both ways.
  - **Reduced motion** follows Windows' Animation effects setting. Fades stay. Slides become a 120 ms cross-fade (`duration-reduced`). The camera and Tidy up become cuts. Faint → full becomes a 200 ms cross-fade (`map-duration-fill-reduced`), with no swell. Nothing loops.

  The full motion table (trigger, property, duration, easing, reduced-motion version) is in the Design System README.

  🟡 (my call) Values not shown on the sheet:
  - `map-duration-camera` 360;
  - `map-duration-dim` 240;
  - `map-duration-appear` 360: a new dot or node fades in and grows from 60%;
  - `map-duration-tidy` 600;
  - `duration-hover-delay` 400, for tooltips and the hover card;
  - `duration-stagger` 30, with only the first 8 items staggering;
  - `duration-toast` 5 s, which hovering pauses.

  The swell's exact size comes with the node sizes at sitting 10. Refines D33, D73, D96, D115.
- ✅ D125 **Export 1.** The Design System's own `tokens.json`, downloaded unchanged on 2026-12-06, together with the six fonts and `OFL.txt`.
  - **Contents:** 126 tokens in 10 families (48 colours, 10 spacing, 5 radii, 3 opacities, 2 border widths, 26 sizes, 5 shadows, 6 layers, 16 durations, 5 easings), 15 type styles and 6 fonts.
  - **Generator check:** `npm run theme` on `feat/Phase-1-3` (9572c61) writes `theme.gen.ts` with no errors.
  - **Design side:**
    - The Design System page writes its own compiled `tokens.css` only when someone saves on the page, so that file is out of date. It doesn't matter, because the app ignores it (D109).
    - The design canvas carries its own copy, compiled by the app's generator from Export 1, plus the fonts.

  Refines D101.

### Coding side (2026-12-05 – 2026-12-06)
- ✅ D126 (2026-12-05, coding side) **Map colours with alpha are split at use wherever PixiJS 8 tints.** PixiJS 8.23.0 applies an 8-digit hex alpha in Graphics fills and strokes and in `Text` fills. It drops the alpha in tints: a Sprite's, a Graphics' or a container's `tint`, `BitmapText` fills and `ParticleContainer` particles. Wherever step 1.7's renderer tints, the tint takes the colour and `alpha` takes `new Color(hex).alpha`. The token format, the generator and D110 don't change. Recorded in 07 § Renderer. Refines D110.
- ✅ D127 (2026-12-06, Nikos, coding side) **The paper view's drag is capped so the map keeps 240.** The paper view stops at 760, or at the canvas less the list pane and 240, whichever is smaller. The cap only bites while the list pane is open; at the smallest window it equals the panel's 480 minimum. The 240 is now the token `size-map-min` (sitting 5, D132). S1 can revisit the cap at sitting 8. Recorded in 07 § Other screens (the shell grid). Refines D121.

### Design sitting 5 (2026-12-06)
- ✅ D128 **The UI icon set (A1).** Nikos decided on 2026-12-06 to have a set of BioVault's own, from three sheets and two rounds of review.
  - **Made up of:** the identity icons drawn for BioVault, and the rest picked one by one by Nikos from Tabler (MIT), Lucide (ISC) and Phosphor (MIT, retraced as strokes): 60 icons in all.
  - **Nikos's own asks:**
    - Collapse sidebar: Phosphor's sidebar, squarer;
    - More: two lines;
    - Timelapse: a ring of 12 dashes pointing inwards, no clock hands;
    - Back: the left chevron.
  - **Round 2** (three proposals each): Map is the **hub** (one node with five around it); Tidy up is the **neat graph** (three nodes set square, with a twinkle); New sketch is the **squiggle and its dot**, without the dash above.
  - **After the sitting** (Nikos's edits, from a sheet of options):
    - Settings is a **soft six-tooth gear**: one smooth outline with broad, fully rounded teeth and a round hub, in the spirit of Claude's settings icon (drawn for BioVault, not traced). It replaces the sharp six-tooth gear.
    - Send is an **arrow up with a short stem and a wide head**. Nikos asked for something cleaner, such as a chevron up; the chevron already means "collapse a section", so an arrow keeps the meanings apart. It replaces the paper plane.
    - Categories is the **tree drawn in joined lines**: each branch runs straight into its line, with the rows 6 apart.
  - **Style:**
    - a 24 grid with a 1.5 px line, round ends and joins, outlines only;
    - the line is **1.5 px at every size**: each line carries `vector-effect="non-scaling-stroke"`;
    - icons are drawn in `currentColor` and take the colour of the words around them.
  - **The selected sidebar row** takes the neutral `selection` tint; its icon stays an outline and turns `text-primary`. No filled variants.
  - **Empty states:** the icon alone at 48 (`size-icon-empty`) above one line of copy (D105).
  - **Names:** the file name is the key (`tidy-up.svg` is `tidy-up`), in the Design System's Icons group and in `app/src/assets/icons/`. `theme.gen.ts` doesn't change.
  - **The link-type glyphs** are drawn now from the decided link styles (supports, extends, contradicts, same mechanism, related); sitting 10 adjusts them with C18.

  🟡 (my call)
  - **One optical size:** full-size icons were scaled so each fills 18 of the 24 (round ones 19, solid squares 17); small glyphs (chevrons, plus, close, check, minus, more, drag, map options, the link types) keep their drawn size. Nikos asked for the scaling; the keylines are mine.
  - **The accessible name** of every icon-only button is listed in the Icons group's README.
  - The spinner, the empty-state icons (no results, finding, lead, offline) and the identity drawings come from me; Nikos reviewed them on the sheets.

  Licences: Tabler MIT, Lucide ISC (`info` and `circle-alert` from Feather, MIT), Phosphor MIT (4 icons, retraced); all allowed by AGENTS rule 4 (D63). Refines D105; settles AS-9.
- ✅ D129 **Buttons (C1).** Nikos chose on 2026-12-06 from a sheet drawn on the tokens.
  - **Variants:**
    - primary, an `accent` fill, one per view;
    - secondary, outlined in `border-control`;
    - quiet, words only;
    - **Delete, a quiet button in crimson words with the trash icon.** Nikos's pick over my outlined version. Delete moves to Trash and can be undone, so it never gets a red fill.
  - **Dialog footer:** right-aligned, **Cancel first, then the action**. Esc cancels; Enter runs the action.
  - **Send:** a 32 square in `accent`, radius 6, with the arrow up (D128): the same shape as the + button at the other end of Home's row. It appears after you type.

  🟡 (my call, on the sheet as defaults, kept without objection)
  - **Sizes:** M 32 everywhere, dialog buttons too; S 28 in rows, chips and filter bars. `size-control-l` 40 is now the docked search bar only, and its usage note says so.
  - **States:** hover, pressed, focus, disabled and loading, from existing tokens. Delete's pressed state takes `danger-subtle`, so its words keep 4.5:1 on the app ground (`surface-pressed` would give 4.4). Delete never sits on the sidebar.
  - **Loading:** the spinner takes the icon's place and the words stay. It turns once per `duration-spin` (1000 ms, a new token), linear, and stands still under reduced motion.
  - **Icon-only buttons:** quiet 32 with a 20 icon, or 28 with 16; always with a tooltip and an accessible name in the same words.
  - **Toggle buttons** (Layers): when on, the `selection` tint.

  Refines D119, D124.
- ✅ D130 **Text inputs and form rows (C2).** Nikos chose on 2026-12-06:
  - **Fields are outlined on every ground:** `surface-raised` inside a `border-control` hairline. To meet 3:1 everywhere, `border-control` darkens one step, `#958d80` → `#8c8477`: 3.6:1 on raised, 3.3 on the app ground, 3.05 on the sidebar. This settles the item carried from sitting 4.
  - **Help and errors go below the field.** An error replaces the help line, in `error` with the error icon, and says how to fix it.

  🟡 (my call)
  - **The error pattern:**
    - check on leaving a field and on submit, never while a first value is being typed;
    - one sentence that says what to do;
    - `aria-invalid` and `aria-describedby`;
    - on submit, focus moves to the first invalid field;
    - the error clears as soon as the value is valid.
  - **Labels:** above the field in the `button` style; a required field says "required" in words.
  - **The identifier field:** a quiet "Looks like a DOI" line with a check in `success`.
  - **The secret field:** shows 12 dots and the last 4 characters, with Paste and Show/Hide inside.
  - **The search field's two forms:** Home's box and the docked bar, as D102 and D121 set them. Their placeholders are sample wording until S1 and S2 (sitting 8).

  Refines D99, D102, D112.
- ✅ D131 **Selection and filter controls (C3).** Nikos chose on 2026-12-06:
  - **Checked is ink:** checkboxes, radios and switches fill with `text-primary`, never accent; orange stays for actions and focus.
  - **The scope switch is a segmented control**, its chosen half in the `selection` tint. The same control serves the source chips (All · PubMed · Europe PMC · OpenAlex) and the vault's status filter (All · Inbox · Processed). Map | List is dropped, since the vault list is its own pane (D123).
  - **Applied filter chips** are in the neutral `selection` tint with no outline, a count ("Study type · 2") and × to remove; Clear all follows them.

  🟡 (my call)
  - **Sizes:** the switch is 32 × 20 with a 16 knob; checkbox and radio are 16; a chip's × is a 24 hit area; chips stop at 240 wide and end in "…".
  - **Select and multi-select:** an outlined field with a chevron that opens a menu; the multi-select keeps its name and adds the count.
  - **Year range:** two 72-wide fields, From – To.
  - **The vault filter bar at the list pane's 320:**
    - a search row (search and Sort);
    - a filter row: "Filters · 3" opens a 280 popover with Category (and its sub-tree), Status, Study type, Species, Year and Peer-reviewed only; the applied chips wrap after it.
  - **The Find papers filter bar:** sources, Year, Study type, Species and the two switches, wrapping as whole controls. Two rows at the S window, one at M and L. No chips there, since every filter is already visible.

  Refines D122, D123.
- ✅ D132 **Export 1.1.** The Design System's own `tokens.json`, downloaded unchanged on 2026-12-06, with the 60 icons as the system stores them.
  - **Tokens:** 128 in 10 families (48 colours, 10 spacing, 5 radii, 3 opacities, 2 border widths, 27 sizes, 5 shadows, 6 layers, 17 durations, 5 easings), 16 type styles and the same 6 fonts.
  - **Changed since Export 1:**
    - `size-map-min` 240 (D127);
    - `duration-spin` 1000 ms;
    - `border-control` `#8c8477`;
    - the type style `greeting` (D133), and `panel-title` no longer covers the greeting;
    - usage notes on `border-control`, `focus-ring`, `selection`, `text-primary`, `danger`, `danger-subtle` and `size-control-s/m/l`.
  - **Revised after the sitting** with Nikos's edits (D128, D133), before the coding side committed it: same folder, same name.
  - **Generator check:** `npm run theme` on `feat/Phase-1-3` (09790e8) writes `theme.gen.ts` with no errors. Seven lines are added and one is removed: the four `--type-greeting-*` variables, `--size-map-min`, `--duration-spin`, and the new `--border-control`.
  - **Design side:**
    - The Design System has a Components section of 16 cards (static previews on the tokens, with an empty `components/bundle.js` so they render) and an Icons asset group.
    - The design canvas's installed copy is refreshed, and the grid artboards now carry the real icons.

  Refines D101, D125.
- ✅ D133 **The Home greeting is set in the reading face.** Nikos asked on 2026-12-06 (after the sitting) for the greeting in Source Serif 4, and chose the size from three: a new type style **`greeting`**, serif, 24/30, weight 500 (the paper view heading's size). The greeting rotation is unchanged (D102). `panel-title` stays in the sans for panel and dialog titles and no longer covers the greeting. Refines D102, D117.
- ✅ D134 **Panels cover the map; they never rescale it.** Nikos decided on 2026-12-06 (after the sitting). When a side panel opens, only the map's visible area shrinks: the map keeps its zoom, so the panel reduces what you see instead of shrinking the whole map to fit. Opening more panels never makes the map smaller.

  🟡 (my call, the rule carried through)
  - **Nothing moves on screen.** The map is anchored to the window, not to its container. A pane on the right covers the map's right side. When the list pane opens on the left, the camera shifts by the pane's width, so the map doesn't slide sideways.
  - **The same holds for folding the sidebar and resizing the window:** only the visible area changes.
  - **A focused paper stays in view.** If the paper you opened would end up under a panel, the camera pans just enough to show it, without zooming (D33).
  - **Only Frame all, or your own zoom, changes the scale.** Home ↔ Map keeps it too.
  - The grid artboards now show this: at each window size the map has one zoom, framed as if no panel were open, and the panels cover it.

  Refines D33, D102, D121, D127.

### Design sitting 6 (2026-12-06)
- ✅ D135 **The Inbox is a page of its own.** Nikos decided on 2026-12-06, at the start of the sitting, in place of my proposal for where the Inbox list opens.
  - The sidebar's Inbox row opens a page that fills the canvas right of the sidebar, as Find papers does (D122). The map isn't shown there.
  - The main view lists the papers waiting in the Inbox, as paper rows (D139, the Inbox variant).
  - Selecting one opens the paper view on the right, as it opens over the map: you read the paper and write its finding and takeaway there.

  🟡 (my call)
  - The paper view keeps its own sizing (a third of the canvas, 480 to 760, D121). The list then has 512 / 768 / 1072 at the S / M / L windows, and 992 / 1248 / 1632 with no panel open (inside a `space-6` margin). The rows are drawn at these widths (D139).
  - The page's layout (heading, sort, empty state, a maximum width for the list) is S4's at sitting 8.

  Refines D93, D102, D123; follows D122.
- ✅ D136 **The completion moment, away from the map.** Nikos chose on 2026-12-06, from three. Processing from the Inbox page happens away from the map, so D93's moment can't play on the dot there:
  - When the paper becomes processed, **the row's own dot fills**, faint → full, with the map's motion: `map-duration-fill` and `map-easing-enter`, then the swell in `map-duration-settle`. Under reduced motion, `map-duration-fill-reduced` and no swell (D124).
  - **A toast follows:** "Processed · See it on the map". The paper then leaves the Inbox list.
  - **See it on the map** opens the map, brings the dot into view and plays the settle on it once.
  - Processing from the map is unchanged: the moment plays on the dot itself (D93).

  🟡 (my call)
  - "Brings the dot into view" means a pan only, never a zoom (D134).
  - Opening the map later from the sidebar plays the settle once on each paper processed away from it since your last visit, without moving the camera.
  - On the map, no toast link (you're already there). Before step 1.7 there is no map (D111): the toast says "Processed" alone.
  - The toast's look and timing are C15's (sitting 7); the whole sequence is storyboarded with S6 (sitting 13).

  Refines D93, D124.
- ✅ D137 **Evidence label badges (C4).** Nikos chose on 2026-12-06 from a sheet of rows drawn on the tokens:
  - **Outlined:** a `border-subtle` hairline, words in the `badge` style and `text-secondary` (7.8:1). Study type, species and peer review all look alike: no colour per value, no ranking.
  - **Full words everywhere, one wording** in rows and the panel. Nikos's pick over my short forms in rows. At the close, the three longest values took 3–4 lines in rare rows at 320, so Nikos chose shorter phrasing for them: **"Randomized trial", "Human and other", "Not peer-reviewed"**. Every combination now fits 2 lines in a 400 row, and in a 320 row unless it carries a warning (then 3).
  - **Unknown is quieter but present:** `text-tertiary` (5.6:1) with a dashed outline ("Species unknown").
  - **The retraction tiers differ by form, not hue alone:** Retracted and Withdrawn preprint are a `danger` fill with white words (5.9:1) and the error icon; Expression of concern a `caution-subtle` tint with `caution-text` words and the warning icon (5.1:1); Correction issued a `notice` outline with the info icon (7.3:1). This settles "warnings close in lightness" (sitting 4).
  - **The wording:**

    | Label | Values, as shown |
    |---|---|
    | Study type | Randomized trial · Meta-analysis · Systematic review · Clinical trial · Observational study · Case report · Review · Preprint or other · Other study type · Study type unknown |
    | Species | Human · Animal · In vitro · Human and other · Species unknown |
    | Peer review | Peer-reviewed · Not peer-reviewed · Peer review unknown |
    | Retraction | Retracted · Withdrawn preprint · Expression of concern · Correction issued. In rows, none and unknown aren't shown; the panel says "No retraction or correction" or "Retraction status unknown" |
    | Sample size | "n/a" (Phase 1), in the paper view only |

  🟡 (my call)
  - **Sizes:** compact `size-badge` (20) in rows, full `size-badge-l` (24) in the paper view; both new tokens.
  - **An opaque `surface-raised` base,** so a badge reads the same on a hovered or selected row.
  - **The year shows once in a row,** in the metadata line. The year badge is for places with no metadata line (the map's hover card). This changes the brief's compact variant.
  - **One tier per row:** `label_retraction` holds one value, the strongest that applies (docs/03), and it always comes first on the label line. The paper view lists each notice with C15 (sitting 7).
  - **`caution` never carries words or icons** (2.0:1); they take `caution-text`.
  - **Edited by you:** a corrected label carries the `edit` icon (12, `text-tertiary`), named "Edited by you".
  - **The source on hover,** after `duration-hover-delay`: "from PubMed's publication types", or for an edited label, when you changed it and what the source says.
  - **Editing,** in the paper view: hover shows a chevron and a darker outline; click, Enter or Space opens a single-select menu (C3's Select) of the label's values with the current one checked. Once a label is edited, the last item is **Back to <source>'s value**.
  - The filter menus use the same wording (the Select card now says "Randomized trial" and "Observational study").

  Refines D131 (filter chips stay tinted, labels outlined); settles the sitting-4 item "warnings close in lightness" for C4.
- ✅ D138 **Status and meta tags (C5).** Nikos chose on 2026-12-06:
  - **The Inbox / processed mark is the map's dot,** at `size-status-dot` (10, new): the muted fill with a 1.2 outline for the Inbox, solid `map-paper` once processed, and the map's faint retracted ring around a retracted or withdrawn paper (D107). It is an image named "Inbox" or "Processed".
  - **Category chips are outlined,** the name only (D94), never tinted like an applied filter. A sub-category's chip is one step smaller: 20 in the `caption` size against the parent's 24 in the `metadata` size (Q-8).
  - **Counts are the bare number** in `text-tertiary`, as the sidebar has it now: no pill, no accent (principle 6).

  🟡 (my call)
  - **Category chips:** at most 200 wide, then "…"; hover darkens the outline and words and shows the full path ("Neuroscience › Neuroplasticity › BDNF"); removable chips (C9) end in a 24 × named "Remove category: <name>"; a click opens the category in the vault list pane.
  - **In vault · processed / Inbox:** an outlined badge with an 8 dot, on search results you already have.
  - **Details unverified:** an outlined badge with the info icon, on papers entered by hand until a lookup confirms them.
  - **Saved:** the check and "Saved" in `success` (4.7:1 or more, even on a selected row); it fades after `duration-toast`.
  - **Sources:** plain words in the `caption` style, joined by " · ", never boxed.
  - **Look-alike:** the `copy` icon and "May be the same as **<first author year>**", with the reason, in the `metadata` style.
  - **Trial number:** an outlined 24 chip, the number in the identifier face, with `open-external` (ClinicalTrials.gov).
  - **Truncation:** badges and tags never truncate (their words are short); the look-alike line wraps; category chips truncate at 200.

  Refines D94, D107.
- ✅ D139 **The paper row (C6).** Nikos chose on 2026-12-06:
  - **Status first, labels on their own line:** the dot leads, level with the title's first line; the title (`paper-title-row`, 2 lines at most, then "…"); authors (the first 3, then "et al.") · journal · year in `metadata`; the labels on their own line; then the variant's lines in `caption`.
  - **Actions:** Save stays visible on search results; everything else (Process, More, Restore, Link) appears on hover, focus and the selected row.
  - **Rows are printed on the list:** `border-subtle` hairlines between them, no cards (D120).

  🟡 (my call)
  - **Actions sit beside the title only,** so the metadata, labels and variant lines use the row's full width. Hidden actions keep their place, so nothing reflows on hover. (Fixed at the close: the first build kept a strip empty down the whole row.)
  - **States:** hover `surface-hover`; selected (open in the paper view) the `selection` tint, full width, with `caption` lines stepping up to `text-secondary` (`text-tertiary` is 4.3–4.5:1 on the tint); focus the ring drawn inside the row; loading a still skeleton in `surface-pressed`, no shimmer (C15 adopts it at sitting 7); retracted and unverified put their badge first; saving shows the spinner in Save, which keeps its width. No accent-coloured text in rows (4.1–4.3:1 on the tint).
  - **Variants:** search result (in-vault tag, look-alike line); Inbox item ("Saved 3 Dec 2026 · found via …"); vault item (category chips, counts of findings and links, and in vault search the matched field with a snippet); Trash item (a type badge, "Deleted … · N days left"); related suggestion (Link, Not related; C12 composes it at sitting 14).
  - **Trash rows,** one layout for every kind (paper, finding, link, lead, category): a type badge above the item's own text, its leading mark (the dot, or the finding, link-type, lead or categories icon), then the deletion date and the days left of 30 (D53); Restore on hover, focus and selection.
  - **Interaction:** the list is a `listbox`, each row an `option` named by its title; click or Enter opens the paper view; ↑ ↓ move the selection; actions are buttons reachable with Tab.
  - **Widths:** drawn at 320, 400, 432, 512, 768 and 992; wider pages only lengthen the title line. A page maximum width for lists is S2's and S4's (sitting 8).

  Refines D120, D123, D53.

### Design sitting 7 (2026-12-07)
- ✅ D140 **The shell's parts (C7).** Nikos chose on 2026-12-07 from a sheet drawn on the tokens:
  - **The paper view's actions live in its header:** one sticky row at the top, with the paper's verbs on the left (Process for an Inbox paper, Save for a preview, then Read) and More and Close at the right edge. Everything below scrolls; the header gains a `border-subtle` hairline once content passes under it.
  - **Section headers** (Findings, Links, Categories, Attachments, Abstract): the chevron first, the label in the `section-header` style (capitals), the count as a bare number (D138). The whole row is the toggle.
  - **Resizing is the panel's edge itself:** at rest only its hairline; on hover a 2 line in `border-control`, `text-secondary` while dragging. No grip.

  🟡 (my call)
  - **Paper view header:** 48 high; one primary at most (a processed paper has none); Read says which copy it opens ("Read free copy" or "Read at publisher"); More holds Refresh details, Copy DOI, Link to… and Delete; Close has the tooltip "Close the paper view · Esc". Opening a paper moves focus to its title; closing returns it to what opened it.
  - **List pane header** (in place of the brief's "left panel container", gone since D123): the title in `panel-title`, a bare count, Close at the right. Opening a category from Categories adds a back link ("‹ Categories") above the title.
  - **Page header,** shared by the Find papers page (D122) and the Inbox page (D135): the title, a bare count, the page's actions at the right (Inbox: Sort and + Lead; Find papers: Open in Google Scholar); pages have a `space-6` margin.
  - **Sidebar rail:** the Inbox count stays visible when the sidebar is folded, as a bare number at the icon's corner (F-04); each icon has a tooltip with its label.
  - **Sections** fold in `duration-fast`; whether a kind of section is folded is remembered on the device. An action (Add finding) sits outside the toggle.
  - **Resize handle:** a new token, `size-resize-hit` (8), the hit area centred on the edge; focusable as a `separator`; ← → move it 16 (with Shift 64), Home and End go to the limits, a double-click restores the default share.
  - **Tab order** goes sidebar → list pane → main area → paper view → a toast's action; **F6** and Shift F6 jump between those regions. **Esc** closes the topmost thing first: tooltip, menu or popover, dialog, then focus mode, then the paper view, then the list pane.
  - The Legend button stays as drawn; its panel is C20's (sitting 11).
  - The canvas's grid artboards (Map at L, M and S; both panes at S) are rebuilt from these parts.

  Refines D102, D121, D123, D127, D128, D135, D138.
- ✅ D141 **Feedback (C15).** Nikos chose on 2026-12-07:
  - **Toasts are paper, bottom centre.** Nikos's pick over my ink toast: `surface-raised`, a hairline, `shadow-popover`. Over the map they sit above the docked bar, centred on what's visible; on a page, at its foot.
  - **The retraction banner is a solid crimson band** (`danger`, white words, 5.9:1) under the paper view's header, as loud as the Retracted badge.
  - **Each source chip shows its own progress:** a spinner while the source searches, its count when it answers, a warning mark if it fails. No separate "2 of 3 sources" line.
  - **Empty states take two forms:** centred with the 48 icon on pages and the map; compact, a 20 icon beside the words, in the list pane and the paper view's sections.

  🟡 (my call)
  - **Toast:** one at a time, up to `size-toast` (360) wide; leaves after `duration-toast`, held while hovered or focused; at most one action, an S text button in `accent-text`; a leading icon only for success (`check`), warning and failure. `role="status"`; Undo also answers to Ctrl Z while the toast is up. D136's "Processed · See it on the map" uses it.
  - **Notices** sit in place, and loudness goes by form, as the evidence tiers do (D137): an outline for info (`border-subtle`, with `info`) and success (`success`); a tint for warning (`caution-subtle`) and danger (`danger-subtle`); solid only for the retraction banner. Words stay `text-primary`. No new colour tokens.
  - **The copy pattern** (brief §9): what failed, what still works, what to do. A source failure names the source and says which results are shown: "Europe PMC didn't respond. Results from PubMed and OpenAlex are below. Retry". Notices stay while they're true, with no ×.
  - **The banner** says who and when from the source ("The Lancet retracted this paper on 6 Feb 2010.") with "Read the notice"; without a date or notice it says what's known, and points to a published version when there is one. When the core keeps the notices, a Notices section lists them, strongest first (a parked coding-side question). Expression of concern and Correction issued take a quieter inline notice in the same place. The banner is a region named "Retraction", not an alert.
  - **Progress:** a polite live region says "2 of 3 sources answered"; three to five still skeleton rows until the first source answers; Load more shows the spinner.
  - **Error blocks** take the empty state's two forms, with the `error` icon in `danger` (or `offline`), Retry first, then a way around it (Open in Google Scholar).
  - Usage notes rewritten on `surface-raised`, `accent-text`, `danger`, `danger-subtle`, `caution-subtle`, `success`, `info`, `size-popover`, `size-toast` and `duration-toast`.

  Refines D105, D124, D131, D136, D137.
- ✅ D142 **Overlays (C16).** Nikos chose on 2026-12-07:
  - **Tooltips are paper.** Nikos's pick over my ink tooltip: `surface-raised`, a hairline, `shadow-popover`, one line of `caption` words. Small and with nothing to click, so they don't read as menus.
  - **Dialogs have no ×:** Cancel and Esc close them.
  - **Keycaps show in tooltips and in menus.**
  - **An action that can't be undone gets the one crimson-filled button, with its icon** (e.g. "Empty Trash" with the trash icon). Nikos added: **Cancel stays the plain quiet button,** no outline, as in the Buttons card. Cancel holds the focus when the dialog opens; like every button, it shows the focus ring to keyboard users only (D129).

  🟡 (my call)
  - **Dialog:** `size-dialog` (480), or `size-dialog-l` (640) for a comparison, a form or a list; title in `panel-title`; footer Cancel first, then the action (D129); a dialog that only informs has Close in Cancel's place. Long content scrolls between hairlines while the title and buttons stay. Focus starts on the safest choice, is trapped inside, and returns to the opener.
  - **"Is this the same paper?"** shows the two records side by side (fixture data: Ferracioli-Oda 2013 from PubMed and OpenAlex) and marks only what really differs; fields that match once case, punctuation, initials and date precision are set aside get a ✓. Footer: Cancel · "Different: save it" · "Same paper: join".
  - **Menu:** the Select menu's surface; items 32 high with a 16 icon; a keycap, a submenu chevron or a check at the end; Delete last, after a separator, in crimson. The keyboard's active item shows the focus ring inside it, because `surface-hover` alone is too faint to see. Context menus open on right-click or Shift F10.
  - **Popover:** 280 wide, no ×; with controls it's a non-modal dialog and keeps focus inside; a card that only shows (the map's hover card) never takes focus.
  - **Tooltip:** after 400 ms on hover, at once on keyboard focus; wraps at 280, two lines at most; below its control, above near the bottom edge. An icon button's tooltip repeats its `aria-label`, so it's hidden from screen readers.
  - **Keycap:** the `keycap` style in a `border-control` outline with a 2 bottom edge; Windows names (Ctrl, Shift, Esc).
  - The map options menu and the + menu are drawn as samples; the map menu's items and order are C20's (sitting 11).

  Refines D107, D129, D131.
- ✅ D143 **Export 2.** The Design System's own `tokens.json`, downloaded unchanged on 2026-12-07.
  - **Tokens:** 132 in 10 families (48 colours, 10 spacing, 5 radii, 3 opacities, 2 border widths, 31 sizes, 5 shadows, 6 layers, 17 durations, 5 easings), the same 16 type styles and 6 fonts; the 60 icons are unchanged.
  - **New since Export 1.1:** `size-badge` 20, `size-badge-l` 24, `size-status-dot` 10 (sitting 6) and `size-resize-hit` 8 (sitting 7). No value changed. Usage notes rewritten on 13 tokens.
  - **Generator check:** the generator on `feat/Phase-1-3` (b772c06) writes `theme.gen.ts` with no errors; four lines are added, one per new size, and nothing else changes.
  - **Design side:** the canvas's installed copy is refreshed (its `tokens.json` and `tokens.css`).

  Refines D101, D109, D132.

### After the sitting (2026-12-07)
- ✅ D144 **The design follows what the core keeps.** The coding side reported what the core stores (2026-12-07), and Nikos chose from a sheet:
  - **Retraction details: the label only, in Phase 1.** The core keeps a paper's strongest retraction label, with no date, link or source. The banner says "A source BioVault checks lists this paper as retracted" (or "this preprint as withdrawn") and links to the publisher's page, from the DOI; without a DOI, the paper's PubMed or Europe PMC page; with neither, no link. There's no Notices section. Keeping each notice (kind, date, link, source) moves to Phase 3's retraction alerts (F-32), which re-query Crossref and PubMed anyway.
  - **Labels you correct: the core keeps your value beside the sources'.** Per label: your value (empty unless you set one) and when you set it. The sources' value stays computed, and the label shows yours when there is one. This gives "Edited by you" and "Back to the sources' value", and Refresh details keeps your correction. It's a core change for 1.3, and it settles the docs/10 question on how corrected labels are stored.

  🟡 (my call)
  - **The hover** on a label you haven't edited gives one line per kind of label, the same on every paper, because the core doesn't record which source set a label: study type "from the publication types the sources list; the strongest design wins"; species "from the MeSH check tags (Humans, Animals) and cell-culture terms"; peer review "from whether the sources list it as a preprint"; retraction "from the notices PubMed, Europe PMC and Crossref report". On an edited label it says when you changed it and what the sources say.
  - "Back to <source>'s value" becomes **"Back to the sources' value"**.
  - **Duplicate detection** gives a verdict only, and "likely" always means the same thing: the same title once case and punctuation are set aside, the same first author, years at most one apart, and no identifier on both records. So the look-alike line's reason is always that one: "same title, first author and year, and no identifier to tell them apart". "Same title, different DOI" can't happen: the core treats that pair as two papers.
  - **The comparison dialog** appears only for "likely". Its sample is now a paper entered by hand against PubMed's record for Ferracioli-Oda 2013. The earlier pair shared a DOI, so the core would have joined it without asking. An identifier only one record has shows "—".
  - **The quieter notices** read "A source lists an expression of concern for this paper" / "a correction to this paper", with the same link to the publisher's page.
  - Sitting 6's cards now draw their tooltips in paper, as D142 set.

  Refines D137, D138, D141, D142.

### Design sitting 8 (2026-12-07)
- ✅ D145 **The shell (S1).** Nikos chose on 2026-12-07 from sheets drawn on the tokens:
  - **The selected row keeps the tint and the 600 label, with a darker tint.** `selection` becomes solid **#d1cbbd** (it was `border-subtle` at 60%): 1.20:1 from a hovered row on the sidebar (was 1.03:1), 1.30:1 in lists (was 1.08:1). It changes the token, so selected list rows, the scope switch's chosen part and applied filter chips follow.
  - **The focus ring stays `accent`.** Rows draw it 2 inside themselves, and on the new tint that is 2.88:1, under the 3:1 a focus indicator needs (WCAG 2.2, 1.4.11). Nikos kept it over a darker ring (`accent-pressed`, 3.78:1). Recorded as a known exception.
  - **"Saved" on a selected row steps up to `text-primary`;** its check stays `success` (3.9:1 on the tint, enough for an icon), as captions already step up there.
  - **Offline shows as a small notice card in the sidebar's foot:** "You're offline · Your vault works. Searching waits for the internet." Folded: the `offline` icon above Settings, its tooltip saying the same.
  - **Placeholders:** "Search your vault" (Home in My vault, and the docked bar) · "Search PubMed, Europe PMC and OpenAlex" (Find papers).
  - **The Home greeting is bigger and closer to the box** (Nikos, after the sitting, with Claude's home screen as the reference): the `greeting` style becomes 40/48 regular (it was 24/30 medium), `space-6` (24) above the box (it was 40). The box and the stats line stay where they were, so the Home ↔ Map move doesn't change. `space-10` loses its only use.

  🟡 (my call)
  - **Before step 1.7** (D111): Home's box on the plain dotted ground, no blur, nothing to click through to, and no Map row. D136's toast says "Processed" with no map link.
  - **First launch** (an empty vault): general prompts only (no name before 1.8); the stats line reads "Your vault is empty. Find papers, or paste a DOI with +."; the Inbox count shows 0. After 1.7 the empty map is the dotted ground behind Home.
  - **The Inbox count shows 0 too,** on the row and the rail (F-04: visible at all times).
  - **The offline card** appears when the connection drops and leaves by itself when it's back, with no toast; `role="status"`, announced once. A search waiting on Find papers runs again by itself when the connection returns.
  - **Home ↔ Map** (F8): one move in `duration-slow` (360) with `easing-enter`. The blurred snapshot cross-fades into the live map (blur 6 → 0, opacity 0.6 → 1; drawn once, never re-blurred per frame); the box glides and shrinks to the docked bar (720 × 116 → 600 × 40, `radius-xl` → `radius-l`); the heading and stats line fade in the first 40%; the map controls and the Legend fade in over the last half; focus stays in the field. The Home row plays it backwards; the map keeps its zoom and position. Reduced motion: a cross-fade in `duration-reduced` (120).
  - **Focus order:** Home: the search field takes focus on arrival, then +, the scope switch (one stop, ← → choose), Send once there's text. Map: map options, Legend, the docked bar; the map itself becomes a stop with its keyboard model (sitting 10). The paper view: its title first (D140), then its header's actions, More, Close, then the sections.
  - The selected-row fix and the offline card are in the Design System (Sidebar, the README); the L states, the storyboard and the focus order are on the canvas, page "S1 · Shell".

  Refines D102, D111, D121, D128, D129, D140.
- ✅ D146 **Find papers (S2).** Nikos chose on 2026-12-07:
  - **The page's content is held to 1248 and centred:** a new size token, `size-page-max` (1248), the width where the filter bar fits one row. Only L gets margins; at M it's exactly the room there is; at S the column is 992.
  - **A result opens in the paper view beside the list,** as on the Inbox page (D135); ↑ ↓ move the selection and the preview follows.
  - **Before a query, your recent searches as a list** at the top of the column, with the tip as one line under it. Before your first search, the centred tip alone.

  🟡 (my call)
  - **Recent searches:** the last 8, newest first, kept on this device only (not synced). Each row shows how many results it found and when; × removes one (on hover and focus); Clear removes all; Settings gets "Clear search history". Choosing one fills the box and runs it with the filters cleared.
  - **The page opens with focus in its search box;** `/` from anywhere does the same.
  - **Streaming, specified** (the brief's rule: nothing moves under the pointer or the focus):
    - the list keeps the order rows arrived in: the first source to answer fills it in its own ranking, later sources' new papers join the end;
    - a later copy of a listed paper (the core's "same") merges into that row in place; a row on screen waits to grow until it's out of view or the pointer leaves it;
    - the source chips count up; a status line says what's still searching, announced when the search starts and ends;
    - focus, the selection and an open preview stay put; filters apply to everything loaded;
    - Load more asks each source for its next 25; a failed source can be retried alone;
    - each source gets a time limit before its chip turns to the warning (10 s drawn; the coding side sets it); new rows enter with `duration-base` and `duration-stagger`, at once under reduced motion.
  - **States:** pending (skeleton rows, every chip spinning); partial ("25 so far · still searching Europe PMC and OpenAlex"); one source failed (its chip warns; a warning notice names it, Retry asks it alone); all failed (the error block, Retry, Google Scholar); offline (the offline block; the search waits); no results (with Google Scholar); filtered to zero ("No results match your filters", Clear filters).
  - **Rows:** a paper you have shows its dot, the in-vault tag and **Open instead of Save**; a "likely" match shows the look-alike line with Compare, and Save on it opens the comparison (D142, D144); Saving keeps the row still; Saved shows "Saved" with the check.
  - **The paper view on a page** sits beside the list (no shadow, nothing covered) at a third of the canvas, like over the map. Under 400 wide, the filter bar's source switch becomes a Select ("All sources · 67") with the same choices and counts.
  - The cards: PageLayout and RecentSearches (new), FindPapersFilterBar, EmptyState and PaperRow (updated). The screens: canvas page "S2 · Find papers".

  Refines D99, D122, D135, D138, D141, D142, D144.
- ✅ D147 **Adding by identifier and by hand (S3).** Nikos chose on 2026-12-07:
  - **Paste DOI is a popover under Home's + button.**
  - **A paper found by its identifier opens on the Inbox page,** at the top, selected and open, with the toast "Saved to the Inbox · Undo".
  - **The manual form is the paper view in an edit mode,** on the Inbox page, beside a "New paper" draft row that is selected, so the paper view still shows the selected row. Save turns the draft into the paper; Cancel removes it.

  🟡 (my call)
  - **The popover:** 360 wide (a DOI doesn't fit 280), with one IdentifierField ("DOI, PMID or PMCID") and Add to Inbox, disabled until something is recognised. It recognises a DOI, a doi.org link, a PMID, a PMCID, and PubMed, Europe PMC, OpenAlex or publisher links with a DOI in them. Enter adds; Esc closes and returns focus to +.
  - **The search box** recognises the same in either scope; a hint under it says "Looks like a DOI · Enter adds it to the Inbox", and Enter adds instead of searching.
  - **States:** not an identifier (the field's error: "That isn't a DOI, PMID, PMCID or URL. To search for papers, use the search box."); resolving ("Adding…", and where it's looking); **already in your vault** (that paper opens where you are, with the toast "Already in your vault"); **likely the same** as one you have (the comparison); **not found** ("No source has this DOI. Check it, or add the paper by hand.", with Add by hand and Try again); **offline** (Add waits; Add by hand still works).
  - **The form's fields are final:** Title (required), Authors ("Surname and initials, separated by commas"), Journal, Year, DOI, URL, Abstract. A DOI that wasn't found is filled in; a PMID or PMCID no source has is kept as the paper's identifier, shown above the fields.
  - **Validation on Save:** an error under each field, a danger notice above the form saying how many need a look, focus to the first. Title can't be empty; Year is four digits; a DOI starts "10." and has a "/"; a URL starts http(s). Errors clear as you type.
  - **Leaving the form** (Cancel, Esc, ×, or leaving the page) with anything typed asks "Discard this paper?", with Cancel and the crimson Discard (D142).
  - **Saved:** the paper is "Details unverified" (D138) with unknown labels until a lookup confirms it; the toast offers Undo.
  - The cards: PasteDoiPopover and NewPaperForm (new), PaperRow (the draft row). The screens: canvas page "S3 · Add by identifier".

  Refines D102, D138, D142, D144.
- ✅ D148 **The Inbox page (S4).** Nikos chose on 2026-12-07:
  - **Two empty states.** Before your first save: "Nothing waiting yet · Papers you save from Find papers, or add by their DOI, wait here until you process them." All processed: "Inbox zero · Every paper you've saved is processed. New saves will wait here." Both offer Find papers.
  - **The paper view drags as on the map, with the list keeping 320** where the map kept 240 (D127's rule). At S that stops it at 672; at M and L its own 760 comes first.

  🟡 (my call)
  - **The column** follows Find papers: at most `size-page-max`, centred.
  - **Order:** newest first by when a paper entered the Inbox, so a paper that comes back goes to the top. Sort also offers Oldest first and Year.
  - **Leaving once processed:** the row's dot fills (D136) and the count drops at once; the row stays, "Processed just now", with More only, while it's selected, so the paper view never shows a paper the list has lost. When the selection moves on or you leave the page, it folds (height and opacity to 0 in `duration-base-exit`, `easing-exit`) and the rows below slide up; at once under reduced motion.
  - **Coming back:** a paper that loses its takeaway or its last category returns to the top, faint, with "Back in the Inbox · <why>" in `text-secondary`. The notice where you removed it says the same (S6, sitting 13).
  - **128 papers:** the list draws only what's on screen; ↑ ↓, Home, End, Page Up and Page Down move the selection.
  - **+ Lead** (D140) is drawn in the header and hidden until leads exist (step 1.5).
  - **The count** stays in the sidebar on every page, 0 included (F-04).
  - The screens: canvas page "S4 · Inbox".

  Refines D127, D135, D136, D138, D140.

### After design sitting 8 (2026-12-08), sent with sitting 9
- ✅ D149 **The design follows the core again: the Inbox's order, bare digits, Undo after a save, the URL.** The coding side committed D145–D148 and answered sitting 8's two questions: the core keeps only `created_at` (the first save) and records neither when a paper went back to the Inbox nor why; status is never written by an op, and deriving it from findings and categories is step 1.4. Its agent flagged five things. Nikos chose from a sheet on 2026-12-08:
  - **One field in 1.4, `inbox_since`:** set at the first save and set again when a paper goes back. The Inbox sorts by it, so a returning paper comes to the top. In 1.3 nothing can go back, so the Inbox sorts by `created_at`, which is the same thing until then.
  - **The reason isn't stored.** A returning paper's row says what it lacks now, read from the paper itself: "Back in the Inbox · needs a category", "· needs a takeaway", or "· needs a takeaway and a category". ("Back" is known from `inbox_since` being later than `created_at`.)
  - **Bare digits in the search box search.** "PMID 23691095", or a PubMed or Europe PMC link, counts as a PMID and Enter adds it. For 5 to 8 bare digits (a PMID's length; a year has 4) a quiet line under the box offers "Add PMID … instead", a text button; Enter still searches. Paste DOI, which takes only identifiers, keeps bare digits as a PMID.
  - **Undo after "Saved to the Inbox" moves the paper to Trash,** as any delete does; the core can't take a save back, and erasing it outright would change the sync rules. A second toast, "Moved to Trash · Undo", restores it.
  - **The paper gets a URL:** the core adds `url` in the same migration as the label corrections (D144). The manual form's URL field goes there; Read opens it when there's no free copy and no DOI.

  🟡 (the coding side's fix, and one point for sitting 9)
  - **Typed author names** ("Ferracioli-Oda E", as the form asks) are stored in the sources' order ("E Ferracioli-Oda"), so the core's first-author match reads the surname. Nothing changes on screen: the form still asks for "Surname and initials", and rows still show "Ferracioli-Oda E".
  - **A hand-entered paper with no identifier can't be confirmed by a lookup,** because lookups need one. D147's "Details unverified until a lookup confirms it" holds only with a DOI or PMID; without one, the paper is confirmed by joining it with a source's record (the comparison, when a search finds it) or by adding an identifier. Sitting 9 (S5) draws how.
  - The Design System (PasteDoiPopover, NewPaperForm, PaperRow, the README) and the canvas (S3's states, the found paper, the Inbox's 128 papers and coming back) follow.

  Refines D144, D147, D148.

### Design sitting 9 (2026-12-08)
- ✅ D150 **The paper view's contents in 1.3 (S5).** Nikos chose on 2026-12-08 from a sheet drawn on the Design System with real papers (the European Insomnia Guideline 2023 with 45 authors, the Cochrane dementia review with 15 trial numbers and a 5,946-character abstract, Ferracioli-Oda 2013 with all four identifiers, Wakefield 1998 with no free copy):
  - **Authors:** up to 5 show in full. From 6: the first three, " … ", the last author, and the count as a link ("45 authors"), which opens every name in place, ending with "Show fewer". Names aren't links. Rows keep "the first three, et al." (D139).
  - **Identifiers keep S1's mono line, and each one copies** (Nikos's follow-up, the same day): "doi:… · PMID … · PMC… · OpenAlex …", all four the paper has, in the `identifier` style, `text-secondary`; with all four it wraps, only between identifiers. Each identifier is a button: hover tints it with `surface-hover` (pressed `surface-pressed`), a click copies the bare value with the toast "Copied the DOI". No tooltip.
  - **The abstract shows whole.** A structured abstract's labels are small headings (the `button` style, sans 600 14/20) above their parts, in sentence case.
  - **Trial numbers:** up to three chips under the labels, then "and 12 more", which opens the rest in place. Each opens the trial on ClinicalTrials.gov.
  - **Details arriving after a save:** one quiet caption line under the state line, with the small spinner, names the sources still answering ("Looking up details in Europe PMC, OpenAlex and Unpaywall…"); an empty section says what it waits for ("Looking for an abstract…"). Fields fill in where they belong and nothing above the reader moves; the line goes when the last source answers.
  - **A paper entered by hand:** an info notice under the header says why it's unverified, with **Edit details** and the way out: **Add a DOI or PMID** when it has none (it opens Paste DOI's popover for this paper), **Look it up again** when it has one. This settles D149's open point.
  - **More:** Refresh details · Copy DOI · Open in › (PubMed, Europe PMC, OpenAlex, the publisher's page: only the sites that have the paper) · Delete. A hand-entered paper: Edit details · Look it up again · Delete. Link to… joins with links (step 1.5).
  - **No free copy:** Read says "Read at publisher", and a caption line under the identifiers says "No free copy found · Unpaywall, checked <date>". No tooltip on the button (Nikos).

  🟡 (my call)
  - **Order, top to bottom:** notices (under the header, loudest first, D137) · the state line · title · authors · journal and year (their own line) · identifiers · labels · trial numbers · Abstract. Findings, links, attachments and categories join at sitting 13 (steps 1.4–1.5), with the processed state and the rest of S5's worst case (6 findings, 12 links).
  - **The header in 1.3:** Read, then More and Close. Process is designed and hidden until 1.4, when it comes first again. A search result has Save first (D140).
  - **Read says where it goes:** "Read free copy" (Unpaywall found one), "Read at publisher" (a DOI), "Open link" (a hand-entered paper's `url`, D149), or no button. It appears once Unpaywall has answered, so its words never change under the pointer.
  - **No contact email:** Unpaywall can't be asked, so the line under the identifiers says "Free copies need a contact email · Sources and keys", the link opening step 1.3's form (D151).
  - **Refresh details:** the same quiet line ("Refreshing details from PubMed, Europe PMC, OpenAlex and Unpaywall…"). A source that fails leaves a warning notice under the header naming it ("Couldn't reach OpenAlex. The other details are up to date.") with Retry; what arrived is kept, and so are your corrected labels (D144). All failing: "Couldn't reach the sources. Nothing changed."
  - **A hand-entered paper:** Edit details turns the paper view into the manual form (D147), filled in. A lookup that finds the paper joins the records (D144): the notice and the "Details unverified" tag go.
  - **Delete from the paper view:** the paper goes to Trash, the paper view closes and focus moves to the next row; "Moved to Trash · Undo" brings it back, opened again.
  - **A corrected label's tooltip:** "You changed this on <date>. The sources say <their value>."
  - **Each identifier's hover box** is 4 wider than its text on each side, with `radius-s`; the line is pulled 4 to the left so its text lines up with the title. A Tab stop each (the " · " isn't); focus draws the ring around the same box. "doi:", "PMID " and "OpenAlex " are labels on screen only.
  - **No new tokens:** the contents use existing styles (`metadata`, `identifier`, `caption`, `button`, `abstract`) and sizes (`size-badge-l` for the trial chips).
  - The Design System has a new card, **PaperViewContent** (group "Shell parts"), and updated PaperViewFrame and Menu READMEs and a README section; the screens are on the canvas page "S5 · Paper view (1.3)" (L, S, the worst cases, every state).

  Refines D108, D139, D140, D141, D144, D147, D149.
- ✅ D151 **Step 1.3's temporary form for the email and API keys.** Nikos accepted the form's shape when the sitting began and chose on 2026-12-08 where its values live (10's open question for 1.3):
  - **Stored on the device:** the contact email and the keys go in the device-local `local` table in 1.3 (10's proposal). At 1.8 the email moves to the synced settings; the keys stay on the device. A changed value opens the core's `Sources` again (its `Config` is fixed when it opens).

  🟡 (my calls, accepted at the start)
  - **A Dialog of FormRows** (C2, C16), "Before you search", opens at launch while the contact email or the OpenAlex key is missing; focus starts in the first empty field. Fields: Contact email (required; "Sent only to NCBI, Crossref and Unpaywall, which ask for it."), OpenAlex API key (required; "Free from openalex.org (Get a key). Without it, OpenAlex results are limited."), NCBI API key (optional; "Raises PubMed's limit from 3 to 10 requests a second."). Buttons: Later, Save.
  - **Save needs a valid email** (FormRow's error pattern, D130). Without an OpenAlex key Save still works, with a caution line under the field; the dialog comes back at the next launch until the key is set.
  - **Later** closes it for this run. Find papers still works: PubMed and Europe PMC answer, OpenAlex shares a small budget, and Read finds no free copies without an email.
  - **Until Settings exist** (S11, sitting 16), the sidebar's gear opens the same form as "Sources and keys", filled in, keys masked (Cancel, Save). Saved: "Saved. Searches use your email and keys from now on."
  - On the canvas page "S5 · Paper view (1.3)": at launch, the errors, no key, from the gear, the keyboard.

  Refines D92.
- 🟡 D152 **Export 3, and G1 ready for CP-1.**
  - **Export 3** is the Design System's own `tokens.json`, downloaded unchanged (SHA-256 `68ad592d…7dafd`): 133 tokens, carrying sitting 8's changes (`selection` #d1cbbd, `size-page-max` 1248, the `greeting` style 40/48/400) and their usage notes. Sitting 9 added none; fonts and icons are unchanged. On a fresh clone of `feat/Phase-1-3` (1ca44a9) the generator writes `theme.gen.ts` with no errors and its tests pass (9 of 9): four lines change and `--size-page-max` is added.
  - **G1:** with S5's 1.3 parts and the temporary form drawn, 1.3's design set is complete (`G1-checklist.md`). CP-1 confirms it with Nikos, together with brief r4; development restarts 1.3 after it.

  Refines D101, D109, D143.

### After design sitting 9 (2026-12-08)
- ✅ D153 **The paper view follows the core: labelled parts, Unpaywall's date, the details line, Read without a DOI.** The coding side committed D149–D152 and Export 3, and settled sitting 9's two questions with the proposals:
  - **An abstract's labelled parts:** the core keeps a list of `{label?, text}` parts beside the full text: PubMed's `Label` attribute, Europe PMC's `<h4>` headings, Crossref's section titles. The full text stays as it is, so search, trial numbers and SPECTER2 don't change. When records are combined, the parts and the text always come from the same source's record. The Europe PMC fixtures already hold `<h4>` headings to test against.
  - **When Unpaywall was last asked:** a synced paper field, `oa_checked_at` (Unix milliseconds; not the clock the sync uses for edits), written whenever Unpaywall answers on a save or refresh, whether or not it finds a copy; left as it was when Unpaywall fails or isn't asked; a cached answer is dated when it was fetched, so the line never claims a check that didn't happen.

  It also flagged three things for CP-1 or sitting 10. Nikos chose from a sheet on 2026-12-08 (all recommended):
  - **The details line names whoever is being asked now.** `Sources::details` answers once at the end, so 1.3 adds per-source updates; and lookups chain (a DOI found by PubMed brings in Crossref and Unpaywall; a PMID found by another source brings in PubMed). So a source joins the line when its lookup starts and leaves when it answers. It stays one caption line; screen readers hear it once when it appears and once when it goes.
  - **No DOI, no line.** Unpaywall works only from a DOI, so a paper without one never gets a "checked" date; nothing shows under its identifiers.
  - **No DOI but a PMCID: "Read free copy" opens PubMed Central** (my proposal). With a DOI, Unpaywall still decides. A small core change: Read's address from the PMCID.
  - **Unpaywall failing on the first save** (the coding side's proposal): Read appears when the lookup ends, as "Read at publisher", and the warning notice names Unpaywall: "Couldn't reach Unpaywall, so free copies weren't checked. The other details are up to date.", with Retry. No "checked" line, since no check happened. A Retry that finds a free copy turns Read into "Read free copy": you asked, so the change is expected.

  🟡 (my call)
  - **Read appears once Unpaywall has answered, or when the lookup ends** if Unpaywall failed or couldn't be asked (no DOI, no email). D150's rule otherwise stands.
  - The Design System (PaperViewContent, the README) and the canvas (four more states on "S5 · The paper view's other states"; the just-saved board's note) follow.

  Refines D150.

### Post-Sitting 9 audit (2026-12-08)
- ✅ D154 **Text and focus on tints (A11Y-1, A11Y-2).** Nikos accepted both on 2026-12-08.
  - **One rule for every tint:** on `selection` and on hover tints, `text-tertiary` steps up to `text-secondary` (4.93:1 on selection, 5.94 on sidebar + hover) and `accent-text` steps up to `text-primary` with an underline (10.6:1). This covers the chosen segment's count ("All 67"), Compare on a selected look-alike row, and the sidebar's counts on hover. PaperRow's caption lines already did this (D145).
  - **The ring inside a selected row:** a control's focus ring inside a selected row gets a 2 px `surface-raised` gap between the ring and the control, so the ring sits on the raised colour (4.53:1) and stays the same orange.

  Refines D145 (the 2.88:1 exception is retired).
- ✅ D155 **The smallest window, and below it (US-2, A11Y-8).** Nikos accepted both on 2026-12-08.
  - **Minimum window 1280 × 640** (was 1280 × 720), so the window fits a 1920 × 1080 screen at 150% with the taskbar. The S artboards (1280 × 680) stand.
  - **Below the S canvas** (175–200% scaling, or app zoom): when the list would fall under 320, the paper view overlays the list, as it does the map, instead of squeezing it. Close returns the list. The sidebar still folds only when you fold it.

  Refines D121 ("Nothing collapses by itself" still holds for the sidebar).
- ✅ D156 **Paper lists are grids, and browsing them with the paper view open (A11Y-3, IX-1).** Nikos chose option A for A11Y-3 and accepted IX-1 on 2026-12-08.
  - **Grid:** results, the Inbox and the Vault list are `role="grid"`, one row per paper. ↑ ↓ move between papers, → and Tab reach the row's actions (Save, More, Restore), ← and Shift Tab go back to the row, Enter opens the paper, Home and End go to the first and last paper. Replaces the listbox in PaperRow's keyboard rule.
  - **With the paper view open,** ↑ ↓ swap its content at once (no slide, no fade), scroll it to the top, and keep focus in the list. Enter or F6 moves focus into the panel. Opening a paper from a click still moves focus to its title (PaperViewFrame).
- ✅ D157 **The paper view's structure and fit (A11Y-4, A11Y-6, ST-1, ST-2, VIS-4, MO-6).** Nikos decided on 2026-12-08 (A11Y-4 option A; the rest as recommended).
  - **Headings throughout:** the title is an `h2`; each SectionHeader's button sits inside an `h3`; each abstract label is an `h4`. Nothing changes visually.
  - **Identifier hit area:** each identifier button is 24 tall (3 px padding top and bottom, the tint unchanged), and wrapped lines are 24 apart (D119).
  - **A long DOI** that can't fit its line may break after "/", ".", "(" or ":"; every other identifier still never breaks.
  - **Missing metadata:** a missing journal or year drops out with its separator; with neither, no line. With no authors: "No authors listed" in `caption`.
  - **The abstract's measure:** its text is capped at 64ch (about 69 characters a line, measured); the rest of the panel keeps the full width.
  - **A late failure notice** doesn't move what you're reading: the scroll position is anchored to the text in view, and the notice expands in `duration-base` only when you're at the top.

  Refines D150, D153.
- ✅ D158 **Evidence labels in sentence case (VIS-1).** Nikos chose option A on 2026-12-08 from a sheet of four styles on real rows. The `badge` style becomes sans 600, **12/16, sentence case, no extra tracking**. Outlines, tints, icons and the wording (D137) are unchanged. Measured: the worst row at 320 keeps 3 label lines and typical rows 1, as before. Section headers keep their capitals.

  Refines D117 (the 11 px floor for badges goes: interface text is at least 12 px; only the map's category label and the folded sidebar's Inbox count stay at 11), D137.
- ✅ D159 **Failure states and their words (JR-1, JR-2, CP-1, CP-2, CP-3).** Nikos accepted all five on 2026-12-08.
  - **Drawn before the build:**
    - a save that fails: the row says "Couldn't save · Retry";
    - a lookup that errors (timeout, server error), apart from not found: "Couldn't reach the sources. Your DOI may be fine. · Retry";
    - a source that needs you to act: a notice naming the fix ("OpenAlex didn't accept your key · Sources and keys"; the same for a used-up budget and a rejected Unpaywall email);
    - Refresh details while offline: the offline notice;
    - the vault itself: an S1 state with the ErrorBlock, "Your vault couldn't be opened", with the reason, Try again and Show the vault's folder; a write that fails is a toast with Retry.
  - **Add by DOI or PMID:** Home's + menu item and the popover's title become "Add by DOI or PMID". Not found names what was pasted ("No source has PMID 4123456."), and **Add by hand** is the primary button; editing the field and pressing Enter tries again.
  - **One wording per failure:** "Retry" everywhere; "Couldn't reach <source>" everywhere; one offline sentence, "Your vault works. Searching waits for the internet."
  - **The year filter** has two messages: "Use a year from 1800 to 2027." and "From must come before To."

  Refines D147.
- ✅ D160 **Counts and metadata in lists (DD-1, DD-2, ST-3, ST-4).** Nikos decided on 2026-12-08 (DD-2, ST-3 and ST-4 option A; DD-1 as recommended).
  - **The merged total:** screen readers hear the merged count ("67 papers from 3 sources"); the All chip's tooltip says "67 papers · 8 found by more than one source". The source chips keep their own counts.
  - **Numbers:** every count uses English grouping ("1,284", "1,024 authors").
  - **A row's metadata line** is clamped to 2 lines, the journal truncating first; the full line is in the tooltip and the paper view.
  - **Trial numbers:** each number opens its own registry where a direct link exists (ClinicalTrials.gov, ISRCTN, the EU register, DRKS); the rest open WHO ICTRP. The chip's tooltip names where it goes. The coding side confirms which numbers the core keeps and the URL patterns.
- ✅ D161 **Smaller items (A11Y-5, A11Y-9, JR-3, DS-1, IX-2, US-1, US-3).** Nikos decided on 2026-12-08.
  - **Resizing without a drag** (A11Y-5, option C, modified from my double-click proposal): Settings gets a width preference for the paper view and the list pane (Narrow, Default, Wide) at step 1.8. The drag and the keyboard stay. The 8 px edge remains a known 2.5.8 exception, since Settings isn't on the same screen.
  - **Tooltips are hoverable:** a tooltip stays while the pointer is on its control or on the tooltip, and goes on Esc, on click, or when the pointer leaves both.
  - **The temporary form's Later** keeps what you typed as a draft on the device and fills it in next time; it becomes a setting only on Save (D151).
  - **Two new tokens:** `danger-hover` and `danger-pressed`, 8% and 16% darker than `danger`, for the one crimson button.
  - **Undo of a fresh save:** the coding side is asked for a true undo (the paper removed for good) of a save made seconds ago; D149's Trash route stays until then.
  - **The canvas:** the ten sitting-8 boards that still show Process and the old paper view are redrawn on S5's paper view (D150), and the leaving-the-Inbox boards are marked "step 1.4"; one S2 board shows the end of the results ("Load 25 more", then "That's everything the sources found").
- ✅ D162 **Motion changes (MO-1, MO-3, MO-5).** Nikos accepted on 2026-12-08 (MO-3 option A, after playing the versions).
  - **`easing-exit`** becomes an ease-out curve, cubic-bezier(0.23, 1, 0.32, 1); exit durations are unchanged.
  - **The sidebar folds with transform:** it slides over the page during the fold, and the page reflows once at the end.
  - **Details:** once a tooltip has shown, the next opens at once (no delay, no fade); menus and popovers scale from their trigger; buttons scale to 0.97 while pressed; the spinner turns in 700 ms (`duration-spin`).

  Refines D124.
- ✅ D163 **Kept as decided (A11Y-7, VIS-2, VIS-3, MO-2, MO-4).** Nikos decided on 2026-12-08 to keep these:
  - **No rules for Windows contrast themes** (A11Y-7): "I find no need for it."
  - **The visual system stays as it is** (VIS-2): it was built from Nikos's design choices, and it doesn't change unless he says so (D112, D117).
  - **More stays two lines** (VIS-3, D128).
  - **Search results keep their stagger** (MO-2, D124), after playing the versions.
  - **Home ↔ Map keeps its spec** (MO-4, D124).

### After the coding side's answers (2026-12-09)
- ✅ D164 **The coding side's answers to the audit's four questions, and Nikos's three decisions.** The coding side answered after committing Export 3.2 and D153–D163 (2dc0e7b); Nikos decided on 2026-12-09.
  - **Trial numbers (D160):** the core kept NCT numbers only. Nikos accepted the coding side's proposal: keep every registry PubMed names for a paper (20), and also find ISRCTN, ACTRN, DRKS and ChiCTR numbers in abstracts; an EudraCT number counts in an abstract only after the word "EudraCT", since its bare form is ambiguous. The chips open:

    | Registry | Address | Tooltip |
    |---|---|---|
    | NCT | `https://clinicaltrials.gov/study/<id>` | Open on ClinicalTrials.gov |
    | ISRCTN | `https://www.isrctn.com/<id>` | Open on ISRCTN |
    | EudraCT | `https://www.clinicaltrialsregister.eu/ctr-search/search?query=<id>` (a trial page needs a country code the number doesn't carry) | Search the EU Clinical Trials Register |
    | DRKS | `https://drks.de/search/en/trial/<id>` | Open on DRKS |
    | Any other | `https://trialsearch.who.int/Trial2.aspx?TrialID=<id>` | Open on the WHO trial registry platform |

    The DRKS, EU register and WHO addresses loaded real trials; ClinicalTrials.gov and ISRCTN are to be checked in the app.
  - **Not found or an error (D159):** not found means no source found the paper and none failed; if any source failed, it is "Couldn't reach …", since the failed one might have had it. Nikos chose to name the failed sources when only some failed: "Couldn't reach Europe PMC, and the other sources don't have this DOI. It may still be fine. · Retry". When all failed it stays "Couldn't reach the sources. Your DOI may be fine. · Retry".
  - **Kinds of failure (D159):** a timeout, a server error and no connection aren't told apart yet; 1.3 keeps the kind (already planned for the offline card). A rejected key, a used-up budget and a rejected email aren't either, and the status code alone may not be enough (OpenAlex may answer a spent budget and its per-second limit alike): 1.3 first records one real answer of each from OpenAlex and Unpaywall, and until then each shows as "Couldn't reach <source>". A missing Unpaywall email is already told apart.
  - **Counts (D160):** no core change. The search update holds the merged list, whose length is the "67"; each result lists the sources that found it, so "found by more than one source" is counted by the interface. Look-alikes fold into the paper they resemble and count with it, as the source chips already do.
  - **A true undo of a fresh save (D161):** possible, as a delete followed at once by a permanent removal; with one device it leaves nothing behind, but once devices pair a device that already received the paper keeps it in Trash for 30 days, which changes the sync spec's purge rule (05). Nikos chose to keep D149's move-to-Trash for Phase 1 and decide the true undo with sync in Phase 2.

  Refines D159, D160, D161.

### Brief r4 (2026-12-09)
- ✅ D165 **Brief r4, and the usability test on the 1.3 build.** Nikos decided on 2026-12-09, at the start of brief r4:
  - **Brief r4** folds in D112–D165: the rest of sitting 2, sittings 3–9, the Post-Sitting 9 audit and the coding side's answers. Items that are done are updated in place: each keeps its Purpose and Done when, gains a status line, and says what was decided, pointing to its Design System card. r3 is archived. CP-1 reads r4 together with G1.
  - **The usability test** (the audit's plan, its report §4) runs on the 1.3 build once step 1.3 is done, not on a clickable prototype at CP-1. Its findings feed CP-2 (sitting 15) and the plan for sittings 16–18. The restart doesn't wait for it.

  🟡 (my call, kept as defaults on the plan sheet) Decisions run D112–D165 in r4 (the dev map's "D115–D163" had left out D112–D114 and D164); r4 keeps r3's shape (two parts in the project, one file on the owner's machine); the brief's prose is in British spelling, the interface's copy stays US (AS-8); the audit's entry brief stays a separate page; the order of sittings 10–18 is unchanged.

  Settles the timing left open by D154–D163 (`docs/09`, `docs/10`).

### CP-1 (2026-12-09)
- ✅ D166 **CP-1: G1 is confirmed and development restarts step 1.3.** Nikos confirmed on 2026-12-09, from a review sheet with that day's re-checks:
  - **The four groups of G1:** foundations, theme and icons (F2–F8, A1, Export 3.2); the shell, the window, feedback and overlays (S1, C7, C15, C16); Find papers and adding papers (S2, S3, C2, C3, C6); the Inbox page and the paper view (S4, S5's 1.3 parts, C4, C5, step 1.3's form). Every row of G1 is designed, on the canvas and in the Design System.
  - **G1's checks,** re-run that day: the branch's `app/src/theme/tokens.json` is the Design System's own file (Export 3.2, 135 tokens); the window's 1280 × 640 minimum and the overlay rule are in; the generator ran on 2dc0e7b with no errors and its tests passing (9 of 9), and the branch hadn't moved since.
  - **Brief r4** (D165) is the handoff for sittings 10–18.
  - **D164 and D165** are on Nikos's local branch and go in with this entry in one commit, before 1.3 restarts, so the coding side reads one consistent log.

  **What follows:** step 1.3 restarts on Export 3.2 (D92, D152). The coding side starts from the audit's entry brief, G1 and brief r4. Design moves on to sitting 10 (C17, C18; period B, ending at G2 with sitting 13). The usability test runs once 1.3 is built, before CP-2 (D165).

  Refines D92, D152.

### P1 step 1.3 (2026-12-10)
- 🟡 D167 (my calls; nothing human-owned) **Search, saving, adding papers, the paper view and the shell** (F-01, F-02, F-03, F-05; built on Export 3.2 from the design D144–D166). (1) **The boundary:** tauri-specta 2.0.0-rc.30 with specta 2.0.0-rc.29 and specta-typescript 0.0.16, pinned exactly (chosen on 2026-12-10 over ts-rs, for typed commands, events and errors end to end, docs/04); Tauri moves to 2.13 and the minimum Rust to 1.95. The core's types derive `specta::Type` and `serde`; `biovault-tauri` exports `app/src/bindings.gen.ts` from a test, and CI fails on a stale file. `Record` is `SourceRecord` in TypeScript, which has a `Record` of its own. A build script gives the bridge's test binary the Common Controls v6 manifest, without which Windows refuses to start it. Links open in the system browser through tauri-plugin-opener, http(s) only. (2) **Search:** a `Search` holds each source's next page (PubMed `retstart`, OpenAlex `page`, Europe PMC the `cursorMark` its last answer gave); `identity::Rows` keeps rows in their order of arrival, merging a later copy into its row in place, and D90's agreement ranking is gone (D146). Each source gets 15 s, retries included; a late answer is dropped, and one source can be asked alone (Retry). (3) **Failures** keep their kind (`Failure`: offline, timed out, server error, rate limited, rejected, unreadable, no email). Recorded on 2026-12-10: OpenAlex refuses a bad key with HTTP 401 ("Invalid or missing API key"), Unpaywall a bad email with 422 ("Please use your own email address"), so both read as "didn't accept your key/email" (D159, D164); a spent OpenAlex budget isn't recorded yet. (4) **Lookups** (`details`, also for Add by DOI or PMID, replacing 06's fixed order) start each source as soon as the identifier it needs turns up and report each answer; Refresh skips the cache, Retry asks only the failed sources; Unpaywall's answer, found or not, sets `oa_checked_at`. (5) **Schema v3:** `url`, `abstract_parts`, `oa_checked_at` and the four corrections `label_*_own`, each `{value, at}` in one column so one op sets both (D144). Saving a paper you have, even in Trash, returns it instead of a copy. (6) **The interface** follows 07, with these calls: the Vault and Categories rows and Home's scope switch stay hidden until their steps; keys show as dots and their last 4, with Show, and no Paste button (Ctrl V pastes); the theme is installed as a constructed stylesheet, since the CSP refuses inline styles; a long Inbox draws only what's on screen with `content-visibility`; a result waits to grow while the pointer is on it (holding it while on screen too waits for the usability test). (7) **Fixtures** re-recorded on 2026-12-10, with Load more's second pages, a paper whose data banks name ISRCTN (PMID 32184313), and the refused answers in `fixtures/errors/`. Europe PMC's search took 0.4 s, 10 s and over 30 s on the same request that day, so recording may need a second try. What's left for later steps is in docs/10 (carried over from step 1.3).

  Refines D90, D92, D146, D147, D150, D151, D153, D159, D164.

### Design period B: the plan (2026-12-10)
- ✅ D168 **Period B's order, and 1.3's two notes for the Design System.** On 2026-12-10, at the start of period B, Nikos decided from the plan sheet:
  - **Order:** sittings 10 → 12 → 13, then 11. Development waits for G2, and sitting 11 (C19, C20, S7) only feeds step 1.7, so G2 now closes at sitting 13. Sitting 11 runs after it, while 1.4 is built, and is still well ahead of 1.7. Sitting 10 stays first, because S6's fill and the finding nodes need its geometry.
  - **SecretField:** the card now matches the 1.3 build (D167): dots and the last 4 characters, with Show and Hide, and **no Paste button**. Ctrl V pastes.
  - **`size-popover-l` (360):** a token for the Add by DOI or PMID popover, which 1.3 drew by borrowing `size-toast` (docs/10's design-side carry-over).

  🟡 (my calls; Nikos accepted them as defaults on the plan sheet)
  - **Export 3.3 at G2.** It carries the tokens that sittings 10, 12 and 13 add, including `size-popover-l`. Export 4 stays at sitting 14.
  - **S5 at sitting 13.** Findings and categories are final there. Links and attachments get their section headers and empty states at 13; their rows come with C11 and C14 at sitting 14, since step 1.5 builds them. The 6-findings worst case is checked at 13, the 12-links one at 14.
  - **S8 browse.** It is designed whole at 13. Step 1.4 builds what the Categories row opens (the tree, then a category's papers); the Vault row comes with 1.6, where D167 placed it.
  - **Where things go.** The sitting's records live in `phase 1 design\step 1.4\sitting N\` and `claude/design/step-1.4/sitting-N/`, with a zip. The drafts and exports go on `feat/Phase-1-4-design`.

  Refines D92, D130, D147, D165, D167.

### Design sitting 10 (2026-12-11 to 2026-12-14)
- ✅ D169 **Map nodes (C17).** Nikos picked from a sheet that showed every option in colour and in greyscale:
  - **Growth: balanced, k = 2.** A paper's radius is r₀ · √(1 + n / 2) for n typed links in both directions, then a smooth cap: r · R / (R⁴ + r⁴)^¼. Here r₀ is `map-paper-radius` (6) and R is `map-paper-max-radius` (14). That gives 0 links 6 · 1 → 7.2 · 2 → 8.2 · 4 → 9.7 · 8 → 11.5 · 16 → 12.9 · 32 → 13.7. An Inbox paper stays at 6.
  - **The selection halo: 5 past the dot's edge, colour unchanged** (16 %). This is half the sitting 1 sketch's 10, his ask from sitting 3 (D115). Focus mode dims everything else anyway, so the halo is a second cue.

  🟡 (my calls, shown on the sheet as "What I set myself")
  - **Sizes.** The Inbox outline is 1.2. The retraction ring is 1.8 wide, its inner edge 3 out from the dot, so with the 5 halo it sits on the halo's edge. A finding is 3 and a note 2.25. A lead ◇ is 7 from its centre to each point, with a 1.2 outline. The tether is 1.
  - **Slots for findings and notes.** They sit 10 out from their paper's edge, in the widest gap between its links: the middle first, then +45°, −45°, +90°, and so on. This replaces "clockwise from the upper right", which put them on top of links.
  - **On screen.** Dots and nodes scale with zoom, but a paper never draws under 2 and a node never under 1. Past zoom 2 they stop growing, and only the space between them grows. Lines, markers, the focus ring and the pin keep their screen size.
  - **Hit areas.** The drawn radius plus 4 on screen, never under 12 (half of `size-hit-min`). Where two overlap, the nearest centre wins. A line's hit band is 8.
  - **Keyboard focus.** `map-focus-ring` (the accent), 2 wide and 6 out, outside the halo and the ring.
  - **Selection and pins.** A selected finding, note or lead gets the same halo as a paper, so a halo always means selected. A pinned dot shows the A1 `pin` icon at 12, in `text-tertiary`, but only on hover or selection.
  - **Dragging and drawing.** A dragged dot draws on top of everything. While you Shift-drag a link, a valid target shows the halo.
  - **Draw order, back to front:** the ground and its grid · tethers · links · the selected link · halos · paper dots · retraction rings · findings and notes · leads · pins · the focus ring · labels · the line being drawn · the dot being dragged.
  - **The dot grid.** 1.2 dots every 14, as on the sketch and every canvas board. It pans with the map and never scales, and it is CSS behind the map's canvas. The 1.3 build's ground (2 every 24, stand-ins until now) moves to these tokens.
  - **Motion.** The swell is 1.2 times the dot's size (F8's "about 120 %"), and a new dot starts at 0.6 (D124). If processing added links, the dot settles at its new size. The Inbox row's status dot swells by the same scale.

  **Density studies** (canvas page "C17–C18 · Map nodes & links"): a made-up vault of 10, 200 and 1,000 papers, laid out by a force layout. At 1,000 papers framed (zoom 0.44) the dots hold at 2 on screen and read as dots, but full-width links make a tangle, so far-zoom thinning is sitting 11's first problem (C19). Inbox papers, having no links and no category, sit at the map's edge, as D73 places them. Card: MapNode.

  Refines D73, D94, D95, D96, D107, D115, D124, D136.
- ✅ D170 **Map links (C18).** Nikos picked **the sketch's tones**: supports, extends and contradicts at graphite 70 % (`map-link-stroke`), same mechanism at 50 % (`map-link-same-mechanism-stroke`), related at 40 % (`map-link-related-stroke`). Hover, selection, focus and drawing raise any line to full graphite (`map-link-active-stroke`, 3.4:1).

  🟡 (my calls)
  - **Widths and markers, from the sketch.** Supports and extends are 1.4 wide. Contradicts is two lines of 0.9 whose centres are 3.6 apart. Same mechanism is 2.8 with round ends; related is 1. The supports arrowhead is 7 long and 7 across, at the target. The extends chevron sits mid-line with arms of 6.5 and a 1.5 stroke. Markers take their line's colour.
  - **Geometry.** Lines stop 2 from each dot. Two links between one pair run side by side, 6 apart. A finding's link starts at the finding node.
  - **Contrast.** At rest, lines are under WCAG's 3:1 for meaningful graphics (70 % is 2.2:1). That is accepted because the paper view lists every link in words (C11), hover and focus raise a line to 3.4:1, and the list pane is the map's equivalent (AS-16).
  - **Reserved token.** `map-suggestion-stroke` (ink blue 40 %, dashed) is named for Phase 3's suggestions. It is not drawn in Phase 1, and its value is confirmed then.

  Card: MapLink. Refines D94, D98, D115, D128.
- ✅ D171 **The map's keyboard model.** Nikos picked **arrows move between dots.** The map stays one Tab stop (D145).
  - **Arriving.** Focus goes to the selected paper, else to the paper nearest the middle of the view.
  - **Arrows.** ← ↑ → ↓ move focus to the nearest paper or lead in that direction, within 45° either side. The camera follows when the focus comes within 64 of the map's edge.
  - **Enter** opens the paper: focus mode and the paper view, with focus kept on the map (F6 moves into the panel). In focus mode, the arrows move only among what stays bright: the paper, its findings and notes, and its neighbours. **Esc** leaves focus mode first (C7's order).
  - **Shift F10** or the Menu key opens the dot's menu: Open, Link to… (D98), Pin or Unpin. Shift with the arrows pans by 64. + and − zoom about the focused dot. F and T as in D107.
  - **Screen readers.** The map is an application region, "Map of your vault: arrows move between papers, Enter opens". Each focused dot is announced: "Paper, Inbox: <title>, <year>, 3 links"; "Finding of <title>: <first words>"; "Lead, open: <claim>". The list pane stays the accessible equivalent (AS-16).

  Refines D33, D98, D107, D145.
- 🟡 D172 (my calls; the coding side's generator implements them) **The map's tokens: two new families, and every `map-` token is a CSS variable.**
  - **New family `map-size`** (`<n>px`): the map's 32 sizes. The F2 spec planned this move out of `size` once it neared 60, and it would have reached 65.
  - **New family `number`** (a plain number above 0): `map-paper-growth-links` 2, `map-node-max-zoom` 2, `map-swell-scale` 1.2 and `map-appear-scale` 0.6. Sitting 11's zoom levels for labels join it.
  - **Every `map-` token is now also a CSS variable**, as colours have been since D110. The shell's dotted ground and the Inbox row's swelling dot read the same values as the map.
  - **New colours:** `map-link-stroke`, `map-link-same-mechanism-stroke`, `map-link-related-stroke`, `map-link-active-stroke`, `map-suggestion-stroke`, `map-focus-ring` → `{focus-ring}`, `map-pin` → `{text-tertiary}`.
  - **The Design System now holds 179 tokens** (Export 3.2 had 135). Its own `tokens.css` and `api/tokens.md` had not been regenerated since sitting 2 (they still held the probe tokens); both are now regenerated from `tokens.json`.
  - **The generator change**, before Export 3.3 runs: `"map-size": px` and `number` in `FAMILIES`, and the CSS block written for every token, not only non-map ones and map colours. That is three edits; `generator-sitting-10.diff` in the sitting's folder shows them. With them, Export 3.3's `tokens.json` generates without errors. Two tests change: the committed `theme.gen.ts` (regenerate it, as on every export) and "writes every family as the spec says", whose expected CSS now includes the `map-` numbers.

  Refines D101, D110, D114, D118.

### Design sitting 12 (2026-12-14)
- ✅ D173 **The category tree (C8).** Nikos picked from the option sheet:
  - **Indent with guide lines.** Each level indents 16 (`space-4`), and a `border-subtle` hairline runs down each level. Top-level rows are 32 high in `body` 600; sub-categories are 28 high in `metadata`, `text-secondary`: one step smaller, as C8 asks.
  - **Alphabetical at every level,** case-insensitive, in the locale's collation. The interface sorts by name; the core still writes `order` (the coding side's answer D), so a later "your order" needs no migration. Dragging only moves a category under another; it never reorders.

  🟡 (my calls; Nikos accepted them as defaults on the plan sheet)
  - **Where it lives.** The list pane's Categories view (D123, D140): the title "Categories" with the number of categories, New category (an IconButton) before Close, no filter bar, and the tree as the body.
  - **Rows.** A chevron only on a category with sub-categories. The count is the papers in the category and all its sub-categories, each paper once, as a bare number (D160). Hover `surface-hover`; selected `selection` (the category you last opened, so coming back keeps your place); keyboard focus the inset ring (D154). More shows on hover, focus and the selected row.
  - **Long names and deep trees.** A name truncates with "…", and its tooltip gives the full path, eliding middle levels past two lines. No depth limit; at the pane's narrowest (320) six levels still leave a readable name.
  - **Menu.** New sub-category · Rename (F2) · Move to… · Delete (Del), last, in crimson, after a separator.
  - **Opening a category** (a click or Enter) drills in, as D140 set. What its list holds is S8's (sitting 13); what the map shows meanwhile is C20's (sitting 11).
  - **Keyboard: the WAI-ARIA tree pattern.** ↑ ↓; → opens or goes to the first sub-category; ← closes or goes to the parent; Home, End; Enter opens; F2 renames; Del deletes; type-ahead; Shift F10 for the menu. Each row reads "Sleep, 12 papers". Brief C8 said "Enter renames"; Enter opens instead, as it does everywhere else in the app, and F2 renames, as in Windows Explorer.
  - **Empty.** EmptyState's compact form: "No categories yet", "Categories come from processing papers: pick a suggestion or type a name. You can also add one here.", and a New category button.

  Cards: CategoryTree, and ListPane's Categories view. Refines D30, D123, D138, D140, D160.
- ✅ D174 **Category names, moves and delete.** From the coding side's answer C: nothing is enforced yet, not even the cycle check, so step 1.4 enforces these in the core. The design sets the rules:
  - **Names:** 1 to 60 characters, trimmed at both ends. Under one parent, no two names may match in any case; the same name under different parents is fine. The messages are "A category needs a name.", "Use 60 characters or fewer." and "There's already a category called Insomnia here.", under the field, in `danger`.
  - **Moves:** by drag, or Move to…, a `size-popover-l` popover with a field and the tree. A move into the category itself or one of its sub-categories is refused, and the refusal says why: "Can't move Sleep into its own sub-category" (F-09). A category moves with its sub-categories and papers, and a toast offers Undo.
  - **Across devices,** the core can't stop two devices creating "Sleep" under one parent before they sync. How the merge treats that is a Phase 2 merge rule, Nikos's to decide (D77). It is listed as an open item.

  🟡 (my call, changing one plan default)
  - **Delete never asks (D129).** The plan sheet had a dialog first when papers would lose their last category. D129 already settles this: delete moves to Trash, can be undone, and so never asks. The category and its sub-categories go to Trash; papers are never deleted with them. A paper left with no live category goes back to the Inbox, since its status is derived (docs/03), and the toast says so: "Moved Sleep and its 4 sub-categories to Trash. 3 papers are back in the Inbox. · Undo". Undo, or restoring from Trash, puts the categories and the papers' memberships back. If you want the dialog after all, it's a one-line change on the card.

  Refines D53, D129, F-09.
- ✅ D175 **The category picker (C9).** Nikos picked **the row adds**: a click, Enter or Space on a suggestion adds it, and the row leaves the list. Rename (on new categories only) and Ignore are IconButtons at the row's end. That makes C9's "Accept / Rename / Ignore in one action" three single actions, each reachable by keyboard.

  🟡 (my calls; Nikos accepted them as defaults on the plan sheet)
  - **Suggestions:** up to 5, learned mappings first ("Used 4× for the MeSH heading Melatonin", with the category's path), then the paper's OpenAlex topics, best first, and its major MeSH headings, as new categories ("New, at the top level" · "OpenAlex topic"). Past 5: "Show N more".
  - **Where a new one goes** (the coding side's answer B): `suggest_categories` returns each topic's subfield and field. A new category goes under your category whose name matches the subfield, else the field, exactly and in any case; otherwise at the top level. Parent levels are names only, so "Sleep research" doesn't match "Sleep". A MeSH heading always starts at the top level, since it has no place in a tree. Only papers OpenAlex found have topics. The form can change the placement.
  - **The field** ("Find or create a category") matches words from their start, in any case: your categories first, then matching suggestions, and last, always, 'Create "…"'. The first row is highlighted while focus stays in the field; ↓ ↑ move it and Enter adds it.
  - **Rename or Create** opens a form in place: the name (D174's rules) and "Under" (top level or any category), then Cancel and "Create and add".
  - **Browse all categories** opens the tree, read-only, inside the picker; it scrolls at 240, and a chosen category shows a check.
  - **States:** nothing chosen ("No category yet. A paper needs one to be processed."), chosen chips, ignored, typing, creating, browsing, no suggestions (a paper with no OpenAlex topics or MeSH headings), loading (two still skeleton rows), and your first category (no "Your categories", no Browse). It works the same with 0, 1 and 50+ categories.
  - **Keyboard:** Tab goes from the field into the rows, a grid: ↑ ↓ between rows, → ← to Rename and Ignore. Backspace in an empty field reaches the last chip.

  Card: CategoryPicker. Refines D31, D138.
- ✅ D176 **Ignored suggestions are kept, every one.** From the coding side's answer A: ignores aren't stored today. Under docs/05 a plain per-paper list would be a scalar field, latest edit wins, so one device's ignores could be lost after a sync. Nikos picked **keep every ignore**: ignored suggestions are a per-paper set keyed by source (`openalex_topic` or `mesh`) and key (the OpenAlex topic id or the MeSH heading), and they merge as category memberships do (an observed-remove set, D77). An ignored suggestion doesn't come back for that paper unless you show it ("Show 1 ignored"); adding it un-ignores it.

  Refines D31, D77.
- ✅ D177 **The finding editor and card (C10).** Nikos picked:
  - **Labels above** each block (Key result, Takeaway, Note, Subnote) in `caption`, `text-tertiary`. The key result is upright in `abstract`; the takeaway and notes are your words: `abstract` italic in `your-words-text` on ruled lines (D112, D117). A subnote is indented `space-6`, one level (D96).
  - **A hairline and a small header** between findings: "Finding 1" in `caption` 600 with the finding's More. A single finding has no header.

  🟡 (my calls; Nikos accepted them as defaults on the plan sheet)
  - **A new finding** opens with an empty key result ("What did the paper find? Optional.") and an empty takeaway, focused, labelled "· Needed to process", with the placeholder "In your words: what does this mean for you?". "+ Note" and, when there is none, "+ Key result".
  - **Editing in place.** Each block is a plain-text field that grows; no toolbar, no formatting. Hover and focus show a drag handle in the left margin (inside the paper view's padding) and the block's More: Move up, Move down, Make it a subnote (or a note), Delete. The takeaway can move but not be deleted.
  - **Keys:** Enter a new line; Ctrl Enter adds a note; Alt ↑ ↓ move the block; Tab and Shift Tab subnote and back; Backspace in an empty note deletes it. Focus goes to the new block, to a moved block where it lands, and after a delete to the block above.
  - **Saving.** Every block saves as you type (AS-10), each save carrying the version the block showed when the edit began (D89). "Saved" is a quiet caption; "Saving…" shows only after a second. A failed save keeps the text, and a Danger notice under the block says "Couldn't save this note. Your text is still here." with Retry. A deleted block or finding leaves an Undo toast.
  - **The finding's More:** Move up, Move down, Link to… (from step 1.5; C11 at sitting 14), Delete finding. Add finding is the Findings section header's action.
  - **Read mode** (FindingCard) is the same blocks without the controls, edited in place by a click or Enter. There is no Edit button.
  - **No AI near your words** (D41): no suggestion, no autocomplete, nothing generated.
  - **Reserved, not drawn:** Phase 2's mark on a block edited on two devices, with both versions kept; Phase 3's sketch blocks.

  Cards: FindingEditor, FindingCard. Refines D41, D89, D96, D108, D112, D117.

**Sitting 12 adds no tokens.** The Design System has the four new cards and ListPane's Categories view. The canvas has the page "C8–C10 · Categories and findings (sitting 12)", with 33 boards: the tree in the list pane, and the picker and the findings in the paper view at 560 and 480.

### The 1.3 usability fixes (2026-12-15)
- ✅ D178 **Fixes from the 1.3 usability test.** Four testers used the 1.3 build (c364309) over three days and reported 72 findings in 11 groups, with 12 screenshots (`usability-fixes-report.md` lists every one with its status). Nikos answered the eight questions on the plan sheet:
  - **The build fixes come as a tested patch** (Q1): `usability-fixes.diff` on `c885543`, checked here with the app's tests, typecheck, lint and format, the core's tests and clippy, and every screen drawn in a browser against its board. The coding side applies it and checks what only Windows shows.
  - **The focus ring follows the keyboard only** (Q2). It shows while Tab, F6, the arrows or a shortcut move focus. A field you click shows its caret and keeps its line; a menu opened with the mouse marks no item; the search box gets no ring from a click. The rule replaces TextField's "any focus, mouse too".
  - **Step 1.3's form opens at launch only while the email is missing** (Q3). The OpenAlex key is optional: no "required", no warning on Save; its help says what happens without it. The core's `settings_needed` checks the email alone.
  - **Tooltips only on controls that show no name of their own** (Q4): icon-only buttons and the folded sidebar's rows. Labels, trial chips and the All segment lose theirs: an editable label's source line opens at the top of its menu, a trial chip's registry is its accessible description, and the overlap of sources is a line above the results. **And the placements:** tooltips, menus and popovers draw in the window's top layer, so nothing that clips can cut them off; they open below their control (a submenu beside its item, 4 apart), flip or shift to stay 8 inside the window, and a control's tooltip never shows while its menu is open.
  - **Home's + gets a third item, Add by hand** (Q5): the manual form, empty, on the Inbox page, without a failed lookup first.
  - **Load more stops at the 200 best matches** (Q6): "That's the 200 best matches. Narrow your search to see others."
  - **Scroll bars are thin and quiet, always there** (Q7): a 6 thumb with round ends in `border-control`, `text-tertiary` under the pointer, in an 8 gutter (`size-scrollbar`, new), no track, no arrows. The gutter stays when nothing scrolls, so text never re-wraps.
  - **Keyboard shortcuts on `?` and in the sidebar's foot** (Q8): a dialog listing every shortcut, opened by `?` when you're not typing or by a keyboard button beside the gear. Settings take the list over at step 1.8 (S11).

  🟡 (my calls; Nikos accepted them as defaults on the plan sheet)
  - **Where focus starts in step 1.3's form:** chosen once, when it opens; typing never moves it. At launch, the email field; from the gear, the dialog's title, so no caret blinks.
  - **The search box:** its × and Esc clear the search, results included, and bring back the recent searches; leaving and coming back keeps both. A link with no DOI or PMID gets a hint: "That link has no DOI or PMID in it, so searching it finds nothing. Copy the DOI from the paper's page, or add it by hand." A lookup's message goes whenever the text changes, however it changed.
  - **Every save can be undone the same way:** saving from Find papers shows "Saved to the Inbox · Undo", as adding by identifier does.
  - **A hand-entered year** is four digits from 1800 to next year, the year filter's rule: "Use a year from 1800 to 2027."
  - **Choosing a label's sources' value** counts as Back to the sources' value, so it isn't marked edited.
  - **An email's form** is checked more strictly, in the interface and the core (one @, a domain of parts ending in letters, no "..", no stray dots or dashes). Whether an address exists, no app can tell.
  - **Offline is checked, not assumed:** a new `online` command asks OpenAlex for one small answer at launch, when the window comes back to the front, and every 60 s. Any answer means the internet is there; only a timeout or no connection means offline.
  - **Clear all** follows the filters once one is on (FindPapersFilterBar's own name for it).

  🟡 (my calls while fixing; each brings the build to a card or a board, and none changes the visual system, D163)
  - **The sidebar's fold:** the page keeps the narrow column for the whole fold, so the sidebar always slides over it and nothing shows beside it. The page reflows once: when a fold starts, or when an unfold ends. Refines D162's "at the end".
  - **Pages, as S2 and S4 draw them:** the paper view lies against the window's right edge, full height, and the column takes the rest, less its margins; the list sits in a raised card; toasts centre on the column's area. The drag limits are unchanged (760; 672 at S).
  - **Find papers before a query** shows the filter bar without counts, and its filters apply to the next search; running a recent search clears them (S2-L-Before-first's note, RecentSearches).
  - **Three values the cards named but the tokens didn't**, so the build can use them: `size-scrollbar` (8), the `wordmark` type style (serif 18/24 600, Sidebar) and the `rail-count` style (11/14 600, Sidebar). They go out with Export 3.3; until then the build falls back to 20/26 and 12/16.
  - **Everything else the screenshots showed** follows its card: the Home box (SearchField), the popover (PasteDoiPopover), the form (NewPaperForm), the filter bar, recent searches, Read as secondary in 1.3 (S5), a preview's Save as primary, the state line's words, the Correction issued chip and notice, icons in `text-secondary`, toasts, Newest first, More on Inbox rows. `build-against-design.html` lists each difference.

  Cards: new ShortcutsDialog; updated Dialog, EvidenceBadge, FindPapersFilterBar, IconButton, InlineNotice, Menu, NewPaperForm, PageLayout, PasteDoiPopover, RecentSearches, SearchField, SecretField, SegmentedControl, Sidebar, TextField, Toast, Tooltip; the README. Canvas: the board S1-L-Shortcuts; the sidebar's foot on every board; the form boards without Paste (stale since D168); Add by hand on S3-States; the 200 cap on S2-L-End-of-results. Refines D92, D140, D142, D145, D146, D147, D148, D150, D151, D154, D159, D160, D161, D162.
- ✅ D179 **Kept as designed after the test.**
  - **The gear opens only Sources and keys** (2.2) until Settings exist (S11, step 1.8).
  - **"Moved to Trash" with no Trash page yet** (6.6): it comes at step 1.8 (S12); until then Undo is the way back.
  - **The selected row stays tinted** after the paper view closes (7.4, D156): you keep your place, and the tester liked it.
  - **Compare shows only on a look-alike** (11.2, D144).
  - **No automatic retry for Europe PMC** (8.2). Nikos: "leave that as is because retry works anyway."

  Refines D144, D156.

**Not fixed here: 5.7, retracted papers from OpenAlex.** OpenAlex's own retraction flag isn't read, so a paper only OpenAlex returns says "Retraction status unknown". The fix needs the live sources and newly recorded fixtures, so it goes to the coding side (the report's list has the steps).

**Coding side, 2026-12-15.** The patch is applied, and 5.7 is done with it. OpenAlex's `is_retracted` joins the fields asked of it and, when true, gives the Retracted label; `false` says nothing, so a paper only OpenAlex has still says "Retraction status unknown" (my call). Its fixtures are recorded again. Running the app on Windows (WebView2) confirmed the one eye in the key fields, the scroll bars, the focus ring and the offline card, and found six things, fixed here:
- **The focus rule was too strong:** it overrode the components' own outlines, so the search box showed two rings and a list row's inset ring was cut off. It is as weak as a plain `:focus-visible` again, and Home's box no longer shows a ring while + or Send has the focus.
- **The offline check gives up after 5 s** (my call), not the request's own 30 s: a dead uplink swallows requests, so the card came up to 90 s late.
- **An older check never overrules a newer one,** which put the card back for up to a minute after the connection returned.
- **Menus and tooltips are placed by their full size,** not the size they have while they scale open, which put "Open in" 8 over its menu.
- **The Correction issued notice's colours** had reached every notice; they are its own again.
- **The retraction label's source line** now names OpenAlex: "From the notices PubMed, Europe PMC, OpenAlex and Crossref report."

### Design sitting 13 (2026-12-16)
- ✅ D180 **Design reaches development as a tested interface patch.** Nikos, at the start of the sitting: design changes and additions come to the coding side as a tested patch, as the usability fixes did, built from the sketches and blueprints, which are the source of truth for how each element is built and looks. He set when and what:
  - **When:** once per development step, after all of that step's design is done and before development continues on it. A step with design still pending gets its patch after that design.
  - **What:** the interface, which design knows completely. The core stays the coding side's.

  🟡 (my calls; Nikos accepted them on the patch plan)
  - **Against a command contract.** The patch calls the core through new commands written by hand into `bindings.gen.ts` in tauri-specta's shape, listed with their rules in `command-contract.md`, so the patch builds and its tests run before the core has them. The coding side builds the commands to the contract; `cargo test` then regenerates the file, which should come out the same.
  - **Tested the same way every time:** typecheck, lint, format, the interface tests, the production build and the licence check; the build drawn in a browser with a stand-in core that follows the contract, each screen beside its board, every difference listed (`build-against-design.html`); `git apply --check` on the base commit.
  - **The export rides in the patch** when the step has one: `tokens.json` and the `theme.gen.ts` the generator writes from it.
  - **The Design System still holds no component code** (D91): its cards stay specs; the patch is where the code lives.

  For 1.4: `step-1.4-interface.patch` on `15e462b`, with Export 3.3. Refines D91, D101.
- ✅ D181 **A category's delete and restore.** Nikos confirmed D174: **deleting a category never asks** (D129); the toast says what happened, with Undo. He picked how a restore meets a taken name: **it comes back as "Sleep (2)"**, the next free number, and the toast says so: “Restored Sleep as "Sleep (2)": there's already a Sleep here. · Rename”. Rename opens the Categories view with that row renaming. It can happen on one device: delete Sleep, create a new Sleep, then Undo.

  🟡 (my calls; Nikos accepted them as defaults)
  - **The same rule everywhere a category comes back:** Undo now, and Restore in Trash at step 1.8.
  - **Its place:** under its old parent, with its sub-categories and its papers. A parent still in Trash comes back with it (the parents only, not their other sub-categories); a parent already purged: it comes back at the top level.
  - **Within 60:** a name too long for its suffix loses characters before " (2)", so it stays within D174's limit.

  Cards: CategoryTree, Toast. Refines D129, D174.
- ✅ D182 **A tooltip only on a name that's cut off.** Nikos picked: D173 gave a cut-off name a tooltip with its full path; D178 later kept tooltips only on controls that show no name. They now meet: **a name gets a tooltip only when it's cut off**, and it shows the path ("Neuroscience › Neuroplasticity › … › GluN2B subunit › Ifenprodil and other GluN2B-selective antagonists", middle levels elided past three). A name that fits has none. This covers the tree's rows, the sub-category rows and the category chips, which lose the always-on path tooltip C5 gave them. D178's rule now reads "controls that show no name, or only part of it". The path stays every row's and chip's accessible description, so a screen reader hears it either way.

  Cards: Tooltip, CategoryTree, CategoryChip. Refines D138, D173, D178.
- ✅ D183 **Subnotes by Alt → and Alt ←; Tab leaves the editor.** Nikos picked: D177 made Tab turn a note into a subnote, which left a keyboard user no way out of the editor with Tab. Now **Alt → makes a note a subnote of the note above, and Alt ← makes it a note again**, beside Alt ↑ ↓ for moving. **Tab and Shift Tab always move focus,** as everywhere else. The block's More shows the keys (Make it a subnote · Alt →); the shortcuts dialog lists them.

  Cards: FindingEditor, ShortcutsDialog. Refines D177.
- ✅ D184 **Processing (S6).** Nikos picked **the checklist in the paper view's header, after Read** (Read first, then "— Takeaway — Category"; with no Read, the checklist leads). It isn't a control: a polite status, read as "Takeaway written. Category still needed."

  🟡 (my calls; Nikos accepted them as defaults on the plan)
  - **Process** (primary) comes first on an Inbox paper nobody has started; the abstract still leads below (D108). It opens finding 1 with its takeaway focused, and the picker under it; Findings and Categories appear above the abstract. A paper with a finding or a category already is in the processing state at once.
  - **A draft until it has text:** a new finding saves nothing until one of its blocks has words, so Process pressed and left behind leaves nothing.
  - **The moment.** The core derives the status at once (docs/03). The interface plays the moment when both are met, but never under your typing: if the takeaway completes it, the moment waits until you leave the takeaway. Then the checklist shows both ticks and fades out (`duration-base-exit`), the state line says "In your vault · processed", the row's dot fills (D136, D148), and a toast says "Processed" ("Processed · See it on the map" from step 1.7). The editor and the picker stay until you next open the paper, so nothing reflows under you; on the Inbox page the row stays until you move on (D148).
  - **Going back:** removing the last category, or emptying the takeaway, sends a processed paper back to the Inbox. The dot cross-fades to faint, with no swell; the checklist returns; an info notice under the header says what it needs, in the Inbox row's words: "Back in the Inbox · needs a category" (or "a takeaway", or "a takeaway and a category"), and stays while it's true. An emptied takeaway counts when you leave it, not while you rewrite it.
  - **A write the core refuses:** a block keeps its text, with FindingEditor's notice and Retry; the picker says "Couldn't add Sleep." with Retry, and no chip appears; a removal that fails says "Couldn't remove Melatonin." The checklist ticks only what the core has.
  - **By keyboard:** Process (Enter) → the takeaway → Tab → the picker's field → type → ↓ to a row, Enter adds it → the moment; focus stays where you are.
  - **Over the map (from step 1.7):** the same sequence beside the dot, which fills and swells (sitting 10's frames).

  Cards: ProcessingChecklist (new), PaperViewFrame, PaperViewContent, FindingEditor, CategoryPicker, InlineNotice, Toast. Canvas: the S6 boards. Refines D59, D108, D136, D148, D149, D177.
- ✅ D185 **A processed paper (S5).** Nikos picked **chips you edit in place**: once processed, Categories shows its chips, each with its × on hover and focus, then "+ Category" (a quiet S button), which opens the picker's field and suggestions in place; Esc or leaving it folds it back. Removing a chip says "Removed Melatonin · Undo", and the going-back notice too when it was the last.

  🟡 (my calls; Nikos accepted them as defaults on the plan)
  - **The order,** processing or processed: notices · the state line · title · authors · journal and year · identifiers · labels · trial numbers · **Findings** · (Related, from 1.6) · **Categories** · (Links and Attachments, from 1.5) · Abstract. The places in brackets are kept and show nothing until their step.
  - **The header** has Read alone; the state line reads "In your vault · processed".
  - **Findings** are FindingCards, edited in place (D177); "Finding 1" headers when there are several.
  - **Sections fold** by their SectionHeader (chevron, label, bare count), remembered on the device per kind; Process and Add finding unfold Findings.
  - **The worst case,** 6 findings and 4 categories, drawn at 560 and 480: the cards keep their 64ch measure and nothing truncates but the long chip. The 12-link case comes with the link rows at sitting 14 (D168).

  Cards: PaperViewContent, PaperViewFrame, CategoryPicker, CategoryChip, FindingCard. Refines D108, D150, D157, D177.
- ✅ D186 **Browsing the vault (S8).** Nikos picked **a category's list: its sub-categories first, then its papers**: one level of sub-categories under a small "Sub-categories" label, each a 28 row with its count, a click or Enter goes in; then the caption line ("12 papers · newest saved first") and every paper in the category and its sub-categories, each once, so the list matches the count (D173). Sub-categories and papers are one grid: ↑ ↓ go through both.

  🟡 (my calls; Nikos accepted them as defaults on the plan)
  - **The Vault:** every paper, Inbox and processed, newest saved first, as the PaperRow's vault item (its categories and its findings; a processed paper's dot full). The VaultFilterBar has Filters and Sort only until the vault search arrives (step 1.6, sitting 15), and a caption line, "66 papers · newest saved first". A paper opens in the paper view; the pane stays, the row stays selected, ↑ ↓ change the paper (D156).
  - **Going deeper:** the back link names where it goes ("‹ Categories", then "‹ Sleep"); Backspace goes back one level. In a category's list the Filters popover has no Category select and keeps "Include sub-categories", on.
  - **Empty:** "Your vault is empty" · "Find papers, or paste a DOI with +." · Find papers; "Nothing in Sleep yet" · "Papers you file under Sleep while processing show up here."; filtered to zero, "No papers match these filters" with Clear all. An empty vault or category shows no filter bar.
  - **Processing from the pane** works as on the Inbox page; the row's dot fills and the row stays where it is.
  - **Before step 1.7:** the pane and the paper view open over Home's dotted ground, as they will over the map (D111). Home's column centres in the space they leave and hides when less than 480 is left; a toast centres in that space too, never under a pane.

  Cards: ListPane, VaultFilterBar, PaperRow, EmptyState, Toast. Canvas: the S8 boards. Refines D123, D131, D140, D156, D173.
- ✅ D187 **G2 and Export 3.3.** 1.4's design is complete: sittings 10, 12 and 13 (D168), checked in `G2-checklist.md`. **Export 3.3** is the Design System's `tokens.json` unchanged: 180 tokens in 12 families, 18 type styles, 6 fonts; sittings 12 and 13 added none, so it carries sitting 10's tokens (D169–D172) and the usability fixes' (D178). It runs through the generator with sitting 10's change and rides in the interface patch (D180). The brief keeps revision 4, with a status pass (`brief-r4-status-pass.md`). Nikos confirmed G2 on 2026-12-17; development continues 1.4, and sitting 11 follows (D168).

  Refines D152, D168, D172.

**Sitting 13 adds no tokens.** The Design System has the new card ProcessingChecklist and updated cards (PaperViewFrame, PaperViewContent, CategoryPicker, CategoryChip, CategoryTree, FindingEditor, FindingCard, ListPane, VaultFilterBar, PaperRow, TrashRow, Tooltip, Toast, InlineNotice, EmptyState, ShortcutsDialog) and README sections. The canvas has the page "S5–S6–S8 · Processing and browse (sitting 13)" with 29 boards.

### P1 step 1.4: the handover (2026-12-17)
- 🟡 D188 (my calls; **human-owned: (1) and (2), for Nikos to review**, D77) **Findings, processing and categories** (F-04, F-06, F-09). Sitting 13's interface patch is applied with Export 3.3, and the core is built to its command contract (D180).
  - **(1) Human-owned: the set ops.** `add_member` and `remove_member` work on a paper's `categories` (`{"category"}`) and `ignored_suggestions` (`{"source", "key"}`). Each add is a row of its own, named by its op. A remove lists in `adds` the adds it had seen and takes away only those, so an add from another device survives, as [05](05-sync-spec.md#merge-rules-per-data-type) says.
  - **(2) Human-owned: learned suggestions need no merge rule.** A category added from a suggestion carries the suggestion's source and key in its add op, and `topic_mapping` is counted from those ops. Two devices that each choose a category twice count four, whatever the order.
  - **(3) The status** is worked out inside `apply`, after each op that can change it, with `inbox_since`, the stamp of the op that sent the paper back. Both follow from the ops alone, so replaying the log gives the same answer; a test holds it.
  - **(4) What comes back.** Restoring a category brings the sub-categories that went to Trash with it, not ones deleted before it: their dates tell. A subnote restored after its note has gone comes back as a note. A second key result is refused, on Undo too.
  - **(5) Suggestions.** One named like a category you have in that place is that category (as "Create" is, D175), since a refusal would leave its Retry failing for ever. A topic's name longer than 60 characters is cut to fit.
  - **(6) The contract held.** All 23 commands have its names, arguments and types. The regenerated `bindings.gen.ts` differs from the patch's only in the spacing of 17 comment lines. tauri-specta splits a type with an `Option` field into a `_Serialize` and a `_Deserialize` form; `Nullable`, an alias, says the field is always sent, which is what the contract wrote.
  - **(7) The contract's three questions.** *The draft:* keep it in the interface. Ops are kept for ever, so creating a finding on Process would log an empty one each time you change your mind. *The emptied takeaway:* an edit like any other; the status follows at once. *The counts:* keep them. At 1,000 papers with 3 findings and 3 categories each, `vault()` takes 0.07 s and `categories()` with 300 categories 0.01 s; the chips and counts are a quarter of the first, and the rest is reading abstracts a row doesn't show. At 5,000 papers it is 0.37 s and 0.11 s, and a lighter read would be the fix before dropping any chip.
  - **(8) Fixed in the patch,** from running it on Windows: the paper view kept saying Inbox while the moment waits (it had switched at once, D184); a click in a block showed the focus ring (D178); Process left a Findings section folded if you had folded it before (D185); closing a paper with Esc lost an emptied takeaway and the waiting moment; Esc in a card's editor dropped the focus, and Esc inside a paper beside the list did nothing (D140); a move had no Undo, and a refused drop said nothing (D174); Sort showed its tooltip twice; the paper view's hidden labels could shift the page.
  - **(9) Schema version 4.** An older build refuses a vault this one has opened ("update BioVault", D89).

  **Parked for the start of the step's development, human-owned: the base of an autosave.** While you type, every save carries the version the block showed when the edit began (D89, D177), so the second save's `base` isn't the op it overwrites: the first save is. By 05's rule ("an edit is concurrent if its `base` isn't the op it overwrote") that would read as a conflict with yourself once devices sync. Ops recorded now keep their `base`. My proposal: the interface sends the version its own last save returned. That's one line, 05's rule stays as written, and a sync arriving mid-edit is still caught. Nikos parked it on 2026-12-17, with the other pending items, as the first row of the [handover's carry-overs](10-roadmap.md#carried-over-from-the-step-14-handover).

  Refines D31, D89, D149, D174, D175, D176, D177, D180, D181, D184.

### P1 step 1.4: the development (2026-12-17)
- ✅ D189 **Nikos's answers before the development, and what it closed** (F-04, F-06, F-09).
  - **Human-owned, approved as proposed: an autosave's `base`.** Each save carries the version of the text it started from: the version the block showed, then the one its own last save returned. Saves go one at a time. A version that arrives while you're in the block isn't taken, so both edits are kept. 05's rule stays as written. This closes the question D188 parked.
  - **Human-owned, approved as built: D188 (1) and (2).** The set ops' values are in [05](05-sync-spec.md#operation), with the one thing they rely on: a remove is applied after the adds it names, which clock order gives. Learned suggestions stay counted from the adds that came from a suggestion, so a choice you take back still counts.
  - **The list pane's edge waits for step 1.8.** The ResizeHandle and ListPane cards make it draggable between 320 and 400, and sitting 13's patch left it out. Settings' width preference (D161) covers those 80 px; the drag comes with it.

  🟡 (my calls)
  - **The upgrade to schema 4 was tried on two vaults.** Nikos's own `vault.db` was still at schema 1 and empty, so the 1.3 code (`15e462b`) wrote one from the recorded papers: 32 papers, 37 ops. The new build opened copies of both. Every row of the 1.3 vault came through unchanged and every paper kept its place in the Inbox.
  - **Words that could be lost.** In a new finding, text typed into a second block while the first one's save was creating the finding was never saved, though the screen said "Saved"; it now goes out as an edit. A draft's note lost its field, and the focus, at the moment it was created.
  - **The list pane had parts missing.** Deleting a paper from the Vault or from Find papers offered no Undo, and there's no Trash page before step 1.8. A hand-entered paper's Edit details and Add a DOI or PMID did nothing there. The Vault showed only one category's papers after a chip had opened that category.
  - **Keyboard and focus (D140, D156, Menu).** ↑ ↓ did nothing in any menu, and Enter in a category's menu opened the category. A click on a paper didn't move the focus to its title. Naming, moving or deleting a category, adding a suggestion, removing a chip and opening a category all dropped the focus. Each now keeps it where you are. Choosing a menu's item gives focus back to its button first.
  - **From the cards:** a single finding can be deleted (its menu is on the Findings header); a click on a card puts the caret where you clicked; a drag over a category's own sub-category says why it can't go there; a right-click opens a category's menu; your words are on their ruled lines in the editor too.
  - **The moment, with the same paper open on two pages,** plays once, and waits for the takeaway you're typing (D184). Find papers' "In vault" marks follow the paper when it's processed, deleted or restored.
  - **Kept as it was:** an Inbox row shows More only, as sitting 13's boards draw it. The PaperRow card still lists Process there.

  Refines D89, D140, D149, D150, D161, D173, D184, D185, D186, D188.

### Review of steps 1.3 and 1.4 (2026-12-17)
- 🟡 D190 (my calls; Nikos asked for the review and for all 13 fixes) **What a review of the whole branch found, fixed before step 1.4 closes.**
  - **A label is never cleared by a source that didn't answer.** A saved paper keeps its labels, not the notices behind them, so a Refresh details with no internet, or a Retry of Unpaywall alone, turned a retracted paper into "No retraction or correction", and "Peer-reviewed" into unknown. A lookup now starts from the saved label. A retraction or correction goes only once every source that had the paper has described it again without one.
  - **A lookup writes only what it changed.** It wrote the paper back as it was when the lookup began, so an edit you made meanwhile was undone. Its fields are also written in one transaction now, as every change of several ops should be.
  - **A deleted finding's fields never come back.** Words written into the empty draft after a delete were saved into the deleted finding.
  - **Undo never trashes a paper you had.** "Same paper: join" on Find papers offered the save's Undo. It says "Joined with the paper in your vault" now, and a result you have added since the search opens, with "Already in your vault".
  - **Offline, only the last add waits** (D147), and a new text gives it up.
  - **Schema version 5** indexes a paper's four identifiers. Marking 200 results read the whole table 200 times: 444 ms with 1,000 papers, 22 ms now.
  - **Long lists and typing:** a row's More reads its paper when you reach the button, instead of every row listening for changes; Find papers reads the vault only while it shows a mark.
  - **A hand-entered author stays as you typed it** (D149): the form cut first names to initials, and kept only the first of two Greek ones.
  - **Removed:** `unignore_suggestion`, which is in step 1.4's command contract, but adding a suggestion already un-ignores it (D176); and code nothing used.

  Refines D89, D144, D146, D147, D149, D153, D176, D180, D188.

### The brand mark (2026-12-18)
- ✅ D191 **The mark is Nikos's drawing, tilted 15° to the right.** Nikos brought his concept on 2026-12-18. This is A2's mark, ahead of sitting 18. He chose from two sheets:
  - `logo-sheet.html`: his concept redrawn, the edits one at a time, three candidates, and the mark in use;
  - `logo-tilt.html`: seven tilts.

  What he chose:
  - **The drawing:** a USB drive whose plug is a small graph: the vault you carry, and the map it holds.
    - It is used as drawn. Its irregularities are deliberate and kept, with his hole and every node.
    - It is never redrawn, smoothed or simplified, and there are no reduced versions for small sizes.
    - It is traced from `biovault_usb_filled_v2.png` at 2048 px, a 99.9 % match.
  - **One change:** a 15° tilt to the right. It turns clockwise about the drawing's centre, so the plug leans toward the words beside it.
  - **Colour:** `accent` (#b85a1a), in place of his #CC5500.
  - **App icon:** his rounded tile in `accent`. Paper cream, `surface-raised` (#fdfcf8), takes the place of his white. The mark keeps the size and place he gave it in the tile and tilts with it.
  - **Home:** the mark in `accent`, in front of whichever heading shows (D102). It is placed the way Claude places its mark: D103 took only the placement. Nikos chose the accent knowing it comes close to Claude's own Home (sheet 2.8).
  - **The sidebar keeps its wordmark** (D178's `wordmark` style). The mark isn't used there. A2's wordmark rules and the final checks stay at sitting 18.
  - **Set aside** (all shown on the sheets):
    - the cleaned-up redraw;
    - a shorter body with a bigger graph;
    - a 45° tilt;
    - a keyhole;
    - a hollow node;
    - a gap between the graph and the body;
    - reduced drawings for small sizes;
    - ink blue, a pale ink-blue tint or an ink-blue tile on the app icon;
    - ink blue, two colours or ink on Home;
    - tilts of 5° and 10°, and tilts to the left.
  - **OpenMined's BioVault** (R-13, A2): Nikos checked its logo and found no resemblance.

  🟡 (my calls)
  - **Size on Home:** the drawing is 56 px tall (its SVG box is 57 px at the tilt) and sits 14 px before the words, centred on the heading's 40/48 line. It is `aria-hidden`, since the heading carries the words.
  - **Files:** in the Design System's new Logos group:
    - `biovault-mark.svg`;
    - `app-icon.svg`;
    - `app-icon-1024.png`, the 1024 × 1024 master with transparency (D109).
  - **Into the app with the step 1.5 patch** (D180), which comes with sitting 15, the last sitting before development continues (Nikos, 2026-12-18). It arrives together with sitting 11's custom title bar, and brings in:
    - the mark in front of Home's heading;
    - `app-icon-1024.png` as `app/app-icon.png`, with `tauri icon`, replacing step 1.8's placeholder ahead of 1.8;
    - the mark in the title bar, if sitting 11 puts it there.
  - **Android's adaptive layers** stay a Phase 2 next step (§7).

  Refines D102, D103, D109. Brings A2's mark forward from sitting 18.

### Design sitting 11 (2026-12-18 to 2026-12-21)
- ✅ D192 **The app draws its own title bar.** Nikos asked for a custom title bar on 2026-12-18, in place of Windows' own (AS-4, kept by D102 until now). He chose from three layouts drawn on the shell:
  - **The sidebar runs to the window's top** (B). Over the main area, a band holds the window buttons. Set aside: a bar across the whole window (A) and no bar, with the buttons floating over the map (C).
  - **A solid band, its line over the main area only.** Nikos asked for the sidebar's top row to sit centred in the band, with the line below it; I drew it, and he chose the line over the main area only, never across the sidebar.

  What it is:
  - **The band:** 48 high (`size-titlebar`, Windows 11's tall caption height), across everything right of the sidebar, in `surface-app`, with a `border-subtle` hairline under it. Pages, panes, the map and Home's ground start below it.
  - **The sidebar's top:** padding-top `space-2`, so its head row (the wordmark and the fold button) sits 8–40, centred in the band, with `space-5` below it; the rows start at 64. Folded, the rail's expand button is centred the same way.
  - **The window buttons:** Windows 11's own, 46 × 48 each (`size-caption-button`), glyphs 10 × 10 in `text-primary`. Hover `surface-hover`, pressed `surface-pressed`; Close hovers in `danger` with `text-inverse`, pressed `danger-pressed`. In the background the glyphs take `text-disabled`. Maximise swaps with Restore down.

  🟡 (my calls)
  - **No mark and no title in the band:** the sidebar's wordmark names the app.
  - **Dragging:** the band's empty space and the sidebar's head beside its button; a double-click maximises or restores. The 8 px resize edge stays (D161).
  - **Snap Layouts:** hovering Maximise keeps Windows 11's flyout. Tauri 2 has no switch for it with a custom title bar: the window has to answer Windows' hit test for that button as the maximise button. The step 1.5 patch carries it; if it can't be done cleanly, the button still maximises and the flyout is the one thing lost (checked at sitting 15).
  - **No Tab stops** for the window buttons, as in other Windows apps; Alt Space opens the system menu.
  - **The window's size at L** is now its whole work area: 1920 × 1032, the map below the band 1680 × 984. Boards before sitting 11 keep 1010 (the area under Windows' own title bar).

  Card: TitleBar (new), Sidebar, PageLayout. Canvas: "C19–C20–S7 · The map", the title bar boards. Tokens: `size-titlebar` 48, `size-caption-button` 46. Replaces AS-4. Refines D102, D121, D155.
- ✅ D193 **The category picker's + has no shape.** Nikos asked on 2026-12-18 to lose the circle around the + on suggestion rows, and chose **no shape**: the `add` icon at 16 in `text-secondary`, in its 24 box, as menus show their icons. The whole row is the button, so a ring read as a button inside a button. Set aside: the outlined square of Home's +. The canvas's C9, S5 and S6 boards are redrawn.

  Card: CategoryPicker. Refines D175.
- ✅ D194 **Map labels and level of detail (C19).** Nikos chose, from the 1,000-paper study:
  - **Links far out fade** (A): under zoom 0.6 every link draws as one hairline, whatever its type; the hovered, focused or selected paper keeps its own links at full form. Set aside: keeping only supports and contradicts, and bundling links between clusters. I dropped the plan's hide step: at no zoom do links disappear, so what you see never depends on the window's size.
  - **No names over clusters** (B): far out, the map is dots and hairlines; hover, focus or zoom in to read it. Set aside: region names in the category style.
  - **Labels to the right of the dot.** Set aside: below it.

  🟡 (my calls; the plan's defaults, unchanged)
  - **The bands:** far, under 0.6: no labels. Mid, 0.6 to 1.2: links at full form; labels on papers with 4 or more typed links, biggest first, while they have room. Near, 1.2 and over: every label that fits, Inbox papers last; leads show their claim. Detail, 2 and over: the first author and the year join. In focus mode, findings and notes get labels (their first words, about 32 characters).
  - **What a label says (D97's details):** the first category's deepest level in capitals over the title cut at about 40 characters; an Inbox paper's title alone (it has no category yet); a lead's claim; "Ferracioli-Oda 2013" for the author and year.
  - **The label:** `map-label-gap` (4) past the dot's edge, the block centred on the dot; a halo of the map's ground, `map-label-halo-width` (3).
  - **Collisions:** hovered, focused and selected labels first, always shown; then by dot size. A label is skipped if it would come within 24 × 14 of another at mid zoom (8 × 4 closer in), cover a dot drawn 14 or more across, or cross the map's edge. Labels never move to make room.
  - **The camera:** zoom 0.25 to 4; Frame all never past 2 (D169), and never under 0.25, so a narrow map centres a vault it can't fit.
  - **Checked in the real renderer at step 1.7** (the spike's scene, `git show eb72b21:app/src/map.ts`): the label set is recomputed when the camera settles, not every frame.

  Card: MapLabels (new), MapLink (its thinned state). Canvas: the C19 boards (far, mid, near and detail; hover far out; focus; the label's anatomy). Tokens: `map-zoom-labels` 0.6, `map-zoom-labels-all` 1.2, `map-zoom-label-detail` 2, `map-zoom-links-thin` 0.6, `map-label-mid-min-links` 4, `map-zoom-min` 0.25, `map-zoom-max` 4, `map-link-thin-width` 0.75, `map-label-gap` 4, `map-label-halo-width` 3. Refines D97, D115, D117, D169, D170.
- ✅ D195 **The map's controls, legend and popovers (C20).** 🟡 (my calls; the plan's defaults, which Nikos let stand)
  - **The options menu,** below its button, end-aligned: Frame all (F) · Tidy up (T) · Filters… · then a Layers group with **Leads**, a check item, on by default and remembered (a synced setting). Off, every ◇ and its links hide.
  - **Filters:** the Vault's Filters popover (VaultFilterBar), in its order: Category with Include sub-categories, Status, Study type, Species, Year, Peer-reviewed only. Matches stay bright and the rest dims to 0.25, links included. While filters are on, a pill left of the options button counts them ("Filters · 2"), reopens the popover, and its × clears them. Frame all frames the matches; the docked search narrows within them.
  - **The legend:** 280, opening upward from its button: Papers (processed, Inbox, selected, retracted, pinned) · Your additions (finding, note, lead, resolved lead) · Links (the five types and the tether), drawn from the map tokens.
  - **The hover card:** 280, after 400 ms, never focused; the title in two lines, the year as a badge and the compact labels, then "Processed · 7 links". **No author line:** the card has no metadata line, which is why the year rides as a badge (D137); the plan's first author is left out. A lead's card shows its claim in your words. None on a selected dot.
  - **The link popover:** where the line was clicked: the type's glyph and word, the two ends as rows (From and To for supports and extends) that open their paper, your note or "No note", Change type (C11, sitting 14) and Delete (to Trash, with Undo). The line stays active while it's open.
  - **Tidy up:** every unpinned dot re-runs the layout and settles in about 1 s, then "Tidied up · Undo" (Ctrl Z too); a cut under reduced motion.
  - **The narrowest map** keeps F7's rule: at 240 the docked bar spans the map less `space-4` each side, and the Legend button, its icon alone, sits above it. I had drawn a search button there instead and dropped it, since F7 already settles it.

  Cards: MapControls, MapLegend, MapHoverCard, LinkPopover (new); Menu, Popover, Toast, MapNode. Canvas: the C20 boards. Refines D98, D107, D122, D137.
- ✅ D196 **The map as home (S7).** 🟡 (my calls; the plan's defaults)
  - **Empty** (no papers): C15's centred empty state, "Your map grows as you process papers" · "Each paper you process becomes a dot here, and your links join them." · Find papers and Add by DOI or PMID. The toolbar, the Legend button and the docked bar stay hidden until there is a first dot (an Inbox paper counts).
  - **Only Inbox papers:** faint dots at the base size, labelled with their titles. **A paper saved since you last saw the map** plays its arrival once (0.6 → 1, fading in, D169) the next time the map shows.
  - **Small, medium, large:** 10 papers sit framed at zoom 2; 200 at zoom 1; 1,000 framed at 0.43.
  - **Focus mode:** the camera eases to the paper; it and its neighbours stay bright, the rest dims; its findings and notes are labelled; the paper view opens at 560, and the controls follow the visible map.
  - **Drag and pin:** the dot moves under the pointer, drawn above everything, and is pinned where you drop it; its pin shows on hover or selection; Unpin is in the dot's menu (D171). Positions are saved when a drag ends.
  - **Drawing a link:** Shift-drag from a dot, or the dot's menu, Link to…; a line in `map-link-active-stroke` follows the pointer, a valid target shows its halo, and dropping opens the link type picker (C11). Esc, or dropping on empty ground, cancels.
  - **The map can't draw** (no WebGL): the ErrorBlock's page form, "The map needs WebGL, which this computer can't provide" · "Your papers are all safe and in the Vault. Updating your graphics driver usually brings the map back." · Open the Vault. The controls are hidden; every other page works.
  - **The keyboard:** as D171; Shift F10 opens Open · Link to… · Pin, and the focused dot is announced with its status, year and links.

  Cards: EmptyState, MapControls; README "The map's labels, controls and home". Canvas: the S7 boards. Refines D33, D73, D98, D134, D136, D171.
- ✅ D197 **The mark is not on Home.** Nikos, 2026-12-21: "regarding the logo, we will not include it in front of the greeting after all." Home's heading stands alone, as before D191. The mark stays the app icon (his tile in `accent`, the mark in paper cream), which reaches the app with step 1.5's patch at sitting 15. It isn't in the title bar (D192) or the sidebar, which keeps its wordmark. `biovault-mark.svg` stays in the Logos group for where the mark appears on its own.

  Design System: README (the shell, the mark), the Logos README. Refines D191.
- ✅ D198 **The patch comes with the last sitting before development continues.** Nikos, 2026-12-18: "the patch won't come with this sitting, but the final one before development continues (for step 1.5 that comes with sitting 15)." D180's patch is written once a step's design is complete, at the last sitting before that step's development continues, never with the sittings before it.
  - **Step 1.5's patch (sitting 15)** carries sitting 11's shell items (the title bar, the picker's +) and the app icon (D191), with sittings 14 and 15's work and Export 4.

  🟡 (my call)
  - **Step 1.7's patch** (C19, C20, S7) comes with the last sitting before step 1.7 continues.

  Refines D180.

**Sitting 11 adds twelve tokens,** which go out with Export 4 at sitting 14 (192 in all, 18 type styles): in `number`, `map-zoom-min` 0.25, `map-zoom-max` 4, `map-zoom-labels` 0.6, `map-zoom-labels-all` 1.2, `map-zoom-label-detail` 2, `map-zoom-links-thin` 0.6, `map-label-mid-min-links` 4; in `map-size`, `map-link-thin-width` 0.75, `map-label-gap` 4, `map-label-halo-width` 3; in `size`, `size-titlebar` 48, `size-caption-button` 46. `map-label-halo`'s usage note names its width. The generator needs no change: the families exist since D172. The Design System has six new cards (MapLabels, MapControls, MapLegend, MapHoverCard, LinkPopover, TitleBar), ten updated (CategoryPicker, Sidebar, PageLayout, EmptyState, Toast, MapNode, MapLink, Menu, Popover, and the Logos README) and the README section "The map's labels, controls and home". The canvas has the page "C19–C20–S7 · The map (sitting 11)" with 32 boards, and the picker's + redrawn on 21 C9, S5 and S6 boards.

### Design sitting 14 (2026-12-21)
- ✅ D199 **Linking: Link to… and the link type picker (C11).** Nikos chose the picker's form from three drawn on the sheet: **five rows** (A), each with its A1 glyph, its name, what it means and its key (1–5). Set aside: five tiles (B) and a plain menu that links on one click (C).

  🟡 (my calls)
  - **Where linking starts:** "+ Link" in the Links section, Link to… in the paper's More and in a finding's More (that finding is where it starts), a Related row's Link, a Shift-drag's drop on the map and the link popover's Change type (D195).
  - **Link to…** (LinkTarget): a 360 popover (`size-popover-l`) with a field that finds the papers in your vault by title, author and year, your findings by their words and leads by their claims; a paper's matching findings under it, indented; an empty field lists the 5 papers you opened last. Where you started, its own findings and its paper are left out; "Linked · Supports" marks a pair that is already linked, which can still take another type. Enter picks; the popover then becomes the picker.
  - **The picker:** the other end at the top; the five types as a radio group in MapLink's order; the link read as a sentence from where you started ("Ferracioli-Oda 2013 **supports** Auld 2017"); **Swap** for supports and extends; an optional note in your words (up to 1,000 characters); Cancel and Link, which waits for a type. A type the two ends already share is greyed, "Already linked".
  - **Keys:** 1–5 choose, ↑ ↓ move, Enter links, Esc steps back to Link to… (or closes).
  - **After Link:** the new row is tinted with `selection` for 2 s, and a toast says "Linked · Undo". Linking a paper or a finding to an open lead resolves it (F-08).
  - **On the map** (step 1.7): the picker opens at a Shift-drag's drop, both ends known, while the line waits in `map-link-active-stroke`; Change type puts it in the link popover's place, the type chosen and the note kept, with Save.

  Cards: LinkTypePicker, LinkTarget (new); PaperViewFrame, FindingEditor, LinkPopover, MapControls, Menu, Toast. Canvas: "C11–C12–C14 · Links, related and attachments", rows 1 and 6. Refines D98, D195, D196.
- ✅ D200 **Links on a paper, grouped by type (C11).** Nikos chose, from three drawn on the sheet: **grouped by type** (B). Set aside: one list in type order (A) and grouped by paper (C).

  🟡 (my calls)
  - **Groups** in MapLink's order, empty ones left out; supports and extends split by direction, from this paper's side: "Supports" (from this paper), then "Supported by" (to it); likewise "Extends" and "Extended by". Each group's label: its glyph (turned round for the "by" groups), its words and a count, in the style of a finding's "Finding 1".
  - **A row:** the other end (a paper's title in the row style; a finding's or a lead's words in your words), then the first author and year ("Auld F et al. · 2017", compact, as the map's labels); "From your finding 3" when a finding of this paper holds the link; your note in your words with its rule, as the link popover shows it. The row opens the other end; More: Open, Change type…, Edit note (F2), Swap direction (one-way only), Delete (to Trash, "Moved the link to Trash · Undo").
  - **The note** is edited in place, ruled like a finding's block, and saved when you leave it (AS-10); Esc puts it back.
  - **A finding's own links** also sit on its card, under its blocks, as compact rows.
  - **Back:** after following a link, a Back button heads the paper view (and Alt ←) to return to the paper you came from, scrolled where you were.
  - **Keyboard:** the section is a grid (D156): ↑ ↓, → to More, Enter, F2, Del.

  Cards: LinkList (new); FindingCard, PaperViewFrame, Menu, Toast, EmptyState. Canvas: row 2. Refines D96, D156, D157.
- ✅ D201 **The Related prompt and the hint at save (C12, from step 1.6).** 🟡 (my calls; the plan's defaults)
  - **Where:** its kept place between Findings and Categories; open while processing and on an Inbox paper, folded once processed. On a paper nobody has started, it comes after the Abstract, with Links and Attachments.
  - **The top 5** papers or findings (08's score), never the paper itself, its own findings, what's already linked or Trash, as PaperRow's related variant: the row as everywhere, then **why** in plain words, the strongest first ("Similar meaning · cites this paper · same category: Melatonin"). A finding shows a graphite dot and its takeaway in your words.
  - **Link** opens the picker on the row, both ends known; **Not related** folds the row, with "Marked not related · Undo". A linked row stays, saying "Linked · Supports".
  - **States:** three still skeleton rows while loading (under 1 s); "Nothing more to suggest" once all are answered; "Nothing related yet".
  - **Logging (D66):** each answer with its features; what you leave unanswered is logged as "ignored", with nothing on screen.
  - **The hint at save:** on Find papers, under a saved paper, "3 related in your vault", which opens the paper with Related unfolded; only when there are some.

  Card: RelatedPrompt (new); PaperRow, PaperViewContent, Toast, EmptyState. Canvas: row 4. Refines D12, D66, D139.
- ✅ D202 **Attachments (C14).** Nikos chose, for a link attachment: **nothing fetched** (A): the row shows the link's domain and address and your caption; BioVault sends no request to the page until you open it, in your browser (D65; R-14). Set aside: fetching the page's title once (B).

  🟡 (my calls)
  - **The section:** after Links, before the Abstract; "+ Attachment" opens Add a link and Choose an image…; Ctrl V with the section focused pastes a link or an image; an image dropped on the paper view lands here.
  - **Rows:** a link (`attachment`, the domain, the address, your caption); an image (a 48 thumbnail, `size-thumbnail`; its name, type, size and date; your caption). Found via comes first, then newest first. More: Open, Edit caption, Copy link, Remove.
  - **Images:** PNG, JPEG, WebP and GIF; **over 20 MB asks first** ("Add anyway"); anything else is refused in words ("notes.pdf isn't an image … PDFs come later"). An image that can't be opened keeps its row. A link is checked on Add, never while typing.
  - **Removing** isn't Trash (F-13 lists papers, findings, links, leads and categories): "Removed dose-response.png · Undo".
  - **The viewer:** a dialog over the scrim, the image at its largest that fits, its caption, Open in your image viewer, Close; ← → between the paper's images.
  - **Found via at save:** on Find papers, "Add where you found it" opens a link field under the saved row; the link becomes the paper's first attachment and the Inbox row reads "found via reddit.com".
  - **On a finding:** its More gets Add attachment; its attachments show under its blocks.

  Card: AttachmentRow (new); PaperRow, FindingEditor, FindingCard, Menu, Toast, EmptyState. Canvas: row 5. Token: `size-thumbnail` 48. Refines D65, D139.
- ✅ D203 **The paper view's Links and Attachments, and the 12-link worst case (S5).** 🟡 (my calls)
  - **The order from step 1.5:** notices · state line · title · authors · journal and year · identifiers · labels · trial numbers · Findings · Related (1.6) · Categories · Links · Attachments · Abstract. A paper nobody has started keeps the Abstract first, then Related, Links and Attachments; at Process they move above it with Findings and Categories (D108).
  - **The worst case** (D168) is drawn at 560 and 480 as the whole scroll: 6 findings, 4 categories, 12 links in all seven groups (papers, a finding and a lead among the ends, two from this paper's findings), 2 attachments. Nothing overflows; titles and notes stop at two lines.
  - **The vault item** counts links too: "1 finding · 3 links" (PaperRow).

  Cards: PaperViewContent, PaperRow. Canvas: row 3 (with the window at L, linking from the Vault). Refines D108, D150, D168, D185.
- ✅ D204 **Export 4.** 🟡 (my call; the plan's default) Frozen at the end of this sitting: 193 tokens in 12 families and 18 type styles, sitting 11's twelve (D192, D194) and `size-thumbnail` (D202). Thirteen CSS variables added, none removed or changed; the generator needs no change. It **rides inside step 1.5's interface patch** at sitting 15, as Export 3.3 did inside step 1.4's (D187), since nothing builds on it before then. Files: `export-4/` (`tokens.json`, `EXPORT-4.md`, the `theme.gen.ts` it generates, `SHA256SUMS.txt`). The canvas's copy of the Design System is brought up to it.

  Refines D187, D198.
- ✅ D205 **Two follow-ups from the coding side's review (D189, D190).** 🟡 (my calls; the plan's defaults)
  - **PaperRow's Inbox row shows More only,** as sitting 13's boards and the build have it; Process stays in the paper view (D189).
  - **`unignoreSuggestion` left step 1.4's command contract** (D190): adding a suggestion already un-ignores it (D176). The contract (`step-1.4/sitting-13/command-contract.md`) now says so.

  Card: PaperRow (README and preview). Refines D176, D180.

**Sitting 14 adds one token** (`size-thumbnail` 48px, in `size`), which goes out with Export 4 (193 in all). The Design System has five new cards (LinkTypePicker, LinkTarget, LinkList, RelatedPrompt, AttachmentRow, group "Links, related and attachments"), eleven updated (PaperViewContent, PaperViewFrame, FindingEditor, FindingCard, PaperRow, LinkPopover, MapControls, SectionHeader, Menu, Toast, EmptyState) and the README section "Links, related and attachments". The canvas has the page "C11–C12–C14 · Links, related and attachments (sitting 14)" with 38 boards.

### Design sitting 15 (2026-12-22)
- ✅ D206 **Where leads wait: a Leads group on the Inbox page (S10, C13).** Nikos chose it over leads mixed into the papers and over a page of their own. With many open leads, the **five newest show, then "Show 7 more"** (his choice, over showing all of them).

  🟡 (my calls)
  - **The group** sits above the papers in the Inbox page's list, under its own label and count ("Leads 12"), newest noted first whatever the papers' sort; the papers follow under "Papers 17". With no open lead, the page is as it was.
  - **The sidebar's Inbox count stays papers only** (F-04): a lead never makes the Inbox look unfinished.
  - **A row:** the map's ◇ at the dot's size, the claim in your words, "Lead · open · noted 3 Dec 2026 · 1 attachment"; More, F2, Del and Shift F10 as on other rows.
  - **"+ Lead"** in the page header, before Sort, puts a "New lead" draft at the top and opens it with its claim focused. Nothing is kept until the claim has text; Esc, or leaving with nothing typed, removes it.
  - The lead that is open always shows its row, also beyond the five.

  Cards: LeadCard (new); PaperRow, StatusMark, EmptyState. Canvas: "C13–S10–S8 · Leads and vault search", rows 1 and 2. Refines D27, D148.
- ✅ D207 **A lead opens in the paper view (S10).** Nikos chose it over opening in place, in its row. Its header has **More and Close only** (his choice, over a "Link to…" button there): linking is "+ Link", in Links just below.

  🟡 (my calls)
  - **The parts:** the state line ("Lead · open · noted 3 Dec 2026"), the claim as the heading, then Links and Attachments, as on a paper. Never evidence labels, categories or findings.
  - **The claim is edited in place:** click it, or F2; ruled as a finding's block; 1 to 1,000 characters, a count from 900; saved when you leave it, Esc puts it back, an emptied claim isn't saved. Enter finishes it, Shift Enter starts a new line.
  - **A new lead** saves as you type from its first character. Until then there is nothing to act on: no More, and "+ Link" and "+ Attachment" are disabled.
  - **More:** Link to…, Edit claim, Re-open (resolved only), Delete.

  Cards: LeadCard, PaperViewFrame, PaperViewContent, Menu. Canvas: rows 2 and 3. Refines D27, D140.
- ✅ D208 **Resolving, re-opening and deleting a lead.** Nikos chose the words: **how, by what the link says** ("supported by your finding 3 of Ferracioli-Oda 2013", "contradicted by Kennaway 2022"), over a plain "by …".

  🟡 (my calls)
  - **Resolved** by linking a paper or a finding to it, from either end and with any type (F-08); a link between two leads resolves neither. "Resolved · Undo". The ◇ and the claim step back, the count drops at once, and the row stays until you move on, then folds away (D148).
  - **From a lead, supports and extends point at it:** the evidence supports the claim. Swap turns them round.
  - **Re-open** keeps its links; "Re-opened · Undo". Deleting the link that resolved it opens it again too.
  - **Delete:** to Trash with its links (D53), "Moved the lead to Trash · Undo".

  Cards: LeadCard, LinkTypePicker, LinkList, Toast. Canvas: row 3. Refines D53, D148, D199.
- ✅ D209 **Add link starts a lead when the link isn't a paper's.** 🟡 (my calls; Nikos looked at the boards: "The rest look good") A link with a DOI or PMID adds the paper, as before (D159). Any other says so ("No DOI or PMID in this link. If it's a paper's page, copy its DOI from there; any other link can start a lead.") and offers **New lead**: the Inbox page opens with a new lead holding the link. Leaving it without a claim asks first: "Discard this lead? Its link goes too."

  Card: PasteDoiPopover. Canvas: row 4. Refines D159.
- ✅ D210 **Leads on the map (step 1.7).** 🟡 (my calls; as D209) The ◇ of an open lead near what it links to; a resolved one fades to `map-lead-resolved-alpha`; "New lead here" on the ground's menu opens a new lead in the paper view. Card: MapNode. Canvas: the two map boards. Refines D98, D195.
- ✅ D211 **Vault search: one list, each row says what matched (S8, step 1.6).** Nikos chose it over two groups (what matches your words, then what is similar in meaning).

  🟡 (my calls)
  - The search row heads the Vault pane; from Home's box in My vault too. Keyword and meaning together, best match first; at most 200.
  - Under each title, the field and a snippet with your words in 600 ("Finding 2 · Takeaway"), or "Similar meaning". A finding's match sits on its paper's row and opens at that finding. Leads are among the results; any filter leaves them out.
  - In a category, the search covers it and its sub-categories, with a way to search all of the vault.

  Cards: VaultSearch (new); ListPane, VaultFilterBar. Canvas: the eight S8 search boards. Refines D122, D186.
- ✅ D212 **Two rules the audit wrote down, and the audit itself.** Nikos asked for an audit of everything new before the patch, "so I can be sure that the design language and principles still apply to everything on the app". It read 175 boards (sittings 10 to 15), 39 cards and the app as built, by script and by eye.
  - **Tints on content are square**, edge to edge in lists and `space-2` past the text in the paper view. Corners belong to controls and surfaces. (Nikos pointed at the rounded selected finding.)
  - 🟡 **A row's main line is 16/22, whoever wrote it:** a title in `paper-title-row` (500), your words in the reading face's italic (400). Your words read or written in full are 16/26.
  - The findings and their fixes are in `audit-report.md`: 73 boards and 34 cards on the design side, 17 items in the app (D213). No token changed.

  Refines D133, D154, D185.
- ✅ D213 **Step 1.5's interface patch.** 🟡 (my calls, as D180 set it up) `step-1.5-interface.patch` (base `37382d3`), against `command-contract.md`: typed links, leads and attachments (D199, D200, D202, D203, D206–D209).
  - **It also carries:** Export 4 (D204); the title bar (D192); the picker's + without its circle; the app icon from the master (D191, D109), Windows only; and the audit's 17 fixes to what is already built (D212).
  - **Three changes to the window's settings:** `decorations` off, for the title bar; Tauri's own file drop off, since on Windows it takes over the page's drag and drop, which dropping an image needs and which step 1.4's drags need too; `data:` images allowed.
  - **Not in it:** vault search (1.6), leads on the map (1.7), and Snap Layouts' flyout on hovering Maximise, which D192 allows and only Windows code can add.
  - **Where the build was right, the boards moved:** a site without "www.", your words at 16/22 in the picker's header, a new lead with nothing to act on yet.

  Refines D109, D180, D187, D192, D198, D204.

**Sitting 15 adds no token** (193, Export 4). The Design System has two new cards (LeadCard, VaultSearch, group "Leads and vault search"), and most others touched by the audit. The canvas has the page "C13–S10–S8 · Leads and vault search (sitting 15)".

### P1 step 1.5: the handover (2026-12-22)
- 🟡 D214 (my calls; the last point is human-owned, decided by Nikos) **Typed links, leads and attachments** (F-07, F-08). Step 1.5's interface patch is applied with Export 4, and the core is built to its command contract (D180, D213): 23 commands and migration 0006. The generated bindings match the patch's, apart from the order of two types and your words' versions (last below).
  - **The contract's three questions:**
    1. **Images as `data:` URLs: keep.** A 20 MB image takes 1.7 s to show in a debug build on the desktop, 40 MB 3.2 s; most images are far smaller.
    2. **`attachImage` in base64: keep.** 20 MB takes 0.8 s to attach, 40 MB 1.5 s, same build. The command runs off the main thread, so the window never stops answering (the longest frame was 0.3 s, at 40 MB).
    3. **When a removed attachment's file goes: the op log already decides.** Removing is a `delete` op and Undo a `restore`, so the row and the file stay. 05's purge (30 days, built in step 1.8) removes the row, and the file once no attachment names it. Trash never lists it.
  - **A lead's state is worked out when it's read.** It is resolved while its `status` says so *and* the link that resolved it shows. Deleting that link, or moving what it joins to Trash, opens the lead with no write of its own; Undo or restoring resolves it again as it was. Re-open writes the status alone.
  - **One link of a type per pair, whichever way it points.** Undo is held to it too: a link or an attachment isn't brought back if the same was made meanwhile. Links are hidden, not deleted, while an end is in Trash (D53).
  - **Link to…** matches the start of words, as the interface marks them. A finding matches on all its blocks' words and brings its paper's row. At most 100 papers and 100 leads. "Cafe" doesn't find "Café" yet; vault search settles that (1.6).
  - **Images** are named by their SHA-256 plus their type's extension, read-only, and checked against that name each time they're shown. A damaged or missing one is refused; adding the image again mends it.
  - **What the check on Windows found, all fixed:**
    - **One quick click on the title bar, as a touchpad's tap, stopped it from moving the window** until a restart. Tauri's `data-tauri-drag-region` starts a move on the press, and tao 0.38 then waits for a move that never ends. The move now starts when the pointer moves (`app/src/lib/window.ts`).
    - **A block dragged up onto its neighbour went nowhere:** it always landed after the block it was dropped on (step 1.4). It now takes that block's place, as Alt ↑ ↓ do.
    - **A drop could seem to do nothing:** the new row, or why there was none, was below the fold. The view now scrolls to Attachments.
  - **What works there:** the title bar's drag (the sidebar's head too), double-click and three buttons; an image, a PDF and a 24 MB image dropped on the paper view; a block and a category dragged; the viewer; a lead resolved and opened again; a copy of a schema 1 vault upgraded to 6. The files were dropped from a small test window, not from File Explorer.
  - **Left for later**, in the [roadmap](10-roadmap.md#carried-over-from-the-step-15-handover): the title bar under a dialog, Snap Layouts, Android's icon.
  - ✅ **Human-owned, decided by Nikos on 2026-12-22: a link's note, a lead's claim and an attachment's caption keep both versions** when two devices edit them, as your other words do. [05](05-sync-spec.md#merge-rules-per-data-type) named a link's note in two rows, "last writer wins" and "keep both", so it's out of the first; it didn't name the other two, so they're now in the second. Each carries its text's version (`note_version`, `text_version`, `caption_version`), and an edit sends back the one it started from, as `base`: `setLinkNote`, `changeLink`, `setLeadText` (which answers with the lead, since a claim is saved as you type) and `setCaption`. Words that arrive while you're in the field aren't taken, and a field left as it was saves nothing, so an old text never writes over a newer one; Change type… and Swap send no note unless you edited it. This departs from D213's contract, which sent no `base`.

  Closes D213's handover. Refines D53, D192, D199, D202, D208.

### CP-2, the Priority 1 checkpoint (2026-12-23)
- ✅ D215 **CP-2 is done, and G3 is confirmed (Nikos, 2026-12-22).** "I confirm G3: this list, the patch and the contract." CP-2 then checked the merged build against the hard accessibility rules, the usability test and the boards.
  - **What it found:** everything of Priority 1 is designed but first run (S9, sitting 16). Reading text is at 4.5:1 or more. The core flow didn't work by keyboard alone, and a retracted paper wasn't named everywhere; both are fixed (D216–D218). Of the usability test's 72 findings, 64 are fixed, 3 partly, and 5 were kept as designed.
  - **What comes next (Nikos):** step 1.6's interface patch first, then sitting 16, step 1.7's patch, sitting 17, and sitting 18 with step 1.8's patch. So each step of development finds its design ready. He chose it over starting with sitting 16, which nothing needs before 1.8.
  - **The next usability test is the M1 test (Nikos):** two weeks of daily use, once all of Phase 1 is built. None in between.

  Refines D165, D198. Closes D213's and D214's rows for the design side.
- ✅ D216 **A retracted paper's badge shows wherever the paper does.** Nikos chose the badge itself, as on the paper's own row, over its words alone: in a paper's Links, on a finding's card, in Link to… and the type picker, and on a lead it resolved.

  🟡 (my calls)
  - **All four retraction labels show**, as on a row: Retracted, Withdrawn preprint, Expression of concern, Correction issued. None and Unknown don't. It is the label the row shows, so your own correction comes first (D144).
  - **Where:** in Links, Link to… and the type picker's header, it leads the line under the title; on a finding's card, it stands before the other end's words; on a lead, it ends the line that says how it was resolved. A lead at the other end has none.
  - **The core sends the label, not yes or no:** `End.retraction: Retraction` replaces `End.retracted: boolean`, which couldn't tell a withdrawn preprint from a retracted paper. The patch has this change in `core/biovault-core/src/links.rs`, with its test.
  - **The same rule for what comes next:** Related and vault search (step 1.6), the map's link popover (1.7).

  Cards: StatusMark, LinkList, FindingCard, LinkTarget, LinkTypePicker, LeadCard, RelatedPrompt, VaultSearch, LinkPopover. Canvas: C11-18, C11-19, S10-L-18. Refines D107, D158, D200, D208.
- ✅ D217 **P starts processing.** Nikos chose the key over keeping the button's six presses. With an Inbox paper open, P does what its Process button does, from the list or from the paper.

  🟡 (my calls) Never while you type, in a menu or a dialog, or in the category tree, where letters find a name. On a Greek keyboard, Π (the same key) works too. It is in the shortcuts dialog as "Process the open Inbox paper".

  Cards: PaperViewFrame, ShortcutsDialog. Canvas: S6-L-Keyboard, S1-L-Shortcuts. Refines D178, D184.
- ✅ D218 **The keyboard keeps its place.** 🟡 (my calls) Two rules, for everything in the app and everything still to come:
  - **When the control you're on goes away, focus stays put:** on the same row if it is still there, else on the nearest thing that is. So ↓ goes on after Save, and Esc in a row's More lands back on More. Of 54 actions tried by keyboard, 18 lost the place before; none does now. A click on empty ground still lets go of focus.
  - **F6 and Shift F6 reach every area that shows:** sidebar, list, page, paper view, a message with an action. With a paper open on the Inbox or Find papers, the list was skipped; and a message with nothing to press held F6 for its 5 seconds.

  Cards: the README's keyboard rules, AttachmentRow, LinkList. Refines D140, D156, D178.
- ✅ D219 **The title bar under a dialog, and what the build sent back.** 🟡 (my calls)
  - **The title bar under a dialog:** it dims with the page and keeps working. You can move, minimise, maximise and close the window while "Before you search" or any other dialog is open; focus stays in the dialog. At rest it looks as before.
  - **Three things off the cards, fixed:** placeholders in every field are `text-tertiary` (some had the browser's own grey, 4.49:1); keycaps are `text-secondary`; the words of an empty Link to… sit 12 lower, where the board has them.
  - **From D214, into the design:** a block dropped on another takes its place (FindingEditor); after a drop the view scrolls to Attachments (AttachmentRow); each edit of a note, a claim or a caption carries the version it started from (the command contract).
  - **For Phase 2's design:** two versions of a note, a claim or a caption, side by side: pick one or merge them. Sync brings that case.

  Cards: TitleBar, ShortcutsDialog, LinkTarget, FindingEditor, AttachmentRow. Canvas: T11-Windowed-Dialog. Refines D130, D192, D199, D214.

**CP-2 adds no token** (193, Export 4).

### P1 step 1.5: its development (2026-12-23)
- 🟡 D220 (my calls) **CP-2's patch is in, with what the cards and Windows still asked for.** `cp-2-fixes.patch` is applied, and `cargo test` writes the same bindings, byte for byte. The build was then compared with the step's cards and tried in the real window.
  - **Found in the real window, all fixed:**
    - **× lost the words you were typing.** With D219's patch a press on the title bar never took the focus, so the window closed before a link's note was saved. Now only an open dialog keeps the focus; otherwise the press leaves your field, which saves it.
    - **A press beside a dialog's controls let the focus out:** Esc did nothing, and Tab went on in the page behind. A press on the scrim now changes nothing, and one on the dialog's own words keeps the focus in it.
    - **A row you moved on from vanished instead of folding away** (D148, D206) when the next row was of the same kind: a processed paper, then another paper (since step 1.4), or a resolved lead, then another lead.
    - **The viewer's Close tooltip** stayed where Close had been before the image loaded. A tooltip or menu now follows its control when its dialog changes size.
  - **From the cards, where the patch and the build lacked it:** a letter jumps to a menu's next item starting with it (Menu); a deleted link's row folds away (LinkList); link and attachment rows are 4 apart, as LinkList and AttachmentRow say, though the board draws them touching; Link to… and the picker sit 8 from their button (LinkTarget); the drop target's icon is 24; a resolved lead's claim in Links is `text-secondary`; the tint on a finding a link led to fades after its 2 s.
  - **For the keyboard and screen readers:** F6 lands on a lead's claim, as it does on a paper's title. A link row's name ends with whichever of the four labels its badge shows, not only Retracted and Withdrawn preprint.
  - **"Franco De Crescenzo" reads "De Crescenzo F"**, not "Crescenzo FD": a capitalised particle belongs to the surname when a given name stands before it, so "Di Wang" is still "Wang D". **Known limit:** a middle name spelled like one ("Hung Van Nguyen") now joins the surname. Keeping the family name the sources send would settle both.
  - **Kept as it is:** the picker's Link button is `disabled` until you choose a type, like every other button in the app, where its card says `aria-disabled`. Change type's one line with both ends has no badge.

  Refines D148, D149, D199, D200, D206, D216, D218, D219.

### P1 step 1.5: the review of its branch (2026-12-23)
- 🟡 D221 (my calls; Nikos asked for a review of the whole branch, then for all ten of its fixes) **Your words are safe however the window closes, and refusals say what they are.**
  - **Closing the window leaves your field first,** which saves it: Alt F4 and the taskbar's Close lost the link's note, the lead's claim or the caption you were writing. × already did (D220).
  - **A note's or a caption's field stays open while another window is in front,** as a claim's and a finding's do.
  - **Link to…: Enter waits for the rows of what you typed,** never picking one of the search before.
  - **A paper or a lead shows only its own links.** The last one's stayed until its own arrived, and for good if they failed to load.
  - **An image that couldn't be kept says so:** "Couldn't add figure.png. Nothing changed." "… isn't an image" is only for a file whose content isn't one, so `attachImage` answers `null` for it and fails for anything else. This departs from D213's contract.
  - **An Undo the core refuses says why:** the same link was made or attached again meanwhile (D214).
  - **A link typed "Https://…" opens,** as attaching it already allowed.
  - **Text fields grow by CSS** (`field-sizing: content`), in place of four copies of a script. It needs WebView 123 or later (2024).
  - **Left for step 1.8,** in the [roadmap](10-roadmap.md#carried-over-from-the-step-15-handover): the purge also removes an image file no row names.

  Refines D199, D200, D202, D207, D213, D214, D220.

### P1 step 1.6: its interface patch (2026-12-23)
- ✅ D222 **Related suggests open leads too.** Nikos chose it over papers and findings only (D201), since docs/08 compares leads as well. A lead takes one of the five places, says why like the rest, and linking it resolves it (D208): its row stays and says "Linked · Supports · resolved this lead".

  🟡 (my calls)
  - **Only what is close enough,** five at most: fewer, or none, is a good answer. How close is the coding side's to set with docs/08's evaluation set; the hint at save counts the same way.
  - **"Not related" holds for good** for that pair, from either end, unless you Undo.
  - **"Ignored" (D66) means you had it on the screen:** at least half of the row, for a second, with no answer when you leave the paper or close the window. What you never scrolled to isn't logged.
  - **Nothing moves under you.** The rows never re-rank; what arrives later joins the end; and if your pointer or caret is further down the paper, the paper scrolls by as much as Related grew. After Back from a suggestion, the rest are there at once.
  - **The hint at save** comes with "Add where you found it" as one line, once your vault has answered, and goes once you've used it.

  Card: RelatedPrompt. Canvas: C12-02, C12-06, C12-08. Refines D12, D66, D201, D208.
- ✅ D223 **What search and Related say while your vault is being read, and search by author and year.** Nikos chose both:
  - **A line in place,** over a card in the sidebar: "Still reading your vault for meaning: 40 of 66 papers", under a search's caption and under Related's rows. 🟡 It shows only once the reading has gone on for 1.5 s, so saving one paper doesn't blink it. When it ends, new results join the end, and in search the line says "Your whole vault has been read for meaning." until the next search, so the rows under it stay where they are. Without the model's files: "Search by meaning is off: its model isn't installed."
  - **Vault search finds papers by their authors and year too:** "riemann 2023" finds the guideline. F-10 had left them out, and Link to… already finds by them. The row says "Authors" with the names, or "Year".

  🟡 When your words are in several places, the row names the first of: title, takeaway, key result, note, abstract, authors, year.

  Cards: VaultSearch, RelatedPrompt. Canvas: C12-09, S8-L-Search-9, -10, -11. Refines D39, D201, D211.
- ✅ D224 **Step 1.6's interface patch.** 🟡 (my calls) Built from the cards and boards of D99, D201 and D211, against `command-contract.md`: seven commands and one event.
  - **Home's switch** (D99) starts on the one you used last on this device; the very first time, Find papers.
  - **`/` goes to the nearest search:** the open Vault pane's, Home's box on Home, otherwise Find papers'. **Ctrl F** is the open pane's, and is in the shortcuts dialog.
  - **Esc** clears the words, and again leaves the field for the list; ↓ goes to the first result and ↑ comes back.
  - **Found on the way, and mended:** following a link to a finding while Findings was folded showed nothing (step 1.5); the button of a compact empty state stands under its words, as S8's boards draw it, not centred; a button's words inside an empty state are `text-primary`, not grey; seven boards still drew the category + with its circle (D193).

  Cards: SearchField, ShortcutsDialog, VaultFilterBar, EmptyState. Canvas: S1-L-Shortcuts, C12-01 to -06, S6-L-Related. Refines D99, D140, D178, D193, D198.

**The patch adds no token** (193, Export 4).

### P1 step 1.6: the handover (2026-12-23)
- ✅ D225 (my calls; Nikos approved the parts marked **human-owned** in D226) **Step 1.6's patch is in and the core's commands are built to its contract.** `cargo test` writes the same bindings, byte for byte. The build was tried in the real window on a test vault: search, Related, Link, Not related, their Undos, and what each leaves in the log. **The contract's four questions:**
  - **1. How close is close enough: the cosine itself, 0.91 for a paper, 0.90 for a finding or a lead,** or a direct citation either way for a paper. The score only orders. The contract proposed a score of 0.5, but docs/08 makes `sim` a percentile, which says who is closest *here*, and someone always is: 18 papers on 18 topics still got 2.7 suggestions each, over half of them unrelated.
    - **Measured on a stand-in,** since Nikos's vault is still empty: 248 PubMed abstracts on 18 topics, 255 pairs with a citation between them, 20 leads and 18 findings written for it, read by the app's own model. At 0.91, 96% of the citing pairs pass, 83% of those on one topic, 14% of neighbouring topics and 0.7% of unrelated ones. **Provisional:** check it again on docs/08's 50 papers of his own.
    - **`sim` is ranked within its kind.** A claim or a takeaway scores lower for being short, so ranked with whole abstracts a topic's lead reached the top five for 2% of its papers; ranked among leads, for 60%.
    - **A paper not read yet, or no model:** only papers, when their details alone reach 0.20, half of what details can score.
    - The hint at save counts the same way, as it asks the same command.
  - **2. An Undo is a fourth decision, `undone`,** a copy of the answer it takes back. **The last event of a pair counts,** not of each showing: that needs no id for a showing, and it covers an `ignored` answered later. **Human-owned:** how training reads the log.
  - **3. `deleteLink` logs `undone` itself,** whenever the link came from a suggestion. So `restoreLink` logs `linked` again, or a link brought back would read as undone.
  - **4. Nothing is wasted by not asking again while you type.** A paper's own findings are never its suggestions, and reading them again serves other papers and search. Only a category you add would change its own list, at the next opening.

  **Search:**
  - **What has all your words comes first,** what only means the same after it: at least 0.76 to the query, the closest 20. Among those with your words, words and meaning rank together. This floor lets some strangers in: "football results" found one finding out of a handful.
  - **The word you're typing is also found by its start,** while it matches nothing whole ("insom"), which the contract doesn't have: without it the list would empty at every pause. **Known limit:** the index holds stems, so "sorenes" finds nothing until "soreness".
  - At 1,000 papers and 2,000 findings, search takes 48 ms and Related 31 ms.

  **The model:**
  - **Its files are read from `models/` in the app data folder,** each checked against the repository's `SHA256SUMS` before it's loaded, and looked for every 5 seconds while they're missing. A paper saved in the test window was read and had its suggestions within 47 ms.
  - Findings and leads are read once nothing has changed for 3 seconds.
  - A fingerprint is kept with the checksum of the model that made it, which says the variant too, so [03](03-data-model.md#fingerprint-d39-d52-d61)'s `variant` and `node_kind` aren't stored.

  **Human-owned, for review:** the `not_related` set and the `append` action in `src/oplog.rs`, which [05](05-sync-spec.md#operation) doesn't have yet.

  Refines D39, D66, D176, D201, D211, D222–D224.

### P1 step 1.6: built (2026-12-23)
- ✅ D226 (parts 1 to 4 are Nikos's; the rest my calls) **Step 1.6 is built.**

  **Nikos's answers:**
  - **1. Human-owned, approved as built:** the `not_related` set, whose Undo takes away only the marks it had seen, and `append`, which only ever adds. [05](05-sync-spec.md#operation) has both.
  - **2. Human-owned: the last answer counts.** Training reads the latest event of a pair, from either paper. An Undo is no answer, neither a yes nor a no ([08](08-ml.md#4--your-own-link-model-p3-d66-d70)).
  - **3. SPECTER2's files come inside the Windows installer,** so nothing is fetched, also not at the next usability test. The installer is 198 MB, 265 MB of model files once installed. They are listed in `tauri.installer.conf.json`, used only by `npm run installer`: Tauri refuses to compile when a listed file is missing, and CI and a fresh checkout have none. That build stops when a file isn't the one `SHA256SUMS` lists. The license goes with them, with what was changed. The app looks beside itself first, then in its data folder.
  - **4. D225's floors stay, provisional,** until his vault has about 50 papers. Then they're checked on [08](08-ml.md)'s evaluation set.

  **From earlier steps:**
  - **A half-typed word is found at every letter** ("sorenes"). While the last word matches nothing whole, the texts its start hasn't found are read for words it starts. A second index would do it too, but doubles the work of every save. At 1,000 papers search takes 59 ms at most.
  - **Link to… folds accents** ("cafe muller" finds "Café… Müller"), its marks too. It compares words as vault search does, so "au-lait" is two words.
  - `ort` 2.0, tauri-specta 2.0 and specta 2.0 still aren't released, so their rows wait.

  **Compared with the cards and the 22 boards of D222–D224,** and tried in the real window from the files the installer packs. Fixed:
  - In an author match only the surname is marked ("**Riemann** D"), not the initials with it.
  - **A scrolled paper jumped by 28 px when "Looking up details…" went,** which hid Related's heading after the hint at save. While empty, that line left the page's flow, and then the browser doesn't keep your place. Now it stays in the flow, with no height.

  **Differences kept:**
  - The boards mix "Similar meaning" among the results with your words; the build puts it after them (D225).
  - A finding found by meaning says "Finding 2 · Similar meaning", where the card has "Similar meaning" alone: the row opens at that finding.
  - Filters narrow the 200 results a search sends, so in a large vault a match past the 200th needs more words, not a filter.

  **Tried for the first time in the window:** the hint at save (0.4 s after Save), and closing with unanswered suggestions, by × and by what Alt F4 sends: both logged them as ignored. **Not tried:** running the installer itself, and Android.

  Refines D66, D84, D211, D222, D223, D225.
- ✅ D227 (my calls but the first; Nikos asked for a review and an audit of the step, then for all nine fixes) **Search says only what is there, and in Greek too.**
  - **Human-owned, Nikos's: a link made by hand is an answer too,** given when it was made. A pair set aside and linked by hand later is a positive ([08](08-ml.md#4--your-own-link-model-p3-d66-d70)).
  - **A finding you emptied is no longer found by what it said.** Its fingerprint stays, so search by meaning, Related and the reader skip a finding with nothing in it. An empty line is nothing, by the rule that decides whether a takeaway is there.
  - **Vault search ignores Greek accents** ("υπνος" finds "ύπνος"), also in capitals. SQLite takes them off Latin letters only. A word that matches nothing whole is looked for in the texts, by its start; until now only the last word was. So "insom melatonin" finds insomnia too, as Link to… does.
  - **Link… works while Related asks again** after Back: the picker had lost its row and said "Couldn't save the link".
  - **An open dialog keeps the focus:** Ctrl F, `/`, `?` and F6 went to the page behind it.
  - **Authors are shortened in one place,** the interface. For a match in the authors, `searchVault` sends every author whole, a piece each. This departs from step 1.6's contract.
  - **The tests that need the model files are a step before an installer** ([09](09-testing-and-release.md#building--installing)): nothing else runs the reader's loop.
  - **The model that reads papers is let go after a quiet minute,** and loaded again when something is unread. The query model stays, so search never waits. On the phone (A069, debug build) the app takes 200 MB without the models, 493 MB with both and 380 MB after that minute. The first save after it is read in 0.64 s on the desktop, inside the 0.8 s Related waits. The phone needs 1.4 s for the load alone, so there Related asks again when the reading is done.

  **Found on the phone, not fixed:** the Android app closes at start since step 1.3 ([roadmap](10-roadmap.md#carried-over-from-the-step-16-handover)).

  Refines D66, D200, D211, D225, D226.

### P1 step 1.7: its interface patch (2026-12-23)
- ✅ D228 **The map stays behind Home in both scopes, and step 1.7 comes before sitting 16.** Nikos chose both:
  - **Home's map stays when Find papers is chosen.** Since D122 it faded away then. The words in the box say where you're searching, and Home no longer changes behind you as you switch. 🟡 The sidebar's Home row stays selected too: you're still on Home.
  - **The order from here:** step 1.6's development (done), step 1.7's patch and development, then sitting 16, sitting 17, and sitting 18 with step 1.8's patch, then M1's two-week test.

  Canvas: Grid-S-Home-Find. Refines D102, D122, D145, D215.
- 🟡 D229 **How the map and the panes work together** (my calls)
  - **The panes open over the live map.** Closing the Vault or Categories pane leaves you on the map, not on Home.
  - **One search and one set of filters** for the map and the Vault pane. What the open list shows is what stays bright. Enter in the docked bar opens the pane with your words: the list of matches. Going Home clears both.
  - **Focus mode keeps the paper and its direct neighbours bright.** docs/07's two-step version, with its toggle, is left out: in a linked vault two steps are most of the map.
  - **Esc or × ends focus mode; a click on the ground doesn't,** so a pan that turns out to be a click costs nothing. Opening a lead, a new one included, is focus mode too.
  - **The camera goes to the paper you open, at the same zoom.** From the keyboard it cuts instead of easing, as lists do (D156).
  - **The first layout is done before you see it,** with no animation. **Tidy up keeps the geography:** each group starts from where it is.
  - **A paper you process settles beside what it's linked to once you leave it,** never while it's open. A pinned one stays.
  - **Until you first open the map,** the picture behind Home follows the window's size. After that nothing rescales it (D134).
  - **On a narrow map** the docked bar gives way between 640 and about 840 of visible map, so it never meets the Legend button; under 472 the button stands above it.
  - **On the map, a screen reader hears "Processed: " and the title,** since there's no toast there.
  - **The map's keys are in the shortcuts list:** six lines, and Shift F10 opens a dot's menu too.

  Cards: MapControls, MapNode, ListPane, ShortcutsDialog. Canvas: S1-L-Shortcuts. Refines D33, D73, D93, D122, D134, D136, D156, D171, D178, D195.
- ✅ D230 **Step 1.7's interface patch.** 🟡 (my calls) Built from the cards and boards of D169–D172, D194–D196 and D210, against `command-contract.md`: three commands.
  - **Each label is one small picture,** painted once from the interface's own fonts, not `BitmapText` (D126): the halo lies under all of its lines, and Greek, Chinese or Arabic titles fall back as they do everywhere else.
  - **Every shape is drawn in its true colour from one sheet,** so nothing is tinted and D126's lost alpha can't happen.
  - **A finding with links of its own faces them,** so its line never crosses its paper.
  - **The focus ring is always outside the halo,** which grows with the dot; a label starts past the ring or the pin.
  - **Two libraries:** PixiJS 8.24 (MIT) and d3-force 3 (ISC), with nine small ones PixiJS brings. All inside the licence policy; their rows are in `THIRD_PARTY_NOTICES.md`.
  - **Found on the way, and mended:** a long dialog in a short window ran off its foot, and now scrolls inside; a page's empty state had its title at the wrong size, its words off centre and its parts too close (EmptyState); two boards gave its line 400 where the card says 360.

  Cards: MapLabels, MapNode, MapLink, Toast, Sidebar. Canvas: S7-01-Empty, S7-11-WebGL. Refines D72, D86, D126, D169, D194.

### P1 step 1.7: the handover (2026-12-23)
- ✅ D231 (my calls but the first answer, which Nikos approved) **Step 1.7's patch is applied, and the core answers its contract:** three commands, and `map_position` for where each dot sits (schema 8). The bindings the core generates are the patch's own.

  **The contract's three questions:**
  - **1. Tidy up is logged as one operation a dot:** `set_field`, field `place`, value `{x, y, pinned}`, on the paper or lead. A dot that didn't move writes nothing. **Human-owned, approved by Nikos on 2026-12-23 as built** (`apply_place` in `src/oplog.rs`); [05](05-sync-spec.md#operation) has it. The rule stays last writer wins, on the whole place.
    - Tidying 1,100 dots takes 30 to 45 ms and adds 312 KB to the log. Its Undo adds as much.
    - One operation for all of them would take about a quarter of that. But every rule of 05 finds an entity's operations by its id, and such an operation would belong to none: the last writer of a dot, the purge and the simulator would each need an exception.
  - **2. Two devices laying out the same vault at once: accepted,** as the contract proposes. Each dot goes to its last writer, so both devices always end with the same map. If both had the same data there is nothing to mix either: the layout has no chance in it, and `map` answers in the same order on both, which a test holds. A mix needs vaults that differed; Tidy up mends it, and P2 looks at it again.
  - **3. `map` is quick enough whole:** 56 to 84 ms at most in the core, with 1,000 papers, 2,000 findings and 3,000 links, and 94 to 99 ms until the interface has it. More than half is reading the paper rows, abstracts included, which the [roadmap](10-roadmap.md#carried-over-from-the-step-14-handover) already has a fix for.

  **Where the build departs from the contract:** whether the Leads layer shows is kept on this device, in `local`, until step 1.8 builds the synced settings, as the contact email is (D151).

  **Fixed in the patch:** a dot you put down while Tidy up was laying out jumped to the layout's place, and stayed pinned there. At 1,000 papers that is a window of 2 seconds.

  **Tried in the real window** on a made-up vault of 1,000 papers, 100 leads and 3,000 links: the first layout is there 2.7 s after the page. Zooming, panning and dragging keep the screen's 75 frames a second, with none dropped. Tidy up moved every dot but the pinned one, and Undo put all of them back. After a restart each dot was where it was left. **Not tried:** the phone, and the cards one by one.

  Refines D73, D86, D195, D230.

### P1 step 1.7: built (2026-12-23)
- ✅ D232 (my calls) **Step 1.7 is built.** Nothing was left to ask: the design had settled every question.

  **From earlier steps:**
  - **A list row is read without its abstract and references** (`ROW` in `src/papers.rs`). With 1,000 papers `map` takes 40 ms at most, where D231 measured 56 to 84.
  - **The map lights and counts every match of a search,** not only the 200 a list shows: `search_vault` also names them all (`matches`). The list itself still filters its 200.
  - `ort` 2.0, tauri-specta 2.0 and specta 2.0 still aren't released, so their rows wait.

  **Compared with the cards and the boards of D169–D172, D194–D196, D210 and D228–D230,** and tried in the real window on a made-up vault of 120 papers in three groups. Fixed:
  - **A new vault's first map was tiny, in a corner.** Its first papers are saved on another page, and the map was framed while it was hidden and had no size. Now it is framed only while it's seen, and again with each change until you first open it (D229). A restart hid this, so nothing had shown it before.
  - **A new dot fades in from nothing** as it grows. It started at a third of its strength; with reduced motion it was simply there, and now it fades without growing (D124). Its links and its ring come with it.
  - A dragged dot keeps its retracted ring.
  - **A line's popover, and the type picker, stay inside what you see of the map,** 8 from the point (LinkPopover, LinkTypePicker). They could lie over the paper view.
  - Changing only a link's note there showed the old note until you opened it again.
  - A key puts away the hover card, which no longer says where the pointer is; with reduced motion the card shows at once (MapHoverCard).
  - Zooming with the wheel closes a line's popover and lets the line rest.
  - Frame all, pressed while Tidy up is still moving the dots, frames where they come to rest, not where they are on the way (MapControls).
  - Titles overlapped after Tidy up: they were chosen while the dots still moved. Now the dots come to rest first, as the camera already did (D194).
  - Shift F10 on a lead you're still writing offered Link to… and Pin, for a lead the vault doesn't have yet. It opens the ground's menu, and the lead is announced as "New lead".
  - A paper with no title is announced as "Untitled".
  - **The map draws itself again when the graphics card comes back** (after sleep, or a driver's restart). It stayed empty until something moved.

  **Differences kept:**
  - Enter on the map eases the camera, as a click does. D229's "from the keyboard it cuts" is about ↑ ↓ in a list, which swap papers quickly (D156).
  - One board cuts a title inside a word ("for the trea…"); the build cuts between words, as the others do.

  **F-12's "done when"** holds on the last build: with 1,000 papers and 3,000 links, zooming and panning keep the screen's 75 frames a second with none dropped, and after a restart every dot is where it was. That Tidy up keeps pinned dots in place was seen in D231, and tests check it.

  **Not tried:** the phone (step 2.2).

  Refines D73, D124, D171, D195, D211, D226, D229, D231.

- ✅ D233 (my calls) **Step 1.7's closing review.** Nikos asked for a review of the whole step before closing it, and for every finding to be fixed. Each bug has a test that failed first.

  **Two rules say more now:**
  - **Undo after Tidy up leaves a dot you put down since.** Tidy up moves nothing pinned, so a dot pinned by then is your own doing, and its Undo isn't about it (D195).
  - **A paper processed on a page without the map settles at once, and again with each link you add there.** Nobody sees it move. The map knew only what was open on the map, so in the Inbox the dot went early and links added after that didn't count (D230). Waiting there until you leave it would lose the move if you close BioVault first. On the map it waits as before, now also when the paper is open at one of its findings.

  **Fixed:**
  - After following a link in the paper view, opening again what you came from did nothing: on the map its dot was selected while the paper view kept the other paper. The same from the lists, since step 1.5 (D200). Each opening now starts a new way back.
  - "See it on the map" played again, and moved the camera, each time you came back to the map. D136 says once.
  - A dot you hold stays under your pointer while the vault changes or Tidy up ends. It went back, and was pinned there.
  - On the map a dot didn't fill when its moment had waited for you to stop typing and nothing else changed after that (D184).
  - Home → Map → Home within one move cut the way back short (D145).

  Refines D136, D145, D184, D195, D200, D230.

### Design sitting 16 (2026-12-23)
- ✅ D234 **Settings is a dialog** (Nikos), over whatever you were doing.
  - 🟡 800 × 720, or the window less 48 above and below: seven sections on the left (General, Sources and keys, Keyboard shortcuts, Stats, Export and import, Trash, About), the open one on the right, Close at the foot. One size for every section; only the right side scrolls.
  - 🟡 The gear opens it at General. A notice's "Sources and keys" link opens that section, with the focus in the field it means.
  - 🟡 The sections are one Tab stop: ↑ ↓ open them at once, Tab goes into the section.
  - 🟡 **What will sync** (from Phase 2): the name, the email, the Leads layer. The keys, both widths and the search history stay on the device.
  - Trash and Export and import have their places; their contents come at sitting 17.

  Cards: Settings (new), Dialog, Sidebar. Canvas: S11-L-1 to S11-L-9, S11-S-1, S11-S-2. Refines D102, D142, D151.
- ✅ D235 **First run is three short steps, and there is one name** (Nikos). It replaces "Before you search".
  - **Steps:** 1, what BioVault is, the research-only notice and the privacy note; 2, your name (optional) and your contact email; 3, the OpenAlex and NCBI keys, both optional.
  - 🟡 **Later,** in step 2, goes to Home without the email. What you typed is kept, and the next launch opens at step 2, until there is an email. Searching works meanwhile; only Unpaywall's free copies wait.
  - 🟡 Each finished step is kept, so closing the app partway resumes at the first unfinished one. A vault set up before step 1.8 sees the steps once, with its email and keys filled in.
  - 🟡 It fills the window, on the map's dotted ground, with no sidebar; the card keeps one size, so the buttons don't move.
  - **One name** for Home's greeting and the sidebar: "Good evening, Nikos" and "Nikos's vault". 🟡 Up to 40 characters; always 's; too long for the sidebar, it is cut with "…" and its tooltip has the whole. The first Home after the first run always greets you by name, then about one time in three. Morning from 5:00, afternoon from 12:00, evening from 18:00.

  Cards: FirstRun (new), Sidebar, FormRow. Canvas: S9-L-1 to S9-L-6, S9-S-Keys, S11-Name. Refines D65, D102, D151, D161, D178.
- 🟡 D236 **No Save button: each setting is kept as you leave it** (accepted with the opening)
  - A field is kept on leaving it or on Enter, a choice at once. "Saved" shows at the end of its label's line for 5 s.
  - An email that isn't whole isn't kept, and says so: "Not saved: use a whole email address, like name@example.org." The last good one stays in use. The first Close stops there once, so you see it; the next closes.
  - A key its source refused says so under its field until it changes; an emptied field removes the key.
  - **Clear search history** clears at once, with Undo in the toast. With no searches it is off and says why.

  Cards: Settings, FormRow, SecretField, RecentSearches. Canvas: S11-L-2, -4, -5, -6, -7. Refines D146, D159, D161, D168.
- 🟡 D237 **The keyboard shortcuts are a section of Settings** (accepted with the opening): the same twenty-six, in four groups (Everywhere, In a list, In a paper, On the map). `?` and the sidebar's keyboard button open Settings there. The dialog of its own goes at step 1.8.

  Cards: ShortcutsDialog, Sidebar. Canvas: S11-L-8, S11-S-2. Refines D178, D229.
- 🟡 D238 **The paper view's and the list's widths are a choice as well as a drag** (accepted with the opening)
  - Narrow, Default, Wide. The paper view: 480, a third, up to 760. The list: 320, a quarter (320 to 400), 480.
  - The list's right edge becomes draggable, from 320 to 480. After a drag none of the three is chosen; a double-click on the edge is Default.
  - A window too small for the choice gives it what fits: the paper view keeps 480 and the map 240.

  Cards: Settings, ResizeHandle, ListPane. Canvas: S11-L-1, S11-L-3, S8-L-List-Wide. Refines D121, D123, D127, D161, D189.
- ✅ D239 **Licenses: a text file installed beside BioVault, and one line in About that opens it** (Nikos). The app itself shows no license text, so the scrolling licences dialog (D142) isn't built.
  - 🟡 The line: "BioVault is built with other people's open-source work. Open the notices." The file is `THIRD_PARTY_NOTICES.txt`; it opens in your text editor. If it can't: a toast, "Couldn't open the notices. They're in BioVault's folder."
  - 🟡 The file holds the full texts the roadmap's 1.8 row lists, and the fonts' and icons'. Written when the app is built, from `THIRD_PARTY_NOTICES.md`, so the two can't drift.
  - 🟡 About also has the version, the research-only notice and the privacy note, in the first run's words.
  - A phone has no folder beside the app: looked at again in Phase 2.

  Cards: Settings. Canvas: S11-L-9. Refines D63, D65, D142.
- 🟡 D240 **Stats are three plain figures with the counts behind them** (accepted with the opening): no charts, goals, streaks or history.
  - **Papers processed:** processed out of all your papers, Trash left out.
  - **Links per processed paper:** typed links that touch a processed paper or its findings, averaged; a link between two of them counts for both.
  - **Suggestions linked:** related suggestions you linked, out of those you've seen (D222). An answer you undid doesn't count.
  - **No data yet** is "—" and what brings the figure. 0% is a figure. Rounding never says 0% or 100% unless it is ("<1%", ">99%").
  - Loading shows still shapes, only after 160 ms; a failure says so once, with Retry.

  Cards: StatTile (new). Canvas: S14-L-1 to S14-L-5. Refines D78, D222.

**Tokens (🟡, with D234 and D238):** `size-dialog-xl` 800, `size-dialog-xl-height` 720, `size-list-pane-max` 480. 196 in all; they reach the repo with step 1.8's patch and the final export.

### Design sitting 17 (2026-12-23)
- ✅ D241 **Trash is one list in Settings, and only the 30 days delete for good** (Nikos: no Empty Trash for now). Emptying by hand needs a sync rule, since the phone could still hold what you emptied or bring it back; it is looked at again in Phase 2, with D164's true undo.
  - 🟡 Last deleted first, no filter, and nothing opens: a row says what it is, what comes back with it and the days left.
  - 🟡 A deleted paper is one row; its findings and links come back with it and aren't listed. Restoring something whose paper is in Trash too brings the paper back; a link brings back both its ends. A category's parents come back as D181 says.
  - 🟡 Notes and attachments aren't listed (D214): they have Undo only.
  - 🟡 Restore works at once. The toast says where it went, "Restored to your vault · Undo", and the focus goes to the next row (D218). Undo is a new delete, so its 30 days start again.
  - 🟡 A link is refused when the two got one of its type meanwhile; its row says so.
  - 🟡 "Less than a day left" replaces "0 days left: goes tonight". What has run out goes when BioVault starts and once an hour after.
  - 🟡 The row's marks (dot, ◇, glyphs) sit in one 16 wide column, so every row's words line up.

  Cards: Trash (new), TrashRow, Settings, DestructiveDialog (not used in Phase 1), Toast, EmptyState. Canvas: S12-L-1 to S12-L-8, S12-S-Worst, C6-Trash-rows. Refines D53, D139, D142, D156, D181, D214, D218.
- ✅ D242 **Export: your whole vault is one zip** (Nikos), with `vault.json` and the images; Markdown, BibTeX and RIS beside it.
  - 🟡 A button for each format; Windows asks where to save, with a dated name ready.
  - 🟡 Your API keys are never in an export. The whole vault's has your name, your email and Trash.
  - 🟡 Markdown, BibTeX and RIS take every paper out of Trash, processed or not.
  - 🟡 One export at a time; it says how far, can be cancelled, and goes on if you close Settings. Nothing half-written is left.
  - 🟡 "Last exported 3 Dec 2026" shows under your whole vault, kept on this device. There is no reminder.

  Cards: ExportImport (new), Toast. Canvas: S13-L-1 to S13-L-4, S13-S-Export. Refines D47, D53, D202.
- 🟡 D243 **Import: only into an empty vault, and you see what the file holds first**
  - Empty means no papers, leads or categories; what is in Trash doesn't count. Otherwise the button is off and says why, so the dialog that would have refused it (D142) isn't needed.
  - The file is read and checked, then a box says what is in it. Nothing is written until Import, and then all of it or nothing.
  - A name or an email you already typed stays; the file fills in what is empty.
  - Settings can't be closed while it runs.
  - It is only in Settings, not in the first run.

  Cards: ExportImport, Settings, Dialog. Canvas: S13-L-5 to S13-L-9. Refines D53, D142, D223, D235.
- ✅ D244 **In Markdown, categories are nested tags** (Nikos), with all papers in one folder, so a paper in several categories keeps them all.
  - 🟡 What each file holds, field by field, is in `export-formats.md`: one note for each paper and lead, its findings first, your takeaway set apart, links both ways in the app's words, images beside them.
  - 🟡 BibTeX and RIS have no volume, issue or pages, since the core doesn't keep them; Zotero can fill them in from the DOI.

  Canvas: S13-Files. Refines D53, D144.

**No new tokens** (196).

### The coding side's answers to sitting 17 (2026-12-23)
- ✅ D245 **The whole vault's zip carries the operation log, and an import replays it** (Nikos; **human-owned**, D77). He chose it knowing that the log also keeps the text of what the 30 days deleted, so the zip holds that too. This answers question 1 of sitting 17's `export-formats.md`, now [12](12-export-formats.md).
  - **Why not new operations with the old stamps, as proposed:** a `create` takes its date and its device from its own stamp, so each entity would get a second operation under an id the old device already used for other content. Once devices sync, one could pass for the other and edits could be lost. Also set aside: a new `import` operation that carries the old stamps. It leaves deleted text out, but it is one more rule for sync and the simulator.
  - **What it keeps:** every date, the device, the Inbox's order, each text's version and, for the timelapse, when each paper was processed. A new device's first sync in Phase 2 needs the same replay.
  - **Tried** on a made-up vault of 1,000 papers and 21,070 operations: the tables came out identical, and the next edit was stamped after all of them, by the new device. It took 3 s with the search index built once at the end, and 14 s with each text change updating it. The log was about 9 MB before compression.

  🟡 (my calls; the first two are **human-owned**, approved by Nikos on 2026-12-23)
  - **What is in this vault's Trash and also in the file becomes the file's (D243) by new operations,** stamped now, after the replay: its delete here is later than what the file has for it.
  - **A name or an email you already have is written again after the replay,** so it stays (D243).
  - **The log is `log.jsonl`,** one operation a line. `vault.json` stays: it is the copy other programs can read, and what the box counts.
  - **A lost or damaged image doesn't spoil a backup.** BioVault keeps an attachment's row without its image (D214), so the export names such images in `missing_images` and an import accepts them. Any other missing image still means a damaged file.
  - **References aren't checked,** since suggestion events outlive the papers they name. An operation that can't be applied refuses the file instead.
  - **A file from a newer schema is refused** as one from a newer BioVault: its log can name fields this one doesn't have.
  - **Question 2, the zip:** `zip` 9.10.1 (MIT) in the core, with Deflate only; the JSON is compressed, the images are stored as they are. It caught a changed byte, a cut-off file and a file that isn't a zip, and it passes the licence policy. Windows' save dialog needs `tauri-plugin-dialog` 2.9 (MIT or Apache-2.0) in `biovault-tauri`, not tried yet. Both come with step 1.8.
  - **Question 3, Undo of a Restore: a new delete, as proposed.** The old date put back would lose to the Restore when devices sync. Restore answers everything it brought back (a paper, parent categories, a link's ends), so Undo deletes exactly that.
  - **For sitting 18:** the words under "Your whole vault" say that the file also holds what was deleted for good, and S13-Files shows `log.jsonl`.

  Refines D53, D63, D181, D214, D241, D242, D243.

### Design sitting 18 (2026-12-23)
- ✅ D246 **The mark stands beside the name in two places** (Nikos): the first run's first step, and Settings, About. 48 tall, `space-4` from the words.
  - 🟡 Nowhere else in the app: not on Home (D197), in the title bar (D192) or in the sidebar.
  - 🟡 The wordmark is "BioVault" in the `wordmark` style, in `text-primary`: one style, one colour, one size. No drawing of it, no other colour, never stretched, never in accent. A headline that says the name in a sentence isn't the wordmark.
  - 🟡 The name is in one place in the interface's code, so changing it (R-13) is changing one word.

  Cards: FirstRun, Settings, the README's wordmark section, Logos. Canvas: S9-L-1-Welcome, S11-L-9-About. Refines D191, D197, D235, D239.
- 🟡 D247 **The words that D245 asked for**
  - Under "Your whole vault": "One zip with everything: papers, your words, links, leads, images, Trash, and the text of what was deleted for good."
  - Images your vault has lost are said where you export ("2 images are missing from your vault, so they aren't in it.") and again before you import. An export with some missing still counts as done.
  - An import shows a percentage, since it replays the log and not paper by paper.
  - S13-Files shows `log.jsonl`.

  Cards: ExportImport. Canvas: S13-Files, S13-L-1 to S13-L-9, S13-S-Export. Refines D242, D243, D245.
- 🟡 D248 **The final checks: every value in Phase 1's design is a token** (CP-3). Read by a script: 74 cards and the 305 boards after sitting 1's sketches, then every new screen of the patched app.
  - Fixed: 49 cards had no list of the theme keys they use; three buttons were under 24 on boards from sittings 8 and 11; one board still said "Paste DOI"; one caption was too faint.
  - What stays: the annotations' teal and white, which aren't the product's; text under 4.5:1 only on buttons that are off.
  - Nothing Nikos chose was changed.

  Cards: a "Theme keys" line on 49 cards; PageLayout. Canvas: C20-2-Filters, S7-07-Filtered, S3-States, S5-States, S1-L-Focus-Home. Refines D163, D212.
- 🟡 D249 **Step 1.8's interface comes as a tested patch** (D180), with its command contract and the final export (Export 5, 196 tokens).
  - In it: the first run, Settings with its seven sections, Trash, export and import, Home's greeting by name, and what was left for step 1.8: Try again and Show the vault's folder, a toast with Retry when a change can't be saved, and the list's edge that can be dragged.
  - Step 1.3's form and the shortcuts dialog go.
  - Windows' save and open dialogs are opened by the core, so the interface gets no new package and the window no new permission.
  - Restore answers everything it brought back, in one list; Undo sends that list back (D245).

  Cards: ResizeHandle, ListPane, FirstRun, Settings, Trash, ExportImport. Refines D159, D161, D180, D198, D238, D245.
- 🟡 D250 **What the build settled**
  - A retracted paper shows its badge in Trash too (D216).
  - Tab inside a dialog stops only where Tab should: a list of sections is one stop, not seven.
  - "Saved" beside a field never moves the field.
  - After the first run Home fades in; the card doesn't fade out separately.
  - An export and an import are said to a screen reader once at the start and once at the end, not at every step.
  - More failures have words: a file that can't be read, a vault that isn't empty any more, an import that failed.
  - At 1280 wide the list has no room to be dragged: it keeps its 320, so the map keeps its 240.

  Cards: TrashRow, FirstRun, ExportImport. Canvas: S12-L-3, S14-L-4, and Home behind Settings now sits where the app has it (D145). Refines D140, D145, D216, D235, D236, D243.

**No new tokens** (196).

### P1 step 1.8: built (2026-12-27)
- ✅ D251 (my calls but the three **human-owned** rules, which Nikos approved) **The coding side's handover of step 1.8.** The patch is applied and the core built to its contract. The bindings come out the same, but for one comment that was out of date (where the Leads layer is kept).

  **The contract's three questions**
  - **`brought` is enough for a category.** Deleting it again takes its live sub-categories, the ones it had gone with; one deleted earlier by itself stays in Trash, untouched. A test holds that.
  - **One more refused restore:** what you choose is gone for good meanwhile, since the purge runs once an hour. It says "It isn't in Trash any more: its 30 days are over." Something already back isn't refused: it answers `Back` with itself.
  - **A percentage isn't needed for the check.** With 300 MB of images, 1,000 papers and 9,300 operations, on the owner's PC (release build, SSD): export 0.7 s, check 2.1 s, import 3.0 s. "Checking the file…" with Cancel is enough.

  **Human-owned (D77), approved by Nikos on 2026-12-27 as built:**
  - **Settings that sync are one entity,** `setting`, whose id is all zeros, so two devices never make two of them. It takes `set_field` only; the last writer wins for each field ([05](05-sync-spec.md#operation)).
  - **The log is the purge's tombstone:** what has operations and is in no table was purged. No list of its own, and no purge queue in [03](03-data-model.md).
  - **An import into a vault with a past** (things in Trash, say): every field of the file's own entities ends as the file has it, by new operations; what you had put on them here goes to Trash; a category move that would make a ring is skipped, not a reason to refuse the file.

  **Where the build departs from the contract or the patch**
  - The box before an import counts from the log, tried out in memory, not from `vault.json`: the same numbers, and a log that can't be applied is found before anything is written.
  - An export's line reads "Exporting…" until its size is known; it read "0 of 0 MB" for a moment. Its last step is always told, so it doesn't wait at "126 of 216 MB" while the disk finishes.
  - The dialog plugin is left out of the Android build: it can't pick a folder there, and its Android half would have to be built in (D227). Export and import on the phone need their own way when its Settings come. The bridge compiles for Android as it is; no phone build was made.

  **My calls**
  - **The notices** (D239): `npm run installer` writes `THIRD_PARTY_NOTICES.txt` from `THIRD_PARTY_NOTICES.md` and from the license files of all 369 crates and npm packages in the app. 11 bring no text of their own and are listed with their license. ONNX Runtime's text comes from its 1.32.0 package, while the library is 1.31.0: `ort-sys` downloads none.
  - **`serde_json` reads numbers exactly** (`float_roundtrip`), or a dot's place could come back a hair off after an import.
  - **A source that refused its key** is remembered until that key changes or BioVault closes, not longer.

  **Tried by hand on Windows,** in a test copy with a vault of its own: the first run by keyboard; all four exports through Windows' dialogs; the zip into an empty vault, which then gave the same answers, but for the name and email already typed there; a damaged zip refused; Cancel in the middle of an export and of an import; the notes in Obsidian 1.12.7, with no broken link and every image, property, tag and callout read; Trash, Undo, the notices, a refused key, and a damaged vault with Try again. Not tried: the `.bib` and `.ris` in Zotero, which isn't installed here.

  Refines D77, D159, D234, D239, D241, D243, D245, D247, D249.

- ✅ D252 (my calls but G4, which Nikos confirmed) **Step 1.8 is built, and G4 is confirmed (Nikos, 2026-12-27):** Phase 1's design is complete, by `G4-checklist.md`: the list, the patch and its contract. Nothing was left to ask: D251's answers and Nikos's approval had settled every question.

  **From earlier steps:** the branch has `main` in it. `ort` 2.0, tauri-specta 2.0 and specta 2.0 still aren't released, so their rows wait.

  **Compared with the cards of D234–D250,** and tried in the real window. Fixed:
  - **In the first run, a field you empty after going Back is emptied.** The name you had typed before stayed kept.
  - **Closing the window ends a running export or import first,** and waits until its half-written file or copied images are gone (F-14). Both could stay behind.
  - **Until the vault answers, only the frame with its title bar shows.** The whole app flashed by for a moment before a first run.
  - A setting that couldn't be kept after Settings closed says so in the toast, with Retry (D159, D236). Nothing said it.
  - After Restore the focus goes to the next row that is still in Trash. It could go to one that came back too.
  - The panes' edges say which pane they resize and between which widths, and Enter gives the default back (ResizeHandle).
  - Undo of a removed link or attachment says the core's own reason when it's refused.
  - Show in folder, and Show the vault's folder, say when they couldn't.

  **Tried by hand on Windows,** in a test copy with a vault of its own: the first run, Back included; closing the window with 162 MB of an export written, and at 49% of an import (nothing was left of either); a whole export of 216 MB and its import; a vault another program holds, with Try again. The installer was built and holds the notices; it wasn't run.

  **Not tried:** a full disk in the real app (tests check its words), Zotero (not on this computer), a touch screen, Windows 11's window layouts, the phone (step 2.2).

  Refines D121, D159, D235, D236, D241, D243, D251.

- ✅ D253 (my calls) **Step 1.8's closing review and audit.** Nikos asked for both before closing it, and for every finding to be fixed. Each bug has a test that failed first, but for the frozen window, which was measured in the real app.

  **Fixed:**
  - **A lone brace in a title broke the BibTeX file.** BibTeX counts a brace even after a backslash, so the papers after it were lost: of 43 papers with awkward titles, a reader found 19. Each brace now gets an unseen partner, as Zotero writes it ([12](12-export-formats.md)).
  - **The window froze while a command waited for the vault,** during a long import for example, and Cancel waited with it: 7.4 s, now 0.06 s. What Settings reads, and Try again, wait on a thread of their own.
  - What you type in a setting while it's being kept stays. The kept value replaced it.
  - A pane's edge let go of by Windows, as with touch, no longer follows the pointer.
  - The Leads layer's switch reads its own value, not the whole map.
  - "1 paper", "3 papers" is written in one place (`some` in `app/src/lib/format.ts`), and the log is read in one (`oplog::all`), for an export too.
  - **No image is left behind,** as D221 wanted. One that couldn't be attached takes its file with it. An import notes on this device which images it will copy, so what a power cut leaves goes when BioVault next starts. Only a power cut in the very moment you attach an image can still leave that one. The sweep takes only what the vault's own log or that note names: after you move a damaged vault's file away, the folder holds that vault's images.
  - **A drive that stops answering keeps the window open for 10 seconds at most.** Then it closes, and what was half-written may stay on that drive.
  - Four of the interface's tests failed now and then on a busy computer, since each looked a moment too early. They wait for what they need now; the app was right each time.

  **Tried with awkward text** (quotes, HTML, wiki links, Windows' reserved names, dates, emoji, line ends of other systems) in every field of 43 papers and leads, through all four exports: each of the 86 notes' properties parse, no title becomes a number or a date, no two files share a name, and BibTeX and RIS give all 43 papers. The purge removes 1,000 papers, their findings and links in 0.04 s.

  **Kept as it is:** `[[…]]` in your own text stays a link in the notes: it is written as you typed it ([12](12-export-formats.md)).

  Refines D221, D236, D242, D252.

### Closing Phase 1's design (2026-12-28)
The closing review of the merged app (`9e0b9b8`) and its 21 findings (CF-01 to CF-21), each decided with Nikos. ✅: Nikos decided. 🟡: the design side's call, inside what he approved. Applied to the design the same day; the app follows with one tested patch, after it is compared with the final reference.

- ✅ D254 **One page holds the final reference** (CF-01). "Final · Phase 1" shows the finished app on 28 boards, at L, and at S where the layout changes. The older pages stay, marked "History". When a board there and a final board differ, the final one is right.
  - 🟡 Each board is the merged interface with D256–D268 built into a private copy, taken as markup on the tokens, the map as vectors. So its measures are the app's own, and it is laid over that copy to check it. The repo wasn't touched.

  Canvas: one page added; the other pages' titles and notes. Refines D158, D192, D203, D229.
- ✅ D255 **Cards, boards and docs say one thing** (CF-02). The 24 places in the report's table "Where the sources disagree" take its answers. The 27 cards that told their history step by step are rewritten in the present; the history stays in this log.
  - It confirms two later answers over earlier ones: one Esc closes the paper view, and focus mode with it (D229, over D140 and D171); Tab on the map goes map, options, docked bar, Legend (D195, over D145).

  Cards: the README and 27 cards. Repo: docs/07. Refines D140, D145, D171.
- ✅ D256 **Home's counts sit in the foot of the box** (CF-03), under a hairline, on the box's own ground. On the blurred map they fell to 1.5:1.
  - ✅ The box's answers go there too, in the counts' place: "Looks like a DOI · Enter adds it to the Inbox", "Adding…", a source that failed, offline. The counts come back when the box is cleared.
  - 🟡 The foot is 33 high and the box 147 in every state, so nothing moves. In the foot, actions are text buttons at the right: Send is the one accent fill (D129).
  - 🟡 On the way to the map the foot fades with the greeting, in the first 40 %.
  - Find papers keeps its answers under its search box: no map lies behind it.

  Cards: SearchField, IdentifierField, EmptyState, the README's Home. Canvas: the final boards. Refines D102, D145, D149.
- ✅ D257 **Leads stay above the papers, three of them, and the group folds** (CF-04). The label "Leads" folds and opens it, with its count; it stays as you left it on this device. "Show 9 more" opens the rest.
  - 🟡 A folded group opens by itself only when you add a lead, or go to one from elsewhere.

  Cards: LeadCard, SectionHeader. Refines D206 (five became three).
- ✅ D258 **A list that waits or fails never says it is empty** (CF-05).
  - Waiting: still placeholder rows, after 160 ms, and no count.
  - Can't be read: "Couldn't open your Inbox", "Couldn't open your vault's list", "Couldn't open your categories", "Couldn't open this paper", each with "Nothing in it is lost." and Retry. The map's words, written while building step 1.7, are kept: "Couldn't load your map" · "Your papers are safe, and in the Vault."
  - The app starts in a plain window frame, without a sentence. If the interface itself fails: "Something went wrong" · "Your vault is safe." · Reload, with the window's buttons still working.

  Cards: ErrorBlock, Progress, ListPane, PaperViewFrame, PageLayout, EmptyState. Refines D141, D159, D252.
- ✅ D259 **Ctrl Z still undoes after the message has gone** (CF-06): the last Undo that was offered, until another takes its place or BioVault closes. The message still stays five seconds.
  - 🟡 It holds for every message with Undo, not only those without a place in Trash: one rule. An undo done after the message has gone says what came back.
  - 🟡 In a text field Ctrl Z stays the field's own.

  Cards: Toast, ShortcutsDialog, Trash, FindingEditor, AttachmentRow, RelatedPrompt, MapControls, Settings. Refines D141, D195, D202, D214, D236, D241.
- ✅ D260 **Link, Not related and Restore stay on hover and keyboard focus** (CF-07, CF-09, rejected). Of Related, in Nikos's words: "keep it as today; looks less cramped and cleaner". Nothing changes; a later review shouldn't raise it again. Confirms D139, D201, D241.
- ✅ D261 **The paper view's labels are one wrapping row** (CF-08): study type, species, peer review, "No retraction or correction", "Sample size n/a". A retraction, a concern or a correction comes first. No names beside them, and no year: it is in the line above.

  Cards: EvidenceBadge, PaperViewContent. Refines D137, D150.
- ✅ D262 **A map label goes left when there's no room on the right** (CF-10): the hovered, focused or selected one, so the open paper's label is always whole.
  - 🟡 With no room on either side (at S with both panes open the map is 240 wide) it goes under its dot, moved along just enough to stay whole. The review had said "the roomier side"; drawn, that was still cut.

  Cards: MapLabels. Refines D194.
- ✅ D263 **One search box at a time on the map** (CF-11). The docked bar steps aside while the Vault, Categories or a category is open, and comes back when the pane closes. The matches stay marked on the map.
  - 🟡 Meanwhile `/` goes to the pane's field, and a toast sits at its usual height.

  Cards: MapControls, ListPane, Toast. Refines D195, D229.
- ✅ D264 **In a narrow column, Find papers' filters fold behind one button** (CF-12). Under 560 the source switch stays and "Filters" opens the rest, as in the Vault; "Filters · 2" counts what is on.
  - 🟡 In the popover each filter has its name above it, so an unset one says "Any".

  Cards: FindPapersFilterBar, PageLayout. Refines D146.
- ✅ D265 **Del moves a paper to Trash too** (CF-13), as it does a lead, with Undo; the focus goes to the next row (D218). More and the shortcuts list say so. Delete note loses its `Del`: in a note that key deletes a letter.
  - 🟡 It works on your own papers' rows: the Inbox, the Vault and a category. Not on Find papers' results, nor in Related.

  Cards: PaperRow, ListPane, ShortcutsDialog, FindingEditor, Menu. Refines D183, D206, D237.
- ✅ D266 **Both Discard questions offer Keep editing · Discard** (CF-14): "Discard this paper?" and "Discard this lead?". They are this dialog's two uses in Phase 1. Cards: DestructiveDialog, NewPaperForm, LeadCard. Refines D142.
- ✅ D267 **A change that fails is said one way** (CF-15): what failed, the reason or else "Nothing changed.", then Retry when the same thing can be tried again. "Couldn't swap the link. Nothing changed. · Retry". Cards: Toast, ErrorBlock. Refines D159, D249.
- ✅ D268 **Five small ones** (CF-16, CF-17, CF-18, CF-19, CF-21)
  - The window's buttons are "Minimize", "Maximize" and "Restore down".
  - What copies an identifier is named by what it shows: "Copy doi:10.1371/…", "Copy OpenAlex W2094472729".
  - The category picker's text buttons are 24 high to click, as the app has them; they look the same.
  - In the Inbox's grid, group labels and "Show 9 more" are rows, their buttons in a cell.
  - A word too long for its line breaks where it must, in a paper's title and in your words.

  Cards: TitleBar, PaperViewContent, CategoryPicker, LeadCard, FindingEditor. Refines D150, D156, D157, D161, D192.
- ✅ D269 **A cut row shows its whole text in a tooltip** (CF-20): the title and the authors line, after 400 ms, only when they're cut. It replaces the plain Windows tooltip the app has on every authors line. Cards: PaperRow, Tooltip. Refines D160, D178, D182.

**No new tokens** (196).

### Phase 1's closing patch (2026-12-28)
The merged app was compared with the final reference and brought up to it, in one tested patch from the design side. All 🟡: its calls, for Nikos to look at. The core, its commands and the tokens didn't change.

- 🟡 D270 **The app matches its design.** Of the 248 checks, 199 matched in the merged app, 48 didn't and one can't be checked away from Windows. With the patch, 247 match and that one stays: Windows' own Snap Layouts over Maximize. The checks ran in a browser, on the interface with its core stood in for; what only the real app can show is [in 09](09-testing-and-release.md#phase-1s-interface-against-its-design-d254d270).
- 🟡 D271 **What the comparison found beyond the known list,** all fixed in the patch:
  - "Add by DOI or PMID" said nothing when Enter was pressed on something that is neither. It says why now, in the card's words.
  - With a row's More opened before its paper had loaded, Esc closed the paper and left the menu.
  - Adding a paper by hand failed without a word. It says so, with Retry.
  - Find papers: Save shows "Saving…"; the end of the list gives its count; the count that is read aloud says whether every source answered.
  - The filters' form had 32 between its rows, not 16. Menus and dialogs opened from 96 %, not 97 and 98. The first tooltip fades in, and the next one takes its place at once.
  - The shortcuts list can be scrolled with the keys. "Add an Insomnia", not "a Insomnia". A sub-category's line is 18 high, as on its card.
- 🟡 D272 **Where the design was silent**
  - A change the core refuses for a reason ("These two already have a Supports link.") has no Retry: the same again would be refused too. A full disk has one.
  - An Undo that fails says "Couldn't undo that." with Retry. After its message has gone, Ctrl Z says "Undone: deleted a note". It's one step: what is undone isn't offered again.
  - A lead that can't be read says "Couldn't open this lead", as a paper does.
  - A pane slides for the mouse only; from the keyboard it's there at once, and one pane in another's place doesn't move. What leaves can't be clicked or reached meanwhile.
  - A row's names take 56 characters at most, so the year always shows; the whole line is in the tooltip.
  - More shows `Del` on a row, where the key works, and not in the open paper, where it doesn't.
  - With Categories open, `/` goes to Find papers: that pane has no field.

  Refines D141, D156, D159, D160, D162, D211, D259, D263, D265, D267, D269.
- 🟡 D273 **The hand checks on Windows, and three fixes they led to** (the coding side; my calls). In the real app, in a test copy with a vault of its own, on Windows 10. The results are [in 09](09-testing-and-release.md#phase-1s-interface-against-its-design-d254d270).
  - **A pane really slides in now.** Its title takes the focus while the pane is still outside the window, and the browser scrolled the whole canvas to it: the map and the list jumped left and slid back. The canvas can't be scrolled any more (`overflow: clip`).
  - **Home's heading stays under the title bar** in a low window. With Windows' text at 150% in the smallest window, the box's lift (D178) pushed the heading behind it; the lift gives way now.
  - **Folding the Inbox's leads from the keyboard keeps the focus on their label.** The label was drawn with the first row under it, so folding made a new one and the focus was lost (D257, D268).
  - **Snap Layouts don't show** (D192, D213): the window never tells Windows that the pointer is on its Maximize button, which Windows 11 needs. So this check is a mismatch, not only unverified. D192 allows it, and the work stays in the roadmap.
  - **Left for Nikos:** Ctrl Z keeps the last Undo however long ago it was offered (D259). Save a paper, process it, and Ctrl Z outside a text field moves it to Trash, with its own Undo.

### The audit of Phase 1 (2026-12-28)
Before M1, the whole phase was checked again: the code read, every gate run, and the release build used in a test copy with a vault of its own. It found 15 issues; Nikos asked for all of them to be fixed.

- 🟡 D274 **The audit's fixes** (the coding side; my calls in how each is fixed)
  - **One paper, once (F-03).** Typed by hand with the DOI of a paper you have, a paper was saved as a copy. That paper opens now ("Already in your vault"), or comes back from Trash. Edit details and "Add a DOI or PMID" refuse an identifier another paper has: joining two papers you have kept apart has no design yet. A double click on Save to Inbox saves once.
  - **Copied identifiers.** A DOI is found with its sentence's full stop, and in links to a PDF and to bioRxiv's and medRxiv's versions. "Add a DOI or PMID" says that it takes no OpenAlex ID; it dropped one without a word.
  - **A lookup says what failed.** Adding by DOI tells which source couldn't be reached, as a save from the results does (D153). An answer for older text doesn't touch what you've typed since.
  - **Esc works wherever the focus is** (D140): it did nothing from the sidebar, or after a click on nothing. One rule for every page now (`lib/useEsc.ts`); a later patch must not bring back a page's own.
  - **It says so:** a link or image Windows can't open, and settings that can't be read, with Retry. The picker doesn't say "No suggestions" once you've taken them all. A category chip on Find papers opens the category, as elsewhere. Backspace is in the shortcuts list (27 now).
  - **Libraries with known holes.** A made-up import file could crash the app through `serde_json`; that, `snow` and `curve25519-dalek` are updated, and CI now refuses a version with a known hole. This can fail a build with no change of ours, on the day a hole is published: that is the point.

  Refines D28, D140, D147, D150, D153, D159, D178, D186.

### Parked for later phases (2026-12-28)
Nikos asked for four features as Phase 1 closed, to be logged now and built later. They don't hold up M1. Each has its row, with what is open, in [10](10-roadmap.md#parked-for-later-phases).

- ✅ D275 **Four features for later phases.**
  - **A dark theme in Phase 2,** with an automatic setting for day and night. What tells day from night is left to the design sitting. 🟡 With step 2.2: the phone's screens are drawn then, so they are drawn once, in both themes.
  - **Voice typing and voice notes, as part of the bring-your-own-model connector** (F-37, Phase 3). Whether a takeaway may be dictated is Nikos's to decide at its design (D41, human-owned); until then voice typing stays out of takeaways.
  - **Notifications of four kinds:** Inbox reminders, sync problems, new papers and retractions. Their details are left to the design sittings. 🟡 Each kind comes with the feature it speaks for: Inbox reminders with the phone app (2.2), where the shared parts are built too; sync problems with 2.5; new papers and retractions with the feed and the alerts (F-31, F-32). An Inbox reminder isn't the resurfacing D57 dropped: it never brings up an old paper.
  - **More greetings on Home,** written for BioVault, not by you. 🟡 With the dark theme's sitting, step 2.2: both are design work on the look and the words, it is too small for a step of its own, and M1's two weeks show first which greetings wear thin.

  Refines D48, D102, D104, D235.

## Open questions
None blocking. Items deliberately left for later are listed in the blueprint's roadmap (Open items section).

## Facts gathered (recon)
- Europe PMC: free REST API; all PubMed abstracts + open-access full text + preprints from 30+ servers; flags withdrawn/removed preprints; links to Unpaywall.
- OpenAlex: all-fields index with citations; free API key ($1/day free usage) required since Feb 2026; DOI lookups free. Topics: 4-level hierarchy (4 domains → 26 fields → ~252 subfields → ~4,500 topics), auto-assigned per paper.
- PubMed E-utilities: free; 3 requests/s without key, 10/s with a free key.
- Google Scholar: no official API; terms prohibit automated querying; aggressively blocks scrapers; only paid third-party scraping services exist.
- Crossref REST API: includes Retraction Watch retraction/correction data; full dataset also downloadable as CSV.
- Unpaywall: free REST API by DOI (email parameter) returning the best open-access copy / PDF URL.
- Embedding models: **SPECTER2** (AllenAI) — BERT-base + adapters, trained on 6M citation triplets across 23 fields, input = title + abstract, Apache-2.0, English. **EmbeddingGemma** (Google, Sept 2025) — 308M params, built for on-device use, <200MB RAM when quantized, 100+ languages, output truncatable 768→128 dims, open weights under Gemma terms.
- Name check: OpenMined runs a "BioVault" — a privacy-first genomic analysis mobile app and collaborative research network.
- GitHub: a public repo with no license = default copyright (all rights reserved), but GitHub's terms let other users view and fork it on GitHub. Making a public repo private later splits existing public forks into their own network (they stay public); local clones remain. choosealicense.com suggests a copyright notice + "no license" statement in the README.
- Frameworks (Nov 2026): **Tauri 2** stable since Oct 2024 (2.11 line mid-2026); Tauri team states not all desktop plugins are ported to mobile yet; official mobile barcode-scanner plugin exists. **Flutter** 3.41 (Feb 2026), Windows desktop in production since 2022; flutter_rust_bridge v2 supports Android + Windows. **Compose Multiplatform** 1.11+ supports Android and Windows 10.
- Inference in Rust: **ort** wraps ONNX Runtime and also offers pure-Rust backends (ort-candle, ort-tract); **tract** is a pure-Rust ONNX runtime used for Android/WASM targets.
- CRDTs: **Loro** (Rust, 1.0 Oct 2024, stable format) offers movable tree, LWW map, text (Fugue).
- Map rendering: **Sigma.js** v4 (MIT) — WebGL, built on graphology, pan/zoom/multi-touch built in, custom looks via WebGL node/edge programs. **PixiJS** v8 (MIT) — WebGL/WebGPU 2D renderer with Canvas fallback and multi-touch.
- Sketching: **tldraw** SDK ≥4.0 (Sept 2025) needs a license key in production (commercial, or free hobby for non-commercial) and sends anonymous usage info → unsuitable. **perfect-freehand** (MIT) turns input points into natural pen strokes.
- Tauri distribution: Windows = .msi (WiX, Windows-only build) or NSIS -setup.exe; Android = signed APK/AAB with own keystore (keep private, never in the public repo); Tauri updater plugin is desktop-only and needs signing keys + a hosted endpoint.
- Apple: free Personal Team can install own apps on own iPhone, but they expire after 7 days (max 3 apps per device); Apple Developer Program is $99/year. iOS builds possible from Windows via cloud build services (e.g. Expo).

## Risks & flags
- ✅ F1 Publisher-as-trust — resolved by D24
- ✅ F2 Evidence-level tension — resolved by D25
- ⚠️ F3 Advice boundary — further reduced by D22 (→ Topic 7, light)
- ✅ F4 Paywalls — handled by D26
- ✅ F5 Graph on a phone screen — handled by D18 + D33
- ✅ F6 Private vault vs personalization — resolved by D42 (all interest data stays on-device)
- ⚠️ F7 Crowded space — downgraded; "why not Zotero + Obsidian?" kept as a benchmark
- ✅ F8 Mobile-vs-desktop contradiction — resolved by D18
- ✅ F9 Self-experimentation tension — resolved by D22
- ⚠️ F10 Building-first risk — mitigated by M1 milestone (desktop vault in daily use before sync work) (D77)
- ⚠️ F11 Sample size isn't in metadata; extraction needs AI → only via BYO model (D40, D43); otherwise label shows "n/a"
- ✅ F12 Google Scholar — handled outside the app (D29)
- ✅ F14 AI-drafted takeaways — ruled out by D41
- ✅ F13 Overlapping indexes — handled by identity merge (D71)
- ✅ F15 Local app vs two devices — resolved by D45/D46 (peer-to-peer LAN sync)
- ✅ F16 iPhone build limits — not applicable (Android, D44)
- ✅ F17 Replicas aren't backups — mistakes covered by the 30-day trash (D53)
- ⚠️ F19 Guest Wi-Fi / "client isolation" router settings block device-to-device traffic; some networks block auto-discovery (→ fallback in D51)
- ⚠️ F20 Embeddings from different models can't be compared — every device must use the identical model; changing model = recompute vault (→ Q27c)
- ⚠️ F21 Equal-peer, two-way sync is the hardest engineering piece of the project (→ Topic 9/10 sequencing)
- ⚠️ F22 Name collision with OpenMined's BioVault — accepted for now; revisit before any public release (D64)
- ⚠️ F23 Only search queries and paper lookups leave the device — but they do reveal interests to NCBI / EBI / OpenAlex / Crossref / Unpaywall
- ⚠️ F24 Own link model needs training data first (a few hundred links / accept-dismiss decisions) — handled by logging from day one (D66)
- ⚠️ F25 Losing the Android signing key = can't update the app in place; reinstalling wipes the phone's copy of the vault (desktop copy survives; resync)
- ⚠️ F26 Two devices running different app/data versions could half-sync → version check before every sync
- ⚠️ F18 API keys (NCBI, OpenAlex) live inside a local app — fine for one user; each user brings their own if ever public

## Competitive landscape (recon 2026-11-22)
| Product | What it covers | Gap vs this idea |
|---|---|---|
| R Discovery | Mobile app, personalized paper feed from chosen topics, library, summaries | General academic; no personal graph |
| ResearchRabbit / Litmaps / Connected Papers | Citation/similarity graph maps from seed papers, collections, alerts | Citation-based, not your own typed connections |
| Consensus | AI search + synthesis over 200M+ papers, study-design filters, mobile app | Question-answering tool, not a personal library/graph |
| Examine | Graded evidence for supplements/interventions, research feed on chosen topics | Editorial database, not your own vault |

## Ideas parked
- 💡 Highlight text in a PDF to create a finding
- 💡 ClinicalTrials.gov as a searchable source
- 💡 Path view ("how does A connect to B?") and timeline layout
