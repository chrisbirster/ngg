import { best, initial, outcome, random, range, row, tile, total, type Rules } from "./engine.ts";

const squares = range(42);
const lines = squares.flatMap((i) =>
  [1, 7, 6, 8]
    .filter((step) => i + step * 3 < 42 && Math.abs((i % 7) - ((i + step * 3) % 7)) <= 3)
    .map((step) => range(4).map((d) => i + d * step))
);
export function winning(board: number[]) {
  return lines.find((group) => board[group[0]] && group.every((i) => board[i] === board[group[0]]));
}

export function four(seed: number): Rules {
  const s = initial(seed);
  const board = squares.map(() => 0);
  const spots = () => squares.filter((i) => !board[i] && (i >= 35 || board[i + 7]));
  let last = -1;
  function place(at: number, p: number) {
    board[at] = p;
    last = at;
    if (winning(board)) {
      s.outcome = p === 1 ? "win" : "loss";
      s.score = p === 1 ? 4 : 0;
    } else if (!spots().length) s.outcome = "draw";
  }
  function choose(at: number) {
    place(at, 1);
    if (s.outcome) {
      s.note = "";
      return;
    }
    const reply = best(spots(), (i) => {
      let score = random(s, 10) - Math.abs(3 - (i % 7)) * 3;
      board[i] = 1;
      if (winning(board)) score += 1000;
      board[i] = 2;
      if (winning(board)) score += 5000;
      if (i >= 7) {
        board[i - 7] = 1;
        if (winning(board)) score -= 500;
        board[i - 7] = 0;
      }
      for (const line of lines) {
        if (line.includes(i) && !line.some((j) => board[j] === 1))
          score += line.filter((j) => board[j] === 2).length ** 2;
      }
      board[i] = 0;
      return score;
    });
    place(reply, 2);
    s.note = "Nova dropped into column " + ((reply % 7) + 1) + ".";
  }
  function frame() {
    const win = winning(board);
    const available = spots();
    const grid = squares.map((i) => {
      const at = available.find((j) => j % 7 === i % 7);
      const run = at !== undefined && !s.outcome ? () => choose(at) : undefined;
      const label = board[i] === 1 ? "You" : board[i] === 2 ? "Nova" : "Empty";
      return tile(
        i === last ? "✦" : i === at && !s.outcome ? "↓" : "",
        "stone p" + board[i] + (win?.includes(i) ? " winline" : ""),
        run,
        label + ", row " + (1 + Math.floor(i / 7)) + ", column " + ((i % 7) + 1) + (run ? ", drop here" : "")
      );
    });
    return {
      status: "Choose a column",
      meters: ["You · Aqua", "Nova · Pink"],
      rows: [row(grid, "tb-grid four", 7)]
    };
  }
  return {
    tips: "Drop a disc into any column. The first four in a straight line win. Diagonals count.",
    round: s,
    frame
  };
}

const pits = [range(6), range(6).map((i) => 7 + i)];
const banks = [6, 13];
const side = (board: number[], p: number) => total(pits[p].map((i) => board[i]));
export function sow(board: number[], from: number, p: number) {
  const next = board.slice();
  let i = from,
    stones = board[i];
  next[from] = 0;
  while (stones) {
    i = (i + 1) % 14;
    if (i === banks[1 - p]) continue;
    next[i]++;
    stones--;
  }
  const capture = pits[p].includes(i) && next[i] === 1 && next[12 - i] > 0 ? next[12 - i] + 1 : 0;
  if (capture) {
    next[banks[p]] += capture;
    next[12 - i] = next[i] = 0;
  }
  const finished = !side(next, 0) || !side(next, 1);
  if (finished) {
    for (const team of [0, 1]) {
      next[banks[team]] += side(next, team);
      for (const pit of pits[team]) next[pit] = 0;
    }
  }
  return { next, finished, again: i === banks[p], capture };
}

export function mancala(seed: number): Rules {
  const s = initial(seed);
  let board = range(14).map((i) => (banks.includes(i) ? 0 : 4)) as number[];
  function place(p: number, i: number) {
    const turn = sow(board, i, p);
    board = turn.next;
    s.score = board[6];
    if (turn.finished) s.outcome = outcome(board[6] - board[13]);
    if (turn.capture) s.note += (p ? "Nova captured " : "You captured ") + turn.capture + ". ";
    return turn.again && !turn.finished;
  }
  function play(i: number) {
    s.note = "";
    if (place(0, i)) {
      s.note += "Sunk one! Take another turn.";
      return;
    }
    const moves: number[] = [];
    while (!s.outcome) {
      const pick = best(
        pits[1].filter((j) => board[j]),
        (j) => {
          const turn = sow(board, j, 1);
          return turn.next[13] - turn.next[6] + (turn.again ? 4 : 0) + random(s, 10) * 0.1;
        }
      );
      moves.push(13 - pick);
      if (!place(1, pick)) break;
    }
    if (moves.length) s.note += "Nova played " + moves.join(" → ") + ".";
  }
  const frame = () => {
    const beans = (i: number) =>
      tile(
        String(board[i]),
        "shell " + (!board[i] ? "seat" : i < 6 ? "cyan" : "pink"),
        i < 6 && board[i] ? () => play(i) : undefined,
        "Pit " + (i < 6 ? i + 1 : 13 - i) + ", " + board[i] + " gems"
      );
    return {
      status: "Sow from your bottom row",
      meters: ["You · " + board[6], "Nova · " + board[13]],
      rows: [
        row(pits[1].slice().reverse().map(beans), "", 6, "← Nova"),
        row([tile("Nova\n" + board[13], "bank pink"), tile("You\n" + board[6], "bank cyan")], "", 2),
        row(pits[0].map(beans), "", 6, "You →")
      ]
    };
  };
  return {
    tips: "Sow gems counterclockwise, skipping Nova’s bank. Finish in your right bank for another turn. Finish in your empty pit to take the opposite gems too. If a side empties, sweep each side into its bank. Most wins.",
    round: s,
    frame
  };
}
