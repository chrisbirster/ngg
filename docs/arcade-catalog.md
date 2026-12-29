# NGG Arcade and TV

The arcade ships 37 playable titles. Choose **All games**, search by genre or name, or filter by **Bots**, **Solo**, **Saved** and the favorites heart. **Play now** starts Tic-Tac-Toe against Nova as a guest. Sign in to keep your guest's profile, Top 8, favorite games, room history and checkpoints on another device.

[Foony's main game list](https://foony.com/games) and its [featured variants](https://foony.com/) informed the genre checklist on December 28, 2026. The games use NGG artwork and local rules. Many have compact boards, shorter rounds and simpler scoring. All 37 titles have [two-player variants](play.md). Use **Online** or the link beneath each game to host or join. The table below describes the default launchers. Outside the original Tic-Tac-Toe room, local games run their bots in the browser and send private progress to the Worker. These saves are unsuitable for ranked play or rewards.

| Reference category | NGG title | Play and save behavior |
| --- | --- | --- |
| 8 Ball Pool | Sunset 8-Ball | Bot, settled shots |
| Chess | Midnight Chess | Bot, legal move history |
| 9 Ball Pool | Neon 9-Ball | Bot, settled shots |
| Foon-o | Neon Switch | Bot, color matching hand |
| 4 in a Row | Four Glow | Bot, board |
| Ludo | Lagoon Dash | Bot, race state. Switch to Parchisi before the first move |
| Checkers | Disco Draughts | Bot, board. American, Russian, Brazilian, International and Canadian presets |
| Tic-Tac-Toe | Tic-Tac-Toe | Bot or online friend, live room and rematch scores |
| Snooker | South Beach Snooker | Bot, short rack and settled shots |
| Pop-a-Word | Bubble Shuffle | Solo, rack and discovered anagrams |
| Carrom | Carrom Cove | Bot, settled shots |
| Penguin Mini Golf | Flamingo Putt | Bot, three-hole course and strokes |
| TypeRoyale | Key Rush | Bot, race progress and speed record |
| Sudoku | Sudoku Shores | Solo, puzzle and entries |
| Draw & Guess | Sketch Signals | Bot artist or local pass and play, drawings and guesses |
| 10 Ball Pool | Turbo 10-Ball | Bot, settled shots |
| Dino-Might Bomber | Bongo Blast | Bot arena, finished round stats |
| Jigsaw Puzzle | Jigsaw Jam | Solo, tile swaps and picture |
| Go | Go After Dark | Bot, positions and passes |
| Battleblobs | Jelly Joust | Bot, hidden fleets and shots |
| Foonopoly | Boardwalk Boss | Bot, property purchases and upgrades |
| Mancala | Gem Cove | Bot, sowing board |
| Breakout | Brick Blitz | Solo, high score |
| Yacht | Yacht Club | Bot, dice and scorecard |
| Gin Rummy | Palm Rummy | Bot, hand and discards |
| Mahjong Solitaire | Moonlit Tiles | Solo, remaining stacks |
| Foonle | Five Alive | Solo, word and guesses |
| Foony Shooter | Laser Lagoon | Solo, bubble grid |
| Spades | Sky Spades | Bot table, trick history |
| Carom Billiards | Cushion Club | Bot, settled shots |
| Hearts | Heartbreak | Bot table, trick history |
| Euchre | Beach Euchre | Bot table, trick history |
| Dominoes | Bone Yard | Bot, chain and hand |
| Foony Brawl | Boardwalk Brawl | Bot platform fight, finished round stats |
| Foonycraft | Block Party | Solo building sandbox, block edits |
| NGG extra | Snack Attack | Solo, high score |
| NGG extra | Turbo Tap | Solo, fastest reaction |

**Saved** lists games that have a checkpoint or record. Reopening one restores its latest saved state. Scores and finished-round stats do not restore an in-flight ball or a running arena timer. For Tic-Tac-Toe, the shelf opens the latest room. The account menu lists up to twelve recent rooms. Rooms expire after seven days of inactivity. A guest is tied to a browser cookie. [Account setup and limits](accounts.md) explain how to keep progress.

## NGG TV

**Watch** opens a shelf of three silent, original animated shorts. Select a poster to play the short, use the browser player to pause or seek, and choose **Next short** or **Replay**. The credited character names are fictional. The starter catalog is curated and ships as static media. For member submissions and published releases open [Studio](studio.md).

The [renderer](../tools/shorts/README.md) reproduces the shorts. The artwork and media live in `arcade/public`. The word list and chess engine licenses ship at `/notices.txt`.


## Browser regression check

With Python Playwright and Chromium installed, start `pnpm dev:arcade:mail` on loopback. In a second terminal run `python tools/arcade-smoke.py` from the repo root. It exercises all launchers at phone width, starts each short, claims a guest, restores a room and a puzzle in another browser context, and verifies sign-out. The fixture account and game saves remain in your local Wrangler database.
