-- Schema version 2 (P1 step 1.2): the source clients' response cache (docs/06 § The sources).
--
-- Device-local and never synced, like `local`. It holds no vault data, so src/sources.rs writes
-- it directly, not through the op log.
CREATE TABLE api_cache (
    url        TEXT PRIMARY KEY, -- the request, without the contact email or API keys
    body       TEXT NOT NULL,
    expires_at INTEGER NOT NULL  -- Unix milliseconds
) STRICT;
