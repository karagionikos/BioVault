# 05 · Sync specification

> **Human-owned.** This is the hardest and most dangerous part of BioVault: a bug here is silent data loss. AI agents can help write it; you design and review every line, and nothing merges without the simulator passing (D69, D77).

## Requirements (D45, D46, D51, D53, D69)

1. Two (later possibly more) **equal peers**; each holds the full vault and works fully offline.
2. Sync happens **only on the local network**, over any mix of Ethernet and Wi-Fi on the same router. No relays, no cloud, no VPN.
3. **Zero lost edits**; no duplicates; both devices converge to the same state.
4. Merge rules exactly as decided: latest edit wins per field; links and category memberships combine; concurrent edits of *your text* keep both versions for you to resolve; deletions go to Trash.
5. Incompatible versions never half-sync.

## Concepts

### Hybrid logical clock (HLC)
Each device keeps an HLC: `(physical_ms, counter, device_id)`. It's always ≥ the wall clock, increases monotonically, and on receiving a remote stamp jumps ahead of it. Total order: compare physical, then counter, then device_id. This orders events sensibly even if a device's clock is off.

### Operation
Every mutation in `vault` becomes one operation:

```
Op {
  id:        hlc                 // unique and ordered
  entity:    kind + uuid
  action:    create | set_field | add_member | remove_member | delete | restore | append
  field:     optional field name
  value:     json
  base:      optional op id      // for text fields: the version this edit started from
}
```

**Set ops (D188, approved by Nikos on 2026-12-17; `not_related`, D226, on 2026-12-23).** `add_member` and `remove_member` change one of a paper's sets, named in `field`:

| `field` | An add's `value` | A remove's `value` |
|---|---|---|
| `categories` | `{"category"}`, and the suggestion's `"source"` and `"key"` when it came from one, which is how suggestions are learned ([03](03-data-model.md#topic-mapping-learned-suggestions-d31)) | `{"category", "adds": [op ids]}` |
| `ignored_suggestions` | `{"source", "key"}` | `{"source", "key", "adds": [op ids]}` |
| `not_related` | `{"kind", "id"}`: the paper, finding or lead you set aside while on this paper | `{"kind", "id", "adds": [op ids]}` |

A `not_related` pair holds from either end: it's kept once, the lower id first, whichever paper the op names ([03](03-data-model.md#not-related-d222)). So an Undo on one paper also takes back a mark made on the other, if it had seen it.

Each add is a member of its own, named by its op. A remove lists in `adds` the adds it had seen and takes away only those, so an add made on the other device at the same time survives. **This relies on clock order:** a remove applied before an add it names would miss it, and the add would stay for good. Ops that arrive out of order must therefore still be applied in HLC order (below).

**`append` (D226, approved by Nikos on 2026-12-23)** adds one entry to an append-only log, today only `suggestion_event`: `value` holds all its fields, as `create`'s does. It's the only action that log takes, and no other kind takes it, so an entry is never changed, deleted or merged. Two devices' answers to one suggestion are both kept, in clock order.

**A dot's place (D231, approved by Nikos on 2026-12-23)** is written by `set_field` on its paper or lead, with `field` `place` and `value` `{x, y, pinned}`: one value, so the three win or lose together. Each dot has an op of its own, also when Tidy up moves all of them, and a dot that didn't move has none. A place isn't a column of the paper or lead: applying it writes `map_position` ([03](03-data-model.md)) and leaves `updated_at` alone. No other kind takes it.

**Settings (D251, step 1.8; human-owned, approved by Nikos on 2026-12-27).** The settings your devices share are one entity of kind `setting`, whose id is all zeros, so every device has the same one from the start. It takes `set_field` and nothing else, with `field` `name`, `email` or `leads_shown`. It is never created, deleted or restored.

**The interface supplies `base`:** the version of the text the edit started from, sent with the save. That is the version the block showed when you began, and while you keep typing, the version your own last save returned; saves go one at a time, so each has its answer before the next (D189). A version that arrives from a sync while you're in the block is never taken as `base`. If the core looked it up at save time, a sync arriving mid-edit would make the save look sequential and silently overwrite the other device's text (D89).

Ops are stored in `op_log` and applied to tables in HLC order. Applying the same op twice has no effect (idempotent). **The op log is kept in full** — no compaction in v1 (my call): at the target scale it stays small, and the timelapse replays it (D74).

**Ops are recorded from the very first build of Phase 1**, even though sync arrives in Phase 2 — so the vault you build on desktop syncs without any migration.

**An import replays the log (D245, decided by Nikos on 2026-12-23).** The zip of your whole vault carries `op_log` whole ([12](12-export-formats.md)), and an import records and applies its ops in HLC order, as a new device's first sync would. Each op keeps its id, and so its stamp and its device; one this vault already has is skipped. So there is no import action, and nothing writes an entity's dates by hand. This device's clock goes past the newest stamp it took in. The log also keeps the text of purged entities, so the zip does too.

Two things an import then writes itself, as new ops of this device, stamped now (approved by Nikos on 2026-12-23): an entity in this vault's Trash that the file also has is brought back to the file's version, since its delete here is later; and a name or an email you already have is set again, so it stays (D243).

How step 1.8 built those two (D251; human-owned, approved by Nikos on 2026-12-27). They only come up when this vault has ops of its own, which an empty one can: it may have had things you deleted.
- **Every field of the file's entities is compared after the replay,** not only whether they're in Trash: one this vault changed later gets the file's value back by a new op, and so do the sets and the places on the map.
- **What you added here to one of the file's entities** (a finding on its paper, say) goes to Trash. It was in Trash with it before.
- **A category move that would make a ring is skipped,** as in the table below, instead of refusing the whole import: with two logs in one, neither vault made the ring by itself.

### Version vector
For each known device: the highest HLC seen from it. Comparing vectors tells each side exactly which ops the other is missing.

## Merge rules per data type

| Data | Rule | Detail |
|---|---|---|
| Scalar fields (title edits, link type, category name/parent, lead status, position, settings) | **Last writer wins** by HLC | Deterministic on both sides |
| Your text (block `text` of takeaway, key result, note; link note; lead claim; attachment caption) | **Keep both on concurrent edits** | An edit is concurrent if its `base` isn't the op it overwrote. The loser is kept as a **conflict version**; the block shows "2 versions — pick or merge". Nothing auto-blends text. |
| Category memberships, attachments on an owner, a paper's ignored suggestions (D176), pairs marked not related (D226) | **Observed-remove set** | Add + remove both recorded; a remove only removes the adds it had seen, so a concurrent add survives |
| Links | Created by `create`; removed by `delete` (→ Trash) | Duplicate two-way links are prevented by normalized pairs; if two devices create the same pair concurrently, keep the earlier, mark the later as merged |
| Category tree moves | LWW on `parent_id` + **cycle check at apply time** | If applying a move would create a cycle, skip it (deterministic on both devices, so they agree) |
| Map positions | LWW on the whole place: `x`, `y` and `pinned` together (D231) | Recorded only on settle/drag to avoid flooding the log |
| Deletion | `delete` sets `deleted_at`; `restore` clears it; LWW between them | Edits to a deleted item still apply (so restore brings back the latest content) |
| Purge | Local, after 30 days from the delete op's HLC | Purge is not an op; both devices reach the same result independently. **The op log is the tombstone** (D251; human-owned, approved by Nikos on 2026-12-27): an entity whose ops are in the log and which no table has was purged, so there is no list of its own to keep. In Phase 2, later-arriving ops for one are ignored that way |
| Suggestion events | Append-only | No conflicts possible: both devices' answers are kept, and the latest of a pair counts ([08](08-ml.md#4--your-own-link-model-p3-d66-d70)) |
| Fingerprints | Derived data keyed by `(node, model, content_hash)` | Identical on both sides; dedupe |
| Derived paper status | Recomputed locally after applying ops | Never synced as a decision |

**Open for Phase 2 (D164): a true undo of a fresh save.** D161 asks that Undo right after a save remove the paper for good, not move it to Trash. That would be a delete followed at once by a purge. With one device it leaves nothing behind; once devices pair, a device that already received the paper keeps it in Trash for its own 30 days, so it changes the purge rule above. Nikos decides it with sync in Phase 2. Until then Undo after a save moves the paper to Trash (D149), and the rule above stands.

**Open for Phase 2 (D241): emptying Trash by hand.** In Phase 1 only the 30 days delete for good. Emptying by hand would be a purge of one device's own: the other could still hold what you emptied, or bring it back. Nikos decides it with sync in Phase 2, beside the true undo above.

**Open for Phase 2 (D174): two categories with one name.** The core keeps names unique under a parent on each device, but two devices can each create "Sleep" under the same parent, or move one there, before they sync. After the merge both are live. What happens then is a merge rule Nikos decides with sync in Phase 2.

## Discovery & pairing

**Discovery:** each running app advertises an mDNS/DNS-SD service `_biovault._tcp.local` with its device id and port. On Android the app first needs the runtime permission `ACCESS_LOCAL_NETWORK` ("Nearby devices"): from Android 17 (target SDK 37) every LAN packet, mDNS and TCP alike, is blocked without it. Ask for it before the first discovery; if it's denied, sync can't run, so say so and show where to grant it. While discovering, the app also holds a multicast lock (D85). **Fallback:** enter `ip:port` manually (for routers that block multicast) (F19).

**Pairing (once per device pair):**
1. Desktop → Settings → Devices → **Pair a phone**: generates a one-time pairing token and shows a QR containing `{device_id, name, address:port, public_key_fingerprint, token}`.
2. Phone scans → connects → both run an authenticated key exchange using the token.
3. Both screens show the same **6-digit confirmation code**; you confirm on both.
4. Each stores the other's long-term public key in `devices`.

**Sessions:** mutually authenticated and encrypted using the stored keys. My call: the **Noise protocol** (`snow` crate, XX/IK pattern) over TCP; acceptable alternative: TLS with pinned self-signed certificates (`rustls`). Either way: unknown devices are rejected.

## Protocol

```mermaid
sequenceDiagram
  participant A as Device A
  participant B as Device B
  A->>B: HELLO {device_id, app_version, schema_version, protocol_version}
  B->>A: HELLO {…}
  Note over A,B: If protocol/schema incompatible → stop, show "update the other device first"
  A->>B: VECTOR {A's version vector}
  B->>A: VECTOR {B's version vector}
  A->>B: OPS batch (ops B is missing), in HLC order
  B->>A: OPS batch (ops A is missing)
  A->>B: ACK {new vector}
  B->>A: ACK {new vector}
  A->>B: BLOB_WANT {hashes referenced but missing}
  B->>A: BLOB {hash, bytes} …
  Note over A,B: Both apply, recompute derived state, emit vault_changed
```

- Batches are bounded (e.g. 1,000 ops) and resumable: a dropped connection just restarts from the new vectors.
- **Blobs** (screenshots, PDFs, model files) transfer separately by content hash after ops; an op referencing a missing blob is applied, and the UI shows a placeholder until the blob arrives.
- **Model files** (your link model, D70) sync as blobs plus a `model_registry` op naming the active version; both devices switch only when the file is present and verified.

## Versioning (D75, F26)

Three numbers travel in `HELLO`:
- **protocol_version** — message format; must match exactly.
- **schema_version** — database schema; devices sync only when equal (migrations run at startup, so updating both apps aligns them).
- **app_version** — informational.

## Conflict resolution UX (F-23)
- A block with a conflict shows both versions side by side: **Keep A / Keep B / Edit merged**.
- Open conflicts are counted in Stats → Sync health. Nothing else is blocked by an open conflict.

## The sync simulator (mandatory, D69)

A Rust test crate `sync-sim` that runs 2–3 in-memory devices:

1. Generate random sequences of realistic edits (create papers, edit takeaways, link, move categories, delete/restore) on each device while "offline".
2. Randomly sync pairs, including interrupted syncs and out-of-order delivery.
3. **Assert after full sync:**
   - all devices have identical vault state (byte-identical canonical JSON export);
   - no op is lost; every concurrent text edit exists either as the winner or as a conflict version;
   - no duplicate entities; no category cycles;
   - re-applying all ops is a no-op (idempotence).
4. Property-based (e.g. `proptest`), thousands of runs locally (and in CI if you set it up); any failing seed is saved as a regression test.

**Gate:** Phase 2 isn't done, and no sync change ships, unless the simulator passes.
