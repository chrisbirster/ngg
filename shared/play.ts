import type { Round } from "../arcade/action/cue.ts";
export const onlineGames = {
  eight: {
    name: "Sunset 8-Ball",
    tips: "Aqua plays solids, pink plays stripes. Sink your group and then the 8. An early 8 or scratch while potting it loses.",
  },
  nine: { name: "Neon 9-Ball", tips: "Strike the lowest numbered ball first. A legal combo on the 9 wins." },
  ten: { name: "Turbo 10-Ball", tips: "Hit the lowest ball first. Clear 1–9 before sinking the 10." },
  snooker: {
    name: "South Beach Snooker",
    tips: "Pocket a red then a color, finishing yellow to black. Fouls award your rival four points.",
  },
  carom: {
    name: "Cushion Club",
    tips: "Hit both target balls with the cue ball in one shot. Score three points to win.",
  },
  carrom: {
    name: "Carrom Cove",
    tips: "Aqua plays ivory, pink plays black. Clear four coins. Crown earns another turn. Scratch returns a coin.",
  },
  golf: {
    name: "Flamingo Putt",
    tips: "Putt three holes with a limit of six strokes each. Bank off bumpers and use a soft shot near the pin. Lowest total wins.",
  },
  hearts: {
    name: "Heartbreak",
    tips: "Two-seat hearts. Follow suit whenever possible. High card wins the trick. Avoid hearts (1 penalty each) and the queen of spades (13). Lowest total after 13 tricks wins.",
  },
  spades: {
    name: "Sky Spades",
    tips: "Two-seat spades. Each player bids on 13 cards before play. Follow suit, spades trump. Make a bid for 10 per trick bid plus one per extra or lose 10 per trick bid.",
  },
  euchre: {
    name: "Beach Euchre",
    tips: "A two-seat hand of five tricks. The turned card sets trump. The jack of trump and the same-color jack are highest. Follow suit. Win three tricks.",
  },
  rummy: {
    name: "Palm Rummy",
    tips: "Draw a card then discard. Make sets or same-suit runs of three or more to lower your deadwood. Knock at ten points or less. Lower deadwood wins. The defender wins ties.",
  },
  tycoon: {
    name: "Boardwalk Boss",
    tips: "Roll around the board for 24 turns each. Buy vacant lots and upgrade yours to double rent. Pass GO for $80. Bankruptcy ends early. Highest total of cash plus assets wins.",
  },
  pop: {
    name: "Bubble Shuffle",
    tips: "Take turns finding three-letter or longer words from the rack. Each letter scores one. No repeats. Two passes or exhausting the word list ends the round.",
  },
  word: {
    name: "Five Alive",
    tips: "Take turns guessing the same mystery word. Aqua means exact, gold means misplaced. Use five letters. The first correct guess wins.",
  },
  sudoku: {
    name: "Sudoku Shores",
    tips: "Pick an empty square, then its digit. Each correct entry scores a point. A wrong answer costs a point. Play ten turns each. No repeats in any row, column or marked box.",
  },
  mahjong: {
    name: "Moonlit Tiles",
    tips: "Tap two matching exposed tiles to win a point. A tile must have one side open. Gold tiles sit above the middle of the board. Most pairs wins when no match remains.",
  },
  jigsaw: {
    name: "Jigsaw Jam",
    tips: "Rebuild Bongo’s picture. Tap a piece to swap it into its numbered position, counting from left to right. Correct pieces lock and earn a point.",
  },
  draw: {
    name: "Sketch Signals",
    tips: "Friends-only drawing practice. Aqua has up to 30 pixels to sketch a secret word. Pass the picture to pink to guess. No ranking.",
  },
  shooter: {
    name: "Laser Lagoon",
    tips: "Take turns firing bubbles. Choose a highlighted landing spot to bank a shot along its path. Pop matching groups of three. Highest score after 20 shots wins. Avoid the floor.",
  },
  blocks: {
    name: "Block Party",
    tips: "A shared building challenge. Place a block anywhere above solid ground. Earn two per edge touching your color and one per edge touching a rival. Fill the skyline to win on points.",
  },
  snake: {
    name: "Snack Attack",
    tips: "Move one square each turn. Eat the apple to grow. Trap your opponent or collect five apples.",
  },
  blast: {
    name: "Bongo Blast",
    tips: "Move one square or drop a bomb on your spot. Its four-way blast travels three squares after three more actions, destroying crates. Dodge the blast and catch your rival.",
  },
  brawl: {
    name: "Boardwalk Brawl",
    tips: "A turn-based duel. Move or leap to control distance. Jab up close or spend three energy on a ranged burst. Knock your rival off the platform or take all their health.",
  },
  breaker: {
    name: "Brick Blitz",
    tips: "Choose a launch angle. The ball ricochets until it returns to the paddle. Smash the most bricks in 12 launches.",
  },
  four: { name: "Four Glow", tips: "Tap a column. Get four discs in any straight line." },
  chess: {
    name: "Midnight Chess",
    tips: "White starts. Pick a piece, then a destination. Choose a promotion when offered. Standard chess includes castling, en passant and draws.",
  },
  checkers: {
    name: "Disco Draughts",
    tips: "American checkers. Pick a piece, then its diagonal destination. Complete every compulsory jump. Crown by reaching the far rank.",
  },
  "tic-tac-toe": { name: "Tic-Tac-Toe", tips: "Place three of your marks in a row to win." },
  mancala: {
    name: "Gem Cove",
    tips: "Choose a pit in your row. Sow counterclockwise. Finish in your bank for another turn or in an empty pit to capture the opposite gems. Most gems wins.",
  },
  go: {
    name: "Go After Dark",
    tips: "Surround groups to capture. Two passes or 72 moves score by area. Pink gets half a point for moving second. No suicide or simple ko.",
  },
  yacht: {
    name: "Yacht Club",
    tips: "Keep any dice and reroll the others up to twice. Bank one score each turn. Highest total after twelve turns wins.",
  },
  dominoes: {
    name: "Bone Yard",
    tips: "Match either open end. Draw when you cannot play. Empty your hand first or hold fewer pips if both players are stuck.",
  },
  colors: {
    name: "Neon Switch",
    tips: "Match the number or suit. Draw one and pass if stuck. First empty hand wins. If the stock runs out and both pass, fewest cards wins.",
  },
  ludo: {
    name: "Lagoon Dash",
    tips: "Race four runners home. Six launches a runner and earns another roll. Land on a rival to send them back, except at striped gates every nine spaces. Exact finish required.",
  },
  blobs: {
    name: "Jelly Joust",
    tips: "Each player has three hidden fleets of three cells. Fire once per turn. Hit all nine enemy cells to win.",
  },
  typing: {
    name: "Key Rush",
    tips: "Type the same phrase from memory or sight when the clock starts. First exact entry wins. Practice match, no ranking.",
  },
  turbo: {
    name: "Turbo Tap",
    tips: "Both players race to tap after the signal. A false start loses the round. Practice match, no ranking.",
  },
} as const;
export type GameKey = keyof typeof onlineGames;
export function onlineGame(id: unknown): id is GameKey {
  return typeof id === "string" && Object.hasOwn(onlineGames, id);
}
export const phrases = [
  "Good luck!",
  "Nice move!",
  "Thinking…",
  "That was close!",
  "Be right back",
  "Good game!",
  "Rematch?",
  "🐾",
];
export type Cell = {
  text: string;
  tint?: number;
  hint?: string;
  move?: string;
  choices?: { move: string; to: number; label: string }[];
  hot?: boolean;
};
export interface Panel {
  title?: string;
  cols: number;
  cells: Cell[];
  table?: Round;
  replay?: { rack: Round; angle: number; power: number };
  shape?: "word" | "squares" | "track" | "letters" | "dice";
}
export interface MatchView {
  id: string;
  game: GameKey;
  open: boolean;
  status: "waiting" | "playing" | "finished";
  you: number;
  names: string[];
  scores: number[];
  turn: number;
  winner: number | null;
  round: number;
  version: number;
  revision: number;
  votes: boolean[];
  panels: Panel[];
  notes: string;
  chat: { seat: number; phrase: number }[];
  startIn: number;
}
export interface Listing {
  id: string;
  game: GameKey;
  status: string;
  host: string;
  mine: number;
  open: number;
  updated: number;
}
