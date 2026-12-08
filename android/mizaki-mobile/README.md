# MIZAKI Mobile (Android)

A native Android application for MIZAKI, built separately from the existing React desktop website.

- Application ID: `com.mizaki.mobile`
- UI: Kotlin + Jetpack Compose
- Minimum Android: 8.0 (API 26)
- Backend: the existing MIZAKI Supabase project
- Desktop site: unchanged; this app does not modify the web routes or styles

## Build

The GitHub Actions workflow `.github/workflows/mizaki-mobile-android.yml` builds a debug APK on pull requests and on pushes to `main` that touch this app.

For live account access, add the Supabase **publishable/anon** key as a repository Actions secret:

1. Open the GitHub repository Settings.
2. Open Secrets and variables → Actions.
3. Create a repository secret named `MIZAKI_SUPABASE_ANON_KEY`.
4. Paste the Supabase publishable/anon key (not the service-role or secret key).
5. Optionally add `MIZAKI_SUPABASE_URL` if the project URL changes.

The project URL has a safe default for the current MIZAKI Supabase project. The anon key is intentionally not committed to source control. The app build remains possible without it, but authentication and database-backed screens will show a configuration message until the key is supplied and the APK is rebuilt.

Never put `SUPABASE_SECRET_KEY`, `service_role`, Cloudflare Worker secrets, or Mochy bridge tokens into this mobile app.

## First native milestone

The first native milestone provides:
- Email/password sign-in and account creation through the existing Supabase Auth project
- Android Keystore AES-GCM encryption for the locally persisted session
- Profile display, display-name and bio editing
- Server membership list
- Friend search, sending requests, accepting and cancelling pending requests
- Active public achievement catalogue and the member's earned achievement state
- Native navigation, animated screen transitions, mobile-first layouts and dark styling

## Staged native migration

The app is deliberately being migrated in working slices. During this first milestone, the existing web app remains the fallback for features not yet fully native:
- Direct messages and live chat
- Server channels, roles, moderation, media and voice messages
- Profile Studio, approved media uploads, decorations and avatar effects
- Rozaki wallet, daily check-in and Shop purchases
- Full Roblox verification and Roblox badge refresh controls
- Mochy Music pairing, playback sync, rich presence and lyrics controls
- Admin Studio, account security, notification preferences and theme settings

The temporary hand-off screens open the existing MIZAKI web route. They do not create a second database or a second user identity. These sections can be replaced with native screens without changing the desktop website.
