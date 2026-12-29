import {
  available,
  dealTiles,
  freeTile,
  permutation,
  seq,
  shuffle,
  sudokuBoard,
  sudokuOrder,
  tiles,
  validIndex,
  validOrder
} from "./logic";
import { button, el, frame, integer, object, type Save } from "./ui";

export function sudoku(host: HTMLElement, saved: unknown, save: Save) {
  const s = object(saved);
  const order = (x: unknown) => (permutation(x, 9) && validOrder(x) ? x : sudokuOrder());
  const rows = order(s.rows),
    cols = order(s.cols),
    digits = permutation(s.digits, 9) ? s.digits : shuffle(seq(9));
  const { clues, solution } = sudokuBoard(rows, cols, digits);
  const input = s.cells;
  const cells = clues.map((v, i) => v || (Array.isArray(input) && validIndex(input[i], 10) ? input[i] : 0));
  let selected = cells.indexOf(0),
    checked = false;
  const { body, info } = frame(
    host,
    "Fill each row, column and outlined box with 1–9. Select a square, then tap a number or use the keyboard.",
    () => sudoku(host, null, save)
  );
  const grid = el("div", "", "q-sudoku"),
    pad = el("div", "", "q-pad"),
    actions = el("div", "", "q-row");
  const squares = cells.map((_, i) => {
    const cell = button("", () => {
      selected = i;
      paint();
    });
    cell.onkeydown = (e) => {
      if (/^[1-9]$/.test(e.key) || ["Delete", "Backspace"].includes(e.key)) {
        e.preventDefault();
        enter(Number(e.key) || 0);
      }
      const offset: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 9, ArrowUp: -9 };
      if (Object.hasOwn(offset, e.key)) {
        e.preventDefault();
        selected = (i + offset[e.key] + 81) % 81;
        squares[selected].focus();
        paint();
      }
    };
    cell.onfocus = () => {
      selected = i;
      paint();
    };
    grid.append(cell);
    return cell;
  });
  function enter(n: number) {
    if (selected < 0 || clues[selected] || won()) return;
    cells[selected] = n;
    checked = false;
    paint();
    save({ rows, cols, digits, cells });
  }
  const won = () => cells.every((n, i) => n === solution[i]);
  function paint() {
    const errors = cells.filter((n, i) => n && n !== solution[i]).length;
    info.textContent = won()
      ? "Solved!"
      : checked
        ? errors
          ? errors + " to correct"
          : "All correct so far"
        : cells.filter((n) => !n).length + " empty";
    squares.forEach((b, i) => {
      b.textContent = String(cells[i] || "");
      b.setAttribute(
        "aria-label",
        "Row " +
          (1 + Math.floor(i / 9)) +
          ", column " +
          (1 + (i % 9)) +
          ", " +
          (cells[i] || "empty") +
          (clues[i] ? ", fixed" : "")
      );
      b.className = [
        clues[i] ? "fixed" : "",
        i === selected ? "selected" : cells[i] && cells[i] === cells[selected] ? "same" : "",
        checked && cells[i] && cells[i] !== solution[i] ? "wrong" : ""
      ].join(" ");
    });
  }
  for (let i = 1; i <= 9; i++) pad.append(button(String(i), () => enter(i)));
  actions.append(
    button("Erase", () => enter(0)),
    button("Hint", () => {
      if (selected >= 0) enter(solution[selected]);
    }),
    button("Check", () => {
      checked = true;
      paint();
    })
  );
  body.append(grid, pad, actions);
  paint();
  save({ rows, cols, digits, cells });
}

const posters = ["afterhours", "sunset", "spotlight-0", "spotlight-1", "spotlight-2", "tic-tac-toe", "snake"];
export function jigsaw(host: HTMLElement, saved: unknown, save: Save) {
  const s = object(saved);
  const level = s.level === 4 || s.level === 5 ? s.level : 3;
  const image = validIndex(s.image, posters.length) ? s.image : Math.floor(Math.random() * posters.length);
  const n = level * level,
    order = permutation(s.order, n) ? s.order : shuffle(seq(n));
  let selected = -1,
    moves = integer(s.moves);
  const persist = () => save({ level, image, order, moves });
  const { body, info } = frame(
    host,
    "Tap two pieces to swap them. Match the original artwork in as few moves as possible.",
    () => jigsaw(host, { level, image: (image + 1) % posters.length }, save)
  );
  const grid = el("div", "", "q-jigsaw"),
    tools = el("div", "", "q-row"),
    preview = el("img");
  preview.src = "/" + posters[image] + ".webp";
  preview.alt = "Finished picture";
  preview.hidden = true;
  grid.style.gridTemplateColumns = "repeat(" + level + ",1fr)";
  const done = () => order.every((v, i) => v === i);
  const squares = order.map((_, i) => {
    const tile = button("", () => {
      if (done()) return;
      if (selected === i) selected = -1;
      else if (selected === -1) selected = i;
      else {
        [order[i], order[selected]] = [order[selected], order[i]];
        selected = -1;
        moves++;
        persist();
      }
      paint();
    });
    tile.style.backgroundImage = 'url("' + preview.src + '")';
    tile.style.backgroundSize = level * 100 + "% " + level * 100 + "%";
    grid.append(tile);
    return tile;
  });
  function paint() {
    info.textContent = (done() ? "Picture perfect! · " : "") + moves + " swaps";
    squares.forEach((b, i) => {
      const p = order[i];
      b.setAttribute("aria-label", "Piece " + (p + 1) + " at " + (i + 1));
      b.className = selected === i ? "selected" : "";
      b.style.backgroundPosition =
        ((p % level) * 100) / (level - 1) + "% " + (Math.floor(p / level) * 100) / (level - 1) + "%";
    });
    grid.classList.toggle("complete", done());
  }
  const toggle = button("Preview", () => {
    preview.hidden = !preview.hidden;
    grid.hidden = !preview.hidden;
    toggle.textContent = preview.hidden ? "Preview" : "Back";
  });
  tools.append(
    ...[3, 4, 5].map((l) =>
      button(l + "×" + l, () => jigsaw(host, { level: l, image }, save), l === level ? "selected" : "")
    ),
    toggle
  );
  body.append(grid, preview, tools);
  paint();
  persist();
}

const marks = ["🐝", "🌴", "🎮", "🍊", "💎", "🐈", "🐸", "🌊", "🍒", "🍋", "🚀", "🛼", "🍕", "🌙"];
export function mahjong(host: HTMLElement, saved: unknown, save: Save) {
  const s = object(saved);
  const initial = s.board;
  const board: number[] =
    Array.isArray(initial) &&
    initial.length === 56 &&
    initial.every((v) => v === -1 || validIndex(v, 14)) &&
    marks.every((_, n) => initial.filter((v) => v === n).length % 2 === 0)
      ? [...initial]
      : dealTiles().board;
  let selected = -1,
    hints: number[] = [],
    reshuffles = integer(s.reshuffles);
  const persist = () => save({ board, reshuffles });
  const { body, info } = frame(
    host,
    "Match identical tiles. A tile must have nothing on top and a free left or right edge. Shaded tiles are blocked.",
    () => mahjong(host, null, save)
  );
  const grid = el("div", "", "q-tiles"),
    tools = el("div", "", "q-row");
  const buttons = tiles.map(({ x, y, z }, i) => {
    const b = button("", () => {
      hints = [];
      if (selected === i) selected = -1;
      else if (selected !== -1 && board[selected] === board[i]) {
        board[selected] = board[i] = -1;
        selected = -1;
        persist();
      } else selected = i;
      paint();
    });
    b.style.left = x * 12.4 + z * 0.9 + "%";
    b.style.top = y * 16.2 + 2 - z * 2 + "%";
    b.style.zIndex = String(1 + z);
    grid.append(b);
    return b;
  });
  function pair() {
    const open = available(board);
    for (const i of open) {
      const j = open.find((k) => k !== i && board[i] === board[k]);
      if (j !== undefined) return [i, j];
    }
    return [];
  }
  function paint() {
    const left = board.filter((n) => n >= 0).length / 2;
    info.textContent = !left
      ? "Board cleared!"
      : !pair().length
        ? "No pairs · Shuffle"
        : left + " pairs left";
    buttons.forEach((b, i) => {
      b.hidden = board[i] < 0;
      b.disabled = !freeTile(i, board);
      b.textContent = marks[board[i]] || "";
      b.className = (i === selected || hints.includes(i) ? "selected " : "") + (tiles[i].z ? "upper" : "");
    });
    shuffleButton.disabled = !left;
    hint.disabled = !pair().length;
  }
  const shuffleButton = button("Shuffle", () => {
    const pool = shuffle(board.filter((v) => v >= 0));
    const open = available(board);
    if (open.length < 2) return;
    const target = pool.pop()!;
    pool.splice(pool.indexOf(target), 1);
    board.forEach((v, i) => {
      if (v >= 0) board[i] = open.slice(0, 2).includes(i) ? target : pool.pop()!;
    });
    selected = -1;
    hints = [];
    reshuffles++;
    persist();
    paint();
  });
  const hint = button("Find a pair", () => {
    selected = -1;
    hints = pair();
    paint();
  });
  tools.append(hint, shuffleButton);
  body.append(grid, tools);
  paint();
  persist();
}
