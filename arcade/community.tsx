import { createSignal, For, Show, onSettled } from "solid-js";
import { readSetting, player } from "./account";
import "./community.css";
import "./social.css";
import { get, urlFor, when, type ForumPost, type Person, type Self } from "./social-api";

// Preserved solely for the original PixelVixen editor demo.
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
export function TopGrid(p: { list: Person[] }) {
  return (
    <div class="friend-grid">
      <For each={Array.from({ length: 8 }, (_, i) => i)}>
        {(i) => (
          <Show
            when={p.list[i]}
            fallback={
              <button
                class="friend soc-slot"
                aria-label={"Choose friend for slot " + (i + 1)}
                onClick={() => location.assign("/social?tab=friends")}
              >
                <span>＋</span>
                {i === 0 ? "Add friend" : "#" + (i + 1)}
              </button>
            }
          >
            <button
              class="friend"
              title={p.list[i]?.handle}
              onClick={() => location.assign(urlFor(p.list[i]))}
            >
              <span class="portrait-ring">
                <img src={face(p.list[i]?.avatar)} alt="" />
                <i
                  class={p.list[i]?.online ? "" : "asleep"}
                  aria-label={p.list[i]?.online ? "Online" : "Away"}
                />
              </span>
              <span class="soc-clip">{p.list[i]?.handle}</span>
            </button>
          </Show>
        )}
      </For>
    </div>
  );
}
export function ProfileSocial() {
  const [self, set] = createSignal<Self | null>(null);
  const [failure, fail] = createSignal("");
  onSettled(() => {
    if (player?.email)
      void get<Self>("social/me")
        .then(set)
        .catch((e) => fail(e.message));
  });
  const href = () => (self()?.me?.visible ? urlFor(self()!.me!) : "/social?tab=settings");
  return (
    <>
      <section class="pv-box pv-friends">
        <div class="pv-heading">
          <h2>
            <Stamp kind="heart" />
            My Top 8
          </h2>
          <a class="pv-edit" href="/social?tab=friends">
            Edit
          </a>
        </div>
        <TopGrid list={self()?.top ?? []} />
      </section>
      <section class="pv-box pv-book">
        <div class="pv-heading">
          <h2>
            <Stamp kind="chat" />
            Guestbook
          </h2>
          <a class="pv-edit" href={href()}>
            View page
          </a>
        </div>
        <For
          each={self()?.notes || []}
          fallback={
            <p>
              {failure() ||
                (self()?.me?.guestbook && self()?.me?.visible
                  ? "Your guestbook is open. Share your page to collect notes."
                  : "Open your guestbook in community settings.")}
            </p>
          }
        >
          {(note) => (
            <div class="pv-note">
              <img alt="" src={face(note.avatar)} />
              <div>
                <a href={urlFor(note)}>@{note.handle}</a> <small>{when(note.created)}</small>
                <p>{note.body}</p>
              </div>
            </div>
          )}
        </For>
        <a href="/social?tab=settings" class="soc-inline">
          Handle, privacy &amp; guestbook →
        </a>
      </section>
    </>
  );
}
type Featured = { id: string; creator: string; kind: string; title: string };
export function Community() {
  const [home, set] = createSignal<{ top: Person[]; threads: ForumPost[] }>({ top: [], threads: [] });
  const [items, feed] = createSignal<Featured[]>([]);
  const [spot, select] = createSignal(0);
  const [failure, fail] = createSignal("");
  const work = () => items()[spot()];
  onSettled(() => {
    if (!player) return;
    void get<{ top: Person[]; threads: ForumPost[] }>("social/home")
      .then(set)
      .catch((e) => fail(e.message));
    void get<{ items: Featured[] }>("studio/feed?sort=popular")
      .then((r) => feed(r.items.slice(0, 8)))
      .catch(() => {});
  });
  return (
    <div class="community lobby-wrap">
      <section id="friends" class="club" aria-label="My Top 8 friends" tabindex="-1">
        <div class="club-heading">
          <h2>
            <Stamp kind="heart" />
            My Top 8
          </h2>
          <button class="club-action" onClick={() => location.assign("/social?tab=friends")}>
            Edit
          </button>
        </div>
        <TopGrid list={home().top} />
      </section>
      <section id="creators" class="club" aria-label="Featured creators" tabindex="-1">
        <div class="club-heading">
          <h2>
            <Stamp kind="star" />
            Featured Creators
          </h2>
          <Show when={items().length > 1}>
            <div class="turn-page">
              <button
                aria-label="Previous creator"
                onClick={() => select((spot() + items().length - 1) % items().length)}
              >
                <Arrow back />
              </button>
              <button aria-label="Next creator" onClick={() => select((spot() + 1) % items().length)}>
                <Arrow />
              </button>
            </div>
          </Show>
        </div>
        <button
          class="featured-art"
          onClick={() =>
            location.assign(work() ? "/studio?work=" + encodeURIComponent(work().id) : "/studio")
          }
        >
          <img src={"/spotlight-" + (spot() % 3) + ".webp"} alt="" />
          <span>{work()?.title || "Your first release goes here"}</span>
        </button>
        <div class="byline">
          <button
            class="artist-link"
            onClick={() => location.assign(work() ? urlFor({ handle: work().creator }) : "/studio")}
          >
            <span aria-live="polite">
              <strong class="soc-clip">{work() ? "@" + work().creator : "Creator Studio"}</strong>
              <small>{work()?.kind || "Share a game, clip or meme"}</small>
            </span>
          </button>
          <button class="follow" onClick={() => location.assign("/studio")}>
            Explore
          </button>
        </div>
      </section>
      <section id="forums" class="club" aria-label="Forums" tabindex="-1">
        <div class="club-heading">
          <h2>
            <Stamp kind="chat" />
            Hot Forums
          </h2>
          <button class="club-action" onClick={() => location.assign("/social?tab=forums")}>
            View all <Arrow />
          </button>
        </div>
        <div class="topic-list">
          <For
            each={home().threads}
            fallback={
              <div class="soc-no-topics">
                <p>{failure() || "Start a conversation."}</p>
                <For each={["Arcade", "Art", "Hangout", "Feedback"]}>
                  {(c) => (
                    <button class="topic" onClick={() => location.assign("/social?tab=forums&category=" + c)}>
                      <strong>{c}</strong>
                      <span class="reply-count">→</span>
                    </button>
                  )}
                </For>
              </div>
            }
          >
            {(t) => (
              <button class="topic" onClick={() => location.assign("/social?tab=forums&id=" + t.id)}>
                <img src={face(t.avatar)} alt="" />
                <span>
                  <strong>{t.title}</strong>
                  <small>
                    @{t.handle} · {when(t.created)}
                  </small>
                </span>
                <span class="reply-count">{t.replies}</span>
              </button>
            )}
          </For>
        </div>
      </section>
    </div>
  );
}
