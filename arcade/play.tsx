import { createSignal, For, Show, onSettled, onCleanup } from "solid-js";
import { identityHeaders, player, post } from "./account";
import {
  onlineGame,
  onlineGames,
  phrases,
  type GameKey,
  type MatchView,
  type Panel,
  type Listing,
} from "../shared/play";
import "./play.css";
import { CueTable } from "./play-cue";

const games = (Object.keys(onlineGames) as GameKey[]).sort((a, b) =>
  item(a).name.localeCompare(item(b).name),
);
function item(game: GameKey) {
  return onlineGames[game];
}
const waiting = "waiting";
const query = () => new URLSearchParams(location.search);

async function read<T>(path: string) {
  const response = await fetch("/api/arcade/play/rooms" + path, {
    headers: identityHeaders(),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error || "The room is unavailable.");
  return value as T;
}
const reason = (e: unknown) => (e instanceof Error ? e.message : "Connection failed. Please try again.");
function Lobby() {
  const requested = query().get("game");
  const [game, pick] = createSignal<GameKey>(onlineGame(requested) ? requested : "four");
  const [rooms, list] = createSignal<Listing[]>([]);
  const [error, warn] = createSignal("");
  const [busy, setBusy] = createSignal(false),
    [loaded, ready] = createSignal(false);
  const [search, find] = createSignal("");
  const [filter, filterBy] = createSignal("Open");
  let active = true,
    fetching = false;
  async function refresh() {
    if (fetching || !active) return;
    fetching = true;
    try {
      const { rooms } = await read<{ rooms: Listing[] }>("");
      if (active) {
        list(rooms);
        ready(true);
      }
    } catch (e) {
      if (active) warn(reason(e));
    } finally {
      fetching = false;
    }
  }
  onSettled(() => {
    void refresh();
    const interval = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 18000);
    onCleanup(() => {
      active = false;
      window.clearInterval(interval);
    });
  });
  async function create(mode: string) {
    if (busy()) return;
    setBusy(true);
    warn("");
    try {
      const match = await post<MatchView>("play/rooms", { game: game(), mode });
      location.assign("/play?room=" + match.id);
    } catch (e) {
      warn(reason(e));
      setBusy(false);
    }
  }
  function choose(g: GameKey) {
    pick(g);
    history.replaceState(null, "", "/play?game=" + g);
  }
  const subset = () =>
    rooms()
      .filter((r) =>
        filter() === "My rooms"
          ? !!r.mine
          : !!r.open && !r.mine && r.status === (filter() === "Open" ? "waiting" : "playing"),
      )
      .sort((a, b) => Number(b.game === game()) - Number(a.game === game()));
  return (
    <div class="duo-lobby">
      <section class="duo-select">
        <div class="duo-poster">
          <img src={"/" + game() + ".webp"} alt="" />
          <div>
            <small class="duo-badge">1 vs 1 • Online</small>
            <h2>{item(game()).name}</h2>
          </div>
        </div>
        <div class="duo-tray">
          <Show when={game() !== "draw"}>
            <button class="duo-hot" disabled={busy()} onClick={() => create("quick")}>
              {busy() ? "Opening…" : "Quick match"}
            </button>
            <button disabled={busy()} onClick={() => create("public")}>
              Host public
            </button>
          </Show>
          <button disabled={busy()} onClick={() => create("private")}>
            Invite friend
          </button>
        </div>
        <p>
          {game() === "draw"
            ? "Sketches use private games only."
            : "Quick match pairs you with a waiting player or opens a public table. Invite friend creates a private game."}
        </p>
        <p>{item(game()).tips}</p>
        <Show when={error()}>
          <p role="alert">{error()}</p>
        </Show>
        <input
          type="search"
          aria-label="Find an online game"
          placeholder={"Search " + games.length + " online games"}
          value={search()}
          onInput={(e) => find(e.currentTarget.value)}
        />
        <div class="duo-games" aria-label="Online games">
          <For
            each={games.filter((g) => item(g).name.toLowerCase().includes(search().trim().toLowerCase()))}
            fallback={<p>No matching titles.</p>}
          >
            {(g) => (
              <button
                class={g === game() ? "duo-chosen" : ""}
                aria-pressed={g === game() ? "true" : "false"}
                onClick={() => choose(g)}
              >
                <img src={"/" + g + ".webp"} alt="" />
                <span>{item(g).name}</span>
              </button>
            )}
          </For>
        </div>
      </section>
      <section class="duo-find">
        <div class="duo-head">
          <h3>Live rooms</h3>
          <button
            class="duo-text"
            onClick={() => {
              warn("");
              void refresh();
            }}
          >
            Refresh ↻
          </button>
        </div>
        <div class="duo-filters">
          <For each={["Open", "Watch", "My rooms"]}>
            {(tab) => (
              <button
                aria-pressed={filter() === tab ? "true" : "false"}
                class={filter() === tab ? "duo-chosen" : ""}
                onClick={() => filterBy(tab)}
              >
                {tab}
              </button>
            )}
          </For>
        </div>
        <Show when={!subset().length}>
          <div class="duo-empty">
            {!loaded()
              ? "Finding rooms…"
              : filter() === "Open"
                ? "No one is waiting right now. Host a table and invite a friend."
                : filter() === "Watch"
                  ? "No public matches in progress."
                  : "Your latest games will appear here."}
          </div>
        </Show>
        <For each={subset()}>
          {(r) => (
            <a class="duo-list" target="_self" href={"/play?room=" + r.id}>
              <img src={"/" + r.game + ".webp"} alt="" />
              <span>
                <strong>{item(r.game).name}</strong>
                <small>
                  {r.host} · {r.status}
                  {r.open ? "" : " · Private"}
                </small>
              </span>
              <b>{r.mine ? "Open" : r.status === "playing" ? "Watch" : "Join"} →</b>
            </a>
          )}
        </For>
        <p>
          Public tables are open to spectators. Both players must be signed in to earn ranked results. Private
          matches and reaction or typing races are practice only.
        </p>
      </section>
    </div>
  );
}
type Choice = NonNullable<Panel["cells"][number]["choices"]>[number];
function Grid(props: { panel: Panel; game: GameKey; busy: boolean; send: (key: string) => void }) {
  const panel = props.panel;
  const [selected, pick] = createSignal(-1);
  const [ambiguous, choices] = createSignal<Choice[]>([]);
  const routes = (to: number) => (panel.cells[selected()]?.choices ?? []).filter((m) => m.to === to);
  function press(i: number) {
    const cell = panel.cells[i],
      legal = routes(i);
    choices([]);
    if (cell.move) props.send(cell.move);
    else if (legal.length > 1) choices(legal);
    else if (legal.length) props.send(legal[0].move);
    else if (cell.choices) pick(selected() === i ? -1 : i);
  }
  return (
    <div class={"duo-section duo-" + props.game}>
      <Show when={panel.title}>
        <div class="duo-prompt">{panel.title}</div>
      </Show>
      <div
        class={"duo-grid duo-" + (panel.shape || "tiles")}
        style={{ "grid-template-columns": "repeat(" + panel.cols + ",minmax(0,1fr))" }}
      >
        <For each={panel.cells.map((c, i) => ({ c, i }))}>
          {({ c, i }) => (
            <button
              type="button"
              class={
                "duo-tile duo-tint" +
                (c.tint || 0) +
                (c.hot || selected() === i ? " duo-hot-cell" : "") +
                (routes(i).length ? " duo-target" : "")
              }
              disabled={props.busy || (!c.move && !c.choices && !routes(i).length)}
              style={
                props.game === "jigsaw"
                  ? {
                      "background-image": "linear-gradient(#0002,#0005),url('/bongo.webp')",
                      "background-size": "400% 400%",
                      "background-position":
                        (((Number(c.text) - 1) % 4) * 100) / 3 +
                        "% " +
                        (Math.floor((Number(c.text) - 1) / 4) * 100) / 3 +
                        "%",
                    }
                  : undefined
              }
              aria-label={c.hint || c.text || "Cell " + (i + 1)}
              onClick={() => press(i)}
            >
              {c.text || (routes(i).length ? "•" : "")}
            </button>
          )}
        </For>
      </div>
      <Show when={ambiguous().length > 0}>
        <div class="duo-tray">
          <For each={ambiguous()}>{(m) => <button onClick={() => props.send(m.move)}>{m.label}</button>}</For>
        </div>
      </Show>
    </div>
  );
}
function Match(props: { id: string }) {
  const [room, set] = createSignal<MatchView>(),
    [error, warn] = createSignal("");
  const [busy, sending] = createSignal(false),
    [connected, link] = createSignal(false);
  const [copied, copy] = createSignal(false),
    [go, ready] = createSignal(false);
  const [guess, spell] = createSignal("");
  const [phrase, type] = createSignal(""),
    [muted, mute] = createSignal(false);
  const r = () => room()!;
  const endpoint = "/" + props.id;
  const spectator = () => r().you < 0;
  const ongoing = () => r().status === "playing";
  const finished = () => r().status === "finished";
  const racing = () => r().game === "turbo" || r().game === "typing";
  const invite = () => location.origin + "/play?room=" + props.id;
  let socket: WebSocket | undefined,
    retry: number | undefined,
    clock: number | undefined,
    stopped = false,
    attempts = 0;
  let share!: HTMLInputElement;
  let latest: MatchView | undefined;
  function receive(next: MatchView) {
    if (stopped || next.id !== props.id || next.revision < (latest?.revision ?? 0)) return;
    const old = latest;
    if (!old || old.round !== next.round || old.status !== next.status) {
      type("");
      window.clearTimeout(clock);
      ready(next.startIn <= 0);
      if (next.startIn > 0) clock = window.setTimeout(() => ready(true), next.startIn);
    }
    if (old && next.version !== old.version) spell("");
    if (old && next.version === old.version) next.panels = old.panels;
    if (!old || next.revision > old.revision) {
      latest = next;
      set(next);
    }
  }
  function watch() {
    if (stopped || socket || !latest || (!latest.open && latest.you < 0)) return;
    window.clearTimeout(retry);
    const url = new URL("/api/arcade/play/rooms" + endpoint + "/socket", location.origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(url);
    socket.onmessage = (e) => {
      attempts = 0;
      link(true);
      receive(JSON.parse(e.data));
    };
    socket.onclose = (e) => {
      socket = undefined;
      if (stopped) return;
      link(false);
      if (e.code === 1008 || e.code === 1000 || attempts >= 5) {
        warn("Room connection ended. Reload to check your seat.");
        return;
      }
      retry = window.setTimeout(watch, 600 * 2 ** attempts++);
    };
  }
  async function initialize() {
    if (!/^[0-9a-f]{32}$/.test(props.id)) {
      warn("Invalid room invitation.");
      return;
    }
    try {
      receive(await read<MatchView>(endpoint));
      watch();
    } catch (e) {
      warn(reason(e));
    }
  }
  onSettled(() => {
    void initialize();
  });
  onCleanup(() => {
    stopped = true;
    socket?.close();
    window.clearTimeout(retry);
    window.clearTimeout(clock);
  });
  async function act(action: string, data: object = {}) {
    if (busy()) return;
    sending(true);
    warn("");
    try {
      const result = await post<MatchView>("play/rooms" + endpoint + "/" + action, {
        version: r().version,
        ...data,
      });
      if (action === "close") {
        location.assign("/play");
        return;
      }
      receive(result);
      if (action === "join") watch();
    } catch (e) {
      warn(reason(e));
      await read<MatchView>(endpoint)
        .then(receive)
        .catch(() => {});
    } finally {
      sending(false);
    }
  }
  async function shareLink() {
    try {
      await navigator.clipboard.writeText(invite());
      copy(true);
    } catch {
      share.focus();
      share.select();
      warn("Link selected. Copy it to share.");
    }
  }
  function announce() {
    if (r().status === waiting) return spectator() ? "You’re invited!" : "Waiting for a rival";
    if (finished()) {
      if (r().winner === -1) return "It’s a draw!";
      return r().winner === r().you ? "You win!" : r().names[r().winner!] + " wins!";
    }
    if (racing()) return go() ? "Go!" : "Get ready…";
    return r().turn === r().you ? "Your turn" : r().names[r().turn] + " to play";
  }
  const send = (move: string) => act("move", { move });
  return (
    <>
      <div class="duo-head">
        <a class="duo-text" target="_self" href="/play">
          ← All rooms
        </a>
        <Show when={room()}>
          <span class="duo-badge">
            {r().open ? "Public" : "Private"} ·{" "}
            {spectator() && !r().open ? "Invite" : connected() ? "Connected" : "Connecting…"}
          </span>
        </Show>
      </div>
      <Show when={error()}>
        <p role="alert">
          {error()}{" "}
          <button class="duo-text" onClick={() => location.reload()}>
            Reload
          </button>
        </p>
      </Show>
      <Show when={room()} fallback={<p>{error() ? "" : "Opening room…"}</p>}>
        <div class="duo-match">
          <section class="duo-table">
            <div class="duo-heading">
              <img src={"/" + r().game + ".webp"} alt="" />
              <div>
                <small>
                  Round {r().round}
                  {spectator() && r().status !== waiting ? " · Spectating" : ""}
                </small>
                <h2>{item(r().game).name}</h2>
              </div>
            </div>
            <div class="duo-seats">
              <For each={[0, 1]}>
                {(i) => (
                  <div class={"duo-tint" + (i + 1) + (ongoing() && r().turn === i ? " duo-turn" : "")}>
                    <span>
                      {r().names[i]}
                      {i === r().you ? " (you)" : ""}
                    </span>
                    <strong>{r().scores[i]}</strong>
                  </div>
                )}
              </For>
            </div>
            <h3 role="status">{announce()}</h3>
            <Show when={r().status === waiting}>
              <Show
                when={spectator()}
                fallback={
                  <>
                    <p>
                      {r().open
                        ? "Players can join from the public lobby for 15 minutes."
                        : "Send your private link to one friend to start."}
                    </p>
                    <button disabled={busy()} class="duo-text" onClick={() => act("close")}>
                      Close room
                    </button>
                  </>
                }
              >
                <button class="duo-hot" disabled={busy()} onClick={() => act("join")}>
                  Join game
                </button>
              </Show>
            </Show>
            <Show when={finished() && !spectator()}>
              <button class="duo-hot" disabled={busy() || r().votes[r().you]} onClick={() => act("rematch")}>
                {r().votes[r().you]
                  ? "Waiting for rival…"
                  : r().votes[1 - r().you]
                    ? "Accept rematch"
                    : "Rematch"}
              </button>
            </Show>
            <Show when={r().notes}>
              <p>{r().notes}</p>
            </Show>
            <Show when={ongoing() && r().game === "turbo" && !spectator()}>
              <button
                class={"duo-tap " + (go() ? "duo-hot" : "")}
                disabled={busy() || !connected()}
                onClick={() => send("tap")}
              >
                {go() ? "TAP NOW!" : "Wait for green…"}
              </button>
            </Show>
            <For each={r().panels}>
              {(panel) =>
                panel.table ? (
                  <CueTable
                    panel={panel}
                    available={ongoing() && r().turn === r().you && !busy() && connected()}
                    send={send}
                  />
                ) : (
                  <Grid game={r().game} panel={panel} busy={busy() || !connected()} send={send} />
                )
              }
            </For>
            <Show when={ongoing() && (r().game === "word" || r().game === "pop") && r().turn === r().you}>
              <form
                class="duo-tray"
                onSubmit={(e) => {
                  e.preventDefault();
                  void send(guess());
                }}
              >
                <input
                  autocomplete="off"
                  spellcheck={false}
                  aria-label="Your word"
                  maxlength={r().game === "word" ? 5 : 7}
                  placeholder={r().game === "word" ? "Guess five letters" : "Enter three or more letters"}
                  value={guess()}
                  onInput={(e) => spell(e.currentTarget.value.toUpperCase())}
                />
                <button
                  disabled={busy() || !connected() || guess().length < (r().game === "word" ? 5 : 3)}
                  class="duo-hot"
                >
                  Submit word
                </button>
              </form>
            </Show>
            <Show when={ongoing() && r().game === "typing" && !spectator()}>
              <form
                class="duo-tray"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (go() && phrase() === r().panels[0].cells[0].text) void send(phrase());
                }}
              >
                <input
                  autocomplete="off"
                  spellcheck={false}
                  maxlength={100}
                  placeholder="Type here"
                  aria-label="Type the phrase"
                  disabled={!go() || !connected()}
                  value={phrase()}
                  onInput={(e) => type(e.currentTarget.value)}
                />
                <button
                  disabled={busy() || !go() || phrase() !== r().panels[0].cells[0].text}
                  class="duo-hot"
                >
                  Finish
                </button>
              </form>
            </Show>
          </section>
          <aside class="duo-rail">
            <section>
              <h3>How to play</h3>
              <p>{item(r().game).tips}</p>
            </section>
            <Show when={!spectator() && (r().status === waiting || r().open)}>
              <section>
                <h3>{r().status === waiting ? "Invite a friend" : "Share spectator link"}</h3>
                <div class="duo-tray">
                  <input
                    aria-label="Room link"
                    ref={share}
                    readonly
                    value={invite()}
                    onClick={() => share.select()}
                  />
                  <button onClick={shareLink}>{copied() ? "Copied!" : "Copy link"}</button>
                </div>
                <Show when={player?.email && r().status === waiting}>
                  <a class="duo-text" target="_self" href={"/social?tab=messages&room=" + props.id}>
                    Invite from friends →
                  </a>
                </Show>
              </section>
            </Show>
            <section>
              <div class="duo-head">
                <h3>Quick chat</h3>
                <button class="duo-text" onClick={() => mute(!muted())}>
                  {muted() ? "Unmute" : "Mute"}
                </button>
              </div>
              <Show when={!muted()}>
                <div class="duo-log" aria-live="polite">
                  <For each={r().chat.slice(-4)}>
                    {(entry) => (
                      <div>
                        <b class={"duo-tint" + (entry.seat + 1)}>{r().names[entry.seat]}</b>{" "}
                        {phrases[entry.phrase]}
                      </div>
                    )}
                  </For>
                </div>
                <Show when={!spectator()} fallback={<p>Spectators can read the chat.</p>}>
                  <div class="duo-phrases">
                    <For each={phrases}>
                      {(text) => (
                        <button
                          disabled={busy() || !connected()}
                          onClick={() => act("chat", { phrase: phrases.indexOf(text) })}
                        >
                          {text}
                        </button>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </section>
          </aside>
        </div>
      </Show>
    </>
  );
}

export function Play() {
  const id = query().get("room");
  document.title = "Live rooms · NGG Arcade";
  return (
    <div class="duo">
      <Show when={id} fallback={<Lobby />}>
        <Match id={id!} />
      </Show>
    </div>
  );
}
