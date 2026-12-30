import { test } from "node:test";
import { fork } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

test(
  "Public match to badge, cup, purchase, sponsored completion and review",
  { timeout: 150_000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "ngg-prize-"));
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
    const tokens = [0, 1, 2, 3, 4].map(() => randomBytes(32).toString("hex"));
    const rows = tokens
      .map(
        (token, i) =>
          `INSERT INTO players(id,email) VALUES ('user${i}',${i === 4 ? "NULL" : "'p" + i + "@ngg.invalid'"}); INSERT INTO sessions VALUES('${createHash("sha256").update(token).digest("hex")}','user${i}',unixepoch()+1000);${i < 4 ? "INSERT INTO handles(player_id,handle,visible) VALUES ('user" + i + "','player" + i + "',1);" : ""}`
      )
      .join("");
    child = local("d1", "execute", "DB", "--command", rows);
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
      "MODERATOR_IDS:user0",
      "--var",
      "FINANCE_IDS:user2",
      "--var",
      "CAMPAIGN_BUDGET_CENTS:15"
    );
    const [msg] = await Promise.race([
      once(child, "message", { signal: t.signal }),
      once(child, "exit").then(() => assert.fail("Worker failed to boot"))
    ]);
    const origin = "http://127.0.0.1:" + JSON.parse(msg).port;
    const api = async (i: number, route: string, body?: object, status = 200) => {
      const path = route.includes("/") ? route : "rewards/" + route;
      const res = await fetch(origin + "/api/arcade/" + path, {
        headers: { Origin: origin, Cookie: "ngg_guest=" + tokens[i], "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
        signal: t.signal
      });
      const data = (await res.json()) as Record<string, any>;
      assert.equal(res.status, status, path + " " + JSON.stringify(data));
      return data;
    };
    const guest = await api(4, "hub");
    assert.equal(guest.balance, 0);
    assert.equal(guest.billing, "off");
    await api(4, "enter", {}, 403);
    await api(0, "checkout", { pack: 100 }, 503);
    await api(0, "stripe/events", {}, 404);
    await api(0, "enter", {});
    await api(1, "enter", {});
    await api(0, "claim", { badge: "first" }, 409);
    await api(0, "buy", { sku: "bongo" }, 409);
    await api(0, "equip", { sku: "bongo" }, 409);
    const campaign = {
      sponsor: "Test only",
      label: "Play a round",
      creator: "player3",
      slots: 1,
      award: 20,
      fee: 15
    };
    await api(0, "sponsor", campaign, 403);
    await api(2, "sponsor", campaign);
    await api(2, "sponsor", campaign, 400);
    const offer = (await api(0, "hub")).offers[0].id;
    await api(0, "opt-in", { offer });
    await api(0, "complete", { offer }, 409);
    await new Promise((r) => setTimeout(r, 1050));
    let view = await api(0, "play/rooms", { game: "tic-tac-toe", mode: "public" });
    const path = "play/rooms/" + view.id;
    view = await api(1, path + "/join", {});
    for (const [seat, cell] of [
      [0, 0],
      [1, 3],
      [0, 1],
      [1, 4],
      [0, 2]
    ])
      view = await api(seat, path + "/move", { version: view.version, move: "place-" + cell });
    assert.equal(view.status, "finished");
    const scores = await api(0, "hub");
    assert.equal(scores.cup[0].handle, "player0");
    assert.equal(scores.monthly[0].points, 3);
    assert.equal(scores.stats.wins, 1);
    await Promise.all([api(0, "claim", { badge: "first" }), api(0, "claim", { badge: "first" })]);
    assert.equal((await api(0, "hub")).balance, 25);
    await api(0, "buy", { sku: "bongo" });
    await api(0, "buy", { sku: "bongo" }, 409);
    await api(0, "equip", { sku: "bongo" });
    assert.equal((await api(0, "hub")).owned[0].equipped, 1);
    await api(0, "complete", { offer });
    await api(0, "complete", { offer }, 409);
    await api(1, "opt-in", { offer }, 409);
    assert.equal((await api(0, "hub")).balance, 20);
    const source = (await api(2, "hub")).reviews[0].source;
    await api(3, "review", { source, action: "approve" }, 403);
    await api(2, "review", { source, action: "approve" });
    await api(2, "review", { source, action: "transfer" }, 503);
    const creator = await api(3, "hub");
    assert.deepEqual(creator.earnings, [{ status: "approved", cents: 15 }]);
    assert.equal(creator.balance, 0);
    assert.deepEqual(creator.reviews, []);
  }
);
