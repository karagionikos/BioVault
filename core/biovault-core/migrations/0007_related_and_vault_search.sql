-- Schema version 7 (P1 step 1.6): Related, decision logging and vault search (docs/03, docs/08).

-- The pairs you marked not related (D222), an observed-remove set like those of 0004. A pair is kept
-- once, the lower id first, so it holds from either end.
CREATE TABLE not_related (
    a_kind TEXT NOT NULL,
    a_id   TEXT NOT NULL,
    b_kind TEXT NOT NULL,
    b_id   TEXT NOT NULL,
    added  TEXT NOT NULL, -- the add's op
    PRIMARY KEY (a_id, b_id, added)
) STRICT, WITHOUT ROWID;
CREATE INDEX not_related_b ON not_related (b_id);

-- What you answered to each suggestion, with what the score saw then (D66). Append-only: written by
-- `append` ops alone, so `created_at` is when you answered and `created_by_device` where.
CREATE TABLE suggestion_event (
    id                TEXT PRIMARY KEY,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    deleted_at        TEXT,
    created_by_device TEXT NOT NULL,
    owner_id          TEXT NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
    context           TEXT NOT NULL, -- processing | on_save
    source_kind       TEXT NOT NULL,
    source_id         TEXT NOT NULL,
    candidate_kind    TEXT NOT NULL,
    candidate_id      TEXT NOT NULL,
    features          TEXT NOT NULL, -- JSON
    score             REAL NOT NULL,
    scorer_version    TEXT NOT NULL,
    rank              INTEGER NOT NULL, -- its place as shown, from 1
    decision          TEXT NOT NULL, -- linked | dismissed | ignored | undone
    link_type         TEXT           -- linked only
) STRICT;
CREATE INDEX suggestion_event_pair ON suggestion_event (source_id, candidate_id);

-- What the reading model made of a paper, a finding or a lead (docs/08 §1). Derived from their text
-- on each device, so it's written directly, never by an op.
CREATE TABLE fingerprint (
    node_id      TEXT NOT NULL,
    model        TEXT NOT NULL, -- the SHA-256 of the model's file
    content_hash TEXT NOT NULL, -- of the text it read: another hash means it reads it again
    vector       BLOB NOT NULL, -- 768 little-endian f32, unit length
    PRIMARY KEY (node_id, model)
) STRICT;

-- Vault search by words (F-10, D223): every text you can find something by. Derived too: the
-- triggers below keep it, whatever writes the tables.
CREATE VIEW searchable (node, field, text) AS
    SELECT id, 'title', title FROM paper
    UNION ALL SELECT id, 'abstract', abstract FROM paper
    UNION ALL SELECT id, 'authors', (
        SELECT group_concat(value ->> 'name', char(10)) FROM json_each(authors)
    ) FROM paper
    UNION ALL SELECT id, 'year', CAST(year AS TEXT) FROM paper
    UNION ALL SELECT id, kind, text FROM block
    UNION ALL SELECT id, 'claim', text FROM lead;

CREATE VIRTUAL TABLE words USING fts5 (
    node UNINDEXED, field UNINDEXED, text,
    tokenize = 'porter unicode61 remove_diacritics 2'
);
INSERT INTO words SELECT * FROM searchable;

CREATE TRIGGER paper_words_new AFTER INSERT ON paper BEGIN
    INSERT INTO words SELECT * FROM searchable WHERE node = new.id;
END;
CREATE TRIGGER paper_words AFTER UPDATE OF title, abstract, authors, year ON paper BEGIN
    DELETE FROM words WHERE node = new.id;
    INSERT INTO words SELECT * FROM searchable WHERE node = new.id;
END;
CREATE TRIGGER block_words_new AFTER INSERT ON block BEGIN
    INSERT INTO words SELECT * FROM searchable WHERE node = new.id;
END;
CREATE TRIGGER block_words AFTER UPDATE OF text ON block BEGIN
    DELETE FROM words WHERE node = new.id;
    INSERT INTO words SELECT * FROM searchable WHERE node = new.id;
END;
CREATE TRIGGER lead_words_new AFTER INSERT ON lead BEGIN
    INSERT INTO words SELECT * FROM searchable WHERE node = new.id;
END;
CREATE TRIGGER lead_words AFTER UPDATE OF text ON lead BEGIN
    DELETE FROM words WHERE node = new.id;
    INSERT INTO words SELECT * FROM searchable WHERE node = new.id;
END;
