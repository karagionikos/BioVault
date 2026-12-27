# app/: the Tauri 2 app

The one app that runs on the Windows desktop and the Android phone: a React + TypeScript interface in the system WebView, on top of the Rust core ([ADR-003](../docs/decisions/ADR-003-tauri-rust-react.md)).

| Folder | What lives there |
|---|---|
| [`src/`](src/README.md) | The interface: screens, the map renderer, the theme |
| [`src-tauri/`](src-tauri/README.md) | The app crate (a member of the root Cargo workspace): Tauri config, permissions, icons, Windows and Android bundling |

The files that make this folder a Vite + React + TypeScript project (`package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`) arrived with Spike 0 and stay for P1 (D87). Step 1.1 removed the spike's test screens, and the real interface has been here since step 1.3 ([`src/`](src/README.md)).

## Rules

- **The interface never writes to the database.** It calls core commands and listens to events ([04](../docs/04-architecture.md#core--interface-boundary)).
- **One theme file.** Everything visual (colors, sizes, fonts, line styles, animation timings) reads from it, so your future design drops in without code changes (D75, [07 · Design brief](../docs/07-map-and-interface.md#design-brief)). Fonts and icons are bundled from the Design System's export: the design canvas sketches load fonts from Google Fonts, the app loads nothing from the web (CSP `default-src 'self'`, D100).
- **English interface.** The desktop's core flows (search, save, process, link) are fully usable by keyboard.
- **npm license check (D63).** `package.json` is `"private": true, "license": "UNLICENSED"`, and `npm run licenses` fails on any production dependency whose license is outside the policy. It runs [`scripts/licenses.ts`](scripts/licenses.ts), which checks what `npm query .prod` lists against [`scripts/license-policy.ts`](scripts/license-policy.ts) and skips private packages (BioVault's own). It replaced `license-checker-rseidelsohn` in step 1.1, whose own dependencies carried 19 `npm audit` advisories (D89); the policy's test rejects GPL and AGPL. An SPDX expression it can't judge simply (nested, or AND mixed with OR) fails: decide that one by hand. List every new dependency in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## Scripts CI runs

CI's `app` job ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) starts as soon as `package.json` exists and runs `npm ci` followed by these scripts, so `package.json` needs all seven:

```json
"scripts": {
  "build": "tsc -b && vite build",
  "typecheck": "tsc -b",
  "lint": "eslint .",
  "format:check": "prettier --check .",
  "test": "vitest run",
  "licenses": "node scripts/licenses.ts",
  "theme": "node scripts/theme.ts"
}
```

`npm run theme` is the theme generator (D101, D110, D118): it reads `src/theme/tokens.json`, exported unchanged from the BioVault Design System, and writes `src/theme/theme.gen.ts`. CI runs it first and fails if the committed `theme.gen.ts` differs. After a new export, run it and commit both files, plus any new font files in `src/assets/fonts/`, which `theme.gen.ts` imports. When it reports problems, fix them in the Design System and export again; neither file is edited by hand. Prettier skips both. The logic is in [`scripts/theme-generator.ts`](scripts/theme-generator.ts), tested in `theme-generator.test.ts` against the committed export, the sitting 3 `tokens.json` in `scripts/fixtures/` (the first with type, kept as downloaded), and a small file with a token or two of every family.

Lint and format config is already here: [`eslint.config.js`](eslint.config.js), [`.prettierrc.json`](.prettierrc.json), [`.prettierignore`](.prettierignore). Vite's React template now ships oxlint and TypeScript 7. Spike 0's scaffold kept these files, skipped oxlint, and installed:

```powershell
npm i -D eslint @eslint/js typescript-eslint eslint-plugin-react-hooks eslint-plugin-react-refresh globals eslint-config-prettier prettier typescript@~6.0
```

TypeScript stays on `~6.0` because typescript-eslint doesn't support 7.0 yet. Move to 7 once it does (D82). This set was tested on 2026-11-25 with ESLint 10, typescript-eslint 8.74 and Prettier 3.10.

## Building and shipping

From [09 · Building & installing](../docs/09-testing-and-release.md#building--installing):

| Target | Output | Install |
|---|---|---|
| Windows | NSIS `-setup.exe`: `npm run installer` | Run the installer |
| Android | Signed release APK | Copy to the phone, or `adb install -r` over USB |

- **`npm run installer`, not `npm run tauri build`:** it adds `src-tauri/tauri.installer.conf.json`, which puts the model files from [`models/`](../models/README.md) in the installer, after `scripts/models.ts` has checked them (D226), and `THIRD_PARTY_NOTICES.txt`, which `scripts/notices.ts` writes just before (D239, D251). They have a config of their own because Tauri refuses to compile when a listed file is missing, and CI and a fresh checkout have none.
- No auto-updater in v1.
- **The Android release keystore never enters this repository.** Generate it once at the start of P2, keep it outside the repo, and keep an offline backup (F25). See [`src-tauri/`](src-tauri/README.md#never-commit).
