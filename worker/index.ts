import { videoQueue, videoOrigin, reconcileVideos } from "./video.ts";
import { originals, originalEvents } from "./originals.ts";
import { social } from "./social.ts";
import { play, MatchRoom } from "./play.ts";
import { studio, gameAsset } from "./studio.ts";
import { rewards } from "./rewards.ts";
import { paymentEvent } from "./payments.ts";
export { MatchRoom };
import { ArcadeRoom } from "./room.ts";
import {
  type AccountEnv,
  bootstrap,
  cleanup,
  identify,
  ipLimit,
  logout,
  rememberRoom,
  requestLink,
  saveGame,
  saveProfile,
  throttled,
  verifyLink
} from "./accounts.ts";
import { error, json, parseBody } from "./http.ts";
import { media } from "./media.ts";
export { ArcadeRoom };

interface Env extends AccountEnv {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<ArcadeRoom>;
  MATCHES: DurableObjectNamespace;
}

async function api(request: Request, env: Env, url: URL) {
  if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true });
  const root = "/api/arcade/";
  if (!url.pathname.startsWith(root)) return error("Unknown endpoint.", 404);
  const path = url.pathname.slice(root.length);
  if (path === "stripe/events") return paymentEvent(request, env);
  if (path.startsWith("originals/server/"))
    return originalEvents(request, env, path.slice("originals/server/".length));
  const section = /^(social|studio|play|rewards|originals)\/(.*)$/.exec(path);
  if (section) {
    const [, area, endpoint] = section;
    const write = request.method !== "GET" || request.headers.has("Upgrade");
    if (write && request.headers.get("Origin") !== url.origin) return error("Open NGG on this site.", 403);
    const user = await identify(request, env.DB, url);
    if (!user) return error("Start a guest session first.", 401);
    const current = request.headers.get("X-NGG-Player");
    if (current !== null && current !== user.playerId)
      return error("Account changed. Reload this page.", 409);
    if (write && !(await ipLimit(env.DB, request, area, area === "play" ? 360 : 90, 60))) return throttled();
    if (
      user.email &&
      (await env.DB.prepare("SELECT 1 FROM handles WHERE player_id=? AND suspended=1")
        .bind(user.playerId)
        .first())
    )
      return error("Community access is suspended.", 403);
    if (area === "social") return social(request, env, user, endpoint);
    if (area === "play") return play(request, env, user, endpoint);
    if (area === "studio") return studio(request, env, user, endpoint);
    if (area === "originals") return originals(request, env, user, endpoint);
    return rewards(request, env, user, endpoint);
  }
  const room = /^rooms\/([0-9a-f]{32})(?:\/(join|move|rematch|entry|socket))?$/.exec(path);
  const file = /^media\/(song|wallpaper)$/.exec(path);
  const save = /^saves\/([a-z0-9-]+)$/.exec(path);
  if (
    !room &&
    !file &&
    !save &&
    !["guest", "rooms", "auth/request", "auth/verify", "auth/logout", "profile"].includes(path)
  ) {
    return error("Unknown endpoint.", 404);
  }
  const action = room ? (room[2] ?? "state") : path === "rooms" ? "create" : path;
  const socket = action === "socket";
  const read = socket || action === "state" || action === "entry";
  const methods = file ? ["GET", "PUT", "DELETE"] : [read ? "GET" : "POST"];
  if (!methods.includes(request.method)) return error("Method not allowed.", 405);
  if ((request.method !== "GET" || socket) && request.headers.get("Origin") !== url.origin) {
    return error("Open the game on this site.", 403);
  }
  if (socket && request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return error("Expected a WebSocket.", 426);
  }
  const limit = save ? 33 * 1024 : path === "profile" ? 16 * 1024 : 1024;
  const data = request.method === "POST" ? await parseBody(request, limit) : {};
  if (data instanceof Response) return data;

  const user = await identify(request, env.DB, url);
  // The cookie determines identity. A tab may additionally detect an account switch before reading or writing.
  const expectedPlayer = request.headers.get("X-NGG-Player");
  if (expectedPlayer !== null && expectedPlayer !== user?.playerId) {
    return error("Your account changed. Reload this tab to continue.", 409);
  }
  if (path === "guest") return bootstrap(request, env, url, user);
  if (!user) return error("Reload to start a guest session.", 401);
  switch (path) {
    case "auth/request":
      return requestLink(request, env, url, user, data.email);
    case "auth/verify":
      return verifyLink(request, env, url, user, data.token);
    case "auth/logout":
      return logout(env.DB, url, user);
    case "profile":
      return saveProfile(env.DB, user, data.profile);
  }
  if (file) return media(request, env, user, file[1]);
  if (save) return saveGame(env.DB, user, save[1], data.data);
  if ((action === "create" || action === "join") && !(await ipLimit(env.DB, request, "rooms", 120, 900)))
    return throttled();
  const id = room?.[1] ?? crypto.randomUUID().replaceAll("-", "");
  const stub = env.ROOMS.get(env.ROOMS.idFromName(id));
  // Rebuild the headers so callers cannot pass identity or cookies to a room.
  const headers = new Headers({ "x-room-id": id, "x-player-id": user.playerId });
  if (socket) headers.set("Upgrade", "websocket");
  if (!read) headers.set("Content-Type", "application/json");
  const response = await stub.fetch("https://room/" + action, {
    method: request.method,
    headers,
    body: read ? undefined : JSON.stringify(data)
  });
  const mode = response.headers.get("X-Room-Mode");
  const changed = Number(response.headers.get("X-Room-Updated"));
  if (response.ok && mode && changed && (!read || action === "entry")) {
    // A failed index write cannot undo a move. Entry also repairs a missed write and indexes older M1 rooms.
    await rememberRoom(env.DB, user.playerId, id, mode, changed).catch(() =>
      console.error("Room history unavailable")
    );
  }
  return response;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (env.GAME_ORIGIN && url.origin === env.GAME_ORIGIN) {
      if (env.GAME_ORIGIN === env.AUTH_ORIGIN) return error("Invalid origin.", 403);
      return gameAsset(request, env);
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(request, env, url);
      } catch {
        console.error("Arcade request failed", request.method);
        return error("The arcade is temporarily unavailable. Try again.", 503);
      }
    }
    if (
      url.pathname === "/" ||
      /^\/(?:arcade|play|social|studio|shop|events|u\/[a-zA-Z0-9_-]{1,40}|profile(?:\/pixelvixen)?)\/?$/.test(
        url.pathname
      )
    ) {
      const page = await env.ASSETS.fetch(new Request(new URL("/", url), request));
      const response = new Response(page.body, page);
      const host = env.GAME_ORIGIN;
      const separate = host && new URL(host).origin === host && new URL(host).hostname !== url.hostname;
      const policy =
        response.headers.get("Content-Security-Policy") ||
        "default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' wss: ws:; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
      response.headers.set(
        "Content-Security-Policy",
        policy +
          "; frame-src " +
          ([separate ? host : "", videoOrigin(env)].filter(Boolean).join(" ") || "'none'")
      );
      response.headers.set("Cache-Control", "no-cache");
      return response;
    }
    return env.ASSETS.fetch(request);
  },
  queue: videoQueue,
  async scheduled(_controller, env) {
    await cleanup(env.DB);
    await reconcileVideos(env);
  }
} satisfies ExportedHandler<Env>;
