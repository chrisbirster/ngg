# NGG.GG

A creator-first browser game and video community inspired by the energy of classic web communities. NGG gives creators publishing, discovery, discussion, social features, an SDK, and an instant multiplayer arcade.

## Try the Cloudflare arcade

The Cloudflare arcade includes 37 games, instant guest play, email sign-in, saved profiles and NGG TV. Use Node 24 and pnpm 11.8.0 from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev:arcade:mail
```

The [homepage](http://127.0.0.1:8787/) opens with Bongo, My Top 8, Featured Creators, Hot Forums and the game shelf. Use **Games** to search the [catalog](docs/arcade-catalog.md) or **Watch** for original shorts. The community panels show activity from the Worker. Open **Online** for [multiplayer](docs/play.md), **Friends** for [public profiles and messaging](docs/social.md), or **Studio** for [creator releases](docs/studio.md). **Events** and **Shop** share verified game results. Card purchases, sponsored spending and transfers are disabled by default.

Start as a guest. Use **Sign in** to claim progress and open [your profile](http://127.0.0.1:8787/profile). The local mail script displays a test link in the requesting browser. Use a made-up address on loopback only. It sends no real email. To run with email disabled, use `pnpm dev:arcade`. See [account setup](docs/accounts.md) for the production bindings and required sender verification.

Customize your display name, wallpaper, profile song, accent, friends and favorite games. Guests keep selected media on their device. Signing up transfers those files to private R2 storage. The [PixelVixen design](http://127.0.0.1:8787/profile/pixelvixen) is a sample page. Claim a public handle in Friends → Settings and select approved Studio media separately to share a public cover and song. Personal settings and saves belong to the player. Use a fresh link from a second browser to restore a signed-in profile and open **Saved** or a recent room.

Open [Tic-Tac-Toe](http://127.0.0.1:8787/arcade) to play the bot immediately.
For a two-player match, choose **Play a friend**, copy the invite, and open it in
a private window on the same machine. Select **Join game**. Play a few turns and
reload either window to resume its seat. Both players choose **Rematch** to
keep score and alternate who starts. The local server only listens on loopback.

This preview uses a local D1 guest session and a Durable Object for each room.
Guest access depends on the original browser cookie. A guest
session lasts 30 days, and rooms expire after seven days of inactivity.
Restart the command after editing frontend assets. Run `pnpm verify:arcade`
to typecheck, build, exercise the rules and test two clients against temporary
local storage, then dry-run the Worker bundle. No Cloudflare account is needed.

The [Cloudflare migration plan](docs/cloudflare-plan.md) describes these routes,
the shared [StingJS client](mobile/README.md) and the boundaries with the existing
portal. The local binding has no production database or domain attached. See the [release checklist](docs/launch.md) for staging, optional providers, native testing and finance controls.

## Run the Go portal locally

The first featured game in the existing portal is **XO Arena Football**.

```bash
corepack enable
pnpm install
pnpm dev
# separate terminal
pnpm dev:api
```

Open [http://localhost:5173/games/xo-arena-football](http://localhost:5173/games/xo-arena-football).

## Verify

```bash
pnpm verify
```

## Turso database

Production state is stored in the current Turso database service through its SQL-over-HTTP pipeline. The server creates its snapshot and append-only event tables at startup.

```bash
turso auth login
turso db create ngg --tursodb
export TURSO_DATABASE_URL="$(turso db show ngg --url)"
export TURSO_AUTH_TOKEN="$(turso db tokens create ngg)"
pnpm dev:api
```

Without `TURSO_DATABASE_URL`, the server deliberately uses ephemeral memory for local tests. A production Fly deployment should always set both secrets:

```bash
fly secrets set \
  TURSO_DATABASE_URL="$(turso db show ngg --url)" \
  TURSO_AUTH_TOKEN="$(turso db tokens create ngg)" \
  -a ngg
fly deploy --remote-only -a ngg
```

## Portal routes

- `/games/xo-arena-football` — existing featured game page
- `/discover` — games and video discovery
- `/submit` — creator publishing overview
- `/forums` — discussion categories
- `/arcade` — five instant multiplayer games
- `/account` — creator account signup

The complete API and milestone acceptance record live in [docs/community-platform.md](docs/community-platform.md).

## Branches

`feature/* → dev → release PR → main → tag`. See [docs/branching-and-releases.md](docs/branching-and-releases.md).
