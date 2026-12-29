import {
  blastArena,
  brawlArena,
  tickBlast,
  tickBrawl,
  across,
  platforms,
  type Keys,
  type Control,
  type Blast,
  type Brawl
} from "./arena";
import { banner, button, circle, element, frame, line, previous, rect, text, type Pen } from "./ui";

const teal = "#5dfcf4",
  pink = "#ff74b4";
function cat(p: Pen, x: number, y: number, player: number, scale: number, dir = 1) {
  p.save();
  p.translate(x, y);
  p.scale(scale * dir, scale);
  const ink = "#180e33",
    coat = player ? "#b356ac" : "#e59144",
    fill = player ? "#ffd0ee" : "#fff0c3";
  const band = player ? pink : teal;
  rect(p, -15, 0, 30, 22, 9, ink);
  rect(p, -11, 2, 22, 17, 6, band);
  for (const d of [-1, 1]) {
    rect(p, 8 * d - 6, 15, 12, 8, 3, ink);
    p.beginPath();
    p.moveTo(19 * d, -5);
    p.lineTo(15 * d, -22);
    p.lineTo(1 * d, -10);
    p.fillStyle = coat;
    p.strokeStyle = ink;
    p.lineWidth = 4;
    p.stroke();
    p.fill();
  }
  rect(p, -20, -14, 40, 26, 10, ink);
  rect(p, -17, -12, 34, 21, 8, coat);
  for (const a of [-6, 0, 6]) line(p, a, -12, a, -7, ink, 3);
  rect(p, -9, -1, 23, 9, 5, fill);
  for (const a of [-1, 1]) {
    circle(p, 2 + a * 9, -3, 3, ink);
    line(p, a * 13, 2, a * 23, 4, ink, 2);
  }
  circle(p, 3, 1, 2, ink);
  rect(p, -16, 9, 32, 6, 3, band);
  p.restore();
}

function blastDraw(p: Pen, s: Blast) {
  const tile = 48;
  for (let i = 0; i < s.map.length; i++) {
    const x = (i % across) * tile,
      y = Math.floor(i / across) * tile;
    rect(p, x, y, tile, tile, 0, i % 2 ? "#2f2154" : "#39285c");
    if (s.map[i] === 2) {
      rect(p, x + 1, y + 1, 46, 46, 7, "#1a103c");
      rect(p, x + 3, y + 3, 42, 34, 5, "#604493");
      rect(p, x + 5, y + 4, 38, 4, 2, "#8968ba");
      rect(p, x + 9, y + 16, 30, 7, 3, "#392a68");
      rect(p, x + 14, y + 18, 20, 3, 2, "#7df9ed");
    } else if (s.map[i] === 1) {
      rect(p, x + 2, y + 3, 44, 44, 5, "#683252");
      rect(p, x + 3, y + 1, 42, 39, 5, "#f59851");
      rect(p, x + 7, y + 6, 34, 30, 3, "#93404e");
      for (const d of [-1, 1]) line(p, x + 24 + d * 16, y + 8, x + 24 - d * 16, y + 34, "#ffb967", 6);
    } else {
      circle(p, x + 24, y + 24, 2, "#7760a6");
    }
    if (s.flare[i] > 0) {
      rect(p, x, y, 48, 48, 6, "#ff3f67");
      circle(p, x + 24, y + 24, 21, "#ffda44");
      circle(p, x + 24, y + 24, 13, "#fffeae");
    }
  }
  for (const b of s.bombs) {
    const x = (b.square % across) * tile + 24,
      y = Math.floor(b.square / across) * tile + 24;
    circle(p, x, y, 23, b.owner ? pink : teal);
    circle(p, x, y, 20, b.fuse < 0.55 ? "#f53061" : "#110c2d");
    text(p, b.fuse.toFixed(1), x, y, 18, "#ffec97");
  }
  for (const [i, a] of s.seats.entries()) {
    const x = (a % across) * tile + 24 + (s.seats[0] === s.seats[1] ? (i - 0.5) * 22 : 0),
      y = Math.floor(a / across) * tile + 22;
    cat(p, x, y, i, s.bombs.some((b) => b.square === a) ? 0.69 : 1, i ? -1 : 1);
  }
}
export function skyline(p: Pen, w: number, h: number) {
  const bg = p.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#261047");
  bg.addColorStop(0.38, "#9a337c");
  bg.addColorStop(0.68, "#fd6b70");
  bg.addColorStop(0.8, "#ffbd53");
  bg.addColorStop(0.81, "#007c9b");
  bg.addColorStop(1, "#153058");
  p.fillStyle = bg;
  p.fillRect(0, 0, w, h);
  for (let n = 1; n < 60; n++)
    circle(p, (n * 129) % w, (n * n * 73) % (h * 0.52), n % 4 === 0 ? 1.6 : 0.7, "#fff7be99");
  const x = w * 0.53,
    y = h * 0.56,
    r = h * 0.23;
  p.save();
  circle(p, x, y, r, "#ffdd6e");
  p.clip();
  for (let k = 0; k < 7; k++) line(p, x - r, y + k * 12, x + r, y + k * 12, "#ff796b", 2 + k);
  p.restore();
  for (let n = 0; n < 23; n++) {
    const height = 27 + ((n * n * 19) % 71);
    const x = (n * w) / 23,
      y = h * 0.815 - height;
    rect(p, x, y, w / 23 + 1, height, 1, n % 2 ? "#55286b" : "#3a2664");
    for (let k = 6; k < height - 5; k += 11)
      for (let j = 0; j < 3; j++)
        if ((j + k * n) % 4) rect(p, x + 4 + j * 7, y + k, 4, 5, 1, n % 3 ? "#ff8e85" : "#79eeef");
  }
  for (let n = 0; n < 90; n++) {
    const x = (n * 129) % w,
      y = h * 0.824 + ((n * n * 71) % (h * 0.17));
    line(p, x, y, x + 6 + ((n * 73) % 49), y, n % 8 ? "#41ddd98a" : "#ffcd71", 1.5);
  }
}
function brawlDraw(p: Pen, s: Brawl) {
  skyline(p, 624, 390);
  for (const ledge of platforms) {
    const { left: x, right, y } = ledge,
      w = right - x;
    rect(p, x, y, w, 20, 6, "#211434");
    rect(p, x, y, w, 5, 3, teal);
    for (let i = 7; i < w - 10; i += 18) line(p, x + i, y + 10, x + i + 6, y + 15, "#ff57a5", 5);
  }
  if (!s.star) {
    circle(p, 312, 101, 26, "#ffcf6a36");
    text(p, "★", 312, 102, 40, "#ffe752");
  }
  for (const [i, a] of s.players.entries()) {
    const tint = i ? pink : teal;
    for (let n = 0; n < 8; n++) {
      const x = (i ? 604 : 20) + (i ? -1 : 1) * n * 31;
      rect(p, x - 11, 15, 26, 13, 5, n < a.life ? tint : "#221944");
    }
    if (a.boost) circle(p, a.x, a.y - 31, 45, "#ffdf5280");
    if (a.stun) p.globalAlpha = 0.55;
    cat(p, a.x, a.y - 30, i, 1.4, a.direction);
    p.globalAlpha = 1;
    if (a.attack) {
      const x = a.x + a.direction * 47,
        y = a.y - 25;
      line(p, a.x, y, x, y, tint, 13);
      circle(p, x, y, 17, "#1b1538");
      circle(p, x, y, 14, tint);
      line(p, x - 5, y - 7, x + 7, y - 7, "#fff8", 3);
    }
  }
}

export function mountArena(
  host: HTMLElement,
  mode: "blast" | "brawl",
  saved: unknown,
  save: (state: unknown) => void
) {
  const blast = mode === "blast",
    w = 624,
    h = blast ? 432 : 390;
  const ui = frame(host, w, h, blast ? "Cross-shaped bomb arena" : "Boardwalk platform duel"),
    stats = previous(mode, saved);
  const { pen: p, pad, status } = ui;
  const fresh = () => (blast ? blastArena() : brawlArena());
  let s = fresh(),
    last = 0,
    running = false;
  const keys: Keys = new Set(),
    taps: Keys = new Set();
  const dirs = element("div", pad, "directions"),
    side = element("div", pad, "side");
  let lastHead = "";
  function update() {
    const scores = "scores" in s ? s.scores : s.players.map((a) => a.life);
    const head = [running, ...scores, Math.ceil(s.time), s.result].join("/");
    if (head === lastHead) return;
    lastHead = head;
    ui.user.textContent = "You · " + scores[0];
    ui.rival.textContent = "Nova · " + scores[1];
    ui.info.textContent = Math.ceil(s.time) + "s";
    status.textContent = s.result
      ? stats.wins + " wins in " + stats.played + " matches"
      : !running
        ? s.time === 60
          ? "Press Start or move to play"
          : "Paused"
        : blast
          ? "Blast Nova or smash more crates"
          : "Grab the star for double damage";
  }
  function paint() {
    if ("scores" in s) blastDraw(p, s);
    else brawlDraw(p, s);
    if (s.result)
      banner(
        p,
        w,
        h,
        s.result === "win" ? "You win!" : s.result === "loss" ? "Nova wins" : "Draw",
        stats.wins + " wins · " + stats.played + " matches"
      );
    else if (!running && s.time < 60) banner(p, w, h, "Paused", "Take a catnap");
  }
  function toggle() {
    if (s.result) s = fresh();
    running = !running;
    last = performance.now();
    if (!running) {
      keys.clear();
      taps.clear();
    }
    start.textContent = running ? "Pause" : s.time === 60 ? "Start" : "Resume";
    update();
    paint();
  }
  function press(d: Control) {
    if (s.result) return;
    if (!running && s.time === 60) toggle();
    if (!running) return;
    keys.add(d);
    taps.add(d);
  }
  const controls: Array<[Control, string]> = [
    ["Up", "↑"],
    ["Left", "←"],
    ["Down", "↓"],
    ["Right", "→"],
    ["Action", blast ? "Bomb" : "Punch"]
  ];
  for (const [control, label] of controls) {
    const action = control === "Action";
    const btn = button(action ? side : dirs, label, () => {}, action);
    btn.setAttribute("aria-label", action ? label : !blast && control === "Up" ? "Jump" : control);
    btn.onpointerdown = (e) => {
      btn.setPointerCapture(e.pointerId);
      press(control);
    };
    btn.onlostpointercapture = () => keys.delete(control);
    btn.onclick = (e) => {
      if (!e.detail) {
        press(control);
        keys.delete(control);
      }
    };
  }
  const start = button(side, "Start", toggle);
  const keyMap: Record<string, Control> = {
    KeyW: "Up",
    KeyA: "Left",
    KeyS: "Down",
    KeyD: "Right",
    ArrowUp: "Up",
    ArrowLeft: "Left",
    ArrowDown: "Down",
    ArrowRight: "Right",
    Space: "Action"
  };
  window.addEventListener(
    "keydown",
    (e) => {
      const d = keyMap[e.code];
      if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) press(d);
    },
    ui.opts
  );
  window.addEventListener("keyup", (e) => keys.delete(keyMap[e.code]), ui.opts);
  window.addEventListener(
    "blur",
    () => {
      if (running) toggle();
    },
    ui.opts
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden && running) toggle();
    },
    ui.opts
  );
  ui.help.textContent =
    "Use the pad or WASD. " +
    (blast
      ? "Bomb or Space drops a charge. Move out of its row and column before it blows. Crates break, blue blocks shield you."
      : "Up jumps twice. Down drops through piers. Hold Punch or Space to strike. Falling costs two hearts. Most hearts at the buzzer wins.");
  update();
  paint();
  ui.loop((now) => {
    if (!running) return;
    last = Math.max(last, now - 60);
    while (last + 1000 / 60 <= now && !s.result) {
      last += 1000 / 60;
      const input = taps.size ? new Set([...keys, ...taps]) : keys;
      if ("scores" in s) tickBlast(s, input, 1 / 60);
      else tickBrawl(s, input, 1 / 60);
      taps.clear();
    }
    if (s.result) {
      running = false;
      stats.played++;
      if (s.result === "win") stats.wins++;
      stats.best = Math.max(stats.best, "scores" in s ? s.scores[0] : s.players[0].life);
      save({ ...stats });
      start.textContent = "Play again";
      keys.clear();
      taps.clear();
    }
    update();
    paint();
  });
  return ui.cleanup;
}
