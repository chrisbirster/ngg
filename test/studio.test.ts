import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test(
  "Studio submissions, review and isolated playback against local D1 and R2",
  { timeout: 120000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "ngg-studio-"));
    const run = (...args: string[]) =>
      fork(new URL(import.meta.resolve("wrangler")), [...args, "--local", "--persist-to", dir], {
        env: { ...process.env, WRANGLER_HIDE_BANNER: "true", WRANGLER_SEND_METRICS: "false" },
        execArgv: []
      });
    const ok = async (proc: ReturnType<typeof run>) =>
      assert.equal((await once(proc, "exit", { signal: t.signal }))[0], 0);
    const seed = (sql: string) => ok(run("d1", "execute", "DB", "--command", sql));
    const creator = "1".repeat(32),
      reviewer = "2".repeat(32),
      reader = "3".repeat(32),
      guest = "4".repeat(32);
    const fixtures = [creator, reviewer, reader, guest].map((id, i) => {
      const token = randomBytes(32).toString("hex");
      const email = id === guest ? "NULL" : "'user" + i + "@example.invalid'";
      return {
        cookie: "ngg_guest=" + token,
        sql:
          `INSERT INTO players(id,email) VALUES('${id}',${email});
    INSERT INTO sessions VALUES('${createHash("sha256").update(token).digest("hex")}','${id}',unixepoch()+3600);` +
          (id === guest
            ? ""
            : `INSERT INTO handles(player_id,handle,visible) VALUES('${id}','handle${i}',1);`)
      };
    });
    const [alice, mod, bob, anon] = fixtures.map((f) => f.cookie);
    let server: ReturnType<typeof run> | undefined;
    t.after(async () => {
      if (server?.kill()) await once(server, "exit");
      await rm(dir, { recursive: true, force: true });
    });
    await ok(run("d1", "migrations", "apply", "DB", "--force"));
    await seed(fixtures.map((f) => f.sql).join("\n"));
    const reservation = createServer().listen(0, "127.0.0.1");
    await once(reservation, "listening", { signal: t.signal });
    const addr = reservation.address();
    assert.ok(addr && typeof addr !== "string");
    const port = String(addr.port);
    reservation.close();
    const origin = "http://127.0.0.1:" + port,
      gameOrigin = "http://localhost:" + port;
    server = run(
      "dev",
      "--ip",
      "127.0.0.1",
      "--port",
      port,
      "--inspector-port",
      "0",
      "--log-level",
      "error",
      "--var",
      "GAME_ORIGIN:" + gameOrigin,
      "--var",
      "MODERATOR_IDS:" + reviewer + "," + creator
    );
    const [ready] = await Promise.race([
      once(server, "message", { signal: t.signal }),
      once(server, "exit").then(() => assert.fail("Local studio failed to start"))
    ]);
    assert.equal(JSON.parse(ready).event, "DEV_SERVER_READY");
    const request = async (cookie: string, path: string, body?: object, range?: string) => {
      const file = Buffer.isBuffer(body);
      return fetch(origin + "/api/arcade/studio/" + path, {
        method: file ? "PUT" : body ? "POST" : "GET",
        headers: {
          cookie,
          origin,
          "content-type": file ? "application/octet-stream" : "application/json",
          ...(range ? { range } : {})
        },
        body: file ? body : body ? JSON.stringify(body) : undefined,
        signal: t.signal
      });
    };
    const read = async (cookie: string, path: string, body?: object) => {
      const response = await request(cookie, path, body);
      const parsed = (await response.json()) as {
        id: string;
        src: string;
        items: { creator: string; title: string; likes: number; rating: number }[];
        notes: { id: string }[];
        flags: { id: string }[];
      };
      assert.equal(response.status, 200, path + " " + JSON.stringify(parsed));
      return parsed;
    };
    const draft = {
      kind: "video",
      title: "Midnight ferry",
      credits: "A Bongo production",
      description: "Racing through the bay",
      rights: true
    };
    const clip = await readFile("arcade/public/shorts/1.mp4");
    let video = "";
    await t.test("only verified public creators can upload and a file cannot be replaced", async () => {
      assert.equal((await request(anon, "draft", draft)).status, 403);
      assert.equal((await request(alice, "draft", { ...draft, rights: false })).status, 400);
      video = (await read(alice, "draft", draft)).id;
      assert.equal((await request(bob, "asset/" + video, clip)).status, 404);
      assert.equal((await request(alice, "submit/" + video, {})).status, 409);
      assert.equal((await request(alice, "asset/" + video, Buffer.from("<html>"))).status, 415);
      await read(alice, "asset/" + video, clip);
      assert.equal((await request(alice, "asset/" + video, clip)).status, 409);
      assert.equal((await request(mod, "asset/" + video)).status, 404);
      await read(alice, "submit/" + video, {});
      assert.equal((await read(anon, "feed")).items.length, 0);
      assert.equal((await request(anon, "asset/" + video)).status, 404);
      assert.equal((await request(alice, "review/" + video, { verdict: "publish" })).status, 403);
      assert.equal((await request(bob, "feed?tab=review")).status, 403);
      assert.equal((await read(mod, "feed?tab=review")).items[0].title, draft.title);
      await read(mod, "review/" + video, { verdict: "publish" });
    });
    await t.test("guest search, playback and seeking honor access and range boundaries", async () => {
      const feed = await read(anon, "feed?kind=video&q=FERRY");
      assert.equal(feed.items[0].creator, "handle0");
      assert.ok(!JSON.stringify(feed).includes(creator));
      assert.ok(!("file_key" in feed.items[0]));
      const bytes = await request(anon, "asset/" + video, undefined, "bytes=5-79");
      assert.equal(bytes.status, 206);
      assert.equal(bytes.headers.get("Content-Range"), "bytes 5-79/" + clip.length);
      assert.equal(bytes.headers.get("Content-Type"), "video/mp4");
      assert.deepEqual(Buffer.from(await bytes.arrayBuffer()), clip.subarray(5, 80));
      assert.equal((await request(anon, "asset/" + video, undefined, "bytes=987654321-")).status, 416);
      assert.equal((await request(anon, "comment/" + video, { text: "Nice" })).status, 403);
    });
    await t.test("rating, playlist, moderation, blocks and withdrawal", async () => {
      const feedback = (field: string, value: number) => read(bob, "feedback/" + video, { field, value });
      await feedback("stars", 5);
      await feedback("liked", 1);
      await feedback("liked", 1);
      await feedback("saved", 1);
      const item = (await read(bob, "feed?tab=saved")).items[0];
      assert.equal(item.likes, 1);
      assert.equal(item.rating, 5);
      assert.equal((await read(anon, "feed?tab=saved")).items.length, 0);
      await read(bob, "comment/" + video, { text: "The ferry wins!" });
      const details = "feed?work=" + video;
      const note = (await read(anon, details)).notes[0];
      await read(alice, "report/" + video, { reason: "Check this", comment: note.id });
      const flag = (await read(mod, details)).flags[0].id;
      await read(mod, "resolve/" + video, { flag, remove: true });
      assert.equal((await read(anon, details)).notes.length, 0);
      await seed(`INSERT INTO blocks VALUES('${creator}','${reader}')`);
      assert.equal((await read(bob, "feed")).items.length, 0);
      assert.equal((await request(bob, "asset/" + video)).status, 404);
      await read(alice, "withdraw/" + video, {});
      assert.equal((await request(anon, "asset/" + video)).status, 404);
    });
    await t.test("HTML only executes on the isolated origin with a one-use iframe ticket", async () => {
      const id = (await read(alice, "draft", { ...draft, kind: "game" })).id;
      await read(alice, "asset/" + id, Buffer.from("<!doctype html><title>Test</title><p>Ready</p>"));
      await read(alice, "submit/" + id, {});
      assert.equal((await request(anon, "launch/" + id, {})).status, 404);
      const play = async (url: string) =>
        fetch(url, { headers: { "Sec-Fetch-Dest": "iframe" }, signal: t.signal });
      const { src } = await read(mod, "launch/" + id, {});
      assert.equal(new URL(src).origin, gameOrigin);
      assert.equal((await fetch(src)).status, 404);
      const response = await play(src);
      assert.equal(response.status, 200);
      const policy = response.headers.get("Content-Security-Policy")!;
      assert.ok(policy.includes("sandbox allow-scripts") && !policy.includes("allow-same-origin"));
      assert.ok(policy.includes("frame-ancestors " + origin));
      assert.equal((await play(src)).status, 404);
      await read(mod, "review/" + id, { verdict: "publish" });
      assert.equal((await request(anon, "asset/" + id)).status, 404);
      const ticket = await read(anon, "launch/" + id, {});
      await read(alice, "withdraw/" + id, {});
      assert.equal((await play(ticket.src)).status, 404);
    });
  }
);
