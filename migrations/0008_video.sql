-- Only releases approved with the optional Queue and Stream bindings get a job.
-- Store the Stream identifier, never a bearer token, upload URL or R2 key.
CREATE TABLE studio_video (
  work TEXT PRIMARY KEY REFERENCES studio_works(id) ON DELETE CASCADE,
  uid TEXT UNIQUE,
  ready INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0,1)),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  touched INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (ready=0 OR uid IS NOT NULL)
) STRICT;
CREATE INDEX studio_video_due ON studio_video(ready,touched);
