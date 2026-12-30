# Creator Studio

Open `/studio` to search releases by title, creator, description or credits. Sort by newest or most liked, filter by media type and open a creator’s shelf at `/studio?creator=HANDLE`. Visitors can watch and play without providing an email. Verified members can save a playlist, like and rate other creators’ work, and flag a release or comment. A public handle is required for submissions and comments. Following shows releases from accounts followed in the social directory.

## Creator workflow

1. Publish your handle in **Friends → Settings**. Use **Studio → Create** and choose a format. **Meme Lab → Open in Studio** also carries the current PNG into this tab for up to an hour. The transfer stays in browser storage until you save the draft.
2. Enter a title, description and credits. Confirm permission, then save your draft. A failed upload can be resumed from **My work**. Once attached, the file and its metadata are immutable. A new version requires a new draft.
3. Preview your work and submit it. Only another verified account listed in the Worker’s private `MODERATOR_IDS` setting can approve it. A creator can withdraw a draft, pending submission or public release. Declined work includes the reviewer’s reason.
4. Reviewers use **Review queue** to inspect and publish submissions and resolve reports. The database records status transitions, actor IDs and decisions. Taking a profile private, blocking a viewer or suspending an author hides their work from ordinary viewers. Downloaded copies cannot be recalled.

| Format | Input | Maximum |
| --- | --- | --- |
| Game | Self-contained HTML with inline JavaScript and CSS | 4 MiB |
| Art or meme | PNG, JPEG, GIF, WebP | 8 MiB |
| Music | MP3, WAV, Ogg | 20 MiB |
| Video or animation | Browser-playable MP4 and WebM. Animation also accepts GIF and WebP. | 24 MiB |

The Worker streams uploads under random immutable keys in private R2, checks byte signatures before referencing a file, and serves approved media through authenticated byte-range requests. Originals play with browser codec support. Adaptive playback is opt-in. There is no automated malware scan, archive unpacking or payment for uploads. Reviewers should check playback, credits and content before approval. The deployment needs a retention policy for old drafts and withdrawn files.

## Isolated game hosting

Route a **dedicated hostname** to the same Worker. Set `GAME_ORIGIN` to that HTTPS origin and `AUTH_ORIGIN` to the primary arcade HTTPS origin, both without trailing slashes. Keep the game hostname free of other apps, cookies and user data. Configure `MODERATOR_IDS` as a comma-separated list of trusted player IDs in the Worker environment. No reviewer is granted by default.

The arcade never serves creator HTML. Each launch requests a one-use 60-second ticket tied to a release state. Only a frame navigation to the isolated hostname may redeem it. Both the iframe and the response sandbox scripts without same-origin privileges. The frame policy permits inline scripts and styles, data images and embedded media. Network requests, forms, child frames and top navigation are restricted. Games must run without portal credentials. Launch and game approval fail closed when isolation is unconfigured.

Apply local migrations and build the arcade first. For local testing use separate local hostnames with the same Wrangler process. Open the arcade at `http://127.0.0.1:8787` and set `GAME_ORIGIN` to `http://localhost:8787` for that test. Ports alone do not isolate cookies. Never enable local test email in a hosted environment.

Run `node --experimental-strip-types --test test/studio.test.ts` after building the arcade. The test creates disposable local D1 and R2 storage with a creator, reviewer, reader and guest. It covers private draft access, immutable uploads, authorization, video seeking, playlists, reports, visibility and one-use game launches.

## Optional adaptive video playback

R2 remains the default for all media. For a newly approved video or video animation, an operator can enable a second player using [Cloudflare Stream](https://developers.cloudflare.com/stream/manage-video-library/bindings/) and [Queues](https://developers.cloudflare.com/queues/configuration/configure-queues/). This integration is disabled in the supplied configuration. It has no automatic backfill. Test on a separate Cloudflare environment first and account for Stream storage, viewing and Queue usage.

Apply migration `0008_video.sql`. Enable Stream and create a dedicated Queue in the same account. Merge these entries into that environment’s Wrangler configuration. Replace the example customer code with the lowercase alphanumeric portion between `customer-` and `.cloudflarestream.com` on that account’s Stream player URL. Keep the existing cron trigger.

```json
{
  "stream": { "binding": "STREAM" },
  "vars": { "STREAM_CUSTOMER_CODE": "replacewithcustomercode" },
  "queues": {
    "producers": [{ "binding": "VIDEO_QUEUE", "queue": "ngg-studio-video" }],
    "consumers": [{
      "queue": "ngg-studio-video",
      "max_batch_size": 1,
      "max_concurrency": 1,
      "max_retries": 35
    }]
  }
}
```

- A moderator’s approval records a job for a visible release. Only the Studio work ID enters the queue. The consumer checks publication and author visibility again, reserves a [signed-only direct upload](https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/) and transfers the original from private R2. Drafts, pending releases and private profile uploads never use this path.
- The consumer handles one file of up to 24 MiB at a time. A delivery with an existing reservation checks that upload instead of uploading again. Processing polls every 30 seconds for up to 15 minutes. Three reservations are the maximum per job. The optional rendition supports up to four minutes. Unsupported files and longer videos retain their original player.
- After processing, reload the release and choose **Switch to adaptive quality**. The Worker checks publication, visibility, suspension, mutual blocks and Stream’s signed-only setting before issuing a [five-minute playback link](https://developers.cloudflare.com/stream/viewing-videos/securing-your-stream/). The link is a bearer credential. Do not log or share it. Choose **Use original video** if it expires or playback fails.
- Withdrawal or removal immediately stops new links and queues deletion of the Stream copy. Already issued links can work until expiry. The existing scheduled job also requeues up to 50 stale jobs or hidden releases per run, including private or suspended profiles. A restored profile retains R2 playback after the Stream copy has been removed.
- For shutdown, drain the queue and review remaining `studio_video` IDs before removing the bindings. Existing Stream copies still occupy storage until deleted. Keep the R2 bucket private throughout.

Run `node --experimental-strip-types --test test/video.test.ts` for offline coverage using SQLite and simulated Stream, Queue and R2 bindings. A live Stream encoding and browser playback test requires a provisioned staging account.
