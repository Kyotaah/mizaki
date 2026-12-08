# MIZAKI Mochy Bridge (Android alpha)

The MIZAKI Mochy Bridge is a separate Android companion. It connects to Mochy Music's exported AndroidX Media3 playback service so MIZAKI can show your current song even while Mochy is in the background or your screen is off.

## What it does

- Connects to Mochy's `MediaLibraryService` with an explicit `MediaBrowser`.
- Reads the current title, artist, album, artwork URI and playback state.
- Keeps monitoring in a user-started foreground service with an ongoing Android notification and Stop action.
- Sends a small playback heartbeat to MIZAKI only after you explicitly enable listening activity sharing in MIZAKI Settings.
- Automatically reconnects when Mochy restarts and clears stale activity when the session ends or disconnects.

## Pair the bridge

1. Sign in to MIZAKI in your browser.
2. Open **Settings → Connections**.
3. Select **Generate pairing code**. The code is one-time and expires after five minutes.
4. Open **MIZAKI Mochy Bridge** on Android.
5. Paste the code into **Link to your MIZAKI account** and tap **Link MIZAKI account**.
6. Return to MIZAKI Settings → Connections and turn on **Share listening activity**.
7. Choose who can see it: **Everyone**, **Friends**, or **Nobody**.
8. In the companion, tap **Start background connection**, grant notification permission, then play music in Mochy.

The public profile displays the track only when your sharing toggle is on and the viewer is permitted by your visibility setting. Friends means accepted MIZAKI friendships, not merely followers or server members.

## Privacy and security

- Pairing uses a one-time random code. The Worker stores only its SHA-256 hash and consumes the code when it is exchanged.
- The long-lived companion credential is returned only once and stored locally encrypted with Android Keystore. MIZAKI stores only a hash of that credential.
- The companion never receives your Supabase session, Mochy account login, Discord login token, or private library access.
- The companion sends only track title, artist, album, playback state, duration, position and a best-effort HTTPS artwork URL.
- Playback data expires from profile visibility after 90 seconds without a fresh heartbeat.
- You can pause sharing in MIZAKI Settings or disconnect the device to revoke its token. The companion also has a Stop action in its ongoing notification.

## Build and install

GitHub Actions builds a debug APK and uploads it as the `mizaki-mochy-bridge-debug` artifact on the **Mochy Bridge Android** workflow.

The Now Playing panel also reports whether MIZAKI accepted the latest track update. “Connected to Mochy” means the media session is connected; the separate upload line confirms whether MIZAKI received the track.

For local development:

```sh
gradle -p android/mochy-bridge :app:assembleDebug
```

Install `android/mochy-bridge/app/build/outputs/apk/debug/app-debug.apk`, open the bridge, pair it as above, then start the background connection.

## Mochy compatibility

The connector targets package `com.mochy.mochymusic` (plus its debug package) and service `com.mochyy.mochymusic.playback.MusicService`. It uses Media3 1.7.1 to match the currently inspected Mochy dependency. Mochy is beta software and may change its service contract; this bridge will show a reconnect message if the session becomes unavailable.

## Important limitations

The APK build is automated, but live device behavior still needs testing on the installed Mochy version and the phone's Android battery-management settings. Some manufacturers may stop background services aggressively; keep the bridge's ongoing notification enabled and allow its background activity if Android asks.
