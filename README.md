# BioVault

A personal research vault for life-science and health research. It's one app on a Windows desktop and an Android phone: it works fully offline, syncs the two devices over the home network, and turns the papers you read into a **personal evidence map** of papers, the findings you took from them, and the typed links between them.

> **Research only.** BioVault organizes what published research says. It never tells anyone what to do.

## Status

**Phase 0 (Spike 0) is done** (2026-11-28). It proved the risky parts before any feature work: Tauri on Windows and Android, SPECTER2 on the phone (0.29 s per abstract), LAN discovery with an encrypted message, and a smooth WebGL map (D84–D86). Its code is on `main` as the starting point for P1 (D87). The full blueprint lives in [`docs/`](docs/README.md).

**Phase 1, the desktop vault, is built:** all eight steps. Its design is closed too, and the app matches it (D254–D274). Next comes milestone M1: two weeks of daily use. The app searches PubMed, Europe PMC and OpenAlex in one box, saves papers to an Inbox (or adds them by DOI, PMID or by hand), and lets you process them: findings with your own takeaway, and nested categories with suggestions that learn from your choices. Papers, findings and leads (claims whose source you're still looking for) are joined by typed links, and each can hold links and images (D90, D167, D188–D190, D214, D220). An op log has recorded every change since the first build (D89), so the vault can sync later without a migration. You can search your own vault by words and by meaning, and the Related prompt suggests what belongs with a paper (D225, D226). The map draws all of it, and keeps every dot where it sits (D230–D232). What you delete waits 30 days in Trash, and your vault can be exported: whole, to import again, or as Markdown notes for Obsidian, BibTeX or RIS (D234–D253). Each step starts with its rows of the carry-over lists in the [roadmap](docs/10-roadmap.md).

## Repository layout

| Path | What lives there |
|---|---|
| [`core/`](core/README.md) | Rust crates: `biovault-core` (all logic, no Tauri), `biovault-tauri` (command/event wrapper), `sync-sim` (sync simulator) |
| [`app/`](app/README.md) | The Tauri 2 app: React + TypeScript interface in [`src/`](app/src/README.md), app crate and platform config in [`src-tauri/`](app/src-tauri/README.md) |
| [`ml/`](ml/README.md) | Python: SPECTER2 export, the reader evaluation set, link-model training |
| [`models/`](models/README.md) | Model files, **never committed**. Only their checksums and SPECTER2's license live in git |
| [`docs/`](docs/README.md) | The blueprint (00–12), the [decision log](docs/decision-log.md) (D1–D275) and the [ADRs](docs/decisions/) |
| [`Cargo.toml`](Cargo.toml) | Cargo workspace root over `core/*` and `app/src-tauri` (D80); `core/sync-sim` joins in P2 step 2.1 |
| [`deny.toml`](deny.toml) | Rust dependency check: rejects GPL/AGPL and versions with a known hole (`cargo deny check licenses advisories`) |
| [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) | License policy and every third-party component's license |
| [`AGENTS.md`](AGENTS.md) · [`CLAUDE.md`](CLAUDE.md) | Instructions for AI coding agents, with pointers into the blueprint |
| [`.github/`](.github/) | CI (format, lint, tests, license checks), issue templates keyed to F-IDs, PR checklist |
| `.editorconfig` · `rustfmt.toml` · [`.vscode/`](.vscode/) | Editor and format config; Prettier and ESLint config live in `app/` |

## Rules that protect the project

From the blueprint, for anyone (human or agent) who writes code here:

1. **`biovault-core` never depends on Tauri.** The interface stays swappable ([04](docs/04-architecture.md#the-rule-that-protects-the-project-the-core-doesnt-know-about-the-ui)).
2. **Every data change goes through `vault` → `oplog`.** The interface never writes to the database.
3. **AI never writes a takeaway.** This is enforced in the core, not the UI (D41).
4. **No sync change merges unless the sync simulator passes.** Sync merge logic and link-model evaluation are human-owned ([10](docs/10-roadmap.md#working-with-ai-agents-d77)).
5. **No GPL/AGPL dependencies.** Check every new one ([`deny.toml`](deny.toml), [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)).
6. **Some things never enter this repository:** model weights, the Android signing key, `.env` files, and anything exported from your vault. The repository is public ([`.gitignore`](.gitignore)).

## Copyright and license

Copyright © 2026 Karageorgis Nikos (karagionikos). All rights reserved.

**No license is granted.** The source is public so that it can be read; that doesn't make it open source. Apart from what GitHub's Terms of Service allow on GitHub itself (viewing and forking), you may not copy, modify, distribute or use any part of it without written permission.

**Contributions aren't accepted.** All rights are reserved and there is no contributor agreement, so pull requests from anyone but the owner can't be merged (D83).

Third-party components keep their own licenses: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
