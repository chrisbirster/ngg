export const games = [
  { id: "tic-tac-toe", title: "Tic-Tac-Toe", type: "Strategy", players: "1–2 players" },
  { id: "snake", title: "Snack Attack", type: "Arcade", players: "1 player" },
  { id: "breaker", title: "Brick Blitz", type: "Arcade", players: "1 player" },
  { id: "turbo", title: "Turbo Tap", type: "Reaction", players: "1 player" }
] as const;
export type GameID = (typeof games)[number]["id"];
