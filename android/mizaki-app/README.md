# MIZAKI for Android

The MIZAKI Android app. It shows the live MIZAKI site full screen, so every page, style and feature on the web is also in the app, and every web release reaches the phone without a new APK. Native code adds what a website cannot do on its own: reading Mochy Music in the background.

- Application ID: `com.mizaki.app`
- Minimum Android: 8.0 (API 26)
- Site: `https://mizaki.mizaki.workers.dev` (change with `MIZAKI_WEB_URL` at build time, HTTPS only)
- Desktop and the website are untouched. The app adds a tiny `window.MizakiNative` bridge and a `native-android` class on `<html>`, both ignored in a normal browser. Native commands use AndroidX WebKit's origin-allowlisted `WebMessageListener` and document-start script; there is no `addJavascriptInterface` fallback. Messages are accepted only from the exact HTTPS MIZAKI origin and top-level frame. Older WebViews without both required features retain the web experience but do not expose native-only controls.

## What the app does

- Full-screen WebView with the system bars matched to your MIZAKI theme (dark, midnight, AMOLED, light).
- Safe areas handled natively: status bar, display cutout, gesture bar and keyboard never cover the page.
- Attachments, photos and voice messages: file picker and microphone (asked only when needed).
- Downloads, Back button history, links to other sites open in your browser, MIZAKI links open in the app.
- Offline screen with Try again. It reconnects by itself when the network returns.
- Mochy Music rich presence built in. No companion app, no pairing code to type.

## Mochy detection

Two layers feed one decision engine (`PresencePolicy`, unit tested):

1. **Direct connection.** MIZAKI finds Mochy's Media3 service by asking Android which apps publish a media service and keeping the ones named Mochy, so it still works if Mochy renames a class. Event driven, exact metadata, reconnects with backoff.
2. **Android media controls (optional).** If you turn on notification access, MIZAKI also reads Mochy's media session through the system. This catches Mochy builds that only publish a plain `MediaSession`. The listener service never reads notification text.

The decision engine:

- sends right away on a new song, play or pause, or a seek, and waits 0.7 s after a track change so skipping through songs sends one update
- extrapolates position instead of polling the player
- sends a heartbeat every 30 s while playing (20 s buffering, 45 s paused), safely under the Worker's 90 s expiry
- clears your status when playback stops, and after 10 minutes paused, and re-announces when you press play
- retries failures with 4 s, 8 s, 16 s... backoff, capped at 2 minutes
- keeps the best reading when both layers disagree: playing beats paused, a direct connection beats the system session

### Linking

Settings, Connections, **Link**. The page asks the Worker for a one-time code and hands it to the app. The app trades it for its own revocable device token and keeps that token encrypted with Android Keystore. Your MIZAKI sign-in is never given to native code, and neither are Mochy or Discord logins. The Worker stores only a hash of the token. **Disconnect** in Settings revokes it.

Sharing stays off until you turn on **Share listening activity** in Settings, and you choose who can see it.

## Build

GitHub Actions builds a debug APK on every pull request that touches this folder (`.github/workflows/mizaki-app-android.yml`): download `mizaki-app-debug` from the run's Artifacts and install `app-debug.apk`. Android will ask you to allow installing from your browser or file manager the first time.

Locally: `gradle -p android/mizaki-app :app:testDebugUnitTest :app:assembleDebug` (JDK 17, Android SDK 35).

No release signing is set up. This is a debug-signed APK for sideloading.

## Not included yet

- Push notifications while the app is closed (the website's notification API does not run in a WebView).
- Starting Mochy listening automatically after a reboot. Open the app once after restarting the phone.
- Voice and video calls.

## Status

The Mochy decision logic has JVM unit tests that pass. The Android code (WebView shell, Media3 and media-session detectors, service) has been written against the Android APIs but has not been compiled in CI or run on a device yet. Expect to fix small things on the first build, and check on a real phone: link, play a song in Mochy, lock the screen, confirm your public profile updates, then pause, skip and stop.
