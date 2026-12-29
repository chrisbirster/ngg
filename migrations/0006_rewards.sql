-- Money and cosmetic currency never share a table. The match service alone writes results.
CREATE TABLE results (
  room TEXT PRIMARY KEY, game TEXT NOT NULL,
  p1 TEXT NOT NULL, p2 TEXT NOT NULL, winner TEXT,
  played INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK(p1<>p2 AND (winner IS NULL OR winner IN (p1,p2)))
) STRICT;
CREATE INDEX result_home ON results(p1,played);
CREATE INDEX result_away ON results(p2,played);
CREATE INDEX result_season ON results(played,game);
CREATE TABLE cup_entries (
  week TEXT NOT NULL, player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  joined INTEGER NOT NULL DEFAULT (unixepoch()), PRIMARY KEY(week,player_id)
) STRICT;
CREATE TABLE coins (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, reference TEXT NOT NULL,
  delta INTEGER NOT NULL CHECK(delta<>0), created INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(player_id,reference)
) STRICT;
CREATE TABLE wardrobe (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, sku TEXT NOT NULL,
  equipped INTEGER NOT NULL DEFAULT 0 CHECK(equipped IN(0,1)), PRIMARY KEY(player_id,sku)
) STRICT;
CREATE UNIQUE INDEX wearing ON wardrobe(player_id) WHERE equipped=1;
-- A test D1 database must never become a live-money database.
CREATE TABLE billing_scope (
  singleton INTEGER PRIMARY KEY CHECK(singleton=1),
  mode TEXT NOT NULL CHECK(mode IN ('test','live')) UNIQUE
) STRICT;
CREATE TABLE orders (
  id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id),
  mode TEXT NOT NULL REFERENCES billing_scope(mode),
  cents INTEGER NOT NULL CHECK(cents>0), quantity INTEGER NOT NULL CHECK(quantity>0),
  checkout TEXT UNIQUE, intent TEXT UNIQUE, paid INTEGER,
  credited INTEGER NOT NULL DEFAULT 0 CHECK(credited BETWEEN 0 AND quantity),
  revision INTEGER NOT NULL DEFAULT 0
) STRICT;
-- Stripe reports the cumulative refunded amount. A dispute has an independent lifecycle.
CREATE TABLE charge_holds (
  intent TEXT PRIMARY KEY, mode TEXT NOT NULL REFERENCES billing_scope(mode),
  refunded INTEGER NOT NULL CHECK(refunded>0), event TEXT NOT NULL
) STRICT;
CREATE TABLE charge_disputes (
  dispute TEXT PRIMARY KEY, intent TEXT NOT NULL, mode TEXT NOT NULL REFERENCES billing_scope(mode),
  amount INTEGER NOT NULL CHECK(amount>0),
  state TEXT NOT NULL CHECK(state IN('open','won','lost')), event TEXT NOT NULL, event_time INTEGER NOT NULL
) STRICT;
CREATE INDEX disputes_by_intent ON charge_disputes(intent);
-- Round down the coins still backed by this order. Multiple partial refunds never
-- accumulate rounding drift. A won dispute releases only its own hold.
CREATE VIEW coin_entitlements AS
  SELECT o.id, o.quantity * max(0, o.cents - coalesce(h.refunded,0) -
      coalesce((SELECT sum(d.amount) FROM charge_disputes d
         WHERE d.intent=o.intent AND d.mode=o.mode AND d.state<>'won'),0)
    ) / o.cents AS target
  FROM orders o LEFT JOIN charge_holds h ON h.intent=o.intent AND h.mode=o.mode
  WHERE o.paid IS NOT NULL;
CREATE TABLE offers (
  id TEXT PRIMARY KEY, sponsor TEXT NOT NULL, label TEXT NOT NULL,
  creator TEXT NOT NULL REFERENCES players(id), coins INTEGER NOT NULL CHECK(coins>0),
  fee_cents INTEGER NOT NULL CHECK(fee_cents>=0), slots INTEGER NOT NULL CHECK(slots>0),
  expires INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1
) STRICT;
CREATE TABLE entries (
  offer TEXT NOT NULL REFERENCES offers(id), player_id TEXT NOT NULL REFERENCES players(id), joined INTEGER NOT NULL DEFAULT(unixepoch()),
  PRIMARY KEY(offer,player_id)
) STRICT;
CREATE TABLE completions (
  id TEXT PRIMARY KEY, offer TEXT NOT NULL, player_id TEXT NOT NULL, room TEXT NOT NULL REFERENCES results(room),
  earned INTEGER NOT NULL DEFAULT(unixepoch()), UNIQUE(offer,player_id), UNIQUE(room,player_id),
  FOREIGN KEY(offer,player_id) REFERENCES entries(offer,player_id)
) STRICT;
CREATE TABLE earnings (
  source TEXT PRIMARY KEY REFERENCES completions(id), creator TEXT NOT NULL REFERENCES players(id),
  cents INTEGER NOT NULL CHECK(cents>0), status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN('pending','approved','denied','sending','paid','reversed')),
  destination TEXT, transfer TEXT UNIQUE, reviewer TEXT, reviewed_at INTEGER
) STRICT;
CREATE INDEX credits_creator ON earnings(creator,status);
CREATE TRIGGER issue_offer AFTER INSERT ON completions BEGIN
  INSERT INTO coins(player_id,reference,delta)
    SELECT NEW.player_id,'offer:'||NEW.offer,coins FROM offers WHERE id=NEW.offer;
  INSERT INTO earnings(source,creator,cents)
    SELECT NEW.id,creator,fee_cents FROM offers WHERE id=NEW.offer AND fee_cents>0;
END;
CREATE TRIGGER adjust_order AFTER UPDATE OF credited ON orders WHEN NEW.credited<>OLD.credited BEGIN
  INSERT INTO coins(player_id,reference,delta)
    VALUES(NEW.player_id,'order:'||NEW.id||':'||NEW.revision,NEW.credited-OLD.credited);
END;
-- At most one outstanding or successful transfer per reviewed earning. A new
-- attempt is possible only after a definitive rejection of the first request.
CREATE TABLE payment_attempts (
  source TEXT PRIMARY KEY REFERENCES earnings(source), attempt TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL REFERENCES billing_scope(mode),
  destination TEXT NOT NULL, cents INTEGER NOT NULL CHECK(cents>0),
  created INTEGER NOT NULL DEFAULT(unixepoch()), last_try INTEGER NOT NULL DEFAULT(unixepoch()),
  reversed_cents INTEGER NOT NULL DEFAULT 0 CHECK(reversed_cents BETWEEN 0 AND cents)
) STRICT;
