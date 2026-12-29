// The server stores moves, never markup, hidden object graphs or executable instructions.
// Every game uses the same seeded deal during replay. Bots take their turns inside a move.
export type Outcome = "win" | "draw" | "loss";
export type Round = { rng: number; note: string; outcome?: Outcome; score: number };
export type Tile = {
  label: string;
  style?: string;
  aria?: string;
  run?: () => void;
};
export type Row = { tiles: Tile[]; style?: string; columns?: number; title?: string };
export type Frame = { status: string; meters: string[]; rows: Row[] };
export type Rules = {
  tips: string;
  frame: () => Frame;
  round: Round;
};
export type Start = (seed: number) => Rules;
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const total = (nums: number[]) => nums.reduce((a, b) => a + b, 0);
export const initial = (seed: number): Round => ({ rng: seed, note: "", score: 0 });
export const tile = (label: string, style = "", run?: () => void, aria?: string): Tile => ({
  label,
  style,
  run,
  aria
});
export const row = (tiles: Tile[], style = "", columns?: number, title?: string): Row => ({
  tiles,
  style,
  columns,
  title
});
export const outcome = (diff: number): Outcome => (diff > 0 ? "win" : diff < 0 ? "loss" : "draw");
export function random(s: Round, n: number) {
  s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
  return Math.floor((n * s.rng) / 4294967296);
}
export function shuffle<T>(s: Round, arr: T[]) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = random(s, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export function best<T>(arr: T[], value: (x: T) => number) {
  let winner = arr[0],
    high = -Infinity;
  for (const x of arr) {
    const score = value(x);
    if (score > high) {
      high = score;
      winner = x;
    }
  }
  return winner;
}
export function remove<T>(arr: T[], el: T) {
  arr.splice(arr.indexOf(el), 1);
}
export const colors = ["cyan", "pink", "gold", "lime"];
export const seats = ["You", "Nova", "Bongo", "Sky"];
export const actions = (f: Frame) => f.rows.flatMap((r) => r.tiles.filter((t) => t.run));

export type Save = {
  v: 1;
  id: string;
  seed: number;
  moves: number[];
  played: number;
  wins: number;
  score: number;
};
export function begin(id: string, seed: number, played = 0, wins = 0): Save {
  return { v: 1, id, seed, moves: [], played, wins, score: 0 };
}
function validate(raw: unknown, id: string): raw is Save {
  if (!raw || typeof raw !== "object") return false;
  const s = raw as Save;
  const int = (n: number, max: number) => Number.isInteger(n) && n >= 0 && n <= max;
  return (
    s.v === 1 &&
    s.id === id &&
    int(s.seed, 0xffffffff) &&
    int(s.played, 10000000) &&
    int(s.wins, s.played) &&
    Array.isArray(s.moves) &&
    s.moves.length <= 1200 &&
    s.moves.every((m) => int(m, 256))
  );
}
export function restore(start: Start, id: string, raw: unknown, seed: number) {
  if (validate(raw, id)) {
    const game = start(raw.seed);
    let valid = true;
    for (const move of raw.moves) {
      if (game.round.outcome) {
        valid = false;
        break;
      }
      const apply = actions(game.frame())[move]?.run;
      if (!apply) {
        valid = false;
        break;
      }
      apply();
    }
    if (valid)
      return {
        game,
        save: {
          ...begin(id, raw.seed, raw.played, raw.wins),
          moves: raw.moves.slice(),
          score: game.round.score
        }
      };
  }
  return { game: start(seed), save: begin(id, seed) };
}
