import { test } from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";

test(
  "Social community privacy, posts, moderation and friendships on isolated D1",
  { timeout: 120_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "ngg-social-"));
    const local = (...args: string[]) =>
      fork(new URL(import.meta.resolve("wrangler")), [...args, "--local", "--persist-to", dir], {
        execArgv: [],
        env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" }
      });
    let child = local("d1", "migrations", "apply", "DB", "--force");
    t.after(async () => {
      if (child.kill()) await once(child, "exit");
      await rm(dir, { recursive: true, force: true });
    });
    assert.equal((await once(child, "exit"))[0], 0);
    // Seed only test identities. The public endpoints always use the resulting session cookies.
    const cookies = [0, 1, 2, 3].map(() => randomBytes(32).toString("hex"));
    const rows = cookies
      .map(
        (token, i) =>
          `INSERT INTO players(id,email) VALUES ('p${i}',${i === 3 ? "NULL" : "'test" + i + "@ngg.invalid'"});INSERT INTO sessions VALUES('${createHash("sha256").update(token).digest("hex")}','p${i}',unixepoch()+1000);`
      )
      .join("");
    const art = "a".repeat(32),
      song = "b".repeat(32),
      pending = "c".repeat(32);
    const works = `INSERT INTO studio_works(id,owner,kind,title,description,credits,state,file_key,mime) VALUES
      ('${art}','p0','art','Neon','Skyline','Alice','published','studio/test-art','image/webp'),
      ('${song}','p0','music','Waves','Synth','Alice','published','studio/test-song','audio/mpeg'),
      ('${pending}','p0','music','Draft','Synth','Alice','pending','studio/test-draft','audio/ogg');`;
    child = local("d1", "execute", "DB", "--command", rows + works);
    assert.equal((await once(child, "exit"))[0], 0);
    child = local(
      "dev",
      "--port",
      "0",
      "--ip",
      "127.0.0.1",
      "--inspector-port",
      "0",
      "--log-level",
      "error",
      "--var",
      "MODERATOR_IDS:p2"
    );
    const [message] = await Promise.race([
      once(child, "message", { signal: t.signal }),
      once(child, "exit").then(() => assert.fail("Worker failed to boot"))
    ]);
    const origin = "http://127.0.0.1:" + JSON.parse(message).port;
    const call = async (who: number, path: string, body?: object, status = 200) => {
      const r = await fetch(origin + "/api/arcade/" + (path === "edit" ? "profile" : "social/" + path), {
        headers: { Origin: origin, Cookie: "ngg_guest=" + cookies[who], "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
        signal: t.signal
      });
      const data = (await r.json()) as Record<string, any>;
      assert.equal(r.status, status, path + " " + JSON.stringify(data));
      return data;
    };
    const prefs = { visible: true, presence: true, avatar: 3, guestbook: true };
    const alice = { handle: "alice" },
      bob = { handle: "bob" };
    await call(3, "settings", { ...prefs, ...alice }, 403);
    await call(0, "settings", { ...prefs, ...alice, visible: false });
    await call(3, "profile?handle=alice", undefined, 404);
    await call(1, "settings", { ...prefs, handle: "Alice" }, 409);
    await call(1, "settings", { ...prefs, ...bob });
    await call(0, "settings", { ...prefs, ...alice });
    await call(0, "edit", { profile: { bio: "Go team", favorites: ["snake"], notes: ["private note"] } });
    const intro = await call(3, "profile?handle=alice");
    assert.equal(intro.bio, "Go team");
    assert.deepEqual(intro.favorites, ["snake"]);
    assert.doesNotMatch(JSON.stringify(intro), /private note|ngg.invalid|p0|player_id/);
    assert.deepEqual(intro.features, []);
    await call(1, "feature", { slot: "backdrop", work: art }, 404);
    await call(0, "feature", { slot: "song", work: art }, 404);
    await call(0, "feature", { slot: "song", work: pending }, 404);
    await call(0, "feature", { slot: "backdrop", work: art });
    await call(0, "feature", { slot: "song", work: song });
    assert.equal((await call(0, "features")).options.length, 2);
    const publicMedia = (await call(3, "profile?handle=alice")).features;
    assert.equal(publicMedia.length, 2);
    assert.doesNotMatch(JSON.stringify(publicMedia), /studio\/test-|file_key|owner/);
    const withdrawal = await fetch(origin + "/api/arcade/studio/withdraw/" + song, {
      method: "POST",
      headers: { Origin: origin, Cookie: "ngg_guest=" + cookies[0], "Content-Type": "application/json" },
      body: "{}"
    });
    assert.equal(withdrawal.status, 200);
    assert.deepEqual((await call(3, "profile?handle=alice")).features, [
      { id: art, slot: "backdrop", title: "Neon" }
    ]);
    await call(0, "feature", { slot: "backdrop", work: null });
    assert.deepEqual((await call(3, "profile?handle=alice")).features, []);
    await call(0, "message", { ...bob, body: "nope" }, 404);
    await call(0, "request", bob);
    await call(0, "accept", bob, 404);
    await call(1, "accept", alice);
    await call(0, "follow", bob);
    await call(0, "top", { handles: ["bob"] });
    await call(0, "top", { handles: ["alice"] }, 400);
    assert.equal((await call(3, "profile?handle=alice")).top[0].handle, "bob");
    await call(0, "message", { ...bob, body: "private message", room: "a".repeat(32) });
    assert.equal((await call(1, "messages?handle=alice")).messages[0].body, "private message");
    await call(2, "messages?handle=alice", undefined, 403);
    await call(0, "note", { ...bob, body: "good game" });
    const note = (await call(3, "profile?handle=bob")).notes[0];
    await call(1, "delete", { id: note.id });
    assert.equal((await call(3, "profile?handle=bob")).notes.length, 0);
    const { id } = await call(0, "thread", {
      category: "Art",
      title: "Pixel art",
      body: "My first picture!"
    });
    await call(1, "reply", { id, body: "wow" });
    const reply = (await call(3, "thread?id=" + id)).replies[0];
    assert.equal((await call(3, "home")).threads[0].replies, 1);
    assert.ok((await call(0, "me")).unread);
    await call(0, "read", {});
    assert.equal((await call(0, "me")).unread, 0);
    await call(0, "lock", { id, locked: true });
    await call(1, "reply", { id, body: "nope" }, 404);
    await call(0, "report", { ...bob, id: reply.id, reason: "review" });
    await call(0, "reports", undefined, 403);
    const reports = (await call(2, "reports")).reports;
    assert.equal(reports.length, 1);
    await call(2, "moderate", { id: reports[0].id, verdict: "hide" });
    assert.equal((await call(3, "thread?id=" + id)).replies.length, 0);
    await call(1, "block", alice);
    await call(0, "profile?handle=bob", undefined, 404);
    await call(1, "profile?handle=alice", undefined, 404);
    await call(0, "message", { ...bob, body: "blocked" }, 404);
    assert.equal((await call(0, "me")).top.length, 0);
    assert.equal((await call(1, "home")).threads.length, 0);
    await call(1, "unblock", alice);
    assert.equal((await call(1, "friends")).friends.length, 0);
    await call(0, "report", { ...bob, reason: "review" });
    const suspect = (await call(2, "reports")).reports[0];
    await call(2, "moderate", { id: suspect.id, verdict: "suspend" });
    await call(1, "note", { ...alice, body: "blocked" }, 403);
    await call(3, "profile?handle=bob", undefined, 404);
    await call(0, "reinstate", bob, 403);
    await call(2, "reinstate", bob);
    await call(3, "profile?handle=bob");
  }
);
