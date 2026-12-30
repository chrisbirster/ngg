import { error, json, parseBody } from "./http.ts";
import type { AccountEnv, Session } from "./accounts.ts";

const handles = /^[a-z][a-z0-9_]{2,19}$/;
const reserved = new Set([
  "ngg",
  "admin",
  "administrator",
  "moderator",
  "support",
  "staff",
  "system",
  "bongo",
  "pixelvixen"
]);
const categories = ["Arcade", "Art", "Hangout", "Feedback"];
function field(value: unknown, max: number) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)
  )
    return "";
  return value.trim();
}
function handle(value: unknown) {
  return field(value, 20).toLowerCase();
}
const hidden = (id: string) =>
  `EXISTS(SELECT 1 FROM blocks WHERE (owner=? AND target=${id}) OR (target=? AND owner=${id}))`;
const visible = `h.suspended=0 AND h.visible=1 AND NOT ${hidden("h.player_id")}`;
// Only reviewed, published works owned by this profile can ever be featured.
const eligible = `w.state='published' AND w.file_key IS NOT NULL AND (
  (w.kind IN ('art','meme','animation') AND w.mime IN ('image/gif','image/webp','image/jpeg','image/png'))
  OR (w.kind='music' AND w.mime IN ('audio/mpeg','audio/ogg','audio/wav')))`;
const mediaSlot = "CASE WHEN w.kind='music' THEN 'song' ELSE 'backdrop' END";
const card = `h.handle,h.avatar,(h.show_presence AND h.seen_at>unixepoch()-125) AS online`;
const postFields = `p.id,p.kind,p.body,p.title,p.category,p.room,p.created,p.locked,${card}`;
const postSource = "social_posts p JOIN handles h ON p.author=h.player_id";
type Identity = {
  handle: string;
  visible: number;
  suspended: number;
  avatar: number;
  show_presence: number;
  guestbook: number;
};
const bad = () => error("Check your entry and try again.", 400);
const absent = () => error("This is unavailable or private.", 404);
const ok = () => json({ ok: true });
const denied = () => error("You do not have permission to do that.", 403);

export async function social(req: Request, env: AccountEnv, user: Session, path: string): Promise<Response> {
  const db = env.DB,
    id = user.playerId,
    url = new URL(req.url),
    search = url.searchParams;
  const sql = (query: string, ...values: (string | number | null)[]) => db.prepare(query).bind(...values);
  const rows = async (query: string, ...values: (string | number | null)[]) =>
    (await sql(query, ...values).all()).results;
  const changed = async (stmt: D1PreparedStatement) => ((await stmt.run()).meta.changes ? ok() : absent());
  const moderator =
    !!user.email &&
    !!env.MODERATOR_IDS?.split(",")
      .map((x) => x.trim())
      .includes(id);
  const current = user.email
    ? await sql(
        "SELECT handle,visible,suspended,avatar,show_presence,guestbook FROM handles WHERE player_id=?",
        id
      ).first<Identity>()
    : null;
  const top = (owner: string) =>
    rows(
      `SELECT ${card} FROM social_top t JOIN handles h ON h.player_id=t.target WHERE t.owner=? AND ${visible} ORDER BY t.rank`,
      owner,
      id,
      id
    );
  const friends = (owner: string) =>
    rows(
      `SELECT ${card} FROM social_links l JOIN handles h ON l.target=h.player_id WHERE l.owner=? AND ${visible} ORDER BY online DESC,h.handle LIMIT 200`,
      owner,
      id,
      id
    );
  const book = (owner: string) =>
    rows(
      `SELECT ${postFields} FROM ${postSource} WHERE p.recipient=? AND p.kind='note' AND p.hidden=0 AND ${visible} ORDER BY p.created DESC,p.rowid DESC LIMIT 40`,
      owner,
      id,
      id
    );
  const threads = (limit: number, category: string) =>
    rows(
      `SELECT p.id,p.title,p.category,p.created,p.locked,${card},
    (SELECT count(*) FROM social_posts r JOIN handles v ON v.player_id=r.author WHERE r.parent=p.id AND r.hidden=0 AND v.suspended=0 AND v.visible=1 AND NOT ${hidden("v.player_id")}) AS replies
    FROM ${postSource} WHERE p.kind='thread' AND p.hidden=0 AND ${visible} AND (?='' OR p.category=?) ORDER BY p.created DESC,p.rowid DESC LIMIT ?`,
      id,
      id,
      id,
      id,
      category,
      category,
      limit
    );
  const targetUser = async (name: string) =>
    sql(
      `SELECT h.player_id AS uid,h.guestbook FROM handles h WHERE h.handle=? AND ${visible}`,
      name,
      id,
      id
    ).first<{ uid: string; guestbook: number }>();
  const isFriend = async (uid: string) =>
    !!(await sql("SELECT 1 FROM social_links WHERE owner=? AND target=?", id, uid).first());
  const member = !!current?.visible && !current.suspended;
  if (req.method === "GET") {
    const name = handle(search.get("handle"));
    if (path === "features") {
      if (!member) return denied();
      const options = await rows(
        `SELECT w.id,w.title,${mediaSlot} AS slot,(f.work IS NOT NULL) AS selected
        FROM studio_works w JOIN handles h ON h.player_id=w.owner
        LEFT JOIN social_features f ON f.owner=w.owner AND f.work=w.id AND f.slot=${mediaSlot}
        WHERE w.owner=? AND ${eligible} AND ${visible}
        ORDER BY selected DESC,w.published DESC,w.id LIMIT 150`,
        id,
        id,
        id
      );
      return json({ options });
    }
    if (path === "home") {
      const [lineup, topics] = await Promise.all([member ? top(id) : [], threads(4, "")]);
      return json({ top: lineup, threads: topics });
    }
    if (path === "me") {
      const [lineup, notes, unread, blocked] = await Promise.all([
        member ? top(id) : [],
        member && current?.guestbook ? book(id) : [],
        member
          ? sql(
              `SELECT count(*) AS n FROM social_alerts a JOIN handles h ON h.player_id=a.sender WHERE a.recipient=? AND a.seen=0 AND ${visible}`,
              id,
              id,
              id
            ).first<number>("n")
          : 0,
        current
          ? rows(
              "SELECT h.handle FROM blocks b JOIN handles h ON h.player_id=b.target WHERE b.owner=? ORDER BY h.handle",
              id
            )
          : []
      ]);
      return json({ me: current, moderator, blocked, unread, top: lineup, notes });
    }
    if (path === "profile") {
      const r = await sql(
        `SELECT ${card},h.player_id AS uid,h.guestbook,p.profile,
          (SELECT sku FROM wardrobe WHERE player_id=h.player_id AND equipped=1 LIMIT 1) AS sku,
          (SELECT count(*) FROM social_follows f JOIN handles v ON v.player_id=f.owner WHERE f.target=h.player_id AND v.visible=1 AND v.suspended=0 AND NOT ${hidden("v.player_id")}) AS followers,
          EXISTS(SELECT 1 FROM social_follows f WHERE f.owner=? AND f.target=h.player_id) AS following,
          (SELECT CASE WHEN accepted=1 THEN 'friend' WHEN a=? THEN 'sent' ELSE 'received' END FROM social_friends WHERE (a=? AND b=h.player_id) OR (b=? AND a=h.player_id)) AS relation
          FROM handles h JOIN players p ON p.id=h.player_id WHERE h.handle=? AND ${visible}`,
        id,
        id,
        id,
        id,
        id,
        id,
        name,
        id,
        id
      ).first<{ uid: string; profile: string | null; guestbook: number }>();
      if (!r) return absent();
      const { uid, profile, ...pub } = r;
      const features = await rows(
        `SELECT f.slot,w.id,w.title FROM social_features f
        JOIN studio_works w ON w.owner=f.owner AND w.id=f.work
        JOIN handles h ON h.player_id=w.owner
        WHERE f.owner=? AND f.slot=${mediaSlot} AND ${eligible} AND ${visible}`,
        uid,
        id,
        id
      );
      // Only these settings are shared. Uploaded media and private notes stay private.
      const { name: display, bio, theme, accent, favorites } = JSON.parse(profile || "{}");
      return json({
        ...pub,
        features,
        display,
        bio,
        theme,
        accent,
        favorites,
        top: await top(uid),
        notes: r.guestbook ? await book(uid) : []
      });
    }
    if (path === "friends") {
      const query = handle(search.get("q")).replace(/^@/, "");
      const list = await rows(
        `SELECT ${card} FROM handles h WHERE h.player_id<>? AND ${visible} AND substr(h.handle,1,length(?))=? ORDER BY online DESC,h.handle LIMIT 32`,
        id,
        id,
        id,
        query,
        query
      );
      if (!member) return json({ list, friends: [], pending: [], following: [] });
      return json({
        list,
        friends: await friends(id),
        pending: await rows(
          `SELECT ${card},(s.a=?) AS outgoing FROM social_friends s JOIN handles h ON h.player_id=CASE WHEN s.a=? THEN s.b ELSE s.a END WHERE (s.a=? OR s.b=?) AND s.accepted=0 AND ${visible} ORDER BY s.rowid DESC LIMIT 100`,
          id,
          id,
          id,
          id,
          id,
          id
        ),
        following: await rows(
          `SELECT ${card} FROM social_follows f JOIN handles h ON h.player_id=f.target WHERE f.owner=? AND ${visible} ORDER BY h.handle LIMIT 200`,
          id,
          id,
          id
        )
      });
    }
    if (path === "threads") return json({ threads: await threads(60, search.get("category") || "") });
    if (path === "thread") {
      const key = search.get("id") || "";
      const thread = await sql(
        `SELECT ${postFields} FROM ${postSource} WHERE p.id=? AND p.kind='thread' AND p.hidden=0 AND ${visible}`,
        key,
        id,
        id
      ).first();
      if (!thread) return absent();
      const before = Number(search.get("before")) || Number.MAX_SAFE_INTEGER;
      const replies = await rows(
        `SELECT p.rowid AS cursor,${postFields} FROM ${postSource} WHERE p.parent=? AND p.rowid<? AND p.hidden=0 AND ${visible} ORDER BY p.rowid DESC LIMIT 50`,
        key,
        before,
        id,
        id
      );
      return json({ thread, replies: replies.reverse() });
    }
    if (path === "reports") {
      if (!moderator || current?.suspended) return denied();
      return json({
        suspended: await rows("SELECT handle FROM handles WHERE suspended=1 ORDER BY handle"),
        reports:
          await rows(`SELECT r.id,r.created,h.handle,r.reason,p.id AS post,p.kind,p.title,p.body,p.locked,
        json_extract(u.profile,'$.name') AS display,json_extract(u.profile,'$.bio') AS bio,h.suspended
        FROM social_reports r JOIN handles h ON h.player_id=r.target JOIN players u ON u.id=h.player_id LEFT JOIN social_posts p ON p.id=r.post
        WHERE r.verdict IS NULL ORDER BY r.id LIMIT 50`)
      });
    }
    if (!member) return denied();
    if (path === "messages") {
      const t = await targetUser(name);
      if (!t || !(await isFriend(t.uid))) return absent();
      const messages = await rows(
        `SELECT ${postFields} FROM ${postSource} WHERE p.kind='message' AND p.hidden=0 AND ((p.author=? AND p.recipient=?) OR (p.author=? AND p.recipient=?)) ORDER BY p.rowid DESC LIMIT 60`,
        id,
        t.uid,
        t.uid,
        id
      );
      return json({ messages: messages.reverse() });
    }
    if (path === "alerts")
      return json({
        alerts: await rows(
          `SELECT a.id,a.event,a.reference,a.seen,a.created,${card} FROM social_alerts a JOIN handles h ON h.player_id=a.sender WHERE a.recipient=? AND ${visible} ORDER BY a.id DESC LIMIT 60`,
          id,
          id,
          id
        )
      });
    return absent();
  }
  if (req.method !== "POST") return error("Method not allowed.", 405);
  if (!user.email) return error("Sign in to join the community.", 403);
  if (current?.suspended) return error("This community account is suspended.", 403);
  const d = await parseBody(req, 6000);
  if (d instanceof Response) return d;
  const name = handle(d.handle);
  if (path === "settings") {
    if (!handles.test(name) || reserved.has(name) || (current && current.handle !== name))
      return error(
        "Use an available handle with 3–20 letters, numbers or underscores, starting with a letter.",
        400
      );
    if (
      typeof d.avatar !== "number" ||
      !Number.isInteger(d.avatar) ||
      d.avatar < 0 ||
      d.avatar > 10 ||
      [d.visible, d.guestbook, d.presence].some((x) => typeof x !== "boolean")
    )
      return bad();
    const result = await sql(
      `INSERT OR IGNORE INTO handles(player_id,handle,visible,avatar,show_presence,guestbook,seen_at) VALUES(?,?,?,?,?,?,unixepoch())
      ON CONFLICT(player_id) DO UPDATE SET visible=excluded.visible,avatar=excluded.avatar,show_presence=excluded.show_presence,guestbook=excluded.guestbook,seen_at=unixepoch()
      WHERE handles.handle=excluded.handle AND handles.suspended=0`,
      id,
      name,
      +!!d.visible,
      d.avatar,
      +!!d.presence,
      +!!d.guestbook
    ).run();
    return result.meta.changes ? ok() : error("That handle is already taken.", 409);
  }
  if (path === "reinstate") {
    if (!moderator) return denied();
    const result = await db.batch([
      sql(
        `INSERT INTO social_reports(reporter,target,reason,verdict,reviewer,resolved) SELECT ?,player_id,'Reinstatement','restore',?,unixepoch() FROM handles WHERE suspended=1 AND handle=?`,
        id,
        id,
        name
      ),
      sql("UPDATE handles SET suspended=0 WHERE suspended=1 AND handle=?", name)
    ]);
    return result[1].meta.changes ? ok() : absent();
  }
  if (path === "moderate") {
    if (!moderator) return denied();
    const verdict = field(d.verdict, 12);
    if (!["dismiss", "suspend", "hide", "lock", "restore"].includes(verdict) || !Number.isSafeInteger(d.id))
      return bad();
    const report = await sql(
      "SELECT r.target,r.post,p.kind FROM social_reports r LEFT JOIN social_posts p ON p.id=r.post WHERE r.id=? AND r.verdict IS NULL",
      Number(d.id)
    ).first<{ target: string; post: string | null; kind: string | null }>();
    if (!report || report.target === id) return absent();
    const guard = " AND EXISTS(SELECT 1 FROM social_reports WHERE id=? AND verdict IS NULL)";
    const batch = [];
    if (verdict === "hide" || verdict === "lock") {
      if (!report.post || (verdict === "lock" && report.kind !== "thread")) return bad();
      batch.push(
        sql(
          "UPDATE social_posts SET " + (verdict === "hide" ? "hidden=1" : "locked=2") + " WHERE id=?" + guard,
          report.post,
          Number(d.id)
        )
      );
    }
    if (verdict === "suspend" || verdict === "restore")
      batch.push(
        sql(
          "UPDATE handles SET suspended=? WHERE player_id=?" + guard,
          verdict === "suspend" ? 1 : 0,
          report.target,
          Number(d.id)
        )
      );
    batch.push(
      sql(
        "UPDATE social_reports SET reviewer=?,verdict=?,resolved=unixepoch() WHERE id=? AND verdict IS NULL",
        id,
        verdict,
        Number(d.id)
      )
    );
    const results = await db.batch(batch);
    return results[results.length - 1].meta.changes ? ok() : absent();
  }
  if (path === "unblock")
    return changed(
      sql(
        "DELETE FROM blocks WHERE owner=? AND target=(SELECT player_id FROM handles WHERE handle=?)",
        id,
        name
      )
    );
  if (path === "presence") {
    if (member && current?.show_presence)
      await sql(
        "UPDATE handles SET seen_at=unixepoch() WHERE player_id=? AND seen_at<unixepoch()-45",
        id
      ).run();
    return ok();
  }
  if (!member) return error("Choose a handle and make your profile public first.", 403);
  if (path === "feature") {
    if (d.slot !== "backdrop" && d.slot !== "song") return bad();
    if (d.work === null) {
      await sql("DELETE FROM social_features WHERE owner=? AND slot=?", id, d.slot).run();
      return ok();
    }
    if (typeof d.work !== "string" || !/^[a-f0-9]{32}$/.test(d.work)) return bad();
    return changed(
      sql(
        `INSERT INTO social_features(owner,slot,work)
      SELECT w.owner,${mediaSlot},w.id FROM studio_works w JOIN handles h ON h.player_id=w.owner
      WHERE w.owner=? AND w.id=? AND ${mediaSlot}=? AND ${eligible} AND ${visible}
      ON CONFLICT(owner,slot) DO UPDATE SET work=excluded.work`,
        id,
        d.work,
        d.slot,
        id,
        id
      )
    );
  }
  if (path === "read") {
    await sql("UPDATE social_alerts SET seen=1 WHERE recipient=? AND seen=0", id).run();
    return ok();
  }
  if (path === "top") {
    const names = d.handles;
    if (
      !Array.isArray(names) ||
      names.length > 8 ||
      names.some((n) => typeof n !== "string" || !handles.test(n)) ||
      new Set(names).size !== names.length
    )
      return bad();
    // One batch replaces the lineup only if all choices are still friends.
    const choices = JSON.stringify(names);
    const valid = `(SELECT count(*) FROM json_each(?) j JOIN handles h ON h.handle=j.value JOIN social_links l ON l.owner=? AND l.target=h.player_id WHERE h.visible=1 AND h.suspended=0)=?`;
    const result = await db.batch([
      sql("DELETE FROM social_top WHERE owner=? AND " + valid, id, choices, id, names.length),
      sql(
        `INSERT INTO social_top(owner,target,rank) SELECT ?,h.player_id,j.key+1 FROM json_each(?) j JOIN handles h ON h.handle=j.value WHERE ${valid}`,
        id,
        choices,
        choices,
        id,
        names.length
      )
    ]);
    return result[1].meta.changes === names.length ? ok() : bad();
  }
  const key = field(d.id, 40),
    body = field(d.body, 1000);
  const uuid = crypto.randomUUID();
  if (path === "thread") {
    const title = field(d.title, 90),
      category = field(d.category, 20);
    if (!title || !body || !categories.includes(category)) return bad();
    await sql(
      "INSERT INTO social_posts(id,author,kind,title,category,body) VALUES(?,?,'thread',?,?,?)",
      uuid,
      id,
      title,
      category,
      body
    ).run();
    return json({ id: uuid });
  }
  if (path === "reply") {
    if (!body) return bad();
    return changed(
      sql(
        `INSERT INTO social_posts(id,author,kind,parent,recipient,body)
      SELECT ?,?,'reply',p.id,p.author,? FROM ${postSource} WHERE p.id=? AND p.kind='thread' AND p.hidden=0 AND p.locked=0 AND ${visible}`,
        uuid,
        id,
        body,
        key,
        id,
        id
      )
    );
  }
  if (path === "delete")
    return changed(
      sql(
        "UPDATE social_posts SET hidden=1 WHERE id=? AND (author=? OR (kind='note' AND recipient=?))",
        key,
        id,
        id
      )
    );
  if (path === "lock" && typeof d.locked === "boolean")
    return changed(
      sql(
        "UPDATE social_posts SET locked=? WHERE id=? AND author=? AND kind='thread' AND hidden=0 AND locked<2",
        +d.locked,
        key,
        id
      )
    );
  const t = await targetUser(name);
  if (!t || t.uid === id) return absent();
  const uid = t.uid;
  if (path === "block") return changed(sql("INSERT OR IGNORE INTO blocks VALUES(?,?)", id, uid));
  if (path === "remove")
    return changed(sql("DELETE FROM social_friends WHERE (a=? AND b=?) OR (b=? AND a=?)", id, uid, uid, id));
  if (path === "unfollow")
    return changed(sql("DELETE FROM social_follows WHERE owner=? AND target=?", id, uid));
  if (path === "report") {
    const reason = field(d.reason, 350);
    if (!reason) return bad();
    if (
      key &&
      !(await sql(
        `SELECT 1 FROM social_posts WHERE id=? AND author=? AND hidden=0 AND
      (kind IN ('thread','reply') OR (kind='message' AND recipient=?) OR
      (kind='note' AND EXISTS(SELECT 1 FROM handles h WHERE h.player_id=recipient AND h.guestbook=1 AND ${visible})))`,
        key,
        uid,
        id,
        id,
        id
      ).first())
    )
      return absent();
    await sql(
      "INSERT OR IGNORE INTO social_reports(reporter,target,post,reason) VALUES(?,?,?,?)",
      id,
      uid,
      key || null,
      reason
    ).run();
    return ok();
  }
  if (path === "accept")
    return changed(sql("UPDATE social_friends SET accepted=1 WHERE a=? AND b=? AND accepted=0", uid, id));
  if (path === "request" || path === "follow") {
    const target = path === "request" ? "social_friends(a,b)" : "social_follows(owner,target)";
    return changed(
      sql(
        `INSERT OR IGNORE INTO ${target} SELECT ?,h.player_id FROM handles h WHERE h.player_id=? AND ${visible}`,
        id,
        uid,
        id,
        id
      )
    );
  }
  if (path === "message" || path === "note") {
    if (!body) return bad();
    const room = path === "message" && d.room ? field(d.room, 32) : null;
    if (room !== null && !/^[a-f0-9]{32}$/.test(room)) return bad();
    const rule =
      path === "note"
        ? "h.guestbook=1"
        : "EXISTS(SELECT 1 FROM social_links WHERE owner=? AND target=h.player_id)";
    return changed(
      sql(
        `INSERT INTO social_posts(id,author,kind,recipient,body,room) SELECT ?,?,?,h.player_id,?,? FROM handles h WHERE h.player_id=? AND ${visible} AND ${rule}`,
        uuid,
        id,
        path,
        body,
        room,
        uid,
        id,
        id,
        ...(path === "message" ? [id] : [])
      )
    );
  }
  return absent();
}
