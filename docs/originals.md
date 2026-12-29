# NGG Originals

Buzzengan and XNO Football keep their own player accounts, gameplay and saves. An optional connection lets a signed-in NGG member import private match totals, wins and the last time they played. None of these events enter the competitive results, rewards or payment tables. Linking does not grant access to any NGG profile, email address or session.

## Enable a game

1. Apply D1 migration 0007. The game links work with no secrets. Stat sharing starts disabled.
2. Integrate `sdk/originals.ts` into the game's trusted backend. Set a different random secret in each game's server environment and its matching NGG Worker binding. Buzzengan uses `BUZZENGAN_SERVER_TOKEN` and XNO uses `XNO_SERVER_TOKEN`. Use 32 random bytes encoded as hex, generated in a secret manager. Configure using Worker secrets. Keep these values out of browser builds, URLs, logs and version control. The Worker rejects shared keys, missing values and malformed tokens.
3. On the game server, require a signed-in game account and a same-origin form protected against CSRF. Offer an explicit Connect to NGG action and rate-limit pairing attempts. The player gets a 10-minute code from the Originals cards on the NGG homepage. Exchange it exactly once on the game server, then store the returned opaque link against that player's account in a server-only database. A new code invalidates any earlier one for that game.
4. Submit each completed result from the authoritative game server. Use a unique event identifier and the actual finish time in epoch milliseconds. Keep these values stable across retries. Send no account identifiers or personal information. Pairing and results use server-only POSTs. The SDK rejects redirects and uses HTTPS outside loopback.
5. Configure the corresponding NGG secret only after the game's server and pairing UI are ready. Verify with an account controlled by the operator. The NGG homepage refreshes on focus and while waiting for a code to be redeemed.

```ts
import { createOriginalClient } from "./sdk/originals.ts";

const api = createOriginalClient("buzzengan", env.BUZZENGAN_SERVER_TOKEN, env.NGG_ORIGIN);
// Use "xno" with env.XNO_SERVER_TOKEN for XNO Football.
// In the authenticated pairing handler
const link = await api.pair(submittedCode);
await storePrivateLink(currentPlayer.id, link);

// In the game's server-side match completion handler
const saved = await getPrivateLink(currentPlayer.id);
if (saved) {
  await api.report(saved, {
    eventId: match.id,
    result: outcomeFor(currentPlayer.id, match),
    playedAt: match.finishedAtMs
  });
}
```

The SDK defaults to https://ngg.gg. Supply the active NGG HTTPS origin without a trailing slash if the domain has not moved yet. Use `win`, `loss`, `draw` or `played` for the outcome. Reports are accepted for seven days after the match. Submitting an event twice is safe. Reusing its identifier for a different outcome or timestamp returns HTTP 409.

The NGG account can disconnect at any time, even when the game binding is removed. That deletes its imported events and revokes the link. After HTTP 404 for a result, forget that saved link on the game server. If a pairing response is lost after consumption, the player can disconnect and create a new code. On 503 or transient network errors, retry results with backoff. Never retry invalid credentials with another game's token.

Run `node --experimental-strip-types --test test/originals.test.ts` after building the arcade. The local integration test uses a temporary D1 database and a test-only login link. No partner deployment or live credentials are needed.
