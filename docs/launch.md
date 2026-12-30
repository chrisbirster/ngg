# NGG arcade release checklist

This is the Cloudflare application at the repository root. The Go portal has separate routes and data. Applying the arcade migrations does not import the Go community.

## What can be tested

| Area | What to try | Release dependency |
| --- | --- | --- |
| M3 | [StingJS](../mobile/README.md) Tic-Tac-Toe between a browser and the native client | Build and run the Swift and Kotlin hosts on devices |
| M4 | [Public profiles](social.md), friend requests, Top 8 and approved cover art or music | Verified accounts and opt-in visibility |
| M5 | [Two-player games](play.md), matching, private links, spectators, preset messages and rematches | Migrations and the MATCHES Durable Object |
| M6 | Launch the two [Originals](originals.md) and optionally pair private stats | Both game servers need the SDK and independent credentials |
| M7 | [Submit and review](studio.md) a single-file HTML game | Moderator and dedicated game origin |
| M8 | Forums, alerts, messages, guestbooks, blocking, reports and moderation | Independent reviewer accounts |
| M9 | Art, memes, music, video and animation releases | Private R2. Stream and Queues are optional for adaptive video |
| M10 | Earn coins, unlock profile cosmetics and equip them | Optional card checkout requires separate test and production environments |
| M11 | Opt into a funded, time-limited campaign | Finance role and a cumulative funding limit |
| M12 | Review creator earnings and reconcile Connect transfers | Independently verified destinations and a funded account |
| M13 | Public season rankings, weekly Boardwalk Cup and achievements | Two verified accounts. No cash prizes |
| M14 | Exercise the web release and native candidate, then promote separately | Hosted staging, device checks and release sign-off |

## Reproduce locally

Use Node 24, pnpm 11.8.0 and Go 1.26. Run `pnpm install --frozen-lockfile`, `pnpm verify` and `pnpm test:native`. The latter fetches the pinned StingJS source. For the production Worker bundle only, run `pnpm exec wrangler deploy --config wrangler.production.jsonc --dry-run --outdir .build/production-check`. A dry run does not exercise hosted resources.

Start `pnpm dev:arcade:mail` on loopback. In another terminal run `python tools/arcade-smoke.py` and `python tools/platform-smoke.py` with Python Playwright and Chromium. Set CHROMIUM to a browser executable if needed. Use fictional accounts. Never enable local mail preview on a hosted Worker. To test role-specific tools, supply player IDs from the local D1 database in ignored local variables, then restart the Worker.

## Stage without changing the release

1. Use a separate Worker with its own D1, R2 and Durable Objects. Apply migrations in order through 0008. For an existing M2 installation, 0003–0008 are additive. Check that a pre-existing guest can still play and a signed-in browser can still read its M2 checkpoints. Preserve a database recovery point and the last working Worker version.
2. Bind ROOMS to ArcadeRoom and MATCHES to MatchRoom. Keep the v1 migration and add v2. Preserve the scheduled cleanup, static asset binding and run-worker-first behavior. Do not use the live database in staging.
3. Configure the account origin for the intended site. Follow [accounts](accounts.md) separately for mail. Do not move live cookies across hosts. Set MODERATOR_IDS to a comma-separated list of trusted verified player IDs. Before enabling creator HTML, configure GAME_ORIGIN on a dedicated host routed exclusively to the isolated game handler. Follow the [Studio checklist](studio.md) for media and optional encoding.
4. Check `/api/health`, instant guest play and the 37-game library. Use independent browsers to join a public round and a private one. Disconnect a player and rejoin, then verify a stale turn cannot overwrite a newer move. Finish a ranked match, claim a badge twice and check that the balance only changes once.
5. Verify opt-in visibility, friends, guestbooks, blocking, forum reports and moderator decisions with separate players. Submit media, approve as a different account, test a visitor view and then withdraw it. Check that a private profile file is never shown publicly. Review draft retention and content moderation before inviting public uploads.
6. Exercise test billing only in a disposable environment. Verify the optional integrations below and run the [device matrix](../mobile/README.md) before announcing those features. The default production configuration contains no role assignments, partner tokens, commerce credentials or optional Stream bindings.
7. Deploy only a reviewed build after migrations. Monitor Worker exceptions, rejected moves, socket reconnects, D1 query times, stuck review jobs and transfer attempts. If a regression appears, pause new campaign and payment activity, preserve webhooks for reconciliation, and roll back application code while preserving D1, R2 and Durable Object state. Keep records of transactions that occurred during the release. Avoid reversing schema changes under active writers.

## Competitions and coins

The Worker records each completed public, non-practice round once when both players are verified. Browser checkpoints, private tables, timed practice races, third-party results and local bot matches cannot issue rewards. The monthly standings and weekly cup count at most three rounds per opponent per UTC day. A win gives three points and a draw gives one. Ties favor fewer games, then alphabetical handles. Cup participation starts when both players have entered. Rankings reset at the UTC month boundary and on Mondays. No bracket, paid entry or automatic cash award is implied.

Achievements issue one receipt each. The shop includes six profile badges and allows one equipped badge per player. Coins cannot be transferred or cashed out. A refund or lost dispute can make a balance negative after spending. New purchases then require enough additional coins. Previously unlocked items stay in the wardrobe.

## Finance controls

- Finance and moderation are separate. FINANCE_IDS contains verified finance player IDs, comma-separated. CAMPAIGN_BUDGET_CENTS is a cumulative integer limit on reserved creator fees across all campaigns, including stopped and expired ones. It defaults to zero. Enter only funds actually committed by a sponsor. The app does not collect sponsor invoices or verify bank funding.
- A finance operator chooses a different public creator, ad label, maximum completions, player award and per-match fee in USD cents. Campaigns last seven days. Participation is voluntary and free. A claim needs an eligible match after enrollment, excludes the creator and is limited to one completion per campaign and one per opponent per player within 24 hours. Review suspected collusion before approval.
- The player receives cosmetic coins. Creator fees enter an independent pending ledger. Finance can approve or deny, then send a reviewed transfer. A creator cannot approve or send their own funds. Only approved, manually verified Connect destinations belong in the STRIPE_CONNECT_DESTINATIONS secret, a JSON object mapping immutable player IDs to Stripe account IDs. The ledger tracks transfers to connected accounts. Bank settlement and onboarding remain external.
- Keep PAYMENTS_MODE unset to disable checkout and transfers. Use `test` on a separate staging origin with a dedicated test D1, STRIPE_SECRET and STRIPE_WEBHOOK_SECRET. Use managed secrets. The database locks to one billing mode. Never promote test records to production. Live mode additionally requires the canonical HTTPS origin and live credentials. Prices in [shared/perks.ts](../shared/perks.ts) are proposed defaults for testing, 100 coins for $1.99 and 350 for $4.99. Approve pricing, refunds, account eligibility and creator terms before live activation.
- In Stripe configure the platform webhook at `/api/arcade/stripe/events` for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed`, `transfer.created` and `transfer.reversed`. Verify paid checkout, duplicate delivery, partial refunds, disputes and reversals against test balances. Redirecting back to the shop cannot issue credit.
- After an ambiguous transfer, inspect Stripe first. A retry after one minute and within 23 hours reuses the reserved destination, amount and idempotency key. Reconcile using the original transfer ID to read its status without sending money. If no transfer ID can be found after 23 hours, keep the attempt locked for review and wait for a verified event. Never create a new transfer to guess the outcome.
