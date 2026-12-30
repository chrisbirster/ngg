import { type AccountEnv, type Session } from "./accounts.ts";
import { error, json, parseBody } from "./http.ts";
import { badges, wardrobe } from "../shared/perks.ts";
import { billing, checkout, review } from "./payments.ts";

export async function recordResult(
  db: D1Database,
  room: string,
  game: string,
  p1: string,
  p2: string,
  winner: string | null
): Promise<void> {
  // Guests can play freely but only verified members qualify for awards.
  await db
    .prepare(
      `INSERT OR IGNORE INTO results(room,game,p1,p2,winner)
    SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM players WHERE id IN (?,?) AND email IS NOT NULL)=2
    AND NOT EXISTS(SELECT 1 FROM handles WHERE player_id IN (?,?) AND suspended=1)`
    )
    .bind(room, game, p1, p2, winner, p1, p2, p1, p2)
    .run();
}

const periods = () => {
  const now = new Date(),
    monday = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - ((now.getUTCDay() + 6) % 7)
    );
  return {
    month: now.toISOString().slice(0, 7),
    start: Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1000,
    week: new Date(monday).toISOString().slice(0, 10),
    monday: monday / 1000
  };
};
async function stats(db: D1Database, id: string) {
  const row = await db
    .prepare(
      `SELECT count(*) games,coalesce(sum(winner=?1),0) wins,count(distinct game) titles,
      count(distinct CASE WHEN p1=?1 THEN p2 ELSE p1 END) opponents FROM results WHERE p1=?1 OR p2=?1`
    )
    .bind(id)
    .first<Record<string, number>>();
  if (!row) throw new Error("Missing stats");
  return { stats: row, unlocked: [row.games > 0, row.wins > 0, row.titles >= 3, row.opponents >= 5] };
}
async function hub(env: AccountEnv, user: Session, staff: boolean) {
  const db = env.DB,
    id = user.playerId,
    { month, start, week, monday } = periods();
  const league = (cup: boolean) =>
    db
      .prepare(
        `
    WITH seats AS (SELECT p1 pid,p2 opp,winner,played,room FROM results WHERE played>=?1
    UNION ALL SELECT p2,p1,winner,played,room FROM results WHERE played>=?1),
    eligible AS (SELECT *,row_number() OVER(PARTITION BY pid,opp,played/86400 ORDER BY played,room) n FROM seats
    ${
      cup
        ? `WHERE EXISTS(SELECT 1 FROM cup_entries WHERE week=?3 AND player_id=pid AND joined<=played)
          AND EXISTS(SELECT 1 FROM cup_entries WHERE week=?3 AND player_id=opp AND joined<=played)`
        : ""
    })
    SELECT handle, count(*) games, sum(CASE WHEN winner=pid THEN 3 WHEN winner IS NULL THEN 1 ELSE 0 END) points
    FROM eligible JOIN handles ON player_id=pid WHERE visible=1 AND suspended=0 AND n<=3
    AND NOT EXISTS(SELECT 1 FROM blocks WHERE (owner=?2 AND target=pid) OR (owner=pid AND target=?2))
    GROUP BY pid ORDER BY points DESC,games ASC,handle LIMIT 50`
      )
      .bind(...(cup ? [monday, id, week] : [start, id]));
  const [wallet, owned, claimed, offers, monthly, cup, entry, earnings, reviews, campaigns] = await db.batch<
    Record<string, unknown>
  >([
    db.prepare("SELECT coalesce(sum(delta),0) balance FROM coins WHERE player_id=?").bind(id),
    db.prepare("SELECT sku,equipped FROM wardrobe WHERE player_id=?").bind(id),
    db.prepare("SELECT reference FROM coins WHERE player_id=? AND reference LIKE 'badge:%'").bind(id),
    db
      .prepare(
        `SELECT o.id,sponsor,label,coins,expires,e.joined,c.earned,
      (SELECT count(*) FROM completions WHERE offer=o.id) used, slots
      FROM offers o LEFT JOIN entries e ON e.offer=o.id AND e.player_id=?1
      LEFT JOIN completions c ON c.offer=o.id AND c.player_id=?1 WHERE o.active=1 AND o.expires>unixepoch()
      AND o.creator<>?1 ORDER BY o.expires LIMIT 40`
      )
      .bind(id),
    league(false),
    league(true),
    db.prepare("SELECT 1 FROM cup_entries WHERE week=? AND player_id=?").bind(week, id),
    db.prepare("SELECT status,sum(cents) cents FROM earnings WHERE creator=? GROUP BY status").bind(id),
    db
      .prepare(
        `SELECT source,handle,cents,status,sponsor,label,earned,reviewed_at FROM earnings
     JOIN handles ON handles.player_id=earnings.creator JOIN completions c ON c.id=source JOIN offers o ON o.id=c.offer
     WHERE ?=1 AND status IN ('pending','approved','sending') ORDER BY earned LIMIT 60`
      )
      .bind(+staff),
    db
      .prepare(
        "SELECT id,label,sponsor,slots,fee_cents FROM offers WHERE ?=1 AND active=1 AND expires>unixepoch() ORDER BY expires LIMIT 60"
      )
      .bind(+staff)
  ]);
  return json({
    ...(await stats(db, id)),
    balance: wallet.results[0].balance,
    owned: owned.results,
    claimed: claimed.results.map((r) => r.reference),
    offers: offers.results,
    month,
    week,
    monthly: monthly.results,
    cup: cup.results,
    entered: !!entry.results.length,
    earnings: earnings.results,
    staff,
    reviews: reviews.results,
    campaigns: campaigns.results,
    billing: billing(env)
  });
}
export async function rewards(req: Request, env: AccountEnv, user: Session, path: string) {
  const db = env.DB,
    id = user.playerId,
    staff =
      !!user.email &&
      !!env.FINANCE_IDS?.split(",")
        .map((x) => x.trim())
        .includes(id);
  if (path === "hub" && req.method === "GET") return hub(env, user, staff);
  if (req.method !== "POST") return error("Use POST.", 405);
  if (!user.email) return error("Sign in to join events or use your wallet.", 403);
  const data = await parseBody(req, 4096);
  if (data instanceof Response) return data;
  const { sku, offer } = data;
  if (path === "enter") {
    const row = await db
      .prepare(
        "INSERT OR IGNORE INTO cup_entries(week,player_id) SELECT ?,player_id FROM handles WHERE player_id=? AND visible=1 AND suspended=0"
      )
      .bind(periods().week, id)
      .run();
    if (!row.meta.changes)
      return error("Choose a public handle first or check whether you already entered.", 409);
  } else if (path === "claim") {
    const { unlocked } = await stats(db, id);
    const i = badges.findIndex((b) => b.id === data.badge);
    if (i < 0 || !unlocked[i]) return error("Complete this achievement first.", 409);
    await db
      .prepare("INSERT OR IGNORE INTO coins(player_id,reference,delta) VALUES(?,?,?)")
      .bind(id, "badge:" + badges[i].id, badges[i].coins)
      .run();
  } else if (path === "buy" || path === "equip") {
    const item = wardrobe.find((v) => v.sku === sku);
    if (!item) return error("Unknown item.", 400);
    if (path === "buy") {
      // D1 batches serialize writes. A permanent SKU receipt prevents double spending on retry.
      const [receipt] = await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO coins(player_id,reference,delta)
         SELECT ?1,?2,-?3 WHERE (SELECT coalesce(sum(delta),0) FROM coins WHERE player_id=?1)>=?3`
          )
          .bind(id, "item:" + item.sku, item.cost),
        db
          .prepare(
            "INSERT OR IGNORE INTO wardrobe(player_id,sku) SELECT player_id,? FROM coins WHERE player_id=? AND reference=?"
          )
          .bind(item.sku, id, "item:" + item.sku)
      ]);
      if (!receipt.meta.changes) return error("Already owned or insufficient coins.", 409);
    } else {
      const [, worn] = await db.batch([
        db
          .prepare(
            "UPDATE wardrobe SET equipped=0 WHERE player_id=?1 AND EXISTS(SELECT 1 FROM wardrobe WHERE player_id=?1 AND sku=?2)"
          )
          .bind(id, item.sku),
        db.prepare("UPDATE wardrobe SET equipped=1 WHERE player_id=? AND sku=?").bind(id, item.sku)
      ]);
      if (!worn.meta.changes) return error("Unlock this item first.", 409);
    }
  } else if (path === "checkout") {
    return checkout(req, env, id, data.pack);
  } else if ((path === "opt-in" || path === "complete") && typeof offer === "string") {
    const r =
      path === "opt-in"
        ? await db
            .prepare(
              `INSERT OR IGNORE INTO entries(offer,player_id)
     SELECT id,?1 FROM offers WHERE id=?2 AND creator<>?1 AND active=1 AND expires>unixepoch()
     AND (SELECT count(*) FROM completions WHERE offer=?2)<slots`
            )
            .bind(id, offer)
            .run()
        : await db
            .prepare(
              `INSERT OR IGNORE INTO completions(id,offer,player_id,room)
      SELECT ?3,o.id,e.player_id,r.room FROM offers o JOIN entries e ON e.offer=o.id
      JOIN results r ON r.played>e.joined AND (r.p1=?1 OR r.p2=?1)
      WHERE o.id=?2 AND e.player_id=?1 AND o.creator NOT IN (r.p1,r.p2) AND active=1 AND expires>unixepoch()
      AND (SELECT count(*) FROM completions WHERE offer=?2)<slots
      AND NOT EXISTS(SELECT 1 FROM completions WHERE room=r.room AND player_id=?1)
      AND NOT EXISTS(SELECT 1 FROM completions prev JOIN results other ON prev.room=other.room
        WHERE prev.player_id=?1 AND prev.earned>unixepoch()-86400 AND
        ((other.p1=r.p1 AND other.p2=r.p2) OR (other.p1=r.p2 AND other.p2=r.p1)))
      ORDER BY r.played LIMIT 1`
            )
            .bind(id, offer, crypto.randomUUID())
            .run();
    if (!r.meta.changes)
      return error("No eligible match or this offer has already been claimed or closed.", 409);
  } else if (path === "sponsor" && staff) {
    const { sponsor, label, creator, slots, fee, award } = data;
    const limit = Number(env.CAMPAIGN_BUDGET_CENTS);
    if (!Number.isSafeInteger(limit) || limit <= 0) return error("Sponsored campaigns are disabled.", 503);
    const fits = (s: unknown): s is string => typeof s === "string" && s.trim().length >= 2 && s.length <= 55;
    const valid = (v: unknown, max: number): v is number =>
      typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max;
    if (
      !fits(sponsor) ||
      !fits(label) ||
      !fits(creator) ||
      !valid(slots, 1000) ||
      !valid(award, 100) ||
      !valid(fee, 500)
    )
      return error("Check the sponsor, creator, award and campaign limits.", 400);
    const r = await db
      .prepare(
        `INSERT INTO offers(id,sponsor,label,creator,coins,fee_cents,slots,expires)
    SELECT ?,?,?,player_id,?,?,?,unixepoch()+604800 FROM handles WHERE handle=? AND visible=1 AND suspended=0 AND player_id<>?
    AND (SELECT coalesce(sum(slots*fee_cents),0) FROM offers)+?<=?`
      )
      .bind(
        crypto.randomUUID(),
        sponsor.trim(),
        label.trim(),
        award,
        fee,
        slots,
        creator.trim().toLowerCase(),
        id,
        slots * fee,
        limit
      )
      .run();
    if (!r.meta.changes) return error("Check the public creator and remaining campaign budget.", 400);
  } else if (path === "stop" && staff && typeof offer === "string") {
    await db.prepare("UPDATE offers SET active=0 WHERE id=?").bind(offer).run();
  } else if (path === "review" && staff) {
    return review(env, id, data);
  } else return error("Unavailable action.", 403);
  return json({ ok: true });
}
