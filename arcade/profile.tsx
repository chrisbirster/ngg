import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { games, type GameID } from "./catalog";
import { face, friendFace, friends, Stamp, topEight, ProfileSocial } from "./community";
import { loadMedia, saveMedia, validateMedia, type MediaSlot } from "./profileMedia";
import { readSetting, saveSetting, player, displayName, syncStatus, flush } from "./account";
import "./profile.css";

const backgrounds = [
  { name: "After Hours", url: "/afterhours.webp" },
  { name: "Miami", url: "/sunset.webp" },
  { name: "Cat Club", url: "/spotlight-2.webp" }
];
const colors = ["#ff5ca8", "#52f9ed", "#ffd643", "#c397ff"];
const song = "/afterglow-drive.mp3";
const sampleFavorites: GameID[] = ["snake", "tic-tac-toe", "breaker"];
const about = "Drawing fast cars one pixel at a time.";
const sections = ["Style", "Music", "Top 8", "Games"] as const;
type Section = (typeof sections)[number];
const entries = [
  { id: 0, when: "12m ago", body: "Came for the pixel art. Stayed for the profile song. 🔥" },
  { id: 5, when: "1h ago", body: "Still in your Top 8. Our friendship survives another day 💖" }
];
const paths = {
  edit: "M3 16 16 3l5 5L8 21H3Zm10-10 5 5",
  close: "M5 5l14 14M19 5 5 19",
  sliders:
    "M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0M13 17a2.5 2.5 0 1 0 5 0 2.5 2.5 0 1 0-5 0",
  upload: "M4 14v6h16v-6M12 16V3m-6 6 6-6 6 6",
  heart: "M12 21 3.6 12.4C-1.4 7 5 0 10.5 4.7L12 6l1.5-1.3C19 0 25.4 7 20.4 12.4Z",
  play: "M6 4v16l14-8Z",
  pause: "M6 4h3v16H6zM15 4h3v16h-3z",
  mute: "M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5",
  sound: "M3 9h4l5-5v16l-5-5H3zM16 8q3 4 0 8M19 5q6 7 0 14",
  check: "M4 12l5 5 11-11"
};
function Glyph(p: { icon: keyof typeof paths }) {
  return (
    <svg
      width="19"
      height="19"
      aria-hidden="true"
      viewBox="0 0 24 24"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linejoin="round"
      stroke-linecap="round"
      fill={["play", "pause"].includes(p.icon) ? "currentColor" : "none"}
    >
      <path d={paths[p.icon]} />
    </svg>
  );
}
function load<T>(key: string, fallback: T, valid: (value: T) => boolean) {
  try {
    const value = JSON.parse(readSetting(key) || "null");
    if (valid(value)) return value as T;
  } catch {
    /* Local previews can also run with storage disabled. */
  }
  return fallback;
}
function clock(value: number) {
  return Math.floor(value / 60) + ":" + String(Math.floor(value % 60)).padStart(2, "0");
}

function Soundtrack(p: { url: string; title: string }) {
  const [playing, setPlaying] = createSignal(false);
  const [muted, setMuted] = createSignal(false);
  const [duration, setDuration] = createSignal(0);
  const [position, setPosition] = createSignal(0);
  const [failed, setFailed] = createSignal(false);
  let audio!: HTMLAudioElement;
  onCleanup(() => audio?.pause());
  return (
    <>
      <audio
        ref={audio}
        preload="metadata"
        src={p.url}
        loop
        onEmptied={() => {
          setPlaying(false);
          setPosition(0);
          setDuration(0);
        }}
        onLoadedMetadata={() => {
          setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
          setFailed(false);
        }}
        onTimeUpdate={() => setPosition(audio.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      <div class="pv-record">
        <div class="pv-sleeve">
          <img src={workArt()} alt="" />
          <i class={playing() ? "spinning" : ""} />
        </div>
        <div>
          <strong>{p.title || "Afterglow Drive"}</strong>
          <small>{p.title ? "My music" : "NGG Sounds"}</small>
        </div>
        <button
          class="pv-control"
          aria-label={muted() ? "Unmute" : "Mute"}
          onClick={() => setMuted((audio.muted = !audio.muted))}
        >
          <Glyph icon={muted() ? "mute" : "sound"} />
        </button>
      </div>
      <div class="pv-transport">
        <button
          class="pv-play"
          aria-label={playing() ? "Pause song" : "Play song"}
          onClick={() => {
            if (!audio.paused) audio.pause();
            else audio.play().catch(() => setFailed(true));
          }}
        >
          <Glyph icon={playing() ? "pause" : "play"} />
        </button>
        <div class="pv-track">
          <div class="pv-wave" aria-hidden="true">
            <For each={Array.from({ length: 60 }, (_, i) => i)}>
              {(i) => (
                <i
                  class={position() > 0 && i / 60 <= position() / duration() ? "elapsed" : ""}
                  style={{
                    height:
                      18 + Math.abs(Math.cos(i * 1.54) + Math.sin(i * 0.34) + Math.sin(i * 0.94)) * 28 + "%"
                  }}
                />
              )}
            </For>
          </div>
          <input
            type="range"
            aria-label="Seek song"
            min={0}
            max={duration()}
            step={0.1}
            value={position()}
            disabled={!duration()}
            onInput={(e) => (audio.currentTime = e.currentTarget.valueAsNumber)}
          />
          <span>{clock(position())}</span>
          <span>{clock(duration())}</span>
        </div>
      </div>
      <Show when={failed()}>
        <p role="alert">Couldn’t play this song. Choose a different audio file.</p>
      </Show>
    </>
  );
}
function workArt() {
  return "/spotlight-0.webp";
}

export function PlayerProfile(p: { launch: (game: GameID) => void }) {
  const sample = location.pathname.includes("pixelvixen") && !player?.email;
  const nickname = () => (sample && !player?.profile?.name ? "PixelVixen" : displayName());
  document.title = nickname() + " · NGG.GG";
  const [theme, setTheme] = createSignal(
    load("ngg.theme", 0, (n) => Number.isInteger(n) && !!backgrounds[n])
  );
  const [accent, setAccent] = createSignal(load("ngg.accent", colors[0], (c) => colors.includes(c)));
  const [bio, setBio] = createSignal(
    load<string>(
      "ngg.bio",
      sample ? about : "Ready for one more round.",
      (b) => typeof b === "string" && b.length <= 85
    )
  );
  const [order, setOrder] = createSignal(topEight());
  const [favorites, setFavorites] = createSignal(
    load(
      "ngg.favorites",
      sample ? sampleFavorites : [],
      (list) =>
        Array.isArray(list) &&
        list.length === new Set(list).size &&
        list.every((id) => games.some((game) => game.id === id))
    )
  );
  const [chosen, setChosen] = createSignal(-1);
  const [tab, setTab] = createSignal<Section>("Style");
  const [wall, setWall] = createSignal("");
  const [track, setTrack] = createSignal("");
  const [songName, setSongName] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [member, setMember] = createSignal(0);
  const [likes, setLikes] = createSignal<number[]>([]);
  const [notes, setNotes] = createSignal(
    load<string[]>(
      "ngg.notes",
      [],
      (v) => Array.isArray(v) && v.length <= 10 && v.every((s) => typeof s === "string" && s.length <= 180)
    )
  );
  const [text, setText] = createSignal("");
  let editor!: HTMLDialogElement, visitor!: HTMLDialogElement, note!: HTMLDialogElement;
  let disposed = false;
  function persist(key: string, value: unknown) {
    try {
      saveSetting("ngg." + key, value);
    } catch {
      setError("Storage unavailable. Changes only last until you leave.");
    }
  }
  function replace(slot: MediaSlot, file: File | null) {
    const current = slot === "wallpaper" ? wall() : track();
    if (current) URL.revokeObjectURL(current);
    const url = file ? URL.createObjectURL(file) : "";
    if (slot === "wallpaper") setWall(url);
    else {
      setTrack(url);
      setSongName(file?.name.replace(/\.[^.]+$/, "") || "");
    }
  }
  onSettled(() => {
    for (const slot of ["wallpaper", "song"] as const) {
      loadMedia(slot)
        .then((file) => {
          if (file && !disposed) replace(slot, file);
        })
        .catch(() => setError("Couldn’t load saved media."));
    }
  });
  onCleanup(() => {
    disposed = true;
    if (wall()) URL.revokeObjectURL(wall());
    if (track()) URL.revokeObjectURL(track());
  });
  async function selectFile(slot: MediaSlot, file: File | null, preset?: number) {
    setBusy(true);
    setError("");
    try {
      if (file) await validateMedia(slot, file);
      if (file || (slot === "wallpaper" ? wall() : track())) await saveMedia(slot, file);
      if (disposed) return;
      replace(slot, file);
      if (preset !== undefined) {
        setTheme(preset);
        persist("theme", preset);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save your selection.");
    } finally {
      setBusy(false);
    }
  }
  function chooseFile(input: HTMLInputElement, slot: MediaSlot) {
    const file = input.files?.[0];
    if (file) void selectFile(slot, file);
    input.value = "";
  }
  function customize(which: Section) {
    setTab(which);
    setChosen(-1);
    setError("");
    if (!editor.open) editor.showModal();
    editor.scrollTop = 0;
  }
  function toggleFavorite(id: GameID) {
    const list = favorites().includes(id) ? favorites().filter((i) => i !== id) : [...favorites(), id];
    setFavorites(list);
    persist("favorites", list);
  }
  function pick(id: number) {
    const from = chosen();
    if (from === -1) {
      setChosen(id);
      return;
    }
    const list = order().map((prev) => (prev === from ? id : prev === id ? from : prev));
    setOrder(list);
    setChosen(-1);
    persist("top8", list);
  }
  function editButton(label: Section) {
    return (
      <button class="pv-edit" onClick={() => customize(label)} aria-label={"Edit " + label}>
        <Glyph icon="edit" />
        Edit
      </button>
    );
  }
  function closeButton(el: () => HTMLDialogElement) {
    return (
      <button aria-label="Close" onClick={() => el().close()}>
        <Glyph icon="close" />
      </button>
    );
  }
  return (
    <main class="pv-page" style={{ "--pv-accent": accent() }}>
      <div class="pv-sky" aria-hidden="true">
        <img src={wall() || backgrounds[theme()].url} alt="" />
      </div>
      <div class="pv-inner">
        {(() => {
          try {
            const msg = sessionStorage.getItem("ngg.mediaError");
            sessionStorage.removeItem("ngg.mediaError");
            return msg ? <p role="alert">{msg}</p> : null;
          } catch {
            return null;
          }
        })()}
        <section class="pv-identity">
          <div class="pv-avatar">
            <img src={face(8)} alt="Avatar with pink hair and headphones" />
            <i aria-label="Online" />
          </div>
          <div class="pv-bio">
            <div class="pv-online">
              <i />
              Online now
            </div>
            <h1>
              {nickname()}
              <Stamp kind="star" />
            </h1>
            <div class="pv-handle">
              {sample ? "@pixelvixen" : player?.email ? "NGG member" : "Guest profile"} <b>•</b>{" "}
              {sample ? "Pixel artist" : "Arcade regular"}
            </div>
            <p>{bio()}</p>
          </div>
          <button class="pv-custom" onClick={() => customize("Style")}>
            <Glyph icon="sliders" />
            Customize
          </button>
        </section>
        <div class="pv-grid">
          <section class="pv-box pv-song">
            <div class="pv-heading">
              <h2>
                <svg viewBox="0 0 16 16" class="stamp" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M5 3h4V2h4V1h2v12h-1v1h-3v-1h-1v-2h1v-1h2V5H9v1H7v8H6v1H3v-1H2v-2h1v-1h2z"
                  />
                </svg>
                Profile song
              </h2>
              {editButton("Music")}
            </div>
            <Soundtrack url={track() || song} title={songName()} />
          </section>
          <section class="pv-box pv-games">
            <div class="pv-heading">
              <h2>
                <Stamp kind="star" />
                Favorite games
              </h2>
              {editButton("Games")}
            </div>
            <div class={favorites().length === 4 ? "pv-titles four" : "pv-titles"}>
              <For
                each={favorites()}
                fallback={
                  <button class="pv-add" onClick={() => customize("Games")}>
                    + Pick favorite games
                  </button>
                }
              >
                {(id) => (
                  <button
                    class="pv-cover"
                    aria-label={"Play " + games.find((g) => g.id === id)!.title}
                    onClick={() => p.launch(id)}
                  >
                    <span>
                      <img src={"/" + id + ".webp"} alt="" />
                      <i>
                        <Glyph icon="play" />
                      </i>
                    </span>
                    {games.find((g) => g.id === id)!.title}
                  </button>
                )}
              </For>
            </div>
          </section>
          <Show when={sample} fallback={<ProfileSocial />}>
            <section class="pv-box pv-friends">
              <div class="pv-heading">
                <h2>
                  <Stamp kind="heart" />
                  My Top 8
                </h2>
                {editButton("Top 8")}
              </div>
              <div class="friend-grid">
                <For each={order()}>
                  {(id) => (
                    <button
                      class="friend"
                      onClick={() => {
                        setMember(id);
                        visitor.showModal();
                      }}
                    >
                      <span class="portrait-ring">
                        <img alt="" src={friendFace(id)} />
                        <i class={["Offline", "Away"].includes(friends[id][1]) ? "asleep" : ""} />
                      </span>
                      {friends[id][0]}
                    </button>
                  )}
                </For>
              </div>
            </section>
            <section class="pv-box pv-book">
              <div class="pv-heading">
                <h2>
                  <Stamp kind="chat" />
                  Guestbook
                </h2>
                <button class="pv-edit" onClick={() => note.showModal()}>
                  <Glyph icon="edit" />
                  Leave a note
                </button>
              </div>
              <For each={notes()}>
                {(body, i) => (
                  <div class="pv-note">
                    <img src="/bongo.webp" alt="" />
                    <div>
                      <strong>You</strong> <small>On this device</small>
                      <p>{body}</p>
                    </div>
                    <button
                      class="pv-edit"
                      aria-label="Delete note"
                      onClick={() => {
                        const rest = notes().filter((_, idx) => idx !== i());
                        setNotes(rest);
                        persist("notes", rest);
                      }}
                    >
                      <Glyph icon="close" />
                    </button>
                  </div>
                )}
              </For>
              <For each={entries}>
                {(entry) => (
                  <div class="pv-note">
                    <img src={friendFace(entry.id)} alt="" />
                    <div>
                      <strong>{friends[entry.id][0]}</strong> <small>{entry.when}</small>
                      <p>{entry.body}</p>
                    </div>
                    <button
                      aria-label={"Like note by " + friends[entry.id][0]}
                      aria-pressed={likes().includes(entry.id) ? "true" : "false"}
                      onClick={() =>
                        setLikes((old) =>
                          old.includes(entry.id) ? old.filter((n) => n !== entry.id) : [...old, entry.id]
                        )
                      }
                    >
                      <Glyph icon="heart" />
                    </button>
                  </div>
                )}
              </For>
            </section>
          </Show>
        </div>
      </div>
      <dialog ref={editor} class="game-popup pv-popup" aria-label="Customize profile">
        <div class="popup-title">
          <h2>Customize profile</h2>
          {closeButton(() => editor)}
        </div>
        <div class="popup-body">
          <div class="pv-tabs">
            <For each={sections.filter((s) => sample || s !== "Top 8")}>
              {(name) => (
                <button
                  aria-pressed={tab() === name ? "true" : "false"}
                  disabled={busy()}
                  onClick={() => customize(name)}
                >
                  {name}
                </button>
              )}
            </For>
          </div>
          <Show when={tab() === "Style"}>
            <label class="pv-field">
              Display name
              <input
                maxlength={30}
                value={nickname()}
                onChange={(e) => {
                  const name = e.currentTarget.value.trim();
                  if (name) persist("name", name);
                  else e.currentTarget.value = nickname();
                }}
              />
            </label>
            <h3>Background</h3>
            <div class="pv-presets">
              <For each={backgrounds}>
                {(item, i) => (
                  <button
                    disabled={busy()}
                    aria-pressed={!wall() && theme() === i() ? "true" : "false"}
                    onClick={() => selectFile("wallpaper", null, i())}
                  >
                    <img src={item.url} alt="" />
                    {item.name}
                  </button>
                )}
              </For>
            </div>
            <label class="pv-file">
              <Glyph icon="upload" /> Choose your own image
              <input
                type="file"
                disabled={busy()}
                accept=".jpg,.jpeg,.png,.webp"
                onChange={(e) => chooseFile(e.currentTarget, "wallpaper")}
              />
            </label>
            <small>JPG, PNG or WebP up to 8 MB</small>
            <h3>Accent color</h3>
            <div class="pv-colors">
              <For each={colors}>
                {(color, i) => (
                  <button
                    aria-label={["Pink", "Aqua", "Gold", "Violet"][i()]}
                    aria-pressed={accent() === color ? "true" : "false"}
                    style={{ background: color }}
                    onClick={() => {
                      setAccent(color);
                      persist("accent", color);
                    }}
                  >
                    <Show when={accent() === color}>
                      <Glyph icon="check" />
                    </Show>
                  </button>
                )}
              </For>
            </div>
            <label class="pv-field">
              Bio
              <input
                maxlength={85}
                value={bio()}
                onInput={(e) => {
                  setBio(e.currentTarget.value);
                  persist("bio", e.currentTarget.value);
                }}
              />
            </label>
          </Show>
          <Show when={tab() === "Music"}>
            <h3>Profile song</h3>
            <button
              class="pv-option"
              disabled={busy()}
              aria-pressed={!track() ? "true" : "false"}
              onClick={() => selectFile("song", null)}
            >
              <img src={workArt()} alt="" />
              Afterglow Drive
              <Show when={!track()}>
                <Glyph icon="check" />
              </Show>
            </button>
            <Show when={track()}>
              <p>Selected · {songName()}</p>
            </Show>
            <label class="pv-file">
              <Glyph icon="upload" /> Choose your own song
              <input
                type="file"
                disabled={busy()}
                accept=".mp3,.wav,.m4a,.aac,.ogg"
                onChange={(e) => chooseFile(e.currentTarget, "song")}
              />
            </label>
            <small>MP3, WAV, M4A, AAC or OGG up to 20 MB</small>
            <p>Your uploaded music stays private.</p>
          </Show>
          <Show when={tab() === "Top 8"}>
            <p role="status">
              {chosen() === -1
                ? "Pick a friend to move or replace."
                : "Choose who takes " + friends[chosen()][0] + "’s spot."}
            </p>
            <div class="pv-lineup">
              <For each={order()}>
                {(id, rank) => (
                  <button aria-pressed={chosen() === id ? "true" : "false"} onClick={() => pick(id)}>
                    <img src={friendFace(id)} alt="" />
                    {rank() + 1}. {friends[id][0]}
                  </button>
                )}
              </For>
            </div>
            <h3>More friends</h3>
            <div class="pv-lineup">
              <For each={friends.map((_, i) => i).filter((i) => !order().includes(i))}>
                {(id) => (
                  <button disabled={chosen() === -1} onClick={() => pick(id)}>
                    <img src={friendFace(id)} alt="" />
                    {friends[id][0]}
                  </button>
                )}
              </For>
            </div>
          </Show>
          <Show when={tab() === "Games"}>
            <p>Choose the games that show up on your profile.</p>
            <For each={games}>
              {(g) => (
                <button
                  class="pv-option"
                  aria-pressed={favorites().includes(g.id) ? "true" : "false"}
                  onClick={() => toggleFavorite(g.id)}
                >
                  <img src={"/" + g.id + ".webp"} alt="" />
                  {g.title}
                  <Show when={favorites().includes(g.id)}>
                    <Glyph icon="check" />
                  </Show>
                </button>
              )}
            </For>
          </Show>
          <Show when={error()}>
            <p role="alert">{error()}</p>
          </Show>
          <div class="pv-finish">
            <small>{busy() ? "Checking file…" : syncStatus()}</small>
            <button
              disabled={busy()}
              onClick={() => {
                void flush();
                editor.close();
              }}
            >
              Done
            </button>
          </div>
        </div>
      </dialog>
      <dialog ref={visitor} class="game-popup pv-popup" aria-label="Friend profile">
        <div class="popup-title">
          <h2>Friend profile</h2>
          {closeButton(() => visitor)}
        </div>
        <div class="popup-body profile">
          <img src={friendFace(member())} alt="" />
          <h3>{friends[member()][0]}</h3>
          <small>{friends[member()][1]}</small>
          <p>{friends[member()][2]}</p>
        </div>
      </dialog>
      <dialog ref={note} class="game-popup pv-popup" aria-label="Sign guestbook">
        <div class="popup-title">
          <h2>Sign guestbook</h2>
          {closeButton(() => note)}
        </div>
        <form
          class="popup-body"
          onSubmit={(e) => {
            e.preventDefault();
            if (!text().trim()) return;
            const next = [text().trim(), ...notes()].slice(0, 10);
            setNotes(next);
            persist("notes", next);
            setText("");
            note.close();
          }}
        >
          <label class="pv-field">
            Leave a note
            <textarea maxlength={180} value={text()} onInput={(e) => setText(e.currentTarget.value)} />
          </label>
          <div class="pv-finish">
            <small>Only visible on this device.</small>
            <button disabled={!text().trim()}>Add note</button>
          </div>
        </form>
      </dialog>
    </main>
  );
}
