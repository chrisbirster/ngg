import type { Mark, RoomView } from "../shared/arcade.ts";

type Board = RoomView["board"];
type Match = Omit<RoomView, "you">;

// Seat identities never leave the server. An empty O seat in solo belongs to the bot.
export type Room = {
  players: { X: string; O: string | null };
  match: Match;
};

export class GameError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createRoom(id: string, owner: string, mode: unknown): Room {
  if (mode !== "duel" && mode !== "solo") throw new GameError(400, "Choose solo or duel.");
  return {
    players: { X: owner, O: null },
    match: {
      id,
      mode,
      version: 1,
      round: 1,
      board: Array(9).fill(null),
      status: mode === "solo" ? "playing" : "waiting",
      turn: mode === "solo" ? "X" : null,
      line: [],
      result: null,
      rematch: [],
      score: { X: 0, O: 0, draws: 0 }
    }
  };
}

export function seat(room: Room, user: string): Mark {
  if (room.players.X === user) return "X";
  if (room.players.O === user) return "O";
  throw new GameError(403, "Join the room first.");
}

export function view(room: Room, you: Mark): RoomView {
  return { ...room.match, you };
}

const lines = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6]
];

function place(match: Match, mark: Mark, cell: number) {
  match.board[cell] = mark;
  const line = lines.find((row) => row.every((i) => match.board[i] === mark));
  if (line || !match.board.includes(null)) {
    match.status = "finished";
    match.turn = null;
    match.line = line ?? [];
    match.result = line ? mark : "draw";
    match.score[line ? mark : "draws"]++;
  } else {
    match.turn = mark === "X" ? "O" : "X";
  }
}

// Take immediate wins and block obvious threats. Forks can still beat this bot.
function botCell(board: Board): number {
  for (const mark of ["O", "X"]) {
    for (const line of lines) {
      const empty = line.find((i) => board[i] === null);
      if (empty !== undefined && line.every((i) => i === empty || board[i] === mark)) return empty;
    }
  }
  return [4, 0, 2, 6, 8, 1, 3, 5, 7].find((i) => board[i] === null)!;
}

// Mutate only after validation. The caller persists the entire change, including
// the bot response, as one version. Joining an existing seat is a read.
export function apply(
  room: Room,
  user: string,
  action: "join" | "move" | "rematch",
  body: Record<string, unknown>
) {
  const { match, players } = room;
  if (action === "join") {
    if (players.X === user || players.O === user) return;
    if (match.status !== "waiting") throw new GameError(409, "This room is full.");
    players.O = user;
    match.status = "playing";
    match.turn = "X";
  } else {
    const mark = seat(room, user);
    if (body.version !== match.version) throw new GameError(409, "Room updated. Refresh and try again.");
    if (action === "move") {
      if (match.status !== "playing" || match.turn !== mark) throw new GameError(409, "It isn't your turn.");
      const cell = body.cell;
      if (typeof cell !== "number" || !Number.isInteger(cell) || cell < 0 || cell >= 9) {
        throw new GameError(400, "Choose a square on the board.");
      }
      if (match.board[cell] !== null) throw new GameError(409, "That square is taken.");
      place(match, mark, cell);
    } else {
      if (match.status !== "finished") throw new GameError(409, "Finish this round first.");
      if (match.rematch.includes(mark)) return;
      match.rematch.push(mark);
      if (match.mode === "solo" || match.rematch.length === 2) {
        match.round++;
        match.board.fill(null);
        match.turn = match.round % 2 === 1 ? "X" : "O";
        match.status = "playing";
        match.result = null;
        match.line = [];
        match.rematch = [];
      }
    }
    if (match.mode === "solo" && match.turn === "O") place(match, "O", botCell(match.board));
  }
  match.version++;
}
