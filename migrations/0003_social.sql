-- Claiming a handle and listing the profile are separate, explicit actions.
CREATE TABLE handles (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  visible INTEGER NOT NULL DEFAULT 0 CHECK (visible IN (0,1)),
  suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0,1)),
  seen_at INTEGER NOT NULL DEFAULT 0,
  avatar INTEGER NOT NULL DEFAULT 0 CHECK (avatar BETWEEN 0 AND 10),
  show_presence INTEGER NOT NULL DEFAULT 0 CHECK (show_presence IN (0,1)),
  guestbook INTEGER NOT NULL DEFAULT 0 CHECK (guestbook IN (0,1))
) STRICT;
CREATE INDEX handles_directory ON handles(visible,suspended,handle);

CREATE TABLE blocks (
  owner TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  target TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  CHECK (owner <> target),
  PRIMARY KEY(owner,target)
) STRICT;
CREATE TABLE social_friends (
  a TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  b TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  accepted INTEGER NOT NULL DEFAULT 0 CHECK (accepted IN (0,1)),
  CHECK (a <> b),
  PRIMARY KEY(a,b)
) STRICT;
CREATE UNIQUE INDEX social_pair ON social_friends(min(a,b),max(a,b));
CREATE INDEX social_inbox ON social_friends(b,a);
CREATE VIEW social_links AS
  SELECT a AS owner,b AS target FROM social_friends WHERE accepted=1
  UNION ALL SELECT b,a FROM social_friends WHERE accepted=1;
CREATE TABLE social_top (
  owner TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  target TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  rank INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 8),
  PRIMARY KEY(owner,target), UNIQUE(owner,rank)
) STRICT;
CREATE TABLE social_follows (
  owner TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  target TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  CHECK (owner <> target), PRIMARY KEY(owner,target)
) STRICT;

CREATE TABLE social_posts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('thread','reply','note','message')),
  author TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  recipient TEXT REFERENCES handles(player_id) ON DELETE CASCADE,
  parent TEXT REFERENCES social_posts(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  title TEXT,
  category TEXT,
  room TEXT,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  hidden INTEGER NOT NULL DEFAULT 0,
  locked INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX social_activity ON social_posts(kind,hidden,created DESC);
CREATE INDEX social_replies ON social_posts(parent,hidden,created);
CREATE INDEX social_mail ON social_posts(recipient,kind,author,created DESC);
CREATE TABLE social_alerts (
  id INTEGER PRIMARY KEY,
  recipient TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  sender TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  reference TEXT,
  seen INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT (unixepoch())
) STRICT;
CREATE INDEX social_alert_list ON social_alerts(recipient,id DESC);
CREATE TABLE social_reports (
  id INTEGER PRIMARY KEY,
  reporter TEXT NOT NULL REFERENCES players(id),
  target TEXT NOT NULL REFERENCES handles(player_id),
  post TEXT REFERENCES social_posts(id),
  reason TEXT NOT NULL,
  created INTEGER NOT NULL DEFAULT (unixepoch()),
  verdict TEXT,
  reviewer TEXT REFERENCES players(id),
  resolved INTEGER
) STRICT;
CREATE UNIQUE INDEX social_open_report ON social_reports(reporter,target,coalesce(post,'')) WHERE verdict IS NULL;

-- These actions commit in the same transaction as the relationship change.
CREATE TRIGGER social_unfriend AFTER DELETE ON social_friends BEGIN
  DELETE FROM social_top WHERE (owner=OLD.a AND target=OLD.b) OR (owner=OLD.b AND target=OLD.a);
  DELETE FROM social_alerts WHERE event IN ('request','accept','message') AND
    ((recipient=OLD.a AND sender=OLD.b) OR (recipient=OLD.b AND sender=OLD.a));
END;
CREATE TRIGGER social_block AFTER INSERT ON blocks BEGIN
  DELETE FROM social_friends WHERE (a=NEW.owner AND b=NEW.target) OR (a=NEW.target AND b=NEW.owner);
  DELETE FROM social_follows WHERE (owner=NEW.owner AND target=NEW.target) OR (owner=NEW.target AND target=NEW.owner);
  DELETE FROM social_alerts WHERE (recipient=NEW.owner AND sender=NEW.target) OR (recipient=NEW.target AND sender=NEW.owner);
END;
CREATE TRIGGER social_request AFTER INSERT ON social_friends BEGIN
  INSERT INTO social_alerts(recipient,sender,event) VALUES (NEW.b,NEW.a,'request');
END;
CREATE TRIGGER social_accept AFTER UPDATE OF accepted ON social_friends WHEN OLD.accepted=0 AND NEW.accepted=1 BEGIN
  DELETE FROM social_alerts WHERE sender=NEW.a AND recipient=NEW.b AND event='request';
  INSERT INTO social_alerts(recipient,sender,event) VALUES (NEW.a,NEW.b,'accept');
END;
CREATE TRIGGER social_follow AFTER INSERT ON social_follows BEGIN
  DELETE FROM social_alerts WHERE sender=NEW.owner AND recipient=NEW.target AND event='follow';
  INSERT INTO social_alerts(recipient,sender,event) VALUES (NEW.target,NEW.owner,'follow');
END;
CREATE TRIGGER social_notify AFTER INSERT ON social_posts WHEN NEW.recipient IS NOT NULL AND NEW.recipient<>NEW.author BEGIN
  INSERT INTO social_alerts(recipient,sender,event,reference) VALUES (NEW.recipient,NEW.author,NEW.kind,coalesce(NEW.parent,NEW.id));
END;

-- Studio is provisioned in 0005. References are always resolved against the
-- current public release, never a private file key or an external URL.
CREATE TABLE social_features (
  owner TEXT NOT NULL REFERENCES handles(player_id) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('backdrop','song')),
  work TEXT NOT NULL,
  PRIMARY KEY(owner,slot)
) STRICT;
