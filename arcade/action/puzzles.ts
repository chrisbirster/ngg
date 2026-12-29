// Jelly Joust. Each fleet consists of four straight, unbroken shoals of jellyfish.
const lengths = [4, 3, 3, 2];
export const side = 7;
export const hull = lengths.reduce((a, b) => a + b);
export function neighbors(n: number) {
  const x = n % side;
  return [n - side, n + side, ...(x ? [n - 1] : []), ...(x < side - 1 ? [n + 1] : [])].filter(
    (i) => i >= 0 && i < side ** 2
  );
}
function lines(len: number) {
  const options: number[][] = [];
  for (let y = 0; y < side; y++)
    for (let x = 0; x <= side - len; x++) {
      options.push(
        Array.from({ length: len }, (_, i) => y * side + x + i),
        Array.from({ length: len }, (_, i) => (x + i) * side + y)
      );
    }
  return options;
}
function sample<T>(array: T[], random: () => number) {
  return array[Math.floor(random() * array.length)];
}
export function fleet(random = Math.random) {
  const used = new Set<number>();
  return lengths.map((len) => {
    const options = lines(len).filter((a) => !a.some((i) => used.has(i)));
    const g = sample(options, random);
    g.forEach((i) => used.add(i));
    return g;
  });
}
export function newHunt() {
  return { mine: fleet(), theirs: fleet(), outgoing: [] as number[], incoming: [] as number[] };
}
export type Hunt = ReturnType<typeof newHunt>;
export function hits(groups: number[][], shots: number[]) {
  return groups.flat().filter((i) => shots.includes(i)).length;
}
export function resumeHunt(saved: unknown): Hunt {
  const s = saved as Hunt;
  function valid(a: number[]) {
    return (
      Array.isArray(a) &&
      a.length <= side ** 2 &&
      a.every((i) => Number.isInteger(i) && i >= 0 && i < side ** 2) &&
      new Set(a).size === a.length
    );
  }
  function ok(groups: number[][]) {
    return (
      Array.isArray(groups) &&
      groups.length === lengths.length &&
      groups.every((g, i) => valid(g) && lines(lengths[i]).some((a) => a.join() === g.join())) &&
      valid(groups.flat())
    );
  }
  if (
    !s ||
    !ok(s.mine) ||
    !ok(s.theirs) ||
    !valid(s.incoming) ||
    !valid(s.outgoing) ||
    (s.incoming.length !== s.outgoing.length && s.incoming.length + 1 !== s.outgoing.length) ||
    hits(s.mine, s.incoming) === hull ||
    hits(s.theirs, s.outgoing) === hull
  )
    return newHunt();
  return { mine: s.mine, theirs: s.theirs, outgoing: [...s.outgoing], incoming: [...s.incoming] };
}
export function huntBot(s: Hunt, random = Math.random) {
  const targets = Array.from({ length: side ** 2 }, (_, i) => i).filter((i) => !s.incoming.includes(i));
  // The bot only sees revealed hits and the positions of fully captured shoals.
  const wounded = s.mine
    .filter((g) => g.some((i) => !s.incoming.includes(i)))
    .flat()
    .filter((i) => s.incoming.includes(i));
  const near = targets.filter((i) => neighbors(i).some((j) => wounded.includes(j)));
  return sample(near.length ? near : targets, random);
}

// Laser Lagoon. Alternating rows stay on a hexagonal lattice as the tide rises.
export const cols = 10,
  rows = 12,
  spacing = 40,
  gap = 35;
export const width = cols * spacing,
  launcher = 486;
export type BubbleBoard = {
  grid: number[];
  offset: number;
  score: number;
  misses: number;
  current: number;
  next: number;
};
export function center(s: BubbleBoard, i: number) {
  const row = Math.floor(i / cols);
  return { x: (i % cols) * spacing + 20 + ((row + s.offset) % 2) * 20, y: 25 + row * gap };
}
function adjacent(s: BubbleBoard, i: number) {
  const { x } = center(s, i),
    candidates = [i + 1, i - 1, i + cols - 1, i + cols, i + cols + 1, i - cols - 1, i - cols, i - cols + 1];
  return candidates.filter((j) => j >= 0 && j < rows * cols && Math.abs(center(s, j).x - x) <= 40);
}
function flood(s: BubbleBoard, seeds: number[], color?: number) {
  const touched = new Set(seeds);
  for (const i of touched) {
    for (const j of adjacent(s, i)) if (s.grid[j] && (!color || s.grid[j] === color)) touched.add(j);
  }
  return touched;
}
function available(s: BubbleBoard) {
  return Array.from(new Set(s.grid.filter(Boolean)));
}
function nextRow(offset: number, palette: number[]) {
  return Array.from({ length: cols }, (_, i) =>
    i === cols - 1 && offset ? 0 : sample(palette, Math.random)
  );
}
export function newBubbles() {
  const s: BubbleBoard = { grid: [], offset: 0, score: 0, misses: 0, current: 1, next: 2 };
  for (let r = 0; r < rows; r++) s.grid.push(...nextRow(r % 2, r < 5 ? [1, 2, 3, 4, 5] : [0]));
  s.current = sample(available(s), Math.random);
  s.next = sample(available(s), Math.random);
  return s;
}
export function resumeBubbles(saved: unknown) {
  const s = saved as BubbleBoard;
  const color = (v: number) => Number.isInteger(v) && v >= 1 && v <= 5;
  if (
    !s ||
    ![0, 1].includes(s.offset) ||
    !Array.isArray(s.grid) ||
    s.grid.length !== cols * rows ||
    !Number.isInteger(s.score) ||
    s.score < 0 ||
    s.score > 1e7 ||
    !Number.isInteger(s.misses) ||
    s.misses < 0 ||
    s.misses >= 5 ||
    !color(s.current) ||
    !color(s.next) ||
    !s.grid.slice(0, cols).some(Boolean) ||
    s.grid.slice(-cols).some(Boolean) ||
    s.grid.some((v, i) => v !== 0 && (!color(v) || center(s, i).x >= width))
  )
    return newBubbles();
  const { score, offset, misses, current, next } = s;
  return { score, offset, misses, current, next, grid: [...s.grid] };
}
export function bubblePath(s: BubbleBoard, angle: number) {
  let x = width / 2,
    y = launcher,
    vx = 5 * Math.sin(angle),
    vy = -5 * Math.cos(angle);
  const path = [{ x, y }];
  for (let k = 0; k < 500 && y > 25; k++) {
    x += vx;
    y += vy;
    if (x < 20 || x > width - 20) {
      vx = -vx;
      x = Math.min(width - 20, Math.max(20, x));
    }
    path.push({ x, y });
    if (
      s.grid.some((color, i) => {
        if (!color) return false;
        const b = center(s, i);
        return (x - b.x) ** 2 + (y - b.y) ** 2 < 38 ** 2;
      })
    )
      break;
  }
  let nearest = -1,
    best = Infinity;
  for (let i = 0; i < s.grid.length; i++) {
    if (s.grid[i] || (i >= cols && !adjacent(s, i).some((j) => s.grid[j]))) continue;
    const c = center(s, i),
      d = Math.hypot(x - c.x, y - c.y);
    if (c.x < width && d < best) {
      nearest = i;
      best = d;
    }
  }
  return { path, index: nearest };
}
export function placeBubble(s: BubbleBoard, index: number) {
  s.grid[index] = s.current;
  const joined = flood(s, [index], s.current);
  let popped = 0;
  if (joined.size >= 3) {
    for (const i of joined) s.grid[i] = 0;
    const top = s.grid.slice(0, cols).flatMap((v, i) => (v ? [i] : []));
    const connected = flood(s, top);
    popped = joined.size;
    s.grid.forEach((v, i) => {
      if (v && !connected.has(i)) {
        popped++;
        s.grid[i] = 0;
      }
    });
    s.score += joined.size * 10 + (popped - joined.size) * 20;
    s.misses = 0;
  } else s.misses++;
  const palette = available(s);
  if (!palette.length) return { result: "win", popped } as const;
  if (s.misses >= 5) {
    s.offset = 1 - s.offset;
    s.grid = [...nextRow(s.offset, palette), ...s.grid.slice(0, -cols)];
    s.misses = 0;
  }
  if (s.grid.slice(-cols).some(Boolean)) return { result: "loss", popped } as const;
  s.current = palette.includes(s.next) ? s.next : sample(palette, Math.random);
  s.next = sample(palette, Math.random);
  return { result: null, popped } as const;
}
