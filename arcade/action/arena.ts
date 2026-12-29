export type Control = "Left" | "Right" | "Up" | "Down" | "Action";
export type Keys = Set<Control>;
export type Result = "win" | "loss" | "draw";
function compare(a: number, b: number): Result {
  return a > b ? "win" : a < b ? "loss" : "draw";
}

// Bongo Blast. A fuse lasts long enough for six tiles of travel.
export const across = 13,
  high = 9;
const dirs = [-1, 1, -across, across];
type Charge = { square: number; fuse: number; owner: number };
export function blastArena(random = Math.random) {
  const seats = [across + 1, across * (high - 1) - 2];
  const map = Array.from({ length: across * high }, (_, i) => {
    const x = i % across,
      y = Math.floor(i / across);
    if (!x || x === across - 1 || !y || y === high - 1 || !(x % 2 || y % 2)) return 2;
    if (
      seats.some((a) => a === i || dirs.includes(i - a)) ||
      [16, 29, across * high - 17, across * high - 30].includes(i)
    )
      return 0;
    return random() < 0.48 ? 1 : 0;
  });
  return {
    map,
    seats,
    bombs: [] as Charge[],
    flare: map.map(() => 0),
    stepAt: [0, 0],
    scores: [0, 0],
    time: 60,
    result: null as Result | null
  };
}
export type Blast = ReturnType<typeof blastArena>;
export function blastZone(s: Blast, square: number) {
  const zone = [square];
  for (const d of dirs) {
    for (let k = 1; k <= 3; k++) {
      const a = square + k * d;
      if (s.map[a] === 2) break;
      zone.push(a);
      if (s.map[a]) break;
    }
  }
  return zone;
}
function free(s: Blast, i: number) {
  return s.map[i] === 0 && s.flare[i] <= 0 && !s.bombs.some((b) => b.square === i);
}
// Breadth-first search remembers just the first step toward the goal.
function findStep(s: Blast, goal: (i: number) => boolean, avoid: Set<number>) {
  const start = s.seats[1];
  const queue = [{ i: start, step: start }],
    seen = new Set([start]);
  for (const { i, step } of queue) {
    if (goal(i)) return step;
    for (const d of dirs) {
      const j = i + d;
      if (!free(s, j) || seen.has(j) || avoid.has(j)) continue;
      seen.add(j);
      queue.push({ i: j, step: i === start ? j : step });
    }
  }
  return start;
}
function charge(s: Blast, owner: number) {
  const square = s.seats[owner];
  if (!s.bombs.some((b) => b.square === square || b.owner === owner))
    s.bombs.push({ square, fuse: 1.7, owner });
}
function botBlast(s: Blast) {
  const [player, bot] = s.seats;
  const danger = new Set(s.bombs.flatMap((b) => blastZone(s, b.square)));
  if (danger.has(bot)) return findStep(s, (i) => !danger.has(i), new Set());
  const nearby = (i: number) => dirs.some((d) => s.map[i + d] === 1) || blastZone(s, i).includes(player);
  if (nearby(bot) && !s.bombs.some((b) => b.owner === 1)) {
    const extended = new Set([...danger, ...blastZone(s, bot)]);
    const escape = findStep(s, (i) => !extended.has(i), new Set());
    if (escape !== bot) {
      charge(s, 1);
      return escape;
    }
  }
  const chase = findStep(s, (i) => i === player, danger);
  return chase === bot ? findStep(s, nearby, danger) : chase;
}
export function tickBlast(s: Blast, keys: Keys, dt: number) {
  if (s.result) return;
  s.time = Math.max(0, s.time - dt);
  for (let i = 0; i < s.flare.length; i++) s.flare[i] = Math.max(0, s.flare[i] - dt);
  s.stepAt[0] -= dt;
  s.stepAt[1] -= dt;
  if (keys.has("Action")) charge(s, 0);
  if (s.stepAt[0] <= 0) {
    const d = keys.has("Left")
      ? -1
      : keys.has("Right")
        ? 1
        : keys.has("Up")
          ? -across
          : keys.has("Down")
            ? across
            : 0;
    const i = s.seats[0] + d;
    if (d && free(s, i)) {
      s.seats[0] = i;
      s.stepAt[0] = 0.153;
    }
  }
  if (s.stepAt[1] <= 0) {
    s.seats[1] = botBlast(s);
    s.stepAt[1] = 0.24;
  }
  for (const b of s.bombs) b.fuse -= dt;
  let index;
  while ((index = s.bombs.findIndex((b) => b.fuse <= 0 || s.flare[b.square] > 0)) >= 0) {
    const [b] = s.bombs.splice(index, 1);
    for (const i of blastZone(s, b.square)) {
      if (s.map[i] === 1) {
        s.scores[b.owner]++;
        s.map[i] = 0;
      }
      s.flare[i] = 0.36;
    }
  }
  const alive = s.seats.map((i) => Number(s.flare[i] === 0));
  if (!alive[0] || !alive[1]) s.result = compare(alive[0], alive[1]);
  else if (s.time <= 0) s.result = compare(s.scores[0], s.scores[1]);
}

// Boardwalk Brawl. One-way piers and a temporary power-up at the center.
export const platforms = [
  { left: 45, right: 579, y: 322 },
  { left: 75, right: 221, y: 225 },
  { left: 403, right: 549, y: 225 },
  { left: 232, right: 392, y: 137 }
];
function fighter(index: number) {
  return {
    x: index ? 461 : 163,
    y: 322,
    vx: 0,
    vy: 0,
    direction: index ? -1 : 1,
    life: 8,
    cooldown: 0,
    stun: 0,
    attack: 0,
    floor: true,
    jumps: 0,
    jumpHeld: false,
    boost: 0
  };
}
export function brawlArena() {
  return {
    players: [fighter(0), fighter(1)],
    time: 60,
    star: 0,
    botDelay: 0,
    bot: new Set<Control>(),
    result: null as Result | null
  };
}
export type Brawl = ReturnType<typeof brawlArena>;
function fighterBot(s: Brawl) {
  const [player, bot] = s.players;
  const keys = new Set<Control>(),
    x = player.x - bot.x,
    y = player.y - bot.y;
  if (bot.x < 80) keys.add("Right");
  else if (bot.x > 544) keys.add("Left");
  else if (Math.abs(x) > 40) keys.add(x < 0 ? "Left" : "Right");
  if (Math.abs(x) < 76 && Math.abs(y) < 51) keys.add("Action");
  if ((y < -47 && (bot.floor || (bot.jumps === 1 && bot.vy > -170))) || bot.y > 326) keys.add("Up");
  if (y > 58 && bot.floor && bot.y < 322) keys.add("Down");
  return keys;
}
export function tickBrawl(s: Brawl, keys: Keys, dt: number) {
  if (s.result) return;
  s.time = Math.max(0, s.time - dt);
  s.star = Math.max(0, s.star - dt);
  s.botDelay -= dt;
  if (s.botDelay <= 0) {
    s.bot = fighterBot(s);
    s.botDelay = 0.2;
  }
  for (const i of [0, 1]) {
    const a = s.players[i],
      b = s.players[1 - i],
      input = i ? s.bot : keys;
    for (const timer of ["stun", "cooldown", "attack", "boost"] as const)
      a[timer] = Math.max(0, a[timer] - dt);
    if (!a.stun) {
      const d = Number(input.has("Right")) - Number(input.has("Left"));
      a.vx = d * 221;
      a.direction = b.x === a.x ? a.direction : b.x > a.x ? 1 : -1;
      if (input.has("Up") && !a.jumpHeld && a.jumps < 2) {
        a.vy = -495;
        a.jumps++;
        a.floor = false;
      } else if (input.has("Down") && a.floor && a.y < 322) {
        a.y += 3;
        a.vy = 125;
        a.floor = false;
      }
      if (input.has("Action") && !a.cooldown) {
        a.attack = 0.17;
        a.cooldown = i ? 0.66 : 0.45;
        if (Math.abs(a.x - b.x) < 82 && Math.abs(a.y - b.y) < 51 && !b.stun) {
          b.life = Math.max(0, b.life - (a.boost ? 2 : 1));
          b.vx = a.direction * 380;
          b.vy = -220;
          b.stun = 0.19;
          b.floor = false;
          if (!b.life) {
            s.result = i ? "loss" : "win";
            return;
          }
        }
      }
    }
    a.jumpHeld = input.has("Up");
    a.x = Math.max(12, Math.min(612, a.x + a.vx * dt));
    const before = a.y;
    a.vy += 1060 * dt;
    a.y += a.vy * dt;
    a.floor = false;
    for (const ledge of platforms) {
      if (a.x >= ledge.left && a.x <= ledge.right && before <= ledge.y && a.y >= ledge.y && a.vy >= 0) {
        a.y = ledge.y;
        a.vy = 0;
        a.floor = true;
        a.jumps = 0;
        break;
      }
    }
    if (a.y < 54) {
      a.y = 54;
      a.vy = 0;
    }
    if (a.y > 385) {
      const life = Math.max(0, a.life - 2);
      Object.assign(a, fighter(i), { life });
      if (!life) {
        s.result = i ? "win" : "loss";
        return;
      }
    }
    if (!s.star && Math.abs(312 - a.x) < 28 && Math.abs(137 - a.y) < 31) {
      s.star = 8;
      a.boost = 4;
    }
  }
  if (!s.time) s.result = compare(s.players[0].life, s.players[1].life);
}
