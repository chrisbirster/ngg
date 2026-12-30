# NGG Arcade sign-in and saves

The Cloudflare Worker serves the arcade and the account API on the same origin. This applies to the Worker build only. The older Go/Turso app uses a separate database.

## Try it locally

Use the Node and pnpm versions listed in package.json. After installing dependencies, run these commands from the repository root.

```sh
pnpm build:arcade
pnpm db:arcade
pnpm exec wrangler dev --local --ip 127.0.0.1 --port 8787 --inspector-port 0 --var LOCAL_MAIL:1
```

Use [the local site](http://127.0.0.1:8787/), play as a guest and request a sign-in link. With the explicit local flag, loopback host and no configured AUTH_ORIGIN, the response includes a preview link. Anyone using this local development mode can sign in with any test address. Keep this server private. Local tests use disposable D1, R2 and Durable Object storage and send no messages.

## Configure hosted sign-in

1. Create a D1 database and a private R2 bucket for each environment. Set the real database ID and bucket name for the DB and MEDIA bindings in the environment's Wrangler config. Keep the bucket's public access disabled. The checked-in placeholder values are for local development.
2. Run the D1 migrations against the intended database before deploying the Worker. The account migration preserves existing M1 guest IDs and unexpired cookies. D1 stores profiles, progress, authenticated email addresses, recent game references and expiring token digests.
3. Onboard a sending domain in [Cloudflare Email Service](https://developers.cloudflare.com/email-service/get-started/send-emails/). The Worker uses the EMAIL send_email binding. Public signup needs a plan that can send to unverified recipients. Configure an HTTPS site origin without a trailing slash and a sender on the verified domain. A production example follows.

   ```json
   {
     "vars": {
       "AUTH_ORIGIN": "https://ngg.gg",
       "AUTH_FROM": "play@ngg.gg"
     }
   }
   ```
4. Leave LOCAL_MAIL unset on the hosted Worker. Route the configured hostname to the Worker with static assets enabled. Requests from a different origin, an HTTP site or a deployment with incomplete email settings cannot send mail. Production responses omit the link. Check delivery to a controlled test inbox before opening signups.

## How the session works

Opening the arcade creates an anonymous player with a 30-day HttpOnly cookie. The production cookie also uses Secure and the __Host- prefix. Sign-in requires a new email link in the requesting browser. The link contains a random 256-bit token in the URL fragment. The site submits the token by POST after confirmation. The Worker stores its SHA-256 digest, ties it to the guest session, replaces any older pending link for that session and enforces a ten-minute lifetime.

A single D1 transaction consumes the link and replaces the cookie. For a new address the player keeps the same ID, profile, saves and game seats. For a returning address the existing account wins. Temporary progress from that browser is discarded, so a fresh guest cannot accidentally overwrite an existing account. Sign out revokes the current device session. Each new device needs its own email link.

The scheduled cleanup removes expired sessions, links, request counters, orphaned guest records and expired room references. Verified accounts retain their profile and game data after cookie expiry. A Durable Object still owns each live room. M1 rooms enter the recent list on the next successful entry or move. The list shows up to twelve rooms with activity in the last seven days.

## Client contract

The separate [social](social.md), [Studio](studio.md), [online play](play.md), [partner](originals.md) and [rewards](launch.md) routes extend these private account APIs. All routes below are relative to `/api/arcade/`. Mutations require the same Origin and a session cookie except for guest creation. Set `X-NGG-Player` to the current player ID to reject stale reads and writes when another tab switches accounts. The header cannot grant access. JSON is required for POST. Errors use `{ "error": "…" }`.

| Route | Request | Result |
| --- | --- | --- |
| POST guest | Empty object | Current session or a new guest |
| POST auth/request | `{email}` | `{ok:true}`, plus `previewUrl` only in local development |
| POST auth/verify | `{token}` | Rotated cookie and current account |
| POST auth/logout | Empty object | Revokes this session and clears the cookie |
| POST profile | `{profile}` | Replaces the caller's profile |
| POST saves/{game} | `{data}` | Replaces one game save. Use null to delete |
| GET, PUT or DELETE media/{slot} | Raw bytes for PUT | Private wallpaper or song. Sign-in required |

Both guest and verify responses include `playerId`, `name`, optional `email`, `profile`, `rooms`, `saves`, `hasWallpaper` and `hasSong`. Profiles allow a display name, bio, theme, accent, Top 8, favorite game IDs, notes and followed creator IDs. Those selections are private preferences. Game saves are private JSON snapshots up to 32 KiB per known game ID. They use last-write-wins and are unsuitable for competitive scores or financial rewards.

Upload a file with a known byte length. The optional `X-File-Name` header contains a URI-encoded name and is returned on download. Image uploads accept JPEG, PNG and WebP up to 8 MiB. Audio accepts MP3, WAV, OGG, M4A and AAC up to 20 MiB. The server checks file signatures and derives the response content type. Browser playback depends on codec support. Media cannot be published through these endpoints.

Email requests are capped at three per recipient and fifteen per IP in fifteen minutes. Verification attempts, guest creation, profile and save updates, uploads and room creation or joining also have rate limits. Limiter storage uses digests in place of raw IP addresses.

## NGG production release

The root `wrangler.jsonc` stays local. Use `wrangler.production.jsonc` for the `ngg-arcade` Worker, its D1 database and private `ngg-private-media` bucket. The Cloudflare project owns the custom domain mapping. The Workers subdomain provides a health check during DNS setup. A session on that hostname is separate from the one on ngg.gg. Only https://ngg.gg can request a sign-in message, and the email binding is limited to `login@mail.ngg.gg`.

Build with `pnpm build:arcade`. Use a D1 administrator session to apply migrations before a release requiring database changes. The release deployment itself needs no schema-edit privileges.

```sh
pnpm exec wrangler d1 migrations list DB --remote --config wrangler.production.jsonc
pnpm exec wrangler d1 migrations apply DB --remote --config wrangler.production.jsonc
pnpm exec wrangler deploy --config wrangler.production.jsonc
```

Verify `/api/health`, guest room play and private profile saves after publishing. Confirm the registration delegates to Cloudflare and the email sending subdomain is verified before testing actual sign-in. Never enable `LOCAL_MAIL` in Workers Builds or in a hosted runtime.
