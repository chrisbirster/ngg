import { DurableObject } from "cloudflare:workers";
import { onlineGame, phrases, type GameKey, type MatchView } from "../shared/play.ts";
import type { AccountEnv, Session } from "./accounts.ts";
import { error, json, parseBody } from "./http.ts";
import { boardView, move, race, startGame, type Position } from "./play-rules.ts";
import { recordResult } from "./rewards.ts";

type PlayEnv = AccountEnv & { MATCHES: DurableObjectNamespace };
type Command = Record<string, unknown>;
type Caller = Pick<Session, "sessionHash" | "playerId">;
type Room = {
  id: string;
  open: boolean;
  players: string[];
  state: Position;
  version: number;
  revision: number;
  round: number;
  expires: number;
  votes: boolean[];
  scores: number[];
  chat: MatchView["chat"];
  lastChat: number[];
  pending: boolean;
  dirty: boolean;
};
const uuid = () => crypto.randomUUID().replaceAll("-", "");
const missing = () => error("This room is closed or unavailable.", 404);
const denied = () => error("This seat is unavailable.", 403);
const stale = () => error("The board changed. Take another look.", 409);
const status = (r: Room) =>
  r.players.length < 2 ? "waiting" : r.state.winner !== null ? "finished" : "playing";
const seconds = (n: number) => n * 1000;
const week = seconds(7 * 24 * 60 * 60);
const hidden = `NOT EXISTS (SELECT 1 FROM blocks WHERE
 (owner=? AND target IN (m.host,m.guest)) OR (target=? AND owner IN (m.host,m.guest)))
 AND NOT EXISTS (SELECT 1 FROM handles WHERE suspended=1 AND player_id IN (m.host,m.guest))`;
function forward(env: PlayEnv, name: string, action: string, caller: Caller, data: Command, ws = false) {
  const stub = env.MATCHES.get(env.MATCHES.idFromName(name));
  const headers = new Headers({ "x-id": name, "x-member": caller.playerId, "x-session": caller.sessionHash });
  if (ws) headers.set("Upgrade", "websocket");
  return stub.fetch("https://match/" + action, {
    method: ws ? "GET" : "POST",
    headers,
    body: ws ? undefined : JSON.stringify(data),
  });
}
export async function play(req: Request, env: PlayEnv, user: Session, path: string): Promise<Response> {
  const id = user.playerId;
  if (path === "rooms" && req.method === "GET") {
    const rooms = await env.DB.prepare(
      `SELECT m.id,m.game,m.status,CASE WHEN h.visible=1 THEN h.handle ELSE 'Guest' END host,
   (m.host=? OR coalesce(m.guest=?,0)) AS mine,m.open,m.updated FROM match_index m LEFT JOIN handles h ON h.player_id=m.host
   WHERE m.expires>? AND (m.open=1 OR m.host=? OR m.guest=?) AND ${hidden}
   ORDER BY mine DESC,m.updated DESC LIMIT 64`,
    )
      .bind(id, id, Date.now(), id, id, id, id)
      .all();
    return json({ rooms: rooms.results });
  }
  const r = /^rooms\/([a-f0-9]{32})(?:\/(join|move|socket|chat|rematch|close))?$/.exec(path);
  if (!r && path !== "rooms") return missing();
  const action = r ? r[2] || "state" : "create",
    ws = action === "socket";
  if (req.method !== (["socket", "state"].includes(action) ? "GET" : "POST"))
    return error("Method not allowed.", 405);
  if ((ws || req.method === "POST") && req.headers.get("Origin") !== new URL(req.url).origin) return denied();
  if (ws && req.headers.get("Upgrade")?.toLowerCase() !== "websocket")
    return error("WebSocket required.", 426);
  const data = req.method === "POST" ? await parseBody(req, 1024) : {};
  if (data instanceof Response) return data;
  if (r) return forward(env, r[1], action, user, data, ws);
  if (
    !onlineGame(data.game) ||
    !["private", "public", "quick"].includes(String(data.mode)) ||
    typeof data.mode !== "string"
  )
    return error("Choose a game and room type.", 400);
  // Quick requests for one game share a single coordinator, preventing two simultaneous
  // arrivals from both waiting on separate empty tables.
  if (data.game === "draw" && data.mode !== "private") return error("Sketches use private rooms only.", 400);
  if (data.mode === "quick") return forward(env, "queue-" + data.game, "quick", user, data);
  return forward(env, uuid(), "create", user, data);
}

async function allowed(db: D1Database, players: string[], caller: string) {
  const ids = [...new Set([...players, caller])];
  const slots = ids.map(() => "?").join(",");
  const conflict = await db
    .prepare(
      `SELECT 1 FROM blocks WHERE owner IN (${slots}) AND target IN (${slots})
 UNION ALL SELECT 1 FROM handles WHERE player_id IN (${slots}) AND suspended=1 LIMIT 1`,
    )
    .bind(...ids, ...ids, ...ids)
    .first();
  return !conflict;
}
function view(room: Room, who: string, names: string[]): MatchView {
  const seat = room.players.indexOf(who),
    g = room.state,
    ready = room.players.length === 2;
  return {
    id: room.id,
    game: g.game,
    open: room.open,
    status: status(room),
    you: seat,
    names,
    turn: g.turn,
    winner: g.winner,
    version: room.version,
    revision: room.revision,
    round: room.round,
    scores: room.scores,
    votes: room.votes,
    chat: room.chat,
    notes: g.note,
    panels: ready ? boardView(g, seat) : [],
    startIn: Math.max(0, g.start - Date.now()),
  };
}

export class MatchRoom extends DurableObject<PlayEnv> {
  async fetch(req: Request): Promise<Response> {
    const caller = { playerId: req.headers.get("x-member")!, sessionHash: req.headers.get("x-session")! };
    const id = req.headers.get("x-id"),
      action = new URL(req.url).pathname.slice(1);
    if (!id || !caller.playerId || !caller.sessionHash) return denied();
    const data = req.method === "POST" ? await req.json<Command>() : {};
    // Each transition (including an asynchronous block check) runs in a single critical section.
    return this.ctx.blockConcurrencyWhile(async () => {
      if (action === "quick" && onlineGame(data.game) && id === "queue-" + data.game)
        return this.quick(data.game, caller);
      if (!/^[a-f0-9]{32}$/.test(id)) return denied();
      return this.command(id, action, caller, data);
    });
  }
  private async quick(game: GameKey, caller: Caller) {
    const id = caller.playerId;
    const available = await this.env.DB.prepare(
      `SELECT m.id,m.host FROM match_index m
   WHERE m.open=1 AND m.status='waiting' AND m.game=? AND m.expires>? AND ${hidden}
   ORDER BY (m.host=?) ASC,m.updated LIMIT 5`,
    )
      .bind(game, Date.now(), id, id, id)
      .all<{ id: string; host: string }>();
    for (const entry of available.results) {
      const response = await forward(this.env, entry.id, entry.host === id ? "state" : "join", caller, {});
      if (response.ok || ![403, 404, 409].includes(response.status)) return response;
      await response.body?.cancel();
    }
    return forward(this.env, uuid(), "create", caller, { game, mode: "public" });
  }
  private async names(r: Room) {
    const rows = await this.env.DB.prepare(
      "SELECT handle,player_id FROM handles WHERE visible=1 AND suspended=0 AND player_id IN (?,?)",
    )
      .bind(r.players[0], r.players[1] ?? null)
      .all<{ handle: string; player_id: string }>();
    return [0, 1].map((i) => {
      const handle = rows.results.find((x) => x.player_id === r.players[i])?.handle;
      return handle ? "@" + handle : r.players[i] ? (i ? "Pink" : "Aqua") : "Open seat";
    });
  }
  private async command(id: string, action: string, caller: Caller, data: Command): Promise<Response> {
    const kv = this.ctx.storage.kv,
      who = caller.playerId,
      db = this.env.DB;
    let room = kv.get<Room>("room");
    if (room && (room.id !== id || room.expires <= Date.now())) return missing();
    if (action === "create") {
      if (room || !onlineGame(data.game)) return stale();
      room = {
        id,
        players: [who],
        state: startGame(data.game),
        open: data.mode === "public",
        round: 1,
        version: 0,
        revision: 0,
        votes: [false, false],
        scores: [0, 0],
        expires: 0,
        chat: [],
        lastChat: [0, 0],
        pending: false,
        dirty: false,
      };
    }
    if (!room) return missing();
    const r = room,
      seat = r.players.indexOf(who),
      game = r.state.game;
    if (!r.open && seat < 0 && r.players.length === 2) return missing();
    if (!(await allowed(db, r.players, who))) return denied();
    const names = await this.names(r);
    if (action === "state") return json(view(r, who, names));
    if (action === "socket") {
      if (!r.open && seat < 0) return denied();
      const tag = seat < 0 ? "watch" : "seat-" + seat;
      if (this.ctx.getWebSockets(tag).length >= (seat < 0 ? 24 : 4))
        return error("Too many open screens.", 429);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, [tag]);
      server.serializeAttachment(caller);
      server.send(JSON.stringify(view(r, who, names)));
      return new Response(null, { status: 101, webSocket: client });
    }
    if (action === "join") {
      if (seat >= 0) return json(view(r, who, names));
      if (r.players.length !== 1) return stale();
      r.players.push(who);
      r.state = startGame(game);
      names[1] = (await this.names(r))[1];
    } else if (seat < 0) return denied();
    else if (action === "close") {
      if (r.players.length !== 1) return stale();
      await this.expire(r);
      return json({ closed: true });
    } else if (action === "chat") {
      if (!Number.isInteger(data.phrase) || !phrases[data.phrase as number])
        return error("Select a phrase.", 400);
      if (Date.now() - r.lastChat[seat] < 2000)
        return error("Wait a moment before sending another message.", 429);
      r.lastChat[seat] = Date.now();
      r.chat.push({ seat, phrase: data.phrase as number });
      r.chat = r.chat.slice(-8);
    } else if (action !== "create") {
      if (r.players.length !== 2 || data.version !== r.version) return stale();
      if (action === "move") {
        if (typeof data.move !== "string" || !move(r.state, seat, data.move))
          return error("Choose a legal move on your turn.", 409);
        if (r.state.winner !== null) {
          if (r.state.winner !== -1) r.scores[r.state.winner]++;
          r.pending = r.open && !race(game) && game !== "draw";
        }
      } else if (action === "rematch") {
        if (r.state.winner === null || r.votes[seat]) return stale();
        if (r.pending) return error("Still recording this round. Retry in a moment.", 503);
        r.votes[seat] = true;
        if (r.votes.every(Boolean)) {
          r.players.reverse();
          r.scores.reverse();
          r.lastChat.reverse();
          names.reverse();
          r.chat = [];
          r.votes = [false, false];
          r.state = startGame(game);
          r.round++;
        }
      } else return missing();
    }
    r.revision++;
    if (action !== "chat") {
      r.version++;
      r.expires = Date.now() + (r.open && r.players.length === 1 ? seconds(900) : week);
      r.dirty = true;
    }
    // A recoverable outbox keeps the committed move independent of D1 availability.
    kv.put("room", r);
    if (r.dirty || r.pending) {
      await this.ctx.storage.setAlarm(Date.now() + seconds(30));
      await this.persist(r);
    }
    await this.broadcast(r, names);
    return json(view(r, who, names));
  }
  private async persist(r: Room) {
    if (r.pending) {
      try {
        const winner = r.state.winner!;
        await recordResult(
          this.env.DB,
          r.id + ":" + r.round,
          r.state.game,
          r.players[0],
          r.players[1],
          winner < 0 ? null : r.players[winner],
        );
        r.pending = false;
      } catch {
        console.error("Match result waiting for retry");
      }
    }
    if (r.dirty) {
      try {
        await this.env.DB.prepare(
          `INSERT INTO match_index(id,game,host,guest,open,status,updated,expires) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET host=excluded.host,guest=excluded.guest,status=excluded.status,updated=excluded.updated,expires=excluded.expires`,
        )
          .bind(
            r.id,
            r.state.game,
            r.players[0],
            r.players[1] ?? null,
            Number(r.open),
            status(r),
            Date.now(),
            r.expires,
          )
          .run();
        r.dirty = false;
      } catch {
        console.error("Match listing waiting for retry");
      }
    }
    this.ctx.storage.kv.put("room", r);
    await this.ctx.storage.setAlarm(r.pending || r.dirty ? Date.now() + seconds(30) : r.expires);
  }
  private async broadcast(r: Room, names: string[]) {
    const sockets = this.ctx.getWebSockets();
    if (!sockets.length) return;
    // Recheck the authenticated audience before sending any hidden hand. A revoked
    // session or a newly blocked watcher must not continue seeing updates.
    const viewers = sockets.map((ws) => ws.deserializeAttachment() as Caller);
    const slots = viewers.map(() => "?").join(",");
    const eligible = await this.env.DB.prepare(
      `SELECT s.player_id,s.session_hash FROM sessions s
     WHERE s.session_hash IN (${slots}) AND s.expires_at>unixepoch()
     AND NOT EXISTS(SELECT 1 FROM handles WHERE player_id=s.player_id AND suspended=1)
     AND NOT EXISTS(SELECT 1 FROM blocks WHERE
       (owner=s.player_id AND target IN (?,?)) OR (target=s.player_id AND owner IN (?,?)))`,
    )
      .bind(
        ...viewers.map((v) => v.sessionHash),
        r.players[0],
        r.players[1] ?? null,
        r.players[0],
        r.players[1] ?? null,
      )
      .all<{ player_id: string; session_hash: string }>();
    const frames = new Map<number, string>();
    sockets.forEach((ws, i) => {
      try {
        const c = viewers[i],
          seat = r.players.indexOf(c.playerId);
        if (!eligible.results.some((e) => e.player_id === c.playerId && e.session_hash === c.sessionHash)) {
          ws.close(1008, "Session ended");
          return;
        }
        if (!frames.has(seat)) frames.set(seat, JSON.stringify(view(r, c.playerId, names)));
        ws.send(frames.get(seat)!);
      } catch {
        ws.close(1000, "Reconnect to refresh.");
      }
    });
  }
  webSocketMessage(ws: WebSocket) {
    ws.close(1008, "Read-only. Submit moves over HTTP.");
  }
  private async expire(r: Room) {
    await this.env.DB.prepare("DELETE FROM match_index WHERE id=?").bind(r.id).run();
    for (const ws of this.ctx.getWebSockets()) ws.close(1000, "Room closed");
    this.ctx.storage.kv.delete("room");
    await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    return this.ctx.blockConcurrencyWhile(async () => {
      const r = this.ctx.storage.kv.get<Room>("room");
      if (!r) return;
      if (r.pending || r.dirty) await this.persist(r);
      if (!r.pending && !r.dirty && r.expires <= Date.now()) await this.expire(r);
      else if (!r.pending && !r.dirty) await this.ctx.storage.setAlarm(r.expires);
    });
  }
}
