-- Pairing belongs to one signed-in player and one game. A consumed code cannot be reused.
CREATE TABLE original_links (
  player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game TEXT NOT NULL CHECK(game IN ('buzzengan','xno')),
  code_hash TEXT UNIQUE,
  expires INTEGER,
  link TEXT UNIQUE,
  PRIMARY KEY (player, game),
  CHECK ((link IS NULL AND code_hash IS NOT NULL AND expires IS NOT NULL)
      OR (link IS NOT NULL AND code_hash IS NULL AND expires IS NULL))
) STRICT;

-- Never join external results into competitive results or the rewards ledger.
CREATE TABLE original_rounds (
  link TEXT NOT NULL REFERENCES original_links(link) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  result TEXT NOT NULL CHECK(result IN ('win','loss','draw','played')),
  played INTEGER NOT NULL,
  PRIMARY KEY(link,event_id)
) STRICT;
