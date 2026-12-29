import { createSignal, For, Show, onCleanup, onSettled } from "solid-js";
import { player, post } from "./account";
import { games } from "./catalog";
import { face } from "./community";
import {
  badge,
  get,
  when,
  urlFor,
  type Person,
  type Directory,
  type PublicPage,
  type FeaturedWork,
  type Self,
  type Notice,
  type ForumPost,
  type Report
} from "./social-api";
import "./social.css";
const tabs = ["friends", "messages", "forums", "alerts", "settings"];
const categories = ["Arcade", "Art", "Hangout", "Feedback"];
const events: Record<string, string> = {
  request: "sent a friend request",
  accept: "accepted your request",
  message: "sent a message",
  reply: "replied to your thread",
  note: "signed your guestbook",
  follow: "followed you"
};
const threadLink = (id: string) => "/social?tab=forums&id=" + encodeURIComponent(id);
const chatLink = (handle: string) => "/social?tab=messages&to=" + encodeURIComponent(handle);
const featureUrl = (id: string) => "/api/arcade/studio/asset/" + encodeURIComponent(id);
const find = (id: string) => games.find((g) => g.id === id);
function PersonLink(p: { person: Person }) {
  return (
    <a target="_self" class="soc-person" href={urlFor(p.person)}>
      <img src={face(p.person.avatar)} alt="" />
      <span>@{p.person.handle}</span>
      <Show when={!!p.person.online}>
        <i title="Online" aria-label="Online" />
      </Show>
    </a>
  );
}
function People(p: { list: Person[]; empty: string }) {
  return (
    <div class="soc-people">
      <For each={p.list} fallback={<p>{p.empty}</p>}>
        {(person) => <PersonLink person={person} />}
      </For>
    </div>
  );
}
export function Social() {
  const params = new URLSearchParams(location.search);
  const pageName =
    location.pathname.split("/")[1] === "u" ? location.pathname.split("/")[2].toLowerCase() : "";
  const tab = pageName
    ? "profile"
    : [...tabs, "moderation"].includes(params.get("tab") || "")
      ? params.get("tab")!
      : "friends";
  const to = params.get("to") || "",
    category = params.get("category") || "",
    thread = params.get("id") || "",
    query = params.get("q") || "";
  const [invite, attach] = createSignal(
    /^[a-f0-9]{32}$/.test(params.get("room") || "") ? params.get("room")! : ""
  );
  const [self, setSelf] = createSignal<Self | null>(null);
  const [directory, setDirectory] = createSignal<Directory>({
    friends: [],
    list: [],
    pending: [],
    following: []
  });
  const [profile, setProfile] = createSignal<PublicPage | null>(null);
  const [alerts, setAlerts] = createSignal<Notice[]>([]);
  const [suspended, setSuspended] = createSignal<{ handle: string }[]>([]);
  const [reports, setReports] = createSignal<Report[]>([]);
  const [posts, setPosts] = createSignal<ForumPost[]>([]);
  const [topic, setTopic] = createSignal<ForumPost | null>(null);
  const [draft, text] = createSignal(invite() ? "Join me in the arcade!" : "");
  const [message, notify] = createSignal("");
  const [error, fail] = createSignal("");
  const [busy, pending] = createSignal(false);
  const [loaded, ready] = createSignal(false);
  const [releases, works] = createSignal<FeaturedWork[]>([]);
  const [missingTrack, trackFailed] = createSignal(false);
  const [avatar, choose] = createSignal(0);
  const [claimed, editHandle] = createSignal("");
  const [search, editQuery] = createSignal(query);
  const [visible, publish] = createSignal(false);
  const [book, acceptNotes] = createSignal(false);
  const [online, share] = createSignal(false);
  const me = () => self()?.me;
  const member = () => !!me()?.visible && !me()?.suspended;
  const mine = () => me()?.handle === pageName;
  const page = () => profile()!;
  const top = () => self()?.top.map((f) => f.handle) || [];
  const peer = () => directory().friends.find((f) => f.handle === to);
  const settings = "/social?tab=settings";
  const api = <T,>(path: string) => get<T>("social/" + path);
  document.title = (pageName ? "@" + pageName : "NGG Community") + " · NGG.GG";
  let refresh = 0,
    sequence = 0;
  async function inbox() {
    const seq = ++sequence;
    try {
      const { messages } = await api<{ messages: ForumPost[] }>("messages?handle=" + encodeURIComponent(to));
      if (seq === sequence) {
        setPosts(messages);
        fail("");
      }
    } catch (e) {
      if (seq === sequence) {
        setPosts([]);
        fail(e instanceof Error ? e.message : "Connection lost.");
      }
    }
  }
  async function load() {
    try {
      const s = await api<Self>("me");
      setSelf(s);
      if (tab === "settings" && s.me) {
        choose(s.me.avatar);
        publish(!!s.me.visible);
        share(!!s.me.show_presence);
        acceptNotes(!!s.me.guestbook);
        works(s.me.visible ? (await api<{ options: FeaturedWork[] }>("features")).options : []);
      }
      if (tab === "friends" || tab === "messages") {
        const d = await api<Directory>("friends?q=" + encodeURIComponent(query));
        setDirectory(d);
        if (tab === "messages" && s.me?.visible && to && d.friends.some((f) => f.handle === to))
          await inbox();
      }
      if (tab === "profile")
        setProfile(await api<PublicPage>("profile?handle=" + encodeURIComponent(pageName)));
      if (tab === "forums") {
        if (thread) {
          const r = await api<{ thread: ForumPost; replies: ForumPost[] }>(
            "thread?id=" +
              encodeURIComponent(thread) +
              "&before=" +
              encodeURIComponent(params.get("before") || "")
          );
          setTopic(r.thread);
          setPosts(r.replies);
        } else
          setPosts(
            (await api<{ threads: ForumPost[] }>("threads?category=" + encodeURIComponent(category))).threads
          );
      }
      if (tab === "alerts" && s.me?.visible) setAlerts((await api<{ alerts: Notice[] }>("alerts")).alerts);
      if (tab === "moderation" && s.moderator) {
        const queue = await api<{ reports: Report[]; suspended: { handle: string }[] }>("reports");
        setReports(queue.reports);
        setSuspended(queue.suspended);
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "Refresh and try again.");
      setProfile(null);
    } finally {
      ready(true);
    }
  }
  onSettled(() => {
    void load();
    if (tab === "messages" && to)
      refresh = window.setInterval(() => {
        if (!document.hidden && !busy() && peer()) void inbox();
      }, 8000);
  });
  onCleanup(() => {
    window.clearInterval(refresh);
    sequence++;
  });
  async function act(path: string, body: object = {}, success = "", redirect = "") {
    if (busy()) return;
    pending(true);
    fail("");
    notify("");
    try {
      const r = await post<{ id?: string }>("social/" + path, body);
      if (path === "thread" && r.id) {
        location.assign(threadLink(r.id));
        return;
      }
      if (redirect) {
        location.assign(redirect);
        return;
      }
      if (["note", "message", "reply"].includes(path)) {
        text("");
        attach("");
      }
      notify(success);
      await load();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Try again later.");
    } finally {
      pending(false);
    }
  }
  function report(handle: string, id?: string) {
    const reason = window.prompt("What should a moderator review? Up to 350 characters.");
    if (reason?.trim()) void act("report", { handle, id, reason }, "Sent to the moderation team.");
  }
  function lineup(names: string[]) {
    void act("top", { handles: names }, "Your Top 8 is saved.");
  }
  function shift(i: number, d: number) {
    const order = top();
    [order[i], order[i + d]] = [order[i + d], order[i]];
    lineup(order);
  }
  function Settings() {
    return (
      <div class="soc-columns">
        <form
          class="soc-panel"
          onSubmit={(e) => {
            e.preventDefault();
            const raw = new FormData(e.currentTarget);
            void act(
              "settings",
              {
                handle: me()?.handle || raw.get("handle"),
                visible: visible(),
                avatar: avatar(),
                presence: online(),
                guestbook: book()
              },
              "Community settings saved."
            );
          }}
        >
          <h2>Your corner of NGG</h2>
          <label>
            Permanent handle
            <input
              name="handle"
              placeholder="pixel_pal"
              autocomplete="off"
              maxlength={20}
              minlength={3}
              required
              pattern="[a-zA-Z][a-zA-Z0-9_]{2,19}"
              value={me()?.handle || claimed()}
              onInput={(e) => editHandle(e.currentTarget.value)}
              readonly={!!me()}
            />
          </label>
          <small>3–20 letters, digits or underscores. Start with a letter.</small>
          <div class="soc-wrap">
            <For each={Array.from({ length: 11 }, (_, i) => i)}>
              {(n) => (
                <button
                  class="soc-pick"
                  type="button"
                  aria-label={"Avatar " + (n + 1)}
                  aria-pressed={avatar() === n ? "true" : "false"}
                  onClick={() => choose(n)}
                >
                  <img alt="" src={face(n)} />
                </button>
              )}
            </For>
          </div>
          <label class="soc-toggle">
            <input type="checkbox" checked={visible()} onChange={(e) => publish(e.currentTarget.checked)} />
            Publish my profile
          </label>
          <p>
            Share your handle, avatar, display name, bio, color theme, equipped badge, favorite games and Top
            8. Your personal uploads and saves stay private.
          </p>
          <label class="soc-toggle">
            <input
              type="checkbox"
              checked={online()}
              disabled={!visible()}
              onChange={(e) => share(e.currentTarget.checked)}
            />
            Show when I’m online
          </label>
          <label class="soc-toggle">
            <input
              type="checkbox"
              checked={book()}
              disabled={!visible()}
              onChange={(e) => acceptNotes(e.currentTarget.checked)}
            />
            Open my public guestbook
          </label>
          <p>
            Going private hides your page and posts and pauses messaging. Publishing again restores
            visibility.
          </p>
          <button class="soc-primary" disabled={busy()}>
            {me() ? "Save settings" : "Claim handle"}
          </button>
        </form>
        <div>
          <section class="soc-panel">
            <h2>Profile design</h2>
            <a href="/profile" target="_self">
              Edit bio, colors and favorite games →
            </a>
            <Show when={member()}>
              <a href={"/u/" + me()?.handle} target="_self">
                View @{me()?.handle} →
              </a>
            </Show>
          </section>
          <Show when={member()}>
            <section class="soc-panel">
              <h2>Spotlight your work</h2>
              <p>
                Choose from your published Studio releases. These choices update your public page immediately.
                Visitors press play to hear music.
              </p>
              <For each={["backdrop", "song"] as const}>
                {(slot) => (
                  <label>
                    {slot === "song" ? "Profile song" : "Cover art"}
                    <select
                      disabled={busy() || !releases().some((w) => w.slot === slot)}
                      onChange={(e) => {
                        const work = e.currentTarget.value || null;
                        void act("feature", { slot, work }, "Public profile updated.");
                      }}
                    >
                      <option value="" selected={!releases().some((w) => w.slot === slot && w.selected)}>
                        {slot === "song" ? "No music" : "Use my theme"}
                      </option>
                      <For each={releases().filter((w) => w.slot === slot)}>
                        {(w) => (
                          <option value={w.id} selected={!!w.selected}>
                            {w.title}
                          </option>
                        )}
                      </For>
                    </select>
                  </label>
                )}
              </For>
              <a href="/studio?tab=mine" target="_self">
                Manage my Studio releases →
              </a>
            </section>
          </Show>
          <section class="soc-panel">
            <h2>Blocked accounts</h2>
            <For each={self()?.blocked} fallback={<p>No blocked accounts.</p>}>
              {(p) => (
                <div class="soc-row">
                  @{p.handle}
                  <button onClick={() => act("unblock", p)}>Unblock</button>
                </div>
              )}
            </For>
          </section>
        </div>
      </div>
    );
  }
  function Friends() {
    return (
      <div class="soc-columns">
        <div>
          <section class="soc-panel">
            <h2>Find your people</h2>
            <form
              class="soc-search"
              onSubmit={(e) => {
                e.preventDefault();
                location.assign(
                  "/social?tab=friends&q=" +
                    encodeURIComponent(String(new FormData(e.currentTarget).get("q") || "").trim())
                );
              }}
            >
              <input
                name="q"
                aria-label="Find by handle"
                value={search()}
                onInput={(e) => editQuery(e.currentTarget.value)}
                placeholder="Search handles"
                maxlength={20}
              />
              <button>Find</button>
            </form>
            <People
              list={directory().list}
              empty={query ? "No matching profiles." : "Published profiles will appear here."}
            />
          </section>
          <Show when={member()}>
            <section class="soc-panel">
              <h2>Requests</h2>
              <For each={directory().pending} fallback={<p>No pending requests.</p>}>
                {(p) => (
                  <div class="soc-row">
                    <PersonLink person={p} />
                    <div class="soc-wrap">
                      <Show when={!p.outgoing}>
                        <button class="soc-primary" onClick={() => act("accept", { handle: p.handle })}>
                          Accept
                        </button>
                      </Show>
                      <button onClick={() => act("remove", { handle: p.handle })}>
                        {p.outgoing ? "Cancel" : "Decline"}
                      </button>
                    </div>
                  </div>
                )}
              </For>
            </section>
            <section class="soc-panel">
              <h2>Following</h2>
              <People list={directory().following} empty="Follow people from their profile." />
            </section>
          </Show>
        </div>
        <div>
          <section class="soc-panel">
            <h2>My Top 8</h2>
            <For each={self()?.top} fallback={<p>Pin your friends to your public profile here.</p>}>
              {(f, i) => (
                <div class="soc-row">
                  <PersonLink person={f} />
                  <div class="soc-wrap">
                    <button
                      aria-label={"Move " + f.handle + " up"}
                      disabled={!i() || busy()}
                      onClick={() => shift(i(), -1)}
                    >
                      ↑
                    </button>
                    <button
                      aria-label={"Move " + f.handle + " down"}
                      disabled={i() === top().length - 1 || busy()}
                      onClick={() => shift(i(), 1)}
                    >
                      ↓
                    </button>
                    <button disabled={busy()} onClick={() => lineup(top().filter((h) => h !== f.handle))}>
                      Unpin
                    </button>
                  </div>
                </div>
              )}
            </For>
          </section>
          <section class="soc-panel">
            <h2>Friends</h2>
            <For
              each={directory().friends}
              fallback={<p>Open a player’s profile to send your first request.</p>}
            >
              {(f) => (
                <div class="soc-row">
                  <PersonLink person={f} />
                  <div class="soc-wrap">
                    <Show when={!top().includes(f.handle)}>
                      <button
                        disabled={top().length >= 8 || busy()}
                        onClick={() => lineup([...top(), f.handle])}
                      >
                        Pin
                      </button>
                    </Show>
                    <a target="_self" href={chatLink(f.handle)}>
                      Message
                    </a>
                  </div>
                </div>
              )}
            </For>
          </section>
        </div>
      </div>
    );
  }
  function Compose(p: { kind: "message" | "reply" | "note" }) {
    const action = () =>
      p.kind === "message" ? "Send message" : p.kind === "reply" ? "Post reply" : "Sign guestbook";
    return (
      <Show when={member()}>
        <form
          class="soc-compose"
          onSubmit={(e) => {
            e.preventDefault();
            void act(p.kind, {
              handle: p.kind === "note" ? pageName : to,
              id: thread,
              room: p.kind === "message" ? invite() : "",
              body: draft()
            });
          }}
        >
          <Show when={!!invite() && p.kind === "message"}>
            <button type="button" onClick={() => attach("")}>
              Room invite attached · Remove ×
            </button>
          </Show>
          <textarea
            aria-label={action()}
            placeholder={p.kind === "message" ? "Write a private message…" : "Your post is public…"}
            value={draft()}
            onInput={(e) => text(e.currentTarget.value)}
            maxlength={1000}
            required
          />
          <button class="soc-primary" disabled={busy() || !draft().trim()}>
            {action()}
          </button>
        </form>
      </Show>
    );
  }
  function Entry(p: { post: ForumPost }) {
    const own = () => p.post.handle === me()?.handle;
    return (
      <article class="soc-entry">
        <div class="soc-row">
          <PersonLink person={p.post} />
          <small>{when(p.post.created)}</small>
        </div>
        <p>{p.post.body}</p>
        <Show when={!!p.post.room}>
          <a href={"/play?room=" + p.post.room} target="_self">
            Open game invitation →
          </a>
        </Show>
        <Show when={member()}>
          <div class="soc-wrap">
            <Show when={!own()}>
              <button class="soc-link" onClick={() => report(p.post.handle, p.post.id)}>
                Report
              </button>
            </Show>
            <Show when={own() || mine()}>
              <button
                class="soc-link"
                onClick={() => {
                  if (window.confirm("Remove this post?"))
                    void act(
                      "delete",
                      { id: p.post.id },
                      "Removed.",
                      p.post.id === thread ? "/social?tab=forums" : ""
                    );
                }}
              >
                Remove
              </button>
            </Show>
          </div>
        </Show>
      </article>
    );
  }
  function Messages() {
    return (
      <div class="soc-columns">
        <section class="soc-panel">
          <h2>{invite() ? "Invite a friend" : "Inbox"}</h2>
          <For
            each={directory().friends}
            fallback={
              <a target="_self" href="/social?tab=friends">
                Add a friend to start chatting →
              </a>
            }
          >
            {(f) => (
              <a
                target="_self"
                class="soc-person"
                href={chatLink(f.handle) + (invite() ? "&room=" + invite() : "")}
              >
                <img src={face(f.avatar)} alt="" />@{f.handle} {f.online ? "• online" : ""}
              </a>
            )}
          </For>
        </section>
        <section class="soc-panel">
          <Show
            when={peer()}
            fallback={<p>Choose a friend. Only accepted friends can exchange private messages.</p>}
          >
            <h2>@{to}</h2>
            <small>Private · Latest 60 messages · Updates every 8 seconds</small>
            <div class="soc-conversation">
              <For each={[...posts()].reverse()} fallback={<p>Send the first message.</p>}>
                {(p) => <Entry post={p} />}
              </For>
            </div>
            <Compose kind="message" />
          </Show>
        </section>
      </div>
    );
  }
  function Forums() {
    return (
      <Show
        when={!thread}
        fallback={
          <Show when={topic()}>
            <section class="soc-panel">
              <a target="_self" href="/social?tab=forums">
                ← Back to forums
              </a>
              <h2>{topic()!.title}</h2>
              <Entry post={topic()!} />
              <Show when={topic()?.handle === me()?.handle && topic()?.locked !== 2}>
                <button onClick={() => act("lock", { id: thread, locked: !topic()?.locked })}>
                  {topic()?.locked ? "Unlock thread" : "Lock thread"}
                </button>
              </Show>
              <Show when={posts().length === 50}>
                <a target="_self" href={threadLink(thread) + "&before=" + posts()[0].cursor}>
                  Older replies
                </a>
              </Show>
              <Show when={!!params.get("before")}>
                <a target="_self" href={threadLink(thread)}>
                  Latest replies
                </a>
              </Show>
              <For each={posts()}>{(p) => <Entry post={p} />}</For>
              <Show when={!topic()?.locked} fallback={<p>Replies are closed.</p>}>
                <Compose kind="reply" />
              </Show>
            </section>
          </Show>
        }
      >
        <div class="soc-columns">
          <section class="soc-panel">
            <h2>Forums</h2>
            <div class="soc-wrap">
              <For each={["", ...categories]}>
                {(c) => (
                  <a
                    class="soc-chip"
                    aria-current={category === c ? "page" : undefined}
                    target="_self"
                    href={"/social?tab=forums&category=" + c}
                  >
                    {c || "All"}
                  </a>
                )}
              </For>
            </div>
            <For each={posts()} fallback={<p>Be the first to start a thread.</p>}>
              {(p) => (
                <a target="_self" href={threadLink(p.id)} class="soc-topic">
                  <strong>{p.title}</strong>
                  <small>
                    {p.category} · @{p.handle} · {p.replies} replies {p.locked ? "· Locked" : ""}
                  </small>
                </a>
              )}
            </For>
          </section>
          <Show when={member()}>
            <form
              class="soc-panel"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                void act("thread", {
                  title: fields.get("title"),
                  body: fields.get("body"),
                  category: fields.get("category")
                });
              }}
            >
              <h2>Start a thread</h2>
              <label>
                Category
                <select name="category">
                  <For each={categories}>{(c) => <option selected={category === c}>{c}</option>}</For>
                </select>
              </label>
              <label>
                Title
                <input required name="title" maxlength={90} />
              </label>
              <label>
                Public post
                <textarea name="body" required maxlength={1000} />
              </label>
              <button class="soc-primary" disabled={busy()}>
                Publish thread
              </button>
            </form>
          </Show>
        </div>
      </Show>
    );
  }
  function Profile() {
    const relation = () => page().relation;
    const backdrop = () => page().features.find((w) => w.slot === "backdrop");
    const song = () => page().features.find((w) => w.slot === "song");
    const contact = (action: string) => act(action, { handle: pageName });
    return (
      <Show when={!!profile()}>
        <section
          class="soc-cover"
          style={{
            "--soc-accent": page().accent || "#ff72ab",
            "background-image":
              "linear-gradient(#160e3088, #130a2aec)," +
              (backdrop() ? "url(" + featureUrl(backdrop()!.id) + ")," : "") +
              "url(" +
              ["/afterhours.webp", "/sunset.webp", "/spotlight-2.webp"][page().theme || 0] +
              ")"
          }}
        >
          <img src={face(page().avatar)} alt="" />
          <div>
            <h2>
              {page().display || page().handle} {badge(page().sku)}
            </h2>
            <strong>
              @{page().handle} {page().online ? "· online" : ""} · {page().followers} followers
            </strong>
            <p>{page().bio}</p>
          </div>
          <div class="soc-wrap">
            <a class="soc-chip" href={"/studio?creator=" + pageName} target="_self">
              Creator shelf
            </a>
            <Show when={!!backdrop()}>
              <a class="soc-chip" href={"/studio?work=" + backdrop()!.id} target="_self">
                View cover art
              </a>
            </Show>
            <Show when={mine()}>
              <a class="soc-chip" href="/profile" target="_self">
                Customize
              </a>
            </Show>
            <Show when={!mine() && member()}>
              <button
                class="soc-primary"
                disabled={busy()}
                onClick={() => contact(page().following ? "unfollow" : "follow")}
              >
                {page().following ? "Unfollow" : "+ Follow"}
              </button>
              <Show when={!relation()}>
                <button onClick={() => contact("request")}>Add friend</button>
              </Show>
              <Show when={relation() === "received"}>
                <button onClick={() => contact("accept")}>Accept request</button>
              </Show>
              <Show when={relation() === "friend"}>
                <a target="_self" class="soc-chip" href={chatLink(pageName)}>
                  Message
                </a>
              </Show>
              <Show when={!!relation()}>
                <button onClick={() => contact("remove")}>
                  {relation() === "friend"
                    ? "Unfriend"
                    : relation() === "sent"
                      ? "Cancel request"
                      : "Decline"}
                </button>
              </Show>
              <button class="soc-link" onClick={() => report(pageName)}>
                Report
              </button>
              <button
                class="soc-link"
                onClick={() => {
                  if (
                    window.confirm(
                      "Block @" +
                        pageName +
                        "? This removes your friendship and hides your accounts from each other."
                    )
                  )
                    void act("block", { handle: pageName }, "", settings);
                }}
              >
                Block
              </button>
            </Show>
          </div>
        </section>
        <div class="soc-columns">
          <div>
            <Show when={!!song()}>
              <section class="soc-panel">
                <h2>Profile song</h2>
                <a target="_self" href={"/studio?work=" + song()!.id}>
                  {song()!.title} ↗
                </a>
                <Show when={!missingTrack()} fallback={<p>This song is no longer available.</p>}>
                  <audio
                    controls
                    preload="none"
                    aria-label={song()!.title}
                    src={featureUrl(song()!.id)}
                    onError={() => trackFailed(true)}
                  />
                </Show>
              </section>
            </Show>
            <section class="soc-panel">
              <h2>Top 8</h2>
              <People list={page().top} empty="No pinned friends yet." />
            </section>
            <section class="soc-panel">
              <h2>Favorite games</h2>
              <div class="soc-covers">
                <For
                  each={page().favorites?.filter((id) => find(id)) || []}
                  fallback={<p>No games pinned.</p>}
                >
                  {(id) => (
                    <a href={"/?game=" + id} target="_self">
                      <img src={"/" + id + ".webp"} alt="" />
                      {find(id)!.title}
                    </a>
                  )}
                </For>
              </div>
            </section>
          </div>
          <section class="soc-panel">
            <h2>Guestbook</h2>
            <Show when={!!page().guestbook} fallback={<p>Guestbook closed.</p>}>
              <Show when={!mine()}>
                <Compose kind="note" />
              </Show>
              <For each={page().notes} fallback={<p>No notes yet.</p>}>
                {(p) => <Entry post={p} />}
              </For>
            </Show>
          </section>
        </div>
      </Show>
    );
  }
  function Alerts() {
    const href = (a: Notice) =>
      a.event === "reply"
        ? threadLink(a.reference)
        : a.event === "message"
          ? chatLink(a.handle)
          : a.event === "request"
            ? "/social?tab=friends"
            : a.event === "note"
              ? "/u/" + me()?.handle
              : urlFor(a);
    return (
      <section class="soc-panel">
        <div class="soc-row">
          <h2>Alerts</h2>
          <button disabled={!self()?.unread || busy()} onClick={() => act("read")}>
            Mark all read
          </button>
        </div>
        <For each={alerts()} fallback={<p>You’re all caught up.</p>}>
          {(a) => (
            <a class="soc-topic" href={href(a)} target="_self">
              <strong>
                {a.seen ? "" : "● "}@{a.handle} {events[a.event]}
              </strong>
              <small>{when(a.created)}</small>
            </a>
          )}
        </For>
      </section>
    );
  }
  function Moderation() {
    return (
      <section class="soc-panel">
        <h2>Reports</h2>
        <For each={reports()} fallback={<p>No open reports.</p>}>
          {(r) => (
            <article class="soc-entry">
              <h3>@{r.handle}</h3>
              <p>{r.reason}</p>
              <blockquote>{r.post ? [r.title, r.body].join(" ") : [r.display, r.bio].join(" ")}</blockquote>
              <div class="soc-wrap">
                <For
                  each={[
                    "dismiss",
                    ...(r.post ? ["hide"] : []),
                    ...(r.kind === "thread" ? ["lock"] : []),
                    r.suspended ? "restore" : "suspend"
                  ]}
                >
                  {(verdict) => (
                    <button
                      disabled={busy()}
                      onClick={() => {
                        if (window.confirm("Apply “" + verdict + "” to this report?"))
                          void act("moderate", { id: r.id, verdict }, "Report reviewed.");
                      }}
                    >
                      {verdict}
                    </button>
                  )}
                </For>
              </div>
            </article>
          )}
        </For>
        <Show when={!!suspended().length}>
          <h2>Suspended players</h2>
          <For each={suspended()}>
            {(p) => (
              <div class="soc-row">
                @{p.handle}
                <button
                  disabled={busy()}
                  onClick={() => {
                    if (window.confirm("Restore community access for @" + p.handle + "?"))
                      void act("reinstate", { handle: p.handle }, "Access restored.");
                  }}
                >
                  Restore access
                </button>
              </div>
            )}
          </For>
        </Show>
      </section>
    );
  }
  return (
    <div class="soc-page">
      <div class="soc-tabs">
        <For each={self()?.moderator ? [...tabs, "moderation"] : tabs}>
          {(name) => (
            <a
              class="soc-chip"
              aria-current={tab === name ? "page" : undefined}
              href={"/social?tab=" + name}
              target="_self"
            >
              {name}
              {name === "alerts" && self()?.unread ? " (" + self()!.unread + ")" : ""}
            </a>
          )}
        </For>
        <Show when={member()}>
          <a href={"/u/" + me()?.handle} target="_self">
            @{me()?.handle}
          </a>
        </Show>
      </div>
      <Show when={!!error()}>
        <p class="soc-status" role="alert">
          {error()}
        </p>
      </Show>
      <Show when={!!message()}>
        <p class="soc-status" role="status">
          {message()}
        </p>
      </Show>
      <Show when={loaded()} fallback={<p>Loading community…</p>}>
        <Show
          when={!player?.email}
          fallback={
            <Show when={!member() && tab !== "settings"}>
              <p class="soc-status">
                {me()?.suspended
                  ? "This account is suspended."
                  : "Choose a handle and publish your page to join in."}{" "}
                <a target="_self" href={settings}>
                  Community settings →
                </a>
              </p>
            </Show>
          }
        >
          <p class="soc-status">Sign in to claim a handle, make friends and join the conversation.</p>
        </Show>
        <Show when={tab === "settings" && !!player?.email}>
          <Settings />
        </Show>
        <Show when={tab === "friends"}>
          <Friends />
        </Show>
        <Show when={tab === "profile"}>
          <Profile />
        </Show>
        <Show when={tab === "messages" && member()}>
          <Messages />
        </Show>
        <Show when={tab === "alerts" && member()}>
          <Alerts />
        </Show>
        <Show when={tab === "forums"}>
          <Forums />
        </Show>
        <Show when={tab === "moderation" && self()?.moderator}>
          <Moderation />
        </Show>
      </Show>
    </div>
  );
}
