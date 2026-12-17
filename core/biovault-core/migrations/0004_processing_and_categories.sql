-- Schema version 4 (P1 step 1.4): findings, processing and categories (docs/03, docs/05).

-- When the paper entered the Inbox (D149): its first save, or the op that sent it back. Derived
-- with `status` on each device, never written by an op.
ALTER TABLE paper ADD COLUMN inbox_since TEXT;
UPDATE paper SET inbox_since = created_at;

-- A subnote's note: a top-level `note` block of the same finding, one level deep (D96).
ALTER TABLE block ADD COLUMN parent_id TEXT;

-- The observed-remove sets of docs/05: one row per add, named by its op. A remove deletes the rows
-- of the adds it had seen, so a concurrent add survives. A pair is in the set while it has a row.

-- A paper's categories.
CREATE TABLE membership (
    paper_id    TEXT NOT NULL,
    category_id TEXT NOT NULL,
    added       TEXT NOT NULL, -- the add's op
    PRIMARY KEY (paper_id, category_id, added)
) STRICT, WITHOUT ROWID;

-- The suggestions ignored on a paper (D176).
CREATE TABLE ignored_suggestion (
    paper_id   TEXT NOT NULL,
    source     TEXT NOT NULL, -- openalex_topic | mesh
    source_key TEXT NOT NULL, -- the OpenAlex topic id, or the MeSH heading
    added      TEXT NOT NULL,
    PRIMARY KEY (paper_id, source, source_key, added)
) STRICT, WITHOUT ROWID;

-- Learned suggestions (D31): how often you chose a category for a topic or heading. Counted from
-- the membership adds that name the suggestion they came from, so it needs no merge rule.
CREATE TABLE topic_mapping (
    source      TEXT NOT NULL,
    source_key  TEXT NOT NULL,
    category_id TEXT NOT NULL,
    times_used  INTEGER NOT NULL,
    PRIMARY KEY (source, source_key, category_id)
) STRICT, WITHOUT ROWID;

CREATE INDEX finding_paper ON finding (paper_id);
CREATE INDEX block_finding ON block (finding_id);
CREATE INDEX membership_category ON membership (category_id);
CREATE INDEX op_log_entity ON op_log (entity); -- a block's version is its last text op
