import { ArcadeRoom } from "./room.ts";
export { ArcadeRoom };

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  ROOMS: DurableObjectNamespace<ArcadeRoom>;
}

const lifetime = 30 * 86400;

function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function error(message: string, status: number) {
  return json({ error: message }, status);
}

async function digest(token: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function identify(request: Request, db: D1Database, bootstrap: boolean) {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);
  const key = local ? "ngg_guest" : "__Host-ngg_guest";
  const raw = request.headers
    .get("Cookie")
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(key + "="))
    ?.slice(key.length + 1);
  let player =
    raw && /^[a-f0-9-]{36}$/.test(raw)
      ? await db
          .prepare("SELECT player_id FROM guests WHERE session_hash = ? AND expires_at > unixepoch()")
          .bind(await digest(raw))
          .first<string>("player_id")
      : null;
  if (!bootstrap) return player;
  const headers: Record<string, string> = {};
  if (!player) {
    player = crypto.randomUUID();
    const token = crypto.randomUUID();
    await db
      .prepare("INSERT INTO guests VALUES (?, ?, unixepoch() + ?)")
      .bind(await digest(token), player, lifetime)
      .run();
    headers["Set-Cookie"] =
      key + "=" + token + "; Path=/; SameSite=Lax; HttpOnly; Max-Age=" + lifetime + (local ? "" : "; Secure");
  }
  return json({ name: "Guest " + player.slice(0, 4).toUpperCase() }, 200, headers);
}

async function api(request: Request, env: Env, url: URL) {
  if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true });

  const root = "/api/arcade/";
  if (!url.pathname.startsWith(root)) return error("Unknown endpoint.", 404);
  const path = url.pathname.slice(root.length);
  const room = /^rooms\/([0-9a-f]{32})(?:\/(join|move|rematch|entry|socket))?$/.exec(path);
  if (!room && path !== "guest" && path !== "rooms") return error("Unknown endpoint.", 404);
  const action = room ? (room[2] ?? "state") : path === "rooms" ? "create" : "guest";
  const socket = action === "socket";
  const post = !socket && action !== "state" && action !== "entry";
  if (request.method !== (post ? "POST" : "GET")) return error("Method not allowed.", 405);
  if ((post || socket) && request.headers.get("Origin") !== url.origin) {
    return error("Open the game on this site.", 403);
  }
  if (socket && request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return error("Expected a WebSocket.", 426);
  }

  let body: string | undefined;
  if (post) {
    if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
      return error("Send JSON.", 415);
    }
    if (Number(request.headers.get("Content-Length")) > 1024) return error("Request too large.", 413);
    body = await request.text();
    if (body.length > 1024) return error("Request too large.", 413);
    try {
      const data = JSON.parse(body);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    } catch {
      return error("Expected a JSON object.", 400);
    }
  }

  const guest = await identify(request, env.DB, action === "guest");
  if (guest instanceof Response) return guest;
  if (!guest) return error("Reload to start a guest session.", 401);

  const id = room?.[1] ?? crypto.randomUUID().replaceAll("-", "");
  const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
  // Rebuild the headers so callers cannot pass identity or cookies to a room.
  const headers = new Headers({ "x-room-id": id, "x-player-id": guest });
  if (socket) headers.set("Upgrade", "websocket");
  if (post) headers.set("Content-Type", "application/json");
  return stub.fetch("https://room/" + action, { method: request.method, headers, body });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(request, env, url);
      } catch (cause) {
        console.error("Arcade request failed", cause);
        return error("The arcade is temporarily unavailable. Try again.", 503);
      }
    }
    if (/^\/(?:arcade|profile\/pixelvixen)\/?$/.test(url.pathname)) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_controller, env) {
    await env.DB.prepare("DELETE FROM guests WHERE expires_at <= unixepoch()").run();
  }
} satisfies ExportedHandler<Env>;
