export const letters =
  "ARCADES PLAYERS STARING STREAMS MONSTER ORANGES PLANETS SAILORS COASTER CASTLES CHATTER STRIPES GARDENS STAPLER PRETZEL BOTTLES RAINBOW CANDLES ROCKETS MARBLES".split(
    " "
  );
export const words =
  "BONGO BEACH BOARD BLAST SKATE WHEEL DRIVE PIXEL PAUSE ARROW DREAM TIGER LIGHT BLINK LASER LEMON CRANE REACH FLAME WINGS CHESS LEVEL FLASH PLAYS GAMES STAGE NIGHT GROVE SHARK SHORE FROST SPACE STORM HOUSE POWER QUEEN STARS GHOST SPARK SHELL SPEED SOUND PARTY MAGIC GRAPE MUSIC CLOUD BLAZE STONE ROAST FEVER HAPPY HONEY SWEET CAMEL DANCE HEART SUNNY TOWER WATER CROWN FOCUS TASTY".split(
    " "
  );
export const shuffle = <T>(input: T[]) => {
  const a = [...input];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export function fits(s: string, rack: string) {
  for (const c of s) {
    if (!rack.includes(c)) return false;
    rack = rack.replace(c, "");
  }
  return true;
}
export function grade(attempt: string, answer: string) {
  const left = answer.split("");
  const row: string[] = [...attempt].map((ch, i) => {
    if (ch !== answer[i]) return "miss";
    left[i] = "";
    return "hit";
  });
  for (let i = 0; i < attempt.length; i++) {
    const n = left.indexOf(attempt[i]);
    if (row[i] === "miss" && n >= 0) {
      row[i] = "near";
      left[n] = "";
    }
  }
  return row;
}
export const seq = (n: number) => Array.from({ length: n }, (_, i) => i);
export function permutation(input: unknown, n: number): input is number[] {
  return (
    Array.isArray(input) &&
    input.length === n &&
    new Set(input).size === n &&
    input.every((i) => Number.isInteger(i) && i >= 0 && i < n)
  );
}
export const validIndex = (x: unknown, n: number): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0 && x < n;
// Permute rows within bands, columns within stacks, and the digits of a single-solution grid.
export const puzzle = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
export const solved = "534678912672195348198342567859761423426853791713924856961537284287419635345286179";
export function sudokuOrder() {
  return shuffle(seq(3)).flatMap((b) => shuffle(seq(3)).map((i) => 3 * b + i));
}
export function validOrder(order: unknown) {
  return (
    permutation(order, 9) && order.every((v, i) => Math.floor(v / 3) === Math.floor(order[i - (i % 3)] / 3))
  );
}
export function sudokuBoard(rows: number[], cols: number[], digits: number[]) {
  const map = (original: string) =>
    rows.flatMap((y) =>
      cols.map((x) => {
        const n = Number(original[y * 9 + x]);
        return n ? 1 + digits[n - 1] : 0;
      })
    );
  return { clues: map(puzzle), solution: map(solved) };
}
// The middle four columns support a second layer on rows two and three.
export const tiles = seq(56).map((i) =>
  i < 48
    ? { x: i % 8, y: Math.floor(i / 8), z: 0 }
    : { x: 2 + (i % 4), y: 2 + Math.floor((i - 48) / 4), z: 1 }
);
export function freeTile(i: number, board: number[]) {
  if (board[i] < 0) return false;
  const { x, y, z } = tiles[i];
  const exists = (col: number, level: number) =>
    tiles.some((t, j) => board[j] >= 0 && t.y === y && t.x === col && t.z === level);
  return !exists(x, z + 1) && (!exists(x + 1, z) || !exists(x - 1, z));
}
export function available(board: number[]) {
  return seq(56).filter((i) => freeTile(i, board));
}
export function dealTiles() {
  // Construct a witness path by removing legal pairs from a full board. Retry dead ends.
  for (let pass = 0; pass < 20; pass++) {
    const result = seq(56),
      mask = seq(56),
      faces = shuffle(seq(28).map((i) => i % 14)),
      pairs: number[] = [];
    while (faces.length) {
      const [a, b] = shuffle(available(mask));
      if (b === undefined) break;
      pairs.push(a, b);
      const pair = faces.pop()!;
      mask[a] = mask[b] = -1;
      result[a] = result[b] = pair;
    }
    if (!faces.length) return { board: result, pairs };
  }
  // Clearing each upper row from the outside in, then the lower rows, is always legal.
  const pairs = seq(56).map((i) => (i + 48) % 56);
  for (let j = 0; j < 56; j += 2) {
    const w = j < 8 ? 4 : 8,
      start = j < 8 ? 48 + Math.floor(j / 4) * 4 : Math.floor((j - 8) / 8) * 8;
    const x = (j % w) / 2;
    pairs[j] = start + x;
    pairs[j + 1] = start + w - 1 - x;
  }
  const board = seq(56);
  pairs.forEach((i, n) => (board[i] = Math.floor(n / 2) % 14));
  return { board, pairs };
}
