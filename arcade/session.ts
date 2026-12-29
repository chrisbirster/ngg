import { createSignal, onCleanup, onSettled } from "solid-js";
import { player, identityHeaders } from "./account";
import { arcadeClient } from "../shared/client";
import type { Mode, RoomView } from "../shared/arcade";

class ServerError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const api = arcadeClient({
  async request<T>(path: string, payload?: object) {
    const response = await fetch(path, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json", ...identityHeaders() } : identityHeaders(),
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
    const data = await response.json();
    if (!response.ok) throw new ServerError(response.status, data.error);
    return data as T;
  },
  subscribe(path, receive, disconnected) {
    const url = new URL(path, location.origin);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(url);
    socket.onmessage = (event) => receive(JSON.parse(event.data));
    socket.onclose = disconnected;
    return () => {
      socket.onmessage = null;
      socket.onclose = null;
      socket.close();
    };
  }
});

// An invitation contains a room ID only. Loading a link cannot take an open seat.
export function createSession() {
  const [name, setName] = createSignal("Guest");
  const [room, setRoom] = createSignal<RoomView | null>(null);
  const [invitation, setInvitation] = createSignal("");
  const [error, setError] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [reconnecting, setReconnecting] = createSignal(false);
  let active = "";
  let unsubscribe: (() => void) | undefined;
  let timeout: number | undefined;
  let failures = 0;
  let disposed = false;

  function receive(next: RoomView) {
    const current = room();
    if (active === next.id && (!current || current.id !== next.id || current.version < next.version)) {
      setRoom(next);
    }
  }

  function disconnect() {
    unsubscribe?.();
    window.clearTimeout(timeout);
  }

  function watch() {
    disconnect();
    if (!active || disposed) return;
    unsubscribe = api.watch(
      active,
      (snapshot) => {
        setReconnecting(false);
        failures = 0;
        receive(snapshot);
      },
      () => {
        if (failures >= 5) {
          setError("Connection lost. Reload to reconnect.");
          return;
        }
        setReconnecting(true);
        timeout = window.setTimeout(watch, 500 * 2 ** failures++);
      }
    );
  }

  function enter(next: RoomView) {
    if (disposed) return;
    disconnect();
    failures = 0;
    active = next.id;
    setInvitation("");
    setReconnecting(false);
    history.replaceState(null, "", "/arcade#" + next.id);
    receive(next);
    watch();
  }

  async function run(task: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (err) {
      if (err instanceof ServerError && err.status === 409 && active) {
        // Recover from a move in another tab without repeating a write.
        await api
          .state(active)
          .then(receive)
          .catch(() => {});
      }
      setError(
        err instanceof ServerError ? err.message : "Couldn't reach the arcade. Check your connection."
      );
    } finally {
      setBusy(false);
    }
  }

  function start(mode: Mode) {
    return run(async () => enter(await api.create(mode)));
  }

  onSettled(() => {
    void run(async () => {
      setName((player ?? (await api.guest())).name);
      const id = location.hash.slice(1);
      if (!id) return enter(await api.create("solo"));
      if (!/^[0-9a-f]{32}$/.test(id)) throw new ServerError(400, "This invitation is invalid.");
      const existing = await api.entry(id);
      if (existing) enter(existing);
      else setInvitation(id);
    });
    // A restored page or a new hash needs to resolve membership again.
    const reload = () => location.reload();
    window.addEventListener("hashchange", reload);
    window.addEventListener("online", watch);
    onCleanup(() => {
      window.removeEventListener("hashchange", reload);
      window.removeEventListener("online", watch);
    });
  });
  onCleanup(() => {
    disposed = true;
    disconnect();
  });

  return {
    name,
    room,
    invitation,
    busy,
    error,
    reconnecting,
    start,
    join: () => run(async () => enter(await api.join(invitation()))),
    move: (cell: number) => run(async () => receive(await api.move(room()!, cell))),
    rematch: () => run(async () => receive(await api.rematch(room()!))),
    dismiss: () => setError("")
  };
}
