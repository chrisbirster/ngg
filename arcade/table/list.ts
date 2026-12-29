import { four, mancala } from "./board.ts";
import { go } from "./go.ts";
import { checkers } from "./draughts.ts";
import { ludo } from "./race.ts";
import { tricks } from "./tricks.ts";
import { rummy, colorsGame } from "./hand.ts";
import { dominoes, tycoon, yacht } from "./dice.ts";
import type { Start } from "./engine.ts";
export const starts: Record<string, Start> = {
  hearts: (seed) => tricks("hearts", seed),
  spades: (seed) => tricks("spades", seed),
  euchre: (seed) => tricks("euchre", seed),
  colors: colorsGame,
  rummy,
  dominoes,
  yacht,
  tycoon,
  four,
  mancala,
  go,
  checkers,
  ludo
};
