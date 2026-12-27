# 03 · Data model

Stored in **SQLite** on each device, owned by the Rust core (D71). Every synced entity follows the same base rules so the sync engine ([05](05-sync-spec.md)) can treat them uniformly.

## Base rules for every synced entity

| Rule | Why |
|---|---|
| **IDs are UUIDv7**, generated on the device that creates the entity | Unique without coordination; time-ordered (my call) |
| `created_at`, `updated_at` = hybrid logical clock (HLC) values | Ordering across devices (D69); enables timelapse (D37, D74) |
| `created_by_device` | Debugging, sync health |
| **Soft delete:** `deleted_at` (null = alive) | 30-day Trash (D53); purge after 30 days |
| No entity is ever overwritten wholesale — changes are field-level operations | Merge rules work per field (D51) |
| `owner_id` column present but constant for now | Door open to multiple users at zero cost (D7) |

## Entity-relationship overview

```mermaid
erDiagram
  PAPER ||--o{ FINDING : has
  FINDING ||--o{ BLOCK : "ordered stack"
  PAPER }o--o{ CATEGORY : "in (membership set)"
  CATEGORY ||--o{ CATEGORY : "parent of"
  LINK }o--|| NODE_REF : "from end"
  LINK }o--|| NODE_REF : "to end"
  PAPER ||--o{ ATTACHMENT : has
  FINDING ||--o{ ATTACHMENT : has
  LEAD ||--o{ ATTACHMENT : has
  TOPIC_MAPPING }o--|| CATEGORY : "suggests into"
  PAPER ||--o{ IGNORED_SUGGESTION : "not offered again"
  MAP_POSITION ||--|| NODE_REF : "position of"
  FINGERPRINT ||--|| NODE_REF : "embedding of"
  SUGGESTION_EVENT }o--|| NODE_REF : "source / candidate"
```

`NODE_REF` = a reference to a paper, finding or lead: `(kind, id)`.

## Entities

### Paper
| Field | Type | Notes |
|---|---|---|
| id | uuid | |
| doi, pmid, pmcid, openalex_id | text, nullable | Identity keys, normalized (lowercase DOI, no prefix) — see identity merge in [06](06-sources-and-search.md). Each has an index, since every search result is looked up by them (schema 5, D190) |
| title, abstract | text | `abstract` is the whole text, as now: search, trial numbers and SPECTER2 read it |
| abstract_parts | json | **Since 1.3 (D150, D153).** `[{label?, text}]`, the abstract's parts as the source gives them, so the paper view can draw each label as a heading: PubMed's `AbstractText` with its `Label` attribute, Europe PMC's `<h4>` headings, Crossref's JATS section titles (none in the fixtures yet). Empty for an unstructured abstract (OpenAlex has none) and a hand-typed one. Parts and `abstract` always come from the same record when records are combined (`identity::combine`), so they never disagree |
| authors | json | `[{name, orcid?}]`. `name` in the sources' "Given Family" order: names typed in the manual form as "Surname Initials" are stored that way too ("Ferracioli-Oda E" → "E Ferracioli-Oda"), since `identity::surname` reads the last word, and are shown as typed (D149) |
| url | text, nullable | **Since 1.3 (D149),** in the migration with the label corrections: a hand-entered paper's link, from the manual form. Read opens it ("Open link") when there's neither a free copy nor a DOI (D150) |
| journal, year, pub_date | text/int | |
| pub_types | json | Raw publication types from sources |
| mesh_terms | json | Raw MeSH headings incl. check tags: `[{name, major}]`, `major` when the heading or one of its qualifiers is a major topic (category suggestions use those, D90) |
| openalex_topics | json | `[{id, name, subfield, field, domain, score}]` |
| referenced_works | json | OpenAlex IDs of references (for citation signals) |
| label_study_type | enum | `rct, meta_analysis, systematic_review, clinical_trial, observational, case_report, review, preprint_other, other, unknown` |
| label_species | enum | `human, animal, in_vitro, mixed, unknown` |
| label_peer_review | enum | `peer_reviewed, preprint, unknown` |
| label_retraction | enum | `none, retracted, correction, expression_of_concern, withdrawn_preprint, unknown` |
| label_sample_size | int, nullable | Only via BYO model (P3); else shown "n/a" (F11) |
| label_study_type_own, label_species_own, label_peer_review_own, label_retraction_own | json, nullable | **Since 1.3 (D144).** Beside each of the four `label_*` enums above: `{value, at}`, your value (a value of that enum) and when you set it (Unix ms), or null unless you set one; one field, so one op sets both. The `label_*` columns stay the sources' computed values, recomputed by Refresh details; the label shown is yours when there is one. "Back to the sources' value" empties it |
| trial_ids | json | Trial registration numbers found in metadata, every registry's (since 1.3), as strings whose form tells the registry (D160, D164; which numbers, and where each chip goes, are in [06](06-sources-and-search.md#trial-numbers-d160-d164)) |
| best_oa_url | text, nullable | From Unpaywall |
| oa_checked_at | integer, nullable | **Since 1.3 (D150, D153),** for "No free copy found · Unpaywall, checked <date>". When Unpaywall last answered for this paper, whether or not it found a copy: written on save and Refresh details, left as it was when Unpaywall fails or isn't asked (no DOI, no contact email): a paper without a DOI never gets one, and shows no line (D153). A wall-clock time in Unix milliseconds, not an HLC: it dates a check, not an edit. An answer from `api_cache` keeps the time it was fetched. Synced like `best_oa_url`, so both devices show the same check (D153) |
| details_verified | bool | false for manual entries (D28), which keep unknown labels until a lookup confirms them (D147). The column defaults to false, so saving a paper found by the sources sets it true |
| status | enum | `inbox, processed` — **derived** (see below), stored for speed |
| inbox_since | hlc | **Since 1.4 (D149, D188).** Derived with `status` on each device, never written by an op: the first save's stamp, then the stamp of the op that sends the derived status back to `inbox`. The Inbox sorts by it, so a returning paper comes to the top; "Back in the Inbox" means it is later than `created_at` |
| sources | json | Which sources returned it |
| created_at / updated_at / deleted_at | hlc | |

**Derived status:** `processed` ⇔ ≥1 live finding with a non-empty takeaway block **and** ≥1 live category membership (a category in Trash doesn't count, so deleting a paper's only category sends it back to the Inbox, D174). Recomputed on every relevant change on each device (deterministic → no sync conflict).

**Entering the Inbox (D149):** `inbox_since` (above) is there because `created_at` (the save) was the only date and `status` is derived, never written by an op. The reason isn't stored: a returning paper's row says what it lacks now, read from the paper itself ("Back in the Inbox · needs a category").

### Finding
| Field | Type | Notes |
|---|---|---|
| id, paper_id | uuid | |
| order | fractional index (text) | Ordering among a paper's findings without renumbering (my call) |
| created/updated/deleted | hlc | |

### Block (finding content)
| Field | Type | Notes |
|---|---|---|
| id, finding_id | uuid | |
| kind | enum | `key_result, takeaway, note, sketch` (sketch in P3) |
| order | fractional index | |
| text | text | For text kinds |
| sketch | json, nullable | P3: `{strokes:[{points:[[x,y,pressure]...], color, width}], background_attachment_id?}` |
| parent_id | uuid, nullable | A subnote's parent: a top-level `note` block in the same finding. Set only on `note` and `sketch` blocks, one level deep (D96). Since 1.4 |
| base_version | op id | The version this edit was based on — used for text conflict detection ([05](05-sync-spec.md)) |
| ai_generated | bool | Must be **false** for `takeaway` — enforced in core (D41) |

Rule: exactly one `takeaway` and at most one `key_result` per finding (my call); any number of `note`/`sketch` blocks.

### Link
| Field | Type | Notes |
|---|---|---|
| id | uuid | |
| from_kind, from_id, to_kind, to_id | enum, uuid | kind ∈ paper, finding, lead |
| type | enum | `supports, extends, contradicts, same_mechanism, related` |
| directed | bool | derived from type: true for supports/extends |
| note | text | optional |
| origin | enum | `manual, from_suggestion` |
| suggestion_event_id | uuid, nullable | when created from a suggestion |

Two-way types are stored once; the pair is normalized (lower id first) to avoid duplicates. A pair has at most one live link of each type, whichever way it points (D199, D214); the core refuses a second, also when Undo would bring one back.

A link shows only while both its ends are out of Trash (a finding's paper included). It isn't deleted with an end: it's hidden, and comes back when the end does (D53, D214).

### Lead
| id, text (the claim, 1 to 1,000 characters), status (`open, resolved`), resolved_at, resolved_link_id (nullable: the link that resolved it) |

A lead resolves automatically when a link between it and a paper or finding is created, from either end and with any type; you can re-open it (D208). Creating the link writes all three fields with it. **What a lead shows is derived (D214):** it's resolved while `status` is `resolved` *and* the link `resolved_link_id` names shows. So deleting that link, or moving what it joins to Trash, opens the lead with no write of its own, and Undo resolves it again as it was. Re-open writes `status` alone, so its Undo still knows the link and the time.

### Attachment
| id, owner_kind, owner_ref, kind (`url, image, pdf`(P3)), url, blob_hash, name, mime, size (bytes), caption (your words, up to 1,000 characters), found_via (bool: where you found the paper, D202) |

`owner_ref` is the id of the paper, finding or lead the attachment belongs to (`owner_id` is taken: it's the base column for the user, D89).

A `url` is kept as typed; nothing is fetched from its page, not even its title (D202, D65). An `image` is a PNG, JPEG, WebP or GIF by its content, whatever its name says; `name`, `mime` and `size` are the file's.

Binary content (images, later PDFs) is stored as files named by content hash (SHA-256), with the extension of their type, in `attachments/` in the app data folder; the database holds the hash. The same image twice is one file. Files are read-only, so an image viewer can't save over one, and each is checked against its hash whenever it's shown: a missing or damaged one is refused, and its row stays (D214). **Removing** an attachment is a `delete` op like any other, though Trash never lists it: the row and the file stay for Undo, until the 30-day purge removes the row, and the file once no attachment names it. The purge looks at the files in the folder, not at the rows, so a file no row ever named goes too (D221). Blobs sync separately by hash ([05](05-sync-spec.md)).

### Category & membership
- **Category:** id, name, parent_id (nullable = root), color (unused: the map has no category colors, D94), order.
  - **`name`** is 1 to 60 characters, trimmed at both ends, and unique among its parent's live children in any case. The core has enforced this since step 1.4, with the cycle check, on the edits made on this device (D174); two devices can still create the same name before they sync ([05](05-sync-spec.md#merge-rules-per-data-type)).
  - **`order`** is still written, but the interface sorts by name, so an order of your own could come later without a migration (D173).
- **Membership:** `(paper_id, category_id)` with add/remove operations (observed-remove set semantics, [05](05-sync-spec.md)). Each add is a row, named by its op; a remove names the adds it had seen and takes away only those (D188).
- **Restore (D181):** a category comes back under its old parent, with the sub-categories that went to Trash with it and all its memberships. If its name was taken there meanwhile, it gets " (2)", or the next free number, and a long name loses characters so it stays within 60. A parent still in Trash comes back too (the parents only, not their other sub-categories); if the parent was purged, the category comes back at the top level.

### Topic mapping (learned suggestions, D31)
| source (`openalex_topic`, `mesh`), source_key, category_id, times_used | Counted on each device from the membership adds that came from a suggestion, which carry its source and key, so it needs no merge rule (D188) |

### Ignored suggestion (D176)
| paper_id, source (`openalex_topic`, `mesh`), source_key (the OpenAlex topic id or the MeSH heading) | Add and remove operations, an observed-remove set like memberships ([05](05-sync-spec.md#merge-rules-per-data-type)), so every ignore is kept. Adding the suggestion removes it from the set; "Show 1 ignored" only reveals it. Since 1.4 |

### Not related (D222)
| a_kind, a_id, b_kind, b_id | A pair you marked not related, stored once, the lower id first, so it holds from either end. Add and remove operations on the paper you were on, an observed-remove set like the one above (D225). Since 1.6 |

### Map position (D73)
| node_kind, node_id, x, y, pinned (bool) | Synced; written only when layout settles or you drag (not every animation frame). `node_kind` ∈ paper, lead: findings, notes and sketches take their place from their parent (D96). `x` and `y` are whole px at zoom 1, so both devices agree to the pixel. The three are **one value**, the field `place` of the paper or lead, written by one op a dot ([05](05-sync-spec.md#operation), D231). Kept in Trash, so a restored paper is where it was. In a table of its own, since moving a dot is no edit of the paper. Since 1.7 |

### Fingerprint (D39, D52, D61)
| node_id, model (the checksum of the model's file), content_hash, vector (blob, 768 × f32) |

One per `(node, model)`; another `content_hash` means the text changed and is read again. Derived on each device from its texts, so it's written directly, not by an op (D225). A search query's is never kept. Changing the model means recomputing all (F20).

### Suggestion event (D66) — append-only
| Field | Notes |
|---|---|
| id, at (hlc), device | |
| context | `processing, on_save, map_suggestion, feed` |
| source_kind/id, candidate_kind/id | |
| features | json snapshot **at decision time**: cosine similarity, shared categories, topic/MeSH overlap, citation relation, shared authors, year gap, etc. |
| score, scorer_version | which scoring (hand-tuned v1 or model vN) produced it |
| rank | position shown |
| decision | `linked(type), dismissed, ignored, undone`. `ignored`: it was on the screen and got no answer (D222). `undone`: an Undo, a copy of the answer it takes back; the last event of a pair says how it stands (D225) |

Snapshotting features at decision time is what makes later training honest (no leakage from data that changed afterwards).

### Followed item (P3 feed)
| id, kind (`query, topic, author`), value, filters (json) |

### Settings
- **Synced** (from Phase 2, D234): contact email, your name (D235), the map's Leads layer (D195), and to come followed items (P3), feed filters and the theme choice. Since step 1.8 the first three are one row, `setting`, whose id is all zeros on every device; each is a field of its own, changed by `set_field` ops, so the last writer wins for each ([05](05-sync-spec.md#operation), D251). What steps 1.3 and 1.7 had kept on the device moves there once, when BioVault opens the vault.
- **Device-local:** API keys (my call: local, entered per device — keeps secrets off the wire), paired devices, window state, the paper view's width share when you drag its edge (D121) and the list pane's, each a drag or a choice of Narrow, Default and Wide (D238), which first-run steps are done (D235), an email you left half typed (D161), when you last exported your whole vault (D242), which kinds of section you keep folded (D140), your last 8 searches with their result counts and dates (D146).

### Device-local tables (not synced)
`local` (this device's id, its [settings](#settings), and which images its last import copied) · `op_log` ([05](05-sync-spec.md)) · `api_cache` (responses with TTL) · `fingerprint` (above) · `words` (vault search's index, kept by triggers). There is no purge queue, as once planned: the purge finds what has run out by its `deleted_at` (D251). To come: `devices` (paired peers: id, name, public key, last_seen) and `version_vector` ([05](05-sync-spec.md)) in Phase 2.

## Size check at target scale (D34)
~1,000 papers, ~2,000 findings, ~5,000 blocks, ~3,000 links → well under 50 MB of database including fingerprints (≈3 KB each at f32). Screenshots dominate storage, not data.
