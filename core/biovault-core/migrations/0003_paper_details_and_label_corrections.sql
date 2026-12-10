-- Schema version 3 (P1 step 1.3): what the paper view needs (docs/03 § Paper).
--
-- Plain last-writer-wins fields, like every other paper field, so the sync rules of docs/05 don't
-- change.

-- A hand-entered paper's link (D149): Read opens it ("Open link") with neither a free copy nor a DOI.
ALTER TABLE paper ADD COLUMN url TEXT;

-- A structured abstract's parts, [{label?, text}] (D150, D153). `abstract` stays the whole text.
ALTER TABLE paper ADD COLUMN abstract_parts TEXT NOT NULL DEFAULT '[]';

-- When Unpaywall last answered for this paper, found or not: Unix ms, a wall-clock time, not an
-- HLC (D153).
ALTER TABLE paper ADD COLUMN oa_checked_at INTEGER;

-- Your corrections of the four labels (D144): {"value": <the label column's text>, "at": <Unix ms>},
-- or NULL when you haven't set one. The label_* columns stay the sources' computed values, so
-- Refresh details rewrites only those.
ALTER TABLE paper ADD COLUMN label_study_type_own TEXT;
ALTER TABLE paper ADD COLUMN label_species_own TEXT;
ALTER TABLE paper ADD COLUMN label_peer_review_own TEXT;
ALTER TABLE paper ADD COLUMN label_retraction_own TEXT;
