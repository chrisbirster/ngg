import { test } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once, on } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { gameIds } from "../shared/games.ts";
import { boardView, move, startGame } from "../worker/play-rules.ts";
import { onlineGames, type MatchView, type GameKey, type Listing } from "../shared/play.ts";

test("all live games require a legal action, a seat and turn", () => {
  assert.deepEqual(Object.keys(onlineGames).sort(), Array.from(gameIds).sort());
  for (const key of Object.keys(onlineGames) as GameKey[]) {
    const g = startGame(key);
    assert.equal(move(g, -1, "place-1"), false);
    assert.equal(move(g, 0, "invalid"), false);
    if (g.turn === -1) {
      assert.ok(move(g, 1, g.prompt || "tap", g.start + 50));
      assert.equal(g.winner, 1);
      continue;
    }
    if (g.table) {
      assert.ok(!move(g, 0, "shot-5000-120"));
      assert.ok(move(g, 0, "shot-0-95"));
      assert.equal(g.table.shots, 1);
      continue;
    }
    const options = boardView(g, 0)
      .flatMap((p) => p.cells)
      .map((c) => c.move || c.choices?.[0]?.move);
    const legal = options.find((k) => k !== undefined);
    assert.ok(legal, key);
    assert.equal(move(g, 1, legal), false);
    assert.ok(move(g, 0, legal), key);
  }
});
test("hidden information stays private, wrong answers and early reactions cannot win", () => {
  for (const key of ["colors", "dominoes", "blobs", "euchre", "hearts", "spades", "rummy"] as const) {
    const g = startGame(key);
    const p = boardView(g, 0),
      s = boardView(g, -1);
    assert.notDeepEqual(p, s);
    assert.ok(!s.flatMap((x) => x.cells).some((v) => v.move || v.choices));
    assert.ok(!s.some((x) => x.title === "Your hand"));
    if (key === "blobs") assert.ok(!s.flatMap((x) => x.cells).some((v) => v.text === "◆"));
  }
  const t = startGame("turbo");
  move(t, 0, "tap", t.start - 10);
  assert.equal(t.winner, 1);
  const u = startGame("typing");
  assert.equal(move(u, 0, u.prompt, u.start - 1), false);
  assert.ok(!move(u, 1, "not the prompt", u.start + 1));
  assert.ok(move(u, 0, u.prompt, u.start + 50));
});
test("Four Glow and chess finish server-side; completed rounds are immutable", () => {
  for (const [key, seq] of [
    ["four", ["place-1", "place-2", "place-1", "place-2", "place-1", "place-2", "place-1"]],
    ["chess", ["f2f3", "e7e5", "g2g4", "d8h4"]],
  ] as const) {
    const g = startGame(key);
    seq.forEach((m, i) => assert.ok(move(g, i % 2, m), m));
    assert.equal(g.winner, key === "chess" ? 1 : 0);
    assert.equal(move(g, g.turn, seq[0]), false);
  }
});
test(
  "live queue, spectator isolation, room signals, session revocation and rematches",
  { timeout: 120000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "ngg-play-"));
    const cli = (...args: string[]) =>
      fork(new URL(import.meta.resolve("wrangler")), [...args, "--local", "--persist-to", dir], {
        env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
        execArgv: [],
      });
    let child = cli("d1", "migrations", "apply", "DB", "--force");
    const sockets: WebSocket[] = [];
    t.after(async () => {
      for (const sock of sockets) sock.close();
      if (child.kill()) await once(child, "exit");
      await rm(dir, { recursive: true, force: true });
    });
    assert.equal((await once(child, "exit"))[0], 0);
    child = cli("dev", "--port", "0", "--ip", "127.0.0.1", "--inspector-port", "0", "--log-level", "error");
    const [message] = await Promise.race([
      once(child, "message", { signal: t.signal }),
      once(child, "exit").then(() => assert.fail("Worker failed")),
    ]);
    const origin = "http://127.0.0.1:" + JSON.parse(message).port,
      root = origin + "/api/arcade/",
      base = "play/rooms";
    const req = (cookie: string, path: string, data?: object) =>
      fetch(root + path, {
        method: data ? "POST" : "GET",
        signal: t.signal,
        headers: { origin, cookie, "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
    const room = async (cookie: string, path: string, data?: object) => {
      const res = await req(cookie, path, data);
      assert.ok(res.ok, res.status + " " + path + " " + (res.ok ? "" : await res.text()));
      return (await res.json()) as MatchView;
    };
    const guest = async () => {
      const res = await req("", "guest", {});
      return res.headers.get("set-cookie")!.split(";")[0];
    };
    const [first, second, third] = await Promise.all([guest(), guest(), guest()]);
    const seats = await Promise.all(
      [first, second].map((cookie) => room(cookie, base, { game: "four", mode: "quick" })),
    );
    assert.equal(seats[0].id, seats[1].id);
    const players = seats[0].you === 0 ? [first, second] : [second, first];
    const path = base + "/" + seats[0].id;
    const observer = await room(third, path);
    assert.equal(observer.you, -1);
    assert.equal(observer.status, "playing");
    const socket = new WebSocket(origin.replace("http", "ws") + "/api/arcade/" + path + "/socket", {
      headers: { origin, cookie: third },
    });
    sockets.push(socket);
    const frames = on(socket, "message", { signal: t.signal });
    const next = async () => JSON.parse((await frames.next()).value![0].data) as MatchView;
    assert.equal((await next()).you, -1);
    const body = { version: observer.version, move: "place-0" };
    assert.equal((await req(third, path + "/move", body)).status, 403);
    assert.equal((await req(players[1], path + "/move", body)).status, 409);
    const attempts = await Promise.all([0, 1].map(() => req(players[0], path + "/move", body)));
    assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
    let seen = await next();
    assert.equal(seen.version, body.version + 1);
    assert.equal(seen.turn, 1);
    assert.equal((await req(players[0], path + "/chat", { phrase: "user text" })).status, 400);
    await room(players[0], path + "/chat", { phrase: 1 });
    seen = await next();
    assert.equal(seen.chat[0].phrase, 1);
    assert.equal((await req(players[0], path + "/chat", { phrase: 1 })).status, 429);
    for (const col of [1, 0, 1, 0, 1, 0]) {
      seen = await room(players[seen.turn], path + "/move", { version: seen.version, move: "place-" + col });
    }
    assert.equal(seen.winner, 0);
    assert.deepEqual(seen.scores, [1, 0]);
    seen = await room(players[0], path + "/rematch", { version: seen.version });
    seen = await room(players[1], path + "/rematch", { version: seen.version });
    assert.equal(seen.you, 0);
    assert.equal(seen.round, 2);
    assert.deepEqual(seen.scores, [0, 1]);
    for (let i = 0; i < 8; i++) await next();
    await req(third, "auth/logout", {});
    const closed = once(socket, "close", { signal: t.signal });
    await room(players[1], path + "/move", { version: seen.version, move: "place-2" });
    assert.equal((await closed)[0].code, 1008);
    const secret = await room(first, base, { mode: "private", game: "chess" });
    const invite = base + "/" + secret.id;
    const lobby = (await (await req(second, base)).json()) as { rooms: Listing[] };
    assert.ok(!lobby.rooms.some((r) => r.id === secret.id));
    assert.equal((await room(second, invite)).you, -1);
    assert.equal((await room(second, invite + "/join", {})).you, 1);
    assert.equal((await req(await guest(), invite)).status, 404);
    const cancel = await room(second, base, { mode: "public", game: "go" });
    assert.equal((await req(second, base + "/" + cancel.id + "/close", {})).status, 200);
    assert.equal((await req(second, base + "/" + cancel.id)).status, 404);
  },
);
