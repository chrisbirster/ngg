import { hasVideo, streamPlayer, notifyVideo } from "./video.ts";
import { type AccountEnv, type Session, ipLimit, throttled } from "./accounts.ts";
import { error, json, parseBody } from "./http.ts";

const kinds = ["game", "video", "animation", "music", "art", "meme"];
const uid = () => crypto.randomUUID().replaceAll("-", "");
const valid = (s: unknown): s is string => typeof s === "string" && /^[a-f0-9]{32}$/.test(s);
const bad = () => error("Check the submission and try again.", 400);
const absent = () => error("Work unavailable.", 404);
const forbidden = () => error("That action isn’t available for this account.", 403);
const method = () => error("Unsupported method.", 405);
const conflict = () => error("This work changed. Reload to see its current state.", 409);
const clean = (v: unknown, max: number) =>
  typeof v === "string" && v.length <= max && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v) ? v.trim() : "";
const megabyte = 1024 * 1024;

type Work = {
  id: string;
  owner: string;
  kind: string;
  state: string;
  file_key: string | null;
  mime: string | null;
  bytes: number;
};
const limits: Record<string, number> = {
  game: 4,
  art: 8,
  meme: 8,
  animation: 24,
  music: 20,
  video: 24
};

// Infer the response type from the bytes. No SVG, XML, arbitrary ZIPs or remotely loaded scripts.
function sniff(kind: string, bytes: ArrayBuffer) {
  const head = String.fromCharCode(...new Uint8Array(bytes));
  if (kind === "game")
    return /^(?:\xef\xbb\xbf)?\s*(?:<!doctype\s+html\s*>|<html[\s>])/i.test(head) ? "text/html" : "";
  if (kind === "music") {
    if (/^(ID3|\xff[\xe0-\xff])/.test(head)) return "audio/mpeg";
    if (/^OggS/.test(head)) return "audio/ogg";
    if (/^RIFF.{4}WAVE/s.test(head)) return "audio/wav";
  }
  if (kind === "video" || kind === "animation") {
    if (/^.{4}ftyp(?:iso.|mp4.|avc1|M4V |dash)/s.test(head)) return "video/mp4";
    if (/^\x1a\x45\xdf\xa3/.test(head) && head.includes("webm")) return "video/webm";
  }
  if (["art", "meme", "animation"].includes(kind)) {
    if (/^GIF8[79]a/.test(head)) return "image/gif";
    if (/^\xff\xd8\xff/.test(head)) return "image/jpeg";
    if (/^\x89PNG\r\n\x1a\n/.test(head)) return "image/png";
    if (/^RIFF.{4}WEBP/s.test(head)) return "image/webp";
  }
  return "";
}

async function upload(req: Request, env: AccountEnv, row: Work) {
  if (row.state !== "draft" || row.file_key) return conflict();
  if (!req.body || req.headers.has("Content-Encoding")) return bad();
  const size = Number(req.headers.get("Content-Length"));
  if (!Number.isSafeInteger(size) || size < 1) return error("Choose a nonempty file with a known size.", 400);
  if (size > limits[row.kind] * megabyte) return error("File exceeds the size limit for this format.", 413);
  if (!(await ipLimit(env.DB, req, "studio-file", 20, 900))) return throttled();
  const key = "studio/" + row.id + "/" + uid();
  // Stream into a new private R2 key. Only a validated object can ever be referenced by D1.
  const obj = await env.MEDIA.put(key, req.body);
  if (!obj || obj.size !== size) {
    await env.MEDIA.delete(key);
    return bad();
  }
  const start = await env.MEDIA.get(key, {
    range: { offset: 0, length: Math.min(512, size) }
  });
  const mime = start && sniff(row.kind, await start.arrayBuffer());
  if (!mime) {
    await env.MEDIA.delete(key);
    return error("This file doesn’t match the chosen format.", 415);
  }
  const saved = await env.DB.prepare(
    "UPDATE studio_works SET file_key=?,mime=?,bytes=? WHERE id=? AND owner=? AND file_key IS NULL AND state='draft'"
  )
    .bind(key, mime, size, row.id, row.owner)
    .run();
  if (!saved.meta.changes) {
    await env.MEDIA.delete(key);
    return conflict();
  }
  return json({ ok: true });
}

async function mediaFile(req: Request, env: AccountEnv, w: Work) {
  if (!w.file_key || !w.mime || w.kind === "game" || !/^(image|audio|video)\//.test(w.mime)) return absent();
  const size = w.bytes;
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "Content-Type": w.mime,
    "Accept-Ranges": "bytes",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Disposition": "attachment"
  });
  let offset = 0,
    end = size - 1;
  const range = req.headers.get("Range");
  if (range) {
    const m = /^bytes=(\d{0,10})-(\d{0,10})$/.exec(range);
    const invalid = () =>
      new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + size }
      });
    if (!m || !(m[1] || m[2])) return invalid();
    offset = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    if (offset > end) return invalid();
    headers.set("Content-Range", "bytes " + offset + "-" + end + "/" + size);
  }
  const length = end - offset + 1;
  headers.set("Content-Length", String(length));
  const obj = await env.MEDIA.get(w.file_key, { range: { offset, length } });
  return obj ? new Response(obj.body, { status: range ? 206 : 200, headers }) : absent();
}

const loopback = (host: string) => ["localhost", "127.0.0.1", "[::1]"].includes(host);
function gameHost(env: AccountEnv, audience: string) {
  if (!env.GAME_ORIGIN) return "";
  try {
    const host = new URL(env.GAME_ORIGIN),
      page = new URL(audience);
    if (host.origin !== env.GAME_ORIGIN || page.origin !== audience || host.hostname === page.hostname)
      return "";
    const local = loopback(page.hostname) && loopback(host.hostname);
    if (!local && (page.protocol !== "https:" || host.protocol !== "https:" || audience !== env.AUTH_ORIGIN))
      return "";
    return host.origin;
  } catch {
    return "";
  }
}

// This handler has no session or cookie dependency and must own the entire isolated game hostname.
export async function gameAsset(request: Request, env: AccountEnv): Promise<Response> {
  const url = new URL(request.url);
  const m = /^\/games\/([0-9a-f]{32})$/.exec(url.pathname);
  if (
    request.method !== "GET" ||
    !m ||
    url.origin !== env.GAME_ORIGIN ||
    request.headers.get("Sec-Fetch-Dest") !== "iframe"
  )
    return absent();
  const ticket = await env.DB.prepare(
    "DELETE FROM studio_tickets WHERE ticket=? AND expires>unixepoch() RETURNING work,state,audience"
  )
    .bind(m[1])
    .first<{ work: string; state: string; audience: string }>();
  if (!ticket || gameHost(env, ticket.audience) !== url.origin) return absent();
  const key = await env.DB.prepare(
    `SELECT w.file_key FROM studio_works w JOIN handles h ON h.player_id=w.owner
    WHERE w.id=? AND w.state=? AND w.kind='game' AND h.suspended=0 AND h.visible=1`
  )
    .bind(ticket.work, ticket.state)
    .first<string>("file_key");
  if (!key) return absent();
  const obj = await env.MEDIA.get(key);
  if (!obj) return absent();
  return new Response(obj.body, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; frame-ancestors " +
        ticket.audience +
        "; base-uri 'none'; form-action 'none'",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), usb=(), payment=(), display-capture=()",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

type Viewer = {
  id: string;
  handle: string | null;
  member: boolean;
  curator: boolean;
  publicProfile: boolean;
};
const mutual = (field: string) =>
  "NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.owner=? AND b.target=" +
  field +
  ") OR (b.target=? AND b.owner=" +
  field +
  "))";

function readable(v: Viewer) {
  // Curators can review pending submissions, not other creators' drafts.
  return `(w.owner=? OR (? AND w.state='pending') OR
    (w.state='published' AND h.visible=1 AND h.suspended=0 AND (? OR ${mutual("w.owner")})))`;
}
function access(v: Viewer) {
  return [v.id, Number(v.curator), Number(v.curator), v.id, v.id];
}

async function feed(url: URL, env: AccountEnv, v: Viewer) {
  const p = url.searchParams;
  const work = p.get("work"),
    tab = p.get("tab"),
    kind = p.get("kind"),
    q = clean(p.get("q"), 80),
    creator = clean(p.get("creator"), 40);
  const page = Number(p.get("page") || 0);
  if (
    !Number.isInteger(page) ||
    page < 0 ||
    page > 10000 ||
    (kind && !kinds.includes(kind)) ||
    (work && !valid(work))
  )
    return bad();
  let where = readable(v);
  const args: (string | number)[] = access(v);
  if (work) {
    where += " AND w.id=?";
    args.push(work);
  } else {
    if (tab === "mine") {
      where += " AND w.owner=?";
      args.push(v.id);
    } else if (tab === "review") {
      if (!v.curator) return forbidden();
      where +=
        " AND (w.state='pending' OR (w.state='published' AND EXISTS (SELECT 1 FROM studio_reports r WHERE r.work=w.id AND r.resolved IS NULL)))";
    } else {
      where += " AND w.state='published' AND h.visible=1 AND h.suspended=0";
      if (tab === "saved") where += " AND mine.saved=1";
      if (tab === "following") {
        where += " AND EXISTS (SELECT 1 FROM social_follows f WHERE f.owner=? AND f.target=w.owner)";
        args.push(v.id);
      }
    }
    if (kind) {
      where += " AND w.kind=?";
      args.push(kind);
    }
    if (creator) {
      where += " AND h.handle=?";
      args.push(creator);
    }
    if (q) {
      where +=
        " AND instr(lower(w.title || ' ' || h.handle || ' ' || w.description || ' ' || w.credits), lower(?))>0";
      args.push(q);
    }
  }
  const order = p.get("sort") === "popular" ? "likes DESC,rating DESC," : "";
  const rows = await env.DB.prepare(
    `SELECT w.id,w.kind,w.title,w.credits,w.description,w.state,w.created,w.published,
    w.bytes,w.mime,h.handle AS creator,h.avatar,w.owner=? AS own,CASE WHEN w.owner=? OR ? THEN w.reason ELSE '' END AS reason,
    coalesce(mine.saved,0) AS saved,coalesce(mine.liked,0) AS liked,mine.stars AS stars,
    (SELECT count(*) FROM studio_feedback f WHERE f.work=w.id AND f.liked=1) AS likes,
    (SELECT round(avg(f.stars),1) FROM studio_feedback f WHERE f.work=w.id) AS rating,
    (SELECT count(*) FROM studio_comments c JOIN handles a ON a.player_id=c.author
     WHERE c.work=w.id AND c.hidden=0 AND a.visible=1 AND a.suspended=0 AND (? OR ${mutual("c.author")})) AS comments
    FROM studio_works w JOIN handles h ON h.player_id=w.owner
    LEFT JOIN studio_feedback mine ON mine.work=w.id AND mine.player=?
    WHERE ${where} ORDER BY ${order} coalesce(w.published,w.created) DESC,w.id LIMIT 21 OFFSET ?`
  )
    .bind(v.id, v.id, Number(v.curator), Number(v.curator), v.id, v.id, v.id, ...args, page * 20)
    .all();
  if (work && !rows.results.length) return absent();
  const notes = work
    ? (
        await env.DB.prepare(
          `SELECT c.id,c.body,c.created,h.handle AS author,c.author=? AS own
      FROM studio_comments c JOIN handles h ON h.player_id=c.author
      WHERE c.work=? AND c.hidden=0 AND h.visible=1 AND h.suspended=0 AND (? OR ${mutual("c.author")})
      ORDER BY c.created DESC,c.rowid DESC LIMIT 100`
        )
          .bind(v.id, work, Number(v.curator), v.id, v.id)
          .all()
      ).results
    : [];
  const flags =
    work && v.curator
      ? (
          await env.DB.prepare(
            `SELECT r.id,r.reason,r.comment,c.body
      FROM studio_reports r LEFT JOIN studio_comments c ON r.comment=c.id
      WHERE r.work=? AND r.resolved IS NULL ORDER BY r.created LIMIT 50`
          )
            .bind(work)
            .all()
        ).results
      : [];
  return json({
    items: rows.results.slice(0, 20),
    more: rows.results.length > 20,
    notes,
    flags,
    viewer: {
      member: v.member,
      curator: v.curator,
      enabled: v.publicProfile,
      games: !!gameHost(env, url.origin),
      adaptive: !!work && (await hasVideo(env, work, v.id))
    }
  });
}

export async function studio(req: Request, env: AccountEnv, user: Session, path: string): Promise<Response> {
  const url = new URL(req.url),
    db = env.DB,
    me = user.playerId;
  const account = await db
    .prepare("SELECT handle,visible,suspended FROM handles WHERE player_id=?")
    .bind(me)
    .first<{ handle: string; visible: number; suspended: number }>();
  const member = !!user.email && !account?.suspended;
  const v: Viewer = {
    id: me,
    handle: account?.handle || null,
    member,
    curator: member && !!env.MODERATOR_IDS?.split(",").some((id) => id.trim() === me),
    publicProfile: member && !!account?.visible
  };
  if (path === "feed") return req.method === "GET" ? feed(url, env, v) : method();
  if (path === "draft") {
    if (req.method !== "POST") return method();
    if (!v.publicProfile) return forbidden();
    const body = await parseBody(req, 8192);
    if (body instanceof Response) return body;
    const kind = clean(body.kind, 12),
      title = clean(body.title, 80),
      description = clean(body.description, 600),
      credits = clean(body.credits, 240);
    if (!kinds.includes(kind) || !title || !description || !credits || body.rights !== true) return bad();
    const id = uid();
    const saved = await db
      .prepare(
        `INSERT INTO studio_works (id,owner,kind,title,description,credits)
      SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM studio_works WHERE owner=? AND created>unixepoch()-86400)<12`
      )
      .bind(id, me, kind, title, description, credits, me)
      .run();
    return saved.meta.changes
      ? json({ id })
      : error("Daily submission limit reached. Try again tomorrow.", 429);
  }
  const route =
    /^(asset|stream|launch|submit|withdraw|review|feedback|comment|report|resolve)\/([0-9a-f]{32})$/.exec(
      path
    );
  if (!route) return absent();
  const [, action, id] = route;
  if (action === "asset" ? !["GET", "PUT"].includes(req.method) : req.method !== "POST") return method();
  const row = await db
    .prepare(
      `SELECT w.* FROM studio_works w JOIN handles h ON h.player_id=w.owner WHERE w.id=? AND ${readable(v)}`
    )
    .bind(id, ...access(v))
    .first<Work>();
  if (!row) return absent();
  const own = row.owner === me;
  if (action === "asset") {
    if (req.method === "GET") return mediaFile(req, env, row);
    return own && v.publicProfile ? upload(req, env, row) : forbidden();
  }
  if (action === "stream") return streamPlayer(env, id, me);
  if (action === "launch") {
    if (row.kind !== "game" || !row.file_key || !["published", "pending", "draft"].includes(row.state))
      return absent();
    const origin = gameHost(env, url.origin);
    if (!origin) return error("Isolated game hosting is unavailable.", 503);
    const ticket = uid();
    await db.batch([
      db.prepare("DELETE FROM studio_tickets WHERE expires<=unixepoch()"),
      db
        .prepare("INSERT INTO studio_tickets VALUES(?,?,?,?,unixepoch()+60)")
        .bind(ticket, id, row.state, url.origin)
    ]);
    return json({ src: origin + "/games/" + ticket });
  }
  if (!member) return forbidden();
  const body = await parseBody(req, 4096);
  if (body instanceof Response) return body;
  if (action === "submit" || action === "withdraw") {
    if (!own) return forbidden();
    const submit = action === "submit";
    if (submit && !v.publicProfile) return forbidden();
    const change = submit
      ? "UPDATE studio_works SET state='pending' WHERE id=? AND owner=? AND state='draft' AND file_key IS NOT NULL"
      : "UPDATE studio_works SET state='withdrawn',reviewer=NULL,reason='' WHERE id=? AND owner=? AND state IN ('draft','pending','published')";
    if (!(await db.prepare(change).bind(id, me).run()).meta.changes) return conflict();
    if (!submit && row.state === "published" && row.mime?.startsWith("video/"))
      await notifyVideo(env, id, false);
    return json({ ok: true });
  }
  if (action === "review") {
    if (!v.curator || own) return forbidden();
    if (row.state !== "pending") return conflict();
    const verdict = clean(body.verdict, 12),
      reason = clean(body.reason, 240);
    if (!["publish", "decline"].includes(verdict) || (verdict === "decline" && !reason)) return bad();
    if (verdict === "publish" && row.kind === "game" && !gameHost(env, url.origin))
      return error("Connect the isolated game origin first.", 503);
    const changed = await db
      .prepare(
        `UPDATE studio_works SET state=?,reviewer=?,reason=?,published=CASE WHEN ? THEN unixepoch() ELSE NULL END
      WHERE id=? AND state='pending' AND owner<>? AND (? OR EXISTS (SELECT 1 FROM handles h WHERE h.player_id=studio_works.owner AND h.visible=1 AND h.suspended=0))`
      )
      .bind(
        verdict === "publish" ? "published" : "declined",
        me,
        reason,
        Number(verdict === "publish"),
        id,
        me,
        Number(verdict === "decline")
      )
      .run();
    if (!changed.meta.changes) return conflict();
    if (verdict === "publish" && row.mime?.startsWith("video/")) await notifyVideo(env, id, true);
    return json({ ok: true });
  }
  if (row.state !== "published") return conflict();
  if (action === "feedback") {
    const field = body.field;
    if (field !== "liked" && field !== "stars" && field !== "saved") return bad();
    if (own && field !== "saved") return forbidden();
    const val = body.value;
    if (
      typeof val !== "number" ||
      !Number.isInteger(val) ||
      (field === "stars" ? val < 1 || val > 5 : val !== 1 && val !== 0)
    )
      return bad();
    await db
      .prepare(
        `INSERT INTO studio_feedback(work,player,${field}) VALUES(?,?,?)
      ON CONFLICT(work,player) DO UPDATE SET ${field}=excluded.${field}`
      )
      .bind(id, me, val)
      .run();
    return json({ ok: true });
  }
  if (action === "comment") {
    if (!v.publicProfile) return forbidden();
    const bodyText = clean(body.text, 400);
    if (!bodyText) return bad();
    await db
      .prepare("INSERT INTO studio_comments(id,work,author,body) VALUES(?,?,?,?)")
      .bind(uid(), id, me, bodyText)
      .run();
    return json({ ok: true });
  }
  if (action === "report") {
    const reason = clean(body.reason, 240),
      comment = body.comment ?? null;
    if (!reason || (comment !== null && !valid(comment))) return bad();
    if (
      comment &&
      !(await db
        .prepare(
          `SELECT c.id FROM studio_comments c JOIN handles h ON h.player_id=c.author WHERE c.id=? AND c.work=? AND c.hidden=0 AND h.visible=1 AND h.suspended=0 AND ${mutual("c.author")}`
        )
        .bind(comment, id, me, me)
        .first())
    )
      return absent();
    await db
      .prepare("INSERT OR IGNORE INTO studio_reports(id,work,reporter,comment,reason) VALUES(?,?,?,?,?)")
      .bind(uid(), id, me, comment, reason)
      .run();
    return json({ ok: true });
  }
  if (action === "resolve") {
    if (!v.curator || own) return forbidden();
    const flag = body.flag;
    if (!valid(flag) || typeof body.remove !== "boolean") return bad();
    const entry = await db
      .prepare(
        `SELECT r.comment,r.reason FROM studio_reports r LEFT JOIN studio_comments c ON c.id=r.comment
       WHERE r.work=? AND r.id=? AND r.resolved IS NULL AND (c.author IS NULL OR c.author<>?)`
      )
      .bind(id, flag, me)
      .first<{ comment: string | null; reason: string }>();
    if (!entry) return absent();
    const ops = [];
    if (body.remove) {
      if (entry.comment)
        ops.push(
          db
            .prepare(
              "UPDATE studio_comments SET hidden=1 WHERE id=? AND work=? AND EXISTS(SELECT 1 FROM studio_reports WHERE id=? AND resolved IS NULL)"
            )
            .bind(entry.comment, id, flag)
        );
      else
        ops.push(
          db
            .prepare(
              "UPDATE studio_works SET state='removed',reason='Removed by moderation',reviewer=? WHERE id=? AND state='published' AND EXISTS(SELECT 1 FROM studio_reports WHERE id=? AND resolved IS NULL)"
            )
            .bind(me, id, flag)
        );
    }
    ops.push(
      db
        .prepare(
          "UPDATE studio_reports SET resolved=unixepoch(),resolved_by=? WHERE id=? AND resolved IS NULL"
        )
        .bind(me, flag)
    );
    const results = await db.batch(ops);
    if (!results.at(-1)?.meta.changes) return conflict();
    if (body.remove && !entry.comment && row.mime?.startsWith("video/")) await notifyVideo(env, id, false);
    return json({ ok: true });
  }
  return absent();
}
