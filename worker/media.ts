import { type AccountEnv, ipLimit, type Session, throttled } from "./accounts.ts";
import { error, json } from "./http.ts";

// A file extension or a client-supplied MIME type alone must never select the response type.
const images = [
  ["image/jpeg", "jpg", /^\xff\xd8\xff/],
  ["image/png", "png", /^\x89PNG\r\n\x1a\n/],
  ["image/webp", "webp", /^RIFF.{4}WEBP/s]
] as const;
const audio = [
  ["audio/wav", "wav", /^RIFF.{4}WAVE/s],
  ["audio/ogg", "ogg", /^OggS/],
  ["audio/mp4", "m4a", /^.{4}ftyp/s],
  ["audio/aac", "aac", /^\xff[\xf0\xf1\xf8\xf9]/],
  ["audio/mpeg", "mp3", /^(ID3|\xff[\xe0-\xff])/]
] as const;

function fileName(request: Request, fallback: string) {
  try {
    const name = decodeURIComponent(request.headers.get("X-File-Name") || "")
      .split(/[\\/]/)
      .at(-1)
      ?.trim();
    if (name && name.length <= 100 && !/[\u0000-\u001f\u007f]/.test(name)) return encodeURIComponent(name);
  } catch {
    /* Use a safe name for invalid percent encoding. */
  }
  return fallback;
}

export async function media(request: Request, env: AccountEnv, user: Session, slot: string) {
  if (!user.email) return error("Sign in to access profile media.", 401);
  if (!env.MEDIA) return error("Media storage is unavailable.", 503);
  const key = user.playerId + "/" + slot;
  if (request.method === "GET") {
    const file = await env.MEDIA.get(key);
    if (!file) return error("No file saved.", 404);
    return new Response(file.body, {
      headers: {
        "Cache-Control": "private, no-store",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "attachment",
        "Content-Type": file.httpMetadata?.contentType || "application/octet-stream",
        "X-File-Name": file.customMetadata?.name || slot
      }
    });
  }
  if (!(await ipLimit(env.DB, request, "upload", 30, 900))) return throttled();
  if (request.method === "DELETE") {
    await env.MEDIA.delete(key);
    return json({ ok: true });
  }
  const wallpaper = slot === "wallpaper";
  const limit = (wallpaper ? 8 : 20) * 1024 * 1024;
  const size = Number(request.headers.get("Content-Length"));
  if (!Number.isSafeInteger(size) || size <= 0)
    return error("Choose a nonempty file with a known size.", 400);
  if (size > limit) return error("File exceeds the media limit.", 413);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== size) return error("Incorrect file size.", 400);
  const header = String.fromCharCode(...new Uint8Array(bytes, 0, Math.min(12, size)));
  const type = (wallpaper ? images : audio).find(([, , signature]) => signature.test(header));
  if (!type) return error("Unsupported media type.", 415);
  const [contentType, ext] = type;
  await env.MEDIA.put(key, bytes, {
    httpMetadata: { contentType },
    customMetadata: { name: fileName(request, slot + "." + ext) }
  });
  return json({ ok: true });
}
