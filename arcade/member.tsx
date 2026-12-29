import { createSignal, For, onSettled, Show } from "solid-js";
import {
  player,
  displayName,
  loginToken,
  sessionChanged,
  post,
  finishWrites,
  syncStatus,
  type Player
} from "./account";
import { claimFiles } from "./profileMedia";
export function Member() {
  let popup!: HTMLDialogElement;
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const [preview, setPreview] = createSignal("");
  const [sent, setSent] = createSignal(false);
  const [confirm, setConfirm] = createSignal(Boolean(loginToken));
  onSettled(() => {
    if (loginToken) popup.showModal();
  });
  async function act(job: () => Promise<void>, signOut = false) {
    if (busy()) return;
    setBusy(true);
    setError("");
    try {
      try {
        await finishWrites();
      } catch (e) {
        if (!signOut || !window.confirm("Some changes could not be saved. Sign out anyway?")) throw e;
      }
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function verify() {
    const next = await post<Player>("auth/verify", { token: loginToken });
    if (next.playerId === player?.playerId) {
      try {
        await claimFiles();
      } catch {
        try {
          sessionStorage.setItem(
            "ngg.mediaError",
            "Signed in, but a file didn’t sync. Choose it again in Customize."
          );
        } catch {
          /* Successful authentication still takes effect. */
        }
      }
    }
    sessionChanged();
    location.replace("/profile");
  }
  async function send(email: string) {
    const result = await post<{ previewUrl?: string }>("auth/request", { email });
    setPreview(result.previewUrl || "");
    setSent(true);
  }
  return (
    <>
      <button
        class="member"
        onClick={() => popup.showModal()}
        aria-label={player?.email ? "Account for " + displayName() : "Sign in"}
      >
        <span>{player?.email ? displayName() : "Sign in"}</span>
      </button>
      <dialog ref={popup} class="member-window" aria-label="Player account">
        <div class="member-title">
          <h2>{player?.email ? displayName() : "Keep your progress"}</h2>
          <button aria-label="Close account" onClick={() => popup.close()}>
            ✕
          </button>
        </div>
        <Show when={player} fallback={<p>Can’t connect to the arcade. Reload to try again.</p>}>
          <Show
            when={!player?.email}
            fallback={
              <>
                <p>{player?.email}</p>
                <a class="sign-action" target="_self" href="/profile">
                  My profile
                </a>
                <a href="/social?tab=settings" target="_self">
                  Public profile & privacy
                </a>
                <a href="/social?tab=alerts" target="_self">
                  Notifications
                </a>
                <button
                  disabled={busy()}
                  onClick={() =>
                    act(async () => {
                      await post("auth/logout");
                      sessionChanged();
                      location.replace("/");
                    }, true)
                  }
                >
                  Sign out
                </button>
              </>
            }
          >
            <Show
              when={!confirm()}
              fallback={
                <>
                  <p>Confirm your sign-in in the same browser where you asked for the link.</p>
                  <button class="sign-action" disabled={busy()} onClick={() => act(verify)}>
                    Finish sign-in
                  </button>
                  <button onClick={() => setConfirm(false)}>Request a new link</button>
                </>
              }
            >
              <Show
                when={!sent()}
                fallback={
                  <>
                    <p>Check your inbox. Open the link here within 10 minutes.</p>
                    <Show when={preview()}>
                      <a
                        class="sign-action"
                        target="_self"
                        href={preview()}
                        onClick={(e) => {
                          e.preventDefault();
                          location.replace("/?preview=1" + new URL(preview()).hash);
                        }}
                      >
                        Test link · local only
                      </a>
                    </Show>
                    <button onClick={() => setSent(false)}>Use another email</button>
                  </>
                }
              >
                <p>
                  New here? Take your guest saves, profile and chosen media with you. Returning players get
                  their existing account back.
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const email = String(new FormData(e.currentTarget).get("email"));
                    void act(() => send(email));
                  }}
                >
                  <label>
                    Email address
                    <input
                      type="email"
                      name="email"
                      required
                      maxlength={254}
                      placeholder="you@example.com"
                      autocomplete="email"
                    />
                  </label>
                  <button class="sign-action" disabled={busy()}>
                    {busy() ? "Sending…" : "Email me a magic link"}
                  </button>
                </form>
              </Show>
              <a href="/profile">Customize guest profile →</a>
            </Show>
          </Show>
          <Show when={player?.rooms.length}>
            <h3>Recent Tic-Tac-Toe rooms</h3>
            <For each={player?.rooms ?? []}>
              {(room) => (
                <a target="_self" class="saved-room" href={"/arcade#" + room.id}>
                  {room.mode === "solo" ? "vs Nova" : "Friend match"} · {room.id.slice(0, 6)} ↗
                </a>
              )}
            </For>
          </Show>
        </Show>
        <small role="status">{syncStatus()}</small>
        <Show when={error()}>
          <p role="alert">{error()}</p>
        </Show>
      </dialog>
    </>
  );
}
