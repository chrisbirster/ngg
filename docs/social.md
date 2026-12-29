# Profiles and community

The Cloudflare Worker serves public profiles at `/u/handle` and the community at `/social`. Apply the complete D1 migration set before using the new release. The social tables start at `0003_social.sql`. Public profiles also use Studio releases in `0005_studio.sql` and equipped items from `0006_rewards.sql`. Existing players start private and keep their guest progress.

## Player walkthrough

1. Sign in, open **Friends → Settings** and choose a permanent handle. Enable **Publish my profile** to take part in the community. Online presence and public guestbook access are independent choices. Edit your bio, theme and favorite games at `/profile`.
2. Ask another player to visit the profile URL and request a friendship. Only the recipient can accept. Following is one-way and grants no messaging privileges.
3. Under **Friends**, pin up to eight accepted friends and reorder them with the arrows. Invite a friend to play from a game room, then choose a recipient and explicitly send the message.
4. Start or reply to a forum thread. New activity can be reviewed in **Alerts**. Authors can close their threads and remove posts. Owners can remove guestbook entries. Report a post or a profile to the moderation queue, or block a player to remove their friendship, pins and follows in both directions.

## Public artwork and song

After a moderator publishes your Studio image or music track, choose **Friends → Settings → Spotlight your work**. Pick your cover art and profile song there. Each selection takes effect immediately. Choosing your theme or no music removes the relevant selection. Guests press play to hear a song.

The player and background use the Studio asset endpoint. Both the selection and profile reads check the owner, format, visibility and release state. A removed or withdrawn work disappears from the profile on reload. The selected theme is always behind the cover as a fallback. Files uploaded privately through **Customize** cannot appear here unless you separately submit and publish them in Studio.

## Privacy and moderation

Only verified members may publish. Guest sessions can read public pages. Opting out hides shared profile data and forum contributions and disables messaging until the player opts in again. Presence uses a visible-tab heartbeat once per minute and expires after 125 seconds. Private wallpaper, private songs, personal notes, email addresses, account IDs and save data do not appear in public responses. Profile links, posts and game invitations use structured identifiers. Plain text is rendered as text. The original editable sample remains at `/profile/pixelvixen` for guests.

Blocks apply to the authenticated session. Public pages remain public to other accounts and guests. Removing a friend hides the conversation until both people accept a new friendship. Private messages are stored in D1 and are not end-to-end encrypted. Moderators can see the specific private message a participant reports. Open messages refresh every eight seconds and display the most recent sixty entries.

Set the Worker secret `MODERATOR_IDS` to a comma-separated list of trusted, verified player IDs. No role is granted by default. Keep the IDs out of static assets and source control. Reports can be reviewed at `/social?tab=moderation`. Each decision records the moderator, verdict and time. Blocking or suspending someone does not delete their underlying records.

## Verification

Run `pnpm build:arcade` and `node --experimental-strip-types --test test/social.test.ts`. The test starts an isolated local Worker and seeds test-only identities. It covers private defaults, case-insensitive uniqueness, guest write denial, friendship consent, Top 8 validation, posts, thread locks, guestbook deletion, messages, alert read state, moderation permissions, blocking, suspension, reinstatement, published media ownership, and the withdrawal fallback.
