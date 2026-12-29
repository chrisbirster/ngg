import type { AccountEnv } from "./accounts.ts";
import { error, json } from "./http.ts";

const idPattern = /^[0-9a-f]{32}$/;
export function videoOrigin(env: AccountEnv) {
  const code = env.STREAM_CUSTOMER_CODE;
  return env.STREAM && env.VIDEO_QUEUE && code && /^[a-z0-9]{1,50}$/.test(code)
    ? "https://customer-" + code + ".cloudflarestream.com"
    : "";
}

const released = `w.state='published' AND h.visible=1 AND h.suspended=0
  AND w.kind IN ('video','animation') AND w.mime IN ('video/mp4','video/webm')
  AND w.bytes BETWEEN 1 AND 25165824 AND w.file_key IS NOT NULL`;
const joined = `FROM studio_video j JOIN studio_works w ON w.id=j.work JOIN handles h ON h.player_id=w.owner`;

// R2 is authoritative. A failure to enqueue the optional rendition must not undo a review.
export async function notifyVideo(env: AccountEnv, work: string, publish: boolean) {
  if (!videoOrigin(env)) return;
  try {
    if (publish) {
      const result = await env.DB.prepare(
        `INSERT OR IGNORE INTO studio_video(work)
        SELECT w.id FROM studio_works w JOIN handles h ON h.player_id=w.owner
        WHERE w.id=? AND ${released}`
      )
        .bind(work)
        .run();
      if (!result.meta.changes) return;
    }
    await env.VIDEO_QUEUE!.send({ work });
  } catch {
    console.warn("Stream job unavailable. Original video retained.");
  }
}

// Repair lost deliveries and remove private renditions, including after account privacy changes.
export async function reconcileVideos(env: AccountEnv) {
  if (!videoOrigin(env)) return;
  const due = await env.DB.prepare(
    `SELECT j.work ${joined} WHERE
    NOT (${released}) OR (j.ready=0 AND j.touched<unixepoch()-900)
    ORDER BY j.touched LIMIT 50`
  ).all<{ work: string }>();
  if (due.results.length) await env.VIDEO_QUEUE!.sendBatch(due.results.map((body) => ({ body })));
}

type Job = {
  work: string;
  uid: string | null;
  ready: number;
  attempts: number;
  age: number;
  released: number;
  file_key: string;
  mime: string;
  bytes: number;
};
function readJob(env: AccountEnv, work: string) {
  return env.DB.prepare(
    `SELECT j.work,j.uid,j.ready,j.attempts,unixepoch()-j.touched age,
  (${released}) released,w.file_key,w.mime,w.bytes ${joined} WHERE j.work=?`
  )
    .bind(work)
    .first<Job>();
}

const missing = (err: unknown) => err instanceof Error && err.name === "NotFoundError";
async function removeRemote(env: AccountEnv, id: string) {
  try {
    await env.STREAM!.video(id).delete();
  } catch (err) {
    if (!missing(err)) throw err;
  }
}
async function clearJob(env: AccountEnv, j: Job, retry = false) {
  if (j.uid) await removeRemote(env, j.uid);
  // Never clobber a different delivery's reservation.
  const reset = retry && j.attempts < 3;
  await env.DB.prepare(
    (reset ? "UPDATE studio_video SET uid=NULL,touched=unixepoch()" : "DELETE FROM studio_video") +
      " WHERE work=? AND uid IS ?"
  )
    .bind(j.work, j.uid)
    .run();
  return reset;
}

async function processVideo(env: AccountEnv, work: string): Promise<boolean> {
  const j = await readJob(env, work);
  if (!j) return false;
  if (!j.released) return clearJob(env, j);
  if (j.ready) return false;
  if (j.uid) {
    // Redeliveries only inspect the original upload. Allow time for transcoding.
    let details: StreamVideo;
    try {
      details = await env.STREAM!.video(j.uid).details();
    } catch (err) {
      if (missing(err) && j.age > 600) return clearJob(env, j, true);
      throw err;
    }
    if (
      !details.requireSignedURLs ||
      details.customerCode !== env.STREAM_CUSTOMER_CODE ||
      details.status.state === "error"
    )
      return clearJob(env, j);
    if (!details.readyToStream) return j.age < 900 || clearJob(env, j, !details.uploaded);
    await env.DB.prepare("UPDATE studio_video SET ready=1,touched=unixepoch() WHERE work=? AND uid=?")
      .bind(work, j.uid)
      .run();
    return false;
  }

  // Reserve a signed-only upload BEFORE transferring any bytes. Never pass Stream a
  // portal session, temporary public R2 address or client-supplied source URL.
  const target = await env.STREAM!.createDirectUpload({
    requireSignedURLs: true,
    maxDurationSeconds: 240,
    expiry: new Date(Date.now() + 15 * 60_000).toISOString(),
    meta: { ngg: work }
  });
  if (
    !idPattern.test(target.id) ||
    !/^https:\/\/upload\.videodelivery\.net\/[0-9a-f]{32}$/.test(target.uploadURL)
  )
    throw Error("Unexpected upload target");
  const claim = await env.DB.prepare(
    `UPDATE studio_video SET uid=?,touched=unixepoch(),attempts=attempts+1
      WHERE work=? AND uid IS NULL AND attempts<3`
  )
    .bind(target.id, work)
    .run();
  if (!claim.meta.changes) {
    await removeRemote(env, target.id);
    return false;
  }
  const obj = await env.MEDIA.get(j.file_key);
  if (!obj || obj.size !== j.bytes) return clearJob(env, { ...j, uid: target.id });
  const body = new FormData();
  body.append("file", await obj.blob(), j.mime === "video/webm" ? "video.webm" : "video.mp4");
  const fresh = await readJob(env, work);
  if (!fresh || fresh.uid !== target.id) return false;
  if (!fresh.released) return clearJob(env, fresh);
  const upload = await fetch(target.uploadURL, { method: "POST", body, redirect: "error" });
  await upload.body?.cancel();
  if (!upload.ok) return clearJob(env, fresh, upload.status === 429 || upload.status >= 500);
  return true;
}

export async function videoQueue(batch: MessageBatch, env: AccountEnv) {
  for (const msg of batch.messages) {
    const work = (msg.body as { work?: unknown } | null)?.work;
    if (typeof work !== "string" || !idPattern.test(work)) {
      msg.ack();
      continue;
    }
    try {
      if (!videoOrigin(env) || (await processVideo(env, work))) msg.retry({ delaySeconds: 30 });
      else msg.ack();
    } catch {
      // Upload targets and Stream errors may contain short-lived credentials.
      msg.retry({ delaySeconds: 60 });
    }
  }
}

function playable(env: AccountEnv, work: string, viewer: string) {
  return env.DB.prepare(
    `SELECT j.uid ${joined} WHERE j.work=? AND j.ready=1 AND ${released}
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.owner=? AND b.target=w.owner)
        OR (b.owner=w.owner AND b.target=?))`
  )
    .bind(work, viewer, viewer)
    .first<string>("uid");
}
export async function hasVideo(env: AccountEnv, work: string, viewer: string) {
  return !!videoOrigin(env) && !!(await playable(env, work, viewer));
}

export async function streamPlayer(env: AccountEnv, work: string, viewer: string) {
  const origin = videoOrigin(env);
  const unavailable = () => error("Adaptive playback unavailable. Use the original video.", 404);
  if (!origin) return unavailable();
  const uid = await playable(env, work, viewer);
  if (!uid) return unavailable();
  const handle = env.STREAM!.video(uid);
  const details = await handle.details();
  if (
    !details.requireSignedURLs ||
    !details.readyToStream ||
    details.customerCode !== env.STREAM_CUSTOMER_CODE
  )
    return unavailable();
  const token = await handle.generateToken({
    expiresAt: Math.floor(Date.now() / 1000) + 300,
    downloadable: false
  });
  if (
    !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(token) ||
    (await playable(env, work, viewer)) !== uid
  )
    return unavailable();
  return json({ src: origin + "/" + token + "/iframe" });
}
