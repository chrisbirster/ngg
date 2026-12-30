import type { AccountEnv, Session } from "./accounts.ts";
import { error, json, parseBody } from "./http.ts";
const games = ["buzzengan", "xno"] as const;
type Game = (typeof games)[number];
function binding(env: AccountEnv, game: Game) {
  const token = game === "buzzengan" ? env.BUZZENGAN_SERVER_TOKEN : env.XNO_SERVER_TOKEN;
  if (!token || !/^[-_a-zA-Z0-9]{32,128}$/.test(token) || env.BUZZENGAN_SERVER_TOKEN === env.XNO_SERVER_TOKEN)
    return;
  return token;
}
const bytes = (str: string) => new TextEncoder().encode(str);
async function digest(value: string) {
  return crypto.subtle.digest("SHA-256", bytes(value));
}
async function codeHash(game: Game, code: string) {
  return Array.from(new Uint8Array(await digest(game + "-" + code)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
const unavailable = () => error("This game has not enabled stat sharing.", 503);

export async function originals(request: Request, env: AccountEnv, user: Session, path: string) {
  if (!user.email) return error("Sign in to share game stats.", 403);
  const db = env.DB;
  if (path === "status" && request.method === "GET") {
    const rows = await db
      .prepare(
        `SELECT l.game, l.link IS NOT NULL AS linked,l.expires, count(r.event_id) AS games,
    coalesce(sum(r.result='win'),0) AS wins, max(r.played) AS lastPlayed
    FROM original_links l LEFT JOIN original_rounds r ON l.link=r.link WHERE player=? GROUP BY l.game`,
      )
      .bind(user.playerId)
      .all();
    return json(
      games.map((game) => ({
        game,
        enabled: !!binding(env, game),
        ...rows.results.find((row) => row.game === game),
      })),
    );
  }
  if (request.method !== "POST" || !["pair", "unlink"].includes(path))
    return error("Unknown operation.", 405);
  const data = await parseBody(request, 256);
  if (data instanceof Response) return data;
  const game = games.find((g) => g === data.game);
  if (!game) return error("Choose an NGG Original.", 400);
  if (path === "unlink") {
    await db.prepare("DELETE FROM original_links WHERE player=? AND game=?").bind(user.playerId, game).run();
    return json({ ok: true });
  }
  if (!binding(env, game)) return unavailable();
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const code = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => alphabet[n % 32]).join("");
  const expires = await db
    .prepare(
      `INSERT INTO original_links(player,game,code_hash,expires)
    VALUES(?,?,?,unixepoch()+600)
    ON CONFLICT(player,game) DO UPDATE SET code_hash=excluded.code_hash,expires=excluded.expires
    WHERE link IS NULL RETURNING expires`,
    )
    .bind(user.playerId, game, await codeHash(game, code))
    .first<number>("expires");
  if (!expires) return error("This game is already connected.", 409);
  return json({ code: code.match(/.{4}/g)!.join("-"), expires });
}

// Separate server-to-server entrance. No NGG cookies or browser credentials here.
export async function originalEvents(request: Request, env: AccountEnv, path: string) {
  const route = /^(buzzengan|xno)\/(pair|result)$/.exec(path);
  if (!route) return error("Unknown game operation.", 404);
  if (request.method !== "POST") return error("Use POST.", 405);
  const game = route[1] as Game,
    token = binding(env, game);
  if (!token) return unavailable();
  const header = request.headers.get("Authorization");
  if (
    !header ||
    request.headers.has("Origin") ||
    request.headers.has("Cookie") ||
    !crypto.subtle.timingSafeEqual(await digest(header), await digest("Bearer " + token))
  )
    return error("Game server required.", 403);
  const data = await parseBody(request, 512);
  if (data instanceof Response) return data;
  const validPlayer = `EXISTS(SELECT 1 FROM players WHERE id=player AND email IS NOT NULL)
  AND NOT EXISTS(SELECT 1 FROM handles WHERE player_id=player AND suspended=1)`;
  if (route[2] === "pair") {
    const code = typeof data.code === "string" ? data.code.toUpperCase().replace(/[- ]/g, "") : "";
    if (!/^[A-Z2-9]{12}$/.test(code)) return error("Enter the full pairing code.", 400);
    const link = await env.DB.prepare(
      `UPDATE original_links SET link=?,code_hash=NULL,expires=NULL
     WHERE game=? AND code_hash=? AND expires>unixepoch() AND ${validPlayer} RETURNING link`,
    )
      .bind(crypto.randomUUID(), game, await codeHash(game, code))
      .first("link");
    return link ? json({ link }) : error("Invalid or expired pairing code.", 404);
  }
  const { link, eventId, result, playedAt } = data;
  if (
    typeof link !== "string" ||
    !/^[-a-f0-9]{36}$/.test(link) ||
    typeof eventId !== "string" ||
    !/^[-_a-zA-Z0-9:.]{1,100}$/.test(eventId) ||
    typeof result !== "string" ||
    !["win", "loss", "draw", "played"].includes(result) ||
    typeof playedAt !== "number" ||
    !Number.isSafeInteger(playedAt) ||
    playedAt > Date.now() + 60000 ||
    playedAt < Date.now() - 7 * 86400000
  )
    return error("Invalid game result.", 400);
  // Atomic insert deduplicates retries and never reassigns a revoked link.
  const stored = await env.DB.prepare(
    `INSERT INTO original_rounds(link,event_id,result,played)
 SELECT link,?,?,? FROM original_links WHERE game=? AND link=? AND ${validPlayer}
 ON CONFLICT(link,event_id) DO UPDATE SET event_id=excluded.event_id RETURNING result,played`,
  )
    .bind(eventId, result, playedAt, game, link)
    .first<{ result: string; played: number }>();
  if (!stored) return error("Link is unavailable.", 404);
  if (stored.result !== result || stored.played !== playedAt)
    return error("Event already recorded with different data.", 409);
  return json({ ok: true });
}
