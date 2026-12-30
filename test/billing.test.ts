import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test, type TestContext } from "node:test";
import Stripe from "stripe";
import { packs } from "../shared/perks.ts";

// Use the real webhook handler, Stripe's signature implementation and the release's
// SQLite triggers, without starting a server, consuming account credentials or calling Stripe.
const { paymentEvent, review, billing } = (await import(
  new URL("../worker/payments.ts", import.meta.url).href
)) as {
  billing(env: ReturnType<typeof fixture>["env"]): string;
  review(
    env: ReturnType<typeof fixture>["env"],
    reviewer: string,
    data: Record<string, unknown>
  ): Promise<Response>;
  paymentEvent(req: Request, env: ReturnType<typeof fixture>["env"]): Promise<Response>;
};

const pack = packs[0];
const paid = {
  id: "cs_test_order1",
  mode: "payment",
  metadata: { ngg_order: "order1" },
  client_reference_id: "order1",
  payment_intent: "pi_fixture",
  payment_status: "paid",
  currency: "usd",
  amount_total: pack.cents
};
const checkout = "checkout.session.completed";
const dispute = {
  id: "dp_hold",
  payment_intent: paid.payment_intent,
  amount: pack.cents,
  currency: "usd",
  status: "needs_response"
};
const refund = {
  currency: "usd",
  payment_intent: paid.payment_intent,
  amount: pack.cents,
  amount_refunded: pack.cents,
  refunded: true
};

function fixture(t: TestContext, transport?: typeof fetch) {
  const calls = t.mock.method(
    globalThis,
    "fetch",
    transport ?? (() => assert.fail("Billing fixtures must stay offline."))
  );
  const db = new DatabaseSync(":memory:");
  t.after(() => {
    db.close();
    if (!transport) assert.equal(calls.mock.callCount(), 0);
  });
  for (const migration of ["0001_guests", "0002_accounts", "0006_rewards"]) {
    db.exec(readFileSync(new URL("../migrations/" + migration + ".sql", import.meta.url), "utf8"));
  }
  db.exec("INSERT INTO billing_scope(singleton,mode) VALUES(1,'test')");
  db.exec("INSERT INTO players(id) VALUES('buyer'),('creator'),('other')");
  db.prepare("INSERT INTO orders(id,player_id,cents,quantity,checkout,mode) VALUES(?,?,?,?,?,'test')").run(
    paid.client_reference_id,
    "buyer",
    pack.cents,
    pack.quantity,
    paid.id
  );
  const secret = "whsec_" + randomBytes(24).toString("hex");
  // Only the D1 methods used by paymentEvent are adapted to Node's in-memory SQLite.
  const env = {
    PAYMENTS_MODE: "test",
    AUTH_ORIGIN: "https://arcade.example.invalid",
    STRIPE_CONNECT_DESTINATIONS: JSON.stringify({ creator: "acct_fixture" }),
    STRIPE_SECRET: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: secret,
    DB: {
      prepare(sql: string) {
        const stmt = db.prepare(sql);
        const bind = (...values: SQLInputValue[]) => ({
          run: () => ({ meta: stmt.run(...values) }),
          first: (key?: string) => {
            const row = stmt.get(...values);
            return (key ? row?.[key] : row) ?? null;
          }
        });
        return { ...bind(), bind };
      },
      batch(stmts: { run: () => unknown }[]) {
        db.exec("BEGIN");
        try {
          const rows = stmts.map((s) => s.run());
          db.exec("COMMIT");
          return rows;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      }
    }
  };
  const ledger = () =>
    db
      .prepare("SELECT reference,delta FROM coins WHERE player_id='buyer' ORDER BY rowid")
      .all()
      .map((r) => [r.reference, r.delta]);
  const send = async (
    type: string,
    object: object,
    params: {
      secret?: string;
      timestamp?: number;
      created?: number;
      live?: boolean;
      event?: string;
      origin?: string;
    } = {}
  ) => {
    const payload = JSON.stringify({
      type,
      object: "event",
      id: params.event ?? "evt_fixture",
      livemode: params.live ?? false,
      created: params.created ?? 1000,
      data: { object }
    });
    const sig = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: params.secret ?? secret,
      timestamp: params.timestamp ?? Math.floor(Date.now() / 1000)
    });
    const req = new Request((params.origin ?? env.AUTH_ORIGIN) + "/api/arcade/stripe/events", {
      method: "POST",
      headers: { "Stripe-Signature": sig, "Content-Type": "application/json" },
      body: payload
    });
    return (await paymentEvent(req, env)).status;
  };
  return { db, env, ledger, send };
}

test("Stripe rejects incorrectly signed, expired, cross-mode and wrong-origin events", async (t) => {
  const { send, ledger } = fixture(t);
  assert.equal(await send(checkout, paid, { secret: "whsec_different" }), 400);
  assert.equal(await send(checkout, paid, { timestamp: Math.floor(Date.now() / 1000) - 602 }), 400);
  assert.equal(await send(checkout, paid, { live: true }), 400);
  assert.equal(await send(checkout, paid, { origin: "https://other.example.invalid" }), 404);
  assert.deepEqual(ledger(), []);
});

test("Only the exact stored paid checkout may fund a wallet", async (t) => {
  const { send, db, ledger } = fixture(t);
  assert.equal(await send(checkout, { ...paid, id: "cs_test_another_checkout" }), 409);
  assert.equal(await send(checkout, { ...paid, client_reference_id: "different" }), 400);
  assert.equal(await send(checkout, { ...paid, currency: "eur" }), 400);
  assert.equal(await send(checkout, { ...paid, amount_total: pack.cents - 1 }), 409);
  assert.equal(await send(checkout, { ...paid, payment_status: "unpaid" }), 200);
  assert.deepEqual(ledger(), []);
  assert.equal(db.prepare("SELECT paid FROM orders").get()?.paid, null);
});

test("Repeated paid notifications credit once, a subsequent refund reverses once", async (t) => {
  const { send, ledger, db } = fixture(t);
  assert.equal(await send(checkout, paid), 200);
  assert.equal(await send(checkout, paid), 200);
  assert.equal(await send("checkout.session.async_payment_succeeded", paid, { event: "evt_late" }), 200);
  assert.deepEqual(ledger(), [["order:order1:1", pack.quantity]]);
  assert.equal(await send("charge.refunded", refund, { event: "evt_refund" }), 200);
  assert.equal(await send("charge.refunded", refund, { event: "evt_refund" }), 200);
  assert.equal(await send(checkout, paid), 200);
  assert.deepEqual(ledger(), [
    ["order:order1:1", pack.quantity],
    ["order:order1:2", -pack.quantity]
  ]);
  assert.equal(db.prepare("SELECT count(*) n FROM charge_holds").get()?.n, 1);
  assert.equal(db.prepare("SELECT sum(delta) balance FROM coins").get()?.balance, 0);
});

test("A refund or dispute delivered ahead of checkout prevents a late credit", async (t) => {
  const { send, ledger, db } = fixture(t);
  assert.equal(await send("charge.refunded", refund, { event: "evt_first" }), 200);
  assert.equal(await send(checkout, paid), 200);
  assert.deepEqual(ledger(), []);
  assert.equal(db.prepare("SELECT credited FROM orders").get()?.credited, 0);
  db.prepare("INSERT INTO orders(id,player_id,cents,quantity,checkout,mode) VALUES(?,?,?,?,?,'test')").run(
    "order2",
    "other",
    pack.cents,
    pack.quantity,
    "cs_test_order2"
  );
  assert.equal(
    await send(
      "charge.dispute.created",
      { ...dispute, payment_intent: "pi_disputed" },
      { event: "evt_disputed" }
    ),
    200
  );
  assert.equal(
    await send(checkout, {
      ...paid,
      id: "cs_test_order2",
      metadata: { ngg_order: "order2" },
      client_reference_id: "order2",
      payment_intent: "pi_disputed"
    }),
    200
  );
  assert.equal(db.prepare("SELECT count(*) n FROM coins").get()?.n, 0);
});

function seedReward(db: DatabaseSync) {
  db.exec(`INSERT INTO results(room,game,p1,p2,winner) VALUES('room1','chess','buyer','other','buyer');
 INSERT INTO offers(id,sponsor,label,creator,coins,fee_cents,slots,expires) VALUES('offer1','fixture','game','creator',10,25,1,unixepoch()+600);
 INSERT INTO entries(offer,player_id) VALUES('offer1','buyer');
 INSERT INTO completions(id,offer,player_id,room) VALUES('reward1','offer1','buyer','room1');
 UPDATE earnings SET status='approved' WHERE source='reward1';`);
}
test("Transfer callbacks match the reviewed amount and destination, and a reversal stays final", async (t) => {
  const { send, db } = fixture(t);
  seedReward(db);
  db.exec(`UPDATE earnings SET status='sending',destination='acct_fixture' WHERE source='reward1';
 INSERT INTO payment_attempts(source,attempt,mode,destination,cents) VALUES('reward1','first','test','acct_fixture',25);`);
  const status = () => db.prepare("SELECT status FROM earnings WHERE source='reward1'").get()?.status;
  const transfer = {
    id: "tr_fixture",
    currency: "usd",
    destination: "acct_fixture",
    amount: 25,
    amount_reversed: 0,
    livemode: false,
    metadata: { ngg_source: "reward1", ngg_attempt: "first" }
  };
  assert.equal(await send("transfer.created", { ...transfer, destination: "acct_different" }), 200);
  assert.equal(await send("transfer.created", { ...transfer, amount: 1 }), 200);
  assert.equal(status(), "sending");
  assert.equal(await send("transfer.created", transfer), 200);
  assert.equal(status(), "paid");
  assert.equal(
    await send("transfer.reversed", { ...transfer, amount_reversed: 25 }, { event: "evt_reversal" }),
    200
  );
  assert.equal(await send("transfer.created", transfer), 200);
  assert.equal(status(), "reversed");
});

test("Cumulative partial refunds and dispute decisions reconcile the remaining coins", async (t) => {
  const { send, db, ledger } = fixture(t);
  const balance = () => db.prepare("SELECT credited FROM orders").get()?.credited;
  const partial = (cents: number) =>
    send(
      "charge.refunded",
      { ...refund, refunded: false, amount_refunded: cents },
      { event: "evt_partial" + cents }
    );
  const remaining = (cents: number) => Math.floor((pack.quantity * (pack.cents - cents)) / pack.cents);
  assert.equal(await partial(20), 200);
  assert.equal(await send(checkout, paid), 200);
  assert.equal(balance(), remaining(20));
  await partial(50);
  await partial(20);
  await partial(50);
  assert.equal(balance(), remaining(50));
  assert.equal(ledger().length, 2);
  await send("charge.dispute.created", dispute);
  assert.equal(balance(), 0);
  await partial(65);
  assert.equal(balance(), 0);
  await send("charge.dispute.closed", { ...dispute, status: "won" });
  await send("charge.dispute.created", dispute);
  await send("charge.dispute.closed", { ...dispute, status: "won" });
  assert.equal(balance(), remaining(65));
  assert.equal(ledger().length, 4);
  await send("charge.refunded", refund);
  assert.equal(balance(), 0);
  assert.equal(db.prepare("SELECT sum(delta) n FROM coins").get()?.n, 0);
});

test("Closed disputes arriving before creation are final, independent holds stack only up to the order total", async (t) => {
  const { send, db, ledger } = fixture(t);
  const lost = { ...dispute, id: "dp_loss", amount: 40 };
  await send("charge.dispute.closed", { ...dispute, status: "won" });
  await send("charge.dispute.closed", { ...lost, status: "lost" });
  await send("charge.dispute.created", dispute);
  await send("charge.dispute.created", lost);
  await send(checkout, paid);
  const due = Math.floor((pack.quantity * (pack.cents - 40)) / pack.cents);
  assert.deepEqual(ledger(), [["order:order1:1", due]]);
  await send("charge.dispute.created", { ...dispute, id: "dp_extra" });
  assert.equal(db.prepare("SELECT sum(delta) n FROM coins").get()?.n, 0);
  await send("charge.dispute.closed", { ...dispute, id: "dp_extra", status: "won" });
  assert.equal(db.prepare("SELECT sum(delta) n FROM coins").get()?.n, due);
});

test("A test database cannot issue production credits after a configuration change", async (t) => {
  const { env, send, ledger } = fixture(t);
  assert.equal(billing({ ...env, PAYMENTS_MODE: "off" }), "off");
  assert.equal(billing({ ...env, AUTH_ORIGIN: "https://ngg.gg" }), "off");
  assert.equal(billing({ ...env, PAYMENTS_MODE: "live" }), "off");
  Object.assign(env, {
    PAYMENTS_MODE: "live",
    STRIPE_SECRET: "sk_live_" + "fixture",
    AUTH_ORIGIN: "https://ngg.gg"
  });
  assert.equal(await send(checkout, paid, { live: true }), 503);
  assert.deepEqual(ledger(), []);
});

const transferBody = (attempt: string) => ({
  id: "tr_fixture",
  currency: "usd",
  destination: "acct_fixture",
  amount: 25,
  amount_reversed: 0,
  livemode: false,
  metadata: { ngg_source: "reward1", ngg_attempt: attempt }
});
const state = (db: DatabaseSync) =>
  db.prepare("SELECT status FROM earnings WHERE source='reward1'").get()?.status;

test("Definitive request rejection releases the reservation for a corrected transfer", async (t) => {
  let count = 0;
  const { db, env } = fixture(t, async (_url, init) => {
    count++;
    if (count === 1)
      return Response.json(
        { error: { type: "invalid_request_error", message: "Invalid destination" } },
        { status: 400 }
      );
    const params = new URLSearchParams(String(init?.body));
    return Response.json(transferBody(params.get("metadata[ngg_attempt]")!));
  });
  seedReward(db);
  const pay = () => review(env, "other", { action: "transfer", source: "reward1" });
  assert.equal((await pay()).status, 409);
  assert.equal(count, 1);
  assert.equal(state(db), "approved");
  assert.equal((await pay()).status, 200);
  assert.equal(state(db), "paid");
  assert.equal((await pay()).status, 409);
  assert.equal(count, 2);
});

test("An uncertain transfer retries only the original idempotent request within 23 hours", async (t) => {
  const keys: string[] = [];
  const { env, db } = fixture(t, async (_url, init) => {
    keys.push(new Headers(init?.headers).get("Idempotency-Key")!);
    return Response.json({ error: { type: "api_error", message: "Uncertain" } }, { status: 500 });
  });
  seedReward(db);
  const pay = () => review(env, "other", { source: "reward1", action: "transfer" });
  assert.equal((await pay()).status, 503);
  assert.equal(state(db), "sending");
  assert.equal((await pay()).status, 409);
  db.exec("UPDATE payment_attempts SET last_try=unixepoch()-120");
  assert.equal((await pay()).status, 503);
  assert.equal(keys.length, 2);
  assert.ok(keys[0]?.startsWith("ngg-transfer:"));
  assert.equal(keys[0], keys[1]);
  db.exec("UPDATE payment_attempts SET last_try=unixepoch()-120,created=unixepoch()-86400");
  assert.equal((await pay()).status, 409);
  assert.equal(keys.length, 2);
});

test("Staff reconciliation reads and verifies Stripe's transfer identity without sending funds", async (t) => {
  const methods: string[] = [];
  const { env, db } = fixture(t, async (_url, init) => {
    methods.push(init?.method || "");
    return Response.json(transferBody(methods.length === 1 ? "wrong" : "first"));
  });
  seedReward(db);
  db.exec(`UPDATE earnings SET status='sending',destination='acct_fixture' WHERE source='reward1';
 INSERT INTO payment_attempts(source,attempt,mode,destination,cents) VALUES('reward1','first','test','acct_fixture',25);`);
  const lookup = () =>
    review(env, "other", { source: "reward1", action: "reconcile", transferId: "tr_fixture" });
  assert.equal((await lookup()).status, 409);
  assert.equal(state(db), "sending");
  assert.equal((await lookup()).status, 200);
  assert.equal(state(db), "paid");
  assert.deepEqual(methods, ["GET", "GET"]);
});

test("Only a newer successful appeal releases a lost dispute", async (t) => {
  const { send, ledger } = fixture(t);
  await send("charge.dispute.closed", { ...dispute, status: "lost" }, { created: 2000 });
  await send("charge.dispute.closed", { ...dispute, status: "won" }, { created: 1200 });
  await send(checkout, paid);
  assert.deepEqual(ledger(), []);
  await send("charge.dispute.updated", { ...dispute, status: "won" }, { created: 2200 });
  await send("charge.dispute.closed", { ...dispute, status: "lost" }, { created: 2000 });
  assert.deepEqual(ledger(), [["order:order1:1", pack.quantity]]);
});

test("Review is single-use and cannot approve self or send transfers while disabled", async (t) => {
  const { env, db } = fixture(t);
  seedReward(db);
  db.exec("UPDATE earnings SET status='pending'");
  env.PAYMENTS_MODE = "off";
  const approved = { source: "reward1", action: "approve" };
  assert.equal((await review(env, "creator", approved)).status, 409);
  assert.equal((await review(env, "other", approved)).status, 200);
  assert.equal((await review(env, "other", approved)).status, 409);
  assert.equal((await review(env, "other", { source: "reward1", action: "transfer" })).status, 503);
  assert.equal(state(db), "approved");
  assert.equal(db.prepare("SELECT count(*) n FROM payment_attempts").get()?.n, 0);
});
