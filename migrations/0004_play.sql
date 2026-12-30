-- Only a discovery index. The room object owns seat claims, moves and results.
CREATE TABLE match_index (
 id TEXT PRIMARY KEY, game TEXT NOT NULL, host TEXT NOT NULL, guest TEXT,
 open INTEGER NOT NULL CHECK(open IN (0,1)),
 status TEXT NOT NULL CHECK(status IN ('waiting','playing','finished')),
 updated INTEGER NOT NULL, expires INTEGER NOT NULL
) STRICT;
CREATE INDEX play_public ON match_index(open,status,game,updated DESC);
CREATE INDEX play_host ON match_index(host,updated DESC);
CREATE INDEX play_guest ON match_index(guest,updated DESC);
CREATE INDEX play_expiry ON match_index(expires);
