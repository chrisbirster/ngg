import { DurableObject } from "cloudflare:workers";
import type { Mark } from "../shared/arcade.ts";
import { apply, createRoom, GameError, seat, view, type Room } from "./game.ts";

const lifetime = 7 * 24 * 60 * 60 * 1000;
type Saved = { room: Room; expires: number };

function error(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

export class ArcadeRoom extends DurableObject {
  async fetch(req: Request): Promise<Response> {
    const user = req.headers.get("x-player-id");
    const id = req.headers.get("x-room-id");
    if (!user || !id) return error(403, "Missing room identity.");
    const action = new URL(req.url).pathname.slice(1);
    const read = action === "state" || action === "entry" || action === "socket";
    if (req.method !== (read ? "GET" : "POST")) return error(405, "Method not allowed.");
    const body = read ? {} : await req.json<Record<string, unknown>>().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return error(400, "Invalid request.");

    // Read the request first, then check and commit synchronously on this
    // SQLite-backed object. Two moves can never both consume the same version.
    const kv = this.ctx.storage.kv;
    const saved = kv.get<Saved>("room");
    const version = saved?.room.match.version;
    let room: Room;
    try {
      if (action === "create") {
        if (saved) return error(409, "Room already exists.");
        room = createRoom(id, user, body.mode);
      } else {
        if (!saved || saved.room.match.id !== id || saved.expires <= Date.now()) {
          return error(404, "Room not found or expired.");
        }
        room = saved.room;
        if (action === "entry" && user !== room.players.X && user !== room.players.O) {
          if (room.match.status !== "waiting") return error(409, "This room is full.");
          return Response.json(null, { headers: { "Cache-Control": "no-store" } });
        }
        if (action === "socket") return this.subscribe(req, room, seat(room, user));
        if (action === "join" || action === "move" || action === "rematch") {
          apply(room, user, action, body);
        } else if (action !== "state" && action !== "entry") {
          return error(404, "Unknown room action.");
        }
      }
      const you = seat(room, user);
      const changed = version !== room.match.version;
      const expires = changed ? Date.now() + lifetime : saved!.expires;
      if (changed) {
        kv.put("room", { room, expires });
        if (!saved) await this.ctx.storage.setAlarm(expires);
        this.broadcast(room);
      }
      return Response.json(view(room, you), {
        headers: {
          "Cache-Control": "no-store",
          "X-Room-Updated": String(expires - lifetime),
          "X-Room-Mode": room.match.mode
        }
      });
    } catch (err) {
      if (err instanceof GameError) return error(err.status, err.message);
      throw err;
    }
  }

  private subscribe(req: Request, room: Room, mark: Mark): Response {
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return error(426, "WebSocket required.");
    if (this.ctx.getWebSockets(mark).length >= 4) return error(429, "Too many connections for this seat.");
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [mark]);
    server.send(JSON.stringify(view(room, mark)));
    return new Response(null, { status: 101, webSocket: client });
  }

  private broadcast(room: Room) {
    for (const mark of ["X", "O"] as const) {
      const update = JSON.stringify(view(room, mark));
      for (const ws of this.ctx.getWebSockets(mark)) {
        try {
          ws.send(update);
        } catch {
          // Disconnects during fan-out must not turn a committed move into a failure.
          ws.close(1011, "Reconnect to resume.");
        }
      }
    }
  }

  webSocketMessage(ws: WebSocket) {
    ws.close(1008, "Read-only stream. Use HTTP to send moves.");
  }

  async alarm() {
    const saved = this.ctx.storage.kv.get<Saved>("room");
    if (!saved) return;
    if (saved.expires > Date.now()) {
      await this.ctx.storage.setAlarm(saved.expires);
      return;
    }
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, "Room expired.");
    this.ctx.storage.kv.delete("room");
  }
}
