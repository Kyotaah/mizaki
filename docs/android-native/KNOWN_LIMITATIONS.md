# Known limitations (honest list)

Native Phase 1–2 is implemented in CI; Phase 2.5 arrived with PR #55 (merged). None of the native features in this document is physical-device-verified. Limits that already exist:
- No Android SDK or network in the authoring sandbox. Compose code compiles only in CI. No emulator or device testing from here.
- Voice channels: no backend or RTC. Will show unavailable.
- Push notifications: no token storage or sender.
- Blocks, group DMs, message dedupe key, view-once media, per-device session list, account deletion: absent on main.
- Mochy: one device per account; presence expires after 90 s; needs notification access or browser/media sessions on the phone.
- Preferences are device-local on web, so cannot be mirrored.
- Decoration art must be redrawn natively (42 on main, more in #49).
- Worker rate limiting is per IP and per isolate; Worker re-validates JWT each call.
- `badges/scan` returns 503 unless `ROBLOX_API_KEY` is set. Roblox Plus detection does not exist.
- Two migrations share timestamp `20261208140000`. Works today; flag for ordering.
- Unverified: Supabase dashboard config, current prod data volumes, the stale Cloudflare build log (an old `previews` error; `wrangler.jsonc` now has it).

## Added in Phase 1.5 (design refinement)
- **Nothing here is device-verified.** No emulator or phone was used. Layout, glass, animation smoothness and font rendering are unchecked on real screens.
- Backdrop blur needs Android 12 (API 31) or newer. Older phones get a translucent surface without blur. Turning off "Glass effects" in Settings does the same.
- Decoration glow needs API 28 or newer. On API 26-27 the glowing parts are skipped, so those avatars look flatter than the web.
- Decoration rendering is close, not pixel-identical: radial gradients on non-square shapes and blur on whole groups are approximated (blur is applied per shape).
- Profile-wide particle effects (`profile_effect_id`: snow, petals, aurora and the other 19 recipes in `src/components/profile-effects/catalog.ts`) are not ported. The effect is simply not shown on Android yet.
- The sidebar layout starts at 840 dp wide, the web switches at 1024 px. Deliberate, because Android tablets and foldables are narrower in dp.
- Sign-up is one screen. The web has a multi-step flow.
- Display only: decorations can be seen but not bought or equipped on Android yet (Rozaki shop is Phase 6).
- Web quirk found, not fixed (the website is out of scope): in `pulse-aura` the twinkling star carries a `transform` attribute that the CSS animation replaces in Chromium, so on the web it twinkles at the top-left corner. Android composes both transforms, so it sits where the artist placed it. A web fix would wrap the star in a `<g transform>`. A test pins `pulse-aura` as the only case.
- Inter Variable is bundled (SIL OFL 1.1, license in `assets/licenses/`). The font file is about 120 KB.
- The sign-in key: the app accepts the new `sb_publishable_...` format. A live sign-in with the real key was never run from here.

## Added in Phase 2
- **Still nothing is device-verified.** Edit profile, Friends, Notifications and the tab badges are CI-compiled and unit-tested against fakes only.
- No blocking yet. It needs a new table; the draft is waiting for approval (`proposed-migrations/`).
- No push notifications. The inbox and badges refresh every 90 seconds while the app is open. Nothing arrives when the app is closed (FCM is Phase 7).
- The inbox rows don't open the server or message yet (servers arrive in Phase 3).
- Notification tab dot: the website puts its dot on the account button, which the Android layout doesn't have. The Home and Friends tab dots are the closest place. Deliberate difference.
- Username change needs the password typed in the app, like the website. If the Worker is unreachable it fails; nothing is stored locally.
- Avatar and banner uploads publish immediately after the Worker validates the image and attaches the public URL to the profile. Legacy requests already waiting in the moderation queue are not automatically migrated.
- The website saves the whole profile row in one go. Android saves only name, bio and appearance, and username and pictures separately. End result is the same; the request shapes differ.
- Friend search treats `_` as "any character", exactly like the website (it is a SQL wildcard).
- Profile colors use three sliders and swatches, no color wheel.


## Added in Phase 2.5 (PR #55, merged)
- Android activity detection requires the user to grant Usage Access in Android Settings and select which launcher-visible apps may be shared. The app reads foreground/background package events only; it does not read notification content, messages, accessibility trees, browser contents or other app data.
- Android reports the selected foreground app and a best-effort game/app category. It cannot report a game internal mode, match, party or server unless that game has its own integration.
- UsageStatsManager events and background execution vary across Android vendors. Battery optimization, permission revocation, device restart and background restrictions need physical testing on the target phone. No such device test is claimed yet.
- The Android monitor uses a visible special-use foreground service with a Stop action. Android may require notification permission for the visible control; denial blocks monitor startup in the current UI.
- The native app allow-list remains on-device. It is not synchronized with Web.
- Game SDK connector tokens are source-scoped and revocable, but publisher verification is not claimed. A player who pairs a connector is trusting that integration to report its own activity honestly.
- Manual custom status and all adapters rely on 90-second server expiry. An adapter that stops heartbeating without sending a clear update disappears automatically.
- Phase 2.5 Worker routes and SQL migration are in an unmerged PR. They are not live on the production Worker until the migration is applied and the code is deployed.

## Added after the #52 to #55 review
- Pictures are public the moment the Worker accepts them. There is no moderation step and no way to report from the app yet. Old pictures are not removed when you replace one, so storage on the free tier (1 GB) fills slowly. A cleanup (delete the previous file after a successful swap) is a small Worker change if you want it.
- The signed-release workflow and its new checks have never run. The first `android-v*` tag is the first test.
- An update downloads in the browser and Android checks the signature. The checksum in `mizaki-update.json` is not checked by the app.

## Added in Phase 3 (first slice: servers and chat)
- New messages arrive by polling every 3.5 seconds while a chat is on screen, so there can be a short delay, and nothing arrives when the app is closed (no push yet). A message deleted or edited by someone else can take about 20 seconds to change on screen.
- Attachments are not shown or sent. A message with files shows "N attachments. Open the website to view them." and cannot be deleted from the app.
- Not built yet: reactions, pins, search, a mention picker, the member list, roles and moderation screens, server settings and rotating invites.
- If the database refuses a message (slowmode, timeout, the 700 ms flood limit) the app shows the database's sentence. It does not show a countdown.
- Only text channels exist on `main`. Voice channels are not shown because there is no voice transport.
- A send that fails because the connection dropped may still have arrived. The app warns instead of retrying, because there is no idempotency key.
- Times use the phone's time zone and format. A timestamp the app cannot read sorts as the oldest instead of crashing the list.
- The Servers screens, chat screen and navigation compile and pass their unit tests in CI. Nobody has seen them on a device.

