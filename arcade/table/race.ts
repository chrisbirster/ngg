import { best, initial, outcome, random, range, row, tile, total, type Rules } from "./engine.ts";

// The compact cross has four equal arms, private home lanes and shared safe corners.
const center = 60,
  lap = 36,
  home = 40;
const board = range(121);
const rotate = (i: number) => (i % 11) * 11 + 10 - Math.floor(i / 11);
const quarter = [5, 6, 17, 28, 39, 51, 52, 53, 54];
const route = range(4).flatMap((turn) =>
  quarter.map((i) => {
    for (let r = 0; r < turn; r++) i = rotate(i);
    return i;
  })
);
const spot = (p: number, d: number) =>
  d === home ? center : d < lap ? route[(d + (p ? 1 : 19)) % lap] : center + (home - d) * (p ? -11 : 11);
const safe = (at: number) => route.indexOf(at) % 9 === 1;
const bases = [
  [78, 80, 100, 102],
  [18, 20, 40, 42]
];
const die = "⚀⚁⚂⚃⚄⚅";
type Choice = { piece: number; die: number; to: number; takes: number[] };
export function ludo(seed: number): Rules {
  const s = initial(seed);
  let twin = false,
    started = false,
    rolls = 0,
    bonus = false,
    dice: number[] = [];
  const racers = [
    [0, -1, -1, -1],
    [0, -1, -1, -1]
  ];
  const count = (p: number) => racers[p].filter((d) => d === home).length;
  const progress = (p: number) => total(racers[p].map((d) => d + 1));
  const name = (p: number, k: number) => (p ? "WXYZ" : "ABCD")[k];
  function roll() {
    dice = range(twin ? 2 : 1).map(() => random(s, 6) + 1);
    bonus = twin ? dice[0] === dice[1] : dice[0] === 6;
    rolls++;
  }
  roll();
  function options(p: number) {
    const choices: Choice[] = [];
    const occupied = (q: number, at: number) =>
      range(4).filter((k) => {
        const d = racers[q][k];
        return d >= 0 && d < lap && spot(q, d) === at;
      });
    const blocked = (at: number) => occupied(0, at).length >= 2 || occupied(1, at).length >= 2;
    for (const piece of range(4)) {
      const from = racers[p][piece];
      for (const i of range(dice.length + 1)) {
        const sum = i === dice.length;
        if (sum && (dice.length !== 2 || from >= 0)) continue;
        if (i === 1 && dice[0] === dice[1]) continue;
        const steps = sum ? total(dice) : dice[i];
        if (from < 0 && steps !== (twin ? 5 : 6)) continue;
        const to = from < 0 ? 0 : from + steps;
        if (to > home) continue;
        if (twin && range(to - from).some((j) => from + j + 1 < lap && blocked(spot(p, from + j + 1))))
          continue;
        const at = spot(p, to);
        const takes = to >= lap || safe(at) ? [] : occupied(1 - p, at);
        choices.push({ piece, die: i, to, takes });
      }
    }
    return choices;
  }
  function apply(p: number, option?: Choice) {
    if (option) {
      const { piece, die: i, to, takes } = option;
      racers[p][piece] = to;
      for (const k of takes) racers[1 - p][k] = -1;
      if (takes.length)
        s.note +=
          (p ? "Nova sent " : "You sent ") + takes.map((k) => name(1 - p, k)).join(", ") + " to base. ";
      if (i === dice.length) dice = [];
      else dice.splice(i, 1);
    } else dice = [];
    s.score = count(0);
    if (count(p) === 4) s.outcome = p ? "loss" : "win";
    else if (rolls >= 400) s.outcome = outcome(progress(0) - progress(1));
    if (s.outcome) return false;
    if (dice.length && options(p).length) return true;
    const again = bonus;
    roll();
    return again;
  }
  function play(choice?: Choice) {
    started = true;
    s.note = "";
    if (apply(0, choice)) {
      s.note += dice.length === 1 && twin ? "Use the second die." : "Bonus roll!";
      return;
    }
    if (s.outcome) return;
    const played: string[] = [];
    while (true) {
      const next = best(
        options(1),
        (m) => m.takes.length * 60 + (m.to === home ? 50 : m.to === 0 ? 30 : 0) + m.to * 0.5 + random(s, 10)
      );
      if (next) played.push(name(1, next.piece) + " → " + (next.to === home ? "home" : next.to));
      if (!apply(1, next)) break;
    }
    s.note += "Nova · " + (played.length ? played.join(", ") : "pass");
  }
  function frame() {
    const moves = options(0);
    const grid = board.map((i) => {
      const on: string[] = [];
      let sides = "";
      for (const p of [0, 1]) {
        for (const k of range(4)) {
          const d = racers[p][k];
          if (d === home || (d < 0 ? bases[p][k] : spot(p, d)) !== i) continue;
          on.push(name(p, k));
          sides += p;
        }
      }
      if (on.length)
        return tile(
          on.length > 1 ? on.length + "×" : on[0],
          "runner " + (sides.includes("0") ? (sides.includes("1") ? "gold" : "cyan") : "pink"),
          undefined,
          on.join(", ")
        );
      if (i === center) return tile("★", "gold");
      if (route.includes(i)) return tile(safe(i) ? "✦" : "", "seat" + (safe(i) ? " star" : ""));
      if (i % 11 === 5) return tile("", "lane " + (i < center ? "pink" : "cyan"));
      return tile("", "blank");
    });
    const rows = [row(grid, "tb-grid race", 11)];
    if (!s.outcome) {
      rows.push(
        row(
          moves.length
            ? moves.map((m) => {
                const d = m.die === dice.length ? "Σ5" : String(dice[m.die]);
                return tile(
                  name(0, m.piece) +
                    (twin ? " · " + d : "") +
                    " → " +
                    (m.to === home ? "Home" : m.to === 0 ? "Start" : m.to) +
                    (m.takes.length ? " ✦" : ""),
                  "cyan",
                  () => play(m)
                );
              })
            : [tile("Pass", "soft", () => play())],
          "wrap",
          undefined,
          "Your pawns · " +
            racers[0].map((d, k) => name(0, k) + " " + (d === home ? "✓" : d < 0 ? "–" : d)).join("   ")
        )
      );
      if (!started)
        rows.push(
          row([
            tile(twin ? "Switch to Ludo" : "Switch to Parchisi", "soft", () => {
              twin = !twin;
              rolls = 0;
              s.rng = seed;
              roll();
            })
          ])
        );
    }
    return {
      status: dice.map((d) => die[d - 1]).join(" ") + " · " + (moves.length ? "Move a pawn" : "No moves"),
      meters: [
        "You " + count(0) + "/4",
        twin ? "Parchisi · 5 enters" : "Ludo · 6 enters",
        "Nova " + count(1) + "/4"
      ],
      rows
    };
  }
  return {
    tips: "Bring all four pawns home at 40 by exact roll. One starts out. Move clockwise, send rivals back on contact except at stars. Stacks show a count. Ludo uses one die, 6 starts and rolls again. Parchisi uses two dice separately, 5 starts (or a sum of 5), doubles roll again, and pairs block the shared track. After 400 rolls total distance wins.",
    round: s,
    frame
  };
}
