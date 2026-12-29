import { best, initial, outcome, random, range, row, tile, type Rules } from "./engine.ts";

const points = range(49);
const neighbors = points.map((i) =>
  [i - 7, i + 7, i - 1, i + 1].filter((j) => j >= 0 && j < 49 && Math.abs((j % 7) - (i % 7)) < 2)
);
function group(board: number[], i: number) {
  const chain = new Set([i]),
    border = new Set<number>();
  for (const point of chain) {
    for (const j of neighbors[point]) {
      if (board[j] === board[i]) chain.add(j);
      else border.add(j);
    }
  }
  return { chain, border };
}

// Apply captures before testing liberties; reject immediate repetitions (simple ko).
export function stone(board: number[], i: number, p: number, ko?: string) {
  if (board[i]) return;
  const next = board.slice();
  next[i] = p;
  let captured = 0;
  for (const j of neighbors[i]) {
    if (next[j] !== 3 - p) continue;
    const { chain, border } = group(next, j);
    if ([...border].every((k) => next[k])) {
      captured += chain.size;
      for (const k of chain) next[k] = 0;
    }
  }
  const { border } = group(next, i);
  const liberties = [...border].filter((k) => !next[k]).length;
  if (!liberties || next.join("") === ko) return;
  return { next, captured, liberties };
}

export function area(board: number[]) {
  const seen = new Set<number>(),
    score = [0, 0, 0.5];
  for (const i of points) {
    if (board[i]) score[board[i]]++;
    else if (!seen.has(i)) {
      const { chain, border } = group(board, i);
      const owners = new Set([...border].map((j) => board[j]));
      if (owners.size === 1) score[[...owners][0]] += chain.size;
      for (const j of chain) seen.add(j);
    }
  }
  return score;
}

const label = (i: number) => String.fromCharCode(65 + (i % 7)) + (7 - Math.floor(i / 7));
export function go(seed: number): Rules {
  const s = initial(seed);
  let board = points.map(() => 0),
    ko = "",
    turn = 0,
    last = -1,
    pass = false;
  const captured = [0, 0, 0];
  function place(i: number, p: number) {
    turn++;
    last = i;
    if (i >= 0) {
      const move = stone(board, i, p, ko)!;
      ko = board.join("");
      board = move.next;
      captured[p] += move.captured;
    } else ko = "";
    if ((pass && i < 0) || turn >= 72) {
      const [, you, bot] = area(board);
      s.score = you;
      s.outcome = outcome(you - bot);
      s.note = "Area · You " + you + " / Nova " + bot;
    } else s.score = captured[1];
    pass = i < 0;
  }
  function play(i: number) {
    place(i, 1);
    if (s.outcome) return;
    const legal = points.flatMap((j) => {
      const move = stone(board, j, 2, ko);
      if (!move) return [];
      const friendly = neighbors[j].filter((k) => board[k] === 2);
      const enemies = neighbors[j].filter((k) => board[k] === 1);
      const rim = neighbors[j].length < 4;
      const eye = friendly.length === neighbors[j].length;
      const pressure = enemies.some(
        (k) => [...group(move.next, k).border].filter((x) => !move.next[x]).length === 1
      );
      const rescue = friendly.some((k) => [...group(board, k).border].filter((x) => !board[x]).length === 1);
      const score =
        10 * move.captured +
        Number(rescue) * 4 +
        Number(pressure) * 2 +
        friendly.length * 0.4 +
        random(s, 50) * 0.05 -
        (move.liberties <= 1 ? 5 : 0) -
        (eye ? 20 : 0) -
        (rim ? 0.5 : 0);
      return [{ j, score }];
    });
    const option = best(legal, (m) => m.score);
    const reply = !option || option.score < 0 || (turn > 34 && pass && option.score < 4) ? -1 : option.j;
    s.note = reply === -1 ? "Nova passed." : "Nova played " + label(reply) + ".";
    place(reply, 2);
  }
  function frame() {
    const grid = points.map((i) => {
      const option = !s.outcome && stone(board, i, 1, ko);
      const title = board[i] === 1 ? "You" : board[i] === 2 ? "Nova" : option ? "Place" : "Blocked";
      return tile(
        i === last ? "✦" : "",
        "stone p" + board[i] + (!option && !board[i] ? " dim" : ""),
        option ? () => play(i) : undefined,
        title + " " + label(i)
      );
    });
    const rows = [row(grid, "tb-grid go", 7)];
    if (!s.outcome) rows.push(row([tile(pass ? "Pass and score" : "Pass", "soft", () => play(-1))]));
    return {
      status: "Place an aqua stone",
      meters: ["Captured · " + captured[1], "Nova · " + captured[2], "Plays " + turn + "/72"],
      rows
    };
  }
  return {
    tips: "Surround groups on all four sides to capture. No suicide or immediate recapture of the same position. Two passes or 72 plays score the board as it stands. Each stone and empty point enclosed only by your color scores one. Nova gets ½ for moving second.",
    round: s,
    frame
  };
}
