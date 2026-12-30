-- Published bytes are immutable. A new submission always receives its own object key.
CREATE TABLE studio_works (
  id TEXT PRIMARY KEY NOT NULL,
  owner TEXT NOT NULL REFERENCES players(id),
  kind TEXT NOT NULL CHECK(kind IN ('game','video','animation','music','art','meme')),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  credits TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','pending','published','declined','withdrawn','removed')),
  file_key TEXT UNIQUE,
  mime TEXT,
  bytes INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  published INTEGER,
  reason TEXT NOT NULL DEFAULT '',
  reviewer TEXT REFERENCES players(id),
  CHECK(state NOT IN ('published','pending') OR file_key IS NOT NULL)
) STRICT;
CREATE INDEX studio_library ON studio_works(state,published DESC);
CREATE INDEX studio_creator ON studio_works(owner,created DESC);

CREATE TABLE studio_feedback (
  work TEXT NOT NULL REFERENCES studio_works(id),
  player TEXT NOT NULL REFERENCES players(id),
  stars INTEGER CHECK(stars BETWEEN 1 AND 5),
  liked INTEGER NOT NULL DEFAULT 0 CHECK(liked IN (0,1)),
  saved INTEGER NOT NULL DEFAULT 0 CHECK(saved IN (0,1)),
  PRIMARY KEY(work,player)
) STRICT;
CREATE INDEX studio_playlist ON studio_feedback(player,saved);

CREATE TABLE studio_comments (
  id TEXT PRIMARY KEY NOT NULL,
  work TEXT NOT NULL REFERENCES studio_works(id),
  author TEXT NOT NULL REFERENCES players(id),
  body TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  hidden INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX studio_discussion ON studio_comments(work,created DESC);

CREATE TABLE studio_reports (
  id TEXT PRIMARY KEY NOT NULL,
  work TEXT NOT NULL REFERENCES studio_works(id),
  reporter TEXT NOT NULL REFERENCES players(id),
  comment TEXT REFERENCES studio_comments(id),
  reason TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  resolved_by TEXT REFERENCES players(id),
  resolved INTEGER
) STRICT;
CREATE UNIQUE INDEX studio_unique_open ON studio_reports(work,reporter,coalesce(comment,'')) WHERE resolved IS NULL;
CREATE INDEX studio_open ON studio_reports(resolved,created);

CREATE TABLE studio_log (
  work TEXT NOT NULL REFERENCES studio_works(id),
  actor TEXT NOT NULL REFERENCES players(id),
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE TRIGGER studio_track AFTER UPDATE OF state ON studio_works
WHEN old.state<>new.state
BEGIN
  INSERT INTO studio_log(work,actor,action,reason)
  VALUES(new.id,coalesce(new.reviewer,new.owner),new.state,new.reason);
END;

-- A short-lived, single-use capability is the only way to load a game on the isolated host.
CREATE TABLE studio_tickets (
  ticket TEXT PRIMARY KEY NOT NULL,
  work TEXT NOT NULL REFERENCES studio_works(id),
  state TEXT NOT NULL,
  audience TEXT NOT NULL,
  expires INTEGER NOT NULL
) STRICT;
CREATE INDEX studio_ticket_expiry ON studio_tickets(expires);
