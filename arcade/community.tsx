import { createSignal, For, Show } from "solid-js";
import { readSetting, saveSetting } from "./account";
import "./community.css";

// Fictional profiles and conversations for the homepage preview.
export const friends = [
  ["Glitch", "Online", "I still have the cheat codes on a sticky note."],
  ["Zorbit", "Playing Brick Blitz", "Came for the Wi-Fi. Stayed for the snacks."],
  ["Foxy", "Away", "I’ll trade you two stickers for a rematch."],
  ["Niko", "Online", "Making a game about the last day of summer."],
  ["Skully", "Offline", "High scores are temporary. The group chat is forever."],
  ["Peachy", "In Meme Lab", "I put glitter on everything, even the cursor."],
  ["Ribbit", "Playing Snack Attack", "Unbeaten at the local laundromat arcade."],
  ["BitBot", "Offline", "Powered by AA batteries and compliments."],
  ["JumpKid", "Online", "One more jump."],
  ["MeowMix", "Online", "The cat is on the mixing desk."]
];
const creators = [
  {
    name: "PixelVixen",
    role: "Pixel artist",
    title: "Midnight Overdrive",
    line: "I drew the whole skyline with 24 colors. The license plate took three tries."
  },
  {
    name: "JumpKid",
    role: "Game creator",
    title: "Cloudhop Islands",
    line: "Tiny robot, big jump. I’m making a platformer where every waterfall hides a shortcut."
  },
  {
    name: "MeowMix",
    role: "DJ & animator",
    title: "Cosmic Cat Club",
    line: "A poster for a dance party at the edge of the universe. Headphones recommended."
  }
];
const threads = [
  {
    by: 0,
    time: "2m",
    replies: 42,
    topic: "Show us your gaming setup",
    text: "Post your setup, no cleaning allowed. My monitor is balanced on two strategy guides.",
    reply: "Mine came with a cat. He’s usually standing on the keyboard."
  },
  {
    by: 3,
    time: "8m",
    replies: 28,
    topic: "What’s your first console?",
    text: "I found my old handheld in a shoebox. The batteries are long gone. What did you play first?",
    reply: "A secondhand console with one controller. My brother still owes me a turn."
  },
  {
    by: 5,
    time: "14m",
    replies: 19,
    topic: "Bongo meme battle, round 2",
    text: "This week’s challenge is Bongo on his first day at work. What’s your caption?",
    reply: "“This meeting could have been a nap.”"
  },
  {
    by: 6,
    time: "21m",
    replies: 13,
    topic: "Snack Attack high scores",
    text: "I just hit 150! Is it better to hug the walls or chase the next apple?",
    reply: "Keep an exit open when you turn. I’ve trapped myself at 140 three times."
  },
  {
    by: 4,
    time: "33m",
    replies: 9,
    topic: "Best last-day-of-school game?",
    text: "It’s June. You’ve got a whole summer ahead of you and one game rental. What are you getting?",
    reply: "Something with split screen. Everyone’s coming over."
  },
  {
    by: 1,
    time: "51m",
    replies: 7,
    topic: "Pixel art tips for beginners",
    text: "I want to draw an avatar. How small should I start?",
    reply: "Try a 16 by 16 grid with four colors. Get the silhouette working before you add detail."
  }
];
const glyphs = {
  heart: "M1 2h1V1h3v1h1v1h1V2h1V1h3v1h1v1h1v4h-1v1h-1v1h-1v1H9v1H8v1H7v1H6v-1H5v-1H4v-1H3V9H2V8H1V7H0V3h1Z",
  star: "M6 0h1v2h1v2h1v1h4v1h-1v1h-1v1h-1v2h1v3H9v-1H8v-1H5v1H4v1H2v-3h1V8H2V7H1V6H0V5h4V4h1V2h1Z",
  chat: "M1 1h11v1h1v8h-1v1H6v1H5v1H3v-2H1v-1H0V2h1Zm1 4v2h2V5zm4 0v2h1V5zm3 0v2h2V5z"
};
export function Stamp(props: { kind: keyof typeof glyphs }) {
  return (
    <svg class="stamp" aria-hidden="true" viewBox="0 0 13 13" shape-rendering="crispEdges">
      <path fill="currentColor" fill-rule="evenodd" d={glyphs[props.kind]} />
    </svg>
  );
}
function Arrow(props: { back?: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      stroke-width="2.5"
      stroke-linejoin="round"
      stroke-linecap="round"
    >
      <path d={props.back ? "M12 5l-5 5 5 5" : "M8 5l5 5-5 5"} />
    </svg>
  );
}
export function face(index: number) {
  return "/face-" + index + ".webp";
}
function work(index: number) {
  return "/spotlight-" + index + ".webp";
}

function remember(key: string, value: number[]) {
  try {
    saveSetting(key, value);
  } catch {
    /* Keep editing in memory when storage is disabled. */
  }
}
function restore(key: string, options: number[], fallback: number[]) {
  try {
    const val: unknown = JSON.parse(readSetting(key) || "null");
    if (
      Array.isArray(val) &&
      val.length >= fallback.length &&
      val.every((n) => options.includes(n)) &&
      val.length === new Set(val).size
    )
      return val as number[];
  } catch {
    /* Start with the default lineup. */
  }
  return fallback;
}
const eight = friends.slice(0, 8).map((_, i) => i);
export function friendFace(id: number) {
  return face(id < 8 ? id : id + 1);
}
export function topEight() {
  const ids = restore(
    "ngg.top8",
    friends.map((_, i) => i),
    eight
  );
  return ids.length === 8 ? ids : eight;
}
const featured = creators.map((_, i) => i);
type Panel = "member" | "art" | "list" | "thread";

export function Community() {
  const [order, setOrder] = createSignal(topEight());
  const [edit, setEdit] = createSignal(false);
  const [first, setFirst] = createSignal<number | null>(null);
  const [following, setFollowing] = createSignal(restore("ngg.follows", featured, []));
  const [spot, setSpot] = createSignal(0);
  const [member, setMember] = createSignal(0);
  const [topic, setTopic] = createSignal(0);
  const [panel, setPanel] = createSignal<Panel>("list");
  const [replies, setReplies] = createSignal<Record<number, string[]>>({});
  const [draft, setDraft] = createSignal("");
  const artist = () => creators[spot()];
  const thread = () => threads[topic()];
  const isFollowing = () => following().includes(spot());
  let dialog!: HTMLDialogElement;
  function show(which: Panel) {
    setPanel(which);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  function selectFriend(i: number) {
    if (!edit()) {
      setMember(i);
      show("member");
      return;
    }
    const selected = first();
    if (selected === null) {
      setFirst(i);
      return;
    }
    setOrder(order().map((id) => (id === selected ? i : id === i ? selected : id)));
    setFirst(null);
  }
  function toggleFollow() {
    const next = isFollowing() ? following().filter((i) => i !== spot()) : [...following(), spot()];
    setFollowing(next);
    remember("ngg.follows", next);
  }
  function topics(limit: number) {
    return (
      <div class="topic-list">
        <For each={threads.slice(0, limit)}>
          {(t, i) => (
            <button
              class="topic"
              onClick={() => {
                setTopic(i());
                setDraft("");
                show("thread");
              }}
            >
              <img src={face(t.by)} alt="" />
              <span>
                <strong>{t.topic}</strong>
                <small>
                  {friends[t.by][0]} · {t.time} ago
                </small>
              </span>
              <span class="reply-count">
                <svg
                  width="16"
                  height="16"
                  fill="none"
                  viewBox="0 0 20 20"
                  stroke="currentColor"
                  stroke-width="1.8"
                  aria-hidden="true"
                >
                  <path d="M5 3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9l-5 3v-3a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3Z" />
                </svg>
                {t.replies + (replies()[i()]?.length || 0)}
              </span>
            </button>
          )}
        </For>
      </div>
    );
  }
  return (
    <div class="community lobby-wrap">
      <section id="friends" class="club" aria-label="My Top 8 friends" tabindex="-1">
        <div class="club-heading">
          <h2>
            <Stamp kind="heart" />
            My Top 8
          </h2>
          <button
            class="club-action"
            onClick={() => {
              if (edit()) remember("ngg.top8", order());
              setFirst(null);
              setEdit(!edit());
            }}
          >
            <Show when={!edit()}>
              <svg
                width="15"
                height="15"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="m3 13 11-11 4 4L7 17l-5 1zM12 4l4 4" />
              </svg>
            </Show>
            {edit() ? "Done" : "Edit"}
          </button>
        </div>
        <Show when={edit()}>
          <div class="swap-tip" role="status">
            {first() === null
              ? "Pick two friends to swap places."
              : "Pick a friend to swap with " + friends[first()!][0] + "."}
          </div>
        </Show>
        <div class="friend-grid">
          <For each={order()}>
            {(id) => (
              <button
                class="friend"
                data-selected={first() === id ? "yes" : "no"}
                onClick={() => selectFriend(id)}
              >
                <span class="portrait-ring">
                  <img alt="" src={friendFace(id)} />
                  <i
                    class={["Offline", "Away"].includes(friends[id][1]) ? "asleep" : ""}
                    aria-label={friends[id][1]}
                  />
                </span>
                {friends[id][0]}
              </button>
            )}
          </For>
        </div>
      </section>
      <section id="creators" class="club" aria-label="Featured creators" tabindex="-1">
        <div class="club-heading">
          <h2>
            <Stamp kind="star" />
            Featured Creators
          </h2>
          <div class="turn-page">
            <button
              aria-label="Previous creator"
              onClick={() => setSpot((i) => (i + creators.length - 1) % creators.length)}
            >
              <Arrow back />
            </button>
            <button aria-label="Next creator" onClick={() => setSpot((i) => (i + 1) % creators.length)}>
              <Arrow />
            </button>
          </div>
        </div>
        <button class="featured-art" aria-label={"View " + artist().title} onClick={() => show("art")}>
          <img src={work(spot())} alt={artist().title} />
          <span>{artist().title}</span>
        </button>
        <div class="byline">
          <button
            class="artist-link"
            onClick={() => (spot() === 0 ? location.assign("/profile/pixelvixen") : show("art"))}
          >
            <img src={face(spot() + 8)} alt="" />
            <span aria-live="polite">
              <strong>{artist().name}</strong>
              <small>{artist().role}</small>
            </span>
          </button>
          <button class="follow" aria-pressed={isFollowing() ? "true" : "false"} onClick={toggleFollow}>
            {isFollowing() ? "✓ Following" : "+ Follow"}
          </button>
        </div>
      </section>
      <section id="forums" class="club" aria-label="Forums" tabindex="-1">
        <div class="club-heading">
          <h2>
            <Stamp kind="chat" />
            Hot Forums
          </h2>
          <button class="club-action" onClick={() => show("list")}>
            View all <Arrow />
          </button>
        </div>
        {topics(4)}
      </section>
      <dialog ref={dialog} class="game-popup social-popup" aria-labelledby="community-title">
        <div class="popup-title">
          <h2 id="community-title">
            {
              { member: "Player profile", art: "Creator spotlight", list: "Forums", thread: "Forum thread" }[
                panel()
              ]
            }
          </h2>
          <button aria-label="Close" onClick={() => dialog.close()}>
            <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="2.5">
              <path d="M3 3L17 17M17 3 3 17" />
            </svg>
          </button>
        </div>
        <div class="popup-body">
          <Show when={panel() === "member"}>
            <div class="profile">
              <img src={friendFace(member())} alt="" />
              <h3>{friends[member()][0]}</h3>
              <small>
                #{order().indexOf(member()) + 1} in your Top 8 · {friends[member()][1]}
              </small>
              <p>{friends[member()][2]}</p>
            </div>
          </Show>
          <Show when={panel() === "art"}>
            <div class="profile">
              <img class="art-preview" src={work(spot())} alt={artist().title} />
              <h3>{artist().title}</h3>
              <small>
                {artist().name} · {artist().role}
              </small>
              <p>{artist().line}</p>
              <button class="follow" onClick={toggleFollow}>
                {isFollowing() ? "✓ Following" : "+ Follow"}
              </button>
            </div>
          </Show>
          <Show when={panel() === "list"}>{topics(threads.length)}</Show>
          <Show when={panel() === "thread"}>
            <div class="thread">
              <button class="club-action" onClick={() => show("list")}>
                <Arrow back /> All threads
              </button>
              <h3>{thread().topic}</h3>
              <strong>{friends[thread().by][0]}</strong>
              <p>{thread().text}</p>
              <strong>{friends[(thread().by + 2) % friends.length][0]}</strong>
              <p>{thread().reply}</p>
              <For each={replies()[topic()] || []}>
                {(text) => (
                  <div>
                    <strong>You</strong>
                    <p>{text}</p>
                  </div>
                )}
              </For>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft().trim()) return;
                  setReplies({ ...replies(), [topic()]: [...(replies()[topic()] || []), draft().trim()] });
                  setDraft("");
                }}
              >
                <label>
                  Try a reply <small>Only visible in this preview</small>
                  <textarea
                    placeholder="Your reply…"
                    maxlength={400}
                    value={draft()}
                    onInput={(e) => setDraft(e.currentTarget.value)}
                  />
                </label>
                <button class="follow" disabled={!draft().trim()}>
                  Add reply
                </button>
              </form>
            </div>
          </Show>
        </div>
      </dialog>
    </div>
  );
}
