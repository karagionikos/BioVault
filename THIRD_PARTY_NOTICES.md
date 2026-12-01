# Third-party notices

BioVault's own code is all rights reserved (see [README](README.md)). Third-party components keep their own licenses. This file lists every component BioVault includes, its license, and any attribution that license requires.

## License policy (D63)

| | Licenses |
|---|---|
| **Allowed**, with attribution | MIT · Apache-2.0 · BSD-2-Clause · BSD-3-Clause · ISC · Zlib · MPL-2.0 (file-level copyleft) · Unicode-3.0 · CDLA-Permissive-2.0 |
| **Font files only** | SIL OFL-1.1 (D100). Ship each font's copyright notice and license text, and never sell a font on its own. Prefer fonts without a Reserved Font Name, since a subset counts as a modified font. Fonts come from the Design System (D91), not npm or Cargo, so `npm run licenses` and `deny.toml` don't change. |
| **Never** | GPL and AGPL, any version. They conflict with all-rights-reserved distribution. |
| Anything else | Decide case by case. If you allow it, add it to [`deny.toml`](deny.toml) with a reason and note it here. |

**Checks**
- Rust: `cargo deny check licenses` from the repository root, configured in [`deny.toml`](deny.toml).
- npm: `npm run licenses` in `app/`, a small script that checks every production dependency against the policy ([`app/scripts/licenses.ts`](app/scripts/licenses.ts), D89).

## Included components

Since Spike 0 (D87). When you add a dependency or a model that ships in the app, add a row here. The notices and license texts this table asks for don't ship inside the app yet; P1 step 1.8 bundles them ([10](docs/10-roadmap.md#carried-over-from-spike-0)).

| Component | Version | License | Used for | Attribution / notice |
|---|---|---|---|---|
| Tauri (`tauri`, `tauri-build`), incl. its placeholder app icons | 2.12.7 · 2.7.6 | Apache-2.0 OR MIT | App shell | Tauri Programme within The Commons Conservancy |
| `@tauri-apps/api` | 2.12.5 | Apache-2.0 OR MIT | Interface ↔ Rust calls | Tauri Programme within The Commons Conservancy |
| React + react-dom | 19.3.1 | MIT | Interface | Meta Platforms, Inc. and affiliates |
| `ort` + ONNX Runtime (prebuilt static library, downloaded at build time by `ort-sys`) | 2.0.0-rc.15 · 1.31.0 | ort: MIT OR Apache-2.0 · ONNX Runtime: MIT | Model inference (Spike 0 pick) | pyke.io (ort); Microsoft Corporation (ONNX Runtime). ONNX Runtime bundles further components (protobuf, abseil, re2, …) listed in its `ThirdPartyNotices.txt`: ship that file with the app |
| `tokenizers` | 0.22.2 | Apache-2.0 | WordPiece tokenization | Hugging Face, Inc. |
| `serde_json` | 1.0.154 | MIT OR Apache-2.0 | Op values in the op log; the sources' JSON answers; the sample-abstract fixture | Erick Tryzelaar, David Tolnay |
| `rusqlite` + `libsqlite3-sys` (feature `bundled`) with **SQLite** compiled in | 0.43.0 · 0.40.0 · SQLite 3.54.1 | rusqlite, libsqlite3-sys: MIT · SQLite: public domain | The vault database | The rusqlite developers; SQLite needs no attribution (public domain) |
| `uuid` (feature `v7`) | 1.29.3 | Apache-2.0 OR MIT | UUIDv7 identifiers | The uuid-rs developers |
| `ureq` with `rustls`, `ring`, `rustls-webpki`, `untrusted`, `webpki-roots`, `flate2`, … | 3.5.2 · rustls 0.23.46 · ring 0.17.14 · webpki-roots 1.0.12 | ureq, flate2: MIT OR Apache-2.0 · rustls: Apache-2.0 OR ISC OR MIT · **ring: Apache-2.0 AND ISC** · **rustls-webpki, untrusted: ISC** · **webpki-roots: CDLA-Permissive-2.0** | HTTPS to the paper sources (step 1.2) | Martin Algesten (ureq); the rustls developers (rustls, rustls-webpki, webpki-roots); Brian Smith (ring, untrusted). ISC requires shipping the copyright notices of ring, rustls-webpki and untrusted; ring's LICENSE also carries notices for the BoringSSL code it contains. webpki-roots holds Mozilla's root certificates under CDLA-Permissive-2.0: ship the agreement's text |
| `roxmltree` | 0.21.1 | MIT OR Apache-2.0 | Reading PubMed's XML (step 1.2) | Yevhenii Reizner |
| `mdns-sd` | 0.22.0 | Apache-2.0 OR MIT | LAN discovery (`_biovault._tcp.local`) | Han Xu |
| `snow` (Noise protocol) with its default pure-Rust crypto: `curve25519-dalek`, `chacha20poly1305`, `blake2`, … | 0.10.0 · curve25519-dalek 4.1.3 | snow and the RustCrypto crates: Apache-2.0 OR MIT · **curve25519-dalek: BSD-3-Clause** | Encrypted sessions between devices (Spike 0 pick) | Jake McGinty, trevp (snow); isis agora lovecruft, Henry de Valence (curve25519-dalek): BSD-3-Clause requires shipping its copyright notice and license text with the app |
| **SPECTER2**: `allenai/specter2_base` + adapters `allenai/specter2` (proximity), `allenai/specter2_adhoc_query`, exported to int8 ONNX | — | **Apache-2.0**: ship its license text and credit AllenAI | Fingerprints | Allen Institute for AI (AI2) |

## Test data (in the repository, not in the app)

| Data | License | Where | Attribution |
|---|---|---|---|
| The abstract of Ferracioli-Oda E, Qawasmi A, Bloch MH. *Meta-Analysis: Melatonin for the Treatment of Primary Sleep Disorders.* PLoS ONE 8(5): e63773 (2013), doi:10.1371/journal.pone.0063773, as PubMed, Europe PMC and OpenAlex return it | CC BY (Creative Commons Attribution) | `core/biovault-core/fixtures/sources/`, the source-client tests (step 1.2) | © 2013 Ferracioli-Oda et al. The other recorded answers keep only bibliographic data: their abstracts are removed as they're recorded (D90) |

## Planned components (named in the blueprint; not yet included)

Licenses as published on crates.io, npm and Hugging Face on 2026-11-24. Re-check the exact version when you adopt one, then move its row up.

### Shipped inside the app

| Component | Ecosystem | License | Role | Blueprint |
|---|---|---|---|---|
| `tauri-plugin-opener` · `@tauri-apps/plugin-opener` | Rust · npm | Apache-2.0 OR MIT | Open links in the system browser | [04](docs/04-architecture.md#platform-specifics) |
| `tauri-plugin-barcode-scanner` · `@tauri-apps/plugin-barcode-scanner` | Rust · npm | Apache-2.0 OR MIT | QR pairing (phone scans) | [05](docs/05-sync-spec.md#discovery--pairing) |
| d3-force 3 | npm | **ISC** | Map layout | [07](docs/07-map-and-interface.md#renderer-d72) |
| perfect-freehand 1 | npm | MIT | Sketch strokes (P3) | [07](docs/07-map-and-interface.md#sketch-canvas-p3-d67-d75) |
| PixiJS (`pixi.js`) 8 and the packages it bundles: `earcut` (ISC), `tiny-lru` (**BSD-3-Clause**), `eventemitter3`, `colord`, `@xmldom/xmldom`, `gifuct-js`, `js-binary-schema-parser`, `ismobilejs`, `parse-svg-path` (MIT). Used in Spike 0 (8.23.0), removed with the map test in step 1.1, back in 1.7 | npm | pixi.js: MIT · see each package. tiny-lru: ship its copyright notice and license text | Map drawing | [07](docs/07-map-and-interface.md#renderer-d72) |
| `ts-rs` 12 **or** `specta` 2 (rc) | Rust | MIT | TypeScript types generated from Rust | [04](docs/04-architecture.md#core--interface-boundary) |

Note: crates.io's newest `tauri` is a 3.0 alpha. BioVault targets **Tauri 2** (ADR-003): pin `2`.

### Development only (not shipped, no notice needed)

| Tool | License |
|---|---|
| TypeScript 6 (`~6.0` until typescript-eslint supports 7, D82) · Vite 8 · Vitest 5 · Testing Library (`@testing-library/react` 16) · `@tauri-apps/cli` 2 | Apache-2.0 · MIT · MIT · MIT · Apache-2.0 OR MIT |
| `@vitejs/plugin-react` 6 · `@types/react` · `@types/react-dom` · `@types/node` | MIT (all) |
| `proptest` 1 (sync simulator) | MIT OR Apache-2.0 |
| ESLint 10 · `@eslint/js` · typescript-eslint 8 · `eslint-plugin-react-hooks` · `eslint-plugin-react-refresh` · `globals` · `eslint-config-prettier` · Prettier 3 (lint and format) | MIT (all) |
| `cargo-deny` (Rust license check; the npm one is BioVault's own script) | MIT OR Apache-2.0 |
| Python in `ml/`: PyTorch · transformers · adapters · onnx · onnxruntime · scikit-learn · skl2onnx · onnxmltools | BSD-style (PyPI lists several permissive licenses) · Apache-2.0 · Apache-2.0 · Apache-2.0 · MIT · BSD-3-Clause · Apache-2.0 · Apache-2.0 |
