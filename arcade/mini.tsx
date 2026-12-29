import { createSignal, For, onSettled } from "solid-js";
import "./mini.css";

const width = 360;
const height = 280;
const directions = ["Left", "Up", "Right", "Down"] as const;
type Direction = (typeof directions)[number];
type Phase = "ready" | "running" | "paused" | "lost" | "won";
type Pen = CanvasRenderingContext2D;
type Point = { x: number; y: number };

function box(pen: Pen, color: string, x: number, y: number, w: number, h: number, radius = 0) {
  pen.fillStyle = color;
  pen.beginPath();
  pen.roundRect(x, y, w, h, radius);
  pen.fill();
}

function snackAttack(addPoint: () => void) {
  const size = 20;
  const columns = width / size;
  const rows = height / size;
  const body = [5, 4, 3, 2].map((x) => ({ x, y: 7 }));
  const turns: Direction[] = [];
  const vectors = { Left: [-1, 0], Up: [0, -1], Right: [1, 0], Down: [0, 1] };
  let direction: Direction = "Right";
  let fruit = { x: 12, y: 7 };
  let timer = 0;

  function steer(next?: Direction) {
    if (!next) return;
    const last = turns.at(-1) ?? direction;
    // Buffer quick corners, only allowing turns between different axes.
    if (turns.length < 2 && Math.abs(vectors[last][0]) !== Math.abs(vectors[next][0])) {
      turns.push(next);
    }
  }

  function step(dt: number) {
    timer += dt;
    const interval = Math.max(85, 205 - (body.length - 4) * 6);
    if (timer < interval) return "idle";
    timer -= interval;
    direction = turns.shift() ?? direction;
    const [dx, dy] = vectors[direction];
    const x = body[0].x + dx;
    const y = body[0].y + dy;
    const eating = x === fruit.x && y === fruit.y;
    if (x < 0 || x >= columns || y < 0 || y >= rows) return "lost";
    const occupied = body.some((p, i) => (eating || i < body.length - 1) && p.x === x && p.y === y);
    if (occupied) return "lost";
    body.unshift({ x, y });
    if (!eating) {
      body.pop();
      return;
    }
    addPoint();
    const used = new Set(body.map((p) => p.y * columns + p.x));
    const free = Array.from({ length: columns * rows }, (_, i) => i).filter((i) => !used.has(i));
    if (!free.length) return "won";
    const index = free[Math.floor(Math.random() * free.length)];
    fruit = { x: index % columns, y: Math.floor(index / columns) };
  }

  function paint(pen: Pen) {
    for (let y = 0; y < rows; y++) {
      for (let x = y % 2; x < columns; x += 2) pen.fillRect(x * size, y * size, size, size);
    }
    const fx = fruit.x * size,
      fy = fruit.y * size;
    box(pen, "#8fff73", fx + 9, fy, 8, 5, 2);
    box(pen, "#ff3984", fx + 1, fy + 5, 18, 15, 6);
    box(pen, "#fff8bd", fx + 5, fy + 7, 4, 4, 1);
    body.forEach(({ x, y }, i) => {
      box(pen, i % 2 ? "#7fea34" : "#c3ff33", x * size + 1, y * size + 1, 18, 18, 5);
      box(pen, "#e7ffa3", x * size + 4, y * size + 3, 7, 2);
    });
    pen.save();
    pen.translate(body[0].x * size + 10, body[0].y * size + 10);
    pen.rotate(((directions.indexOf(direction) - 2) * Math.PI) / 2);
    box(pen, "#ff3a87", 8, -1, 6, 2);
    pen.fillRect(13, -3, 2, 2);
    pen.fillRect(13, 1, 2, 2);
    for (const y of [-5, 5]) {
      box(pen, "#fff", -1, y - 4, 8, 8, 4);
      box(pen, "#160d30", 2, y - 2, 4, 4);
    }
    pen.restore();
  }
  return { step, paint, steer };
}

function brickBlitz(addPoint: () => void, loseLife: () => void) {
  const colors = ["#ff4ca1", "#ffe13b", "#56ebff", "#ad82ff"];
  const aliens = colors.flatMap((color, row) =>
    Array.from({ length: 8 }, (_, i) => ({ x: 10 + i * 43, y: 16 + row * 23, color }))
  );
  const edge = 40,
    paddleY = height - 24,
    radius = 6;
  let paddle = width / 2,
    x = paddle,
    y = paddleY - radius;
  let vx = 0.13,
    vy = -0.18;
  let lives = 3,
    delay = 0;
  let held: Direction | undefined;
  const clamp = (n: number) => Math.max(edge, Math.min(width - edge, n));

  function steer(direction?: Direction, target?: number) {
    held = direction;
    if (target !== undefined) paddle = clamp(target);
    else if (held) paddle = clamp(paddle + (held === "Left" ? -16 : 16));
  }

  // Subdivide long frames so even a fast ball can't skip a thin brick.
  function step(dt: number) {
    while (dt > 0) {
      const t = Math.min(dt, 6);
      dt -= t;
      if (held) paddle = clamp(paddle + (held === "Left" ? -1 : 1) * t * 0.42);
      if (delay > 0) {
        delay -= t;
        x = paddle;
        continue;
      }
      const previousY = y;
      x += vx * t;
      y += vy * t;
      if (x <= radius || x >= width - radius) {
        vx *= -1;
        x = Math.max(radius, Math.min(width - radius, x));
      }
      if (y <= radius) vy = Math.abs(vy);
      if (previousY + radius <= paddleY && y + radius >= paddleY && Math.abs(x - paddle) <= edge + radius) {
        const offset = (x - paddle) / (edge + radius);
        vx = Math.abs(offset) < 0.1 ? Math.sign(vx) * 0.03 : 0.21 * offset;
        vy = -Math.sqrt(0.25 ** 2 - vx ** 2);
        y = paddleY - radius;
      }
      if (y > height + radius) {
        loseLife();
        if (--lives === 0) return "lost";
        x = paddle;
        y = paddleY - radius;
        vx = lives % 2 ? 0.12 : -0.12;
        vy = -0.18;
        delay = 700;
      }
      const hit = aliens.findIndex(
        (a) => x + radius > a.x && x - radius < a.x + 39 && y + radius > a.y && y - radius < a.y + 18
      );
      if (hit < 0) continue;
      const [alien] = aliens.splice(hit, 1);
      if (previousY + radius <= alien.y || previousY - radius >= alien.y + 18) vy *= -1;
      else vx *= -1;
      addPoint();
      if (!aliens.length) return "won";
    }
  }

  function paint(pen: Pen) {
    for (let i = 0; i < 72; i++) {
      pen.fillStyle = i % 5 === 0 ? "#b091fd" : "#522e94";
      pen.fillRect((i * 97) % width, (i * i * 11) % height, 2, 2);
    }
    for (const a of aliens) {
      box(pen, a.color, a.x, a.y + 3, 39, 15, 3);
      pen.fillRect(a.x + 8, a.y, 5, 4);
      pen.fillRect(a.x + 26, a.y, 5, 4);
      pen.fillStyle = "#251640";
      pen.fillRect(a.x + 8, a.y + 8, 5, 5);
      pen.fillRect(a.x + 26, a.y + 8, 5, 5);
    }
    box(pen, "#ad82ff", paddle - edge, paddleY, edge * 2, 12, 5);
    box(pen, "#91f8ff", paddle - edge, paddleY, edge * 2, 5, 3);
    box(pen, "#ff65bb", paddle - 11, paddleY, 22, 12, 2);
    box(pen, "#fff577", x - radius, y - radius, radius * 2, radius * 2, radius);
  }

  return { step, paint, steer };
}

import { checkpoint, record } from "./account";
export function MiniGame(props: { kind: "snake" | "breaker" }) {
  const snake = props.kind === "snake";
  const arrows = snake ? directions : (["Left", "Right"] as const);
  const [score, setScore] = createSignal(0);
  const [lives, setLives] = createSignal(3);
  const [phase, setPhase] = createSignal<Phase>("ready");
  const labels = {
    ready: "Start",
    running: "Pause",
    paused: "Resume",
    lost: "Play again",
    won: "Play again"
  };
  const messages = { ready: "Ready?", running: "", paused: "Paused", lost: "Game over", won: "You win!" };
  const addPoint = () => {
    const next = score() + 10;
    setScore(next);
    if (next > record(props.kind)) checkpoint(props.kind, next);
  };
  const newGame = () => (snake ? snackAttack(addPoint) : brickBlitz(addPoint, () => setLives((n) => n - 1)));
  let game = newGame();
  let canvas!: HTMLCanvasElement;
  let lastTime = 0,
    frame = 0;
  let swipe: Point | undefined;

  function paint() {
    const pen = canvas.getContext("2d")!;
    pen.setTransform(2, 0, 0, 2, 0, 0);
    box(pen, "#1b0f38", 0, 0, width, height);
    pen.fillStyle = "#291a51";
    game.paint(pen);
  }

  function tick(time: number) {
    const result = game.step(Math.max(0, Math.min(50, time - lastTime)));
    lastTime = time;
    if (result !== "idle") paint();
    if (result === "won" || result === "lost") setPhase(result);
    else frame = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(frame);
    swipe = undefined;
    if (!snake) game.steer(undefined);
  }

  function pause() {
    if (phase() !== "running") return;
    stop();
    setPhase("paused");
  }

  function toggle() {
    if (phase() === "running") return pause();
    if (phase() !== "paused") {
      game = newGame();
      setScore(0);
      setLives(3);
      paint();
    }
    setPhase("running");
    lastTime = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function key(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const code = event.key.toLowerCase();
    if (
      code === "p" &&
      event.type === "keydown" &&
      !event.repeat &&
      ["running", "paused"].includes(phase())
    ) {
      toggle();
      return;
    }
    const dir = directions.find((d, i) => event.key === "Arrow" + d || code === "wasd"[i]);
    if (!dir || phase() !== "running" || (!snake && (dir === "Up" || dir === "Down"))) return;
    event.preventDefault();
    if (event.type === "keyup") {
      if (!snake) game.steer(undefined);
    } else if (!event.repeat) game.steer(dir);
  }

  function move(event: PointerEvent) {
    if (!swipe || phase() !== "running") return;
    if (!snake) {
      const rect = canvas.getBoundingClientRect();
      game.steer(undefined, (width * (event.clientX - rect.left)) / rect.width);
      return;
    }
    const dx = event.clientX - swipe.x,
      dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
    game.steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "Right" : "Left") : dy > 0 ? "Down" : "Up");
    swipe = { x: event.clientX, y: event.clientY };
  }

  onSettled(() => {
    paint();
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", pause);
    return () => {
      stop();
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", pause);
    };
  });

  return (
    <div class="ngg-mini">
      <div class="ngg-mini-meter">
        <span>
          Score {score()} · Best {record(props.kind)}
        </span>
        <strong role="status">{messages[phase()]}</strong>
        {!snake && <span>Lives {lives()}</span>}
      </div>
      <canvas
        ref={canvas}
        width={width * 2}
        height={height * 2}
        aria-label={snake ? "Snake and fruit" : "Paddle and alien bricks"}
        onPointerDown={(e) => {
          canvas.setPointerCapture(e.pointerId);
          swipe = { x: e.clientX, y: e.clientY };
          move(e);
        }}
        onPointerMove={move}
        onLostPointerCapture={() => (swipe = undefined)}
      />
      <div class="ngg-mini-hint">
        {snake ? "Grab fruit. Dodge walls and your tail." : "Bounce the ball to clear all the aliens."}
        <br />
        {snake ? "Swipe" : "Drag"} or use the arrow keys.
      </div>
      <div class="ngg-mini-pad">
        <For each={arrows}>
          {(dir) => (
            <button
              type="button"
              disabled={phase() !== "running"}
              aria-label={"Move " + dir.toLowerCase()}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                game.steer(dir);
              }}
              onLostPointerCapture={() => {
                if (!snake) game.steer(undefined);
              }}
              onClick={(e) => {
                if (e.detail) return;
                game.steer(dir);
                if (!snake) game.steer(undefined);
              }}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                style={{ transform: `rotate(${directions.indexOf(dir) * 90}deg)` }}
              >
                <path d="M2 12 12 2v6h10v8H12v6Z" fill="currentColor" />
              </svg>
            </button>
          )}
        </For>
      </div>
      <button class="ngg-mini-action" type="button" onClick={toggle}>
        {labels[phase()]}
      </button>
    </div>
  );
}
