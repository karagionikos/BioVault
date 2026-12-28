# 02 · Features & flows

Each feature has an ID, its phase, and **"done when"** criteria written so a developer — or an AI agent — can build and check it without re-asking. Details live in the linked docs.

## Feature list

### Phase 1 — Desktop vault (Milestone M1 "it remembers for me")

**F-01 Merged search** *(D29, [06](06-sources-and-search.md))*
- One search box queries PubMed, Europe PMC and OpenAlex in parallel.
- Results are merged so each paper appears once; source chips narrow to one source.
- Each result shows title, authors (first 3 + "et al."), journal, year, and evidence labels.
- Results already in your vault are marked ("in vault · processed" / "in vault · inbox") and offer **Open** instead of Save (D146).
- Results stream in without moving: rows keep their order of arrival, a later source's copy merges into its row in place, and focus, the selection and an open preview stay put. Load more asks each source for its next 25 (D146, [06](06-sources-and-search.md#search-flow-f-01)) and stops at the 200 best matches: "That's the 200 best matches. Narrow your search to see others." (D178).
- The box's × and Esc clear the search, its results included, and bring back your recent searches; leaving the page and coming back keeps both. The filter bar shows before a query too, without counts: filters set then apply to the next search, and running a recent search clears them. A link with no DOI or PMID in it gets a hint under the box (in its foot on Home, D256) instead of a search that finds nothing (D178).
- The page's states (D146): before a query (your recent searches, or a tip before your first), pending, partial ("25 so far · still searching …"), one source failed, all failed (Retry, Google Scholar), offline (the search waits and runs by itself when the connection returns), no results, filtered to zero (Clear filters; once a filter is on, the bar itself ends with Clear all, D178). A result opens in the paper view beside the list; with it open, ↑ ↓ swap the paper at once and keep focus in the list, and Enter or F6 moves into the paper view (D156).
- Each source chip shows its own progress: a spinner while the source searches, its count when it answers, a warning mark if it fails. A source that fails gets a notice naming it and saying which results are shown: "Couldn't reach Europe PMC. Results from PubMed and OpenAlex are below. Retry" (D141; one wording per failure, D159, [06](06-sources-and-search.md#search-flow-f-01)). A source that needs you to act says what fixes it ("OpenAlex didn't accept your key · Sources and keys"; the same for a used-up budget and a rejected Unpaywall email, D159).
- Counts (D160): screen readers hear the merged total ("67 papers from 3 sources"), and a line above the results explains the overlap ("67 papers · 8 found by more than one source"; it was the All chip's tooltip until D178); the source chips keep their own counts. Every count uses English grouping ("1,284"). A row's metadata line is clamped to 2 lines, the journal truncating first; its names take 56 characters at most, so the year always shows (D272).
- The year filter has two messages: "Use a year from 1800 to 2027." and "From must come before To." (D159).
- Saving a result that may be a paper already seen ("May be the same as …") asks first, in a dialog showing the two records side by side: Cancel saves nothing, "Different: save it" saves it as its own paper, "Same paper: join" joins the records (D142, [06](06-sources-and-search.md#identity-merge-d71)) and says "Joined with the paper in your vault" when one of them was yours. A result you have added since the search opens instead, with "Already in your vault" (D190).
- On the desktop the results fill a **Find papers** page of their own, from Home's search box or the sidebar's Find papers row; the map isn't shown there (D122).
- *Done when:* a query that hits the same paper in all three sources shows it once; a source failing (offline, error) shows a non-blocking notice and results from the others; results appear progressively.

**F-02 "Open in Google Scholar"** *(D29)*
- A button that opens the current query in the system browser at Google Scholar. No scraping.
- *Done when:* clicking opens `https://scholar.google.com/scholar?q=<encoded query>` in the default browser.

**F-03 Add by identifier / manual entry** *(D28)*
- Paste a DOI, PubMed ID, PMC ID or URL containing one → details are fetched and the paper goes to the Inbox.
- No identifier → manual entry form; paper is marked **"details unverified"**.
- On the desktop (D147): Home's + offers **Add by DOI or PMID** (D159), **Add link** (since step 1.5 a link that isn't a paper's can start a lead, F-08) and **Add by hand** (the manual form, empty, without a failed lookup first, D178). The first two open a popover under +, and the search box recognises identifiers in either scope (Enter adds instead of searching). A paper found goes to the Inbox, and the Inbox page opens with it selected ("Saved to the Inbox · Undo"). One already in your vault opens where you are ("Already in your vault"); a likely match opens the comparison; not found names what was pasted ("No source has PMID 4123456. Check it, or add the paper by hand."; for a DOI, which is long, "this DOI", D178) with **Add by hand** as the primary button, and editing the field and pressing Enter tries again (D159); a lookup that errors (a timeout, a server error) says "Couldn't reach the sources. Your DOI may be fine." with Retry (D159), and when only some sources failed and the rest found nothing it names the failed ones: "Couldn't reach Europe PMC, and the other sources don't have this DOI. It may still be fine." (D164); offline, adding waits, and only the last one (D190). The manual form is the paper view in an edit mode beside a "New paper" draft row; its year is four digits from 1800 to next year (D178), a paper you have by its DOI opens instead of a copy (D274), and leaving it with anything typed asks "Discard this paper?" ([06](06-sources-and-search.md#add-by-identifier-f-03), [07](07-map-and-interface.md#other-screens-p1-unless-noted)).
- Bare digits in the search box search (D149): "PMID 23691095", or a PubMed or Europe PMC link, adds the paper; 5 to 8 bare digits offer "Add PMID … instead" under the box (in its foot on Home, D256), and Enter still searches. The Add by DOI or PMID popover keeps bare digits as a PMID.
- Every save shows "Saved to the Inbox · Undo", from Find papers as from adding by identifier (D178). Undo moves the paper to Trash, as any delete does; "Moved to Trash · Undo" restores it (D149). A true undo of a save made seconds ago (the paper removed for good, D161) changes the sync spec's purge rule, so it is decided with sync in Phase 2; through Phase 1 Undo moves the paper to Trash (D164).
- A save that fails leaves the row saying "Couldn't save · Retry" (D159).
- A hand-entered paper stays "details unverified" until a source confirms it: with a DOI or PMID, a lookup ("Look it up again"); without one, adding one ("Add a DOI or PMID") or joining it with a source's record found by a search (D149, D150).
- *Done when:* DOI, PMID, PMCID, `doi.org/…` and `pubmed.ncbi.nlm.nih.gov/…` URLs all resolve; duplicates of an existing vault paper open the existing one instead of creating a copy.

**F-04 Save → Inbox → Process** *(D59)*
- Saving puts a paper in the Inbox (status `inbox`).
- Processing = adding ≥1 finding with a non-empty takeaway + choosing ≥1 category → status `processed`.
- **P** starts processing the open Inbox paper, from the list or from the paper, as its Process button does (D217).
- Optional at save: where you found it (the Reddit thread, the podcast's page). On Find papers, "Add where you found it" opens a link field under the row you just saved; the link becomes the paper's first attachment, and its Inbox row reads "found via reddit.com" (D202).
- Your open leads stand in a group of their own above the papers on the Inbox page (F-08, D206). The Inbox count stays papers only: a lead never makes the Inbox look unfinished.
- On the desktop the Inbox is a page of its own; selecting a paper opens the paper view on the right, where you process it (D135). When a paper becomes processed there, its row's dot fills and a toast offers "See it on the map" (D136).
- The Inbox page lists papers newest first by when they entered the Inbox, so one that comes back goes to the top saying what it lacks now ("Back in the Inbox · needs a category"); a processed row stays, "Processed just now", until the selection moves on, then folds away (D148, D149). `inbox_since` records when one entered ([03](03-data-model.md#paper), since 1.4).
- *Done when:* status changes automatically when both conditions are met and back to `inbox` if either is removed; Inbox count is visible on desktop and phone, 0 included (D145).

**F-05 Paper page** *(D24, D26, D108)*
- Abstract, full details, evidence labels, identifiers, categories, findings, links, attachments.
- Order: a processed paper shows its findings right after its labels and actions, above its categories and abstract. Previews and Inbox papers lead with the abstract; once processing starts, the finding editor appears above it (D108).
- **Read** button: opens the best free copy (Unpaywall) if one exists, otherwise the publisher/DOI page, in the system browser. Its words say which: "Read free copy", "Read at publisher", or "Open link" for a hand-entered paper's URL; with none of them there's no button (D150). With no DOI but a PMCID, "Read free copy" opens PubMed Central; with a DOI, Unpaywall decides (D153). With no free copy, a line says "No free copy found · Unpaywall, checked <date>"; a paper with no DOI gets no line, since Unpaywall can't be asked (D153).
- Each identifier copies its bare value on click ("Copied the DOI"); More's **Open in ›** opens the paper on PubMed, Europe PMC, OpenAlex or the publisher's page, only those that have it (D150).
- Authors: up to 5 in full; from 6, the first three, " … ", the last, and the count, which opens every name (D150).
- A structured abstract keeps its labels, drawn as small headings (D150).
- Trial registration numbers mentioned in metadata are shown with a link out (D23): three chips, then "and N more" (D150). Each opens its own registry where a direct link exists (ClinicalTrials.gov, ISRCTN, the EU register, DRKS), the rest WHO ICTRP, and the chip's accessible description names where it goes (a tooltip until D178; D160; the registries and addresses are in [06](06-sources-and-search.md#trial-numbers-d160-d164), D164).
- In 1.3 the paper view shows the paper's details, labels, trial numbers and abstract, with Read, More and Close; since step 1.4 Process comes first on an Inbox paper nobody has started, and its findings and categories show above the abstract (D184, D185). Details arriving after a save or a refresh, a refresh that failed, a hand-entered paper and Delete are in [07](07-map-and-interface.md#other-screens-p1-unless-noted) (D150, D153). Refresh details while offline shows the offline notice, and a source that needs you to act names the fix (D159).
- The vault itself failing has its own screen: "Your vault couldn't be opened", with the reason, Try again and Show the vault's folder; a write that fails is a toast that says why, with Retry when trying again can help (D159, D267, D272).
- You can correct any evidence label by hand; corrected labels are marked "edited by you" (my call — heuristics will sometimes be wrong). Your value is kept beside the sources' value: Refresh details keeps your correction, and "Back to the sources' value" clears it (D144).
- *Done when:* every label shows a value or an explicit "unknown"/"n/a"; Read never opens a paywalled page when a free legal copy is known.

**F-06 Findings & takeaways** *(D21, D41, D67, D96)*
- A paper holds 1..n findings. A finding is an ordered **stack of blocks**: `key_result` (objective), `takeaway` (yours, required for "processed"), optional `note` blocks; a note can have subnotes, one level deep (D96). (Sketch blocks arrive in P3 — the block structure exists from day one.)
- Each finding, note and sketch also shows on the map as a small node tied to its paper (D96).
- Editing (D177): every block is edited in place and saves as you type; there is no Save and no Edit button. Enter is a new line, Ctrl Enter adds a note, Alt ↑ ↓ moves the block, Alt → makes a note a subnote of the note above and Alt ← a note again, and Backspace in an empty note deletes it. Tab and Shift Tab always move the focus (D183). A new finding is a draft: nothing is saved until one of its blocks has text (D184). The takeaway can be moved but not deleted. A failed save keeps your text, with Retry; a deleted block or finding leaves an Undo toast.
- *Done when:* blocks can be added, reordered and deleted; no AI ever writes into a takeaway block (enforced in the core, not just the UI).

**F-07 Typed links** *(D21, D35, D98)*
- Link any two of: paper, finding, lead. Types: **supports →**, **extends →** (one-way); **contradicts ↔**, **same mechanism ↔**, **related ↔** (two-way). Optional note.
- **Where it starts (D199):** "+ Link" in a paper's or a lead's Links section, and Link to… in More: the paper's, a finding's (that finding is the end) or a lead's. From steps 1.6 and 1.7 also a Related suggestion's Link and the map.
- **Link to…** finds the other end in your vault: papers by title, author and year, each with its findings that match under it, then leads by their claim; every word you type has to match the start of a word. An empty field lists the 5 papers you opened last. Where you started stays out, with its paper and that paper's findings.
- **The picker:** the five types with keys 1 to 5, the link read as a sentence ("Ferracioli-Oda 2013 supports Auld 2017"), Swap for the two one-way types, and an optional note in your words (up to 1,000 characters). A pair can share several links, one of each type: a type they share already can't be chosen, whichever way it points. Nothing links to itself, and no finding to its own paper.
- **On the paper (D200):** its links and its findings' in one section, grouped by type and direction ("Supports", "Supported by"); a finding shows its own on its card too. A row opens the other end, and Back (Alt ←) returns to where you were. More: Change type…, Edit note (F2), Swap direction, Delete. A link is hidden while either end is in Trash, and comes back with it.
- **A retracted paper says so** in Links, on a finding's card, in Link to… and in the picker, with the badge its own row shows: Retracted, Withdrawn preprint, Expression of concern or Correction issued (D216).
- *Done when:* a link can be created from the paper page, from the "related" prompt, and on the map by Shift-dragging from one dot to another or with "Link to…" from the keyboard (D98); a link between findings is visible on both papers' pages.

**F-08 Leads & attachments** *(D20, D27)*
- **Attachments (D202):** links and images (PNG, JPEG, WebP, GIF), attached to a paper, finding or lead. BioVault fetches nothing from a link's page: the row shows its site, its address and your caption. The same owner takes a link once. An image is chosen, pasted or dropped on the paper view, asks first over 20 MB, and opens in a viewer, or in your own image viewer. Removing one isn't Trash: "Removed … · Undo".
- **Lead:** a standalone claim or link ("podcast: X affects Y — find the source"). Its claim is 1 to 1,000 characters, edited in place; a new lead is a draft until its claim has text (D206, D207). It starts from "+ Lead" on the Inbox page, or from Add link with a link that isn't a paper's, which becomes its first attachment (D209).
- **Where they are:** the Inbox page's Leads group, newest noted first, the three newest and then "Show 9 more"; its label folds the group (D206, D257). A lead opens in the paper view: its state, its claim, its links and its attachments, never evidence labels, categories or findings (D207).
- **Resolving (D208):** linking a paper or a finding to an open lead resolves it, from either end and with any type; a link between two leads resolves neither, and a link added to a resolved lead changes nothing. The lead says how and by what: "supported by your finding 3 of Ferracioli-Oda 2013". Deleting that link opens the lead again, and so does Trash for the paper or finding at its other end; bringing it back resolves it again (D214). **Re-open** opens it yourself and keeps its links. If the paper that resolved it is retracted, the lead shows its badge (D216).
- *Done when:* leads appear on the map with their own shape and no evidence labels; resolving fades them (D36).

**F-09 Nested categories with suggestions** *(D30, D31)*
- Your own tree (any depth), several categories per paper.
- The tree is alphabetical at every level; dragging, or Move to…, puts a category under another and never reorders (D173).
- Names are 1 to 60 characters, trimmed, and unique under one parent in any case; the same name under different parents is fine (D174).
- Deleting a category never asks (D129): it goes to Trash with its sub-categories, and papers are never deleted with it. A paper left with no live category goes back to the Inbox, the toast says so, and Undo or restoring puts everything back (D174, confirmed in D181). If its name was taken meanwhile, it comes back as "Sleep (2)", and the toast offers Rename (D181).
- Suggestions from OpenAlex topics and MeSH terms, up to 5, learned ones first. Choosing a suggestion adds it; Rename (on new categories) and Ignore are beside it (D175). An ignored suggestion is kept for that paper and doesn't come back unless you show it (D176).
- Suggestions **learn**: once you map a topic/term to your category, future papers with it are pre-suggested there.
- *Done when:* nothing is ever assigned without your confirmation; a move that would put a category inside its own descendant is refused.

**F-10 Vault search** *(D39, D99)*
- Keyword search (titles, abstracts, findings, takeaways, notes, lead text) and meaning search (fingerprints).
- Papers are found by their authors and year too: "riemann 2023" (D223). The words can be in different fields. What has all your words comes first, what only means the same after it (D225). Results stay while a word is half-typed (D226). While your vault is still being read, a line under the caption says how far it is (D223).
- One list, best match first, at most 200 (D211), while the map lights every match (D232): under each title, the field that matched and a snippet with your words marked ("Finding 2 · Takeaway"), or "Similar meaning". A finding's match sits on its paper's row and opens at that finding. Leads are among the results; any filter leaves them out. In a category, the search covers it and its sub-categories, with a way to search all of the vault. A retracted paper shows its badge (D216).
- Reached through the same search box as F-01, with a scope switch (Find papers / My vault); the placeholder names the current scope (D99).
- *Done when:* "muscle recovery" finds a saved paper about post-exercise soreness that never uses those words; results show which field matched.

**F-11 "Related" prompt** *(D12, D39, D59, D66, [08](08-ml.md))*
- On save: a short hint ("you already have 3 related papers"). While processing: the full prompt with the top related papers, findings and open leads (D222) already in your vault, each with a one-line "why" (similar meaning · same category · cites it · shared author).
- Each suggestion: **Link** (choose type) or **Not related**, with Undo. Every decision is logged with a snapshot of its features (D66).
- **Only what is close enough** (D222, [08](08-ml.md#2--the-v1-related-score-d39)): fewer than five, or none, is a good answer. "Not related" holds for that pair from either end. "Ignored" means at least half of the row was on the screen for a second and got no answer.
- **Its place (D201):** between Findings and Categories, the top 5, open while processing and on an Inbox paper, folded once processed; after the Abstract on a paper nobody has started. Never the paper itself, its own findings, what's already linked or Trash. The hint at save is a line under the saved paper on Find papers, "3 related in your vault", only when there are some. A retracted paper shows its badge (D216).
- *Done when:* suggestions appear in under 1 second on desktop for a 1,000-paper vault; decisions are logged even when you just close the prompt ("ignored").

**F-12 The map** *(D32, D33, D58, D72, D73, D94, D96, [07](07-map-and-interface.md))*
- Desktop home screen. Global view; tap/click a dot for **focus mode** (what it's directly linked to stays bright, D229); category filter.
- Layers: base (papers, your links, and the findings, notes and sketches you add, always shown, D96) and leads. (Suggestion and keyword-hub layers come in P3.)
- Papers are one main color, muted in the Inbox and solid once processed; everything you add is one neutral color; no category colors (D94).
- Stable positions saved and synced; new dots settle near what they link to; drag to pin; **Tidy up** re-runs layout.
- Faint dots = Inbox papers; full dots = processed.
- *Done when:* 1,000 dots + 3,000 links pan and zoom smoothly on desktop; positions survive restart; Tidy up keeps pinned dots in place.

**F-13 Trash** *(D53, D241)*
- Deleted papers, findings, links, leads, categories go to Trash for 30 days, restorable.
- **One list, in Settings → Trash** (D241): last deleted first, no filter, and nothing opens. A row says what it is, what comes back with it and the days left. A deleted paper is one row: its findings and links come back with it and aren't listed. Notes and attachments aren't listed either; they have Undo only (D214).
- **Restore** works at once, with Undo in the toast; that Undo is a new delete, so its 30 days start again. Restoring something whose paper is in Trash too brings the paper back; a link brings back both its ends, and is refused when the two got one of its type meanwhile; a category's parents come back as D181 says.
- **Only the 30 days delete for good:** there is no Empty Trash in Phase 1 (D241), since emptying by hand needs a sync rule ([05](05-sync-spec.md#merge-rules-per-data-type)). What has run out goes when BioVault starts and once an hour after.
- Delete is a quiet button in crimson words with the trash icon, never a red fill, since it can be undone (D129, [07](07-map-and-interface.md#other-screens-p1-unless-noted)). Deleting shows the toast "Moved to Trash · Undo", and Ctrl Z undoes it, also after the toast has gone, until another Undo takes its place (D141, D259). Del does the same as Delete on a paper's or a lead's row in the Inbox, the Vault and a category (D265). Only an action that can't be undone gets a crimson-filled button (D142); emptying Trash would be one, and waits for Phase 2 (D241).
- *Done when:* restore brings back the item with its links; items are purged automatically after 30 days.

**F-14 Manual export** *(D53, D242–D245)*
- A button for each format in Settings → Export and import; Windows asks where to save. [12 · Export formats](12-export-formats.md) has what each file holds, field by field. Your API keys are in none of them.
  - **Your whole vault** (complete; can rebuild a vault): one zip with `vault.json`, the operation log and the images. It has your name, your email and Trash too and, in the log, the text of what the 30 days deleted (D245).
  - **Markdown** with `[[links]]` (one note for each paper and lead, Obsidian-friendly), all papers in one folder, categories as nested tags (D244).
  - **BibTeX/RIS** (papers only, Zotero-friendly).
- Markdown, BibTeX and RIS take every paper that isn't in Trash, processed or not.
- One export at a time: it says how far, can be cancelled, and goes on if you close Settings. Nothing half-written is left.
- **Import** (D243) takes a whole vault's zip, and only into an empty vault: no papers, leads or categories (what is in Trash doesn't count). The file is read and checked, then a box says what is in it; nothing is written until Import, and then all of it or nothing.
- *Done when:* a whole vault's export imported into an empty vault reproduces it exactly, images included (round-trip test).

**F-15 Stats** *(D78, D240)*
- Settings → Stats: three plain figures, each with the counts behind it; no charts, goals, streaks or history. (Sync health added in P2.)
  - **Papers processed:** processed out of all your papers, Trash left out.
  - **Links per processed paper:** typed links that touch a processed paper or its findings, averaged; a link between two of them counts for both.
  - **Suggestions linked:** related suggestions you linked, out of those you've seen (D222). An answer you undid doesn't count.
- States: with no data yet, "—" and what brings the figure. 0% is a figure, and rounding never says 0% or 100% unless it is ("<1%", ">99%"). Loading shows still shapes, only after 160 ms; a failure says so once, with Retry.

**F-16 Settings & first run** *(D49, D65, D102, D234–D239)* — my call
- **First launch: three short steps** (D235). 1, what BioVault is, the research-only notice and the privacy note; 2, your name (optional) and your contact email (used for NCBI/Crossref/Unpaywall etiquette); 3, the API keys (OpenAlex and NCBI, both optional since D178). Keys stored in settings, never in code. **Later,** in step 2, goes to Home without the email: what you typed is kept, and the next launch opens at step 2 until there is an email. Searching works meanwhile; only Unpaywall's free copies wait. Each finished step is kept, so closing the app partway resumes at the first unfinished one. A vault set up before step 1.8 sees the steps once, with its email and keys filled in. These steps took the place of step 1.3's form, "Before you search" (D151).
- **Settings is a dialog** (D234), over whatever you were doing ([07](07-map-and-interface.md#other-screens-p1-unless-noted)). **It has no Save button** (D236): a field is kept on leaving it or on Enter, a choice at once. An email that isn't whole isn't kept, and says so; the last good one stays in use.
- **Widths** (D161, D238): Narrow, Default or Wide, for the paper view (480, a third, up to 760) and for the list pane (320, a quarter held between 320 and 400, 480), so resizing doesn't need a drag. After a drag none of the three is chosen.
- **One name** (D235), for Home's greeting and the sidebar: "Good evening, Nikos" and "Nikos's vault", up to 40 characters. The first Home after the first run greets you by name, then about one time in three. Until there is a name, Home shows general prompts only and the sidebar reads "Your vault" (D102).

### Phase 2 — Android + sync (Milestone M2 "one vault, two devices")

**F-20 Android app** *(D44, D58)* — Same features as desktop; home = Inbox; tabs Inbox · Search · Map · Vault. Map on phone: dots (no category colors, D94), labels on zoom, tap for focus mode (D33).
- **Receive shares** from other apps (D18): a URL shared from the browser or a podcast app → if it contains a paper identifier, add by identifier (F-03); otherwise offer "New lead with this link". Needs an Android share-target intent — likely a small Kotlin plugin (verify early in P2).
- *Done when:* every P1 feature works on the phone; sharing a PubMed URL from Chrome lands the paper in the Inbox in two taps.

**F-21 Pairing** *(D51, [05](05-sync-spec.md))* — Desktop shows a QR code; phone scans it; devices exchange keys once. Fallback: type the address.

**F-22 Sync** *(D45, D46, D69)* — Automatic when both devices are on the same network; manual "Sync now". Merge rules per [05](05-sync-spec.md).
- *Done when:* the sync simulator passes; a week of real daily use on both devices produces zero lost or duplicated edits (M2 test).

**F-23 Conflict resolution** *(D51)* — If the same takeaway/note was edited on both devices before syncing, both versions are kept and you pick or merge them.

**F-24 Version check** *(D75)* — Devices refuse to sync across incompatible versions with "update the other device first".

**F-25 Sync health in Stats** — last sync, ops exchanged, conflicts open.

**Also in this phase** *(D275)* — a dark theme, more greetings on Home, and notifications (Inbox reminders, sync problems). They are [parked in the roadmap](10-roadmap.md#parked-for-later-phases); each gets its ID and "done when" with its design.

### Phase 3 — "Next" (in this order, D77)

| # | Feature | Summary | Ref |
|---|---|---|---|
| F-30 | **Timelapse** | Button on the map: replays the map's growth in creation order at current positions, faint→full as papers got processed; play/pause, speed, scrubber | D74, [07](07-map-and-interface.md) |
| F-31 | **Topic feed with "why"** | Followed searches/topics/authors; new papers ranked by relation to your vault; each shows why; peer-reviewed-only by default | D38, D24 |
| F-32 | **Retraction alerts** | Saved papers periodically re-checked (Crossref/Retraction Watch, PubMed, withdrawn preprints); loud banner when status changes | D24, D25 |
| F-33 | **Suggestion layer + keyword hubs** | Dashed citation/similarity suggestions on the map, visibly separate from your links; optional keyword hub layer | D32 |
| F-34 | **Your own link model** | Replaces the hand-tuned "related" score once it beats it on held-out decisions | D66, D70, [08](08-ml.md) |
| F-35 | **Sketching** | Sketch blocks in findings: freehand + drawing over screenshots; finger on phone, mouse on desktop; notes only | D67, D75 |
| F-36 | **In-app reader + own PDFs** | Read open-access full text in the app; attach your own PDFs to any paper | D26 |
| F-37 | **Bring-your-own-model connector** | One OpenAI-compatible setting; enables optional AI features (e.g. sample-size extraction, voice typing and voice notes), all off by default | D48, [D275](10-roadmap.md#parked-for-later-phases) |

### Phase 4 — "Later" (parked, D56)
Path view ("how does A connect to B?"), timeline layout, ClinicalTrials.gov as a searchable source, custom link types, highlight-to-finding in PDFs.

## Main user flows

### Flow 1 — Find, save, process

```mermaid
flowchart TD
  A[Search box / paste DOI] --> B{In vault already?}
  B -- yes --> P[Open existing paper]
  B -- no --> C[Save → Inbox<br/>faint dot appears on map]
  C --> D[Open from Inbox]
  D --> E[Read abstract · Read button for full text]
  E --> F[Add finding:<br/>key result + YOUR takeaway]
  F --> G["'Related' prompt shows earlier papers/findings"]
  G -->|Link, choose type| H[Typed link created]
  G -->|Dismiss| I[Decision logged]
  H --> J[Choose category<br/>suggestions from topics/MeSH]
  I --> J
  J --> K[Status = processed<br/>dot turns full, settles near its links]
```

On the desktop, steps D to K happen on the Inbox page, with the paper view on the right (D135). There the completion moment plays on the paper's row, and the toast's "See it on the map" shows the dot settling (D136).

**Processing (D184):** Process opens finding 1 with its takeaway focused, and the category picker under it. A checklist in the header ticks Takeaway and Category as the core has them. When both are met the paper is processed, and the moment plays, but never while you type: if the takeaway completes it, it waits until you leave the takeaway. Removing the last category, or emptying the takeaway and leaving it, sends the paper back to the Inbox, with a notice saying what it needs ("Back in the Inbox · needs a category").

### Flow 2 — From a lead to a paper
1. Hear a claim on a podcast → on the phone, **New lead**: "X improves Y — find source", attach the episode link.
2. Later at the desk, search for it; save the paper; process it.
3. Link the paper's finding to the lead (*supports* or *contradicts*). The lead resolves and fades.

### Flow 3 — Exploring the map
Open the app (desktop) → global map → filter to a category → click a dot → focus mode shows its neighborhood → click a link to see its note → open the paper panel → jump to a linked finding.

### Flow 4 — Pairing and syncing (P2)
Desktop: Settings → Devices → **Pair a phone** shows a QR. Phone: **Pair with desktop** → scan → both confirm the same 6-digit code → paired. From then on, whenever both are on the home network they sync automatically; a small sync indicator shows status.

### Flow 5 — Timelapse (P3)
Map → **Timelapse** → the map empties and replays: dots appear as they were saved, fill in as they were processed, links draw as they were made. Scrub to any date.

## Screens

The desktop sketch below is D58's three-pane layout. D102's shell replaces it: a narrow sidebar and the map, with Home over the blurred map ([07](07-map-and-interface.md#other-screens-p1-unless-noted)). The sidebar's rows are Home · Map · Find papers · Inbox · Vault · Categories (D122). Find papers results and the Inbox get pages of their own (D122, D135). Vault and Categories open a list pane beside the sidebar, and the paper view opens on the right, over the map or over the Inbox page (D123, D135).

```
DESKTOP — home = map
┌──────────────┬──────────────────────────────────────┬───────────────────┐
│ 🔍 Search    │                                      │ Paper panel       │
│ 📥 Inbox (3) │            GLOBAL MAP                │ (opens on click)  │
│ 🗂 Categories│                         [Layers ▾]   │ Title · labels    │
│   › Neuro…   │      ●──supports──▶●                 │ Findings (2)      │
│     › BDNF   │         ╲                            │ Links (4)         │
│   › Kines…   │          ◌ (inbox)   ◇ lead          │ Attachments       │
│ ⚙ Settings  │              [Tidy up] [Timelapse P3]│ [Read] [Process]  │
└──────────────┴──────────────────────────────────────┴───────────────────┘

PHONE — home = Inbox
┌─────────────────────────┐
│ Inbox (3)        [+ Lead]│
│ ◌ Paper title…   Process │
│ ◌ Paper title…   Process │
│ ◌ Paper title…   Process │
│                         │
├─────────────────────────┤
│ 📥 Inbox 🔍 Search 🕸 Map 📚 Vault │
└─────────────────────────┘
```

Visual identity is deliberately open (D60) — see the design brief in [07](07-map-and-interface.md#design-brief).
