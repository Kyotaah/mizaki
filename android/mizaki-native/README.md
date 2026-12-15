# MIZAKI Native (Android)

Genuine Kotlin + Jetpack Compose app. No WebView. Uses the existing MIZAKI Supabase project and Cloudflare Worker. The website is unchanged.

- Application ID: `com.mizaki.app` (keep stable; upgrades depend on it)
- Min Android 8.0 (API 26), target 35
- Plan and decisions: `docs/android-native/`

## Phases 1, 1.5 and 2 (current native baseline)
Working: sign in, create account (username/display name), resend confirmation email, encrypted session (Android Keystore AES-GCM), automatic token refresh, sign out, profile card on Home, Settings (theme: Auto/Dark/Midnight/AMOLED/Light, accent, reduce motion), custom drawn icons.

Phase 1.5 (design refinement): the app now reads its look from the website. Four themes and five accents with the same colors, Inter Variable type, glass tab bar and sidebar with real backdrop blur on Android 12+, profile card, achievements page, and avatar decorations drawn from the web's own artwork and animations. Layout follows the web's breakpoints (see `design/Layout.kt`). **Not yet checked on a device**: see `docs/android-native/KNOWN_LIMITATIONS.md`.

Phase 2 (profile, friends, inbox): edit your profile (name, bio, colors, effect, layout, corners, live preview), change your username (password checked by the server), upload a new avatar or banner and publish it immediately after server-side validation, search and manage friends, and read mentions and replies with count dots on the tabs. Refreshes every 90 seconds while the app is open; there are no push notifications yet. **Not yet checked on a device or against the live Worker.**

Blocking is **not built**. It needs a new table, so the draft migration waits for approval: see `docs/android-native/proposed-migrations/README.md`.

Phase 3, first slice (branch `native/phase-3`): a Servers tab (your servers, discover, create, join with a code or link, leave) and text-channel chat (history, replies, edit, delete, links, copy invite). New messages arrive by polling every few seconds while a chat is open. **Not yet checked on a device.** Attachments, reactions, pins, search, the member list and moderation screens are still to come.

Not built yet: DMs, blocking, Roblox, Rozaki and push. Each arrives in its own phase. There are no placeholder buttons for them.

## Phase 2.5 — Rich Presence (PR #55, merged)
The cross-platform Rich Presence system arrived in one PR (#55, merged): shared Worker API/schema, global sharing and Everyone/Friends/Nobody visibility, Web profile activity cards, native Settings and profile activity, manual status, Mochy bridge controls, Android foreground app detection with Usage Access and an on-device allow-list, and a paired game SDK contract. Android monitoring shows a persistent notification with Stop. It reports only the selected foreground app name/category; actual in-game details require a game integration. Sharing defaults off and activity expires after 90 seconds. The migration is not yet applied and the PR is not merged/deployed. CI does not replace testing on a physical Android device.

Email confirmation links open the website's `/auth/verify` page, same as the web app. Confirm there, then sign in here.

## Android app updates

The app checks the latest published GitHub Release at launch. When a newer release exists, Settings shows its version and a download link. The APK opens in the browser; Android's installer asks you to confirm the update. MIZAKI never installs packages silently.

Releases are created by pushing a tag such as android-v1.2.3. The workflow builds a signed APK and publishes mizaki-update.json plus the APK. It stops with an error until the four signing secrets below are configured.

### One-time release signing setup

Create one long-lived Android release keystore and keep a private backup. Never commit it or send it in chat. Example command on a machine with the JDK:

```sh
keytool -genkeypair -v -keystore mizaki-release.jks -alias mizaki -keyalg RSA -keysize 4096 -validity 10000
base64 -w 0 mizaki-release.jks
```

Add the Base64 output and the values chosen during key generation as repository Actions secrets:

- MIZAKI_RELEASE_KEYSTORE_BASE64
- MIZAKI_RELEASE_STORE_PASSWORD
- MIZAKI_RELEASE_KEY_ALIAS
- MIZAKI_RELEASE_KEY_PASSWORD

Use that exact keystore for every future release. Losing or changing it prevents Android from accepting later APKs as updates. Do not paste the keystore or its passwords into source files.

First signed release migration: existing test APKs were built as CI debug builds and do not have this permanent release identity. Android may reject the first signed release as an in-place update. Back up anything stored only on the phone before replacing the test build; removing it may sign you out and reset local preferences. Supabase-backed account/profile data remains on the service.

## Build
CI (`.github/workflows/mizaki-native-android.yml`) runs unit tests and builds a debug APK artifact `mizaki-native-debug`.
Add the Supabase **publishable/anon** key as the Actions secret `MIZAKI_SUPABASE_ANON_KEY` (optionally `MIZAKI_SUPABASE_URL`). Without it the app builds but shows "no Supabase key" on the sign-in screen.
Never put `service_role`, Worker secrets or Mochy tokens in this app. CI fails if those patterns appear in `app/src`.

## Tests
`gradle -p android/mizaki-native :app:testDebugUnitTest` (JVM): validators, backoff, session expiry, error mapping, Auth API (fake transport), auth repository (refresh, offline, sign-out).
Phase 2 adds write-path tests (JSON and multipart bodies, rejected-write messages that never echo the request), profile and image rules, friends and notification queries, the web's HSL color math checked against values from the website's own code, and the edit-form rules. Phase 2.5 adds the foreground activity reducer and shared presence Worker tests (in PR #55).
Phase 1.5 adds parity tests that read the website's files (`src/styles/tokens.css`, `src/lib/profile.ts`, `src/lib/rozaki.ts`, `src/components/Glyph.tsx`, `src/styles/decorations.css`) and compare them with the Kotlin. Run them from the repo, not a copy of the module. `NewerJavaApiGuardTest` blocks Java 21 list methods that crash on Android before 15.

## Regenerating design data
Needs Node 20+ with `typescript`, `react` and `react-dom` installed (the website's own dev dependencies are enough, run `npm ci` at the repo root first).
- Decorations: `node android/mizaki-native/tools/gen-decorations.mjs` writes `app/src/main/assets/decorations/decorations.json`.
- Achievement glyphs: `node android/mizaki-native/tools/gen-glyphs.mjs` writes `design/GlyphData.kt`.
Tests fail if the glyph data is stale, if the decoration list differs from the website catalogue, or if the animation keyframes differ from `src/styles/decorations.css`. A change to the drawing of an existing decoration keeps the same id and is **not** detected: re-run the generator after touching `src/components/decorations`.
Font: Inter Variable, SIL Open Font License 1.1 (`app/src/main/assets/licenses/Inter-LICENSE.txt`).

## Proposed migrations (not applied)
`docs/android-native/proposed-migrations/` holds draft SQL for approval. The blocks draft has 37 behaviour checks. To re-run them you need a local Postgres 16 with the website's migrations loaded plus a small Supabase-like shim; set `PSQL` to your connection command, then `bash blocks.test.sh`. They have not been run on the real Supabase project.
