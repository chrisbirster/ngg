import { Platform } from "./platform";
import { Social } from "./social";
import { startPresence } from "./social-api";
import { Studio } from "./studio";
import { Play } from "./play";
import { Rewards } from "./rewards";
import { bootstrap } from "./account";
import { Member } from "./member";
import { createSignal, For, Show } from "solid-js";
import { render } from "@solidjs/web";
import { createRouter } from "@solidjs/router";
import type { Mark } from "../shared/arcade";
import { createSession } from "./session";
import { Galaxy, Pilot } from "./characters";
import "./styles.css";
import { Home } from "./home";

function Glyph(props: { path: string }) {
  return (
    <svg
      width="20"
      height="20"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-linejoin="round"
      stroke-width="2"
    >
      <path d={props.path} />
    </svg>
  );
}

function Game() {
  document.title = "Tic-Tac-Toe · NGG Arcade";
  const game = createSession();
  const { room, error, busy, invitation, reconnecting } = game;
  const [copied, setCopied] = createSignal("");
  let rules!: HTMLDialogElement;
  let invite!: HTMLInputElement;
  const waiting = () => room()?.status === "waiting";
  const finished = () => room()?.status === "finished";
  const duel = () => room()?.mode === "duel" || !!invitation();
  const voted = () => room()?.rematch.includes(room()!.you);
  const you = () => room()?.you ?? (invitation() ? "O" : "X");
  const ready = () => room()?.status === "playing" && room()?.turn === you() && !busy() && !reconnecting();
  const link = () => location.origin + "/arcade#" + room()?.id;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link());
      setCopied("Copied!");
    } catch {
      invite.focus();
      invite.select();
      setCopied("Link selected");
    }
    window.setTimeout(() => setCopied(""), 2400);
  }

  function status() {
    const r = room();
    if (invitation()) return "Friend challenge";
    if (!r) return error() ? "Room unavailable" : "Connecting…";
    if (reconnecting()) return "Reconnecting…";
    if (waiting()) return "Waiting for a friend";
    if (r.result === "draw") return "It’s a draw!";
    if (r.result) return r.result === r.you ? "You win!" : duel() ? "Friend wins!" : "Nova wins!";
    return r.you === r.turn ? "Your turn" : "Friend’s turn";
  }

  function Player(props: { mark: Mark }) {
    const label = () =>
      props.mark === you() ? "You" : !duel() ? "Nova" : waiting() ? "Open seat" : "Friend";
    return (
      <div class={"player player-" + props.mark}>
        <div class="portrait">
          <Pilot fox={props.mark === "X"} />
        </div>
        <div>
          <div class="who flex items-center justify-center gap-2">
            <i aria-hidden="true" class={"piece " + props.mark} />
            {label()}
            {props.mark === "O" && !duel() && <small>CPU</small>}
          </div>
          <div class="wins">
            {room()?.score[props.mark] ?? 0} {room()?.score[props.mark] === 1 ? "win" : "wins"}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class="arcade">
      <Galaxy />
      <header class="relative flex items-center justify-between">
        <div class="flex items-center gap-4">
          <a class="logo" href="/" aria-label="Back to NGG home">
            NGG<span>.GG</span>
          </a>
          <span class="arcade-label">Arcade</span>
        </div>
        <div class="flex items-center gap-5">
          <button
            class="help flex gap-2 items-center"
            aria-label="How to play"
            onClick={() => rules.showModal()}
          >
            <Glyph path="M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .4-1 1.5M12 17h.01" />
            <span>How to play</span>
          </button>
          <Member />
        </div>
      </header>
      <main class="relative flex flex-col items-center justify-center">
        <h1>Tic-Tac-Toe</h1>
        <div class="status flex items-center justify-center gap-3" role="status">
          <span>Round {room()?.round ?? 1}</span>
          <span>·</span>
          <strong>{status()}</strong>
        </div>
        <div class="stage grid items-center">
          <Player mark="X" />
          <section class="board relative grid grid-cols-3" aria-label="Tic-Tac-Toe board">
            <For each={[0, 1, 2, 3, 4, 5, 6, 7, 8]}>
              {(i) => (
                <button
                  class={"cell " + (room()?.line.includes(i) ? "win" : "")}
                  disabled={!ready() || !!room()?.board[i]}
                  aria-label={"Square " + (i + 1) + ", " + (room()?.board[i] ?? "empty")}
                  onClick={() => game.move(i)}
                >
                  <i aria-hidden="true" class={"piece " + (room()?.board[i] || "ghost " + you())} />
                </button>
              )}
            </For>
            <Show when={waiting() || invitation() || (!room() && error())}>
              <div class="shade absolute inset-0 flex flex-col items-center justify-center text-center">
                <Show when={waiting()}>
                  <h2>Invite a friend</h2>
                  <p>Share this private link to play together.</p>
                  <input
                    aria-label="Room link"
                    value={link()}
                    ref={invite}
                    readonly
                    onClick={() => invite.select()}
                  />
                  <button class="primary" onClick={copyLink}>
                    <Glyph path="M9 9h11v12H9zM15 6V3H4v12h2" />
                    {copied() || "Copy link"}
                  </button>
                </Show>
                <Show when={invitation()}>
                  <h2>You’re invited!</h2>
                  <p>Play as O. Your friend goes first.</p>
                  <button class="primary" disabled={busy()} onClick={game.join}>
                    Join game
                  </button>
                </Show>
                <Show when={!invitation() && !room()}>
                  <h2>Can’t open game</h2>
                  <button class="primary" onClick={() => location.reload()}>
                    Retry
                  </button>
                </Show>
              </div>
            </Show>
          </section>
          <Player mark="O" />
        </div>
        <div class="controls flex items-center justify-center gap-3">
          <Show when={finished()}>
            <button class="primary" disabled={busy() || voted() || reconnecting()} onClick={game.rematch}>
              {voted() ? "Rematch requested" : duel() ? "Rematch" : "Play again"}
            </button>
          </Show>
          <Show when={!duel()}>
            <button
              disabled={busy()}
              class={finished() ? "secondary" : "primary"}
              onClick={() => game.start("duel")}
            >
              <Glyph path="M14 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 7v6m-3-3h6" />
              Play a friend
            </button>
            <Show when={!finished()}>
              <button
                class="secondary"
                disabled={busy() || !room()?.board.some(Boolean)}
                onClick={() => game.start("solo")}
              >
                <Glyph path="M3 4v6h6M3 10a9 9 0 1 1 2 8" />
                Restart
              </button>
            </Show>
          </Show>
          <Show when={duel()}>
            <button disabled={busy()} class="secondary" onClick={() => game.start("solo")}>
              <Glyph path="M10 17l-5-5 5-5M5 12h14" />
              Play solo
            </button>
          </Show>
        </div>
        <Show when={error()}>
          <div class="notice flex items-center gap-3" role="alert">
            {error()}
            <Show when={room() && !reconnecting()}>
              <button onClick={game.dismiss} aria-label="Dismiss">
                ✕
              </button>
            </Show>
            <Show when={!room() || reconnecting()}>
              <a target="_self" href="/">
                New game
              </a>
            </Show>
          </div>
        </Show>
      </main>
      <dialog ref={rules} aria-labelledby="help-title">
        <h2 id="help-title">How to play</h2>
        <p>Take turns picking empty squares. Get three marks in a row, column, or diagonal to win.</p>
        <p>
          Play against Nova or choose <b>Play a friend</b> and send the link to someone on another device or
          browser. The first guest to join gets the second seat.
        </p>
        <p>
          Keep your game link and return in the same browser to resume. Rooms expire after seven days without
          a move or room change.
        </p>
        <p>Play again to keep score and switch who starts. Restart resets the solo score.</p>
        <button class="primary" onClick={() => rules.close()}>
          Got it
        </button>
      </dialog>
    </div>
  );
}

const Router = createRouter({
  routes: [
    { path: "/", component: () => <Home /> },
    { path: "/profile", component: () => <Home profile /> },
    { path: "/profile/pixelvixen", component: () => <Home profile /> },
    {
      path: "/social",
      component: () => (
        <Platform>
          <Social />
        </Platform>
      )
    },
    {
      path: "/u/:handle",
      component: () => (
        <Platform>
          <Social />
        </Platform>
      )
    },
    {
      path: "/studio",
      component: () => (
        <Platform>
          <Studio />
        </Platform>
      )
    },
    {
      path: "/play",
      component: () => (
        <Platform>
          <Play />
        </Platform>
      )
    },
    {
      path: "/events",
      component: () => (
        <Platform>
          <Rewards />
        </Platform>
      )
    },
    {
      path: "/shop",
      component: () => (
        <Platform>
          <Rewards />
        </Platform>
      )
    },
    { path: "/arcade", component: Game }
  ]
});
await bootstrap();
startPresence();
render(() => <Router>{(route) => <>{route.children}</>}</Router>, document.getElementById("app")!);
