# app/src: the interface

React + TypeScript: the screens, the map renderer and the theme. It talks to the core only through the commands and events of [`biovault-tauri`](../../core/biovault-tauri/README.md).

## Planned contents

| Area | What | Phase | Spec |
|---|---|---|---|
| Screens | Built: Inbox (a page of its own, D135, with your open leads above its papers, D206), Search (the Find papers page, D122), Paper (with processing), Vault and Categories (the list pane, D186). Settings, a dialog, with Stats, Export and import, Trash and About in it (D234; devices in P2), and the first run. The shell's keyboard and focus model (tab order, F6, the Esc order) is in 07 (D140) | P1 | [07 · Other screens](../../docs/07-map-and-interface.md#other-screens-p1-unless-noted), [02 · Screens](../../docs/02-features-and-flows.md#screens) |
| Shell layout | `layout.css`: the paper view's and the vault list pane's widths, plain CSS `clamp()` over the canvas right of the sidebar (D121), with the paper view's drag capped so the map keeps `size-map-min` (240, D127). The shell imports it and renders the list pane only while it is open. On the pages with no map (Find papers, Inbox; the canvas has the class `page`) the list keeps 320 instead: the paper view stops where the column would drop under 320 (D148), and lies against the window's right edge, full height, while the column takes the rest (D178). Below the S canvas, under a column of 800, the paper view lies over the list (D155); a container query can't read variables, so `scripts/layout.test.ts` checks that breakpoint against the tokens | P1 | [07 · Other screens](../../docs/07-map-and-interface.md#other-screens-p1-unless-noted) |
| Map renderer | d3-force layout in a Web Worker + PixiJS drawing; layers, focus mode, stable positions, Tidy up | P1 | [07](../../docs/07-map-and-interface.md) |
| Theme | `theme/tokens.json`, exported unchanged from the BioVault Design System (its compiled `tokens.css` is ignored), → `npm run theme` → `theme/theme.gen.ts`, the one file every visual reads from. It exports `themeIds`, `css` (a CSS variable for every token, in `:root` and `[data-theme]` blocks), `map` (one object per theme, keyed by exact token names, for the map renderer; every `map-` token is in both, D172) and `fonts`. Generated, never edited by hand; fonts go to `assets/fonts/` and icons to `assets/icons/` (D91, D109, D110). Token names follow D113, families D114 and D172, type D118. The generator is built (D101), type part included. Export 5 is committed (D249: 196 tokens; after Export 4, D204, Export 3.3, D187, Export 3.2, D158, D161, D162, Export 3, D152, Export 2, D143, Export 1.1, D132, and Export 1, D125): every family has tokens. **The 60 UI icons are in `assets/icons/` (D128), and the file name is the key** (`tidy-up.svg` is `tidy-up`). They come unchanged from the Design System, `theme.gen.ts` doesn't list them, and their licences are in [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md#icons-d128). Render them inline, not as `<img>`, so they take `currentColor` and keep their 1.5 px line at every size. The font files in `assets/fonts/` ship whole: **never subset or modify them**, since a modified copy would have to be renamed under their license (D116). `theme.gen.ts` imports them, so they land and leave with `tokens.json` | P1 | [07 · Design brief](../../docs/07-map-and-interface.md#design-brief) |
| Generated types | `bindings.gen.ts`: the commands, events and types of `biovault-tauri`, written by tauri-specta when `cargo test` runs (D167). Never edited by hand; Prettier and ESLint skip it, and CI fails if it's stale | P1, since 1.3 | [04](../../docs/04-architecture.md#core--interface-boundary) |
| Timelapse | Replays the map's growth at current positions | P3 | [07](../../docs/07-map-and-interface.md#timelapse-p3-d74) |
| Sketch canvas | perfect-freehand, strokes stored as point lists | P3 | [07](../../docs/07-map-and-interface.md#sketch-canvas-p3-d67-d75) |

Home screens (D58, D93, D102): the desktop opens on Home, the map blurred behind one search box, inside a narrow left sidebar that replaces D58's side panels. A click on the map clears the blur and docks the search box at the bottom. The paper view is a panel on the right over the live map, so the map stays visible while you process. The phone opens on the Inbox, with tabs Inbox · Search · Map · Vault.

## What's here (steps 1.3 to 1.8)

| File | What it is |
|---|---|
| `main.tsx`, `App.tsx` | The theme installed (a constructed stylesheet: the CSP refuses inline `<style>`) and its fonts registered; the shell: sidebar, pages, F6 and `/`, the toast, the first run, the vault that can't be opened, offline (the system's signal and the core's `online` check, D178), and whether the keyboard or the pointer is moving focus, which the focus ring follows |
| `state.tsx` | What the shell shares: the toast, moving between pages, each paper's lookup as it arrives, the papers whose completion moment waits or has played (D184), what asks first before you leave a page with something typed, and where the focus goes after a delete |
| `settings/` | Settings' sections (D234), one file each, and the words of Trash's rows. `exporting.ts`, beside `App.tsx`, keeps an export going while Settings is closed, and ends it, or an import, before the window closes |
| `pages/` | The first run, Home, Find papers, the Inbox, the manual form. `MapPage.tsx` holds the one map, for Home, the Map page and the panes, with what lies over it: the list pane (`ListPane.tsx`: the Vault, the category tree and a category's list, D186) and the paper view. `space.ts` is what they share: what is open, the search, the filters (D229) |
| `map/` | The map (step 1.7, D230). `graph.ts` turns the core's `map()` into dots, small nodes and lines; `layout.ts` places the dots, in `layout.worker.ts`; `usePlaces.ts` keeps them where they are and sends what moved; `engine.ts` holds the camera, what is bright and what is moving, and draws only when something changed; `paint.ts` and `labels.ts` say what to draw, `stage.ts` draws it with PixiJS, in a file of its own loaded after the first screen. `MapView.tsx` is the pointer, the keyboard and the controls. Tests draw with `stage.fake.ts` |
| `components/` | Icons, overlays (tooltip, menu, popover, dialog; the first three drawn in the top layer and kept inside the window, D178), feedback (toast, notice, empty state), badges, the paper grid, the paper view (`PaperPanel.tsx` adds a hand-entered paper's Edit details and Add a DOI or PMID), its findings (`Findings.tsx`) and category picker (`Picker.tsx`), the checklist and category chips; the title bar (`TitleBar.tsx`, D192), links and Link to… (`Links.tsx`, `LinkTo.tsx`), attachments and their viewer (`Attachments.tsx`), a lead's view (`LeadView.tsx`); form fields (the year range both filter bars use among them); the Vault's and the map's filters (`Filters.tsx`, their rules in `lib/filters.ts`) and deleting a link (`unlink.ts`) |
| `adder.tsx`, `adding.tsx` | Adding by identifier: the lookup and its outcomes; the search box and the Add by DOI or PMID popover |
| `dialogs/` | "Is this the same paper?", "Discard this paper?" |
| `lib/` | Wording, links, filters, Read's timing, the category tree and its name rules (pure, tested without a DOM), and small page helpers. `dom.ts` holds the focus rules every screen shares: where F6 lands, the focus kept when its control goes, and letters as shortcuts (D217, D218). `window.ts` moves the window; use it, not `data-tauri-drag-region` (D214) |
| `app.css` | Every style, from the theme file's variables |

## Map rules to know before writing code

- **Positions are data.** Write `(x, y, pinned)` only when the simulation settles or a drag ends, never per frame.
- New dots settle near what they link to. Pinned dots never move unless you move them.
- Filtered-out dots dim; they don't vanish.
- Panels cover the map; they never rescale it. When the container changes size, keep the camera's scale and move the world by the change in its left edge. Only Frame all fits (D134).
- Target: 1,000 dots + 3,000 links at 60 fps on the desktop, smooth on the phone.

## Tests

Vitest + Testing Library for the logic-heavy pieces: merge display, processing rules, map state ([09](../../docs/09-testing-and-release.md#test-layers-d75)). `lib/`'s tests need no DOM. `ui.test.tsx`, `processing.test.tsx` (step 1.4), `linking.test.tsx` (step 1.5), `finding.test.tsx` (step 1.6), `map.test.tsx` (step 1.7) and `settings.test.tsx` (step 1.8) run in jsdom (`// @vitest-environment jsdom`) with `bindings.gen.ts` mocked.
