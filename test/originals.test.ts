import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createOriginalClient } from "../sdk/originals.ts";

test(
  "only the opted-in original game server can record a result, until disconnected",
  { timeout: 120000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "ngg-pair-"));
    const run = (...args: string[]) =>
      fork(new URL(import.meta.resolve("wrangler")), [...args, "--local", "--persist-to", dir], {
        env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
        execArgv: [],
      });
    let child = run("d1", "migrations", "apply", "DB", "--force");
    t.after(async () => {
      if (child.kill()) await once(child, "exit");
      await rm(dir, { recursive: true, force: true });
    });
    assert.equal((await once(child, "exit", { signal: t.signal }))[0], 0);
    const token = crypto.randomUUID();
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
      "--var",
      "LOCAL_MAIL:1",
      "--var",
      "BUZZENGAN_SERVER_TOKEN:" + token,
    );
    const [message] = await Promise.race([
      once(child, "message", { signal: t.signal }),
      once(child, "exit").then(() => assert.fail("Worker unavailable")),
    ]);
    const origin = "http://127.0.0.1:" + JSON.parse(message).port;
    let cookie = "";
    const ask = (path: string, body?: object) =>
      fetch(origin + "/api/arcade/" + path, {
        method: body ? "POST" : "GET",
        headers: { cookie, origin, "Content-Type": "application/json" },
        signal: t.signal,
        body: JSON.stringify(body),
      });
    const game = "buzzengan";
    const pair = () => ask("originals/pair", { game });
    const status = async () => {
      const res = await ask("originals/status");
      assert.ok(res.ok);
      return (
        (await res.json()) as {
          game: string;
          games?: number;
          linked?: number;
          lastPlayed?: number;
          wins?: number;
        }[]
      ).find((g) => g.game === game)!;
    };
    const mint = async () => {
      const res = await pair();
      assert.ok(res.ok, "pairing returned " + res.status);
      return ((await res.json()) as { code: string }).code;
    };
    const readCookie = (res: Response) => res.headers.get("set-cookie")!.split(";")[0];
    cookie = readCookie(await ask("guest", {}));
    assert.equal((await pair()).status, 403);
    const email = await ask("auth/request", { email: "game@example.invalid" });
    const verify = new URL(((await email.json()) as { previewUrl: string }).previewUrl).hash.slice(7);
    cookie = readCookie(await ask("auth/verify", { token: verify }));
    assert.equal((await ask("originals/pair", { game: "xno" })).status, 503);
    const api = createOriginalClient(game, token, origin);
    const first = await mint(),
      code = await mint();
    await assert.rejects(api.pair(first), { status: 404 });
    await assert.rejects(createOriginalClient("xno", token, origin).pair(code), { status: 503 });
    await assert.rejects(createOriginalClient(game, crypto.randomUUID(), origin).pair(code), { status: 403 });
    const attempts = await Promise.allSettled([api.pair(code), api.pair(code)]);
    assert.equal(attempts.filter((r) => r.status === "fulfilled").length, 1);
    const link = (attempts.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<string>).value;
    assert.equal((await pair()).status, 409);
    const event = { eventId: "match-1", result: "win" as const, playedAt: Date.now() };
    await Promise.all([api.report(link, event), api.report(link, event)]);
    await assert.rejects(api.report(link, { ...event, result: "loss" }), { status: 409 });
    await assert.rejects(api.report(link, { ...event, eventId: "match-2", playedAt: 0 }), { status: 400 });
    await api.report(link, { ...event, eventId: "match-2", result: "loss", playedAt: event.playedAt - 5000 });
    const snapshot = await status();
    assert.equal(snapshot.games, 2);
    assert.equal(snapshot.wins, 1);
    assert.equal(snapshot.lastPlayed, event.playedAt);
    assert.ok(!JSON.stringify(snapshot).includes(link));
    assert.ok((await ask("originals/unlink", { game })).ok);
    await assert.rejects(api.report(link, event), { status: 404 });
    const replacement = await api.pair(await mint());
    assert.notEqual(link, replacement);
    assert.equal((await status()).games, 0);
  },
);
