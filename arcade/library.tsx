import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { games, type GameID } from "./catalog";
import { progress, checkpoint, flush, syncStatus } from "./account";

export function LibraryGame(p: { id: GameID }) {
  let host!: HTMLDivElement;
  let dispose: (() => void) | undefined;
  let closed = false;
  const id = p.id;
  const engine = games.find((g) => g.id === id)?.engine;
  onSettled(() => {
    const bundle =
      engine === "table" ? import("./table") : engine === "action" ? import("./action") : import("./puzzles");
    void bundle
      .then(({ mount }) => {
        if (closed) return;
        host.replaceChildren();
        dispose = mount(host, id, progress(id), (state) => checkpoint(id, state));
      })
      .catch((e) => {
        console.error(e);
        if (!closed) host.textContent = "Couldn’t start this game. Close it and try again.";
      });
  });
  onCleanup(() => {
    closed = true;
    dispose?.();
    void flush();
  });
  return (
    <>
      <div class="play-host" ref={host}>
        Loading game…
      </div>
      <small class="save-state" role="status">
        {syncStatus()}
      </small>
    </>
  );
}
const films = [
  ["Bongo vs. Gravity", "Bongo"],
  ["Midnight Overdrive", "PixelVixen"],
  ["Panic at the Picnic", "MeowMix"]
];
export function Cinema() {
  const [current, setCurrent] = createSignal(0);
  let viewer!: HTMLDialogElement, video!: HTMLVideoElement;
  const [ended, setEnded] = createSignal(false);
  function watch(index: number) {
    setCurrent(index);
    setEnded(false);
    if (!viewer.open) viewer.showModal();
    video.poster = "/shorts/" + (index + 1) + ".webp";
    video.src = "/shorts/" + (index + 1) + ".mp4";
    void video.play().catch(() => {});
  }
  return (
    <section class="cinema shelf lobby-wrap" id="watch" tabindex="-1" aria-label="Watch original shorts">
      <div class="shelf-head">
        <h2>
          <span aria-hidden="true">▶</span> NGG TV
        </h2>
        <a href="/studio?kind=video" class="ng-cta" target="_self">
          Community videos →
        </a>
      </div>
      <div class="film-grid">
        <For each={films}>
          {([title, creator], i) => (
            <button class="film" aria-label={"Watch " + title} onClick={() => watch(i())}>
              <img loading="lazy" width="480" height="270" alt="" src={"/shorts/" + (i() + 1) + ".webp"} />
              <span class="duration">▶ 0:12</span>
              <strong>{title}</strong>
              <small>by {creator}</small>
            </button>
          )}
        </For>
      </div>
      <dialog
        class="game-popup expanded"
        ref={viewer}
        onClose={() => {
          video.pause();
          video.removeAttribute("src");
          video.load();
        }}
        aria-label="NGG TV player"
      >
        <div class="popup-title">
          <h2>{films[current()][0]}</h2>
          <button aria-label="Close video" onClick={() => viewer.close()}>
            ✕
          </button>
        </div>
        <video
          ref={video}
          controls
          playsinline
          onEnded={() => setEnded(true)}
          onPlay={() => setEnded(false)}
          aria-label={films[current()][0]}
        />
        <div class="film-tools">
          <strong>by {films[current()][1]} · Silent short</strong>
          <Show when={ended()}>
            <button onClick={() => watch(current())}>Replay</button>
          </Show>
          <button onClick={() => watch((current() + 1) % films.length)}>Next short →</button>
        </div>
      </dialog>
    </section>
  );
}
