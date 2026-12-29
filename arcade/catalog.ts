const original = [
  { id: "tic-tac-toe", title: "Tic-Tac-Toe", type: "Strategy", players: "Bot or friend", engine: "room" },
  { id: "snake", title: "Snack Attack", type: "Arcade", players: "Solo", engine: "mini" },
  { id: "breaker", title: "Brick Blitz", type: "Arcade", players: "Solo", engine: "mini" },
  { id: "turbo", title: "Turbo Tap", type: "Reaction", players: "Solo", engine: "mini" }
] as const;
function group<const T extends readonly (readonly [string, string, string, ...string[]])[]>(
  engine: "table" | "puzzles" | "action",
  items: T
) {
  return items.map(([id, title, type, players = "vs bot", keywords = ""]) => ({
    id: id as T[number][0],
    title,
    type,
    players,
    keywords,
    engine
  }));
}
export const games = [
  ...original,
  ...group("action", [
    ["eight", "Sunset 8-Ball", "Pool"],
    ["nine", "Neon 9-Ball", "Pool"],
    ["ten", "Turbo 10-Ball", "Pool"],
    ["snooker", "South Beach Snooker", "Cue sports"],
    ["carom", "Cushion Club", "Carom billiards"],
    ["carrom", "Carrom Cove", "Carrom"],
    ["golf", "Flamingo Putt", "Mini golf"],
    ["blast", "Bongo Blast", "Bomb arena"],
    ["blobs", "Jelly Joust", "Fleet hunt"],
    ["shooter", "Laser Lagoon", "Bubble shooter", "Solo"],
    ["brawl", "Boardwalk Brawl", "Fighter"],
    ["blocks", "Block Party", "Builder", "Solo"]
  ]),
  ...group("table", [
    ["colors", "Neon Switch", "Color match", "vs bot", "cards"],
    ["rummy", "Palm Rummy", "Gin rummy"],
    ["hearts", "Heartbreak", "Hearts"],
    ["spades", "Sky Spades", "Spades"],
    ["euchre", "Beach Euchre", "Euchre"],
    ["dominoes", "Bone Yard", "Dominoes"],
    ["yacht", "Yacht Club", "Dice", "vs bot", "yahtzee"],
    ["tycoon", "Boardwalk Boss", "Property trading"],
    ["four", "Four Glow", "4 in a row", "vs bot", "connect"],
    ["mancala", "Gem Cove", "Mancala"],
    ["go", "Go After Dark", "Go"],
    ["checkers", "Disco Draughts", "Checkers", "vs bot", "American Russian Brazilian Canadian International"],
    ["ludo", "Lagoon Dash", "Ludo", "vs bot", "Parchisi"]
  ]),
  ...group("puzzles", [
    ["chess", "Midnight Chess", "Strategy"],
    ["pop", "Bubble Shuffle", "Anagrams", "Solo", "words"],
    ["typing", "Key Rush", "Typing"],
    ["sudoku", "Sudoku Shores", "Sudoku", "Solo"],
    ["draw", "Sketch Signals", "Draw & guess", "Bot artist"],
    ["jigsaw", "Jigsaw Jam", "Puzzle", "Solo"],
    ["mahjong", "Moonlit Tiles", "Mahjong solitaire", "Solo"],
    ["word", "Five Alive", "Word guessing", "Solo"]
  ])
];
export type GameID = (typeof games)[number]["id"];
