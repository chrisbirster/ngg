import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { on, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RoomView } from "../shared/arcade.ts";

async function startWorker(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "ngg-arcade-"));
  const run = (...args: string[]) =>
    fork(new URL(import.meta.resolve("wrangler")), [...args, "--local", "--persist-to", dir], {
      env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
      execArgv: []
    });
  let child = run("d1", "migrations", "apply", "DB", "--force");
  t.after(async () => {
    if (child.kill()) await once(child, "exit");
    await rm(dir, { recursive: true, force: true });
  });
  const [code] = await once(child, "exit", { signal: t.signal });
  assert.equal(code, 0, "Local D1 migration failed");

  // Let Wrangler bind a free port, then read its actual address over IPC.
  child = run("dev", "--ip", "127.0.0.1", "--port", "0", "--inspector-port", "0", "--log-level", "error");
  const [message] = await Promise.race([
    once(child, "message", { signal: t.signal }),
    once(child, "exit").then(([code]) => assert.fail("Wrangler exited with " + code))
  ]);
  const { event, ip, port } = JSON.parse(message);
  assert.equal(event, "DEV_SERVER_READY");
  assert.equal(ip, "127.0.0.1");
  const origin = `http://${ip}:${port}`;
  assert.equal((await fetch(origin + "/api/health", { signal: t.signal })).status, 200);
  return origin;
}

test("Arcade against local D1 and Durable Objects", { timeout: 90_000 }, async (t) => {
  const sockets: WebSocket[] = [];
  t.after(() => sockets.forEach((socket) => socket.close()));
  const origin = await startWorker(t);
  const base = origin + "/api/arcade";
  function request(cookie: string, path: string, body?: object, site = origin) {
    return fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, origin: site, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: t.signal
    });
  }
  async function room(cookie: string, path: string, body?: object): Promise<RoomView> {
    const response = await request(cookie, path, body);
    assert.ok(response.ok, `${path} returned ${response.status}`);
    return (await response.json()) as RoomView;
  }
  async function guest() {
    const response = await request("", "/guest", {});
    assert.ok(response.ok);
    const header = response.headers.get("set-cookie");
    assert.ok(header);
    assert.match(header, /HttpOnly/i);
    const cookie = header.split(";")[0];
    const { name } = (await response.json()) as { name: string };
    assert.ok(name);
    const restored = await request(cookie, "/guest", {});
    assert.equal(((await restored.json()) as { name: string }).name, name);
    return cookie;
  }
  function connect(cookie: string, path: string, site = origin) {
    const url = base.replace("http:", "ws:") + path + "/socket";
    const socket = new WebSocket(url, { headers: { cookie, origin: site } });
    sockets.push(socket);
    return socket;
  }
  function subscribe(cookie: string, path: string) {
    const socket = connect(cookie, path);
    // Listen before the handshake resolves, since the initial state can arrive immediately.
    const frames = on(socket, "message", { close: ["close"], signal: t.signal });
    return {
      close: () => socket.close(),
      async read(): Promise<RoomView> {
        const { value, done } = await frames.next();
        assert.ok(!done, "Socket closed before expected snapshot");
        return JSON.parse(value[0].data);
      }
    };
  }

  const [x, o, visitor] = await Promise.all([guest(), guest(), guest()]);
  const created = await room(x, "/rooms", { mode: "duel" });
  const path = "/rooms/" + created.id;
  assert.equal(created.status, "waiting");
  assert.equal(created.version, 1);
  const host = subscribe(x, path);
  assert.deepEqual(await host.read(), created);
  await t.test("opening an invitation does not take a seat or expose the host", async () => {
    const preview = await request(o, path + "/entry");
    assert.equal(preview.status, 200);
    assert.equal(await preview.json(), null);
    assert.deepEqual(await room(x, path + "/entry"), created);
    const missing = await request(visitor, "/rooms/" + "0".repeat(32) + "/entry");
    assert.equal(missing.status, 404);
  });
  const joined = await room(o, path + "/join", {});
  assert.equal(joined.you, "O");
  assert.equal(joined.version, 2);
  assert.deepEqual(await host.read(), { ...joined, you: "X" });

  await t.test("membership and origin checks apply to moves and sockets", async () => {
    const foreign = "https://elsewhere.invalid";
    const move = { version: 2, cell: 0 };
    assert.equal((await request(x, "/rooms/" + "0".repeat(32))).status, 404);
    assert.equal((await request("", path)).status, 401);
    assert.equal((await request(visitor, path)).status, 403);
    assert.equal((await request(visitor, path + "/entry")).status, 409);
    assert.equal((await request(visitor, path + "/move", move)).status, 403);
    assert.equal((await request(visitor, path + "/join", {})).status, 409);
    assert.equal((await request(x, path + "/move", move, foreign)).status, 403);
    assert.equal((await request(o, path + "/move", move)).status, 409);
    for (const [cookie, site] of [
      [visitor, origin],
      [x, foreign]
    ]) {
      const socket = connect(cookie, path, site);
      const [event] = await Promise.race([
        once(socket, "error", { signal: t.signal }),
        once(socket, "open", { signal: t.signal })
      ]);
      assert.equal(event.type, "error");
    }
    assert.deepEqual(await room(o, path), joined);
  });

  await t.test("a missed move is recovered and stale moves cannot change the board", async () => {
    host.close();
    const other = subscribe(o, path);
    assert.deepEqual(await other.read(), joined);
    const move = () => request(x, path + "/move", { version: 2, cell: 0 });
    const attempts = await Promise.all([move(), move()]);
    assert.deepEqual(attempts.map((r) => r.status).sort(), [200, 409]);
    const played = (await attempts.find((r) => r.ok)!.json()) as RoomView;
    assert.equal(played.board[0], "X");
    assert.equal(played.version, 3);
    assert.deepEqual(await other.read(), { ...played, you: "O" });
    const stale = await request(o, path + "/move", { version: 2, cell: 3 });
    assert.equal(stale.status, 409);
    assert.deepEqual(await subscribe(x, path).read(), played);
  });

  await t.test("winner and score persist through a two-vote rematch", async () => {
    let state = await room(o, path);
    for (const cell of [3, 1, 4, 2]) {
      state = await room(state.turn === "X" ? x : o, path + "/move", { version: state.version, cell });
    }
    assert.equal(state.status, "finished");
    assert.equal(state.result, "X");
    assert.deepEqual(state.line, [0, 1, 2]);
    assert.equal(state.score.X, 1);
    const vote = await room(x, path + "/rematch", { version: state.version });
    assert.deepEqual(vote.rematch, ["X"]);
    const fresh = await room(o, path + "/rematch", { version: vote.version });
    assert.equal(fresh.round, 2);
    assert.equal(fresh.turn, "O");
    assert.deepEqual(fresh.board, Array(9).fill(null));
    assert.deepEqual(fresh.score, state.score);
  });

  await t.test("solo mode includes the bot reply in the same update", async () => {
    const solo = await room(x, "/rooms", { mode: "solo" });
    const played = await room(x, "/rooms/" + solo.id + "/move", { version: solo.version, cell: 4 });
    assert.equal(played.board[4], "X");
    assert.equal(played.board.filter((cell) => cell === "O").length, 1);
    assert.equal(played.turn, "X");
  });
});
