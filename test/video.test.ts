import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test, type TestContext } from "node:test";

// Use the actual handlers and SQL with offline bindings. No Cloudflare credentials or live calls.
const { videoOrigin, videoQueue, reconcileVideos } = await import(
  new URL("../worker/video.ts", import.meta.url).href
);
const { studio } = await import(new URL("../worker/studio.ts", import.meta.url).href);
const work = "a".repeat(32);
const uid = "b".repeat(32);
const target = "https://upload.videodelivery.net/" + uid;
function fixture(t: TestContext) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  for (const migration of ["0001_guests", "0002_accounts", "0003_social", "0005_studio", "0008_video"])
    db.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  db.exec(`INSERT INTO players(id) VALUES ('reviewer'),('viewer'),('author');
  INSERT INTO handles(player_id,handle,visible) SELECT id,id,1 FROM players;
  INSERT INTO studio_works(id,owner,kind,state,title,description,credits,mime,file_key,bytes)
  VALUES('${work}','author','video','pending','test','test','author','video/mp4','private/source',4);`);
  const deliveries: { work: string }[] = [],
    removed: string[] = [],
    signed: { expiresAt: number; downloadable: boolean }[] = [];
  const stream = {
    readyToStream: false,
    requireSignedURLs: true,
    customerCode: "demo1",
    status: { state: "inprogress" },
    uploaded: "time"
  };
  let reads = 0,
    uploads = 0;
  const transport = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, target);
    assert.equal(init.redirect, "error");
    assert.equal(init.method, "POST");
    assert.ok(init.body instanceof FormData);
    const file = init.body.get("file");
    assert.ok(file instanceof Blob);
    assert.equal(await file.text(), "test");
    uploads++;
    return new Response(null, { status: 200 });
  });
  const env = {
    DB: {
      prepare(sql: string) {
        const stmt = db.prepare(sql);
        const bind = (...values: SQLInputValue[]) => ({
          all: () => ({ results: stmt.all(...values) }),
          run: () => ({ meta: stmt.run(...values) }),
          first: (key?: string) => {
            const row = stmt.get(...values);
            return (key ? row?.[key] : row) ?? null;
          }
        });
        return { ...bind(), bind };
      }
    },
    STREAM_CUSTOMER_CODE: "demo1",
    MODERATOR_IDS: "reviewer",
    MEDIA: {
      get(key: string) {
        reads++;
        assert.equal(key, "private/source");
        return { size: 4, blob: () => new Blob(["test"]) };
      }
    },
    VIDEO_QUEUE: {
      send: (body: { work: string }) => deliveries.push(body),
      sendBatch: (entries: { body: { work: string } }[]) => deliveries.push(...entries.map((e) => e.body))
    },
    STREAM: {
      createDirectUpload: (options: { requireSignedURLs: boolean; maxDurationSeconds: number }) => {
        assert.equal(options.requireSignedURLs, true);
        assert.equal(options.maxDurationSeconds, 240);
        return { id: uid, uploadURL: target };
      },
      video(id: string) {
        assert.equal(id, uid);
        return {
          details: () => stream,
          delete: () => removed.push(id),
          generateToken: (options: (typeof signed)[number]) => {
            signed.push(options);
            return "short.lived.token";
          }
        };
      }
    }
  };
  async function send(action = "stream", playerId = "viewer"): Promise<Response> {
    return studio(
      new Request("https://app.example.invalid/api/arcade/studio/" + action + "/" + work, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verdict: "publish" })
      }),
      env,
      { playerId, email: playerId + "@example.invalid" },
      action + "/" + work
    );
  }
  async function deliver(body: unknown = { work }) {
    const consumed: string[] = [];
    await videoQueue(
      { messages: [{ body, retry: () => consumed.push("retry"), ack: () => consumed.push("ack") }] },
      env
    );
    assert.equal(consumed.length, 1);
    return consumed[0];
  }
  const publish = async () => assert.equal((await send("review", "reviewer")).status, 200);
  t.after(() => assert.equal(uploads, transport.mock.callCount()));
  return {
    env,
    db,
    send,
    deliver,
    stream,
    deliveries,
    removed,
    reads: () => reads,
    uploads: () => uploads,
    signed,
    publish
  };
}
test("only approved video is transferred once, and only a signed five-minute player is issued", async (t) => {
  const f = fixture(t);
  assert.equal(await f.deliver(), "ack");
  assert.equal((await f.send("stream", "reviewer")).status, 404);
  assert.equal(f.reads(), 0);
  await f.publish();
  assert.deepEqual(f.deliveries, [{ work }]);
  assert.equal(await f.deliver(), "retry");
  assert.equal(await f.deliver(), "retry");
  assert.equal(f.uploads(), 1);
  assert.equal((await f.send()).status, 404);
  f.stream.readyToStream = true;
  assert.equal(await f.deliver(), "ack");
  assert.equal(await f.deliver(), "ack");
  assert.equal(f.uploads(), 1);
  const before = Math.floor(Date.now() / 1000);
  const player = await f.send();
  assert.equal(player.status, 200);
  assert.equal(player.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await player.json(), {
    src: "https://customer-demo1.cloudflarestream.com/short.lived.token/iframe"
  });
  assert.ok(
    f.signed[0].expiresAt >= before + 300 && f.signed[0].expiresAt <= Math.floor(Date.now() / 1000) + 300
  );
  assert.equal(f.signed[0].downloadable, false);
  f.stream.requireSignedURLs = false;
  assert.equal((await f.send()).status, 404);
  f.stream.requireSignedURLs = true;
  f.db.exec("INSERT INTO blocks VALUES ('viewer','author')");
  assert.equal((await f.send()).status, 404);
  f.db.exec("DELETE FROM blocks;INSERT INTO blocks VALUES ('author','viewer')");
  assert.equal((await f.send()).status, 404);
  f.db.exec("DELETE FROM blocks; UPDATE handles SET visible=0 WHERE player_id='author'");
  assert.equal((await f.send("stream", "author")).status, 404);
  f.db.exec("UPDATE handles SET visible=1 WHERE player_id='author'");
  assert.equal((await f.send("withdraw", "author")).status, 200);
  assert.equal((await f.send("stream", "author")).status, 404);
  assert.equal(f.signed.length, 1);
  assert.equal(f.deliveries.length, 2);
  assert.equal(await f.deliver(), "ack");
  assert.deepEqual(f.removed, [uid]);
});
test("no bindings means no job and no Stream origin, malformed messages cannot start uploads", async (t) => {
  const f = fixture(t);
  assert.equal(videoOrigin({ ...f.env, STREAM: undefined }), "");
  f.env.STREAM_CUSTOMER_CODE = "evil.invalid; frame-src *";
  assert.equal(videoOrigin(f.env), "");
  await f.publish();
  assert.equal(f.deliveries.length, 0);
  assert.equal(await f.deliver({ work: "../unsafe" }), "ack");
  assert.equal((await f.send()).status, 404);
  assert.equal(f.reads(), 0);
});
test("stale job recovery and an account suspension before processing prevent a private transfer", async (t) => {
  const f = fixture(t);
  await f.publish();
  f.db.exec("UPDATE studio_video SET touched=unixepoch()-1200");
  await reconcileVideos(f.env);
  assert.equal(f.deliveries.length, 2);
  f.db.exec("UPDATE handles SET suspended=1 WHERE player_id='author'");
  assert.equal(await f.deliver(), "ack");
  assert.equal(f.reads(), 0);
  assert.equal(f.uploads(), 0);
  assert.equal(f.db.prepare("SELECT * FROM studio_video").get(), undefined);
});
test("an unprotected remote rendition is deleted and never offered", async (t) => {
  const f = fixture(t);
  await f.publish();
  assert.equal(await f.deliver(), "retry");
  f.stream.requireSignedURLs = false;
  f.stream.readyToStream = true;
  assert.equal(await f.deliver(), "ack");
  assert.deepEqual(f.removed, [uid]);
  assert.equal((await f.send()).status, 404);
});

test("a withdrawal while reading R2 cancels transfer and clears the upload reservation", async (t) => {
  const f = fixture(t);
  await f.publish();
  const get = f.env.MEDIA.get;
  f.env.MEDIA.get = (key) => {
    f.db.exec("UPDATE studio_works SET state='withdrawn'");
    return get(key);
  };
  assert.equal(await f.deliver(), "ack");
  assert.equal(f.uploads(), 0);
  assert.deepEqual(f.removed, [uid]);
});

test("a profile hidden while signing cannot receive a newly minted player URL", async (t) => {
  const f = fixture(t);
  await f.publish();
  await f.deliver();
  f.stream.readyToStream = true;
  await f.deliver();
  const video = f.env.STREAM.video;
  f.env.STREAM.video = (id) => {
    const handle = video(id);
    return {
      ...handle,
      generateToken: (options) => {
        f.db.exec("UPDATE handles SET visible=0 WHERE player_id='author'");
        return handle.generateToken(options);
      }
    };
  };
  const res = await f.send();
  assert.equal(f.signed.length, 1);
  assert.equal(res.status, 404);
  assert.doesNotMatch(await res.text(), /short\.lived\.token|cloudflarestream\.com/);
});
