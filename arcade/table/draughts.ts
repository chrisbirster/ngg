import { best, initial, random, range, row, tile, type Rules } from "./engine.ts";

// Positive pieces move north, negative south. Magnitude 2 denotes a king.
const modes = ["American", "Russian", "Brazilian", "Intl.", "Canadian"];
const sizes = [8, 8, 8, 10, 12];
type Route = { from: number; path: number[]; takes: number[]; king: boolean };
const crown = (at: number, p: number, n: number) => (p === 1 ? at < n : at >= n * (n - 1));
export function legalRoutes(board: number[], p: number, mode: number) {
  const n = sizes[mode];
  const quiet: Route[] = [],
    jumps: Route[] = [];
  function follow(from: number, at: number, path: number[], takes: number[], king: boolean) {
    const flying = king && mode !== 0;
    let continued = false;
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        const forward = king || dy === -p;
        if (!forward && mode === 0) continue;
        let jumped = -1;
        for (let d = 1; d < n; d++) {
          const x = (at % n) + dx * d,
            to = at + d * (dx + dy * n);
          if (x < 0 || x >= n || to < 0 || to >= n * n) break;
          // Captures remain as obstacles until the entire chain resolves.
          if (board[to] && to !== from) {
            if (jumped >= 0 || board[to] * p > 0 || takes.includes(to)) break;
            jumped = to;
            continue;
          }
          if (jumped === -1) {
            if (!path.length && forward)
              quiet.push({ from, path: [to], takes: [], king: king || crown(to, p, n) });
          } else {
            continued = true;
            follow(from, to, [...path, to], [...takes, jumped], king || (mode === 1 && crown(to, p, n)));
          }
          if (!flying) break;
        }
      }
    if (path.length && !continued) jumps.push({ from, path, takes, king: king || crown(at, p, n) });
  }
  board.forEach((piece, at) => {
    if (piece * p > 0) follow(at, at, [], [], Math.abs(piece) === 2);
  });
  if (!jumps.length) return quiet;
  if (mode < 2) return jumps;
  const longest = jumps.reduce((high, m) => Math.max(m.takes.length, high), 0);
  return jumps.filter((m) => m.takes.length === longest);
}

export function checkers(seed: number): Rules {
  const s = initial(seed);
  let board: number[] = [],
    mode = 0,
    n = 8,
    plies = 0,
    dry = 0;
  let options: Route[] = [],
    source = -1,
    path: number[] = [];
  function setup(m: number) {
    mode = m;
    n = sizes[m];
    board = range(n * n).map((i) => {
      const y = Math.floor(i / n);
      if ((i + y) % 2 === 0) return 0;
      return y < n / 2 - 1 ? -1 : y > n / 2 ? 1 : 0;
    });
    options = legalRoutes(board, 1, mode);
  }
  setup(0);
  const coord = (i: number) => String.fromCharCode(65 + (i % n)) + (n - Math.floor(i / n));
  const land = (m: Route) => m.path[m.path.length - 1];
  function move(m: Route, p: number) {
    dry = m.takes.length || Math.abs(board[m.from]) === 1 ? 0 : dry + 1;
    plies++;
    board[m.from] = 0;
    for (const at of m.takes) board[at] = 0;
    board[land(m)] = p * (m.king ? 2 : 1);
    options = legalRoutes(board, -p, mode);
    if (!options.length) s.outcome = p > 0 ? "win" : "loss";
    else if (dry >= 60 || plies >= 300) s.outcome = "draw";
  }
  function choose(at: number) {
    path.push(at);
    const matches = options.filter((m) => m.from === source && path.every((j, d) => m.path[d] === j));
    if (matches[0].path.length > path.length) return;
    const selected = matches[0];
    source = -1;
    path = [];
    s.score += selected.takes.length;
    move(selected, 1);
    s.note = "";
    if (s.outcome) return;
    const next = best(options, (m) => {
      const j = land(m),
        king = board[m.from] === -2;
      const edge = j % n === 0 || j % n === n - 1;
      return m.takes.length * 50 + (m.king && !king ? 25 : 0) + (edge ? 4 : 0) + random(s, 12);
    });
    move(next, -1);
    s.note = "Nova · " + coord(next.from) + " → " + next.path.map(coord).join(" → ");
  }
  function frame() {
    const active = source !== -1;
    const taking = options[0]?.takes.length > 0;
    const matches = options.filter((m) => m.from === source && path.every((j, d) => m.path[d] === j));
    const current = path.length ? path[path.length - 1] : source;
    const grid = board.map((piece, i) => {
      const dark = (Math.floor(i / n) + i) % 2 === 1;
      const pick = !path.length && options.some((m) => m.from === i);
      const destination = matches.some((m) => m.path[path.length] === i);
      const selected = i === current;
      const captured = path.length && matches[0].takes.slice(0, path.length).includes(i);
      const shown = selected ? board[source] : i === source ? 0 : piece;
      const king = Math.abs(shown) === 2;
      const label = shown > 0 ? "You" : shown < 0 ? "Nova" : destination ? "Move" : "Empty";
      const style =
        "square " +
        (dark ? "dark " : "light ") +
        (shown > 0 ? "aqua " : shown < 0 ? "rose " : "") +
        (selected ? "chosen " : "") +
        (captured ? "dim " : "") +
        (destination ? "target" : "");
      const run = s.outcome
        ? undefined
        : destination
          ? () => choose(i)
          : pick
            ? () => {
                source = selected ? -1 : i;
              }
            : undefined;
      return tile(
        king ? "♚" : destination ? "●" : "",
        style,
        run,
        label + (king ? " king " : " ") + coord(i)
      );
    });
    const rows = [row(grid, "tb-grid draughts n" + n, n)];
    if (!plies && !active)
      rows.push(
        row(
          modes.map((name, i) =>
            tile(name, i === mode ? "gold" : "soft", i === mode ? undefined : () => setup(i))
          ),
          "wrap",
          undefined,
          "Ruleset"
        )
      );
    const status = path.length
      ? "Keep jumping"
      : active
        ? "Choose a gold landing"
        : taking
          ? mode > 1
            ? "Longest jump required"
            : "Jump required"
          : "Pick an aqua piece";
    const meters = [
      "You " + board.filter((v) => v > 0).length,
      modes[mode] + " " + n + "×" + n,
      "Nova " + board.filter((v) => v < 0).length
    ];
    return { rows, status, meters };
  }
  return {
    tips: "Slide diagonally forward. If a capture is available, you must jump and finish the chain. Reach the far edge to crown a king. Outside American rules men can capture backward and kings slide. Russian pieces crown mid-jump. Brazilian, International and Canadian require the longest chain. Leave Nova without a move to win. Draw after 60 quiet king plays or 300 plays total.",
    round: s,
    frame
  };
}
