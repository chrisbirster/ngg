import {
  best,
  colors,
  initial,
  outcome,
  range,
  remove,
  row,
  seats,
  shuffle,
  tile,
  total,
  type Rules,
  type Row
} from "./engine.ts";

export const suit = (card: number) => Math.floor(card / 13);
export const rank = (card: number) => card % 13;
export const suits = ["♣", "♦", "♥", "♠"];
export const face = (c: number) =>
  ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"][rank(c)] + suits[suit(c)];
export function card(c: number, run?: () => void, extra = "") {
  return tile(face(c), "card " + ([1, 2].includes(suit(c)) ? "red " : "") + extra, run);
}
const desc = {
  hearts:
    "One hand, no passing. Follow suit. Each heart costs 1, Q♠ costs 13. Take all 26 to give them to everyone else. Lowest score wins.",
  spades:
    "Bid your tricks. You and Bongo share a contract against Nova and Sky. Make it for 10 points per bid and 1 per overtrick, or lose 10 per bid. Spades trump.",
  euchre:
    "Pick trump. You and Bongo need three of five tricks. Trump jack ranks first, then the jack of the same color. Both count as trump. Follow suit if possible."
};
type Mode = keyof typeof desc;
export const jack = (s: number) => s * 13 + 9;
export function effective(card: number, trump: number) {
  return card === jack(3 - trump) ? trump : suit(card);
}
function power(card: number, lead: number, trump: number, euchre: boolean) {
  const side = euchre ? effective(card, trump) : suit(card);
  if (euchre && card === jack(trump)) return 40;
  if (euchre && card === jack(3 - trump)) return 39;
  return (side === trump ? 26 : side === lead ? 13 : 0) + rank(card);
}
const penalty = (c: number) => (suit(c) === 2 ? 1 : c === 49 ? 13 : 0);

export function tricks(mode: Mode, seed: number): Rules {
  const s = initial(seed);
  const euchre = mode === "euchre",
    hearts = mode === "hearts";
  const deck = shuffle(
    s,
    range(52).filter((c) => !euchre || rank(c) >= 7)
  );
  const hands = range(4).map(() => deck.splice(0, euchre ? 5 : 13).sort((a, b) => a - b));
  const bids = hands.map((h) =>
    Math.max(1, h.filter((c) => rank(c) >= 11 || (suit(c) === 3 && rank(c) >= 7)).length)
  );
  const scores = [0, 0, 0, 0];
  const rounds = euchre ? 5 : 13;
  let broken = false,
    ready = hearts,
    trump = hearts ? -1 : 3,
    done = 0;
  let leadSeat = hearts ? hands.findIndex((h) => h.includes(0)) : 0;
  let current: number[] = [],
    previous: string[] = [];
  const who = () => (current.length + leadSeat) % 4;
  const side = (c: number) => (euchre ? effective(c, trump) : suit(c));
  const lead = () => side(current[0]);
  const value = (c: number) => power(c, lead(), trump, euchre);
  function legal() {
    const hand = hands[who()];
    if (hearts && !done && !current.length) return [0];
    let allowed = current.length
      ? hand.filter((c) => side(c) === lead())
      : hand.filter((c) => broken || euchre || side(c) !== (hearts ? 2 : 3));
    if (!allowed.length) allowed = hand;
    if (hearts && !done && allowed.some((c) => !penalty(c))) allowed = allowed.filter((c) => !penalty(c));
    return allowed;
  }
  function finish() {
    if (hearts) {
      const moon = scores.indexOf(26);
      if (moon >= 0) for (const i of range(4)) scores[i] = moon === i ? 0 : 26;
      const low = Math.min(...scores.slice(1));
      s.outcome = outcome(low - scores[0]);
      s.score = scores[0];
      s.note =
        (moon >= 0 ? seats[moon] + " shot the moon! " : "") +
        "You took " +
        s.score +
        " penalty points. Lowest bot: " +
        low +
        ".";
    } else {
      function team(i: number) {
        const won = scores[i] + scores[i + 2],
          bid = bids[i] + bids[i + 2];
        return euchre ? won : won >= bid ? 10 * bid + won - bid : -10 * bid;
      }
      s.score = team(0);
      s.outcome = outcome(s.score - team(1));
      s.note = "You + Bongo: " + s.score + " · Nova + Sky: " + team(1) + (euchre ? " tricks" : " points");
    }
  }
  function place(c: number) {
    remove(hands[who()], c);
    if (side(c) === (hearts ? 2 : trump)) broken = true;
    current.push(c);
    if (current.length < 4) return;
    const winner = (leadSeat + current.indexOf(best(current, value))) % 4;
    previous = current.map((c, i) => seats[(leadSeat + i) % 4] + " " + face(c));
    const points = hearts ? total(current.map(penalty)) : 1;
    scores[winner] += points;
    s.score = scores[0];
    s.note =
      seats[winner] +
      (winner ? " takes" : " take") +
      " the trick" +
      (hearts ? " (" + points + " penalty points)" : "") +
      ".";
    leadSeat = winner;
    current = [];
    done++;
    if (done === rounds) finish();
  }
  function response() {
    const options = legal();
    if (!current.length) return best(options, (c) => (hearts ? -rank(c) : rank(c)));
    const high = best(current, value);
    const partnerAhead = (leadSeat + current.indexOf(high) + 2) % 4 === who();
    if (hearts)
      return best(options, (c) => (value(c) < value(high) ? 100 + penalty(c) * 10 + rank(c) : -rank(c)));
    const winning = options.filter((c) => value(c) > value(high));
    return !partnerAhead && winning.length
      ? best(winning, (c) => -value(c))
      : best(options, (c) => -value(c));
  }
  function runBots() {
    while (!s.outcome && who() !== 0) place(response());
  }
  if (hearts) runBots();
  function frame() {
    const allowed = legal();
    const rows: Row[] = [];
    const meters = seats.map(
      (name, i) => name + " " + scores[i] + (mode === "spades" && ready ? "/" + bids[i] : "")
    );
    let status = "Follow " + suits[lead()];
    if (!ready) {
      status = euchre ? "Choose trump" : "Bid your tricks";
      rows.push(
        row(
          range(euchre ? 4 : 13).map((i) =>
            tile(euchre ? suits[i] : String(i + 1), euchre ? "trump " + colors[i] : "", () => {
              ready = true;
              if (euchre) trump = i;
              else bids[0] = i + 1;
            })
          ),
          "",
          euchre ? 4 : 7
        )
      );
    } else {
      status =
        (!current.length ? "Lead a card" : "Follow " + suits[lead()]) +
        " · " +
        Math.min(done + 1, rounds) +
        "/" +
        rounds;
      if (!hearts) status += " · " + suits[trump] + " trump";
      if (previous.length)
        rows.push(
          row(
            previous.map((c) => tile(c, "tag")),
            "",
            4,
            "Last trick"
          )
        );
      if (!s.outcome)
        rows.push(
          row(
            range(4).map((i) =>
              tile(
                seats[(leadSeat + i) % 4] + "\n" + (current[i] === undefined ? "–" : face(current[i])),
                i === current.length ? "highlight" : "seat"
              )
            ),
            "",
            4
          )
        );
    }
    if (!s.outcome)
      rows.push(
        row(
          hands[0].map((c) => {
            const playable = ready && allowed.includes(c);
            return card(
              c,
              playable
                ? () => {
                    place(c);
                    runBots();
                  }
                : undefined,
              ready && !playable ? "dim" : ""
            );
          }),
          "",
          euchre ? 5 : 7,
          "Your hand"
        )
      );
    return { status, meters, rows };
  }
  return { tips: desc[mode], frame, round: s };
}
