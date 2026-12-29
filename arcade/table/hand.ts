import {
  best,
  colors,
  initial,
  outcome,
  range,
  remove,
  row,
  shuffle,
  tile,
  total,
  type Rules,
  type Row
} from "./engine.ts";
import { card, face, rank, suit } from "./tricks.ts";

const pips = (c: number) => Math.min(10, ((rank(c) + 1) % 13) + 1);
const arc = (c: number) => suit(c) * 13 + ((rank(c) + 1) % 13);
function sortHand(h: number[]) {
  h.sort((a, b) => arc(a) - arc(b));
}

// Enumerate runs and rank groups once; solve disjoint melds for all possible discards.
export function melds(h: number[]) {
  const groups: number[] = [];
  const bit = (i: number) => 1 << i;
  const order = range(h.length).sort((i, j) => arc(h[i]) - arc(h[j]));
  for (let p = 0; p < h.length; p++) {
    let mask = bit(order[p]);
    for (let q = p + 1; q < h.length; q++) {
      const cur = order[q],
        prev = order[q - 1];
      if (suit(h[cur]) !== suit(h[prev]) || arc(h[cur]) !== arc(h[prev]) + 1) break;
      mask |= bit(cur);
      if (q - p >= 2) groups.push(mask);
    }
  }
  for (const r of new Set(h.map(rank))) {
    const indices = order.filter((i) => rank(h[i]) === r);
    if (indices.length < 3) continue;
    const mask = total(indices.map(bit));
    groups.push(mask);
    if (indices.length === 4) for (const i of indices) groups.push(mask ^ bit(i));
  }
  type Combo = { points: number; mask: number };
  const cache = new Map<number, Combo>();
  function solve(left: number): Combo {
    const existing = cache.get(left);
    if (existing) return existing;
    let result = { points: 0, mask: 0 };
    for (const i of order) if (left & bit(i)) result.points += pips(h[i]);
    for (const group of groups) {
      if ((group & left) !== group) continue;
      const sub = solve(left ^ group);
      if (sub.points < result.points) result = { points: sub.points, mask: sub.mask | group };
    }
    cache.set(left, result);
    return result;
  }
  return (discard?: number) =>
    solve((bit(h.length) - 1) ^ (discard === undefined ? 0 : bit(h.indexOf(discard))));
}

export function rummy(seed: number): Rules {
  const s = initial(seed);
  const stock = shuffle(s, range(52));
  const h = [stock.splice(0, 10), stock.splice(0, 10)];
  h.forEach(sortHand);
  const pile = [stock.pop()!];
  let drawn = -1;
  const top = () => pile[pile.length - 1];
  function end(knocker: number) {
    const [a, b] = h.map((hand) => melds(hand)().points);
    const undercut = knocker === 0 ? a >= b : b >= a;
    const gin = knocker >= 0 && (knocker ? b : a) === 0;
    const points = Math.abs(a - b) + (knocker >= 0 && (gin || undercut) ? 25 : 0);
    s.outcome = knocker < 0 ? "draw" : a === b ? (knocker ? "win" : "loss") : outcome(b - a);
    s.score = s.outcome === "win" ? points : 0;
    s.note =
      knocker < 0
        ? "Stock exhausted."
        : (knocker ? "Nova" : "You") +
          (gin ? " got gin! " : undercut ? " got undercut! " : " knocked. ") +
          a +
          " vs " +
          b +
          " deadwood · " +
          points +
          " points.";
  }
  function bot() {
    const hand = h[1];
    const old = melds(hand)().points;
    const test = melds([...hand, top()]);
    const visible = best(hand, (c) => -test(c).points);
    const pickup = test(visible).points < old ? pile.pop()! : stock.pop()!;
    hand.push(pickup);
    const calc = melds(hand);
    const toss = best(
      hand.filter((c) => c !== pickup),
      (c) => -calc(c).points
    );
    remove(hand, toss);
    pile.push(toss);
    s.note = "Nova discarded " + face(toss) + ".";
    if (melds(hand)().points <= 10) end(1);
    else if (stock.length <= 2) end(-1);
  }
  function frame() {
    const hand = h[0],
      mustDiscard = hand.length === 11;
    const { points, mask } = melds(hand)();
    const rows: Row[] = [];
    if (!s.outcome) {
      rows.push(
        row(
          [
            tile(
              "Stock · " + stock.length,
              "back",
              mustDiscard
                ? undefined
                : () => {
                    hand.push(stock.pop()!);
                    drawn = -1;
                    sortHand(hand);
                  }
            ),
            tile(
              "Pile · " + (pile.length ? face(top()) : "–"),
              "gold",
              mustDiscard
                ? undefined
                : () => {
                    drawn = pile.pop()!;
                    hand.push(drawn);
                    sortHand(hand);
                  }
            )
          ],
          "",
          2
        )
      );
    }
    rows.push(
      row(
        hand.map((c, i) =>
          card(
            c,
            !s.outcome && mustDiscard && c !== drawn
              ? () => {
                  remove(hand, c);
                  pile.push(c);
                  drawn = -1;
                  if (melds(hand)().points <= 10) end(0);
                  else if (stock.length <= 2) end(-1);
                  else bot();
                }
              : undefined,
            (mask & (1 << i) ? "meld " : "") + (drawn === c ? "dim" : "")
          )
        ),
        "",
        6,
        "Your hand · gold cards are melded"
      )
    );
    if (s.outcome)
      rows.push(
        row(
          h[1].map((c) => card(c)),
          "",
          5,
          "Nova"
        )
      );
    return {
      rows,
      status: mustDiscard ? "Discard one card" : "Draw from stock or pile",
      meters: ["Deadwood " + points, "Knock ≤ 10", "Nova · 10 cards"]
    };
  }
  return {
    tips: "Make 3+ equal ranks or consecutive cards of one suit. Ace low. Discard to automatically knock at 10 or less unmatched points. Lower wins. Gin or undercut adds 25. No layoffs in this sprint.",
    round: s,
    frame
  };
}

const symbols = ["☀", "♥", "◆", "✦"];
const tint = (c: number) => Math.floor((c % 36) / 9);
const value = (c: number) => (c % 9) + 1;
const neon = (c: number) => symbols[tint(c)] + " " + value(c);
export function colorsGame(seed: number): Rules {
  const s = initial(seed),
    deck = shuffle(s, range(72));
  const hands = [deck.splice(0, 7), deck.splice(0, 7)];
  const pile = [deck.pop()!];
  const top = () => pile[pile.length - 1];
  const can = (c: number) => tint(c) === tint(top()) || value(c) === value(top());
  const render = (c: number, run?: () => void, dim = false) =>
    tile(neon(c), "switch " + colors[tint(c)] + (dim ? " dim" : ""), run);
  let turns = 0;
  function draw(player: number) {
    if (deck.length === 0) deck.push(...shuffle(s, pile.splice(0, pile.length - 1)));
    if (deck.length) hands[player].push(deck.pop()!);
  }
  function play(player: number, c?: number) {
    const h = hands[player];
    turns++;
    if (c === undefined) draw(player);
    else {
      remove(h, c);
      pile.push(c);
      if (value(c) === 7) draw(1 - player);
    }
    s.score = hands[1].length - hands[0].length;
    if (!h.length) s.outcome = player === 0 ? "win" : "loss";
    else if (turns >= 140 || (deck.length === 0 && pile.length === 1)) s.outcome = outcome(s.score);
    return value(c ?? -1) === 9 && c !== undefined && h.some(can);
  }
  function submit(c?: number) {
    const bonus = play(0, c);
    if (bonus) {
      s.note = "Encore! Match again.";
      return;
    }
    const moves: string[] = [];
    while (!s.outcome) {
      const h = hands[1];
      const pick = best(
        h.filter(can),
        (c) =>
          Number(value(c) === 9) * 15 +
          Number(value(c) === 7) * 8 +
          h.filter((x) => tint(x) === tint(c)).length
      );
      moves.push(pick === undefined ? "drew" : neon(pick));
      if (!play(1, pick)) break;
    }
    s.note = moves.length ? "Nova · " + moves.join(" → ") : "";
  }
  function frame() {
    const active = !s.outcome;
    const legal = hands[0].some(can);
    return {
      meters: ["You · " + hands[0].length, "Nova · " + hands[1].length, "Stock " + deck.length],
      status: legal ? "Match a symbol or number" : "No match. Draw one.",
      rows: [
        row(
          [render(top()), tile("Draw one", "back", active && !legal ? () => submit() : undefined)],
          "center",
          2
        ),
        row(
          hands[0].map((c) => render(c, active && can(c) ? () => submit(c) : undefined, !can(c))),
          "",
          Math.min(5, hands[0].length) || 1,
          "Your hand"
        )
      ]
    };
  }
  return {
    tips: "Match the symbol or number to empty your hand. A 7 adds one card to your rival. A 9 lets you keep playing if you have a match. Draw only if stuck. Fewest cards after 140 turns wins.",
    round: s,
    frame
  };
}
