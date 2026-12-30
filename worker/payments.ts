import Stripe from "stripe";
import { packs } from "../shared/perks.ts";
import type { AccountEnv } from "./accounts.ts";
import { json, error } from "./http.ts";

export function billing(env: AccountEnv) {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.AUTH_ORIGIN) return "off";
  let url: URL;
  try {
    url = new URL(env.AUTH_ORIGIN);
  } catch {
    return "off";
  }
  if (url.origin !== env.AUTH_ORIGIN) return "off";
  if (env.PAYMENTS_MODE === "test" && url.hostname !== "ngg.gg" && env.STRIPE_SECRET?.startsWith("sk_test_"))
    return "test";
  if (
    env.PAYMENTS_MODE === "live" &&
    env.AUTH_ORIGIN === "https://ngg.gg" &&
    env.STRIPE_SECRET?.startsWith("sk_live_")
  )
    return "live";
  return "off";
}
function client(env: AccountEnv) {
  return new Stripe(env.STRIPE_SECRET!, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 1,
    timeout: 8000
  });
}
const disabled = () => error("Purchases and transfers are currently disabled.", 503);
type Mode = "test" | "live";
async function isolated(db: D1Database, mode: Mode) {
  await db.prepare("INSERT OR IGNORE INTO billing_scope(singleton,mode) VALUES(1,?)").bind(mode).run();
  return (
    (await db.prepare("SELECT mode FROM billing_scope WHERE singleton=1").first<string>("mode")) === mode
  );
}
export async function checkout(req: Request, env: AccountEnv, player: string, pack: unknown) {
  const mode = billing(env);
  if (mode === "off" || new URL(req.url).origin !== env.AUTH_ORIGIN) return disabled();
  const item = packs.find((p) => p.quantity === pack);
  if (!item) return error("Choose a coin pack.", 400);
  if (!(await isolated(env.DB, mode))) return disabled();
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO orders(id,player_id,quantity,cents,mode) VALUES(?,?,?,?,?)")
    .bind(id, player, item.quantity, item.cents, mode)
    .run();
  const session = await client(env).checkout.sessions.create(
    {
      mode: "payment",
      allowed_payment_method_types: ["card"],
      client_reference_id: id,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: item.cents,
            product_data: { name: `${item.quantity} NGG cosmetic coins` }
          }
        }
      ],
      metadata: { ngg_order: id },
      success_url: env.AUTH_ORIGIN + "/shop?checkout=return",
      cancel_url: env.AUTH_ORIGIN + "/shop?checkout=cancelled"
    },
    { idempotencyKey: "ngg-order:" + id }
  );
  if (!session.url) return error("Checkout unavailable.", 503);
  await env.DB.prepare("UPDATE orders SET checkout=? WHERE id=?").bind(session.id, id).run();
  return json({ url: session.url });
}
const stripeId = (v: unknown) => (typeof v === "string" ? v : null);

// Always apply the event and adjust the ledger in the same D1 write transaction.
// Refunds and disputes may precede checkout. The checkout records a payment but
// issues only the remaining entitlement, which can be zero.
async function settle(db: D1Database, mode: Mode, intent: string, event: D1PreparedStatement) {
  const [applied] = await db.batch([
    event,
    db
      .prepare(
        `UPDATE orders SET revision=revision+1,credited=e.target
     FROM coin_entitlements e WHERE e.id=orders.id AND orders.intent=? AND orders.mode=?
     AND orders.credited<>e.target`
      )
      .bind(intent, mode)
  ]);
  return applied.meta.changes;
}

async function applyTransfer(db: D1Database, mode: Mode, transfer: Stripe.Transfer, expected?: string) {
  const source = transfer.metadata?.ngg_source,
    attempt = transfer.metadata?.ngg_attempt;
  if (
    !source ||
    !attempt ||
    (expected && expected !== source) ||
    transfer.currency !== "usd" ||
    typeof transfer.destination !== "string" ||
    transfer.livemode !== (mode === "live") ||
    !Number.isInteger(transfer.amount_reversed) ||
    transfer.amount_reversed < 0 ||
    transfer.amount_reversed > transfer.amount
  )
    return false;
  const [changed] = await db.batch([
    db
      .prepare(
        `UPDATE earnings SET status=?1,transfer=?2
      WHERE source=?3 AND destination=?4 AND cents=?5 AND (transfer IS NULL OR transfer=?2)
      AND status IN ('sending','paid','reversed') AND EXISTS (
        SELECT 1 FROM payment_attempts a WHERE a.source=?3 AND a.mode=?6 AND a.attempt=?7
          AND a.destination=?4 AND a.cents=?5 AND a.reversed_cents<=?8)`
      )
      .bind(
        transfer.amount_reversed > 0 ? "reversed" : "paid",
        transfer.id,
        source,
        transfer.destination,
        transfer.amount,
        mode,
        attempt,
        transfer.amount_reversed
      ),
    db
      .prepare(
        `UPDATE payment_attempts SET reversed_cents=max(reversed_cents,?1)
     WHERE source=?2 AND attempt=?3 AND mode=?4 AND cents=?5 AND destination=?6
       AND EXISTS(SELECT 1 FROM earnings WHERE source=?2 AND transfer=?7)`
      )
      .bind(
        transfer.amount_reversed,
        source,
        attempt,
        mode,
        transfer.amount,
        transfer.destination,
        transfer.id
      )
  ]);
  return !!changed.meta.changes;
}

export async function paymentEvent(req: Request, env: AccountEnv) {
  const mode = billing(env);
  if (req.method !== "POST" || mode === "off" || new URL(req.url).origin !== env.AUTH_ORIGIN)
    return error("Unknown endpoint.", 404);
  const sig = req.headers.get("Stripe-Signature");
  if (!sig || !req.body) return error("Unsigned event.", 400);
  const reader = req.body.getReader(),
    decoder = new TextDecoder();
  let body = "",
    size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if ((size += value.byteLength) > 512 * 1024) {
      await reader.cancel();
      return error("Event too large.", 413);
    }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  let event: Stripe.Event;
  try {
    event = await client(env).webhooks.constructEventAsync(
      body,
      sig,
      env.STRIPE_WEBHOOK_SECRET!,
      300,
      Stripe.createSubtleCryptoProvider()
    );
  } catch {
    return error("Invalid event.", 400);
  }
  if (event.livemode !== (mode === "live") || event.account) return error("Incorrect payment scope.", 400);
  const db = env.DB;
  if (!(await isolated(db, mode))) return disabled();
  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded"
  ) {
    const session = event.data.object,
      id = session.metadata?.ngg_order,
      intent = stripeId(session.payment_intent);
    if (!id || session.payment_status !== "paid") return json({ ok: true });
    if (
      !intent ||
      session.mode !== "payment" ||
      session.currency !== "usd" ||
      session.client_reference_id !== id ||
      !session.amount_total
    )
      return error("Check order.", 400);
    const changed = await settle(
      db,
      mode,
      intent,
      db
        .prepare(
          `UPDATE orders SET intent=?1,paid=coalesce(paid,unixepoch())
      WHERE id=?2 AND checkout=?3 AND cents=?4 AND mode=?5 AND (intent IS NULL OR intent=?1)
      AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.intent=?1 AND o.id<>?2)`
        )
        .bind(intent, id, session.id, session.amount_total, mode)
    );
    if (!changed) return error("Order reconciliation pending.", 409);
  } else if (event.type === "charge.refunded") {
    const charge = event.data.object,
      intent = stripeId(charge.payment_intent);
    if (
      intent &&
      charge.currency === "usd" &&
      Number.isSafeInteger(charge.amount_refunded) &&
      charge.amount_refunded > 0 &&
      charge.amount_refunded <= charge.amount
    ) {
      await settle(
        db,
        mode,
        intent,
        db
          .prepare(
            `INSERT INTO charge_holds(intent,mode,refunded,event) VALUES(?,?,?,?)
     ON CONFLICT(intent) DO UPDATE SET refunded=excluded.refunded,event=excluded.event
     WHERE excluded.refunded>charge_holds.refunded AND excluded.mode=charge_holds.mode`
          )
          .bind(intent, mode, charge.amount_refunded, event.id)
      );
    }
  } else if (
    event.type === "charge.dispute.created" ||
    event.type === "charge.dispute.closed" ||
    event.type === "charge.dispute.updated"
  ) {
    const dispute = event.data.object,
      intent = stripeId(dispute.payment_intent);
    if (
      intent &&
      dispute.id &&
      dispute.currency === "usd" &&
      Number.isSafeInteger(dispute.amount) &&
      dispute.amount > 0
    ) {
      const state = ["won", "warning_closed", "prevented"].includes(dispute.status)
        ? "won"
        : dispute.status === "lost"
          ? "lost"
          : "open";
      await settle(
        db,
        mode,
        intent,
        db
          .prepare(
            // Do not reopen a closed dispute on delayed delivery. A newer, successful
            // appeal can still release a previous loss. Equal-time closure beats creation.
            `INSERT INTO charge_disputes(dispute,intent,mode,amount,state,event,event_time) VALUES(?,?,?,?,?,?,?)
     ON CONFLICT(dispute) DO UPDATE SET state=excluded.state,amount=excluded.amount,event=excluded.event,event_time=excluded.event_time
     WHERE excluded.mode=charge_disputes.mode AND excluded.intent=charge_disputes.intent
     AND ((charge_disputes.state='open' AND (excluded.event_time>charge_disputes.event_time
          OR (excluded.event_time=charge_disputes.event_time AND excluded.state<>'open')))
       OR (charge_disputes.state='lost' AND excluded.state='won' AND excluded.event_time>charge_disputes.event_time))`
          )
          .bind(dispute.id, intent, mode, dispute.amount, state, event.id, event.created)
      );
    }
  } else if (event.type === "transfer.created" || event.type === "transfer.reversed") {
    await applyTransfer(db, mode, event.data.object);
  }
  return json({ ok: true });
}

export async function review(env: AccountEnv, reviewer: string, data: Record<string, unknown>) {
  const { source, action } = data,
    db = env.DB;
  if (typeof source !== "string" || !source || source.length > 128) return error("Missing reward.", 400);
  const conflict = () => error("Unavailable or already reviewed.", 409);
  if (action === "approve" || action === "deny") {
    const res = await db
      .prepare(
        "UPDATE earnings SET status=?,reviewer=?,reviewed_at=unixepoch() WHERE source=? AND creator<>? AND status='pending'"
      )
      .bind(action === "approve" ? "approved" : "denied", reviewer, source, reviewer)
      .run();
    return res.meta.changes ? json({ ok: true }) : conflict();
  }
  const mode = billing(env);
  if ((action !== "transfer" && action !== "reconcile") || mode === "off" || !(await isolated(db, mode)))
    return disabled();
  const row = await db
    .prepare(
      `SELECT e.creator,e.cents,e.status,e.destination,a.attempt
  FROM earnings e LEFT JOIN payment_attempts a ON a.source=e.source AND a.mode=?
  WHERE e.source=? AND e.status IN ('approved','sending') AND e.creator<>?`
    )
    .bind(mode, source, reviewer)
    .first<{
      creator: string;
      cents: number;
      status: string;
      destination: string | null;
      attempt: string | null;
    }>();
  if (!row) return conflict();
  if (action === "reconcile") {
    const id = data.transferId;
    if (
      !row.attempt ||
      row.status !== "sending" ||
      typeof id !== "string" ||
      !/^tr_[A-Za-z0-9]{1,120}$/.test(id)
    )
      return conflict();
    // Retrieval cannot send funds. The transfer must match the original frozen parameters.
    const transfer = await client(env).transfers.retrieve(id);
    if (transfer.id !== id || !(await applyTransfer(db, mode, transfer, source))) return conflict();
    return json({ ok: true });
  }
  if (!env.STRIPE_CONNECT_DESTINATIONS) return disabled();
  let destination: unknown;
  try {
    destination = JSON.parse(env.STRIPE_CONNECT_DESTINATIONS)[row.creator];
  } catch {
    return disabled();
  }
  if (typeof destination !== "string" || !/^acct_[A-Za-z0-9]+$/.test(destination))
    return error("Creator needs a verified payout account.", 409);

  const initial = row.status === "approved";
  const attempt = initial ? crypto.randomUUID() : row.attempt;
  if (!attempt) return conflict();
  if (initial) {
    const [reserved, locked] = await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO payment_attempts(source,attempt,mode,destination,cents)
       SELECT source,?,?,?,cents FROM earnings WHERE source=? AND status='approved' AND creator<>? AND cents=?`
        )
        .bind(attempt, mode, destination, source, reviewer, row.cents),
      db
        .prepare(
          `UPDATE earnings SET status='sending',destination=? WHERE source=? AND status='approved'
        AND EXISTS(SELECT 1 FROM payment_attempts WHERE source=? AND attempt=?)`
        )
        .bind(destination, source, source, attempt)
    ]);
    if (!reserved.meta.changes || !locked.meta.changes) return conflict();
  } else {
    // Never submit a new transfer after an ambiguous response. Replay only the same
    // provider idempotency key and payload, within a conservative 23-hour window.
    const retry = await db
      .prepare(
        `UPDATE payment_attempts SET last_try=unixepoch()
      WHERE source=?1 AND mode=?2 AND attempt=?3 AND destination=?4 AND cents=?5
        AND created>unixepoch()-82800 AND last_try<=unixepoch()-60
        AND EXISTS(SELECT 1 FROM earnings WHERE source=?1 AND status='sending' AND destination=?4 AND cents=?5)`
      )
      .bind(source, mode, attempt, destination, row.cents)
      .run();
    if (!retry.meta.changes)
      return error(
        "Retry the original transfer after one minute and within 23 hours. Otherwise reconcile its Stripe transfer ID.",
        409
      );
  }
  let transfer: Stripe.Transfer;
  try {
    transfer = await client(env).transfers.create(
      {
        amount: row.cents,
        currency: "usd",
        destination,
        metadata: { ngg_source: source, ngg_attempt: attempt }
      },
      { idempotencyKey: "ngg-transfer:" + attempt, maxNetworkRetries: 0 }
    );
  } catch (cause) {
    // Only an initial, definitive rejection can release the reservation. A failed
    // replay cannot prove that an earlier request did not reach the processor.
    if (initial && cause instanceof Stripe.errors.StripeInvalidRequestError && cause.statusCode === 400) {
      await db.batch([
        db
          .prepare(
            `UPDATE earnings SET status='approved',destination=NULL WHERE source=?1
         AND status='sending' AND transfer IS NULL AND EXISTS(SELECT 1 FROM payment_attempts WHERE source=?1 AND attempt=?2)`
          )
          .bind(source, attempt),
        db
          .prepare(
            `DELETE FROM payment_attempts WHERE source=?1 AND attempt=?2
         AND EXISTS(SELECT 1 FROM earnings WHERE source=?1 AND status='approved')`
          )
          .bind(source, attempt)
      ]);
      return error(
        "Stripe declined this request. Verify the destination and available balance before trying again.",
        409
      );
    }
    return error("Transfer status unknown. Check Stripe before retrying.", 503);
  }
  if (!(await applyTransfer(db, mode, transfer, source)))
    return error("Transfer requires reconciliation.", 409);
  return json({ ok: true });
}
