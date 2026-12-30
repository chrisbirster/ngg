import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { player, identityHeaders, post } from "./account";
import "./originals.css";

const originals = [
  {
    id: "buzzengan",
    name: "Buzzengan",
    icon: "🐝",
    theme: "buzz",
    url: "https://buzzengan.com/",
    text: "Bee strategy · 1–4 players",
  },
  {
    id: "xno",
    name: "XNO Football",
    icon: "🏈",
    theme: "football",
    url: "https://xno-football.vortexlabs.workers.dev/",
    text: "Pick a play · Hit the field",
  },
];
type Stats = {
  game: string;
  enabled: boolean;
  linked?: number;
  games?: number;
  wins?: number;
  lastPlayed?: number | null;
  expires?: number;
};
type Pair = { game: string; code: string; expires: number };
const key = (game: string) => "originals/" + game;
export function Originals() {
  const [stats, show] = createSignal<Stats[]>([]);
  const [codes, reveal] = createSignal<Pair[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [notice, tell] = createSignal("");
  let pending = false;
  const find = (game: string) => stats().find((g) => g.game === game);
  const pairing = (game: string) => codes().find((g) => g.game === game && g.expires === find(game)?.expires);
  async function load() {
    const res = await fetch("/api/arcade/originals/status", {
      headers: identityHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw Error("Couldn’t load game connections.");
    const next = (await res.json()) as Stats[];
    show(next);
    reveal((existing) =>
      existing.filter(
        (c) =>
          c.expires > Date.now() / 1000 && next.some((g) => g.game === c.game && g.expires === c.expires),
      ),
    );
  }
  async function refresh() {
    if (pending || !player?.email) return;
    pending = true;
    setBusy(true);
    tell("");
    try {
      await load();
    } catch {
      tell("Game connections are unavailable. You can still play.");
    } finally {
      pending = false;
      setBusy(false);
    }
  }
  async function update(game: string, unlink = false) {
    if (pending) return;
    if (unlink && find(game)?.linked && !confirm("Disconnect this game and erase its imported stats on NGG?"))
      return;
    pending = true;
    setBusy(true);
    tell("");
    try {
      if (unlink) await post(key("unlink"), { game });
      else {
        const code = await post<Omit<Pair, "game">>(key("pair"), { game });
        reveal((existing) => [...existing.filter((c) => c.game !== game), { game, ...code }]);
      }
      await load();
    } catch (e) {
      tell(e instanceof Error ? e.message : "Couldn’t update your connection.");
    } finally {
      pending = false;
      setBusy(false);
    }
  }
  onSettled(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(() => {
      if (codes().length && !document.hidden) void refresh();
    }, 12000);
    onCleanup(() => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    });
  });
  return (
    <section class="lobby-wrap ng-originals" aria-label="NGG originals">
      <div>
        <h2>NGG Originals</h2>
        <small>Open in a new tab with separate profiles and saves.</small>
        <Show when={player?.email}>
          <small>
            Connect a game to keep your match count, wins and last played date here. Only you see these stats.
          </small>
          <button class="orig-action" disabled={busy()} onClick={() => void refresh()}>
            Refresh stats ↻
          </button>
          <Show when={notice()}>
            <small role="alert">{notice()}</small>
          </Show>
        </Show>
      </div>
      <For each={originals}>
        {(g) => {
          const row = () => find(g.id);
          const code = () => pairing(g.id);
          return (
            <div class="orig-card">
              <a class={g.theme} href={g.url} rel="noopener noreferrer" target="_blank">
                <i>{g.icon}</i>
                <div>
                  {g.name}
                  <small>{g.text}</small>
                </div>
                <span>↗</span>
              </a>
              <Show when={row()}>
                <div class="orig-status">
                  <Show when={!row()?.enabled}>
                    <small>Stat sharing is off for this game.</small>
                  </Show>
                  <Show
                    when={row()?.linked}
                    fallback={
                      <Show when={row()?.enabled}>
                        <Show
                          when={code()}
                          fallback={
                            <button class="orig-action" disabled={busy()} onClick={() => update(g.id)}>
                              {row()?.expires && row()!.expires! > Date.now() / 1000
                                ? "Replace pending code"
                                : "Connect game"}
                            </button>
                          }
                        >
                          <small>
                            Enter this code in {g.name} on your own account before{" "}
                            {new Date((code()?.expires || 0) * 1000).toLocaleTimeString()}. Keep it private.
                          </small>
                          <code>{code()?.code}</code>
                          <button class="orig-action" disabled={busy()} onClick={() => update(g.id, true)}>
                            Cancel code
                          </button>
                        </Show>
                      </Show>
                    }
                  >
                    <small>
                      Connected · {row()?.games} played · {row()?.wins} {row()?.wins === 1 ? "win" : "wins"}
                    </small>
                    <Show when={row()?.lastPlayed}>
                      <small>Last played {new Date(row()!.lastPlayed!).toLocaleString()}</small>
                    </Show>
                    <button class="orig-action" disabled={busy()} onClick={() => update(g.id, true)}>
                      Disconnect
                    </button>
                  </Show>
                </div>
              </Show>
            </div>
          );
        }}
      </For>
    </section>
  );
}
