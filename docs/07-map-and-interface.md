# 07 · Map & interface

The map is BioVault's signature view (D33): you should be able to watch it grow as your knowledge does.

## Renderer (D72)

- **Layout:** d3-force simulation (link force, many-body repulsion, collision, weak category clustering force — my call) running in a **Web Worker** so the UI stays smooth. Only papers and leads are in the simulation: findings, notes and sketches sit in slots around their parent and take their positions from it, so the layout's cost follows the paper count (D96).
- **Drawing:** PixiJS (WebGL/WebGPU, Canvas fallback). One retained scene graph; nodes and edges as batched sprites/graphics.
- **Colors with alpha:** map colors stay 8-digit hex in the theme file (D110). PixiJS 8 applies that alpha in Graphics fills and strokes and in `Text` fills, but drops it wherever the color becomes a tint: `tint` on sprites, Graphics and containers, `ParticleContainer` particles, and `BitmapText` fills (checked on WebGL with PixiJS 8.23, 2026-12-05). There, split the color at use: `tint` takes the color and `alpha` takes `new Color(hex).alpha`. The token format stays as it is (D126). The whole-object alphas `map-dimmed-alpha` and `map-lead-resolved-alpha` are separate numbers that multiply with a color's own alpha (D115).
- **Home's blur (D102):** one blur over the whole map, never on single dots (D72). Draw the map once and blur it once (a snapshot, or one filter on the whole canvas element), then cross-fade opacity between the blurred and the live map during the transition, rather than animating the blur radius every frame; the map still renders only when something changes (D86). Check it in WebView2.
- **Level of detail:** labels appear only above a zoom threshold or on hover/focus; edges thin out when zoomed far out; off-screen culling. Zoomed in, a paper's label shows its category (the deepest category of the first one you picked) with a short title of about 40 characters; closer in, author and year join. Findings, notes and sketches stay unlabeled until their paper is focused (D97). Labels use the `map-label-title` and `map-label-category` styles from the theme file's map object, over a `map-label-halo`; the renderer upper-cases the category line and applies its letter spacing (D115, D117, D118). Their zoom bands come at design sitting 11.
- **Camera and container (D134):** panels cover the map; they never rescale it. When the map's container changes size (the paper view or the list pane opens or closes, the sidebar folds, the window resizes), the camera keeps its scale and moves the world by the change in the container's left edge, so nothing moves on screen. If the open paper's dot would end up under a panel, the camera pans just enough to show it, without zooming (D33). There is no fit-to-view on resize: Frame all, or your own zoom, is the only thing that changes the scale, and Home ↔ Map keeps it too.
- **Motion (D124):** durations and curves come from the map object (`map-duration-…`, `map-easing-…`). Faint → full: the fill rises from muted to solid in 480 ms while the dot swells to about 120% and settles, 720 ms in all (the swell's exact size comes with the node sizes at sitting 10). With reduced motion (`prefers-reduced-motion`, which follows Windows' Animation effects), the camera and Tidy up become cuts, faint → full a 200 ms cross-fade with no swell, and nothing loops. A paper processed away from the map (on the Inbox page, D136) gets the settle when you next see it: "See it on the map" pans the dot into view (no zoom, D134) and plays the settle once; opening the map from the sidebar plays it once on each paper processed away since your last visit, without moving the camera. A short in-memory list is enough.
- **Target:** 1,000 papers with their findings, notes and sketches + 3,000 edges at 60 fps on desktop and smooth on the phone (Spike 0 test 4: pan and zoom passed on the phone, measured, and on the desktop, by hand; D86). Step 1.7 re-measures with the small nodes in the mix (D96).

## What's on the map (D32)

| Element | Base layer | Optional layer | Notes |
|---|---|---|---|
| Processed paper | ● solid dot in the paper main color (D94) | — | Grows with its typed links, both directions: square-root scale, soft cap; no sliders (D95). Selected: a soft halo. Retracted or withdrawn: a faint crimson ring (D107, D115) |
| Inbox paper | ◌ muted dot in the paper main color: a light fill inside a fine outline (D94, D115) | — | Becomes solid when processed (D59); stays at the base size (D95). The outline keeps it apart from dimmed dots in greyscale (D115) |
| Your links | Lines, **one style per type** | — | supports/extends drawn with direction; in the neutral color for everything you add (D94) |
| Findings, notes & sketches | Small nodes tied to their paper (or to their finding when a paper has several); a note's subnotes hang off it, one level deep. Always shown; zooming in adds their details. Finding-level links attach to finding nodes | — | D96, in the neutral color for everything you add (D94): findings solid, notes and sketches one step quieter, and a quiet tether to the parent (D115). The tie to the parent isn't a typed link, so sketches still never feed links, "related" or search (D67) |
| Leads | — | **Leads layer**: distinct shape (e.g. ◇), no evidence labels; fade to 40% when resolved (D115) | D27, D36; in the neutral color (D94): a light fill inside an outline (D115) |
| Suggestions (P3) | — | **Suggestion layer**: dashed lines for citation/similarity candidates | Always visibly different from your links |
| Keyword hubs (P3) | — | **Keyword layer**: hub nodes for shared OpenAlex topics/MeSH | Off by default — they dominate large maps |

**Filters:** category (incl. sub-tree), study type, species, peer-reviewed, year, processed/inbox. Filtered-out dots dim rather than vanish (my call), so the map keeps its shape. Dimming, here and in focus mode, fades the whole object (fill and outline) to 25% (D115).

**No category colors (D94):** categories show through labels, filters, the category tree and the layout's weak category force. There are no category nodes, and warning colors (retraction) are only marks, never fills.

**No color state for hover or new papers (D115):** hover shows the pointer and the hover card only (the phone has no hover), and a newly added paper arrives with motion only (design sitting 4).

## A stable, shared map (D73)

- **Positions are data.** Each paper's and lead's `(x, y, pinned)` is stored and synced (LWW); findings, notes and sketches take theirs from their parent (D96). Both devices show the same map; it doesn't reshuffle between sessions.
- **New dots** start next to the centroid of what they link to (or their category's centroid; or the map's edge if unlinked), then the simulation runs briefly around them only — existing dots barely move.
- **Drag to pin** a dot where you want it. Pinned dots never move except by you.
- **Shift-drag to link:** Shift-dragging from one dot to another draws a link, then you pick its type; a **Link to…** action does the same from the keyboard (D98).
- **Tidy up** re-runs the full layout for unpinned dots, animated, with an **Undo** for the whole tidy-up (my call).
- **Write policy:** positions are recorded when the simulation settles or a drag ends — never per frame.

## Focus mode & navigation (D33)

- Click/tap a dot → camera eases to it; its 1-step neighbors (2-step on desktop, toggle) stay bright; everything else dims. The paper panel opens on the right, over the live map, so the dot stays in sight (D93, D102), or as a bottom sheet (phone).
- Click a line → shows link type + note; buttons to open either end.
- **Controls (D107):** top right, an options menu (layers, filters, Tidy up, Frame all) and the Timelapse button, hidden until P3 #1; bottom left, a Legend button that opens and closes the legend. No zoom buttons: zoom with the wheel, a pinch, or `+` and `−`. Both are 32 high (D119). The toolbar sits 16 from the visible map's top-right corner; the Legend button 16 from the left and 24 from the bottom, showing its icon alone when the visible map is under 640 wide (D121).
- Keyboard (desktop, my call): `/` on Home opens the search box on the last scope used, with no visible hint (D99, D102); on the map it focuses the docked bar, which searches your vault (D122). `Esc` exit focus, `F` frame all, `T` tidy up, `+`/`−` zoom (D107), and **Link to…** to link the focused dot (D98).

## Phone map (D18, D33)

- Same data, same positions; viewport fits to screen.
- Dots only, with no category colors (D94); labels on zoom; tap for focus; long-press a dot to start drawing a link to another dot.
- Layers and filters in a bottom sheet.

## Timelapse (P3, D74)

- **Timelapse** button in the map's toolbar: designed in Phase 1, hidden until P3 #1 (D107). The map clears and replays history **at today's positions**:
  - a paper appears (faint) at its save time, turns full at its processed time;
  - links draw at their creation time; leads appear and fade at their open/resolved times;
  - deletions disappear at their deletion time.
- Controls: play/pause, speed (1 day/s … 1 month/s), **scrubber with dates**, current date label, counts (papers, links).
- Data needed is already recorded from day one: HLC timestamps on every entity, and the op log (kept in full, [05](05-sync-spec.md)). A paper's "processed at" moment is the HLC of the op that first made it meet the processed conditions, recovered by replaying the log (D37). No historical positions are needed.

## Design brief

The visual identity is designed in the **BioVault Design System**, the only place design is made (D91); the design step 1.3 needs is done before 1.3 starts (D92). The direction is **Field notebook**: a light paper ground, ink-dark text and an annotated, written-in feel; its principles are in the Design System README (D103). Everything visual reads from **one theme file**, `app/src/theme/theme.gen.ts` (colors, sizes, fonts, line styles, animation timings). `npm run theme` generates it from the Design System's `tokens.json`, exported to `app/src/theme/tokens.json`; it's never edited by hand, so design changes drop in without code changes (D75, D91). Any design must cover:

1. **Dot states:** processed (full), inbox (faint), selected (a soft halo), focused-neighbor, dimmed-by-filter, retracted or withdrawn (a faint red ring, unmistakable without color: a ring around a paper means retraction only, D107).
2. **Lead shape** (open vs resolved/faded).
3. **Five link line styles** + direction markers for supports/extends; your links vs dashed suggestions (P3).
4. **Map colors** — one main color for papers (muted in the Inbox, solid once processed) and one neutral contrasting color for everything you add; warning colors only as marks. No category colors (D94). **Done (D115):** the paper states, your additions, the tether, the labels and the two whole-object alphas; the halo's radius, the sizes and the link colors come at sitting 10.
5. **Evidence label badges** compact enough for the paper panel and search results. **Done (D137):** outlined badges (`border-subtle`, the `badge` style, `text-secondary`) on an opaque `surface-raised` base, `size-badge` (20) in rows and `size-badge-l` (24) in the paper view. Full words, one wording everywhere:

   | Label | Values, as shown |
   |---|---|
   | Study type | Randomized trial · Meta-analysis · Systematic review · Clinical trial · Observational study · Case report · Review · Preprint or other · Other study type · Study type unknown |
   | Species | Human · Animal · In vitro · Human and other · Species unknown |
   | Peer review | Peer-reviewed · Not peer-reviewed · Peer review unknown |
   | Retraction | Retracted · Withdrawn preprint · Expression of concern · Correction issued. Rows leave out none and unknown; the paper view says "No retraction or correction" or "Retraction status unknown" |
   | Sample size | "n/a" (Phase 1), in the paper view only |

   Unknown is quieter but present (`text-tertiary`, a dashed outline). The retraction tiers differ by form: Retracted and Withdrawn preprint a `danger` fill with white words and the `error` icon; Expression of concern a `caution-subtle` tint with `caution-text` words and the `warning` icon; Correction issued a `notice` outline with the `info` icon. A row shows one tier (`label_retraction` holds the strongest) first on its label line, and its year once, in the metadata line. A label you corrected carries the `edit` icon, named "Edited by you", and its menu ends with "Back to the sources' value". Hovering an unedited label gives one fixed line for its kind of label (the core doesn't record which source set it); on an edited label, when you changed it and what the sources say (D144). The filter menus use the same wording.
6. **Zoom behavior:** when labels appear (category and short title, then author and year, D97); edge thinning; cluster legibility at 1,000 papers with their small nodes (D96).
7. **Phone layouts:** Inbox list, bottom sheet paper panel, map gestures.
8. **Timelapse** look: how appearing/filling/drawing is animated.
9. **Empty states:** first launch, empty Inbox, empty map: one short line of copy and a matching icon from the UI icon set, no illustrations (D105). The icon sits alone at 48 (`size-icon-empty`) above the line (D128). **Done (D141):** two forms, centred with the 48 icon on pages and the map, compact (a 20 icon beside the words) in the list pane and the paper view's sections. Error blocks take the same two forms, with Retry first. Each empty state's copy comes with its screen.
10. **Light/dark:** light first; a dark theme is committed, its timing open. Colors are named by role, so dark is a second set of values for the same names (D104). The light palette exists: paper and ink grounds, a burnt orange accent, crimson danger, an ink-blue paper dot and warm graphite for what you add (D112).
11. **Type:** **Done (D116, D117).** Source Sans 3 for the interface, counts and years; Source Serif 4 for paper titles, abstracts and your words (in italic); Source Code Pro for identifiers only. 16 styles at density M (`body` 14/20, `abstract` 16/26, and since D133 Home's `greeting`, serif 24/30), with the map labels' two base styles. The fonts ship whole and unmodified, never subset (D116). The serif and the mono fall back to the sans for the few glyphs they lack; rare letters none of the three has (Ǆ–ǌ, Ǩ) and other scripts fall back to Windows' fonts (D116).
12. **Space, shape, depth and motion:** **Done (D119, D120, D124).** Ten spacing steps on the 4 px base; soft corners (4, 6, 8, 12 and round); controls 28, 32 and 40. Things printed on the page get a 1 px line, things that float over it a soft ink shadow, in six layers from the map to toasts. A calm tempo (160, 240 and 360 ms, exits a quarter faster) with a soft-arrival curve. The motion table, with each motion's reduced-motion version, is in the Design System README.
13. **Icons and controls:** **Done (D128–D131).** BioVault's own set of 60 icons in `app/src/assets/icons/` (Export 1.1, D132): a 24 grid, a 1.5 px line at every size (`vector-effect="non-scaling-stroke"`), outlines only, drawn in `currentColor`. Each file's name is its key (`tidy-up.svg` is `tidy-up`). Render them inline, not as `<img>`, or they lose `currentColor` and their line scales. The Design System's Components section specifies buttons, inputs and selection controls on the tokens: 16 cards, each with every state and the token it uses in its README, and the accessible name of every icon-only button in the Icons README. The cards are static pictures, not code: the app builds its own components from them, on the theme file.
14. **Labels, rows, shell parts, feedback and overlays:** **Done (D137–D142).** The Components section adds cards for the evidence badges, the status mark, tags and category chips, the paper row (five variants) and Trash rows (sitting 6); the sidebar, the paper view's frame, the list pane, the page header, section headers and the resize handle; toasts, inline notices, the retraction banner, progress, empty states and error blocks; dialogs (the comparison and the irreversible one included), menus, popovers and tooltips with keycaps (sitting 7). As with item 13, each card's README lists the tokens per state and the app builds its own components from them. The status mark is the map's dot at `size-status-dot` (10) and reads the `--map-paper*` variables, so a list and the map always match (D138).

## Other screens (P1 unless noted)

**The desktop shell (D102)** replaces D58's three-pane layout (D93): a persistent frame of a narrow left sidebar and the map filling the rest. The sidebar has the logo and a collapse toggle at the top (collapsed shows icons only); the rows Home, Map, Find papers (D122), Inbox (its count always visible, F-04, as a bare number at the icon's corner when the sidebar is folded, D140), Vault and Categories; and at the foot the vault's name and a settings button. Until a name exists (Settings and first run, step 1.8) it reads "Your vault". The native Windows title bar stays. Until the map renderer exists (step 1.7), the shell sits on the plain map ground with no dots, and the Map row stays hidden (D111).

**The shell's states (D145):**
- **Selection:** the selected row keeps the `selection` tint and its 600 label. Export 3 makes the tint solid `#d1cbbd`, so selected list rows, the scope switch and applied filter chips follow. The focus ring inside a selected row stays `accent`, at 2.88:1, a known exception ([09](09-testing-and-release.md)). On a selected row, captions and "Saved" step up to `text-secondary` and `text-primary`.
- **Offline:** a small notice card in the sidebar's foot: "You're offline · Your vault works. Searching waits for the internet." Folded, it is the `offline` icon above Settings, with a tooltip saying the same. It appears when the connection drops (the system reports it, or every source fails with a network error) and leaves by itself once a request succeeds, with no toast; `role="status"`, announced once.
- **Before step 1.7:** Home's box on the plain dotted ground, with no blur, nothing to click through to, and no Map row.
- **First launch:** general prompts only (no name before 1.8). The stats line reads "Your vault is empty. Find papers, or paste a DOI with +." The Inbox count shows 0, on the row and the rail, on every page.
- **Placeholders:** "Search your vault" (Home in My vault, and the docked bar); "Search PubMed, Europe PMC and OpenAlex" (Find papers).
- **Home ↔ Map** (F8): one move in `duration-slow` with `easing-enter`. The blurred snapshot cross-fades into the live map, drawn once and never re-blurred per frame. The box glides and shrinks to the docked bar; the heading and stats line fade in the first 40%, the map controls and the Legend over the last half. Focus stays in the field, and the map keeps its zoom. Reduced motion: a cross-fade in `duration-reduced`. The storyboard is on the canvas, page "S1 · Shell".
- **Focus order:** on Home, the search field takes focus on arrival, then +, the scope switch (one stop; ← → choose), and Send once there's text. On the map, map options, Legend, then the docked bar; the map itself becomes a stop with its keyboard model at sitting 10. In the paper view, its title first (D140), then its header's actions, More, Close, then the sections.

**The shell grid (D121):** designed at 1920 × 1010, checked at 1536 × 800 and 1280 × 680. The window can't be made smaller than 1280 × 720 (`minWidth` and `minHeight` in `tauri.conf.json`).
- **Sidebar:** 240 open, 56 collapsed.
- **Paper view:** a third of the canvas right of the sidebar, held between 480 and 760 (560 at full size). Dragging its edge changes its share, which is remembered on the device and never synced.
- **Vault list pane:** a quarter of the canvas, between 320 and 400.
- **Home box:** at most 720 wide, centred, never closer than 64 to either side, over the map blurred by 6 px and faded to 0.6.
- **Docked search bar:** 40 high, 360 to 600 wide, centred over the visible map, 24 above the bottom, never over the Legend button.
- **Nothing collapses by itself:** everything narrows together as the window narrows, and only you fold the sidebar. At 1280 the map keeps 560 with the paper view open and 240 with both panes open. Then the docked bar spans the map less 16 on each side, and the Legend button sits above it.
- The two pane widths are plain CSS `clamp()` over the canvas's width, in [`app/src/layout.css`](../app/src/layout.css). **The drag is capped so the map keeps at least 240** (`size-map-min`, D127): the paper view stops at 760 or at the canvas less the list pane and 240, whichever is smaller. The cap only bites while the list pane is open, and at the smallest window it equals the panel's 480 minimum. Step 1.3's drag handler stores the share it shows, so dragging back answers at once. The ⅓ and ¼ shares stay in the CSS as D121's formula. On pages the list keeps 320 instead (D148, below).
- **Panels cover the map; they never rescale it (D134).** Opening a pane, folding the sidebar or resizing the window changes only how much of the map you see: the map keeps its zoom and nothing moves on screen. A pane on the right covers the map's right side; when the list pane opens on the left, the camera shifts by its width ([Renderer](#renderer-d72)).

**Pages (D122, D135):** Find papers and the Inbox are pages of their own, filling the canvas right of the sidebar with no map mounted. On a page, selecting a paper opens the same paper view on the right, beside the list (no shadow, nothing covered), and the list narrows. The page's content is held to `size-page-max` (1248, Export 3) and centred, inside a `space-6` margin, so at S the column is 992 (D146). **The paper view drags as on the map, with the list keeping 320** where the map kept 240 (D148): it stops at 760, or at the column less 320. At S that is 672; at M and L its own 760 comes first.

**Find papers (D146):** the page opens with focus in its search box (`/` from anywhere does the same). Before a query, your recent searches are listed at the top of the column (× removes one, Clear removes all), with the tip as one line under them; before your first search, the tip alone, centred. Results stream in as [06](06-sources-and-search.md#search-flow-f-01) describes, nothing moving under the pointer or the focus; new rows enter with `duration-base` and `duration-stagger`. A paper you have shows its dot, the in-vault tag and **Open** instead of Save; a likely match shows the look-alike line with Compare, and Save on it opens the comparison (D142). The look-alike line's reason is always "same title, first author and year, and no identifier to tell them apart" (D144). Under 400 wide, the filter bar's source switch becomes a Select ("All sources · 67"). The states (pending, partial, failures, offline, no results, filtered to zero) are in 02's F-01.

**Adding papers (D147):**
- **Paste DOI** is a popover under Home's +, 360 wide, with one identifier field ("DOI, PMID or PMCID") and Add to Inbox, disabled until something is recognised. Enter adds; Esc closes and returns focus to +. The search box recognises the same in either scope, with the hint "Looks like a DOI · Enter adds it to the Inbox". A field with no identifier says "That isn't a DOI, PMID, PMCID or URL. To search for papers, use the search box." The outcomes are in [06](06-sources-and-search.md#add-by-identifier-f-03).
- **The manual form** is the paper view in an edit mode, on the Inbox page, beside a selected "New paper" draft row that exists only in the interface until Save. Fields: Title (required), Authors ("Surname and initials, separated by commas"), Journal, Year, DOI, URL, Abstract. **Validation on Save:** an error under each field, a danger notice above the form saying how many need a look, and focus to the first. Title can't be empty, Year is four digits, a DOI starts "10." and has a "/", and a URL starts with http(s). Errors clear as you type. Leaving with anything typed (Cancel, Esc, or leaving the page) asks "Discard this paper?", with Cancel and the crimson Discard (D142). Saved, the paper is "Details unverified" with unknown labels, and the toast offers Undo.

**The Inbox page (D148):** the column follows Find papers. Papers are listed newest first by when they entered the Inbox (Sort also offers Oldest first and Year). A long Inbox draws only what's on screen; ↑ ↓, Home, End, Page Up and Page Down move the selection. Two empty states, both offering Find papers: before your first save, "Nothing waiting yet · Papers you save from Find papers, or add by their DOI, wait here until you process them."; when all are processed, "Inbox zero · Every paper you've saved is processed. New saves will wait here." From step 1.4, when papers can leave:
- **Leaving:** a processed row's dot fills (D136) and the count drops at once. The row stays, "Processed just now", with More only, while it's selected. When the selection moves on or you leave the page, it folds (height and opacity to 0 in `duration-base-exit`, `easing-exit`) and the rows below slide up; at once under reduced motion.
- **Coming back:** a paper that loses its takeaway or its last category returns to the top, faint, with "Back in the Inbox · <why>" in `text-secondary`. The core doesn't yet record when a paper entered the Inbox or why it came back ([03](03-data-model.md#paper)).

+ Lead (D140) is drawn in the header and stays hidden until leads exist (step 1.5).

**The shell's parts (D140):**
- **Paper view header:** one sticky row, 48 high, at the top: the paper's verbs on the left (Process for an Inbox paper, Save for a preview, then Read, which says which copy it opens: "Read free copy" or "Read at publisher"), More and Close at the right edge. One primary at most (a processed paper has none). More holds Refresh details, Copy DOI, Link to… and Delete. Close's tooltip reads "Close the paper view · Esc". The header gains a `border-subtle` hairline once content scrolls under it. A retracted paper shows the retraction banner, a solid `danger` band, right under the header (D141). It says "A source BioVault checks lists this paper as retracted" (or "this preprint as withdrawn") and links to the publisher's page from the DOI; without a DOI, the paper's PubMed or Europe PMC page; with neither, no link. There's no Notices section in Phase 1. Expression of concern and Correction issued take a quieter inline notice: "A source lists an expression of concern for this paper" / "a correction to this paper", with the same link (D144).
- **List pane header:** the title in `panel-title`, a bare count, Close at the right; a category opened from Categories adds "‹ Categories" above the title.
- **Page header** (Find papers, Inbox): the title, a bare count, the page's actions at the right (Inbox: Sort and + Lead; Find papers: Open in Google Scholar); pages have a `space-6` margin.
- **Section headers** (Findings, Links, Categories, Attachments, Abstract): the chevron first, the label in the `section-header` style (capitals), a bare count; the whole row is the toggle, and an action (Add finding) sits outside it. Sections fold in `duration-fast`; whether a kind of section is folded is remembered on the device.
- **Resize handle:** the panel's edge itself, no grip: at rest its hairline, on hover a 2 px line in `border-control`, `text-secondary` while dragging. The hit area is `size-resize-hit` (8), centred on the edge. It is a focusable `separator` with its value in pixels: ← and → move it by 16 (by 64 with Shift), Home and End go to the limits, and a double-click restores the default share.

**Keyboard and focus (D140–D142):**
- **Tab order:** sidebar → list pane → main area → paper view → a toast's action. **F6** and Shift F6 jump between those regions.
- **Esc closes the topmost thing first:** a tooltip, then a menu or popover, then a dialog, then focus mode, then the paper view, then the list pane.
- **Focus moves with what opens:** opening a paper moves focus to its title (a heading with `tabindex="-1"`); closing anything returns focus to what opened it. A dialog opens with focus on its safest choice and traps it until it closes. A popover with controls keeps focus inside; a card that only shows (the map's hover card) never takes it.
- **Undo:** Ctrl Z undoes a delete or Tidy up while its toast is up.
- **Menus:** the keyboard's active item shows the focus ring inside it; context menus open on right-click or Shift F10. Keycaps show in tooltips and menus, with Windows names (Ctrl, Shift, Esc).
- **Tooltips** appear at once on keyboard focus (after `duration-hover-delay` on hover). An icon button's tooltip repeats its `aria-label`, so it is hidden from screen readers.
- **Lists of papers** are a `listbox`, each row an `option` named by its title: ↑ and ↓ move the selection, Enter opens the paper view, and the row's actions are buttons reachable with Tab (D139).
- Buttons show the focus ring to keyboard users only (`:focus-visible`); text fields show it on any focus (D129, D142).

**Feedback (D141):** one toast at a time, paper (`surface-raised`, a hairline, `shadow-popover`), bottom centre: over the map above the docked bar, centred on what's visible; on a page, at its foot. Up to `size-toast` wide, it leaves after `duration-toast`, held while hovered or focused, and a new one replaces the old. At most one action; `role="status"`. Notices sit in place, loud by form: an outline for info and success, a tint for warning and danger, solid only for the retraction banner. Copy says what failed, what still works and what to do; a notice stays while it's true, with no ×.

| Screen | Desktop | Phone |
|---|---|---|
| Home | The map, blurred and faded, behind one centred search box (D102): a heading above it (general prompts; a greeting by name about one time in three, once a name exists), set in the serif with the `--type-greeting-*` variables, not `panel-title`'s (D133); Export 3 makes it 40/48 regular, 24 above the box (D145), a stats line below (papers · Inbox · last saved). Inside the box: the **+** menu, the scope switch (D99) and Send, which shows only after typing. Before step 1.7 the box sits on the plain map ground, with no dots (D111) | — (the phone opens on the Inbox) |
| + menu | **Paste DOI** takes a DOI, PMID or PMCID, in a popover under + (D147). **Add link** takes a URL: a paper's URL adds the paper (F-03), any other link becomes a lead holding it (D27); paper URLs only until leads arrive in step 1.5. **New note** and **New sketch** stay hidden until sketching (P3 #5) (D102) | — |
| Map | A click on the blurred map outside the box fades the blur while the box slides down and docks bottom-centre as a one-line bar, with no + and no scope switch. The docked bar searches your vault only and highlights the matches on the map; new papers are found from the Find papers row or from Home (D122). The sidebar's Home row plays the motion in reverse; clicking or typing in the box never triggers it (D102). Arrives with the map renderer in step 1.7: until then there is no Map row (D111) | Map tab |
| Inbox | Sidebar row with its count, 0 included; opens the Inbox page, a list of the papers waiting as paper rows, with no map. Selecting one opens the paper view on the right, where you process it (D135). Order, empty states, leaving and coming back: [the Inbox page](#other-screens-p1-unless-noted) (D148) | Home tab |
| Search | The one search box with a scope switch, Find papers / My vault (D99, D102) → results → paper panel. **Find papers** results fill a page of their own right of the sidebar, with a sidebar row after Map; the map isn't shown there. On Home, choosing Find papers in the scope switch fades the blurred map away (the map steps out, 360 ms) and selects that row (D122). The page itself: [Find papers](#other-screens-p1-unless-noted) (D146) | Search tab |
| Paper | A panel on the right over the live map (D102), or over the Inbox page (D135). A processed paper shows its findings before its abstract; previews and Inbox papers lead with the abstract (D108) | Full screen / bottom sheet |
| Processing | Inline in paper panel: finding editor + "related" prompt + category picker. The finding editor appears above the abstract once processing starts (D108). **The completion moment (D136):** on the map it plays on the dot (D93). On the Inbox page the row's own dot fills, faint → full, with the map's motion tokens, and the toast "Processed · See it on the map" follows; the paper then leaves the list. Before step 1.7 the toast says "Processed" alone | Same, stacked |
| Vault | Category tree + list view with filters, from the sidebar's Vault and Categories rows (D102), in a list pane between the sidebar and the map. Filtering it highlights the matches on the map, and a paper opens in the paper view, so the map never leaves (D123). Its contents are S8's, at sitting 8 or later | Vault tab |
| Trash | Settings → Trash | Settings → Trash |
| Settings | Account-free, from the sidebar's foot (D102): email, API keys, devices (P2), export, stats, about | Same |

**Buttons (D129):** one primary button (an `accent` fill) per view. **Delete is a quiet button in crimson words with the trash icon**, never a red fill: it moves the item to Trash, where it can be restored (F-13). **Dialog footers** are right-aligned, **Cancel first, then the action**; Esc cancels and Enter runs the action. **Dialogs have no ×** (D142): Cancel and Esc close them, and a dialog that only informs has Close in Cancel's place. **An action that can't be undone** (Empty Trash) gets the one crimson-filled button, with its icon; Cancel beside it stays the plain quiet button and holds the focus (D142).

Interface language: English (my call). Desktop is fully usable by keyboard for the core flows (search, save, process, link).

## Sketch canvas (P3, D67, D75)

- A `sketch` block inside a finding. Tools: pen (2–3 widths), eraser, a few colors from the theme, undo/redo, clear.
- Optional **background image**: any screenshot attachment of that finding/paper; drawing over it to circle the key part of a figure.
- Input: pointer events — finger on phone, mouse on desktop; pressure used if available, else velocity.
- Strokes stored as point lists (`[x, y, pressure]`, normalized to the canvas size) and rendered with perfect-freehand.
- **Notes only:** sketches are never fingerprinted, never searched, never used for links or suggestions.
- Sync: a sketch block is "your text" for conflict purposes — concurrent edits keep both versions.
