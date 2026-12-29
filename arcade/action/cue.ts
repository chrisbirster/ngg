// Each table is a quick NGG ruleset. Only settled positions are checkpointed.
export const tables = ["eight", "nine", "ten", "snooker", "carom", "carrom", "golf"] as const;
export type Table = (typeof tables)[number];
export type Point = { x: number; y: number };
export type Ball = Point & { id: number; vx: number; vy: number; out: boolean };
export type Bumper = Point & { w: number; h: number };
export type Outcome = "win" | "loss" | "draw";
export type Round = {
  mode: Table;
  turn: number;
  balls: Ball[];
  points: number[];
  hole: number;
  strokes: number[];
  sunk: boolean[];
  color: boolean;
  shots: number;
  result: Outcome | null;
};
export type Shot = { touched: number[]; potted: number[]; steps: number; cue: number };
export type Aim = { angle: number; power: number };
export const rules: Record<Table, string> = {
  eight:
    "You play solids, Nova plays stripes. Clear your group, then sink the 8. Pot it early or scratch on it and you lose.",
  nine: "Hit the lowest number first. A legal combo on the 9 wins. Scratch or hit the wrong ball and Nova takes over.",
  ten: "Hit the lowest number first. Clear 1–9 before sinking the 10. Early tens return to the table.",
  snooker:
    "Pocket a red, then a color for extra points. Colors return until the final run from yellow to black. Fouls give your rival 4.",
  carom:
    "Hit both target balls in one shot to earn a point. First to 3 wins. Use the cushions for trick shots.",
  carrom:
    "You play ivory, Nova plays black. Pocket your four coins first. The pink crown earns another turn. A scratch returns one coin.",
  golf: "Play three holes against Nova. Bank off the bumpers and use a soft putt near the pin. Six strokes per hole. Lowest total wins."
};
const courses = [
  {
    tee: { x: 82, y: 174 },
    cup: { x: 496, y: 112 },
    walls: [
      { x: 255, y: 0, w: 38, h: 90 },
      { x: 281, y: 185, w: 38, h: 137 }
    ]
  },
  {
    tee: { x: 68, y: 86 },
    cup: { x: 497, y: 84 },
    walls: [
      { x: 227, y: 0, w: 39, h: 174 },
      { x: 361, y: 214, w: 38, h: 108 }
    ]
  },
  {
    tee: { x: 79, y: 229 },
    cup: { x: 493, y: 219 },
    walls: [
      { x: 207, y: 149, w: 40, h: 173 },
      { x: 346, y: 0, w: 40, h: 132 }
    ]
  }
];
export function geometry(s: Round) {
  const square = s.mode === "carrom",
    golf = s.mode === "golf";
  const w = square ? 400 : 580,
    h = square ? 400 : 322;
  const r = golf ? 10 : square ? 15 : s.mode === "carom" ? 16 : 13;
  const radius = golf ? 19 : square ? 26 : 23;
  const course = courses[s.hole];
  const pockets =
    s.mode === "carom"
      ? []
      : golf
        ? [course.cup]
        : [
            { x: 4, y: 4 },
            { x: w - 4, y: 4 },
            { x: 4, y: h - 4 },
            { x: w - 4, y: h - 4 },
            ...(square
              ? []
              : [
                  { x: w / 2, y: 0 },
                  { x: w / 2, y: h }
                ])
          ];
  return { w, h, r, radius, pockets, walls: golf ? course.walls : [], tee: course.tee };
}
function ball(id: number, x: number, y: number): Ball {
  return { id, x, y, vx: 0, vy: 0, out: false };
}
export function rack(mode: Table): Round {
  let balls = [ball(0, 120, 161)];
  switch (mode) {
    case "golf":
      balls = [0, 1].map((id) => ball(id, courses[0].tee.x, courses[0].tee.y));
      break;
    case "carom":
      balls.push(ball(1, 421, 93), ball(2, 385, 226));
      break;
    case "carrom":
      balls = [ball(0, 200, 339), ball(9, 200, 200)];
      for (let i = 0; i < 8; i++)
        balls.push(
          ball(i + 1, 200 + 41 * Math.cos((i * Math.PI) / 4), 200 + 41 * Math.sin((i * Math.PI) / 4))
        );
      break;
    case "snooker":
      balls.push(
        ball(2, 144, 256),
        ball(3, 144, 66),
        ball(4, 144, 161),
        ball(5, 290, 161),
        ball(6, 360, 161),
        ball(7, 530, 161)
      );
      balls[0] = ball(0, 92, 205);
      for (let i = 0; i < 3; i++)
        for (let j = 0; j <= i; j++) balls.push(ball(balls.length + 1, 390 + 23 * i, 161 + 27 * (j - i / 2)));
      break;
    default: {
      const ids =
        mode === "eight"
          ? [1, 9, 2, 10, 8, 3, 4, 11, 5, 12, 13, 6, 14, 15, 7]
          : mode === "nine"
            ? [1, 5, 3, 7, 9, 2, 4, 6, 8]
            : [1, 4, 3, 8, 10, 2, 5, 7, 9, 6];
      const rows = mode === "eight" ? [1, 2, 3, 4, 5] : mode === "nine" ? [1, 2, 3, 2, 1] : [1, 2, 3, 4];
      let pos = 0;
      rows.forEach((count, i) => {
        for (let j = 0; j < count; j++)
          balls.push(ball(ids[pos++], 372 + 23 * i, 161 + 27 * (j - (count - 1) / 2)));
      });
    }
  }
  return {
    mode,
    turn: 0,
    balls,
    points: [0, 0],
    hole: 0,
    strokes: [0, 0],
    sunk: [false, false],
    color: false,
    shots: 0,
    result: null
  };
}
export function resumeRound(mode: Table, value: unknown) {
  const s = value as Round;
  const clean = rack(mode);
  const pair = (a: number[]) =>
    Array.isArray(a) && a.length === 2 && a.every((n) => Number.isInteger(n) && n >= 0 && n < 10000);
  if (
    !s ||
    s.mode !== mode ||
    s.result !== null ||
    typeof s.color !== "boolean" ||
    ![0, 1].includes(s.turn) ||
    !pair(s.points) ||
    !pair(s.strokes) ||
    ![0, 1, 2].includes(s.hole) ||
    !Number.isInteger(s.shots) ||
    s.shots < 0 ||
    s.shots > 500 ||
    !Array.isArray(s.sunk) ||
    s.sunk.length !== 2 ||
    s.sunk.some((x) => typeof x !== "boolean") ||
    !Array.isArray(s.balls) ||
    s.balls.length !== clean.balls.length
  )
    return clean;
  const { w, h } = geometry(s);
  if (
    s.balls.some(
      (b, i) =>
        !b ||
        b.id !== clean.balls[i].id ||
        typeof b.out !== "boolean" ||
        !Number.isFinite(b.x) ||
        !Number.isFinite(b.y) ||
        b.x < 0 ||
        b.y < 0 ||
        b.x > w ||
        b.y > h ||
        b.vx !== 0 ||
        b.vy !== 0
    )
  )
    return clean;
  if (s.balls[cueIndex(s)].out || (s.mode !== "golf" && s.balls.every((b) => b.out || b.id === 0)))
    return clean;
  const { hole, turn, color, shots } = s;
  return {
    ...clean,
    hole,
    turn,
    color,
    shots,
    points: [...s.points],
    strokes: [...s.strokes],
    sunk: [...s.sunk],
    balls: s.balls.map((b) => ({ ...ball(b.id, b.x, b.y), out: b.out }))
  };
}
export const cueIndex = (s: Round) => (s.mode === "golf" ? s.turn : 0);
export function targets(s: Round) {
  const active = s.balls.filter((b) => b.id !== 0 && !b.out).map((b) => b.id);
  if (s.mode === "golf") return [];
  if (s.mode === "carom") return [1, 2];
  if (s.mode === "snooker") {
    if (s.color) return active.filter((n) => n < 8);
    if (active.some((n) => n >= 8)) return active.filter((n) => n >= 8);
  }
  if (s.mode === "carrom") return active.filter((n) => n === 9 || n % 2 === 1 - s.turn);
  if (s.mode === "eight") {
    const own = active.filter((n) => (s.turn ? n > 8 : n < 8));
    return own.length ? own : [8];
  }
  return [Math.min(...active)];
}
export function targetLabel(s: Round) {
  if (s.mode === "golf") return "Hole " + (s.hole + 1) + " / 3 · Putt " + (s.strokes[s.turn] + 1);
  if (s.mode === "carom") return "Both balls";
  if (s.mode === "carrom") return s.turn ? "Black" : "Ivory";
  const [id] = targets(s);
  if (s.mode === "snooker")
    return s.color
      ? "Any color"
      : id >= 8
        ? "Red"
        : ["", "", "Yellow", "Green", "Brown", "Blue", "Pink", "Black"][id];
  return s.mode === "eight" && id !== 8 ? (s.turn ? "Stripes" : "Solids") : "Ball " + id;
}
export function shoot(s: Round, aim: Aim) {
  const cue = cueIndex(s),
    b = s.balls[cue];
  b.vx = aim.power * Math.cos(aim.angle);
  b.vy = aim.power * Math.sin(aim.angle);
  return { touched: [], potted: [], steps: 0, cue } as Shot;
}
export const maxPower = (mode: Table) => (mode === "golf" ? 11 : mode === "carrom" ? 14 : 18);
export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
export function bearing(a: Point, b: Point) {
  return Math.atan2(b.y - a.y, b.x - a.x);
}
export function step(s: Round, shot: Shot, layout = geometry(s)) {
  const { w, h, r, radius, pockets, walls } = layout;
  const golf = s.mode === "golf";
  // Bounded substeps keep even the strongest break below one radius of travel.
  const substeps = 2;
  for (let k = 0; k < substeps; k++) {
    for (let i = 0; i < s.balls.length; i++) {
      const b = s.balls[i];
      if (b.out || (golf && i !== shot.cue)) continue;
      b.x += b.vx / substeps;
      b.y += b.vy / substeps;
      const speed = Math.hypot(b.vx, b.vy);
      if ((!golf || speed < 7) && pockets.some((p) => distance(p, b) <= radius)) {
        b.out = true;
        b.vx = 0;
        b.vy = 0;
        shot.potted.push(b.id);
        continue;
      }
      const drag = speed > 0 ? Math.max(0, 1 - (speed * 0.009 + 0.046) / (speed * substeps)) : 0;
      b.vx *= drag;
      b.vy *= drag;
      if (b.x < r || b.x > w - r) {
        b.x = Math.max(r, Math.min(w - r, b.x));
        b.vx *= -0.86;
      }
      if (b.y < r || b.y > h - r) {
        b.y = Math.max(r, Math.min(h - r, b.y));
        b.vy *= -0.86;
      }
      for (const wall of walls) {
        const nx = b.x - Math.max(wall.x, Math.min(b.x, wall.x + wall.w));
        const ny = b.y - Math.max(wall.y, Math.min(b.y, wall.y + wall.h));
        const d = Math.hypot(nx, ny);
        if (!d || d >= r) continue;
        b.x += (nx * (r - d)) / d;
        b.y += (ny * (r - d)) / d;
        const dot = (nx * b.vx + ny * b.vy) / (d * d);
        if (dot < 0) {
          b.vx -= nx * dot * 1.86;
          b.vy -= ny * dot * 1.86;
        }
      }
    }
    if (golf) continue;
    for (let i = 0; i < s.balls.length; i++) {
      const a = s.balls[i];
      if (a.out) continue;
      for (let j = i + 1; j < s.balls.length; j++) {
        const b = s.balls[j];
        const x = b.x - a.x,
          y = b.y - a.y;
        if (b.out || x * x + y * y > 4 * r * r) continue;
        const d = Math.hypot(x, y);
        if (!d) continue;
        const push = (2 * r - d) / (2 * d);
        a.x -= x * push;
        a.y -= y * push;
        b.x += x * push;
        b.y += y * push;
        const dot = ((a.vx - b.vx) * x + (a.vy - b.vy)) / (d * d);
        if (dot <= 0) continue;
        if (i === 0 && !shot.touched.includes(b.id)) shot.touched.push(b.id);
        a.vx -= x * dot * 0.98;
        a.vy -= y * dot * 0.98;
        b.vx += x * dot * 0.98;
        b.vy += y * dot * 0.98;
      }
    }
  }
  return ++shot.steps >= 260 || s.balls.every((b) => b.vx === 0 && b.vy === 0);
}

function respot(s: Round, id: number, x: number, y: number) {
  const { r, w, h, pockets, radius } = geometry(s);
  const b = s.balls.find((b) => b.id === id)!;
  const open = (p: Point) =>
    s.balls.every((other) => other === b || other.out || distance(other, p) > 2 * r) &&
    pockets.every((hole) => distance(hole, p) > radius);
  let p = { x, y };
  if (!open(p)) {
    search: for (let a = 2 * r; a < w - 2 * r; a += 2 * r + 1)
      for (let c = 2 * r; c < h - 2 * r; c += 2 * r + 1)
        if (open({ x: a, y: c })) {
          p = { x: a, y: c };
          break search;
        }
  }
  Object.assign(b, ball(id, p.x, p.y));
}

function decide(s: Round, winner: number) {
  s.result = winner < 0 ? "draw" : winner === 0 ? "win" : "loss";
}
function finishGolf(s: Round) {
  const i = s.turn;
  s.strokes[i]++;
  s.points[i]++;
  s.sunk[i] = s.balls[i].out || s.strokes[i] >= 6;
  if (!s.sunk[1 - i]) s.turn = 1 - i;
  if (!s.sunk.every(Boolean)) return s.sunk[i] ? "Hole finished" : "";
  if (s.hole === 2) {
    decide(s, s.points[0] === s.points[1] ? -1 : s.points[0] < s.points[1] ? 0 : 1);
    return "Final score";
  }
  s.hole++;
  s.sunk = [false, false];
  s.strokes = [0, 0];
  s.turn = 0;
  s.balls = [0, 1].map((id) => ball(id, courses[s.hole].tee.x, courses[s.hole].tee.y));
  return "Next hole";
}
export function finish(s: Round, shot: Shot, legal: number[]) {
  s.shots++;
  for (const b of s.balls) {
    b.vx = 0;
    b.vy = 0;
  }
  if (s.mode === "golf") return finishGolf(s);
  const p = s.turn,
    other = 1 - p;
  const scratch = shot.potted.includes(0),
    first = shot.touched[0];
  let foul = scratch || !legal.includes(first);
  let repeat = !foul && shot.potted.some((id) => legal.includes(id));
  if (s.mode === "carom") {
    foul = false;
    repeat = shot.touched.length === 2;
    if (repeat && ++s.points[p] === 3) decide(s, p);
  } else if (s.mode === "snooker") {
    foul ||= shot.potted.some((id) => !legal.includes(id)) || (s.color && shot.potted.length > 1);
    if (foul) s.points[other] += 4;
    for (const id of shot.potted.filter((n) => n > 0)) {
      if (!foul) s.points[p] += id < 8 ? id : 1;
      if (id < 8 && (s.color || foul || s.balls.some((b) => b.id >= 8 && !b.out))) {
        const original = rack(s.mode).balls.find((b) => b.id === id)!;
        respot(s, id, original.x, original.y);
      }
    }
    s.color = !foul && !s.color && shot.potted.some((n) => n >= 8);
    if (s.balls.slice(1).every((b) => b.out))
      decide(s, s.points[0] === s.points[1] ? -1 : s.points[0] > s.points[1] ? 0 : 1);
  } else if (s.mode === "carrom" || s.mode === "eight") {
    const carrom = s.mode === "carrom";
    for (const team of [0, 1]) {
      const scored = s.balls.filter(
        (b) =>
          b.out &&
          (carrom ? b.id < 9 && b.id > 0 && b.id % 2 === 1 - team : team ? b.id > 8 : b.id > 0 && b.id < 8)
      );
      if (team === p && scratch && carrom && scored.length) respot(s, scored.pop()!.id, 200, 200);
      s.points[team] = scored.length;
    }
    if (carrom) {
      if (s.points[p] === 4) decide(s, p);
      else if (s.points[other] === 4) decide(s, other);
      respot(s, 0, 200, (other === 1 && !repeat) || (p === 1 && repeat) ? 61 : 339);
    } else if (shot.potted.includes(8)) decide(s, !foul && legal.includes(8) ? p : other);
  } else {
    const final = s.mode === "nine" ? 9 : 10;
    repeat = !foul && shot.potted.length > 0;
    if (shot.potted.includes(final)) {
      if (!foul && (final === 9 || legal.includes(final))) decide(s, p);
      else respot(s, final, 380, 161);
    }
    if (!foul) s.points[p] += shot.potted.length;
  }
  if (scratch && s.mode !== "carrom") respot(s, 0, 120, 161);
  if (!repeat || foul) s.turn = other;
  return scratch ? "Scratch" : foul ? "Foul" : repeat ? "Nice shot" : "";
}

export function rollout(s: Round, aim: Aim) {
  const next = { ...s, balls: s.balls.map((b) => ({ ...b })) };
  const cue = next.balls[cueIndex(s)],
    shot = shoot(next, aim);
  const layout = geometry(s);
  while (!step(next, shot, layout)) {}
  return { cue, shot };
}

export function chooseShot(s: Round, random = Math.random): Aim {
  const { pockets, r } = geometry(s);
  const legal = targets(s),
    cue = s.balls[cueIndex(s)],
    power = maxPower(s.mode);
  let best = { angle: 0, power: power * 0.85 },
    quality = -Infinity;
  function consider(aim: Aim) {
    const sim = rollout(s, aim),
      hit = sim.shot.touched,
      pots = sim.shot.potted;
    let score = 0;
    if (s.mode === "golf") {
      score = sim.cue.out ? 500 : -distance(sim.cue, pockets[0]);
    } else if (s.mode === "carom") {
      score = hit.length * 20;
    } else {
      if (!legal.includes(hit[0])) score -= 15;
      if (pots.includes(0)) score -= 30;
      for (const n of pots) score += legal.includes(n) ? 20 : n === 8 && s.mode === "eight" ? -100 : -3;
    }
    score += random() * 2;
    if (score > quality) {
      quality = score;
      best = aim;
    }
  }
  if (s.mode === "golf") {
    for (const offset of [0, -0.12, 0.12, -0.45, 0.45, -0.85, 0.85, -1.25, 1.25, -1.65, 1.65, Math.PI]) {
      for (let i = 1; i <= 12; i++)
        consider({ angle: bearing(cue, pockets[0]) + offset, power: (i * power) / 12 });
    }
  } else {
    for (const target of s.balls) {
      if (target.out || !legal.includes(target.id)) continue;
      if (distance(cue, target) === 0) continue;
      const angle = bearing(cue, target);
      consider({ angle, power: power * 0.85 });
      for (const hole of pockets) {
        const a = bearing(target, hole);
        const contact = { x: target.x - 2 * r * Math.cos(a), y: target.y - 2 * r * Math.sin(a) };
        if (Math.cos(angle - a) > 0.1) consider({ angle: bearing(cue, contact), power: power * 0.72 });
      }
      if (s.mode === "carom") {
        for (let n = -10; n <= 10; n++) {
          consider({ angle: angle + (n * 0.19 * r) / distance(cue, target), power: power * 0.92 });
        }
      }
    }
  }
  return best;
}
