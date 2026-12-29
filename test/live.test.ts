import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { on, once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { RoomView } from "../shared/arcade.ts";

async function startWorker(t: TestContext, localMail = false) {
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
  child = run(
    "dev",
    "--ip",
    "127.0.0.1",
    "--port",
    "0",
    "--inspector-port",
    "0",
    "--log-level",
    "error",
    ...(localMail ? ["--var", "LOCAL_MAIL:1"] : [])
  );
  const [message] = await Promise.race([
    once(child, "message", { signal: t.signal }),
    once(child, "exit").then(([code]) => assert.fail("Wrangler exited with " + code))
  ]);
  const { event, ip, port } = JSON.parse(message);
  assert.equal(event, "DEV_SERVER_READY");
  assert.equal(ip, "127.0.0.1");
  const origin = `http://${ip}:${port}`;
  assert.equal((await fetch(origin + "/api/health", { signal: t.signal })).status, 200);
  return {
    origin,
    async expireLinks() {
      const [code] = await once(
        run("d1", "execute", "DB", "--command", "UPDATE login_links SET expires_at=unixepoch()-1"),
        "exit",
        { signal: t.signal }
      );
      assert.equal(code, 0);
    }
  };
}

test("Arcade against local D1 and Durable Objects", { timeout: 90_000 }, async (t) => {
  const sockets: WebSocket[] = [];
  t.after(() => sockets.forEach((socket) => socket.close()));
  const { origin } = await startWorker(t);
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
  await t.test("without local mail or production configuration, no sign-in link is generated", async () => {
    const response = await request(x, "/auth/request", { email: "player@example.invalid" });
    assert.equal(response.status, 503);
    assert.ok(!("previewUrl" in ((await response.json()) as object)));
  });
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

type Account = {
  playerId: string;
  email?: string;
  name: string;
  profile: unknown;
  hasWallpaper: boolean;
  hasSong: boolean;
  saves: Record<string, unknown>;
  rooms: { id: string; mode: string }[];
};

test("Account recovery against local D1, Durable Objects and R2", { timeout: 90_000 }, async (t) => {
  const { origin, expireLinks } = await startWorker(t, true);
  const base = origin + "/api/arcade/";
  const request = (cookie: string, path: string, body?: object, site = origin) =>
    fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { cookie, origin: site, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: t.signal
    });
  const file = (cookie: string, slot: string, method = "GET", body?: Buffer, site = origin) =>
    fetch(base + "media/" + slot, {
      method,
      headers: { cookie, origin: site, "X-File-Name": encodeURIComponent("profile pic 🌈.png") },
      body,
      signal: t.signal
    });
  async function read<T = Account>(response: Response) {
    assert.equal(response.status, 200);
    return (await response.json()) as T;
  }
  function cookieOf(response: Response) {
    const value = response.headers.get("Set-Cookie");
    assert.ok(value);
    assert.match(value, /HttpOnly/i);
    assert.match(value, /SameSite=Lax/i);
    return value.split(";")[0];
  }
  async function guest() {
    const res = await request("", "guest", {});
    return { cookie: cookieOf(res), account: await read(res) };
  }
  const restore = async (cookie: string) => read(await request(cookie, "guest", {}));
  async function link(cookie: string, email: string) {
    const { previewUrl } = await read<{ previewUrl: string }>(
      await request(cookie, "auth/request", { email })
    );
    const url = new URL(previewUrl);
    assert.equal(url.origin, origin);
    assert.equal(url.pathname, "/");
    assert.equal(url.search, "");
    assert.match(url.hash, /^#login=[0-9a-f]{64}$/);
    return url.hash.slice("#login=".length);
  }
  const profile = {
    name: "Cat Boss",
    bio: "Arcade night!",
    theme: 1,
    accent: "#d9A0Fe",
    top8: [8, 9, 1, 2, 3, 4, 6, 5],
    favorites: ["snake", "chess"],
    notes: ["Save a seat"],
    follows: [0, 2]
  };
  const progress = { score: 20, level: 2, moves: [0, 2, 1] };
  const email = "bongo@example.invalid";
  const { cookie: first, account: guestAccount } = await guest();
  const { cookie: other } = await guest();

  await t.test("profile, game data and media are scoped to the current player", async () => {
    assert.equal(guestAccount.email, undefined);
    assert.deepEqual(guestAccount.saves, {});
    assert.equal(guestAccount.profile, null);
    assert.equal((await request("", "profile", { profile })).status, 401);
    assert.equal((await request(first, "profile", { profile }, "https://foreign.invalid")).status, 403);
    for (const invalid of [
      { email },
      { name: "   " },
      { theme: 3 },
      { top8: Array(8).fill(0) },
      { favorites: ["fake"] },
      { follows: [0, 1, 3] },
      { notes: ["a".repeat(181)] },
      { accent: "url(unsafe)" }
    ]) {
      assert.equal((await request(first, "profile", { profile: invalid })).status, 400);
    }
    assert.equal((await request(first, "saves/snake", { data: "🌈".repeat(8192) })).status, 413);
    assert.equal((await request(first, "saves/missing", { data: 1 })).status, 404);
    assert.equal((await request(first, "saves/snake", {})).status, 400);
    assert.equal((await request(first, "profile", { profile })).status, 200);
    assert.equal((await request(first, "saves/snake", { data: progress })).status, 200);
    assert.deepEqual((await restore(first)).saves, { snake: progress });
    assert.deepEqual((await restore(other)).saves, {});
    assert.equal((await restore(other)).profile, null);
    assert.equal((await file(first, "wallpaper")).status, 401);
  });
  const room = await read<RoomView>(await request(first, "rooms", { mode: "solo" }));
  const path = "rooms/" + room.id;
  const before = await read<RoomView>(
    await request(first, path + "/move", { version: room.version, cell: 4 })
  );

  await t.test("links expire and requests reject invalid input, foreign origins and browsers", async () => {
    assert.equal((await request(first, "auth/request", { email: "not an email" })).status, 400);
    assert.equal((await request(first, "auth/request", { email }, "https://foreign.invalid")).status, 403);
    const expired = await link(first, "expired@example.invalid");
    await expireLinks();
    assert.equal((await request(first, "auth/verify", { token: expired })).status, 400);
    const old = await link(first, "first@example.invalid");
    const fresh = await link(first, "second@example.invalid");
    assert.equal((await request(first, "auth/verify", { token: old })).status, 400);
    assert.equal((await request(other, "auth/verify", { token: fresh })).status, 400);
    assert.equal(
      (await request(first, "auth/verify", { token: fresh }, "https://foreign.invalid")).status,
      403
    );
    assert.equal((await request(first, "auth/verify")).status, 405);
  });

  const token = await link(first, email.toUpperCase());
  const attempts = await Promise.all([
    request(first, "auth/verify", { token }),
    request(first, "auth/verify", { token })
  ]);
  assert.equal(attempts.filter((r) => r.ok).length, 1);
  assert.ok(attempts.some((r) => r.status === 400 || r.status === 401));
  const result = attempts.find((r) => r.ok)!;
  const signed = cookieOf(result);
  const account = await read(result);
  await t.test(
    "a single verified link claims a guest and rotates the session without losing progress",
    async () => {
      assert.notEqual(first, signed);
      assert.equal(account.playerId, guestAccount.playerId);
      assert.equal(account.email, email);
      assert.equal(account.name, profile.name);
      assert.deepEqual(account.profile, profile);
      assert.deepEqual(account.saves, { snake: progress });
      assert.deepEqual(account.rooms, [{ id: room.id, mode: "solo" }]);
      assert.deepEqual(await read<RoomView>(await request(signed, path)), before);
      assert.equal((await request(first, path)).status, 401);
      assert.equal((await request(first, "auth/verify", { token })).status, 401);
      assert.equal((await request(signed, "auth/verify", { token })).status, 400);
    }
  );

  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64"
  );
  await t.test("private R2 media supports bounded uploads, download and deletion", async () => {
    assert.equal((await file(signed, "wallpaper", "PUT", png, "https://foreign.invalid")).status, 403);
    assert.equal((await file(signed, "wallpaper", "PUT", Buffer.from("<svg/>"))).status, 415);
    assert.equal((await file(signed, "song", "PUT", png)).status, 415);
    assert.equal((await file(signed, "wallpaper", "PUT", Buffer.alloc(8 * 1024 * 1024 + 1))).status, 413);
    assert.equal((await file(signed, "wallpaper", "PUT", png)).status, 200);
    const image = await file(signed, "wallpaper");
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("Content-Type"), "image/png");
    assert.equal(decodeURIComponent(image.headers.get("X-File-Name")!), "profile pic 🌈.png");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    assert.equal((await file(signed, "song", "PUT", Buffer.from("RIFF0000WAVE"))).status, 200);
    assert.equal((await restore(signed)).hasSong, true);
    assert.equal((await file(signed, "song", "DELETE")).status, 200);
    assert.equal((await file(signed, "song")).status, 404);
    assert.equal((await restore(signed)).hasSong, false);
  });

  await t.test("other accounts have separate media, saves and rooms", async () => {
    const token = await link(other, "secondplayer@example.invalid");
    const response = await request(other, "auth/verify", { token });
    const cookie = cookieOf(response);
    const peer = await read(response);
    assert.notEqual(peer.playerId, account.playerId);
    const stale = await fetch(base + "saves/snake", {
      method: "POST",
      headers: { cookie, origin, "Content-Type": "application/json", "X-NGG-Player": account.playerId },
      body: JSON.stringify({ data: progress }),
      signal: t.signal
    });
    assert.equal(stale.status, 409);
    const switched = await fetch(base + "media/wallpaper", {
      headers: { cookie: signed, "X-NGG-Player": peer.playerId },
      signal: t.signal
    });
    assert.equal(switched.status, 409);
    assert.deepEqual(peer.saves, {});
    assert.deepEqual(peer.rooms, []);
    assert.equal((await file(cookie, "wallpaper")).status, 404);
    assert.equal((await request(cookie, path)).status, 403);
    assert.equal(
      (await request(cookie, "saves/snake", { playerId: account.playerId, data: null })).status,
      200
    );
    assert.deepEqual((await restore(signed)).saves, { snake: progress });
  });
  await t.test(
    "logout revokes one cookie and the same address restores progress on another device",
    async () => {
      const out = await request(signed, "auth/logout", {});
      assert.equal(out.status, 200);
      assert.match(out.headers.get("Set-Cookie")!, /Max-Age=0/);
      assert.equal((await file(signed, "wallpaper")).status, 401);
      assert.equal((await request(signed, "profile", { profile })).status, 401);
      const { cookie: newDevice } = await guest();
      await request(newDevice, "saves/snake", { data: { score: 0 } });
      const token = await link(newDevice, email);
      const response = await request(newDevice, "auth/verify", { token });
      const restored = await read(response);
      assert.deepEqual(restored, { ...account, hasWallpaper: true });
      const cookie = cookieOf(response);
      assert.deepEqual(await read<RoomView>(await request(cookie, path)), before);
      assert.equal((await file(cookie, "wallpaper", "DELETE")).status, 200);
      assert.equal((await request(cookie, "saves/snake", { data: null })).status, 200);
      assert.deepEqual((await restore(cookie)).saves, {});
    }
  );
  await t.test("mail requests are rate limited per address", async () => {
    const { cookie } = await guest();
    const email = "limit@example.invalid";
    for (let i = 0; i < 3; i++) await link(cookie, email);
    assert.equal((await request(cookie, "auth/request", { email })).status, 429);
  });
});
