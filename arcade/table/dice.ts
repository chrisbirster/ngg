import {
  best,
  initial,
  outcome,
  random,
  range,
  remove,
  row,
  shuffle,
  tile,
  total,
  type Rules,
  type Row
} from "./engine.ts";
const faces = "⚀⚁⚂⚃⚄⚅";
const categories = [
  "Ones",
  "Twos",
  "Threes",
  "Fours",
  "Fives",
  "Sixes",
  "Choice",
  "Four-kind",
  "Full house",
  "Low run",
  "High run",
  "Yacht"
];
export function diceScores(dice: number[]) {
  const count = range(6).map((i) => dice.filter((d) => d === i + 1).length);
  const sum = total(dice);
  return [
    ...count.map((n, i) => n * (i + 1)),
    sum,
    count.some((n) => n >= 4) ? sum : 0,
    count.includes(3) && count.includes(2) ? sum : 0,
    count.slice(0, 5).every(Boolean) ? 30 : 0,
    count.slice(1).every(Boolean) ? 30 : 0,
    count.includes(5) ? 50 : 0
  ];
}
export function yacht(seed: number): Rules {
  const s = initial(seed);
  const cards = [range(12).map(() => -1), range(12).map(() => -1)];
  const points = (p: number) => total(cards[p].filter((n) => n > 0));
  const roll = () => range(5).map(() => random(s, 6) + 1);
  const held = new Set<number>();
  let hand = roll(),
    rolls = 1;
  function mark(i: number) {
    cards[0][i] = diceScores(hand)[i];
    s.score = points(0);
    const bot = roll();
    for (let turn = 0; turn < 2; turn++) {
      const freq = (n: number) => bot.filter((x) => x === n).length;
      const aim = best(bot, (x) => freq(x) * 10 + x);
      for (let d = 0; d < 5; d++) if (bot[d] !== aim) bot[d] = random(s, 6) + 1;
    }
    const scores = diceScores(bot);
    const slot = best(
      range(12).filter((n) => cards[1][n] === -1),
      (n) => scores[n] - (n === 6 ? 15 : n < 6 ? (n + 1) * 2 : 3)
    );
    cards[1][slot] = scores[slot];
    s.note =
      "Nova rolled " +
      bot.map((d) => faces[d - 1]).join(" ") +
      " · " +
      categories[slot] +
      " +" +
      scores[slot];
    if (!cards[0].includes(-1)) s.outcome = outcome(points(0) - points(1));
    else {
      hand = roll();
      rolls = 1;
      held.clear();
    }
  }
  function frame() {
    const scores = diceScores(hand);
    const rows: Row[] = [
      row(
        hand.map((d, i) =>
          tile(
            faces[d - 1],
            "dice " + (held.has(i) ? "gold" : "card"),
            rolls < 3 && !s.outcome
              ? () => {
                  if (held.has(i)) held.delete(i);
                  else held.add(i);
                }
              : undefined,
            "Die " + (i + 1) + ", " + d + (held.has(i) ? " held" : "")
          )
        ),
        "",
        5
      )
    ];
    if (!s.outcome)
      rows.push(
        row([
          tile(
            "Reroll · " + (3 - rolls) + " left",
            "",
            rolls < 3 && held.size < 5
              ? () => {
                  const next = roll();
                  hand = hand.map((n, i) => (held.has(i) ? n : next[i]));
                  rolls++;
                }
              : undefined
          )
        ])
      );
    rows.push(
      row(
        categories.map((category, i) => {
          const score = cards[0][i];
          return score === -1
            ? tile(category + "\n+" + scores[i], scores[i] ? "slot cyan" : "slot soft", () => mark(i))
            : tile(category + "\n✓ " + score, "slot tag");
        }),
        "",
        3,
        "Your scorecard"
      )
    );
    return {
      rows,
      status: rolls < 3 ? "Hold dice or bank a score" : "Choose a score",
      meters: [
        "You " + s.score,
        "Nova " + points(1),
        "Rounds " + cards[0].filter((n) => n >= 0).length + "/12"
      ]
    };
  }
  return {
    tips: "Tap dice to hold. Up to 3 rolls per round, then use one slot. Faces count matching dice. Choice sums all dice. Four-kind and full house score the sum. Runs 1–5 or 2–6 score 30. Five alike score 50.",
    frame,
    round: s
  };
}

type Domino = [number, number];
const describe = ([a, b]: Domino) => a + "┃" + b;
export function dominoes(seed: number): Rules {
  const s = initial(seed);
  const bone = shuffle(
    s,
    range(7).flatMap((i) => range(i + 1).map((j) => [j, i] as Domino))
  );
  const hands = [bone.splice(0, 7), bone.splice(0, 7)];
  const line: Domino[] = [];
  const left = () => line[0][0],
    right = () => line[line.length - 1][1];
  const value = (player: number) => total(hands[player].flat());
  function moves(player: number) {
    return hands[player].flatMap((d) => {
      const out: { d: Domino; side: "left" | "right" }[] = [];
      if (line.length && d.includes(left())) out.push({ d, side: "left" });
      if (!line.length || d.includes(right())) out.push({ d, side: "right" });
      return out;
    });
  }
  function take(p: number) {
    let n = 0;
    while (!moves(p).length && bone.length) {
      hands[p].push(bone.pop()!);
      n++;
    }
    return n;
  }
  function place(p: number, move: ReturnType<typeof moves>[number]) {
    const { d, side } = move;
    remove(hands[p], d);
    if (side === "left") line.unshift(d[1] === left() ? d : [d[1], d[0]]);
    else line.push(!line.length || d[0] === right() ? d : [d[1], d[0]]);
    checkBlocked(p);
  }
  function checkBlocked(p: number) {
    if (!hands[p].length || (!bone.length && !moves(0).length && !moves(1).length)) {
      s.outcome = !hands[p].length ? (p ? "loss" : "win") : outcome(value(1) - value(0));
      s.score = Math.max(0, value(1) - value(0));
      s.note = "Remaining pips · You " + value(0) + " / Nova " + value(1);
    }
  }
  function move(d?: Domino, side: "left" | "right" = "right") {
    if (d) place(0, { d, side });
    if (s.outcome) return;
    take(1);
    const next = best(moves(1), (m) => total(m.d));
    if (next) place(1, next);
    if (!s.outcome) {
      const n = take(0);
      s.note = (next ? "Nova played " + describe(next.d) : "Nova passed") + (n ? " · You drew " + n : "");
      checkBlocked(0);
    }
  }
  const frame = () => {
    const options = moves(0);
    const rows: Row[] = [];
    if (line.length)
      rows.push(
        row(
          line.map((d) => tile(describe(d), "bone tag")),
          "wrap",
          undefined,
          "Open ends · " + left() + " and " + right()
        )
      );
    if (!s.outcome) {
      rows.push(
        row(
          hands[0].map((d) => tile(describe(d), "bone " + (options.some((m) => m.d === d) ? "card" : "dim"))),
          "wrap",
          undefined,
          "Your tiles"
        )
      );
      if (!options.length) rows.push(row([tile("Pass", "gold", () => move())]));
      for (const m of ["left", "right"] as const) {
        const items = options.filter((x) => x.side === m);
        if (items.length)
          rows.push(
            row(
              items.map(({ d }) => tile(describe(d), "bone cyan", () => move(d, m))),
              "wrap",
              undefined,
              line.length ? "Play " + m : "Start the chain"
            )
          );
      }
    }
    return {
      rows,
      status: "Connect the ends",
      meters: ["Pips " + value(0), "Nova · " + hands[1].length, "Yard " + bone.length]
    };
  };
  return {
    tips: "Choose a matching tile under either end. When blocked, draw automatically until you can play. Empty your hand first or keep the fewest pips when the chain locks.",
    frame,
    round: s
  };
}

const businesses = [
  "Pier",
  "Soda",
  "Club",
  "Skate",
  "Bingo",
  "Pier 2",
  "Surf",
  "Yard",
  "Hotel",
  "Prize",
  "Café",
  "Film",
  "Radio",
  "Show",
  "Chips",
  "Pier 3"
];
export function tycoon(seed: number): Rules {
  const s = initial(seed);
  const wallet = [210, 210],
    at = [0, 0],
    owner = range(16).map(() => -1),
    upgrade = range(16).map(() => false);
  let turn = 1,
    waiting = false;
  const price = (j: number) => 45 + 5 * j;
  const rent = (j: number) => Math.ceil(price(j) * 0.45) * (upgrade[j] ? 2 : 1);
  const amount = (j: number) => (owner[j] < 0 ? price(j) : Math.ceil(price(j) / 2));
  const worth = (p: number) =>
    wallet[p] +
    total(
      range(16)
        .filter((j) => owner[j] === p)
        .map((j) => price(j) + (upgrade[j] ? Math.ceil(price(j) / 2) : 0))
    );
  const event = (j: number) => j === 0 || j % 5 === 4;
  function step(p: number) {
    const who = p ? "Nova" : "You";
    const roll = random(s, 6) + 1;
    at[p] += roll;
    if (at[p] >= 16) {
      at[p] -= 16;
      wallet[p] += 80;
    }
    const j = at[p];
    s.note += who + " " + faces[roll - 1] + " → " + businesses[j];
    if (event(j)) {
      const money = j === 0 ? 45 : random(s, 2) ? 55 : -25;
      wallet[p] += money;
      s.note += " " + (money > 0 ? "+" : "") + money;
    } else if (owner[j] === 1 - p) {
      wallet[p] -= rent(j);
      wallet[1 - p] += rent(j);
      s.note += " −" + rent(j) + " rent";
    } else if (!upgrade[j] && wallet[p] >= amount(j)) {
      if (!p) waiting = true;
      else if (wallet[p] > amount(j) + 15) {
        deal(p);
        s.note += " invested";
      }
    }
    s.note += ". ";
    if (wallet[p] < 0) s.outcome = p ? "win" : "loss";
  }
  function deal(p: number) {
    const j = at[p];
    wallet[p] -= amount(j);
    upgrade[j] = owner[j] === p;
    owner[j] = p;
  }
  function next(buy = false) {
    if (!waiting) {
      s.note = "";
      step(0);
      if (waiting || s.outcome) {
        s.score = worth(0);
        return;
      }
    }
    if (buy) deal(0);
    waiting = false;
    step(1);
    s.score = worth(0);
    if (!s.outcome && turn === 16) s.outcome = outcome(worth(0) - worth(1));
    if (s.outcome) s.note += "Worth · " + worth(0) + " vs " + worth(1);
    else turn++;
  }
  function frame() {
    const j = at[0];
    const rows = [
      row(
        range(16).map((i) =>
          tile(
            businesses[i] +
              (upgrade[i] ? "★" : "") +
              "\n" +
              ([at[0] === i ? "YOU" : "", at[1] === i ? "BOT" : ""].filter(Boolean).join("+") ||
                (event(i) ? "✦" : owner[i] < 0 ? "$" + price(i) : "+" + rent(i))),
            "plot " + (event(i) ? "gold" : owner[i] < 0 ? "seat" : owner[i] ? "pink" : "cyan")
          )
        ),
        "",
        4
      )
    ];
    if (!s.outcome)
      rows.push(
        row(
          waiting
            ? [
                tile((owner[j] === 0 ? "Upgrade" : "Buy") + " $" + amount(j), "cyan", () => next(true)),
                tile("Save cash", "soft", () => next())
              ]
            : [tile("Roll", "gold", () => next())]
        )
      );
    return {
      rows,
      status: "Round " + turn + "/16 · Net worth $" + worth(0),
      meters: ["You $" + wallet[0], "Nova $" + wallet[1]]
    };
  }
  return {
    tips: "Race along the boardwalk. Buy venues and upgrade to double rent. Pink belongs to Nova. Gold tiles trigger events. Earn $80 per lap. Highest net worth after 16 rounds wins unless someone goes broke first.",
    frame,
    round: s
  };
}
