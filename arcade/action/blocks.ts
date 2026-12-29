import { skyline } from "./arenaUI";
import { button, element, frame, previous, type Pen } from "./ui";

// Stacks are serialized bottom first, one palette index per voxel.
const size = 9,
  limit = 7;
const swatches = [
  ["Mint", "#51f5df", "#27b1af", "#126b94"],
  ["Punch", "#ff7eba", "#e14596", "#96266b"],
  ["Sand", "#ffea71", "#fcad55", "#cd6e47"],
  ["Violet", "#c4a0ff", "#885adb", "#5b42a5"],
  ["Sky", "#65ceff", "#448ceb", "#3352a6"],
  ["Pearl", "#fff9fa", "#d6dcf4", "#8ea7ce"]
];
function empty() {
  return Array.from({ length: size * size }, () => [] as number[]);
}
function restore(saved: unknown) {
  const map = (saved as { towers?: number[][] })?.towers;
  if (
    !Array.isArray(map) ||
    map.length !== size ** 2 ||
    !map.every(
      (a) =>
        Array.isArray(a) &&
        a.length <= limit &&
        a.every((n) => Number.isInteger(n) && n >= 0 && n < swatches.length)
    )
  )
    return empty();
  return map.map((a) => [...a]);
}
function face(
  p: Pen,
  x: number,
  y: number,
  dx: number,
  dy: number,
  tx: number,
  ty: number,
  fill: string,
  stroke: string,
  active = false
) {
  p.beginPath();
  p.moveTo(x, y);
  p.lineTo(x + dx, y + dy);
  p.lineTo(x + dx + tx, y + dy + ty);
  p.lineTo(x + tx, y + ty);
  p.closePath();
  p.fillStyle = fill;
  p.fill();
  p.strokeStyle = stroke;
  p.lineWidth = active ? 3 : 1;
  p.stroke();
}
function index(x: number, y: number, rotation: number) {
  for (let i = 0; i < rotation; i++) [x, y] = [y, size - 1 - x];
  return x + y * size;
}
export function mountBlocks(host: HTMLElement, saved: unknown, save: (state: unknown) => void) {
  const ui = frame(host, 624, 456, "Block Party. Choose a color and tap a tile to stack a block.");
  const { pen: p, board, status, pad } = ui,
    stats = previous("blocks", saved);
  let towers = restore(saved),
    rotation = 0,
    color = 0,
    remove = false,
    cx = 4,
    cy = 4;
  const history: number[][][] = [];
  const palette = element("div", pad, "swatches");
  const tools = swatches.map(([name, hex], i) => {
    const option = button(palette, "", () => {
      color = i;
      remove = false;
      draw();
    });
    option.style.backgroundColor = hex;
    option.setAttribute("aria-label", name);
    option.title = name;
    return option;
  });
  const add = button(pad, "Stack", build, true);
  const erase = button(pad, "Eraser", () => {
    remove = !remove;
    draw();
  });
  const undo = button(pad, "Undo", () => {
    if (history.length) {
      towers = history.pop()!;
      draw();
      checkpoint();
    }
  });
  button(pad, "Rotate", () => {
    rotation = (rotation + 1) % 4;
    [cx, cy] = [size - 1 - cy, cx];
    draw();
  });
  button(pad, "Clear", () => {
    remember();
    towers = empty();
    draw();
    checkpoint();
  });
  const depth = Array.from({ length: size ** 2 }, (_, n) => ({ x: n % size, y: Math.floor(n / size) })).sort(
    (a, b) => a.x + a.y - b.x - b.y
  );
  function coords(x: number, y: number) {
    const column = towers[index(x, y, rotation)];
    return { tx: 312 + 32 * (x - y), ty: 175 + 15 * (x + y), column };
  }
  function draw() {
    skyline(p, 624, 456);
    for (const { x, y } of depth) {
      const { tx, ty, column } = coords(x, y);
      const focus = x === cx && y === cy;
      for (let z = 0; z <= column.length; z++) {
        const top = ty - z * 21;
        const ink = "#181239aa";
        const [, a, b, c] = z
          ? swatches[column[z - 1]]
          : ["", (x + y) % 2 ? "#443d76" : "#493b80", "#302458", "#201845"];
        face(p, tx - 32, top, 32, 15, 0, 21, b, ink);
        face(p, tx + 32, top, -32, 15, 0, 21, c, ink);
        const highlight = focus && z === column.length;
        face(p, tx, top - 15, -32, 15, 32, 15, a, highlight ? "#ffffff" : ink, highlight);
        if (highlight) {
          face(p, tx, top - 10, -21, 10, 21, 10, remove ? "#f33b6faa" : swatches[color][1] + "88", "#fff");
        }
      }
    }
    const column = towers[index(cx, cy, rotation)],
      count = towers.reduce((n, a) => n + a.length, 0);
    ui.user.textContent = count + " blocks";
    ui.info.textContent = "Height " + column.length + "/" + limit;
    stats.best = Math.max(stats.best, count);
    ui.rival.textContent = "Best " + stats.best;
    add.disabled = remove ? column.length === 0 : column.length === limit;
    add.textContent = remove ? "Remove" : "Stack";
    erase.setAttribute("aria-pressed", String(remove));
    tools.forEach((a, i) => a.setAttribute("aria-pressed", String(!remove && color === i)));
    undo.disabled = !history.length;
    status.textContent =
      (remove ? "Eraser" : swatches[color][0]) +
      " · Tile " +
      (cx + 1) +
      ", " +
      (cy + 1) +
      (add.disabled ? (remove ? " is empty" : " is full") : "");
  }
  function remember() {
    history.push(towers.map((a) => [...a]));
    if (history.length > 48) history.shift();
  }
  function checkpoint() {
    save({ ...stats, towers: towers.map((a) => [...a]) });
  }
  function build() {
    const a = towers[index(cx, cy, rotation)];
    if (remove ? !a.length : a.length === limit) {
      draw();
      return;
    }
    remember();
    if (remove) a.pop();
    else a.push(color);
    draw();
    checkpoint();
  }
  board.onpointerup = (e) => {
    const cursor = ui.point(e);
    for (let i = depth.length - 1; i >= 0; i--) {
      const { x, y } = depth[i],
        { tx, ty, column } = coords(x, y);
      const taper = Math.abs(tx - cursor.x) / 32;
      if (
        taper > 1 ||
        cursor.y < ty - 21 * column.length - 15 * (1 - taper) ||
        cursor.y > ty + 21 + 15 * (1 - taper)
      )
        continue;
      cx = x;
      cy = y;
      build();
      return;
    }
  };
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        e.preventDefault();
        build();
        return;
      }
      if (!e.key.startsWith("Arrow")) return;
      e.preventDefault();
      cx = Math.max(
        0,
        Math.min(size - 1, cx + Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft"))
      );
      cy = Math.max(0, Math.min(size - 1, cy + Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")));
      draw();
    },
    ui.opts
  );
  ui.help.textContent =
    "Pick a color and tap tiles to build, or move with the arrows and press Space. Rotate for hidden tiles. Eraser removes one block at a time.";
  draw();
  return ui.cleanup;
}
