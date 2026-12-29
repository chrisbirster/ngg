-- Preserve the original guest IDs because room seats belong to player IDs.
CREATE TABLE players (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT UNIQUE,
  profile TEXT CHECK(profile IS NULL OR json_valid(profile))
) STRICT;
CREATE TABLE sessions (
  session_hash TEXT PRIMARY KEY NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_player ON sessions(player_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);
INSERT INTO players(id) SELECT player_id FROM guests;
INSERT INTO sessions SELECT session_hash, player_id, expires_at FROM guests;
DROP TABLE guests;

CREATE TABLE login_links (
  token_hash TEXT PRIMARY KEY NOT NULL,
  session_hash TEXT UNIQUE NOT NULL REFERENCES sessions(session_hash) ON DELETE CASCADE,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX links_expiry ON login_links(expires_at);

CREATE TABLE game_saves (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  PRIMARY KEY(player_id, game_id)
) STRICT;

CREATE TABLE room_history (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('solo', 'duel')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(player_id, room_id)
) STRICT;
CREATE INDEX rooms_recent ON room_history(player_id, updated_at DESC);
CREATE INDEX rooms_shared ON room_history(room_id);
CREATE INDEX rooms_updated ON room_history(updated_at);

CREATE TABLE request_limits (
  key TEXT PRIMARY KEY NOT NULL,
  count INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX limits_expiry ON request_limits(expires_at);
