# Third-party notices

BioVault's own code is all rights reserved (see [README](README.md)). Third-party components keep their own licenses. This file lists every component BioVault includes, its license, and any attribution that license requires.

## License policy (D63)

| | Licenses |
|---|---|
| **Allowed**, with attribution | MIT · Apache-2.0 · BSD-2-Clause · BSD-3-Clause · ISC · Zlib · MPL-2.0 (file-level copyleft) · Unicode-3.0 · CDLA-Permissive-2.0 |
| **Font files only** | SIL OFL-1.1 (D100). Ship each font's copyright notice and license text, and never sell a font on its own. Prefer fonts without a Reserved Font Name, since a subset counts as a modified font. BioVault's fonts carry one ("Source"), so they ship whole and are never subset or modified ([Fonts](#fonts-d116), D116). Fonts come from the Design System (D91), not npm or Cargo, so `npm run licenses` and `deny.toml` don't change. |
| **Never** | GPL and AGPL, any version. They conflict with all-rights-reserved distribution. |
| Anything else | Decide case by case. If you allow it, add it to [`deny.toml`](deny.toml) with a reason and note it here. |

**Checks**
- Rust: `cargo deny check licenses advisories` from the repository root, configured in [`deny.toml`](deny.toml). It also refuses versions with a known hole (D274).
- npm: `npm run licenses` in `app/`, a small script that checks every production dependency against the policy ([`app/scripts/licenses.ts`](app/scripts/licenses.ts), D89).

## Included components

Since Spike 0 (D87). When you add a dependency or a model that ships in the app, add a row here. The license texts ship beside the app: `npm run installer` writes `THIRD_PARTY_NOTICES.txt` from this table, the fonts and icons below, and the license files of every crate and npm package the app is built from ([`app/scripts/notices.ts`](app/scripts/notices.ts), D239, D251).

| Component | Version | License | Used for | Attribution / notice |
|---|---|---|---|---|
| Tauri (`tauri`, `tauri-build`), incl. its placeholder app icon on Android (Windows has BioVault's own, D191) | 2.13.0 · 2.8.0 | Apache-2.0 OR MIT | App shell | Tauri Programme within The Commons Conservancy |
| `@tauri-apps/api` | 2.13.0 | Apache-2.0 OR MIT | Interface ↔ Rust calls | Tauri Programme within The Commons Conservancy |
| React + react-dom | 19.3.1 | MIT | Interface | Meta Platforms, Inc. and affiliates |
| PixiJS (`pixi.js`) with `colord`, `earcut`, `eventemitter3`, `gifuct-js`, `js-binary-schema-parser`, `ismobilejs`, `parse-svg-path`, `tiny-lru`, `@xmldom/xmldom`, and the types-only `@types/earcut`, `@webgpu/types` | 8.24.0 · tiny-lru 11.4.7 · earcut 3.3.0 · @webgpu/types 0.1.74 | MIT · **earcut: ISC** · **tiny-lru, @webgpu/types: BSD-3-Clause** | Drawing the map (step 1.7, D72) | Mathew Groves, Chad Engler (PixiJS); Vlad Shilov (colord); Mapbox (earcut); Arnout Kazemier (eventemitter3); Matt Way (gifuct-js, js-binary-schema-parser); Kai Mallea (ismobilejs); Jake Rosoman (parse-svg-path); Christopher J. Brody, jindw and contributors (xmldom); Jason Mulligan (tiny-lru) and the WebGPU Developers (types only, nothing of it ships): BSD-3-Clause requires shipping tiny-lru's copyright notice and license text |
| `d3-force` with `d3-dispatch`, `d3-quadtree`, `d3-timer` | 3.0.1 | ISC | Placing the map's dots (step 1.7, D72, D73) | Mike Bostock. ISC requires shipping the copyright notice |
| `ort` + ONNX Runtime (prebuilt static library, downloaded at build time by `ort-sys`) | 2.0.0-rc.15 · 1.31.0 | ort: MIT OR Apache-2.0 · ONNX Runtime: MIT | Model inference (Spike 0 pick) | pyke.io (ort); Microsoft Corporation (ONNX Runtime). ONNX Runtime bundles further components (protobuf, abseil, re2, …) listed in its `ThirdPartyNotices.txt`. Its text is in [`app/scripts/onnxruntime-notices.txt`](app/scripts/onnxruntime-notices.txt), taken from the 1.32.0 package that `ml/` uses, since the library `ort-sys` downloads brings none |
| `tokenizers` | 0.22.2 | Apache-2.0 | WordPiece tokenization | Hugging Face, Inc. |
| `serde_json` | 1.0.157 | MIT OR Apache-2.0 | Op values in the op log; the sources' JSON answers; the sample-abstract fixture | Erick Tryzelaar, David Tolnay |
| `rusqlite` + `libsqlite3-sys` (feature `bundled`) with **SQLite** compiled in | 0.43.0 · 0.40.0 · SQLite 3.54.1 | rusqlite, libsqlite3-sys: MIT · SQLite: public domain | The vault database | The rusqlite developers; SQLite needs no attribution (public domain) |
| `uuid` (features `v7`, `serde`) | 1.29.3 | Apache-2.0 OR MIT | UUIDv7 identifiers | The uuid-rs developers |
| `ureq` with `rustls`, `ring`, `rustls-webpki`, `untrusted`, `webpki-roots`, `flate2`, … | 3.5.2 · rustls 0.23.46 · ring 0.17.14 · webpki-roots 1.0.12 | ureq, flate2: MIT OR Apache-2.0 · rustls: Apache-2.0 OR ISC OR MIT · **ring: Apache-2.0 AND ISC** · **rustls-webpki, untrusted: ISC** · **webpki-roots: CDLA-Permissive-2.0** | HTTPS to the paper sources (step 1.2) | Martin Algesten (ureq); the rustls developers (rustls, rustls-webpki, webpki-roots); Brian Smith (ring, untrusted). ISC requires shipping the copyright notices of ring, rustls-webpki and untrusted; ring's LICENSE also carries notices for the BoringSSL code it contains. webpki-roots holds Mozilla's root certificates under CDLA-Permissive-2.0: ship the agreement's text |
| `tauri-plugin-opener` with `open` | 2.7.3 · 5.4.5 | plugin: Apache-2.0 OR MIT · open: MIT | Opening Read, Open in, Google Scholar, trial registry and attached links in the system browser, and attached images in your image viewer (steps 1.3, 1.5) | Tauri Programme within The Commons Conservancy; Sebastian Thiel (open) |
| `tauri-specta`, `specta` and their macros, `specta-serde`, `specta-typescript` (release candidates, pinned exactly) | 2.0.0-rc.30 · 2.0.0-rc.29 · 0.0.16 · 0.0.16 | MIT | Typed commands and events between the core and the interface (step 1.3, docs/04) | Oscar Beaumont, Brendan Allan and the Specta contributors |
| `serde` (feature `derive`) | 1.0.230 | MIT OR Apache-2.0 | Sending the core's types to the interface | Erick Tryzelaar, David Tolnay |
| `sha2` | 0.10.9 | MIT OR Apache-2.0 | Naming attached images by their SHA-256 (step 1.5) | RustCrypto Developers |
| `base64` | 0.23.1 | MIT OR Apache-2.0 | Images to and from the interface (step 1.5) | Marshall Pierce |
| `zip` with `zlib-rs`, `crc32fast`, `typed-path` | 9.10.1 · zlib-rs 0.6.9 | zip: MIT · zlib-rs: Zlib · crc32fast, typed-path: MIT OR Apache-2.0 | Your whole vault's export and its import, with Deflate only (step 1.8, D245) | Mathijs van de Nes and contributors (zip); Trifecta Tech Foundation (zlib-rs) |
| `tauri-plugin-dialog` with `tauri-plugin-fs`, `rfd` | 2.9.0 · 2.8.0 · 0.18.0 | plugins: Apache-2.0 OR MIT · rfd: MIT | Windows' own dialogs for an export's place and an import's file, opened from the core's side (step 1.8, D249). Not in the Android build | Tauri Programme within The Commons Conservancy; Bartłomiej Maryńczak (rfd) |
| `roxmltree` | 0.21.2 | MIT OR Apache-2.0 | Reading PubMed's XML (step 1.2) | Yevhenii Reizner |
| `mdns-sd` | 0.22.0 | Apache-2.0 OR MIT | LAN discovery (`_biovault._tcp.local`) | Han Xu |
| `snow` (Noise protocol) with its default pure-Rust crypto: `curve25519-dalek`, `chacha20poly1305`, `blake2`, … | 0.10.3 · curve25519-dalek 5.1.1 | snow and the RustCrypto crates: Apache-2.0 OR MIT · **curve25519-dalek: BSD-3-Clause** | Encrypted sessions between devices (Spike 0 pick) | Jake McGinty, trevp (snow); isis agora lovecruft, Henry de Valence (curve25519-dalek): BSD-3-Clause requires shipping its copyright notice and license text with the app |
| **SPECTER2**: `allenai/specter2_base` + adapters `allenai/specter2` (proximity), `allenai/specter2_adhoc_query`, exported to int8 ONNX | — | **Apache-2.0**: ship its license text and credit AllenAI. Done in the Windows installer, with a note of what was changed: [`models/LICENSE-SPECTER2.txt`](models/LICENSE-SPECTER2.txt) (D226) | Fingerprints | Allen Institute for AI (AI2) |
| **Tabler Icons**: 26 icons, adapted ([Icons](#icons-d128)) | — | MIT | UI icons (D128) | Copyright (c) 2020-2026 Paweł Kuna. Ship the MIT text |
| **Lucide**: 7 icons, adapted; `info` and `circle-alert` derive from Feather ([Icons](#icons-d128)) | — | ISC · Feather's: MIT | UI icons (D128) | Copyright (c) 2026 Lucide Icons and Contributors; Feather: Copyright (c) 2013-present Cole Bemis. Ship Lucide's license file, which holds both texts |
| **Phosphor Icons**: 4 icons, retraced as strokes ([Icons](#icons-d128)) | — | MIT | UI icons (D128) | Copyright (c) 2023 Phosphor Icons. Ship the MIT text |

## Fonts (D116)

Three families chosen at design sitting 3. Their six WOFF2 files are in `app/src/assets/fonts/` since Export 1 (2026-12-06, D125), with the Design System's `OFL.txt` beside them. The web build has bundled them since step 1.3, when the shell started importing the theme file. Each file is the Google Fonts release (github.com/google/fonts: `ofl/sourcesans3`, `ofl/sourceserif4`, `ofl/sourcecodepro`), unmodified apart from WOFF2 compression; only the file names are BioVault's. These notices and the license text ship with the app, with the other notices (step 1.8, D251).

**Never subset or modify these files.** All three carry the Reserved Font Name "Source". Under the OFL a modified copy, a subset included, may not use that name, so it would have to be renamed. They ship whole (D116).

The names, versions and designers below come from the fonts' own metadata (the `name` table). Each family has two copyright lines: the one in its license file and the one in its font files. Both are given.

### Source Sans 3

- **Files:** `SourceSans3-VF.woff2`, `SourceSans3-Italic-VF.woff2` · version 3.052 · designer Paul D. Hunt · Adobe
- **Copyright** (license file, `OFL.txt` in Google Fonts `ofl/sourcesans3`): Copyright 2010-2020 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'. All Rights Reserved. Source is a trademark of Adobe in the United States and/or other countries.
- **Copyright** (font files): © 2023 Adobe (http://www.adobe.com/), with Reserved Font Name ‘Source’
- **License:** SIL Open Font License 1.1, [text below](#sil-open-font-license-version-11)

### Source Serif 4

- **Files:** `SourceSerif4-VF.woff2`, `SourceSerif4-Italic-VF.woff2` · version 4.004 · designer Frank Grießhammer · Adobe Systems Incorporated
- **Copyright** (license file, Adobe's `LICENSE.md` in adobe-fonts/source-serif): Copyright 2014 - 2023 Adobe (http://www.adobe.com/), with Reserved Font Name ‘Source’. All Rights Reserved. Source is a trademark of Adobe in the United States and/or other countries.
- **Copyright** (font files): © 2014 - 2021 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name ‘Source’.
- Google Fonts' `OFL.txt` for this family reads "Copyright 2014 The Source Serif 4 Project Authors (https://github.com/adobe-fonts/source-serif)" and leaves the Reserved Font Name out. The font files and Adobe's license both declare it, so BioVault treats the name as reserved (D116).
- **License:** SIL Open Font License 1.1, [text below](#sil-open-font-license-version-11)

### Source Code Pro

- **Files:** `SourceCodePro-VF.woff2`, `SourceCodePro-Italic-VF.woff2` · version 1.026 · designers Paul D. Hunt, Teo Tuominen · Adobe
- **Copyright** (license file, `OFL.txt` in Google Fonts `ofl/sourcecodepro`): Copyright 2010, 2012 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name 'Source'. All Rights Reserved. Source is a trademark of Adobe Systems Incorporated in the United States and/or other countries.
- **Copyright** (font files): © 2023 Adobe (http://www.adobe.com/), with Reserved Font Name ‘Source’
- **License:** SIL Open Font License 1.1, [text below](#sil-open-font-license-version-11)

### SIL Open Font License, Version 1.1

```text
This Font Software is licensed under the SIL Open Font License, Version 1.1.

This license is copied below, and is also available with a FAQ at: http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## Icons (D128)

The UI's 60 icons are in `app/src/assets/icons/` since Export 1.1 (2026-12-06, D132). Each file's name is its key (`tidy-up.svg` is `tidy-up`). 23 were drawn for BioVault and need no notice. The other 37 come from three open sets, adapted to the set's style: a 1.5 px line at every size (`vector-effect="non-scaling-stroke"`) and one optical size. Phosphor's four were retraced as strokes. The Design System's Icons README gives each icon's source. These notices ship with the app, with the other notices (step 1.8, D251).

### Tabler Icons

- **Used (26):** `plus`, `pencil`, `trash`, `x`, `chevron-left/down/up/right`, `grip-vertical`, `check`, `minus`, `copy`, `arrows-sort`, `file-export`, `file-import`, `link`, `search`, `menu-2`, `filter`, `stack-2`, `pin`, `alert-triangle`, `keyboard`, `photo`, `external-link`, `cloud-off`
- **License:** MIT

```text
MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Lucide

- **Used (7):** `refresh-cw`, `scan`, `info`, `circle-alert`, `paperclip`, `eye`, `eye-off`
- **License:** ISC. `info` and `circle-alert` (Feather's `alert-circle`) derive from Feather, under MIT; Lucide's license file below carries both texts.

```text
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Phosphor Icons

- **Used (4), retraced as strokes:** `sidebar-simple`, `arrow-counter-clockwise`, `list-bullets`, `arrow-u-up-left`
- **License:** MIT

```text
MIT License

Copyright (c) 2023 Phosphor Icons

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Test data (in the repository, not in the app)

| Data | License | Where | Attribution |
|---|---|---|---|
| The abstract of Ferracioli-Oda E, Qawasmi A, Bloch MH. *Meta-Analysis: Melatonin for the Treatment of Primary Sleep Disorders.* PLoS ONE 8(5): e63773 (2013), doi:10.1371/journal.pone.0063773, as PubMed, Europe PMC and OpenAlex return it | CC BY (Creative Commons Attribution) | `core/biovault-core/fixtures/sources/`, the source-client tests (step 1.2) | © 2013 Ferracioli-Oda et al. The other recorded answers keep only bibliographic data: their abstracts are removed as they're recorded (D90) |

## Planned components (named in the blueprint; not yet included)

Licenses as published on crates.io, npm and Hugging Face on 2026-11-24. Re-check the exact version when you adopt one, then move its row up.

### Shipped inside the app

| Component | Ecosystem | License | Role | Blueprint |
|---|---|---|---|---|
| `tauri-plugin-barcode-scanner` · `@tauri-apps/plugin-barcode-scanner` | Rust · npm | Apache-2.0 OR MIT | QR pairing (phone scans) | [05](docs/05-sync-spec.md#discovery--pairing) |
| perfect-freehand 1 | npm | MIT | Sketch strokes (P3) | [07](docs/07-map-and-interface.md#sketch-canvas-p3-d67-d75) |

Note: crates.io's newest `tauri` is a 3.0 alpha. BioVault targets **Tauri 2** (ADR-003): pin `2`.

### Development only (not shipped, no notice needed)

| Tool | License |
|---|---|
| TypeScript 6 (`~6.0` until typescript-eslint supports 7, D82) · Vite 8 · Vitest 5 · Testing Library (`@testing-library/react` 16, `@testing-library/dom` 10) · jsdom 31 · `@tauri-apps/cli` 2 | Apache-2.0 · MIT · MIT · MIT · MIT · Apache-2.0 OR MIT |
| `@vitejs/plugin-react` 6 · `@types/react` · `@types/react-dom` · `@types/node` · `@types/d3-force` | MIT (all) |
| `proptest` 1 (sync simulator) | MIT OR Apache-2.0 |
| ESLint 10 · `@eslint/js` · typescript-eslint 8 · `eslint-plugin-react-hooks` · `eslint-plugin-react-refresh` · `globals` · `eslint-config-prettier` · Prettier 3 (lint and format) | MIT (all) |
| `cargo-deny` (Rust license check; the npm one is BioVault's own script) | MIT OR Apache-2.0 |
| Python in `ml/`: PyTorch · transformers · adapters · onnx · onnxruntime · scikit-learn · skl2onnx · onnxmltools | BSD-style (PyPI lists several permissive licenses) · Apache-2.0 · Apache-2.0 · Apache-2.0 · MIT · BSD-3-Clause · Apache-2.0 · Apache-2.0 |
