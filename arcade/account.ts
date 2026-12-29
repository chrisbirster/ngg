import { createSignal } from "solid-js";
export interface Player {
  playerId: string;
  name: string;
  email?: string;
  rooms: { id: string; mode: "duel" | "solo" }[];
  saves: Record<string, unknown>;
  profile: Record<string, unknown> | null;
  hasSong: boolean;
  hasWallpaper: boolean;
}
export let player: Player | undefined;
export const [syncStatus, setSyncStatus] = createSignal("");
export const [displayName, setDisplayName] = createSignal("Guest");
const [revision, update] = createSignal(0);
const root = "/api/arcade/";
export const loginToken = location.hash.match(/^#login=([0-9a-f]{64})$/)?.[1];
if (loginToken) history.replaceState(null, "", location.pathname);
window.addEventListener("hashchange", () => {
  if (/^#login=[0-9a-f]{64}$/.test(location.hash)) location.reload();
});
// Other tabs may still show private data or hold the former player's checkpoint queue.
const sessions = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("ngg.sessions") : null;
sessions?.addEventListener("message", () => {
  queue.clear();
  location.reload();
});
export function sessionChanged() {
  sessions?.postMessage("changed");
}
export function identityHeaders(): Record<string, string> {
  return player ? { "X-NGG-Player": player.playerId } : {};
}
export async function post<T>(path: string, body: object = {}, keepalive = false): Promise<T> {
  const response = await fetch(root + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...identityHeaders() },
    body: JSON.stringify(body),
    cache: "no-store",
    keepalive,
    signal: AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Please try again.");
  return result;
}
// Keep each game's most recent checkpoint, even when the network is slower than play.
const queue = new Map<string, object>();
let writing: Promise<void> | undefined,
  timer = 0;
export function flush() {
  clearTimeout(timer);
  timer = 0;
  if (writing) return writing;
  if (!queue.size) return Promise.resolve();
  writing = (async () => {
    const failures = new Set<string>();
    while (queue.size) {
      const next = [...queue].find(([key]) => !failures.has(key));
      if (!next) return;
      const [path, body] = next;
      try {
        await post(path, body, true);
        if (queue.get(path) === body) queue.delete(path);
      } catch (e) {
        setSyncStatus("Unsaved · " + (e instanceof Error ? e.message : "Reconnect to retry."));
        failures.add(path);
      }
    }
    setSyncStatus(player?.email ? "Saved to account" : "Saved for this guest");
  })().finally(() => {
    writing = undefined;
  });
  return writing;
}
function enqueue(path: string, body: object) {
  queue.set(path, body);
  setSyncStatus("Saving…");
  if (!timer)
    timer = window.setTimeout(() => {
      timer = 0;
      void flush();
    }, 380);
}
window.addEventListener("online", () => void flush());
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void flush();
});
window.addEventListener("pagehide", () => void flush());
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});
export function readSetting(key: string) {
  if (!player) return localStorage.getItem(key);
  return JSON.stringify(player.profile?.[key.slice(4)]) ?? null;
}
export function saveSetting(key: string, value: unknown) {
  if (!player) {
    localStorage.setItem(key, JSON.stringify(value));
    return;
  }
  const field = key.slice(4);
  if (field === "name") setDisplayName(String(value));
  player.profile = { ...player.profile, [field]: value };
  enqueue("profile", { profile: player.profile });
}
const local: Record<string, unknown> = {};
export function progress(id: string) {
  revision();
  return (player?.saves ?? local)[id];
}
export function checkpoint(id: string, state: unknown) {
  const data = structuredClone(state);
  (player?.saves ?? local)[id] = data;
  update((n) => n + 1);
  if (player) enqueue("saves/" + id, { data });
  else setSyncStatus("Offline · session only");
}
export function record(id: string) {
  const n = progress(id);
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : 0;
}
export async function bootstrap() {
  try {
    player = await post<Player>("guest");
    setDisplayName(player.name);
    setSyncStatus(player.email ? "Saved to account" : "Saved for this guest");
  } catch {
    setSyncStatus("Offline · reconnect to save");
  }
}
export async function finishWrites() {
  await flush();
  if (queue.size) throw new Error("Couldn’t save your last changes. Retry before signing in or out.");
}
