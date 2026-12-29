import { onlineGame } from "../shared/play";
import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { Member } from "./member";
import { checkpoint, record, readSetting, saveSetting, progress, flush, player } from "./account";
import { Cinema, LibraryGame } from "./library";
import { MiniGame } from "./mini";
import { MemeLab } from "./meme";
import "./home.css";
import { Community } from "./community";

import { games, type GameID } from "./catalog";
import { PlayerProfile } from "./profile";
import "./library.css";
import { Sections, Originals } from "./platform";
type Panel = GameID | "meme";
const tabs = ["Picks", "All games", "Bots", "Solo", "Saved", "Favorites"] as const;
type Tab = (typeof tabs)[number];
const quotes = [
  ["Get in, loser.", "We’re gaming."],
  ["Mom, hang up!", "I’m online!"],
  ["Nine lives.", "Zero chill."],
  ["BRB. Zoomies", "at 3 AM."],
  ["The floor", "is dial-up."],
  ["You made", "my Top 8."]
];
const icons = {
  friends:
    "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M8.5 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8Zm7.5.5a4 4 0 0 1 0 7.5m2 3a5 5 0 0 1 4 5v2",
  creators: "m12 2 3 6.5 7 1-5 5 .9 7-5.9-3.3-6 3.3 1-7-5-5 7-1Z",
  forums: "M3 5q0-2 2-2h14q2 0 2 2v10q0 2-2 2h-9l-6 5v-5q-1 0-1-2ZM8 8h8m-8 4h5",
  game: "M7 6h10c2 0 3 2 4 6l1 5c.4 3-2 4-4 2l-3-3H9l-3 3c-2 2-5 1-4-2l1-5c1-4 2-6 4-6ZM6 11h4m-2-2v4m7-1h.15m2.8-2h.15",
  meme: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 14q5 7 10 0M8 9v1m6-1 3 1",
  heart: "M12 21 3.6 12.4C-1.4 7 5 0 10.5 4.7L12 6l1.5-1.3C19 0 25.4 7 20.4 12.4Z",
  dice: "M4 3h16q1 0 1 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 1-2ZM7.4 7.5h.2m8.8 0h.2M12 12h.1m-4.7 4.5h.2m8.8 0h.2",
  play: "M5 4q0-2 1.6-1L20 11q1.5 1 0 2L6.6 21Q5 22 5 20Z",
  close: "M5 5l14 14M19 5 5 19",
  up: "M5 12l7-7 7 7M12 6v14"
};

function Icon(props: { name: keyof typeof icons }) {
  return (
    <svg
      class={"lobby-icon icon-" + props.name}
      aria-hidden="true"
      viewBox="0 0 24 24"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      fill="none"
    >
      <path d={icons[props.name]} />
    </svg>
  );
}

const pixels = {
  heart: "M1 2h3v1h1V2h3v1h1v3H8v1H7v1H6v1H5v1H4V9H3V8H2V7H1V6H0V3h1Z",
  star: "M4 0h2v3h1v1h3v2H7v1H6v3H4V7H3V6H0V4h3V3h1Z",
  alien:
    "M1 1h1v1H1zm7 0h1v1H8zM2 2h1v1H2zm5 0h1v1H7zM2 3h6v1h1v1h1v3H9V6H8v2H2V6H1v2H0V5h1V4h1zm1 1v2h1V4zm3 0v2h1V4zM1 8h2v1H1zm6 0h2v1H7z",
  bolt: "M5 0h4v1H8v1H7v1H6v1h3v1H8v1H7v1H6v1H5v1H4v1H2V9h1V7h1V6H1V5h1V4h1V3h1V1h1Z"
};
function Pixel(props: { name: keyof typeof pixels }) {
  return (
    <svg
      viewBox="0 0 10 10"
      class={"pixel pixel-" + props.name}
      aria-hidden="true"
      shape-rendering="crispEdges"
    >
      <path d={pixels[props.name]} fill="currentColor" fill-rule="evenodd" />
    </svg>
  );
}

function Brand() {
  return (
    <span class="lobby-logo" aria-label="NGG.GG">
      NGG<span>.GG</span>
    </span>
  );
}

function Mascot() {
  const [line, setLine] = createSignal(0);
  return (
    <button
      type="button"
      class="mascot"
      aria-label="Talk to Bongo"
      onClick={() => setLine((i) => (i + 1) % quotes.length)}
    >
      <img
        class="bongo"
        src="/bongo.webp"
        width="1309"
        height="1201"
        alt="Bongo the brown tabby with turquoise headphones, side-eyeing you over a gamepad"
      />
      <span class="quip" aria-live="polite">
        {quotes[line()][0]}
        <br />
        {quotes[line()][1]}
      </span>
      <span class="shine s1" aria-hidden="true" />
      <span class="shine s2" aria-hidden="true" />
    </button>
  );
}

function TurboTap() {
  const [phase, setPhase] = createSignal<"ready" | "wait" | "go" | "early" | "done">("ready");
  const [result, setResult] = createSignal(0);
  const best = () => record("turbo");
  let timer: number | undefined;
  let start = 0;
  onCleanup(() => window.clearTimeout(timer));
  function tap() {
    if (phase() === "go") {
      const ms = Math.max(1, Math.round(performance.now() - start));
      setResult(ms);
      if (!best() || best() > ms) checkpoint("turbo", ms);
      setPhase("done");
    } else if (phase() === "wait") {
      window.clearTimeout(timer);
      setPhase("early");
    } else {
      setPhase("wait");
      timer = window.setTimeout(
        () => {
          start = performance.now();
          setPhase("go");
        },
        1500 + Math.random() * 3000
      );
    }
  }
  return (
    <div class="turbo-zone">
      <p>Tap when the pad turns green. How fast are your paws?</p>
      <button class={"tap-pad tap-" + phase()} onClick={tap}>
        <Pixel name="bolt" />
        <strong aria-live="polite">
          {phase() === "done"
            ? result() + " ms"
            : (
                {
                  ready: "Start",
                  wait: "Wait for it…",
                  go: "Tap!",
                  early: "Too soon!"
                } as Record<string, string>
              )[phase()]}
        </strong>
        <Show when={phase() === "early" || phase() === "done"}>
          <small>Tap to try again</small>
        </Show>
      </button>
      <p>Best time · {best() ? best() + " ms" : "—"}</p>
    </div>
  );
}

function savedGames(): GameID[] {
  try {
    const existing: unknown = JSON.parse(readSetting("ngg.favorites") || "[]");
    if (Array.isArray(existing)) return games.map((g) => g.id).filter((id) => existing.includes(id));
  } catch {
    /* Storage can be disabled in private browsing. */
  }
  return [];
}

export function Home(props: { profile?: boolean }) {
  document.title = "NGG.GG · Next Generation Gaming";
  const [favorites, setFavorites] = createSignal<GameID[]>(savedGames());
  const [temporary, setTemporary] = createSignal(false);
  const [tab, setTab] = createSignal<Tab>(location.hash === "#games" ? "All games" : "Picks");
  const [query, setQuery] = createSignal("");
  const [panel, setPanel] = createSignal<Panel | null>(null);
  let popup!: HTMLDialogElement;
  let library!: HTMLElement;
  onSettled(() => {
    const target = location.hash.slice(1);
    const requested = new URLSearchParams(location.search).get("game");
    const selected = games.find((g) => g.id === requested);
    if (!props.profile && selected && !popup.open) {
      history.replaceState(null, "", location.pathname + location.hash);
      launch(selected.id);
    }
    if (!props.profile && ["games", "friends", "forums", "creators", "watch"].includes(target))
      document.getElementById(target)?.scrollIntoView();
  });
  function like(id: GameID) {
    const before = favorites();
    const next = before.includes(id) ? before.filter((x) => x !== id) : [...before, id];
    setFavorites(next);
    try {
      saveSetting("ngg.favorites", next);
    } catch {
      setTemporary(true);
    }
  }
  function jump(id: string) {
    if (props.profile) {
      location.assign("/#" + id);
      return;
    }
    document.getElementById(id)?.focus();
  }
  function browse(filter: Tab) {
    if (props.profile) {
      jump("games");
      return;
    }
    setQuery("");
    setTab(filter);
    library.scrollIntoView({ block: "start" });
    library.focus({ preventScroll: true });
  }
  function launch(id: Panel) {
    if (id === "tic-tac-toe") {
      location.assign("/arcade");
      return;
    }
    setPanel(id);
    popup.showModal();
    popup.scrollTop = 0;
  }
  const matches = () =>
    games.filter((g) => {
      if (
        query().trim() &&
        ![g.title, g.type, g.id, "keywords" in g ? g.keywords : ""]
          .join(" ")
          .toLowerCase()
          .replace(/[ -]/g, "")
          .includes(query().trim().toLowerCase().replace(/[ -]/g, ""))
      )
        return false;
      if (tab() === "Saved")
        return progress(g.id) != null || (g.id === "tic-tac-toe" && !!player?.rooms.length);
      if (tab() === "Favorites") return favorites().includes(g.id);
      if (tab() === "Picks") return g.engine === "mini" || g.engine === "room";
      if (tab() === "Bots") return g.players.toLowerCase().includes("bot");

      if (tab() === "Solo") return g.players === "Solo";
      return true;
    });
  return (
    <div class="lobby" id="top">
      <header class="lobby-header">
        <div class="lobby-wrap">
          <a href="/" class="brand-home" aria-label="NGG home">
            <Brand />
          </a>
          <nav aria-label="Arcade">
            <button onClick={() => browse("All games")} aria-label="Games">
              <Icon name="game" />
              <span>Games</span>
            </button>
            <button onClick={() => launch("meme")} aria-label="Meme Lab">
              <Icon name="meme" />
              <span>Meme Lab</span>
            </button>
            <button aria-label="Watch" onClick={() => jump("watch")}>
              <Icon name="play" />
              <span>Watch</span>
            </button>
            <For each={["friends", "creators", "forums"] as const}>
              {(id) => (
                <button
                  class={"link-" + id}
                  onClick={() => location.assign(id === "creators" ? "/studio" : "/social?tab=" + id)}
                  aria-label={id[0].toUpperCase() + id.slice(1)}
                >
                  <Icon name={id} />
                  <span>{id[0].toUpperCase() + id.slice(1)}</span>
                </button>
              )}
            </For>
          </nav>
          <div class="lobby-tools">
            <button
              class="roll-game"
              aria-label="Random game"
              onClick={() => launch(games[Math.floor(Math.random() * games.length)].id)}
            >
              <Icon name="dice" />
              <span>Random Game</span>
            </button>
            <Member />
          </div>
        </div>
      </header>
      <Sections />
      <Show when={!props.profile} fallback={<PlayerProfile launch={launch} />}>
        <main class="lobby-main">
          <section class="coast" aria-label="Welcome">
            <div class="lobby-wrap">
              <div class="poster">
                <div class="tag">
                  <i aria-hidden="true" />
                  Next Generation Gaming
                </div>
                <h1>
                  <span>The Internet</span> <span class="sunrise">is fun again!</span>
                </h1>
                <p>Free games. Fresh memes. Zero adulting.</p>
                <div class="cta-row">
                  <button class="play-now" onClick={() => launch("tic-tac-toe")}>
                    <Icon name="play" />
                    Play now
                  </button>
                  <button class="make-meme" onClick={() => launch("meme")}>
                    <Icon name="meme" />
                    Make a meme
                  </button>
                </div>
              </div>
              <Mascot />
            </div>
          </section>
          <div class="ticker" aria-hidden="true">
            <For each={[0, 1, 2]}>
              {() => (
                <div>
                  <Pixel name="heart" /> Free to play <Pixel name="star" /> No downloads{" "}
                  <Pixel name="alien" /> Bongo approved
                  <Pixel name="bolt" /> Powered by catnip
                </div>
              )}
            </For>
          </div>
          <Community />
          <section class="shelf lobby-wrap" id="games" ref={library} tabindex="-1" aria-label="Browse games">
            <div class="shelf-head">
              <h2>
                <Pixel name={tab() === "Favorites" ? "heart" : "bolt"} />
                {tab() === "Picks"
                  ? "Bongo’s Picks"
                  : tab() === "All games"
                    ? "All " + games.length + " games"
                    : tab() === "Saved"
                      ? "Your saves"
                      : tab() === "Bots"
                        ? "Play a bot"
                        : tab()}
              </h2>
              <div class="categories" aria-label="Game filters" role="group">
                <For each={tabs}>
                  {(filter) => (
                    <button
                      aria-pressed={tab() === filter ? "true" : "false"}
                      onClick={() => {
                        setQuery("");
                        setTab(filter);
                      }}
                      aria-label={filter}
                    >
                      {filter === "Favorites" ? <Icon name="heart" /> : filter}
                    </button>
                  )}
                </For>
              </div>
            </div>
            <Show when={tab() !== "Picks"}>
              <div class="finder">
                <input
                  aria-label="Find a game"
                  type="search"
                  placeholder="Find a game or genre…"
                  value={query()}
                  onInput={(e) => setQuery(e.currentTarget.value)}
                />
                <span>{matches().length} games</span>
              </div>
            </Show>
            <Show when={temporary()}>
              <p role="status">Storage is off. Favorites will last until you leave the page.</p>
            </Show>
            <div class="shelf-grid">
              <For
                each={matches()}
                fallback={
                  <div class="empty-shelf">
                    <Pixel name="heart" />
                    <p>
                      {query()
                        ? "No matches yet. Try another name."
                        : tab() === "Favorites"
                          ? "Tap a heart to save a game here."
                          : "Play a round to start saving progress."}
                    </p>
                    <button onClick={() => browse("All games")}>Browse games</button>
                  </div>
                }
              >
                {(g) => (
                  <article class={"game-box box-" + g.id}>
                    <button
                      class="game-link"
                      onClick={() =>
                        tab() === "Saved" && g.id === "tic-tac-toe" && player?.rooms.length
                          ? location.assign("/arcade#" + player.rooms[0].id)
                          : launch(g.id)
                      }
                      aria-label={"Play " + g.title}
                    >
                      <div class="cover">
                        <img loading="lazy" src={"/" + g.id + ".webp"} width="622" height="466" alt="" />
                      </div>
                      <div class="card-copy">
                        <div>
                          <h3>{g.title}</h3>
                          <p>
                            {g.type} <span>·</span> {g.players}
                          </p>
                        </div>
                        <div class="go">
                          <Icon name="play" />
                        </div>
                      </div>
                    </button>
                    <button
                      class="save-game"
                      aria-label={"Favorite " + g.title}
                      aria-pressed={favorites().includes(g.id) ? "true" : "false"}
                      onClick={() => like(g.id)}
                    >
                      <Icon name="heart" />
                    </button>
                    <Show when={onlineGame(g.id)}>
                      <a target="_self" class="ng-online" href={"/play?game=" + g.id}>
                        Play online →
                      </a>
                    </Show>
                  </article>
                )}
              </For>
            </div>
            <Show when={tab() === "Picks"}>
              <button class="see-all" onClick={() => browse("All games")}>
                Explore all {games.length} games →
              </button>
            </Show>
          </section>
          <Originals />
          <Cinema />
        </main>
      </Show>
      <footer class="lobby-wrap">
        <Brand />
        <span>Be kind. Rewind. GG.</span>
        <button onClick={() => window.scrollTo(0, 0)}>
          Back to top <Icon name="up" />
        </button>
      </footer>
      <dialog
        class={"game-popup" + (games.slice(4).some((g) => g.id === panel()) ? " expanded" : "")}
        ref={popup}
        aria-labelledby="popup-title"
        onClose={() => {
          setPanel(null);
          void flush();
        }}
      >
        <div class="popup-title">
          <h2 id="popup-title">
            {panel() === "meme" ? "Meme Lab" : games.find((g) => g.id === panel())?.title}
          </h2>
          <button aria-label="Close" onClick={() => popup.close()}>
            <Icon name="close" />
          </button>
        </div>
        <div class="popup-body">
          <Show when={games.slice(4).some((g) => g.id === panel())}>
            <LibraryGame id={panel() as GameID} />
          </Show>
          <Show when={panel() === "meme"}>
            <MemeLab />
          </Show>
          <Show when={panel() === "snake"}>
            <MiniGame kind="snake" />
          </Show>
          <Show when={panel() === "breaker"}>
            <MiniGame kind="breaker" />
          </Show>
          <Show when={panel() === "turbo"}>
            <TurboTap />
          </Show>
        </div>
      </dialog>
    </div>
  );
}
