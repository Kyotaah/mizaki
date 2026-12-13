# MIZAKI Native (Android)

Genuine Kotlin + Jetpack Compose app. No WebView. Uses the existing MIZAKI Supabase project and Cloudflare Worker. The website is unchanged.

- Application ID: `com.mizaki.app` (keep stable; upgrades depend on it)
- Min Android 8.0 (API 26), target 35
- Plan and decisions: `docs/android-native/`

## Phases 1, 1.5 and 2 (this build)
Working: sign in, create account (username/display name), resend confirmation email, encrypted session (Android Keystore AES-GCM), automatic token refresh, sign out, profile card on Home, Settings (theme: Auto/Dark/Midnight/AMOLED/Light, accent, reduce motion), custom drawn icons.

Phase 1.5 (design refinement): the app now reads its look from the website. Four themes and five accents with the same colors, Inter Variable type, glass tab bar and sidebar with real backdrop blur on Android 12+, profile card, achievements page, and avatar decorations drawn from the web's own artwork and animations. Layout follows the web's breakpoints (see `design/Layout.kt`). **Not yet checked on a device**: see `docs/android-native/KNOWN_LIMITATIONS.md`.

Phase 2 (profile, friends, inbox): edit your profile (name, bio, colors, effect, layout, corners, live preview), change your username (password checked by the server), upload a new avatar or banner and publish it immediately after server-side validation, search and manage friends, and read mentions and replies with count dots on the tabs. Refreshes every 90 seconds while the app is open; there are no push notifications yet. **Not yet checked on a device or against the live Worker.**

Blocking is **not built**. It needs a new table, so the draft migration waits for approval: see `docs/android-native/proposed-migrations/README.md`.

Not built yet: servers, chat, DMs, blocking, Roblox, Rozaki, Mochy, updates, push. Each arrives in its own phase. There are no placeholder buttons for them.

Email confirmation links open the website's `/auth/verify` page, same as the web app. Confirm there, then sign in here.

## Build
CI (`.github/workflows/mizaki-native-android.yml`) runs unit tests and builds a debug APK artifact `mizaki-native-debug`.
Add the Supabase **publishable/anon** key as the Actions secret `MIZAKI_SUPABASE_ANON_KEY` (optionally `MIZAKI_SUPABASE_URL`). Without it the app builds but shows "no Supabase key" on the sign-in screen.
Never put `service_role`, Worker secrets or Mochy tokens in this app. CI fails if those patterns appear in `app/src`.

## Tests
`gradle -p android/mizaki-native :app:testDebugUnitTest` (JVM): validators, backoff, session expiry, error mapping, Auth API (fake transport), auth repository (refresh, offline, sign-out).
Phase 2 adds write-path tests (JSON and multipart bodies, rejected-write messages that never echo the request), profile and image rules, friends and notification queries, the web's HSL color math checked against values from the website's own code, and the edit-form rules.
Phase 1.5 adds parity tests that read the website's files (`src/styles/tokens.css`, `src/lib/profile.ts`, `src/lib/rozaki.ts`, `src/components/Glyph.tsx`, `src/styles/decorations.css`) and compare them with the Kotlin. Run them from the repo, not a copy of the module. `NewerJavaApiGuardTest` blocks Java 21 list methods that crash on Android before 15.

## Regenerating design data
Needs Node 20+ with `typescript`, `react` and `react-dom` installed (the website's own dev dependencies are enough, run `npm ci` at the repo root first).
- Decorations: `node android/mizaki-native/tools/gen-decorations.mjs` writes `app/src/main/assets/decorations/decorations.json`.
- Achievement glyphs: `node android/mizaki-native/tools/gen-glyphs.mjs` writes `design/GlyphData.kt`.
Tests fail if the glyph data is stale, if the decoration list differs from the website catalogue, or if the animation keyframes differ from `src/styles/decorations.css`. A change to the drawing of an existing decoration keeps the same id and is **not** detected: re-run the generator after touching `src/components/decorations`.
Font: Inter Variable, SIL Open Font License 1.1 (`app/src/main/assets/licenses/Inter-LICENSE.txt`).

## Proposed migrations (not applied)
`docs/android-native/proposed-migrations/` holds draft SQL for approval. The blocks draft has 37 behaviour checks. To re-run them you need a local Postgres 16 with the website's migrations loaded plus a small Supabase-like shim; set `PSQL` to your connection command, then `bash blocks.test.sh`. They have not been run on the real Supabase project.
