/** The wire format contains only public game state and this player's own seat. */
export type Mark = "X" | "O";
export type Mode = "solo" | "duel";
export type RoomView = {
  id: string;
  mode: Mode;
  version: number;
  round: number;
  you: Mark;
  board: (Mark | null)[];
  turn: Mark | null;
  status: "waiting" | "playing" | "finished";
  result: Mark | "draw" | null;
  line: number[];
  rematch: Mark[];
  score: { X: number; O: number; draws: number };
};
