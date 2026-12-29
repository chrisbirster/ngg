import { banner, button, circle, element, frame, line, previous, rect, text, type Pen } from "./ui";
import {
  bearing,
  chooseShot,
  cueIndex,
  finish,
  geometry,
  maxPower,
  rack,
  resumeRound,
  rules,
  shoot,
  step,
  targetLabel,
  targets,
  type Aim,
  type Ball,
  type Round,
  type Shot,
  type Table
} from "./cue";

const rail = 24;
const colors = [
  "white",
  "#ffd93e",
  "#4083ff",
  "#ff355a",
  "#a456ff",
  "#ff9131",
  "#17c590",
  "#a92158",
  "#100e23"
];
const snooker = ["white", "", "#ffe637", "#25ca50", "#925032", "#4481ff", "#ff9edb", "#16132c"];
function drawBall(p: Pen, s: Round, b: Ball, r: number) {
  const { x, y, id } = b;
  const stripe = s.mode === "eight" || s.mode === "nine" || s.mode === "ten";
  const coin = s.mode === "carrom";
  const fill = coin
    ? id === 9
      ? "#ff407b"
      : id === 0
        ? "#55f7ff"
        : id % 2
          ? "#fff4d2"
          : "#161128"
    : s.mode === "snooker"
      ? snooker[id] || "#ff294f"
      : s.mode === "carom" && id === 2
        ? "#fb4050"
        : s.mode === "golf" && id === 1
          ? "#ff83c1"
          : colors[id > 8 ? id - 8 : id];
  circle(p, x, y + 2, r + 1, "#120e3255");
  circle(p, x, y, r, stripe && id > 8 ? "#fff" : fill);
  if (stripe && id > 8) {
    p.save();
    p.clip();
    rect(p, x - r, y - r * 0.55, r * 2, r * 1.1, 0, fill);
    p.restore();
  }
  if (coin) {
    circle(p, x, y, r * 0.69, "#00000042");
    circle(p, x, y, r * 0.55, fill);
  } else {
    const shine = p.createRadialGradient(x - 4, y - 5, 1, x, y, r);
    shine.addColorStop(0, "#ffffff90");
    shine.addColorStop(0.55, "#ffffff00");
    shine.addColorStop(1, "#140c2440");
    p.beginPath();
    p.arc(x, y, r, 0, 2 * Math.PI);
    p.fillStyle = shine;
    p.fill();
  }
  if (stripe && id > 0) {
    circle(p, x, y, r * 0.56, "#fffef3");
    text(p, String(id), x, y + 0.6, 12, "#19152b");
  } else if (s.mode === "snooker" && id > 0 && id < 8)
    text(p, String(id), x, y + 0.6, 14, id === 2 ? "#1b1532" : "#fff");
}
function drawTable(p: Pen, s: Round, aim: Aim | null) {
  const { w, h, r, pockets, radius, walls } = geometry(s);
  const golf = s.mode === "golf",
    carrom = s.mode === "carrom";
  const cue = s.balls[cueIndex(s)];
  p.save();
  p.translate(rail, rail);
  rect(p, -rail, -rail, w + rail * 2, h + rail * 2, 19, "#160f33");
  rect(p, -rail + 4, -rail + 4, w + rail * 2 - 8, h + rail * 2 - 8, 17, carrom ? "#6a3349" : "#54316c");
  rect(p, -7, -7, w + 14, h + 14, 12, carrom ? "#ffb55b" : "#38d1ce");
  rect(p, -4, -4, w + 8, h + 8, 8, "#003e4b");
  const felt = p.createRadialGradient(w / 2, h / 2, 12, w / 2, h / 2, w * 0.65);
  felt.addColorStop(0, carrom ? "#ffeac2" : golf ? "#30ba71" : s.mode === "snooker" ? "#149c68" : "#148c93");
  felt.addColorStop(1, carrom ? "#edaa78" : golf ? "#06705d" : s.mode === "snooker" ? "#035939" : "#06485e");
  p.fillStyle = felt;
  p.fillRect(0, 0, w, h);
  for (let i = 1; i < 8; i++) for (const y of [-14, h + 14]) circle(p, (w * i) / 8, y, 2.7, "#ffda68");
  for (let i = 1; i < 4; i++) for (const x of [-14, w + 14]) circle(p, x, (h * i) / 4, 2.7, "#ffda68");
  if (carrom) {
    for (const y of [61, h - 61]) {
      rect(p, 53, y - 11, w - 106, 22, 10, "#8a4e55");
      rect(p, 55, y - 9, w - 110, 18, 9, "#ffde9d");
      for (const x of [66, w - 66]) circle(p, x, y, 9, "#eb4763");
    }
    circle(p, 200, 200, 62, "#ad5663");
    circle(p, 200, 200, 59, "#ffdfb7");
  } else if (!golf) {
    line(p, 144, 0, 144, h, "#e6faff44");
    circle(p, w / 2, h / 2, 5, "#bdffff5a");
  } else {
    p.fillStyle = "#ffffff0b";
    for (let i = 0; i < 10; i += 2) p.fillRect((i * w) / 10, 0, w / 10, h);
    for (const a of walls) {
      rect(p, a.x, a.y, a.w, a.h, 7, "#233866");
      rect(p, a.x + 3, a.y + 3, a.w - 6, a.h - 8, 5, "#ff72af");
    }
    const [cup] = pockets;
    line(p, cup.x, cup.y, cup.x, cup.y - 53, "white", 3);
    p.beginPath();
    p.moveTo(cup.x, cup.y - 60);
    p.lineTo(cup.x + 33, cup.y - 49);
    p.lineTo(cup.x, cup.y - 39);
    p.fillStyle = "#ff486c";
    p.fill();
  }
  for (const a of pockets) {
    circle(p, a.x, a.y, radius - 1, golf ? "#f2f7ae" : "#2e1b40");
    circle(p, a.x, a.y, radius - 4, "#070b1b");
  }
  if (aim) {
    const allowed = targets(s);
    for (const b of s.balls) if (!b.out && allowed.includes(b.id)) circle(p, b.x, b.y, r + 3, "#ffeb53");
    const dx = Math.cos(aim.angle),
      dy = Math.sin(aim.angle);
    let tip = 2 * r;
    while (tip < w * 1.2) {
      const x = cue.x + tip * dx,
        y = cue.y + tip * dy;
      if (
        x < r ||
        x > w - r ||
        y < r ||
        y > h - r ||
        walls.some((a) => x > a.x - r && x < a.x + a.w + r && y > a.y - r && y < a.y + a.h + r) ||
        (!golf && s.balls.some((b) => b !== cue && !b.out && (x - b.x) ** 2 + (y - b.y) ** 2 <= 4 * r * r))
      )
        break;
      tip += 2;
    }
    p.save();
    p.translate(cue.x, cue.y);
    p.rotate(aim.angle);
    p.setLineDash([5, 6]);
    line(p, r, 0, tip, 0, "#ffffffea", 3);
    p.setLineDash([]);
    circle(p, tip, 0, r, "#ffffff25");
    p.strokeStyle = "#fff9";
    p.lineWidth = 2;
    p.stroke();
    if (!golf && !carrom) {
      const end = -r - aim.power;
      line(p, end - 156, 0, end, 0, "#291732", 9);
      line(p, end - 145, 0, end, 0, "#ffcf70", 5);
      line(p, end - 150, 0, end - 90, 0, "#ff59a5", 7);
    }
    p.restore();
  }
  for (const b of s.balls) {
    if (b.out || b === cue) continue;
    p.globalAlpha = golf ? 0.46 : 1;
    drawBall(p, s, b, r);
  }
  p.globalAlpha = 1;
  if (!cue.out) drawBall(p, s, cue, r);
  p.restore();
}

export function mountTable(host: HTMLElement, id: Table, saved: unknown, save: (state: unknown) => void) {
  const stats = previous(id, saved);
  let s = resumeRound(id, (saved as { round?: unknown })?.round);
  const { w, h } = geometry(s),
    max = maxPower(id);
  const ui = frame(host, w + 2 * rail, h + 2 * rail, "Aim on the table, then take a shot");
  const { pen, pad, status, board } = ui;
  const golf = id === "golf";
  const aim: Aim = { angle: 0, power: max * 0.82 };
  let moving: Shot | null = null,
    legal: number[] = [],
    botAt = 0,
    last = 0,
    notice = "";
  const row = element("div", pad, "row");
  const left = button(row, "↶", () => adjust(-0.02));
  left.setAttribute("aria-label", "Aim left");
  const level = element("label", row);
  const power = element("input", row);
  power.type = "range";
  power.min = "6";
  power.max = "100";
  power.value = "82";
  power.setAttribute("aria-label", "Shot power");
  const right = button(row, "↷", () => adjust(0.02));
  right.setAttribute("aria-label", "Aim right");
  const guide = button(pad, "Line up", () => {
    Object.assign(aim, chooseShot(s));
    sync();
  });
  const fire = button(
    pad,
    golf ? "Putt" : "Shoot",
    () => {
      if (s.result) {
        s = rack(id);
        notice = "";
        checkpoint();
        ready();
      } else if (!s.turn && !moving) hit();
    },
    true
  );
  const reset = button(pad, "Restart", () => {
    s = rack(id);
    moving = null;
    notice = "";
    checkpoint();
    ready();
  });
  ui.help.textContent = "Tap or drag to aim. " + rules[id];
  function checkpoint() {
    save({
      ...stats,
      round: s.result
        ? null
        : {
            ...s,
            balls: s.balls.map((b) => ({ ...b })),
            points: [...s.points],
            sunk: [...s.sunk],
            strokes: [...s.strokes]
          }
    });
  }
  function sync() {
    power.value = String(Math.round((aim.power / max) * 100));
    level.textContent = power.value + "%";
    drawTable(pen, s, moving || s.result ? null : aim);
  }
  function adjust(delta: number) {
    if (moving || s.turn || s.result) return;
    aim.angle += delta;
    sync();
  }
  function ready() {
    ui.user.textContent = "You · " + s.points[0];
    ui.rival.textContent = "Nova · " + s.points[1];
    ui.info.textContent = s.result ? stats.wins + " wins" : targetLabel(s);
    status.textContent = s.result
      ? "Match complete"
      : (notice ? notice + " · " : "") + (s.turn ? "Nova is aiming" : "Your turn");
    fire.textContent = s.result ? "Play again" : golf ? "Putt" : "Shoot";
    fire.disabled = !!s.turn && !s.result;
    for (const c of [left, right, guide, power]) c.disabled = !!s.turn || !!s.result;
    reset.hidden = !!s.result;
    botAt = 0;
    if (!s.result) {
      const origin = s.balls[cueIndex(s)];
      const target = golf
        ? geometry(s).pockets[0]
        : s.balls.find((b) => !b.out && targets(s).includes(b.id)) || { x: w / 2, y: h / 2 };
      aim.angle = bearing(origin, target);
      aim.power = (golf ? 0.85 : 0.82) * max;
      if (s.turn) {
        Object.assign(aim, chooseShot(s));
        aim.angle += (Math.random() - 0.5) * 0.04;
        botAt = performance.now() + 800;
      }
    }
    sync();
    if (s.result)
      banner(
        pen,
        w + 2 * rail,
        h + 2 * rail,
        s.result === "win" ? "You win!" : s.result === "loss" ? "Nova wins" : "Draw",
        stats.wins + " wins in " + stats.played + " games"
      );
  }
  function hit() {
    legal = targets(s);
    moving = shoot(s, aim);
    botAt = 0;
    last = performance.now();
    for (const c of [guide, power, left, right, fire]) c.disabled = true;
    status.textContent = s.turn ? "Nova shoots…" : "Rolling…";
  }
  function point(e: PointerEvent) {
    if (s.turn || s.result || moving) return;
    const q = ui.point(e),
      b = s.balls[cueIndex(s)];
    aim.angle = bearing(b, { x: q.x - rail, y: q.y - rail });
    sync();
  }
  board.onpointerdown = (e) => {
    board.setPointerCapture(e.pointerId);
    point(e);
  };
  board.onpointermove = (e) => {
    if (board.hasPointerCapture(e.pointerId)) point(e);
  };
  power.oninput = () => {
    aim.power = (max * power.valueAsNumber) / 100;
    sync();
  };
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.target === power || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        adjust((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.005 : 0.024));
      }
    },
    ui.opts
  );
  ready();
  ui.loop((now) => {
    if (botAt && now >= botAt) hit();
    if (!moving) return;
    // Advance simulation ticks, independent of display refresh rate.
    last = Math.max(last, now - 55);
    while (last + 9 < now) {
      last += 9;
      if (step(s, moving)) {
        notice = finish(s, moving, legal);
        moving = null;
        if (s.result) {
          stats.played++;
          if (s.result === "win") stats.wins++;
          stats.best = golf
            ? Math.min(stats.best || Infinity, s.points[0])
            : Math.max(stats.best, s.points[0]);
        }
        checkpoint();
        ready();
        return;
      }
    }
    drawTable(pen, s, null);
  });
  return ui.cleanup;
}
