-- Schema version 6 (P1 step 1.5): what links, leads and attachments show (D213).

-- The link that resolved the lead (D208). Re-open keeps it, so its Undo knows it.
ALTER TABLE lead ADD COLUMN resolved_link_id TEXT;

-- An image's file name, type and size in bytes ("PNG · 412 KB"); its file is named by blob_hash.
ALTER TABLE attachment ADD COLUMN name TEXT NOT NULL DEFAULT '';
ALTER TABLE attachment ADD COLUMN mime TEXT NOT NULL DEFAULT '';
ALTER TABLE attachment ADD COLUMN size INTEGER NOT NULL DEFAULT 0;
-- 1: where you found the paper (D202).
ALTER TABLE attachment ADD COLUMN found_via INTEGER NOT NULL DEFAULT 0;

-- What a paper, a finding or a lead has is looked up by its id, from either end of a link.
CREATE INDEX link_from ON link (from_id);
CREATE INDEX link_to ON link (to_id);
CREATE INDEX attachment_owner ON attachment (owner_ref);
