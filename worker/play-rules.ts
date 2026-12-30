import {
  finish,
  geometry,
  maxPower,
  rack,
  shoot,
  step,
  tables,
  targets as legalBalls,
  type Round,
  type Table,
} from "../arcade/action/cue.ts";
import { bubblePath, newBubbles, placeBubble, type BubbleBoard } from "../arcade/action/puzzles.ts";
import { suit, face as cardName, rank, jack, suits as trumps, effective } from "../arcade/table/tricks.ts";
import { melds } from "../arcade/table/hand.ts";
import { dealTiles, freeTile, grade, sudokuBoard, sudokuOrder, words } from "../arcade/puzzles/logic.ts";
// Room-only rules. Clients submit a move key and version, never a position, roll, timer or score.
import { Chess, type Square } from "chess.js";
import { sow, winning } from "../arcade/table/board.ts";
import { legalRoutes } from "../arcade/table/draughts.ts";
import { area, stone } from "../arcade/table/go.ts";
import { diceScores } from "../arcade/table/dice.ts";
import { range, total } from "../arcade/table/engine.ts";
import type { Cell, GameKey, Panel } from "../shared/play.ts";

export interface Position {
  game: GameKey;
  table?: Round;
  replay?: Panel["replay"];
  bubble?: BubbleBoard;
  points: number[];
  board: number[];
  hands: number[][];
  stock: number[];
  dice: number[];
  fen: string;
  repetition: string[];
  ko: string;
  passed: boolean;
  turn: number;
  plies: number;
  dry: number;
  winner: number | null;
  note: string;
  start: number;
  prompt: string;
}
const pick = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const die = () => pick(6) + 1;
function shuffle(deck: number[]) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [deck[j], deck[i]] = [deck[i], deck[j]];
  }
  return deck;
}
const blanks = (size: number): number[] => Array(size).fill(0);
const squares = range(64).map((i) => ("abcdefgh"[i % 8] + (8 - (i >> 3))) as Square);
const suits = ["☀", "◆", "♣", "♥"];
const face = (i: number) => suits[Math.floor(i / 10)] + " " + (i % 10);
const tile = (n: number) => Math.floor(n / 10) + "│" + (n % 10);
const combos = [
  "Ones",
  "Twos",
  "Threes",
  "Fours",
  "Fives",
  "Sixes",
  "Choice",
  "Four-kind",
  "Full house",
  "Low run",
  "High run",
  "Yacht",
];
const values = "⚀⚁⚂⚃⚄⚅";
const prompts = [
  "Bongo sneaks past midnight",
  "Pixel pirates in paradise",
  "Palm trees on the boardwalk",
  "One more game before dawn",
  "Meet me in the neon arcade",
  "A tabby with a turbo button",
];
export const race = (game: GameKey) => game === "typing" || game === "turbo";
const banks = [
  "ARCADES ACE ACES ARC ARCS CAR CARS CASE CARE CARES CAD CARD CARDS DARE DARES DEAR DEARS EAR EARS RACED RACES RACE RAD RED SEA SAC SAD SCARE SCAR SCARED",
  "PLANETS ANT ANTS ATE EAT EATS TEA TEAS TAN TANS NET NETS PAN PANS PEN PENS PET PETS PLANT PLANTS PLANE PLAN PLANS SLAP SNAP LEAN LEAP TAPE PASTE LATE LANE",
  "ORANGES AGE AGES ARE ARSON EAR EARS EARN EARNS GAS GOES GONE GEAR GEARS NEAR NOSE ONE ONES ORGAN ORGANS ORANGE RANGE RANGES ROSE SEA SON SONG SOAR RAN OAR OARS",
  "ROCKETS ROCK ROCKS ROTE ROT ROTS ROSE SORE SET TOE TOES TOR TORE COST COT COTS CORK CORKS SORT SOCKET STORE STOKE ROCKET",
].map((str) =>
  str.split(" ").filter((w) => {
    let s = str.split(" ")[0];
    for (const c of w) {
      if (!s.includes(c)) return false;
      s = s.replace(c, "");
    }
    return true;
  }),
);
const sketches = [
  "sun",
  "moon",
  "fish",
  "tree",
  "heart",
  "boat",
  "house",
  "crown",
  "star",
  "cat",
  "smile",
  "flower",
];
export function startGame(game: GameKey, now = Date.now()): Position {
  const g: Position = {
    game,
    points: [0, 0],
    turn: 0,
    plies: 0,
    winner: null,
    board: [],
    hands: [[], []],
    stock: [],
    dice: [],
    fen: "",
    repetition: [],
    ko: "",
    passed: false,
    dry: 0,
    note: "",
    start: 0,
    prompt: "",
  };
  if ((tables as readonly string[]).includes(game)) g.table = rack(game as Table);
  switch (game) {
    case "spades":
    case "hearts":
    case "euchre":
    case "rummy": {
      const n = game === "euchre" ? 5 : game === "rummy" ? 10 : 13;
      g.stock = shuffle(range(52).filter((i) => game !== "euchre" || rank(i) >= 7));
      g.hands = range(2).map(() => g.stock.splice(0, n).sort((x, y) => x - y));
      if (game === "rummy") g.board = [g.stock.pop()!];
      if (game === "euchre") g.dice = [suit(g.stock.pop()!)];
      break;
    }
    case "pop":
      g.dry = pick(banks.length);
      g.prompt = shuffle(range(7))
        .map((i) => banks[g.dry][0][i])
        .join(" ");
      break;
    case "word":
      g.prompt = words[pick(words.length)];
      break;
    case "draw":
      g.board = blanks(64);
      g.stock = shuffle(range(sketches.length)).slice(0, 5);
      g.prompt = sketches[g.stock[pick(5)]];
      break;
    case "sudoku": {
      const grid = sudokuBoard(sudokuOrder(), sudokuOrder(), shuffle(range(9)));
      g.board = grid.clues;
      g.stock = grid.solution;
      break;
    }
    case "mahjong":
      g.board = dealTiles().board;
      break;
    case "jigsaw":
      do {
        g.board = shuffle(range(16));
      } while (g.board.some((v, i) => v === i));
      break;
    case "shooter":
      g.bubble = newBubbles();
      break;
    case "blocks":
      g.board = blanks(49);
      break;
    case "snake":
      g.hands = [
        [55, 56, 57],
        [25, 24, 23],
      ];
      g.stock = [40];
      break;
    case "blast":
      g.hands = [[0], [48]];
      g.board = range(49).map((i) =>
        ((i / 7) | 0) % 2 && (i % 7) % 2 ? 2 : [0, 1, 7, 47, 41, 48].includes(i) ? 0 : pick(3) === 0 ? 1 : 0,
      );
      break;
    case "brawl":
      g.points = [8, 8];
      g.stock = [3, 7];
      g.dice = [0, 0];
      break;
    case "breaker":
      g.board = range(81).map((i) => (i < 36 ? 1 : 0));
      break;
    case "tycoon":
      g.board = blanks(16);
      g.stock = [0, 0];
      g.points = [300, 300];
      break;

    case "tic-tac-toe":
      g.board = blanks(9);
      break;
    case "four":
      g.board = blanks(42);
      break;
    case "chess":
      g.fen = new Chess().fen();
      g.repetition = [g.fen.split(" ").slice(0, 4).join(" ")];
      break;
    case "checkers":
      g.board = range(64).map((i) => (!((i + (i >> 3)) % 2) ? 0 : i < 24 ? -1 : i >= 40 ? 1 : 0));
      break;
    case "mancala":
      g.board = range(14).map((i) => (i % 7 === 6 ? 0 : 4));
      break;
    case "go":
      g.board = blanks(49);
      break;
    case "yacht":
      g.hands = [Array(12).fill(-1), Array(12).fill(-1)];
      g.dice = range(5).map(die);
      g.board = blanks(5);
      break;
    case "dominoes":
    case "colors": {
      g.stock = shuffle(
        game === "colors" ? range(40) : range(7).flatMap((i) => range(i + 1).map((j) => 10 * i + j)),
      );
      g.hands = [g.stock.splice(0, 7), g.stock.splice(0, 7)];
      if (game === "colors") g.board.push(g.stock.pop()!);
      break;
    }
    case "ludo":
      g.hands = [
        [0, -1, -1, -1],
        [0, -1, -1, -1],
      ];
      g.dice = [die()];
      break;
    case "blobs": {
      const fleet = () =>
        shuffle([0, 1, 2, 3, 4, 5])
          .slice(0, 3)
          .flatMap((row) => {
            const origin = row * 6 + pick(4);
            return [origin, origin + 1, origin + 2];
          });
      g.hands = [fleet(), fleet()];
      g.board = blanks(72);
      break;
    }
    case "typing":
    case "turbo":
      g.start = now + (game === "typing" ? 3000 : 3500 + pick(3000));
      g.turn = -1;
      g.prompt = game === "typing" ? prompts[pick(prompts.length)] : "";
      break;
  }
  return g;
}
function end(g: Position, diff: number) {
  g.winner = diff > 0 ? 0 : diff < 0 ? 1 : -1;
}
function icon(text: string, tint = 0, hint?: string): Cell {
  return { text, tint, hint };
}
const track = [5, 6, 17, 28, 39, 51, 52, 53, 54];
const lap = range(4).flatMap((t) =>
  track.map((i) => {
    for (let k = 0; k < t; k++) i = (i % 11) * 11 + 10 - ((i / 11) | 0);
    return i;
  }),
);
const spot = (p: number, d: number) =>
  d === 40 ? 60 : d < 36 ? lap[(d + (p ? 1 : 19)) % 36] : 60 + (40 - d) * (p ? -11 : 11);

// Generate legal actions from server state for both rendering and command validation.
// Hidden decks and opposing hands are never serialized into a client view.
function project(g: Position, seat: number) {
  const panels: Panel[] = [];
  const commands = new Map<string, () => void>();
  const a = g.board,
    p = g.turn,
    b = 1 - p,
    canMove = seat === p && g.winner === null;
  function command(key: string, fn: () => void) {
    if (!canMove) return;
    commands.set(key, fn);
    return key;
  }
  function button(text: string, key: string, fn: () => void, tint = 0): Cell {
    return { text, move: command(key, fn), tint };
  }
  function add(cells: Cell[], cols: number, title?: string, shape?: Panel["shape"]) {
    panels.push({ cells, cols, title, shape });
  }
  function play() {
    g.plies++;
    g.turn = b;
    g.note = "";
  }
  function targets(grid: Cell[], from: number, to: number, label: string, key: string, fn: () => void) {
    if (!canMove) return;
    (grid[from].choices ??= []).push({ to, label, move: command(key, fn)! });
  }
  const points = () => "Aqua " + g.points[0] + " · Pink " + g.points[1];
  function tally() {
    end(g, g.points[0] - g.points[1]);
  }
  const stepCells = (i: number, n: number) =>
    [i - 1, i + 1, i - n, i + n].filter((j) => j >= 0 && j < n * n && Math.abs((i % n) - (j % n)) <= 1);
  switch (g.game) {
    case "spades":
    case "hearts":
    case "euchre": {
      const euchre = g.game === "euchre",
        hearts = g.game === "hearts",
        spades = g.game === "spades";
      const trump = euchre ? g.dice[0] : hearts ? -1 : 3;
      const kind = (c: number) => (euchre ? effective(c, trump) : suit(c));
      const power = (c: number) =>
        euchre && c === jack(trump)
          ? 40
          : euchre && c === jack(3 - trump)
            ? 39
            : rank(c) + (kind(c) === trump ? 26 : kind(c) === kind(a[0]) ? 13 : 0);
      const h = g.hands[p];
      const legal = h.filter((c) => !a.length || kind(c) === kind(a[0]));
      const bid = spades && g.dice.length < 2;
      if (seat >= 0)
        add(
          g.hands[seat].map((c) => icon(cardName(c), seat + 1)),
          5,
          "Your hand",
        );
      if (bid && canMove)
        add(
          range(13).map((n) =>
            button(String(n + 1), "bid-" + n, () => {
              g.dice.push(n + 1);
              play();
            }),
          ),
          5,
          "Choose a trick bid",
        );
      if (!bid) {
        const info = spades
          ? " · Bids " + g.dice.join(" / ")
          : hearts
            ? " · Penalties"
            : " · Trump " + trumps[trump];
        add(
          a.length
            ? [icon(cardName(a[0]), b + 1)]
            : [icon(g.winner === null ? "Lead a card" : "Hand complete")],
          1,
          points() + info,
        );
        if (canMove)
          add(
            (legal.length ? legal : h).map((c) =>
              button(
                cardName(c),
                "card-" + c,
                () => {
                  h.splice(h.indexOf(c), 1);
                  play();
                  if (!a.length) {
                    a.push(c);
                    return;
                  }
                  const winningSeat = power(c) > power(a[0]) ? p : b;
                  g.points[winningSeat] += hearts
                    ? total([a[0], c].map((x) => (x === 49 ? 13 : suit(x) === 2 ? 1 : 0)))
                    : 1;
                  g.turn = winningSeat;
                  g.note =
                    cardName(a[0]) +
                    " / " +
                    cardName(c) +
                    " · " +
                    (winningSeat ? "Pink" : "Aqua") +
                    " takes the trick";
                  a.length = 0;
                  if (!h.length) {
                    if (spades)
                      g.points = g.points.map((w, i) =>
                        w >= g.dice[i] ? g.dice[i] * 10 + w - g.dice[i] : -10 * g.dice[i],
                      );
                    end(g, (hearts ? -1 : 1) * (g.points[0] - g.points[1]));
                  }
                },
                p + 1,
              ),
            ),
            Math.min(5, (legal.length ? legal : h).length),
            "Legal plays",
          );
      }
      break;
    }
    case "rummy": {
      const h = g.hands[p],
        top = a.at(-1);
      add(
        [icon(top !== undefined ? cardName(top) : "–"), icon(g.stock.length + " cards")],
        2,
        "Discard and draw piles",
      );
      if (seat >= 0) {
        const hand = g.hands[seat],
          m = melds(hand)();
        add(
          hand.map((c, i) => icon(cardName(c), m.mask & (1 << i) ? 3 : seat + 1)),
          5,
          "Your hand · " + m.points + " deadwood · Gold melds",
        );
      }
      if (!canMove) break;
      if (h.length === 10) {
        const draw = (deck: number[], visible: boolean) => {
          const c = deck.pop()!;
          h.push(c);
          g.dry = visible ? c : -1;
        };
        add(
          [
            button("Draw stock", "draw", () => draw(g.stock, false)),
            button("Take " + cardName(top!), "take", () => draw(a, true)),
          ],
          2,
        );
      } else {
        const toss = (c: number, knock: boolean) => {
          a.push(c);
          h.splice(h.indexOf(c), 1);
          play();
          const own = melds(h)().points;
          if (knock || g.stock.length <= 2 || g.plies >= 100) {
            const other = melds(g.hands[b])().points;
            g.winner = own === other && !knock ? -1 : own < other ? p : b;
            g.note = "Deadwood · " + g.hands.map((x) => melds(x)().points).join(" / ");
          }
        };
        const opts = h.filter((c) => c !== g.dry);
        const calc = melds(h);
        add(
          opts.map((c) => button(cardName(c), "discard-" + c, () => toss(c, false))),
          5,
          "Discard one",
        );
        const knock = opts.filter((c) => calc(c).points <= 10);
        if (knock.length)
          add(
            knock.map((c) => button(cardName(c), "knock-" + c, () => toss(c, true), 3)),
            Math.min(5, knock.length),
            "Discard and knock",
          );
      }
      break;
    }
    case "tycoon": {
      const cost = (i: number) => 50 + 10 * i;
      const wealth = (n: number) =>
        g.points[n] + total(a.map((v, i) => (v % 2 === (n ? 0 : 1) && v ? cost(i) * (v > 2 ? 2 : 1) : 0)));
      const loc = g.stock[p];
      add(
        a.map((v, i) =>
          icon(
            (g.stock[0] === i ? "A " : "") +
              (g.stock[1] === i ? "P " : "") +
              (i ? "$" + cost(i) : "GO") +
              (v > 2 ? " ★" : ""),
            v > 2 ? v - 2 : v,
          ),
        ),
        4,
        points() + " · Turn " + (g.plies + 1) + "/48",
      );
      const finishTurn = () => {
        play();
        g.dry = 0;
        if (g.points.some((v) => v < 0)) g.winner = b;
        else if (g.plies >= 48) {
          end(g, wealth(0) - wealth(1));
          g.note = "Assets and cash · " + wealth(0) + " / " + wealth(1);
        }
      };
      if (canMove && !g.dry)
        add(
          [
            button("Roll", "roll", () => {
              const n = die(),
                next = (loc + n) % 16;
              if (next < loc) g.points[p] += 80;
              g.stock[p] = next;
              if (a[next] === 1 + b || a[next] === 3 + b) {
                const fee = cost(next) * (a[next] > 2 ? 0.6 : 0.3);
                g.points[b] += fee;
                g.points[p] -= fee;
                finishTurn();
                g.note = "Rent paid · $" + fee;
              } else if (next && a[next] < 3 && cost(next) <= g.points[p]) {
                g.dry = n;
                g.note = "Rolled " + n + " · Lot " + next;
              } else {
                finishTurn();
                g.note = "Rolled " + n;
              }
            }),
          ],
          1,
        );
      if (canMove && g.dry)
        add(
          [
            button((a[loc] ? "Upgrade" : "Buy") + " $" + cost(loc), "buy", () => {
              g.points[p] -= cost(loc);
              a[loc] = a[loc] ? 3 + p : 1 + p;
              finishTurn();
            }),
            button("Pass", "pass", finishTurn),
          ],
          2,
        );
      break;
    }
    case "pop": {
      add(
        g.prompt.split("").map((c) => icon(c)),
        7,
        points(),
        "letters",
      );
      if (g.repetition.length)
        add(
          g.repetition.map((w) => icon(w)),
          3,
          "Found",
        );
      if (canMove)
        add(
          [
            button("Pass", "pass", () => {
              play();
              if (g.passed) tally();
              g.passed = true;
            }),
          ],
          1,
        );
      break;
    }
    case "word": {
      const hints: Cell[] = g.repetition
        .slice(-6)
        .flatMap((w) => grade(w, g.prompt).map((v, i) => icon(w[i], v === "hit" ? 1 : v === "near" ? 3 : 0)));
      add(
        hints,
        5,
        g.winner === null ? "Aqua = exact · Gold = misplaced" : "The word was " + g.prompt,
        "word",
      );
      if (canMove)
        add(
          [
            button("Use a clue · skip turn", "clue", () => {
              const shown = g.prompt.slice(0, Math.min(4, ++g.dry));
              play();
              g.note = "Starts with " + shown;
              if (g.plies >= 20) g.winner = -1;
            }),
          ],
          1,
        );
      break;
    }
    case "draw": {
      const prompt =
        seat === 0 ? "Sketch a " + g.prompt + " · " + (30 - g.plies) + " marks left" : "Guess the sketch";
      add(
        a.map((v, i) =>
          canMove && p === 0
            ? button(
                v ? "■" : "",
                "mark-" + i,
                () => {
                  a[i] = 1 - v;
                  if (++g.plies === 30) g.turn = 1;
                },
                v ? 1 : 0,
              )
            : icon(v ? "■" : "", 1),
        ),
        8,
        prompt,
        "squares",
      );
      if (p === 0 && canMove && a.includes(1)) add([button("Ready to guess", "reveal", play)], 1);
      if (p === 1 && canMove)
        add(
          g.stock.map((i) =>
            button(sketches[i], "guess-" + i, () => {
              g.winner = sketches[i] === g.prompt ? 1 : 0;
              g.note = (g.winner === 1 ? "Correct!" : "Try again next time.") + " The word was " + g.prompt;
            }),
          ),
          3,
        );
      break;
    }
    case "sudoku": {
      add(
        a.map((v, i) =>
          v
            ? icon(String(v), (Math.floor(i / 27) + Math.floor((i % 9) / 3)) % 2 ? 3 : 0)
            : button(
                i === g.dry && g.passed ? "?" : "·",
                "select-" + i,
                () => {
                  g.dry = i;
                  g.passed = true;
                },
                p + 1,
              ),
        ),
        9,
        points() + " · " + g.plies + "/20",
        "squares",
      );
      if (g.passed && canMove)
        add(
          range(9).map((i) =>
            button(String(i + 1), "digit-" + i, () => {
              const hit = g.stock[g.dry] === i + 1;
              if (hit) a[g.dry] = i + 1;
              g.points[p] += hit ? 1 : -1;
              g.passed = false;
              play();
              g.note = hit ? "Correct · +1" : "Miss · −1";
              if (g.plies === 20) tally();
            }),
          ),
          5,
          "Choose digit",
        );
      break;
    }
    case "jigsaw": {
      add(
        a.map((v, i) =>
          v === i
            ? { ...icon(String(v + 1)), hot: true }
            : button(String(v + 1), "swap-" + i, () => {
                const j = a[i];
                [a[i], a[j]] = [a[j], a[i]];
                g.points[p] += a[i] === i ? 2 : 1;
                play();
                if (a.every((n, k) => n === k)) tally();
              }),
        ),
        4,
        points() + " · Pick a tile to send it home",
        "squares",
      );
      break;
    }
    case "mahjong": {
      const free = () => range(56).filter((i) => freeTile(i, a));
      const pairs = () =>
        free().flatMap((i) =>
          free()
            .filter((j) => j > i && a[i] === a[j])
            .map((j) => [i, j]),
        );
      const grid = a.map((v, i) =>
        icon(v < 0 ? "" : String.fromCharCode(65 + v), i >= 48 ? 3 : freeTile(i, a) ? 1 : 0),
      );
      for (const [i, j] of pairs())
        for (const [x, y] of [
          [i, j],
          [j, i],
        ]) {
          targets(grid, x, y, String(y + 1), "pair-" + x + "-" + y, () => {
            a[i] = a[j] = -1;
            g.points[p]++;
            play();
            if (!pairs().length) tally();
          });
        }
      add(grid, 8, points() + " · Bottom row shows the upper layer", "squares");
      break;
    }
    case "shooter": {
      const s = g.bubble!,
        symbol = ["", "●", "◆", "▲", "✿", "★"];
      const grid = s.grid.map((c) => icon(symbol[c], (c % 3) + 1));
      if (canMove)
        for (let i = -20; i <= 20; i++) {
          const { index } = bubblePath(s, i / 16);
          if (index < 0) continue;
          grid[index] = button(
            "⊕",
            "fire-" + index,
            () => {
              const old = s.score;
              const result = placeBubble(s, index);
              g.points[p] += s.score - old;
              play();
              g.note = "Popped " + result.popped;
              if (result.result === "loss") g.winner = b;
              else if (result.result === "win" || g.plies >= 20) tally();
            },
            3,
          );
        }
      add(grid, 10, points() + " · Fire " + symbol[s.current] + " · Next " + symbol[s.next], "squares");
      break;
    }
    case "blocks": {
      add(
        a.map((v, i) =>
          v || (i < 42 && !a[i + 7])
            ? icon(v ? "▣" : "", v)
            : button(
                "+",
                "build-" + i,
                () => {
                  a[i] = p + 1;
                  g.points[p] += total(stepCells(i, 7).map((j) => (a[j] === p + 1 ? 2 : a[j] ? 1 : 0)));
                  play();
                  if (g.plies >= 48) tally();
                },
                3,
              ),
        ),
        7,
        points(),
        "squares",
      );
      break;
    }
    case "snake": {
      const free = (n: number) => stepCells(g.hands[n][0], 9).filter((i) => !g.hands.flat().includes(i));
      add(
        range(81).map((i) => {
          const owner = g.hands.findIndex((h) => h.includes(i));
          if (owner >= 0) return icon(g.hands[owner][0] === i ? "◉" : "●", owner + 1);
          if (!free(p).includes(i)) return icon(g.stock[0] === i ? "✦" : "", 3);
          return button(
            g.stock[0] === i ? "✦" : "+",
            "slither-" + i,
            () => {
              g.hands[p].unshift(i);
              if (i === g.stock[0]) {
                g.points[p]++;
                g.stock = shuffle(range(81).filter((j) => !g.hands.flat().includes(j))).slice(0, 1);
              } else g.hands[p].pop();
              play();
              if (g.points[p] === 5 || !free(b).length) g.winner = p;
              else if (g.plies === 160) tally();
            },
            3,
          );
        }),
        9,
        points(),
        "squares",
      );
      break;
    }
    case "blast": {
      const pos = g.hands.map((h) => h[0]);
      function advance(i: number, bomb = false) {
        if (bomb) {
          g.stock.push(i);
          g.dice.push(4);
        }
        g.hands[p][0] = i;
        play();
        const danger = new Set<number>();
        for (let n = g.stock.length - 1; n >= 0; n--) {
          if (--g.dice[n]) continue;
          const center = g.stock.splice(n, 1)[0];
          g.dice.splice(n, 1);
          danger.add(center);
          for (const delta of [1, -1, 7, -7]) {
            let prev = center;
            for (let d = 1; d <= 3; d++) {
              const next = prev + delta;
              if (!stepCells(prev, 7).includes(next) || a[next] === 2) break;
              danger.add(next);
              if (a[next] === 1) {
                a[next] = 0;
                break;
              }
              prev = next;
            }
          }
        }
        if (danger.size) g.note = "Boom!";
        const hit = g.hands.map((h) => danger.has(h[0]));
        if (hit[0] || hit[1]) g.winner = hit[0] && hit[1] ? -1 : hit[0] ? 1 : 0;
        else if (g.plies >= 100) g.winner = -1;
      }
      const opts = stepCells(pos[p], 7);
      add(
        a.map((tile, i) => {
          const bomb = g.stock.indexOf(i),
            owner = pos.indexOf(i);
          if (bomb >= 0) return icon("✹" + g.dice[bomb], owner >= 0 ? owner + 1 : 3);
          if (owner >= 0) return icon(owner ? "P" : "A", owner + 1);
          if (opts.includes(i) && !tile) return button("+", "step-" + i, () => advance(i), 3);
          return icon(tile === 2 ? "▦" : tile ? "□" : "");
        }),
        7,
        "Crates □ · Walls ▦ · Fuse ✹",
        "squares",
      );
      if (canMove)
        add(
          [
            button("Wait", "wait", () => advance(pos[p])),
            ...(!g.stock.includes(pos[p])
              ? [button("Drop bomb", "bomb", () => advance(pos[p], true), 3)]
              : []),
          ],
          2,
        );
      break;
    }
    case "brawl": {
      const loc = g.stock,
        delta = loc[b] > loc[p] ? 1 : -1;
      add(
        range(11).map((i) => icon(loc[0] === i ? "A" : loc[1] === i ? "P" : "_", loc.indexOf(i) + 1)),
        11,
        points() + " · Energy " + g.dice.join(" / "),
      );
      const opts: Cell[] = [];
      if (canMove) {
        for (const step of [-2, -1, 1, 2]) {
          const to = loc[p] + step;
          if (to === loc[b] || to < 0 || to >= 11) continue;
          opts.push(
            button((step < 0 ? "← " : "→ ") + Math.abs(step), "step-" + step, () => {
              loc[p] = to;
              g.dice[p] = Math.min(3, g.dice[p] + 1);
              play();
            }),
          );
        }
        const attack = (strong: boolean) => {
          g.points[b] -= strong ? 3 : 2;
          loc[b] += delta * (strong ? 2 : 1);
          if (strong) g.dice[p] = 0;
          play();
          if (g.points[b] <= 0 || loc[b] < 0 || loc[b] >= 11) g.winner = p;
        };
        if (Math.abs(loc[p] - loc[b]) === 1) opts.push(button("Jab", "jab", () => attack(false)));
        if (g.dice[p] === 3) opts.push(button("Burst", "burst", () => attack(true), 3));
        add(opts, Math.min(3, opts.length), "Move to charge");
      }
      break;
    }
    case "breaker": {
      add(
        a.map((v, i) => icon(v ? "▬" : i === 76 ? "▰" : "", v ? (i % 3) + 1 : 3)),
        9,
        points() + " · " + g.plies + "/12",
        "squares",
      );
      if (canMove)
        add(
          range(9).map((n) =>
            button((n - 4) * 15 + "°", "smash-" + n, () => {
              let x = 4,
                y = 8,
                dx = Math.sin(((n - 4) * Math.PI) / 12) * 0.25,
                dy = -Math.cos(((n - 4) * Math.PI) / 12) * 0.25,
                hit = 0;
              for (let t = 0; t < 300 && y < 8.5; t++) {
                x += dx;
                y += dy;
                if (x < -0.49 || x > 8.49) {
                  dx *= -1;
                  x += dx;
                }
                if (y < -0.49) {
                  dy *= -1;
                  y += dy;
                }
                const i = Math.round(y) * 9 + Math.round(x);
                if (a[i]) {
                  a[i] = 0;
                  dy *= -1;
                  hit++;
                }
              }
              play();
              g.points[p] += hit;
              g.note = "Broke " + hit + " bricks";
              if (g.plies >= 12 || !a.includes(1)) tally();
            }),
          ),
          5,
          "Fire from center",
        );
      break;
    }

    case "tic-tac-toe":
    case "four": {
      const four = g.game === "four",
        n = four ? 7 : 3;
      const lines = [
        [0, 1, 2],
        [3, 4, 5],
        [6, 7, 8],
        [0, 3, 6],
        [1, 4, 7],
        [2, 5, 8],
        [0, 4, 8],
        [2, 4, 6],
      ];
      const win = () =>
        four ? winning(a) : lines.find((row) => a[row[0]] && row.every((i) => a[i] === a[row[0]]));
      const row = win();
      add(
        a.map((v, i) => {
          const col = i % n;
          const dest = four
            ? range(6)
                .reverse()
                .map((r) => r * 7 + col)
                .find((j) => !a[j])
            : v
              ? undefined
              : i;
          const piece: Cell = {
            text: v ? (four ? "●" : v === 1 ? "✕" : "◯") : four && i < 7 && dest !== undefined ? "↓" : "",
            tint: v,
            hot: row?.includes(i),
            hint: four ? "Drop in column " + (col + 1) : "Square " + (i + 1),
          };
          if (dest !== undefined)
            piece.move = command("place-" + (four ? col : i), () => {
              a[dest] = p + 1;
              play();
              if (win()) g.winner = p;
              else if (!a.includes(0)) g.winner = -1;
            });
          return piece;
        }),
        n,
        four ? "Choose a column" : "Choose a square",
        "squares",
      );
      break;
    }
    case "mancala": {
      for (const team of [1, 0]) {
        const order = team ? [12, 11, 10, 9, 8, 7] : range(6);
        add(
          order.map((i) =>
            team !== p || !a[i]
              ? icon(String(a[i]), team + 1)
              : button(
                  String(a[i]),
                  "sow-" + i,
                  () => {
                    const r = sow(a, i, p);
                    g.board = r.next;
                    play();
                    if (r.finished) end(g, r.next[6] - r.next[13]);
                    else if (r.again) g.turn = p;
                    g.note = r.capture
                      ? "Captured " + r.capture + " gems."
                      : r.again && !r.finished
                        ? "One more turn!"
                        : "";
                  },
                  team + 1,
                ),
          ),
          6,
          (team ? "Pink ←" : "Aqua →") + " · " + a[team ? 13 : 6] + " banked",
        );
      }
      break;
    }
    case "go": {
      const [, x, y] = area(a);
      function put(i: number, r?: ReturnType<typeof stone>) {
        g.ko = r ? a.join("") : "";
        if (r) g.board = r.next;
        play();
        if ((i < 0 && g.passed) || g.plies >= 72) {
          const [, first, second] = area(g.board);
          end(g, first - second);
          g.note = "Final area · " + first + " / " + second;
        } else if (i < 0) g.note = "Rival passed.";
        g.passed = i < 0;
      }
      add(
        a.map((v, i) => {
          const r = canMove && stone(a, i, p + 1, g.ko);
          return r ? button("·", "stone-" + i, () => put(i, r)) : icon(v ? "●" : "", v);
        }),
        7,
        "Area · " + x + " / " + y + " · Move " + g.plies + "/72",
        "squares",
      );
      if (canMove) add([button(g.passed ? "Pass & score" : "Pass", "pass", () => put(-1))], 1);
      break;
    }
    case "checkers": {
      const grid = a.map((v, i) =>
        icon(v ? (Math.abs(v) === 2 ? "♚" : "●") : "", v > 0 ? 1 : v < 0 ? 2 : 0, squares[i]),
      );
      const sign = p ? -1 : 1;
      const paths = legalRoutes(a, sign, 0);
      paths.forEach((m, index) =>
        targets(
          grid,
          m.from,
          m.path.at(-1)!,
          m.path.map((i) => squares[i]).join(" → "),
          "jump-" + index,
          () => {
            g.dry = Math.abs(a[m.from]) === 1 || m.takes.length ? 0 : g.dry + 1;
            a[m.from] = 0;
            m.takes.forEach((i) => (a[i] = 0));
            a[m.path.at(-1)!] = sign * (m.king ? 2 : 1);
            play();
            g.note = squares[m.from] + " → " + m.path.map((i) => squares[i]).join(" → ");
            if (!legalRoutes(a, -sign, 0).length) g.winner = p;
            else if (g.dry >= 60 || g.plies >= 300) g.winner = -1;
          },
        ),
      );
      add(grid, 8, paths[0]?.takes.length ? "Jump required · Select a piece" : "Select a checker", "squares");
      break;
    }
    case "chess": {
      const game = new Chess(g.fen);
      const grid = game
        .board()
        .flat()
        .map((q, i) =>
          icon(
            q ? "♙♘♗♖♕♔"["pnbrqk".indexOf(q.type)] : "",
            q ? (q.color === "w" ? 1 : 2) : 0,
            squares[i] + (q ? " " + q.type : ""),
          ),
        );
      if (canMove)
        for (const m of game.moves({ verbose: true }))
          targets(grid, squares.indexOf(m.from), squares.indexOf(m.to), m.san, m.lan, () => {
            game.move(m.san);
            g.fen = game.fen();
            play();
            g.note = m.san;
            const key = g.fen.split(" ").slice(0, 4).join(" ");
            g.repetition.push(key);
            if (game.isCheckmate()) g.winner = p;
            else if (game.isDraw() || g.plies >= 500 || g.repetition.filter((k) => k === key).length >= 3)
              g.winner = -1;
          });
      add(grid, 8, (game.inCheck() ? "Check! · " : "") + "Aqua is white · Pink is black", "squares");
      break;
    }
    case "yacht": {
      const scores = diceScores(g.dice);
      const pts = g.hands.map((hand) => total(hand.filter((v) => v > 0)));
      add(
        g.dice.map((n, i) =>
          g.dry >= 2
            ? icon(values[n - 1])
            : button(
                values[n - 1],
                "keep-" + i,
                () => {
                  a[i] = 1 - a[i];
                },
                a[i] ? 3 : 0,
              ),
        ),
        5,
        "Aqua " + pts[0] + " · Pink " + pts[1] + " · Gold dice held",
        "dice",
      );
      if (canMove && g.dry < 2 && a.includes(0))
        add(
          [
            button("Reroll · " + (2 - g.dry) + " left", "roll", () => {
              g.dice = g.dice.map((v, i) => (a[i] ? v : die()));
              g.dry++;
            }),
          ],
          1,
        );
      add(
        combos.map((name, i) => {
          const x = g.hands[0][i],
            y = g.hands[1][i],
            txt = name + "\n" + (x === -1 ? "–" : x) + " / " + (y === -1 ? "–" : y);
          return g.hands[p][i] === -1 && canMove
            ? button(
                txt + "\n+" + scores[i],
                "bank-" + i,
                () => {
                  g.hands[p][i] = scores[i];
                  play();
                  g.note = name + " · +" + scores[i];
                  g.dry = 0;
                  g.board = blanks(5);
                  if (g.plies === 24) end(g, total(g.hands[0]) - total(g.hands[1]));
                  else g.dice = range(5).map(die);
                },
                p + 1,
              )
            : icon(txt);
        }),
        3,
        "Scorecard · Aqua / Pink",
      );
      break;
    }
    case "dominoes":
    case "colors": {
      const cards = g.game === "colors",
        hand = g.hands[p],
        left = Math.floor(a[0] / 10),
        right = a.at(-1)! % 10;
      const deck = g.stock;
      const glyph = cards ? face : tile;
      const visible = cards ? a.slice(-1) : a;
      if (a.length)
        add(
          visible.map((v) => icon(glyph(v), 3)),
          cards ? 1 : Math.min(5, a.length),
          cards ? "Match suit or number" : "Open ends · " + left + " and " + right,
        );
      add(
        g.hands.map((h, n) => icon((n ? "Pink" : "Aqua") + " · " + h.length, n + 1)),
        2,
        deck.length + " left to draw",
      );
      const moves: Cell[] = [];
      function lay(i: number, prepend: boolean) {
        const v = hand[i],
          x = Math.floor(v / 10),
          y = v % 10;
        moves.push(
          button(
            (prepend ? "← " : "") + glyph(v) + (prepend || cards ? "" : " →"),
            (prepend ? "left-" : "right-") + i,
            () => {
              hand.splice(i, 1);
              play();
              g.passed = false;
              if (cards) {
                a[0] = v;
              } else if (prepend) a.unshift(y === left ? v : y * 10 + x);
              else a.push(a.length && x !== right ? y * 10 + x : v);
              if (!hand.length) g.winner = p;
            },
            p + 1,
          ),
        );
      }
      if (seat >= 0)
        add(
          g.hands[seat].map((v) => icon(glyph(v), seat + 1)),
          Math.min(5, Math.max(1, g.hands[seat].length)),
          "Your hand",
        );
      if (canMove) {
        hand.forEach((v, i) => {
          const x = Math.floor(v / 10),
            y = v % 10;
          if (!cards && a.length && (x === left || y === left)) lay(i, true);
          if (!a.length || y === right || (cards ? x === left : x === right)) lay(i, false);
        });
        if (!moves.length)
          moves.push(
            button(deck.length ? "Draw one" : "Pass", "draw", () => {
              if (deck.length) {
                hand.push(deck.pop()!);
                g.passed = false;
                if (cards) play();
                return;
              }
              if (g.passed) {
                const val = (hand: number[]) =>
                  cards ? hand.length : total(hand.map((v) => Math.floor(v / 10) + (v % 10)));
                end(g, val(g.hands[1]) - val(g.hands[0]));
              }
              g.passed = true;
              play();
            }),
          );
        add(moves, Math.min(4, moves.length), "Play a legal tile");
      }
      break;
    }
    case "blobs": {
      const own = seat < 0 ? 0 : seat;
      for (const team of [1 - own, own]) {
        let hit = 0;
        const grid = range(36).map((i) => {
          const at = 36 * team + i,
            v = a[at];
          if (v === 2) hit++;
          const safe = team === seat || g.winner !== null;
          if (team !== p && !v && canMove)
            return button("·", "fire-" + i, () => {
              a[at] = g.hands[team].includes(i) ? 2 : 1;
              play();
              if (a[at] === 2 && hit === 8) g.winner = p;
              g.note = (a[at] === 2 ? "Hit" : "Miss") + " at " + "ABCDEF"[i % 6] + (Math.floor(i / 6) + 1);
            });
          return icon(
            v === 2 ? "✹" : v === 1 ? "×" : safe && g.hands[team].includes(i) ? "◆" : "",
            v === 2 ? 3 : team + 1,
          );
        });
        add(
          grid,
          6,
          (seat === team ? "Your" : team ? "Pink" : "Aqua") + " fleet · " + (9 - hit) + " left",
          "squares",
        );
      }
      break;
    }
    case "ludo": {
      const n = g.dice[0],
        grid = range(121).map((i) =>
          icon(lap.includes(i) ? (lap.indexOf(i) % 9 === 1 ? "▦" : "·") : i === 60 ? "★" : ""),
        );
      const moves: Cell[] = [];
      for (const team of [0, 1])
        g.hands[team].forEach((d, i) => {
          const label = (team ? "WXYZ" : "ABCD")[i];
          if (d >= 0 && d < 40) {
            const at = spot(team, d);
            grid[at] = icon((grid[at].tint ? grid[at].text : "") + label, team + 1);
          }
          const to = d < 0 ? 0 : d + n;
          if (team !== p || to > 40 || (d < 0 && n !== 6)) return;
          moves.push(
            button(
              label + " → " + (to === 40 ? "Home" : to === 0 ? "Start" : to),
              "run-" + i,
              () => {
                g.hands[p][i] = to;
                play();
                if (n === 6) g.turn = p;
                const at = spot(p, to);
                if (to < 36 && lap.indexOf(at) % 9 !== 1)
                  g.hands[b] = g.hands[b].map((x) => (x >= 0 && x < 36 && spot(b, x) === at ? -1 : x));
                if (g.hands[p].every((k) => k === 40)) g.winner = p;
                g.dice = [die()];
              },
              p + 1,
            ),
          );
        });
      add(grid, 11, "Home · " + g.hands.map((h) => h.filter((d) => d === 40).length).join(" / "), "track");
      if (!moves.length)
        moves.push(
          button("No move · pass", "pass", () => {
            play();
            g.dice = [die()];
            if (n === 6) g.turn = p;
          }),
        );
      add(moves, Math.min(moves.length, 3), "Rolled " + n + " · " + (p ? "Pink" : "Aqua"));
      break;
    }
    case "typing":
    case "turbo":
      break;
  }
  return { panels, commands };
}
export function boardView(g: Position, seat: number) {
  if (g.table) return [{ table: g.table, replay: g.replay, cols: 1, cells: [] }];
  if (g.game === "typing")
    return [{ title: "Type the exact phrase", cols: 1, shape: "letters" as const, cells: [icon(g.prompt)] }];
  return project(g, seat).panels;
}
export function move(g: Position, seat: number, key: string, now = Date.now()): boolean {
  if ((seat !== 0 && seat !== 1) || g.winner !== null) return false;
  if (race(g.game)) {
    if (g.game === "typing") {
      if (now < g.start || key !== g.prompt) return false;
      g.winner = seat;
    } else {
      if (key !== "tap") return false;
      g.winner = now < g.start ? 1 - seat : seat;
    }
    g.plies++;
    g.note = now < g.start ? "False start!" : ((now - g.start) / 1000).toFixed(3) + " seconds at the server";
    return true;
  }
  if (g.turn !== seat) return false;
  if (g.table) {
    const m = /^shot-([0-9]{1,4})-([0-9]{1,3})$/.exec(key);
    if (!m || Number(m[1]) >= 3600 || Number(m[2]) < 1 || Number(m[2]) > 100) return false;
    const t = g.table,
      legal = legalBalls(t),
      geo = geometry(t);
    g.replay = {
      rack: structuredClone(t),
      angle: (Number(m[1]) * Math.PI) / 1800,
      power: (maxPower(t.mode) * Number(m[2])) / 100,
    };
    const shot = shoot(t, g.replay);
    while (!step(t, shot, geo)) {}
    g.note = finish(t, shot, legal) || "Shot " + t.shots;
    g.turn = t.turn;
    g.plies++;
    if (t.result) g.winner = t.result === "win" ? 0 : t.result === "loss" ? 1 : -1;
    else if (g.plies >= 200) end(g, t.points[0] - t.points[1]);
    return true;
  }
  if ((g.game === "word" || g.game === "pop") && /^[A-Z]{3,7}$/.test(key) && !g.repetition.includes(key)) {
    if (g.game === "word") {
      if (key.length !== 5) return false;
      if (key === g.prompt) g.winner = seat;
    } else {
      if (!banks[g.dry].includes(key)) return false;
      g.points[seat] += key.length;
      g.passed = false;
      if (g.repetition.length + 1 === banks[g.dry].length) end(g, g.points[0] - g.points[1]);
    }
    g.repetition.push(key);
    g.turn = 1 - g.turn;
    g.plies++;
    if (g.plies >= 20 && g.game === "word" && g.winner === null) g.winner = -1;
    return true;
  }
  const run = project(g, seat).commands.get(key);
  if (!run) return false;
  run();
  if (g.winner === null && g.plies >= 600) g.winner = -1;
  return true;
}
