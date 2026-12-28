import type { Mode, RoomView } from "./arcade.ts";

// The web app and a native client supply their own authenticated transports.
// Game commands are explicit and carry the exact revision the player saw.
export interface ArcadeTransport {
  request<T>(path: string, payload?: object): Promise<T>;
  subscribe(path: string, receive: (room: RoomView) => void, disconnected: () => void): () => void;
}

export function arcadeClient(transport: ArcadeTransport) {
  const base = "/api/arcade";
  const path = (id: string) => {
    if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("Invalid room link.");
    return base + "/rooms/" + id;
  };
  return {
    guest: () => transport.request<{ name: string }>(base + "/guest", {}),
    create: (mode: Mode) => transport.request<RoomView>(base + "/rooms", { mode }),
    state: (id: string) => transport.request<RoomView>(path(id)),
    // A vacant seat can be previewed without exposing the host's state.
    entry: (id: string) => transport.request<RoomView | null>(path(id) + "/entry"),
    join: (id: string) => transport.request<RoomView>(path(id) + "/join", {}),
    move: (room: RoomView, cell: number) =>
      transport.request<RoomView>(path(room.id) + "/move", { cell, version: room.version }),
    rematch: (room: RoomView) =>
      transport.request<RoomView>(path(room.id) + "/rematch", { version: room.version }),
    watch: (id: string, receive: (room: RoomView) => void, disconnected: () => void) =>
      transport.subscribe(path(id) + "/socket", receive, disconnected)
  };
}
