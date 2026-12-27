# 12 · What each export holds (sitting 17, D242–D245)

For the coding side: F-14's four formats and the import, field by field. The interface's words and states are in the ExportImport card; a picture of each file is on the canvas (S13-Files). The commands are in step 1.8's contract (`step-1.8/sitting-18/command-contract.md` §5, on the design side) and in `app/src/bindings.gen.ts`. **Built in step 1.8** (`src/export.rs`, `src/export/` and `src/import.rs` in the core); what the build settled is [at the end](#what-the-build-settled-d251).

**For all four**
- Text is UTF-8, without a byte-order mark; lines end in LF.
- An evidence label is the one you see: your value where you set one, else the sources' (D144).
- API keys are in none of them.
- A file is written beside its final name and renamed when complete, so an unfinished one never looks finished. Cancel and a failure remove it.
- No new network access: nothing is fetched while exporting.

## 1. Your whole vault: `BioVault 2026-12-23.zip`

| In the zip | What |
|---|---|
| `vault.json` | Everything below, as JSON: the copy other programs can read |
| `log.jsonl` | The operation log, whole, one operation a line: what an import replays (D245) |
| `images/` | Each attachment's file once, named as in the vault: its SHA-256 and its extension |

`vault.json` starts with `format` ("biovault"), `version` (of this format, from 1), `schema`, `app_version`, `exported_at` and `missing_images`: the hashes of attached images this vault has lost or found damaged, which the zip therefore lacks (D245).

**In it:** papers with every field, your label corrections and their dates; findings and their blocks; links; leads; attachments; categories and memberships; learned topic mappings' counts; ignored suggestions; pairs marked not related; suggestion events (Stats and the link model read them); map places; the synced settings (name, email, Leads layer); and what is in Trash, with its date. Every entity keeps its id, its stamps and its device.

**Not in it:** API keys; this device's settings (widths, folded sections, search history, last export); the sources' cache; fingerprints and the search index (worked out again).

**In the log:** every change since the vault's first day, so also the text of what the 30 days deleted for good. Nikos accepted that (D245).

**Round trip (F-14's done-when):** imported into an empty vault, it gives the same canonical state.

## 2. Markdown: `BioVault notes 2026-12-23/`

A folder to open as an Obsidian vault, or to copy into one. Papers in Trash are left out, and so are links to them.

```
BioVault notes 2026-12-23/
  Papers/   one note for each paper
  Leads/    one note for each lead
  Images/   the images, by their own names
```

**File names**
- A paper: first author's surname, year, title: `Auld 2017 Evidence for the efficacy of melatonin in the treatment of primary adult.md`. No author or no year: that part is left out.
- A lead: `Lead - ` and its claim.
- At most 80 characters before `.md`, cut at a word.
- Left out: `\ / : * ? " < > |` (Windows) and `# ^ [ ] %%` (they break Obsidian's links). No dot or space at the end, and no name Windows reserves (`CON`, `NUL`…).
- Names must be unique in the whole folder, in any case, since a link names only the file: the second gets ` (2)`.

**A paper's note**
1. **Properties** (YAML, always quoted when a value could be read as something else): `title`, `authors` (list), `journal`, `year`, `doi`, `pmid`, `pmcid`, `openalex`, `url`, `status` (`inbox`, `processed`), `study_type`, `species`, `peer_reviewed` (true, false; left out when unknown), `retraction` (only when there is one), `trials` (list), `saved` (date), `tags` (list). An empty one is left out. Unknown labels read "Unknown".
2. `# ` and the title.
3. Retracted, withdrawn, a concern or a correction: a warning first, `> [!warning] Retracted`.
4. **Findings,** `## Finding 1`, `## Finding 2`: "Key result: …" as plain text; your takeaway as `> [!quote] My takeaway`; notes as a list, subnotes one level in; the finding's own links and attachments.
5. **`## Links`,** both ways, in the app's words: `- Supported by [[Fatemeh 2022 Effect of…]]: your note`. A finding's end: `[[Auld 2017 Evidence…#Finding 1]]`.
6. **`## Attachments`:** an image as `![[dose-response.png]]`, with its caption under it; a link as `[domain](address)`, with its caption; "Found via" where it says so.
7. **`## Abstract`,** a structured one's labels in bold.

**A lead's note:** its claim, `status` (`open`, `resolved`), when it was resolved, its links and attachments.

**Categories are nested tags** (Nikos): "Sleep › Circadian rhythm" is `sleep/circadian-rhythm`, one tag for each category the paper is in.
- Lower case; spaces become `-`; letters of any script, numbers, `_` and `-` stay; everything else is left out. A `/` in a name becomes `-`.
- A level made only of numbers gets `_` in front, since Obsidian refuses a tag of numbers alone.
- Two categories that end up as the same tag get `-2` on the second.

**Your text stays yours:** it is written as you typed it. Only a line that would start a heading, a list or a quote by accident is escaped.

## 3. BibTeX: `BioVault papers 2026-12-23.bib`

- `@article` with a journal, `@misc` without one or for a preprint.
- **Key:** surname, year, the title's first word that isn't an article or a preposition, in plain ASCII lower case: `auld2017evidence`. Taken: `auld2017evidenceb`.
- **Fields:** `title` (in double braces, so its capitals stay), `author` ("Auld, F. and Maschauer, E. L."), `journal`, `year`, `doi`, `url`, `pmid`, `abstract`, `keywords` (category names), `note` ("Retracted", when it is).
- `& % $ # _ { } ~ ^ \` are escaped. A brace gets an unseen partner, `\{\vphantom{\}}`, as Zotero writes it: BibTeX counts escaped braces too, so a lone one would swallow the papers after it (D253). Accents and Greek letters stay as they are (UTF-8).

## 4. RIS: `BioVault papers 2026-12-23.ris`

- `TY` JOUR, or GEN without a journal; `TI`, `AU` (one a line, "Auld, F."), `JO`, `PY`, `DO`, `UR`, `AN` (the PMID), `AB`, `KW` (one a category), `N1` ("Retracted"), `ER`.
- Two spaces, a hyphen and a space after each tag; line ends are CRLF here, as the format asks.

**What neither has:** volume, issue and pages. The core doesn't keep them. Zotero and the others can fill them in from the DOI. Keeping them would be a change to the sources' side; not proposed for Phase 1.

## 5. Import

1. **Read and checked first,** without writing: it is a zip; `vault.json` parses and says `biovault`; its `version` is known and its `schema` isn't newer than this BioVault's; `log.jsonl` parses; every image named is there and matches its SHA-256, except those in `missing_images`. References aren't checked, since suggestion events outlive the papers they name (D245).
2. **The box** shows what it holds: papers, findings, links, leads, categories and images out of Trash.
3. **Import** replays the log in one go, or not at all: every operation keeps its id, and so its stamp and its device ([05](05-sync-spec.md#operation), D245). One that can't be applied means the file is damaged. The purge runs right after.
4. **Empty** means no papers, leads or categories out of Trash. Something in this vault's Trash with the same id as in the file becomes the file's, by new operations stamped now.
5. **Settings:** a name or an email you have stays; the file fills in what is empty.
6. The search index is built once, at the end: updating it with each text change took 14 s instead of 3 (D245). The fingerprints are worked out again afterwards (D223's line says how far).

| It is refused when | Words |
|---|---|
| It isn't a zip, has no `vault.json`, or isn't BioVault's | "This isn't a BioVault export. Choose the zip that “Your whole vault” saved." |
| A part is missing, doesn't parse, doesn't match or can't be applied | "This file is damaged, so nothing was imported." |
| Its format's version or its schema is newer | "This export is from a newer BioVault. Update BioVault first." |

**Safety:** paths inside the zip are never used as they are; only `vault.json`, `log.jsonl` and `images/<sha256>.<ext>` are read, with a limit on their unpacked size.

## The coding side's answers (D245)
1. **How an import is logged.** By replaying the log the zip carries, so each entity keeps the stamps and the device it had, and dates, the Inbox's order and later the timelapse stay true. Decided by Nikos: it touches the log's rules, so it is human-owned.
2. **What a zip needs.** The `zip` crate (MIT) in the core, with Deflate only. Windows' save dialog also needs `tauri-plugin-dialog`, in `biovault-tauri`.
3. **Undo of a Restore** is a new delete, so its 30 days start again. Restore answers everything it brought back, so Undo deletes exactly that.

## What the build settled (D251)
- **`vault.json`'s lists:** `settings`, `papers`, `findings`, `blocks`, `links`, `leads`, `attachments`, `categories`, `memberships`, `ignored_suggestions`, `topic_mappings`, `not_related`, `suggestion_events`, `map_positions`. Each entry has its table's columns by name.
- **The check tries the log out,** in a vault in memory, so a file whose log can't be applied is refused before its box shows. The box counts from that copy: the same numbers as `vault.json`'s.
- **A link's words in Markdown** are the app's: Supports and Supported by, Extends and Extended by, Contradicts, Same mechanism as, Related to. A finding's own links come after a line "Links:".
- **A tag's dashes** run together: "Sleep - deep" is `sleep-deep`.
- **An image the vault has lost** is written by its name: "dose-response.png (missing from the vault)".
- **BibTeX's `doi` and `url` stay as they are,** since BibTeX reads them raw; a brace in one becomes `%7B` or `%7D`.
- **`note` and `N1`** also say "Withdrawn preprint".
