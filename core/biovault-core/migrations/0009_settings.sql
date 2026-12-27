-- Schema version 9 (P1 step 1.8): the settings your devices share (docs/03 § Settings, D234).

-- One row, made here and changed only by `set_field` ops (src/oplog.rs), a field at a time, so the
-- last writer wins for each. API keys aren't here: they stay in `local`, on this device (D49).
CREATE TABLE setting (
    id          TEXT PRIMARY KEY DEFAULT '00000000-0000-0000-0000-000000000000',
    updated_at  TEXT,
    name        TEXT, -- your one name (D235)
    email       TEXT, -- the contact email (D151)
    leads_shown INTEGER NOT NULL DEFAULT 1 -- the map's Leads layer (D195)
) STRICT;
INSERT INTO setting DEFAULT VALUES;
