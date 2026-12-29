-- Independent from the legacy Turso snapshot. Only a digest of the session cookie is stored.
CREATE TABLE guests (
  session_hash TEXT PRIMARY KEY NOT NULL,
  player_id TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX guests_expiry ON guests(expires_at);
