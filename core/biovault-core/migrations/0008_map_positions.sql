-- Schema version 8 (P1 step 1.7): where each dot of the map sits (docs/03 § Map position, D73).

-- A paper's or a lead's place, in whole px at zoom 1. A table of its own, since moving a dot is no
-- edit of the paper. Written whole by the ops of the field `place` (src/oplog.rs), so x, y and
-- pinned never come from two devices. Trash keeps it.
CREATE TABLE map_position (
    node_kind TEXT NOT NULL, -- paper | lead
    node_id   TEXT PRIMARY KEY,
    x         INTEGER NOT NULL,
    y         INTEGER NOT NULL,
    pinned    INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
