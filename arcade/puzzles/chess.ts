import { Chess, SQUARES, type Square, type Move, type PieceSymbol } from "chess.js";
import "./chess.css";

const names = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" };
const figures = { p: "♟︎", r: "♜︎", n: "♞︎", b: "♝︎", q: "♛︎", k: "♚︎" };
const values = { p: 100, r: 500, n: 320, b: 330, q: 900, k: 0 };
const limit = 800;

type Data = { v: 1; id: "chess"; moves: string[]; played: number; wins: number; score: number };
const empty = (): Data => ({ v: 1, id: "chess", moves: [], played: 0, wins: 0, score: 0 });
function recover(saved: unknown) {
  const data = saved as Data | null;
  const fresh = () => ({ game: new Chess(), data: empty(), log: [] as Move[] });
  if (
    data?.v !== 1 ||
    data.id !== "chess" ||
    !Array.isArray(data.moves) ||
    data.moves.length > limit ||
    !Number.isInteger(data.wins) ||
    !Number.isInteger(data.played) ||
    data.wins < 0 ||
    data.wins > data.played ||
    data.played > 1e7
  )
    return fresh();
  const game = new Chess(),
    log: Move[] = [];
  try {
    for (const lan of data.moves) {
      if (typeof lan !== "string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(lan) || game.isGameOver())
        return fresh();
      const move = game.move({ from: lan.slice(0, 2), to: lan.slice(2, 4), promotion: lan[4] });
      if (move.lan !== lan) return fresh();
      log.push(move);
    }
  } catch {
    return fresh();
  }
  return {
    game,
    data: { ...empty(), moves: data.moves.slice(), played: data.played, wins: data.wins, score: data.wins },
    log
  };
}

// Nova weighs material, unprotected landing squares, development and forcing moves.
function reply(game: Chess) {
  const options = game.moves({ verbose: true });
  let high = -Infinity,
    best = options[0];
  for (const move of options) {
    if (move.san.endsWith("#")) return move;
    let value = Math.random() * 18;
    if (move.captured) value += values[move.captured];
    if (move.promotion) value += values[move.promotion] - 100;
    if (move.san.endsWith("+")) value += 28;
    if (move.isKingsideCastle() || move.isQueensideCastle()) value += 45;
    if ((move.piece === "n" || move.piece === "b") && move.from[1] === "8") value += 15;
    if ("cdef".includes(move.to[0]) && "456".includes(move.to[1])) value += 17;
    if (game.isAttacked(move.from, "w") && !game.isAttacked(move.from, "b"))
      value += values[move.piece] * 0.65;
    game.move(move);
    if (game.isAttacked(move.to, "w")) {
      const defended = game.isAttacked(move.to, "b");
      const cheapest = Math.min(...game.attackers(move.to, "w").map((sq) => values[game.get(sq)!.type]));
      value -= Math.max(0, values[move.promotion ?? move.piece] - (defended ? cheapest * 0.85 : 0));
    }
    game.undo();
    if (value > high) {
      best = move;
      high = value;
    }
  }
  return best;
}

function element<T extends keyof HTMLElementTagNameMap>(tag: T, cls: string, text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}

export function chess(host: HTMLElement, saved: unknown, save: (state: unknown) => void): () => void {
  let { game, data, log } = recover(saved);
  const root = element("div", "ng-chess");
  const status = element("div", "ch-turn");
  status.setAttribute("role", "status");
  const top = element("div", "ch-top");
  const summary = element("div", "ch-summary");
  const restart = element("button", "ch-restart", "Restart");
  top.append(summary, restart);
  const grid = element("div", "ch-grid");
  grid.setAttribute("role", "group");
  grid.setAttribute(
    "aria-label",
    "Chessboard. Use arrow keys to navigate and Enter to select. Escape clears selection."
  );
  const upgrades = element("div", "ch-promote");
  const record = element("div", "ch-log");
  const help = element("details", "ch-help");
  help.append(
    element("summary", "", "Controls"),
    element(
      "div",
      "",
      "Tap a piece, then a highlighted square. Or use arrows, Enter to select and Escape to cancel. You play white (aqua). Choose a promotion when a pawn reaches the last rank. Draw at 800 half-moves."
    )
  );
  root.append(top, status, upgrades, grid, record, help);
  host.replaceChildren(root);
  let focus: Square = "e2",
    selected: Square | undefined;
  let promotion: Move[] = [];
  let timer: number | undefined;
  const ended = () => game.isGameOver() || data.moves.length >= limit;
  const persist = () => save({ ...data, moves: [...data.moves] });
  const squares = SQUARES.map((sq, i) => {
    const button = element("button", "");
    button.onclick = () => select(sq);
    button.onkeydown = (e) => {
      const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 8, ArrowUp: -8 };
      if (e.key === "Escape" && selected) {
        e.preventDefault();
        clear();
        return;
      }
      if (!Object.hasOwn(steps, e.key)) return;
      e.preventDefault();
      const next = i + steps[e.key];
      if (!squares[next] || Math.abs((next % 8) - (i % 8)) > 1) return;
      button.tabIndex = -1;
      focus = SQUARES[next];
      squares[next].tabIndex = 0;
      squares[next].focus();
    };
    grid.append(button);
    return button;
  });

  function clear() {
    selected = undefined;
    promotion = [];
    render();
    squares[SQUARES.indexOf(focus)].focus({ preventScroll: true });
  }
  function make(m: Move) {
    const move = game.move(m);
    log.push(move);
    data.moves.push(move.lan);
    if (ended()) {
      data.played++;
      if (game.isCheckmate() && game.turn() === "b") data.wins++;
      data.score = data.wins;
    }
    persist();
    selected = undefined;
    promotion = [];
    render();
    if (game.turn() === "b" && !ended()) schedule();
  }
  function schedule() {
    timer = window.setTimeout(() => {
      timer = undefined;
      make(reply(game));
    }, 350);
  }
  function select(sq: Square) {
    if (ended() || game.turn() === "b" || promotion.length) return;
    focus = sq;
    const destinations = selected
      ? game.moves({ square: selected, verbose: true }).filter((m) => m.to === sq)
      : [];
    if (destinations.length === 1) {
      make(destinations[0]);
      return;
    }
    if (destinations.length) {
      promotion = destinations;
      render();
      upgrades.querySelector("button")?.focus({ preventScroll: true });
      return;
    }
    selected = selected !== sq && game.get(sq)?.color === "w" ? sq : undefined;
    render();
  }
  function render() {
    const finished = ended(),
      waiting = game.turn() === "b";
    const last = log[log.length - 1];
    const options = selected ? game.moves({ square: selected, verbose: true }) : [];
    summary.textContent = "You · Aqua / Nova · Pink · " + data.wins + " wins";
    restart.textContent = finished ? "Play again" : "Restart";
    status.textContent = game.isCheckmate()
      ? waiting
        ? "Checkmate! You win"
        : "Checkmate · Nova wins"
      : game.isStalemate()
        ? "Draw · Stalemate"
        : game.isThreefoldRepetition()
          ? "Draw · Repetition"
          : game.isInsufficientMaterial()
            ? "Draw · Insufficient material"
            : game.isDrawByFiftyMoves()
              ? "Draw · 50 moves"
              : finished
                ? "Draw · Move limit"
                : waiting
                  ? "Nova is thinking…"
                  : promotion.length
                    ? "Promote your pawn"
                    : selected
                      ? selected + " · " + (options.length ? "Choose a target" : "No legal moves")
                      : game.isCheck()
                        ? "Check! Protect your king"
                        : "Your turn";
    upgrades.replaceChildren();
    for (const option of promotion) {
      const type = option.promotion as PieceSymbol;
      const button = element("button", "", figures[type] + " " + names[type]);
      button.onclick = () => {
        make(option);
        squares[SQUARES.indexOf(focus)].focus({ preventScroll: true });
      };
      upgrades.append(button);
    }
    if (promotion.length) {
      const back = element("button", "", "Cancel");
      back.onclick = clear;
      upgrades.append(back);
    }
    upgrades.onkeydown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        clear();
      }
    };
    squares.forEach((button, i) => {
      const sq = SQUARES[i],
        piece = game.get(sq),
        target = options.some((m) => m.to === sq);
      const label = piece ? (piece.color === "w" ? "white " : "black ") + names[piece.type] : "empty";
      const check = piece?.type === "k" && piece.color === game.turn() && game.isCheck();
      button.setAttribute(
        "aria-label",
        sq + ", " + label + (target ? ", legal target" : "") + (check ? ", in check" : "")
      );
      button.setAttribute("aria-pressed", String(sq === selected));
      button.tabIndex = focus === sq ? 0 : -1;
      button.className =
        "ch-cell " +
        game.squareColor(sq) +
        (piece ? " ch-" + piece.color : "") +
        (last && (last.from === sq || last.to === sq) ? " ch-last" : "") +
        (target ? (piece ? " ch-capture" : " ch-target") : "") +
        (sq === selected ? " ch-selected" : "") +
        (check ? " ch-check" : "");
      button.textContent = piece ? figures[piece.type] : "";
      if (i % 8 === 0) button.append(element("span", "ch-rank", sq[1]));
      if (i >= 56) button.append(element("span", "ch-file", sq[0]));
    });
    record.textContent = log.length
      ? log
          .slice(-8)
          .map((m) => (m.color === "w" ? m.before.split(" ")[5] + ". " : "") + m.san)
          .join("  ")
      : "White moves first";
  }
  restart.onclick = () => {
    window.clearTimeout(timer);
    game = new Chess();
    data.moves = [];
    log = [];
    focus = "e2";
    selected = undefined;
    promotion = [];
    persist();
    render();
  };
  render();
  if (game.turn() === "b" && !ended()) schedule();
  return () => {
    window.clearTimeout(timer);
    root.remove();
  };
}
