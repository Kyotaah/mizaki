# MIZAKI Native (Android)

Genuine Kotlin + Jetpack Compose app. No WebView. Uses the existing MIZAKI Supabase project and Cloudflare Worker. The website is unchanged.

- Application ID: `com.mizaki.app` (keep stable; upgrades depend on it)
- Min Android 8.0 (API 26), target 35
- Plan and decisions: `docs/android-native/`

## Phase 1 (this build)
Working: sign in, create account (username/display name), resend confirmation email, encrypted session (Android Keystore AES-GCM), automatic token refresh, sign out, profile card on Home, Settings (theme: Auto/Dark/Midnight/AMOLED/Light, accent, reduce motion), custom drawn icons.

Not built yet: servers, chat, DMs, friends, notifications, Roblox, achievements, Rozaki, Mochy, updates. Each arrives in its own phase. There are no placeholder buttons for them.

Email confirmation links open the website's `/auth/verify` page, same as the web app. Confirm there, then sign in here.

## Build
CI (`.github/workflows/mizaki-native-android.yml`) runs unit tests and builds a debug APK artifact `mizaki-native-debug`.
Add the Supabase **publishable/anon** key as the Actions secret `MIZAKI_SUPABASE_ANON_KEY` (optionally `MIZAKI_SUPABASE_URL`). Without it the app builds but shows "no Supabase key" on the sign-in screen.
Never put `service_role`, Worker secrets or Mochy tokens in this app. CI fails if those patterns appear in `app/src`.

## Tests
`gradle -p android/mizaki-native :app:testDebugUnitTest` (JVM): validators, backoff, session expiry, error mapping, Auth API (fake transport), auth repository (refresh, offline, sign-out).
