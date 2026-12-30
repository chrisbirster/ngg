# Online arcade

Visit `/play` or one game's lobby, such as `/play?game=four`. Quick match pairs two people on a public table. Public hosts can share links and welcome spectators. Choose Invite friend to start an unlisted game. A link opens a preview and requires a separate join. A full private table admits only its two players. Each guest needs their original session cookie to recover a seat. Open public tables expire after 15 minutes. Other tables expire after seven days without gameplay. Chat cannot keep a table alive.

## Variants

All 37 games have dedicated two-seat modes. Their online rules appear alongside each table.

* Chess, American checkers, Go, Mancala, Tic-Tac-Toe, Four Glow, fleet hunt, Ludo, Yacht and dominoes use a shared board or private hands. To promote a pawn, tap the destination and choose the new piece. Checkers calculates legal complete jumps.
* The seven cue and mini-golf games use the local physics engine inside the room. Tap to aim, adjust direction and power, then shoot. The server settles each shot. Clients animate its trajectory and use the settled state for the next turn.
* Hearts, Spades and Euchre use two hands. Palm Rummy computes disjoint melds. Neon Switch uses suit and rank matching. Boardwalk Boss ends after 24 turns per player or bankruptcy.
* Sudoku, mahjong, jigsaw, word and anagram puzzles share one board. Five Alive accepts any five letters. Bubble Shuffle uses short curated word banks. Sketch Signals is an invite-only pixel drawing and guessing round.
* Arcade duels adapt snake movement, bubble shooting, brick breaking, bomb fuses, fighting and building to alternating moves. These tactics variants use a different pace from the real-time solo modes. Turbo Tap and Key Rush use server arrival time, so latency can affect results. They are practice games.
* Rankings require two verified players in a public, non-practice game. Private tables and guest games still keep their own running score. Both players must request a rematch. Seats alternate each round.

## Server contract

All routes below live under `/api/arcade/play/`. A valid NGG session is required, including guest play. WebSocket upgrades and JSON writes use the same origin. Optional X-NGG-Player guards against account switching. POSTs always send a JSON object.

| Method and path | Operation |
| --- | --- |
| GET rooms | List public and personal rooms. Players can return using their session. |
| POST rooms | Create with a game ID and mode quick, public or private. |
| GET rooms/{id} | Read a viewer-specific MatchView. Seat -1 is a viewer. |
| GET rooms/{id}/socket | Stream MatchView snapshots over a read-only WebSocket. |
| POST rooms/{id}/join | Take the remaining seat. |
| POST rooms/{id}/move | Submit version and one legal move key. The server checks time, legality and hidden information. |
| POST rooms/{id}/chat | Submit a phrase index. Each seated player can send one preset every two seconds. |
| POST rooms/{id}/rematch | Vote with the version of a completed round. |
| POST rooms/{id}/close | Cancel an unfilled room as the host. |

The shared client types are in `shared/play.ts`. Chat increments the revision without invalidating move versions. Clients discard older revisions and resubscribe to recover the latest position. Spectators receive separate views. Every broadcast rechecks active sessions and block lists.

Apply migration 0004 after 0003 and deploy the MATCHES SQLite Durable Object binding. D1 tracks discovery, social access and verified results. The room itself owns rules, clocks and seats. A separate coordinator per title serializes quick matches. Result writes retry via a room alarm with a stable room and round key. Run `node --experimental-strip-types --test test/play.test.ts` after building the arcade to exercise the local Worker and independent guest clients.
