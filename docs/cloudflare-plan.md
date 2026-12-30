# NGG on Cloudflare

NGG aims to let players share an arcade through their profiles, invite friends
into games and publish their own work. The first migration focused on Tic-Tac-Toe. See the [release checklist](launch.md) for the current implementation, remaining launch gates and external services.

## M0 · Original Go portal

- The [portal](architecture.md) uses Solid 2 and StyleX. Solid Router is installed,
  but `src/App.tsx` currently selects pages from the browser pathname.
- Go serves the bundled portal and owns `/api/v1/*`. The Fly configuration
  targets this server. Without a Turso URL the store is local to one process.
- [Community features](community-platform.md) include profiles, publishing,
  forums, moderation, achievements and saves. Some controls still rely on
  client-supplied identities. Upload tickets and video callbacks need providers.
- Turso stores a single JSON snapshot under the key `community` and an event log.
  Writes use a process-local lock. An event alone may lack data needed to replay it.
- The five game entries share a versioned move log. The Go path checks membership
  and version but does not enforce a complete ruleset for each game.

## M1 · A separate arcade

The standalone Worker serves a Solid 2 and Tailwind app at `/` and `/arcade`.
The Go portal keeps its existing routes on its own host. Neither service forwards
unknown API calls to the other.

- The Worker owns `/api/health` and `/api/arcade/*`. A guest receives an HttpOnly
  cookie. D1 records the token hash, player ID and 30-day expiry.
  The Worker checks the origin on writes and socket upgrades and supplies
  the authenticated player ID to the room. An invite does not identify a player.
- Each room has one SQLite-backed Durable Object. It decides legal moves, turns,
  bot replies, results and rematches. Room state expires seven days after the
  last change. The score belongs to the room and expires with it.
- [The shared TypeScript client](../shared/client.ts) accepts a transport from
  each platform. HTTP commands include the version seen for moves and rematches.
  A read-only WebSocket sends the current seat's view on connection and on changes.
  After a conflict or disconnect, recover the latest state before trying again.

[The local integration test](../test/live.test.ts) creates two guests, joins
a private game, races two moves at one version and expects exactly one commit.
A disconnected client must recover the move on reconnect. Both players must
agree to a rematch, and the score must carry over. The test also checks access
controls and solo play. Production and native device checks are separate.

## M2 · Accounts and progress

The [account Worker](accounts.md) supports guest adoption, browser-bound email links, session rotation, private profile files and game checkpoints. A returning player can request a fresh link in a second browser and reopen a saved room. Run `pnpm dev:arcade:mail` locally. Hosted email and production storage require setup and a separate delivery test.

The [game catalog](arcade-catalog.md) documents the additional bot and solo games and the NGG TV starter library. Private profile customization and curated videos are available.

## M3–M14 · Platform implementation

The web arcade adds [online variants](play.md), [Originals](originals.md), [community](social.md), [Studio](studio.md), and [rankings, cosmetics and creator earnings](launch.md). The [StingJS project](../mobile/README.md) targets a first native game. Provider provisioning, hosted verification, mobile builds and distribution are separate steps. The acceptance checks below describe the release goals.

## Milestone acceptance checks

The new milestones track the move to Cloudflare independently of the original
[Go portal milestones](roadmap.md).

| Stage | What a player or creator should be able to do |
| --- | --- |
| M2 · Accounts | Save a guest game with an email link and resume on another device. |
| M3 · StingJS | Join the same room on iOS, Android or the web with native mobile controls. |
| M4 · Profiles | Pick a theme, feature friends and pin playable titles to a public profile. |
| M5–M6 · Arcade | Play across titles with shared invites and bring in first-party games such as Buzzengan. |
| M7 · Publishing | Submit a game, review it and publish an isolated release. |
| M8–M9 · Community | Message friends, block abuse and share original video, music and animation. |
| M10–M12 · Economy | Buy cosmetics, opt into sponsored challenges and reconcile creator payouts. |
| M13–M14 · Launch | Compete in ranked events and use released mobile and web clients. |

Four checks matter before expanding the pilot.

1. **Identity.** Verify single-use email links, rotate sessions on claim and
   confirm a guest keeps their seat. Test expired links, duplicate claims,
   revocation and resuming from another device. Rate-limit guest creation,
   invitations and login requests before opening public registration.
2. **Native clients.** Use StingJS for real iOS and Android views. Exercise
   authenticated HTTP, socket reconnect and email link handling on devices
   against the same room as a browser. Track [StingJS readiness](https://github.com/chrisbirster/stingjs/issues/70)
   and [independent app validation](https://github.com/chrisbirster/stingjs/issues/134).
3. **Creators.** Add profile themes and featured games. Store immutable uploads
   in R2, process video with Stream and queue review jobs with Cloudflare Queues.
   Require server-side roles, reporting, blocking and moderation before publishing.
   Run reviewed game bundles on a separate sandboxed origin with a narrow SDK.
   Prove that creator code cannot access portal sessions or native device APIs.
4. **Rewards.** Keep sponsored challenges optional. Separate purchased cosmetic
   coins from redeemable earnings. Test duplicate callbacks, reversals and fraud
   review before enabling any payouts. Multiplayer must work without offers.

## Moving existing data safely

1. Rehearse an import from a backup into isolated staging. Map entities to D1
   tables, preserve IDs and save versions, and archive the event history separately.
   Exclude legacy login tokens. Let old rooms finish on their original server.
2. Compare record counts, ownership links, save checksums and sampled profile
   reads. Repeat the import to prove it does not duplicate records.
3. Before cutover, freeze legacy writes, export again and repeat reconciliation.
   Keep the original store intact. Switch a route only after its checks pass.
4. If checks fail before new writes, restore the old route and unfreeze Go.
   After new writes, pause the affected route and reconcile those changes back
   before reverting. Never allow two active writers for the same records.

This branch uses a local D1 binding. Provisioning, DNS changes, production
cutover and deleting old data are separate decisions. Follow the existing
[release process](branching-and-releases.md) for deployments.
