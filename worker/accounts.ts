import { error, json } from "./http.ts";
import { gameIds } from "../shared/games.ts";

export interface AccountEnv {
  DB: D1Database;
  MEDIA: R2Bucket;
  EMAIL?: SendEmail;
  AUTH_FROM?: string;
  AUTH_ORIGIN?: string;
  LOCAL_MAIL?: string;
  GAME_ORIGIN?: string;
  STREAM?: StreamBinding;
  VIDEO_QUEUE?: Queue<{ work: string }>;
  STREAM_CUSTOMER_CODE?: string;
  MODERATOR_IDS?: string;
  FINANCE_IDS?: string;
  CAMPAIGN_BUDGET_CENTS?: string;
  BUZZENGAN_SERVER_TOKEN?: string;
  XNO_SERVER_TOKEN?: string;
  STRIPE_SECRET?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_CONNECT_DESTINATIONS?: string;
  PAYMENTS_MODE?: string;
}

export type Session = { playerId: string; sessionHash: string; email: string | null };
const sessionSeconds = 30 * 86400;
const linkSeconds = 600;
const roomMs = 7 * 86400 * 1000;
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const secret = () => hex(crypto.getRandomValues(new Uint8Array(32)));

async function digest(raw: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw))));
}

function local(url: URL) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
}

function cookieName(url: URL) {
  return local(url) ? "ngg_guest" : "__Host-ngg_guest";
}
function cookie(url: URL, raw: string) {
  return (
    cookieName(url) +
    "=" +
    raw +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    (raw ? sessionSeconds : 0) +
    (local(url) ? "" : "; Secure")
  );
}

export async function identify(req: Request, db: D1Database, url: URL): Promise<Session | null> {
  const name = cookieName(url) + "=";
  const token = req.headers
    .get("Cookie")
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(name))
    ?.slice(name.length);
  // Accept unexpired M1 UUID sessions until their one-time upgrade or natural expiry.
  if (!token || !/^(?:[a-f0-9-]{36}|[a-f0-9]{64})$/.test(token)) return null;
  return db
    .prepare(
      `SELECT s.player_id AS playerId,s.session_hash AS sessionHash,p.email FROM sessions s
    JOIN players p ON p.id=s.player_id WHERE s.session_hash=? AND s.expires_at>unixepoch()`
    )
    .bind(await digest(token))
    .first<Session>();
}

// One atomic counter per action and subject. Never persist raw IPs in the limiter.
async function allowed(db: D1Database, kind: string, subject: string, max: number, seconds: number) {
  const key = kind + ":" + (await digest(subject));
  const counter = await db
    .prepare(
      `INSERT INTO request_limits (key,count,expires_at) VALUES (?,1,unixepoch()+?)
    ON CONFLICT(key) DO UPDATE SET
      count=CASE WHEN expires_at<=unixepoch() THEN 1 ELSE count+1 END,
      expires_at=CASE WHEN expires_at<=unixepoch() THEN excluded.expires_at ELSE expires_at END
    RETURNING count`
    )
    .bind(key, seconds)
    .first<number>("count");
  return counter !== null && counter <= max;
}

export function ipLimit(db: D1Database, req: Request, kind: string, max: number, seconds: number) {
  return allowed(db, kind, req.headers.get("CF-Connecting-IP") || "unknown", max, seconds);
}
export const throttled = () => error("Too many requests. Please try again later.", 429);

async function account(env: AccountEnv, id: string, hash: string, headers: Record<string, string> = {}) {
  const [players, rooms, saves] = await env.DB.batch<Record<string, string>>([
    env.DB.prepare(
      "SELECT email,profile FROM players JOIN sessions ON player_id=id WHERE id=? AND session_hash=? AND expires_at>unixepoch()"
    ).bind(id, hash),
    env.DB.prepare(
      "SELECT room_id AS id, mode FROM room_history WHERE player_id=? AND updated_at>? ORDER BY updated_at DESC LIMIT 12"
    ).bind(id, Date.now() - roomMs),
    env.DB.prepare("SELECT game_id,data FROM game_saves WHERE player_id=?").bind(id)
  ]);
  const row = players.results[0] as { email: string | null; profile: string | null } | undefined;
  if (!row) return error("Session expired. Reload to sign in.", 401);
  const profile = row.profile ? JSON.parse(row.profile) : null;
  const suffix = id.slice(0, 4).toUpperCase();
  const media = async (slot: string) => {
    if (!row.email || !env.MEDIA) return false;
    // A bucket outage should not prevent a successful session rotation.
    try {
      return !!(await env.MEDIA.head(id + "/" + slot));
    } catch {
      return false;
    }
  };
  const [hasSong, hasWallpaper] = await Promise.all([media("song"), media("wallpaper")]);
  return json(
    {
      playerId: id,
      name: profile?.name || (row.email ? "Player " : "Guest ") + suffix,
      email: row.email ?? undefined,
      profile,
      hasSong,
      hasWallpaper,
      rooms: rooms.results,
      saves: Object.fromEntries(saves.results.map((s) => [s.game_id, JSON.parse(s.data as string)]))
    },
    200,
    headers
  );
}

export async function bootstrap(req: Request, env: AccountEnv, url: URL, user: Session | null) {
  if (user) return account(env, user.playerId, user.sessionHash);
  if (!(await ipLimit(env.DB, req, "guest", 60, 900))) return throttled();
  const id = crypto.randomUUID(),
    token = secret(),
    hash = await digest(token);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO players(id) VALUES (?)").bind(id),
    env.DB.prepare("INSERT INTO sessions VALUES (?,?,unixepoch()+?)").bind(hash, id, sessionSeconds)
  ]);
  return account(env, id, hash, { "Set-Cookie": cookie(url, token) });
}

function address(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (
    email.length > 254 ||
    email.includes("..") ||
    !/^[a-z0-9_+%-][a-z0-9._+%-]{0,63}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)
  )
    return null;
  return email;
}

export async function requestLink(req: Request, env: AccountEnv, url: URL, user: Session, value: unknown) {
  if (user.email) return error("Sign out before changing accounts.", 409);
  const email = address(value);
  if (!email) return error("Enter a valid email address.", 400);
  const preview = local(url) && env.LOCAL_MAIL === "1" && !env.AUTH_ORIGIN;
  const from = address(env.AUTH_FROM);
  const disabled = () => error("Email sign-in is not configured for this site.", 503);
  if (!preview && (url.protocol !== "https:" || url.origin !== env.AUTH_ORIGIN || !from || !env.EMAIL))
    return disabled();
  if (
    !(await ipLimit(env.DB, req, "mail-ip", 15, 900)) ||
    !(await allowed(env.DB, "mail-recipient", email, 3, 900))
  )
    return throttled();
  const token = secret();
  const tokenHash = await digest(token);
  const link = (preview ? url.origin : env.AUTH_ORIGIN) + "/#login=" + token;
  await env.DB.prepare(
    `INSERT INTO login_links (session_hash,token_hash,email,expires_at) VALUES (?,?,?,unixepoch()+?)
    ON CONFLICT(session_hash) DO UPDATE SET token_hash=excluded.token_hash,email=excluded.email,expires_at=excluded.expires_at`
  )
    .bind(user.sessionHash, tokenHash, email, linkSeconds)
    .run();
  if (preview) return json({ ok: true, previewUrl: link });
  try {
    await env.EMAIL!.send({
      from: { name: "NGG Arcade", email: from! },
      to: email,
      subject: "Sign in to NGG",
      text:
        "Open this link in the browser where you requested it and confirm sign-in. It expires in 10 minutes.\n\n" +
        link +
        "\n\nIf this wasn’t you, ignore this message. Never share the link."
    });
  } catch {
    await env.DB.prepare("DELETE FROM login_links WHERE token_hash=?").bind(tokenHash).run();
    return error("Could not send sign-in email. Please try again later.", 503);
  }
  return json({ ok: true });
}

export async function verifyLink(req: Request, env: AccountEnv, url: URL, user: Session, value: unknown) {
  const invalid = () => error("Use the latest link in the same browser within ten minutes.", 400);
  if (user.email || typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value)) return invalid();
  if (!(await ipLimit(env.DB, req, "verify", 60, 900))) return throttled();
  const tokenHash = await digest(value),
    raw = secret(),
    rotated = await digest(raw);
  // All three writes use one D1 batch transaction. A unique email conflict means a returning
  // player. Only a first-time verified address claims the guest's player ID and seats.
  const valid = `FROM login_links l JOIN sessions s ON s.session_hash=l.session_hash
    WHERE l.session_hash=? AND l.token_hash=? AND s.player_id=?
    AND l.expires_at>unixepoch() AND s.expires_at>unixepoch()`;
  const args = [user.sessionHash, tokenHash, user.playerId];
  const [, created] = await env.DB.batch<{ player_id: string }>([
    env.DB.prepare(
      `UPDATE OR IGNORE players SET email=(SELECT l.email ${valid}) WHERE id=? AND email IS NULL`
    ).bind(...args, user.playerId),
    env.DB.prepare(
      `INSERT INTO sessions(session_hash, player_id, expires_at)
      SELECT ?,id,unixepoch()+? FROM players WHERE email=(SELECT l.email ${valid}) RETURNING player_id`
    ).bind(rotated, sessionSeconds, ...args),
    env.DB.prepare(
      "DELETE FROM sessions WHERE session_hash=? AND EXISTS(SELECT 1 FROM sessions WHERE session_hash=?)"
    ).bind(user.sessionHash, rotated)
  ]);
  const playerId = created.results[0]?.player_id;
  if (!playerId) return invalid();
  return account(env, playerId, rotated, { "Set-Cookie": cookie(url, raw) });
}

export async function logout(db: D1Database, url: URL, user: Session) {
  await db.prepare("DELETE FROM sessions WHERE session_hash=?").bind(user.sessionHash).run();
  return json({ ok: true }, 200, { "Set-Cookie": cookie(url, "") });
}

function uniqueIds(value: unknown, max: number) {
  return (
    Array.isArray(value) &&
    value.length <= max &&
    new Set(value).size === value.length &&
    value.every((id) => Number.isInteger(id) && id >= 0 && id < max)
  );
}

const fields: Record<string, (value: unknown) => boolean> = {
  name: (v) => typeof v === "string" && !!v.trim() && v.length <= 30 && !/[\u0000-\u001f\u007f]/.test(v),
  bio: (v) => typeof v === "string" && v.length <= 85,
  theme: (v) => v === 0 || v === 1 || v === 2,
  accent: (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v),
  top8: (v) => Array.isArray(v) && v.length === 8 && uniqueIds(v, 10),
  favorites: (v) =>
    Array.isArray(v) &&
    v.length <= gameIds.length &&
    new Set(v).size === v.length &&
    v.every((id) => gameIds.includes(id)),
  notes: (v) =>
    Array.isArray(v) && v.length <= 10 && v.every((note) => typeof note === "string" && note.length <= 180),
  follows: (v) => uniqueIds(v, 3)
};

export async function saveProfile(db: D1Database, user: Session, profile: unknown) {
  if (
    !profile ||
    typeof profile !== "object" ||
    Array.isArray(profile) ||
    !Object.entries(profile).every(([k, v]) => Object.hasOwn(fields, k) && fields[k](v))
  ) {
    return error("Invalid profile settings.", 400);
  }
  if (!(await allowed(db, "profile", user.playerId, 60, 60))) return throttled();
  await db
    .prepare("UPDATE players SET profile=? WHERE id=?")
    .bind(JSON.stringify(profile), user.playerId)
    .run();
  return json({ ok: true });
}

export async function saveGame(db: D1Database, user: Session, game: string, data: unknown) {
  if (!gameIds.includes(game)) return error("Unknown game.", 404);
  if (data === undefined) return error("Include a save or null to clear it.", 400);
  let value: string;
  try {
    value = JSON.stringify(data);
  } catch {
    return error("Invalid game save.", 400);
  }
  if (new TextEncoder().encode(value).byteLength > 32768) return error("Game save exceeds 32 KiB.", 413);
  if (!(await allowed(db, "save", user.playerId, 240, 60))) return throttled();
  if (data === null) {
    await db
      .prepare("DELETE FROM game_saves WHERE player_id=? AND game_id=?")
      .bind(user.playerId, game)
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO game_saves(player_id,game_id,data) VALUES (?,?,?)
      ON CONFLICT(player_id,game_id) DO UPDATE SET data=excluded.data`
      )
      .bind(user.playerId, game, value)
      .run();
  }
  return json({ ok: true });
}

// Only the DO can confirm a seat. Record its commit time so reading a room cannot extend its life.
export async function rememberRoom(
  db: D1Database,
  playerId: string,
  id: string,
  mode: string,
  changed: number
) {
  await db.batch([
    db
      .prepare(
        `INSERT INTO room_history(player_id,room_id,mode,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(player_id,room_id) DO NOTHING`
      )
      .bind(playerId, id, mode, changed),
    db
      .prepare("UPDATE room_history SET updated_at=? WHERE room_id=? AND updated_at<?")
      .bind(changed, id, changed)
  ]);
}

export function cleanup(db: D1Database) {
  return db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at<=unixepoch()"),
    db.prepare("DELETE FROM match_index WHERE expires<=?").bind(Date.now()),
    db.prepare("DELETE FROM studio_tickets WHERE expires<=unixepoch()"),
    db.prepare("DELETE FROM login_links WHERE expires_at<=unixepoch()"),
    db.prepare("DELETE FROM request_limits WHERE expires_at<=unixepoch()"),
    db.prepare("DELETE FROM room_history WHERE updated_at<=?").bind(Date.now() - roomMs),
    db.prepare(
      "DELETE FROM players WHERE email IS NULL AND NOT EXISTS(SELECT 1 FROM sessions WHERE player_id=players.id)"
    )
  ]);
}
