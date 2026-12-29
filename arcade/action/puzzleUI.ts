import { banner, button, circle, frame, line, previous, rect, text, type Pen } from "./ui";
import {
  bubblePath,
  center,
  fleet,
  hits,
  hull,
  huntBot,
  launcher,
  newBubbles,
  newHunt,
  placeBubble,
  resumeBubbles,
  resumeHunt,
  side,
  width
} from "./puzzles";
type Save = (state: unknown) => void;

function ocean(p: Pen, w: number, h: number) {
  const bg = p.createLinearGradient(0, 0, w * 0.35, h);
  bg.addColorStop(0, "#382264");
  bg.addColorStop(0.55, "#111e4b");
  bg.addColorStop(1, "#086072");
  p.fillStyle = bg;
  p.fillRect(0, 0, w, h);
  for (let i = 0; i < 65; i++) {
    circle(p, (i * 89) % w, (i ** 2 * 7) % h, 1 + (i % 9), "#baffff0d");
    p.strokeStyle = "#a8ffff18";
    p.lineWidth = 1;
    p.stroke();
  }
}

export function mountFleet(host: HTMLElement, saved: unknown, save: Save) {
  const ui = frame(host, 600, 398, "Enemy fleet on the left. Tap a square to fire.");
  const { pen: p, board, status, pad } = ui,
    stats = previous("blobs", saved);
  let s = resumeHunt((saved as { hunt?: unknown })?.hunt);
  let target = 24,
    done = false,
    botAt = 0;
  function drawGrid(
    left: number,
    top: number,
    d: number,
    groups: number[][],
    shots: number[],
    reveal: boolean
  ) {
    rect(p, left - 5, top - 5, d * side + 10, d * side + 10, 12, "#100d36");
    for (let i = 0; i < side ** 2; i++) {
      const x = left + ((i % side) + 0.5) * d,
        y = top + (Math.floor(i / side) + 0.5) * d;
      const shoal = groups.find((g) => g.includes(i)),
        known = shots.includes(i),
        sunk = shoal?.every((j) => shots.includes(j));
      rect(
        p,
        x - d * 0.47,
        y - d * 0.47,
        d * 0.94,
        d * 0.94,
        5,
        known ? (shoal ? "#742255" : "#201b4b") : i % 2 ? "#20497b" : "#1e386c"
      );
      if (shoal && (reveal || known || sunk)) {
        const tone = sunk ? "#ff525f" : known ? "#ffb737" : left === 13 ? "#fd87bd" : "#60fff3";
        circle(p, x, y - d * 0.05, d * 0.32, tone);
        for (const a of [-0.2, 0, 0.2]) line(p, x + d * a, y, x + d * a, y + d * 0.32, tone, d * 0.12);
        if (known) {
          for (const dir of [-1, 1])
            line(
              p,
              x - d * 0.14,
              y - d * 0.05 + dir * d * 0.14,
              x + d * 0.14,
              y - d * 0.05 - dir * d * 0.14,
              "#371345",
              d * 0.09
            );
        } else for (const a of [-1, 1]) circle(p, x + d * a * 0.14, y - d * 0.05, d * 0.05, "#191231");
      } else if (known) circle(p, x, y, d * 0.11, "#92bcd9");
      if (!reveal && target === i && !botAt) {
        p.lineWidth = 3;
        p.strokeStyle = "#ffe16a";
        p.strokeRect(x - d * 0.46, y - d * 0.46, d * 0.92, d * 0.92);
      }
      if (known && shots.at(-1) === i) {
        circle(p, x, y, d * 0.39, "#ffffff12");
        p.strokeStyle = "#fff";
        p.lineWidth = 2;
        p.stroke();
      }
    }
  }
  function repaint() {
    ocean(p, 600, 398);
    text(p, "NOVA’S FLEET", 188, 21, 20, "#ff8ac9");
    text(p, "YOUR FLEET", 482, 94, 19, "#5ffaf1");
    drawGrid(13, 35, 50, s.theirs, s.outgoing, done);
    drawGrid(381, 114, 29, s.mine, s.incoming, true);
    text(p, "●  Miss", 480, 346, 18, "#bfdff8");
    text(p, "×  Hit", 480, 372, 18, "#ffb737");
    ui.user.textContent = "Hits " + hits(s.theirs, s.outgoing) + "/" + hull;
    ui.info.textContent = "Volley " + (s.outgoing.length + Number(!done && !botAt));
    ui.rival.textContent = "Nova " + hits(s.mine, s.incoming) + "/" + hull;
    launch.disabled = !!botAt || (!done && s.outgoing.includes(target));
    launch.textContent = done ? "Play again" : "Fire";
    reroll.hidden = s.outgoing.length > 0;
  }
  function checkpoint() {
    save({ ...stats, hunt: done ? null : { ...s, incoming: [...s.incoming], outgoing: [...s.outgoing] } });
  }
  function end(won: boolean) {
    done = true;
    stats.played++;
    if (won) {
      stats.wins++;
      stats.best = Math.min(stats.best || Infinity, s.outgoing.length);
    }
    status.textContent = "All jellyfish caught in " + s.outgoing.length + " volleys";
    repaint();
    banner(p, 600, 398, won ? "You win!" : "Nova wins", stats.wins + " wins · " + stats.played + " hunts");
    checkpoint();
  }
  function fire() {
    if (done) {
      done = false;
      s = newHunt();
      target = 24;
      status.textContent = "Tap Nova’s grid to fire";
      checkpoint();
      repaint();
      return;
    }
    if (botAt || s.outgoing.includes(target)) return;
    s.outgoing.push(target);
    const found = s.theirs.find((g) => g.includes(target));
    if (hits(s.theirs, s.outgoing) === hull) return end(true);
    status.textContent =
      (found ? (found.every((i) => s.outgoing.includes(i)) ? "Shoal caught!" : "Hit!") : "Miss") +
      " · Nova dives…";
    botAt = performance.now() + 650;
    repaint();
    checkpoint();
  }
  const reroll = button(pad, "Shuffle fleet", () => {
    s.mine = fleet();
    checkpoint();
    repaint();
  });
  const launch = button(pad, "Fire", fire, true);
  ui.help.textContent =
    "Hunt four shoals of 4, 3, 3 and 2 jellyfish in straight lines. Tap the left grid or aim with arrow keys and press Fire.";
  board.onpointerup = (e) => {
    if (done || botAt) return;
    const q = ui.point(e),
      x = Math.floor((q.x - 13) / 50),
      y = Math.floor((q.y - 35) / 50);
    if (x < 0 || y < 0 || x >= side || y >= side) return;
    target = x + y * side;
    fire();
    if (!done) repaint();
  };
  window.addEventListener(
    "keydown",
    (e) => {
      if (done || botAt || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
      const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
      target = (target + dy * side + side ** 2) % side ** 2;
      target = target - (target % side) + (((target % side) + dx + side) % side);
      repaint();
    },
    ui.opts
  );
  if (s.outgoing.length > s.incoming.length) botAt = performance.now() + 650;
  status.textContent = botAt ? "Nova dives…" : "Tap Nova’s grid to fire";
  repaint();
  ui.loop((now) => {
    if (!botAt || now < botAt) return;
    botAt = 0;
    const square = huntBot(s);
    s.incoming.push(square);
    if (hits(s.mine, s.incoming) === hull) return end(false);
    status.textContent = (s.mine.flat().includes(square) ? "Nova hit you" : "Nova missed") + " · Your turn";
    repaint();
    checkpoint();
  });
  return ui.cleanup;
}

const gems = ["", "#fd4f9e", "#59f4ea", "#ffdf54", "#b593ff", "#ff8652"];
function jewel(p: Pen, x: number, y: number, v: number) {
  circle(p, x, y, 19, "#0a092f");
  circle(p, x, y - 1, 17, gems[v]);
  circle(p, x, y, 14, "#3622712e");
  circle(p, x - 7, y - 11, 3, "#ffffffbb");
  text(p, ["", "♥", "✦", "●", "◆", "▲"][v], x, y + 1, 17, "#301548");
}
export function mountShooter(host: HTMLElement, saved: unknown, save: Save) {
  const h = 523,
    ui = frame(host, width, h, "Tap to aim a bubble. Shoot clusters of matching symbols.");
  const { pen: p, pad, status, board } = ui,
    stats = previous("shooter", saved);
  let s = resumeBubbles((saved as { bubbles?: unknown })?.bubbles);
  let angle = 0,
    started: number | null = null,
    done = false,
    aim = bubblePath(s, angle);
  function repaint(index?: number) {
    ocean(p, width, h);
    p.setLineDash([5, 6]);
    line(p, 0, 410, width, 410, "#ff67a4", 3);
    p.setLineDash([]);
    for (const [i, v] of s.grid.entries())
      if (v) {
        const { x, y } = center(s, i);
        jewel(p, x, y, v);
      }
    const x = width / 2;
    circle(p, x, launcher, 36, "#733fa5");
    circle(p, x, launcher, 32, "#211240");
    text(p, "NEXT", 54, 446, 16);
    jewel(p, 54, 480, s.next);
    text(p, "TIDE", 343, 446, 16);
    for (let i = 0; i < 5; i++) circle(p, 303 + i * 20, 476, 8, i < s.misses ? "#ff568a" : "#222148");
    line(p, x, launcher, x + Math.sin(angle) * 46, launcher - Math.cos(angle) * 46, "#140d28", 31);
    line(p, x, launcher, x + Math.sin(angle) * 46, launcher - Math.cos(angle) * 46, gems[s.current], 22);
    if (index === undefined) {
      for (let i = 12; i < aim.path.length; i += 4)
        circle(p, aim.path[i].x, aim.path[i].y, 3, gems[s.current]);
      const target = center(s, aim.index);
      circle(p, target.x, target.y, 18, gems[s.current] + "50");
      p.strokeStyle = "#fff";
      p.lineWidth = 2;
      p.stroke();
    }
    const point = aim.path[index ?? 0];
    jewel(p, point.x, point.y, s.current);
  }
  function update() {
    ui.user.textContent = s.score + " pts";
    ui.info.textContent = "Tide " + s.misses + "/5";
    ui.rival.textContent = "Best " + stats.best;
    shoot.textContent = done ? "Play again" : "Shoot";
    shotAim(angle);
  }
  function shotAim(v: number) {
    if (started !== null) return;
    angle = Math.max(-1.23, Math.min(1.23, v));
    aim = bubblePath(s, angle);
    repaint();
  }
  function checkpoint() {
    save({ ...stats, bubbles: done ? null : { ...s, grid: [...s.grid] } });
  }
  const left = button(pad, "↶", () => shotAim(angle - 0.04));
  left.setAttribute("aria-label", "Aim left");
  const shoot = button(
    pad,
    "Shoot",
    () => {
      if (done) {
        done = false;
        s = newBubbles();
        angle = 0;
        left.disabled = right.disabled = false;
        status.textContent = "Clear the lagoon";
        update();
        checkpoint();
        return;
      }
      started = performance.now();
      shoot.disabled = left.disabled = right.disabled = true;
    },
    true
  );
  const right = button(pad, "↷", () => shotAim(angle + 0.04));
  right.setAttribute("aria-label", "Aim right");
  function point(e: PointerEvent) {
    if (done || started !== null) return;
    const { x, y } = ui.point(e);
    shotAim(Math.atan2(x - width / 2, Math.max(1, launcher - y)));
  }
  board.onpointerdown = (e) => {
    board.setPointerCapture(e.pointerId);
    point(e);
  };
  board.onpointermove = (e) => {
    if (board.hasPointerCapture(e.pointerId)) point(e);
  };
  ui.help.textContent =
    "Tap or drag to aim. Match 3 symbols to pop them and drop loose bubbles. Five misses in a row raise the tide. Stay above the pink line.";
  status.textContent = "Clear the lagoon";
  update();
  ui.loop((now) => {
    if (started === null) return;
    const index = Math.max(0, Math.floor((now - started) / 5));
    if (index < aim.path.length) {
      repaint(index);
      return;
    }
    started = null;
    const { popped, result } = placeBubble(s, aim.index);
    done = !!result;
    if (done) {
      stats.played++;
      if (result === "win") stats.wins++;
    }
    stats.best = Math.max(s.score, stats.best);
    left.disabled = right.disabled = done;
    shoot.disabled = false;
    update();
    checkpoint();
    status.textContent = done
      ? s.score + " points"
      : popped
        ? popped + " popped!"
        : "No match · " + (5 - s.misses) + " until tide";
    if (done)
      banner(
        p,
        width,
        h,
        result === "win" ? "All clear!" : "High tide",
        stats.wins + " wins · " + stats.played + " runs"
      );
  });
  return ui.cleanup;
}
