import { createSignal, For, onSettled, Show } from "solid-js";
import { identityHeaders, post, player } from "./account";
import "./studio.css";

const formats = {
  game: ["Games", "Single self-contained HTML file · 4 MB", ".html,.htm", "✦"],
  video: ["Videos", "MP4 or WebM · 24 MB", "video/mp4,video/webm", "▶"],
  animation: [
    "Animation",
    "GIF, WebP, MP4 or WebM · 24 MB",
    "image/gif,image/webp,video/mp4,video/webm",
    "✸"
  ],
  music: ["Music", "MP3, WAV or Ogg · 20 MB", "audio/mpeg,audio/wav,audio/ogg", "♫"],
  art: ["Art", "JPG, PNG, WebP or GIF · 8 MB", "image/jpeg,image/png,image/webp,image/gif", "✎"],
  meme: ["Memes", "JPG, PNG, WebP or GIF · 8 MB", "image/jpeg,image/png,image/webp,image/gif", "☺"]
};
type Kind = keyof typeof formats;
const kinds = Object.keys(formats) as Kind[];
type Work = {
  id: string;
  kind: Kind;
  title: string;
  credits: string;
  description: string;
  state: string;
  creator: string;
  avatar: number;
  bytes: number;
  mime: string | null;
  own: number;
  reason: string;
  likes: number;
  liked: number;
  saved: number;
  rating: number | null;
  stars: number | null;
  comments: number;
};
type Feed = {
  items: Work[];
  more: boolean;
  notes: { id: string; body: string; author: string; own: number }[];
  flags: { id: string; comment: string | null; reason: string; body: string | null }[];
  viewer: { member: boolean; curator: boolean; enabled: boolean; games: boolean; adaptive: boolean };
};
const api = "/api/arcade/studio/";
const viewUrl = (id: string) => "/studio?work=" + id;
const asset = (id: string) => api + "asset/" + id;
const creatorLink = (handle: string) => "/studio?creator=" + encodeURIComponent(handle);
const amount = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB");
const fileFrom = (form: HTMLFormElement) => {
  const file = new FormData(form).get("file");
  if (!(file instanceof File && file.size)) throw Error("Choose a file first.");
  return file;
};
async function upload(id: string, file: File) {
  const response = await fetch(asset(id), { method: "PUT", headers: identityHeaders(), body: file });
  if (!response.ok) throw Error((await response.json()).error || "The file couldn’t be saved.");
}
function Card({ work: w }: { work: Work }) {
  return (
    <article class="st-card">
      <a href={viewUrl(w.id)} target="_self">
        <div class={"st-poster st-" + w.kind}>
          <Show
            when={w.mime?.startsWith("image/")}
            fallback={<span aria-hidden="true">{formats[w.kind][3]}</span>}
          >
            <img src={asset(w.id)} loading="lazy" alt="" />
          </Show>
          <small>{w.state === "published" ? formats[w.kind][0] : w.state}</small>
        </div>
        <h3>{w.title}</h3>
      </a>
      <div class="st-row">
        <a href={creatorLink(w.creator)} target="_self">
          @{w.creator}
        </a>
        <span>
          ♥ {w.likes} · ★ {w.rating ?? "–"} · {w.comments} replies
        </span>
      </div>
    </article>
  );
}

function labTransfer() {
  try {
    const entry = JSON.parse(sessionStorage.getItem("ngg.studioMeme") || "null");
    if (
      !entry ||
      !player ||
      entry.player !== player.playerId ||
      Date.now() - entry.made > 3600000 ||
      typeof entry.title !== "string" ||
      typeof entry.png !== "string" ||
      !entry.png.startsWith("data:image/png;base64,")
    )
      return;
    return { title: entry.title.slice(0, 80) as string, png: entry.png as string };
  } catch {
    return;
  }
}

export function Studio() {
  const query = new URLSearchParams(location.search);
  const tab = query.get("tab") || "discover",
    workId = query.get("work");
  const current = query.get("kind") as Kind;
  const [data, setData] = createSignal<Feed>();
  const [problem, setProblem] = createSignal(""),
    [message, setMessage] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [kind, setKind] = createSignal<Kind>(kinds.includes(current) ? current : "art");
  const [active, setActive] = createSignal("");
  const w = () => data()!.items[0],
    viewer = () => data()!.viewer;
  const [confirm, setConfirm] = createSignal(false);
  const [flagTarget, setFlagTarget] = createSignal<string | null>(null);
  const page = Number(query.get("page") || 0);
  const link = (key: string, value: string) => {
    const params = new URLSearchParams(query);
    params.delete("page");
    if (value) params.set(key, value);
    else params.delete(key);
    return "/studio?" + params;
  };
  const feedback = (field: string, value: number) =>
    act(async () => {
      await post("studio/feedback/" + workId, { field, value });
    });
  async function read() {
    const res = await fetch(api + "feed?" + query, {
      headers: identityHeaders(),
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error || "Unable to load the studio.");
    setData(result);
  }
  async function act(task: () => Promise<unknown>, notice = "", refresh = true) {
    if (busy()) return;
    setBusy(true);
    setProblem("");
    setMessage("");
    try {
      await task();
      if (refresh) await read();
      setMessage(notice);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Couldn’t complete this action. Try again.");
    } finally {
      setBusy(false);
    }
  }
  onSettled(() => {
    void act(read, "", false);
  });
  function Editor() {
    const [meme, setMeme] = createSignal(query.get("from") === "lab" ? labTransfer() : undefined);
    function clearMeme() {
      setMeme(undefined);
      try {
        sessionStorage.removeItem("ngg.studioMeme");
      } catch {}
    }
    const [draft, setDraft] = createSignal("");
    return (
      <Show
        when={viewer().enabled}
        fallback={
          <section class="st-box">
            <h2>Make your debut</h2>
            <Show when={meme()}>
              <img src={meme()!.png} alt="Your Bongo meme" width="220" />
              <p>This meme stays in this tab for one hour. Return here after you make your profile public.</p>
              <a download="Bongo-Meme.png" href={meme()!.png}>
                Save PNG
              </a>
            </Show>
            <p>
              {viewer().member
                ? "Publish your profile first so fans know who made your work."
                : "Sign in and claim a public handle to submit original work."}
            </p>
            <a class="st-action" href="/social?tab=settings" target="_self">
              Profile settings →
            </a>
          </section>
        }
      >
        <form
          class="st-box st-editor"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const fields = new FormData(form);
            void act(
              async () => {
                const transfer = meme();
                const file = transfer
                  ? new File(
                      [Uint8Array.from(atob(transfer.png.split(",")[1]), (c) => c.charCodeAt(0))],
                      "Bongo-Meme.png",
                      { type: "image/png" }
                    )
                  : fileFrom(form);
                let id = draft();
                if (!id) {
                  const created = await post<{ id: string }>("studio/draft", {
                    title: fields.get("title"),
                    description: fields.get("description"),
                    credits: fields.get("credits"),
                    kind: kind(),
                    rights: fields.get("rights") === "on"
                  });
                  id = created.id;
                  setDraft(id);
                }
                await upload(id, file);
                if (transfer) clearMeme();
                location.assign(viewUrl(id));
              },
              "Draft saved.",
              false
            );
          }}
        >
          <h2>Your next release</h2>
          <p>
            Save a private draft, preview it, then send it to a reviewer. Only approved work appears in
            Discover.
          </p>
          <Show when={meme()}>
            <img src={meme()!.png} alt="Your Bongo meme" width="240" />
            <button type="button" disabled={busy()} onClick={clearMeme}>
              Choose another file
            </button>
          </Show>
          <fieldset disabled={!!draft() || busy()}>
            <label>
              What are you making?
              <select
                disabled={!!meme()}
                value={kind()}
                onChange={(e) => setKind(e.currentTarget.value as Kind)}
              >
                <For each={kinds}>{(k) => <option value={k}>{formats[k][0]}</option>}</For>
              </select>
            </label>
            <label>
              Title
              <input
                name="title"
                value={meme()?.title || ""}
                maxlength={80}
                required
                placeholder="Give it a name"
              />
            </label>
            <label>
              Description
              <textarea
                name="description"
                maxlength={600}
                required
                placeholder="What should people know? Include game controls here."
              />
            </label>
            <label>
              Credits
              <input
                name="credits"
                value={meme() ? "Made with NGG Meme Lab" : ""}
                maxlength={240}
                required
                placeholder="Artists, collaborators and licenses"
              />
            </label>
            <label class="st-consent">
              <input type="checkbox" name="rights" required /> I have permission to publish everything in this
              work.
            </label>
          </fieldset>
          <Show when={kind() === "game" && !viewer().games}>
            <p class="st-warn">
              You can save a game draft. Launch and publishing need an isolated game host.
            </p>
          </Show>
          <Show when={draft()}>
            <p>
              Draft created. Attach a valid file here or return to{" "}
              <a href="/studio?tab=mine" target="_self">
                My work
              </a>{" "}
              later.
            </p>
          </Show>
          <Show when={!meme()}>
            <label>
              {formats[kind()][1]}
              <input name="file" type="file" required accept={formats[kind()][2]} />
            </label>
          </Show>
          <button class="st-action" disabled={busy()}>
            {busy() ? "Saving…" : "Save private draft →"}
          </button>
        </form>
      </Show>
    );
  }
  function Player() {
    const [stream, setStream] = createSignal("");
    const src = () => asset(w().id);
    return (
      <Show
        when={w().mime}
        fallback={
          <Show when={w().own && w().state === "draft"}>
            <form
              class="st-box"
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                void act(async () => upload(w().id, fileFrom(f)), "File attached.");
              }}
            >
              <label>
                {formats[w().kind][1]}
                <input type="file" name="file" required accept={formats[w().kind][2]} />
              </label>
              <button class="st-action" disabled={busy()}>
                Attach file
              </button>
            </form>
          </Show>
        }
      >
        <div class="st-player">
          <Show when={w().mime?.startsWith("image/")}>
            <img src={src()} alt={w().title} />
          </Show>
          <Show when={w().mime?.startsWith("video/")}>
            <Show
              when={viewer().adaptive && stream()}
              fallback={
                <>
                  <video controls playsinline src={src()} preload="metadata" aria-label={w().title} />
                  <Show when={viewer().adaptive}>
                    <button
                      disabled={busy()}
                      onClick={() =>
                        act(
                          async () => {
                            const { src } = await post<{ src: string }>("studio/stream/" + w().id);
                            setStream(src);
                          },
                          "",
                          false
                        )
                      }
                    >
                      Switch to adaptive quality
                    </button>
                  </Show>
                </>
              }
            >
              <iframe
                src={stream()}
                title={w().title}
                referrerpolicy="no-referrer"
                allow="fullscreen; picture-in-picture; encrypted-media"
                allowfullscreen
              />
              <button onClick={() => setStream("")}>Use original video</button>
            </Show>
          </Show>
          <Show when={w().mime?.startsWith("audio/")}>
            <div class="st-record">♫</div>
            <audio controls src={src()} preload="metadata" aria-label={w().title} />
          </Show>
          <Show when={w().kind === "game"}>
            <Show when={viewer().games} fallback={<p>Isolated game hosting is unavailable.</p>}>
              <Show
                when={active()}
                fallback={
                  <button
                    class="st-action"
                    disabled={busy()}
                    onClick={() =>
                      act(
                        async () => {
                          const launch = await post<{ src: string }>("studio/launch/" + w().id);
                          if (new URL(launch.src).hostname === location.hostname)
                            throw Error("A separate game host is required.");
                          setActive(launch.src);
                        },
                        "",
                        false
                      )
                    }
                  >
                    ▶ Launch game
                  </button>
                }
              >
                <iframe
                  src={active()}
                  sandbox="allow-scripts"
                  referrerpolicy="no-referrer"
                  title={w().title}
                />
                <button disabled={busy()} onClick={() => setActive("")}>
                  Exit game
                </button>
              </Show>
            </Show>
          </Show>
        </div>
      </Show>
    );
  }
  function Discussion() {
    return (
      <>
        <div class="st-row">
          <Show when={viewer().member} fallback={<p>Sign in to save, rate or report this release.</p>}>
            <button
              disabled={busy()}
              aria-pressed={w().saved ? "true" : "false"}
              onClick={() => feedback("saved", w().saved ? 0 : 1)}
            >
              {w().saved ? "✓ In playlist" : "+ Playlist"}
            </button>
            <Show when={!w().own}>
              <button
                disabled={busy()}
                aria-pressed={w().liked ? "true" : "false"}
                onClick={() => feedback("liked", w().liked ? 0 : 1)}
              >
                ♥ {w().liked ? "Liked" : "Like"}
              </button>
              <div class="st-stars" role="group" aria-label="Rate this release">
                <For each={[1, 2, 3, 4, 5]}>
                  {(n) => (
                    <button
                      aria-label={n + " stars"}
                      disabled={busy()}
                      aria-pressed={n === (w().stars || 0) ? "true" : "false"}
                      class={n <= (w().stars || 0) ? "lit" : ""}
                      onClick={() => feedback("stars", n)}
                    >
                      ★
                    </button>
                  )}
                </For>
              </div>
              <button onClick={() => setFlagTarget("")}>Report</button>
            </Show>
          </Show>
        </div>
        <section class="st-box">
          <h2>Comments · {w().comments}</h2>
          <Show when={viewer().enabled} fallback={<p>Use a public profile to leave a comment.</p>}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                void act(async () => {
                  await post("studio/comment/" + w().id, { text: new FormData(form).get("body") });
                  form.reset();
                }, "Posted.");
              }}
            >
              <label>
                Join the discussion
                <textarea name="body" maxlength={400} required />
              </label>
              <button class="st-action" disabled={busy()}>
                Post comment
              </button>
            </form>
          </Show>
          <For each={data()!.notes}>
            {(note) => (
              <article class="st-note">
                <div class="st-row">
                  <a href={"/u/" + note.author} target="_self">
                    @{note.author}
                  </a>
                  <Show when={!note.own && viewer().member}>
                    <button onClick={() => setFlagTarget(note.id)}>Report comment</button>
                  </Show>
                </div>
                <p>{note.body}</p>
              </article>
            )}
          </For>
        </section>
        <Show when={flagTarget() !== null}>
          <section class="st-report">
            <form
              class="st-box"
              onSubmit={(e) => {
                e.preventDefault();
                const reason = new FormData(e.currentTarget).get("reason");
                void act(async () => {
                  await post("studio/report/" + w().id, { reason, comment: flagTarget() || null });
                  setFlagTarget(null);
                }, "Report sent to moderators.");
              }}
            >
              <label>
                Report this {flagTarget() ? "comment" : "release"}
                <textarea
                  required
                  name="reason"
                  maxlength={240}
                  placeholder="What should the reviewers look into?"
                />
              </label>
              <div class="st-row">
                <button class="st-action" disabled={busy()}>
                  Send report
                </button>
                <button type="button" onClick={() => setFlagTarget(null)}>
                  Cancel
                </button>
              </div>
              <Show when={problem()}>
                <p role="alert">{problem()}</p>
              </Show>
            </form>
          </section>
        </Show>
      </>
    );
  }
  function Detail() {
    return (
      <div class="st-detail">
        <div class="st-row">
          <a href="/studio" target="_self">
            ← Discover
          </a>
          <span>
            {w().state} · {amount(w().bytes)}
          </span>
        </div>
        <Player />
        <h2>{w().title}</h2>
        <div class="st-row">
          <a href={"/u/" + w().creator} target="_self">
            @{w().creator}
          </a>
          <a href={creatorLink(w().creator)} target="_self">
            More from this creator →
          </a>
          <span>
            ♥ {w().likes} · ★ {w().rating ?? "Unrated"}
          </span>
        </div>
        <p>{w().description}</p>
        <p>
          <strong>Credits</strong> · {w().credits}
        </p>
        <Show when={w().reason}>
          <p class="st-warn">{w().reason}</p>
        </Show>
        <Show when={w().own && ["draft", "pending", "published"].includes(w().state)}>
          <div class="st-row">
            <Show when={w().state === "draft" && w().bytes > 0}>
              <button
                class="st-action"
                disabled={busy()}
                onClick={() => act(() => post("studio/submit/" + w().id), "Sent for review.")}
              >
                Submit for review →
              </button>
            </Show>
            <Show when={w().state === "pending"}>
              <p>Awaiting a moderator’s review.</p>
            </Show>
            <Show when={confirm()} fallback={<button onClick={() => setConfirm(true)}>Withdraw</button>}>
              <button
                disabled={busy()}
                onClick={() => act(() => post("studio/withdraw/" + w().id), "Withdrawn.")}
              >
                Confirm withdrawal
              </button>
              <button onClick={() => setConfirm(false)}>Cancel</button>
            </Show>
          </div>
        </Show>
        <Show when={viewer().curator && !w().own}>
          <Show when={w().state === "pending"}>
            <form
              class="st-box"
              onSubmit={(e) => {
                e.preventDefault();
                const reason = new FormData(e.currentTarget).get("reason"),
                  verdict = (e.submitter as HTMLButtonElement)?.value;
                void act(
                  async () => {
                    await post("studio/review/" + w().id, { reason, verdict });
                    location.assign("/studio?tab=review");
                  },
                  "",
                  false
                );
              }}
            >
              <h2>Submission review</h2>
              <label>
                Note to the creator
                <input name="reason" maxlength={240} placeholder="Required to decline" />
              </label>
              <div class="st-row">
                <button disabled={busy()} value="decline">
                  Decline
                </button>
                <button
                  disabled={busy() || (!viewer().games && w().kind === "game")}
                  class="st-action"
                  value="publish"
                >
                  Approve and publish
                </button>
              </div>
            </form>
          </Show>
          <For each={data()!.flags}>
            {(flag) => (
              <section class="st-box">
                <h3>Reported {flag.comment ? "comment" : "release"}</h3>
                <p>{flag.reason}</p>
                <Show when={flag.comment}>
                  <blockquote>{flag.body}</blockquote>
                </Show>
                <div class="st-row">
                  <For each={[false, true]}>
                    {(remove) => (
                      <button
                        disabled={busy()}
                        onClick={() =>
                          act(
                            async () => {
                              await post("studio/resolve/" + w().id, { flag: flag.id, remove });
                              location.assign("/studio?tab=review");
                            },
                            "",
                            false
                          )
                        }
                      >
                        {remove ? "Remove content" : "Dismiss report"}
                      </button>
                    )}
                  </For>
                </div>
              </section>
            )}
          </For>
        </Show>
        <Show when={w().state === "published"}>
          <Discussion />
        </Show>
      </div>
    );
  }
  function Shelf() {
    const filtered = !!(query.get("q") || current || query.get("creator") || page);
    return (
      <>
        <Show when={query.get("creator")}>
          <div class="st-row">
            <h2>By @{query.get("creator")}</h2>
            <a href="/studio" target="_self">
              Clear filter
            </a>
          </div>
        </Show>
        <form class="st-search" action="/studio" method="get" target="_self">
          <input type="hidden" name="tab" value={tab} />
          <Show when={query.get("creator")}>
            <input type="hidden" name="creator" value={query.get("creator")!} />
          </Show>
          <input
            aria-label="Search releases"
            type="search"
            name="q"
            value={query.get("q") || ""}
            maxlength={80}
            placeholder="Title, creator or credits"
          />
          <select aria-label="Format" name="kind" value={current || ""}>
            <option value="">All formats</option>
            <For each={kinds}>{(k) => <option value={k}>{formats[k][0]}</option>}</For>
          </select>
          <select aria-label="Sort order" name="sort" value={query.get("sort") || "new"}>
            <option value="new">Newest</option>
            <option value="popular">Most liked</option>
          </select>
          <button class="st-action">Search</button>
        </form>
        <div class="st-grid">
          <For each={data()!.items}>{(item) => <Card work={item} />}</For>
        </div>
        <Show when={!data()!.items.length}>
          <section class="st-empty">
            <div class="st-record">{filtered ? "?" : "✦"}</div>
            <div>
              <h2>
                {filtered
                  ? "No matches"
                  : tab === "mine"
                    ? "Your first release"
                    : tab === "review"
                      ? "The queue is clear"
                      : tab === "saved"
                        ? "Your playlist is empty"
                        : tab === "following"
                          ? "No new releases"
                          : "Take the first slot"}
              </h2>
              <p>
                {filtered
                  ? "Try a different title or format."
                  : tab === "following"
                    ? "Follow creators to find their work here."
                    : tab === "review"
                      ? "New submissions and reports will appear here."
                      : tab === "saved"
                        ? "Add a release from Discover to play it again."
                        : "Share an original game, track, video or piece of art. Every release gets a human review."}
              </p>
              <div class="st-row">
                <Show
                  when={filtered || tab === "saved" || tab === "following"}
                  fallback={
                    <Show when={tab !== "review"}>
                      <a class="st-action" href="/studio?tab=upload" target="_self">
                        Start a draft
                      </a>
                    </Show>
                  }
                >
                  <a class="st-action" href="/studio" target="_self">
                    Browse all
                  </a>
                </Show>
                <a href="/#watch" target="_self">
                  Watch NGG TV →
                </a>
              </div>
            </div>
          </section>
        </Show>
        <div class="st-row">
          <Show when={page > 0}>
            <a href={link("page", String(page - 1))} target="_self">
              ← Previous
            </a>
          </Show>
          <Show when={data()!.more}>
            <a href={link("page", String(page + 1))} target="_self">
              Next page →
            </a>
          </Show>
        </div>
      </>
    );
  }
  return (
    <section class="ngg-studio">
      <div class="st-banner">
        <div>
          <small>NGG • Creator channel</small>
          <h1>Studio</h1>
        </div>
        <a class="st-action" href="/studio?tab=upload" target="_self">
          ＋ Create
        </a>
      </div>
      <Show when={tab !== "upload" && labTransfer()}>
        <a href="/studio?tab=upload&kind=meme&from=lab" target="_self">
          Continue your Meme Lab draft →
        </a>
      </Show>
      <div class="st-tabs">
        <For
          each={Object.entries({
            discover: "Discover",
            following: "Following",
            saved: "Playlist",
            mine: "My work",
            ...(data()?.viewer.curator ? { review: "Review queue" } : {})
          })}
        >
          {([name, label]) => (
            <a
              href={"/studio?tab=" + name}
              target="_self"
              aria-current={tab === name && !workId ? "page" : undefined}
            >
              {label}
            </a>
          )}
        </For>
      </div>
      <Show when={problem()}>
        <p role="alert" class="st-warn">
          {problem()}
        </p>
      </Show>
      <Show when={message()}>
        <p role="status" class="st-info">
          {message()}
        </p>
      </Show>
      <Show
        when={data()}
        fallback={
          <Show when={busy()}>
            <p>Loading releases…</p>
          </Show>
        }
      >
        <Show
          when={workId}
          fallback={
            <Show when={tab === "upload"} fallback={<Shelf />}>
              <Editor />
            </Show>
          }
        >
          <Detail />
        </Show>
      </Show>
    </section>
  );
}
