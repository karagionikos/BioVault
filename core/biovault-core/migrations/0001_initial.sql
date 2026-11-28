-- Schema version 1 (P1 step 1.1): the op log and the vault's core entities (docs/03-data-model.md).
--
-- Every synced table starts with the base columns of docs/03 § Base rules: id (UUIDv7),
-- created_at / updated_at / deleted_at (HLC stamps, src/oplog.rs), created_by_device, and
-- owner_id, constant for now (D7). Rows change only by applying ops (src/oplog.rs), and the other
-- column names are the op field names. Enums are TEXT checked by the core, not by CHECK
-- constraints, so a new value needs no table rebuild. JSON columns hold JSON text.
--
-- Tables with their own merge rules arrive with the steps that build them: category memberships
-- (observed-remove set, 1.4), topic mappings (1.4), fingerprints and suggestion events (1.6),
-- map positions (1.7), settings (1.8), the sync tables (P2).

-- Device-local values, never synced: this device's id.
CREATE TABLE local (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
) STRICT;

-- Every change to the vault, kept in full (docs/05-sync-spec.md § Operation).
CREATE TABLE op_log (
    id     TEXT PRIMARY KEY, -- HLC stamp: unique, and text order is clock order
    kind   TEXT NOT NULL,    -- the entity's table
    entity TEXT NOT NULL,    -- the entity's id
    action TEXT NOT NULL,    -- create | set_field | delete | restore
    field  TEXT,             -- set_field only
    value  TEXT NOT NULL,    -- JSON
    base   TEXT              -- text edits: the version the edit started from
) STRICT;

CREATE TABLE paper (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    doi               TEXT,
    pmid              TEXT,
    pmcid             TEXT,
    openalex_id       TEXT,
    title             TEXT NOT NULL DEFAULT '',
    abstract          TEXT NOT NULL DEFAULT '',
    authors           TEXT NOT NULL DEFAULT '[]',
    journal           TEXT,
    year              INTEGER,
    pub_date          TEXT,
    pub_types         TEXT NOT NULL DEFAULT '[]',
    mesh_terms        TEXT NOT NULL DEFAULT '[]',
    openalex_topics   TEXT NOT NULL DEFAULT '[]',
    referenced_works  TEXT NOT NULL DEFAULT '[]',
    label_study_type  TEXT NOT NULL DEFAULT 'unknown',
    label_species     TEXT NOT NULL DEFAULT 'unknown',
    label_peer_review TEXT NOT NULL DEFAULT 'unknown',
    label_retraction  TEXT NOT NULL DEFAULT 'unknown',
    label_sample_size INTEGER,
    trial_ids         TEXT NOT NULL DEFAULT '[]',
    best_oa_url       TEXT,
    details_verified  INTEGER NOT NULL DEFAULT 0,
    sources           TEXT NOT NULL DEFAULT '[]',
    status            TEXT NOT NULL DEFAULT 'inbox' -- derived locally, never written by an op
) STRICT;

CREATE TABLE finding (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    paper_id          TEXT NOT NULL,
    "order"           TEXT NOT NULL -- fractional index
) STRICT;

CREATE TABLE block (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    finding_id        TEXT NOT NULL,
    kind              TEXT NOT NULL,
    "order"           TEXT NOT NULL,
    text              TEXT NOT NULL DEFAULT '',
    ai_generated      INTEGER NOT NULL DEFAULT 0,
    -- D41: AI never writes a takeaway. Checked on every write, local or synced.
    CHECK (kind <> 'takeaway' OR ai_generated = 0)
) STRICT;

CREATE TABLE link (
    id                  TEXT PRIMARY KEY,
    created_at          TEXT NOT NULL,
    updated_at          TEXT NOT NULL,
    deleted_at          TEXT,
    created_by_device   TEXT NOT NULL,
    owner_id            TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    from_kind           TEXT NOT NULL,
    from_id             TEXT NOT NULL,
    to_kind             TEXT NOT NULL,
    to_id               TEXT NOT NULL,
    type                TEXT NOT NULL,
    directed            INTEGER GENERATED ALWAYS AS (type IN ('supports', 'extends')) VIRTUAL,
    note                TEXT NOT NULL DEFAULT '',
    origin              TEXT NOT NULL DEFAULT 'manual',
    suggestion_event_id TEXT
) STRICT;

CREATE TABLE lead (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    text              TEXT NOT NULL DEFAULT '',
    status            TEXT NOT NULL DEFAULT 'open',
    resolved_at       TEXT
) STRICT;

CREATE TABLE attachment (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    owner_kind        TEXT NOT NULL,
    owner_ref         TEXT NOT NULL,
    kind              TEXT NOT NULL,
    url               TEXT,
    blob_hash         TEXT,
    caption           TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE TABLE category (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    name              TEXT NOT NULL,
    parent_id         TEXT,
    color             TEXT,
    "order"           TEXT NOT NULL
) STRICT;
