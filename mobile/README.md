# NGG for StingJS

The first native game is Tic-Tac-Toe. The app uses StingJS buttons, text inputs and native views. It shares the versioned room client with the web app. It has no embedded web app, creator code or store. The other 36 games remain in the mobile browser arcade.

## Build the client

Run `pnpm test:native` from the NGG root with Node 24, npm and Git. The build pins a revision of [StingJS](https://github.com/chrisbirster/stingjs) and installs its locked workspace without dependency lifecycle scripts. Set STING_SOURCE to the path of a local Git clone containing the revision to use an existing checkout. The generated project lives under `.build/sting-ngg/examples/ngg`. Rebuild from these sources after changes. Edits to the generated app are discarded on each build.

The default API is the NGG workers.dev release. Set `NGG_NATIVE_ORIGIN=https://ngg.gg` when the canonical site is ready. Each host accepts only the configured HTTPS endpoint and fixed arcade paths. Cookies live in process memory and are never passed to JavaScript. A cold launch requires a fresh sign-in to recover verified rooms. Native sign-in uses an explicit paste of the original email link in the requesting app session. There is no automatic email link handoff. The Worker only allows sending on its configured auth origin.

The smoke test runs the compiled JavaScript against two simulated Sting bridges. It covers guest setup, room creation, a move with its revision, a socket frame, wrong-origin link rejection, the sign-in flow and logout. It cannot detect Swift or Kotlin compiler errors, platform permissions, device networking or layout issues.

## Device release matrix

- Open the generated `android` directory in Android Studio with a compatible Gradle installation, JDK 17 and SDK 36. Build the debug app. Release signing must be supplied by the release owner.
- On a Mac open the generated `ios/StingHelloWorld.xcodeproj` in Xcode. This is the pinned host project's internal name. The app display name is NGG Arcade and the bundle identifier is gg.ngg.arcade. Configure development signing for a device.
- Test one current Android phone and one iPhone, and repeat each direction with a separate browser player. Create an invite, join, finish a game, vote for a rematch and confirm the scores. Background the app, move from the browser, then return and verify the refreshed board before moving. Check offline recovery with Refresh.
- On an enabled mail host, sign in inside the requesting app using a controlled test email. Verify existing member history and guest adoption separately. Check a second device, logout, expiration and that a sign-in link cannot be replayed. Confirm no token or cookie appears in logs.
- Check accessibility labels, text scaling, rotation, interruption, backgrounding, restore and slow networks. Complete signing, store artwork, privacy disclosures and beta distribution separately. The build does not sign or release store binaries.
