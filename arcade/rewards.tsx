import { createSignal, For, Show, onSettled } from "solid-js";
import { player, post, identityHeaders } from "./account";
import { wardrobe, badges, packs } from "../shared/perks";
import "./rewards.css";
type Rank = { handle: string; games: number; points: number };
type Offer = {
  id: string;
  sponsor: string;
  label: string;
  coins: number;
  joined: number;
  earned: number;
  slots: number;
  used: number;
  expires: number;
};
type Hub = {
  balance: number;
  owned: { sku: string; equipped: number }[];
  stats: Record<string, number>;
  unlocked: boolean[];
  claimed: string[];
  offers: Offer[];
  monthly: Rank[];
  cup: Rank[];
  week: string;
  month: string;
  entered: boolean;
  staff: boolean;
  earnings: { status: string; cents: number }[];
  billing: string;
  reviews: {
    source: string;
    handle: string;
    cents: number;
    status: string;
    label: string;
    sponsor: string;
  }[];
  campaigns: Offer[];
};
const dollars = (c: number) => "$" + (c / 100).toFixed(2);
export function Rewards() {
  const store = location.pathname.startsWith("/shop");
  document.title = (store ? "Bongo’s shop" : "Events") + " · NGG";
  const [hub, update] = createSignal<Hub>(),
    [busy, setBusy] = createSignal(false),
    [note, say] = createSignal(""),
    [failed, fail] = createSignal(false);
  const confirmed = new URLSearchParams(location.search).get("checkout");
  const signed = !!player?.email;
  async function run(path = "", body: object = {}) {
    if (busy()) return;
    setBusy(true);
    fail(false);
    say("");
    try {
      if (path) {
        const receipt = await post<{ url?: string }>("rewards/" + path, body);
        if (receipt.url) {
          location.assign(receipt.url);
          return;
        }
      }
      const r = await fetch("/api/arcade/rewards/hub", { headers: identityHeaders(), cache: "no-store" });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      update(result);
      if (path) say("Saved.");
    } catch (e) {
      fail(true);
      say(e instanceof Error ? e.message : "Couldn’t connect. Try again.");
    } finally {
      setBusy(false);
    }
  }
  onSettled(() => void run());
  function ranks(rows: Rank[]) {
    return (
      <ol class="rw-ranks">
        <For each={rows} fallback={<li>No scores yet. Play a public match to get started.</li>}>
          {(r, i) => (
            <li>
              <b>{i() + 1}</b>
              <a href={"/u/" + r.handle} target="_self">
                @{r.handle}
              </a>
              <span>{r.games} played</span>
              <strong>{r.points} pts</strong>
            </li>
          )}
        </For>
      </ol>
    );
  }
  return (
    <div class="rw">
      <div class="rw-top">
        <div>
          <small>NGG • {store ? "AVATAR SHOP" : "COMPETITIONS"}</small>
          <h1>{store ? "Bongo’s boardwalk" : "The victory lap"}</h1>
          <p>
            {store
              ? "Win badges in public matches. Trade coins for profile flair."
              : "Earn 3 points per win and 1 per draw in public matches."}
          </p>
        </div>
        <div>
          <strong>✦ {hub()?.balance ?? "—"} coins</strong>
          <a href={store ? "/events" : "/shop"} target="_self">
            {store ? "Earn coins" : "Visit shop"} →
          </a>
        </div>
      </div>
      <div class="rw-row">
        <span role="status" class={failed() ? "rw-red" : ""}>
          {busy() ? "Loading…" : note() || (!signed ? "Sign in to earn rewards and enter events." : "")}
        </span>
        <button disabled={busy()} onClick={() => void run()}>
          Refresh
        </button>
      </div>
      <Show when={hub()}>
        {(h) => (
          <>
            <Show
              when={store}
              fallback={
                <>
                  <section class="rw-panel">
                    <div class="rw-row">
                      <h2>Your achievements</h2>
                      <a href="/play" target="_self">
                        Find a match →
                      </a>
                    </div>
                    <p>
                      {h().stats.games} games · {h().stats.wins} wins · {h().stats.opponents} opponents
                    </p>
                    <div class="rw-grid">
                      <For each={badges}>
                        {(item, i) => {
                          const done = () => h().claimed.includes("badge:" + item.id);
                          return (
                            <article>
                              <b>{item.label}</b>
                              <p>{item.hint}</p>
                              <button
                                disabled={!h().unlocked[i()] || done() || busy()}
                                onClick={() => void run("claim", { badge: item.id })}
                              >
                                {done()
                                  ? "Collected ✓"
                                  : (h().unlocked[i()] ? "Claim " : "Locked · ") + item.coins + " coins"}
                              </button>
                            </article>
                          );
                        }}
                      </For>
                    </div>
                  </section>
                  <div class="rw-split">
                    <section class="rw-panel">
                      <small>MONTHLY • {h().month}</small>
                      <h2>Season leaders</h2>
                      {ranks(h().monthly)}
                    </section>
                    <section class="rw-panel">
                      <small>WEEK OF {h().week} · UTC</small>
                      <h2>Boardwalk Cup</h2>
                      <p>Both members must enter before playing. Highest points by Monday wins the week.</p>
                      <button disabled={busy() || h().entered || !signed} onClick={() => void run("enter")}>
                        {h().entered ? "Entered ✓" : "Enter free"}
                      </button>
                      {ranks(h().cup)}
                    </section>
                  </div>
                  <p>
                    Rankings count the first three games per opponent per UTC day. Both players need verified
                    accounts. Only{" "}
                    <a href="/social?tab=settings" target="_self">
                      public handles
                    </a>{" "}
                    appear here. Reaction and typing races are practice only.
                  </p>
                  <section class="rw-panel">
                    <h2>Sponsored challenges</h2>
                    <p>
                      Optional. Finish a public match with another member after joining. One claim per
                      opponent every 24 hours. Coins are for cosmetics only.
                    </p>
                    <div class="rw-grid">
                      <For each={h().offers} fallback={<p>No active sponsors this week.</p>}>
                        {(o) => (
                          <article>
                            <small>Ad · {o.sponsor}</small>
                            <b>{o.label}</b>
                            <p>
                              {o.coins} coins • {o.slots - o.used} left • Ends{" "}
                              {new Date(o.expires * 1000).toLocaleDateString()}
                            </p>
                            <button
                              disabled={!signed || !!o.earned || busy() || o.slots === o.used}
                              onClick={() => void run(o.joined ? "complete" : "opt-in", { offer: o.id })}
                            >
                              {o.earned ? "Collected" : o.joined ? "Claim after playing" : "Join challenge"}
                            </button>
                          </article>
                        )}
                      </For>
                    </div>
                  </section>
                </>
              }
            >
              <section class="rw-panel">
                <h2>Avatar badges</h2>
                <p>Equip one next to your public handle. Each badge is yours to keep.</p>
                <div class="rw-grid">
                  <For each={wardrobe}>
                    {(item) => {
                      const owned = () => h().owned.find((r) => r.sku === item.sku);
                      return (
                        <article class="rw-item">
                          <span aria-hidden="true">{item.symbol}</span>
                          <b>{item.name}</b>
                          <button
                            disabled={
                              !signed ||
                              busy() ||
                              !!owned()?.equipped ||
                              (!owned() && item.cost > h().balance)
                            }
                            onClick={() => void run(owned() ? "equip" : "buy", { sku: item.sku })}
                          >
                            {owned()
                              ? owned()?.equipped
                                ? "Equipped ✓"
                                : "Equip"
                              : "Unlock · " + item.cost + " ✦"}
                          </button>
                        </article>
                      );
                    }}
                  </For>
                </div>
              </section>
              <section class="rw-panel">
                <h2>Coin packs</h2>
                <Show when={confirmed === "return"}>
                  <p>Refresh your balance after payment confirmation.</p>
                </Show>
                <Show
                  when={h().billing !== "off"}
                  fallback={<p>Card purchases are closed. You can earn coins by playing.</p>}
                >
                  <p>
                    Cosmetic coins have no cash value. {h().billing === "test" ? "Test checkout only." : ""}
                  </p>
                  <div class="rw-row">
                    <For each={packs}>
                      {(p) => (
                        <button
                          disabled={busy() || !signed}
                          onClick={() => void run("checkout", { pack: p.quantity })}
                        >
                          {p.quantity} coins · {dollars(p.cents)} USD
                        </button>
                      )}
                    </For>
                  </div>
                </Show>
              </section>
              <section class="rw-panel">
                <h2>Creator earnings</h2>
                <p>Sponsored matches only. Rewards are reviewed separately from player coins.</p>
                <For each={h().earnings} fallback={<p>No earnings yet.</p>}>
                  {(e) => (
                    <p>
                      {e.status} · {dollars(e.cents)} USD
                    </p>
                  )}
                </For>
              </section>
            </Show>
            <Show when={h().staff}>
              <section class="rw-panel">
                <h2>Campaign desk</h2>
                <p>
                  Seven days per campaign. Approve only pre-funded challenges. Enter the creator’s handle
                  without @.
                </p>
                <form
                  class="rw-grid"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = Object.fromEntries(new FormData(e.currentTarget));
                    void run("sponsor", {
                      ...data,
                      slots: Number(data.slots),
                      award: Number(data.award),
                      fee: Number(data.fee)
                    });
                  }}
                >
                  <For each={["sponsor", "creator", "label", "slots", "award", "fee"]}>
                    {(name, i) => (
                      <label>
                        {
                          [
                            "Sponsor",
                            "Creator",
                            "Title",
                            "Completions",
                            "Coins per player",
                            "Creator cents per match"
                          ][i()]
                        }
                        <input
                          name={name}
                          required
                          type={i() > 2 ? "number" : "text"}
                          min="1"
                          maxlength={55}
                        />
                      </label>
                    )}
                  </For>
                  <button disabled={busy()}>Start campaign</button>
                </form>
                <For each={h().campaigns}>
                  {(o) => (
                    <div class="rw-row">
                      <b>
                        {o.sponsor} · {o.label}
                      </b>
                      <button disabled={busy()} onClick={() => void run("stop", { offer: o.id })}>
                        Stop
                      </button>
                    </div>
                  )}
                </For>
                <h2>Review transfers · {h().billing}</h2>
                <For each={h().reviews} fallback={<p>Nothing awaiting review.</p>}>
                  {(r) => (
                    <div class="rw-row">
                      <span>
                        {r.label} · @{r.handle} · {dollars(r.cents)} · {r.status}
                      </span>
                      <For
                        each={
                          r.status === "pending"
                            ? ["approve", "deny"]
                            : r.status === "approved"
                              ? ["transfer"]
                              : r.status === "sending"
                                ? ["transfer", "reconcile"]
                                : []
                        }
                      >
                        {(action) => (
                          <button
                            disabled={
                              busy() || (["transfer", "reconcile"].includes(action) && h().billing === "off")
                            }
                            onClick={() => {
                              if (action === "reconcile") {
                                const transferId = prompt(
                                  "Verify the original transfer using its Stripe transfer ID (tr_…)."
                                );
                                if (transferId)
                                  void run("review", {
                                    source: r.source,
                                    action,
                                    transferId: transferId.trim()
                                  });
                                return;
                              }
                              if (
                                action !== "transfer" ||
                                confirm("Transfer " + dollars(r.cents) + " USD to @" + r.handle + "?")
                              )
                                void run("review", { source: r.source, action });
                            }}
                          >
                            {action === "transfer" && r.status === "sending"
                              ? "Retry transfer safely"
                              : action}
                          </button>
                        )}
                      </For>
                    </div>
                  )}
                </For>
              </section>
            </Show>
          </>
        )}
      </Show>
    </div>
  );
}
