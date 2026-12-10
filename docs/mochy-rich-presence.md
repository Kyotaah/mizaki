# Mochy Music Rich Presence

## Integration choice

MIZAKI uses a separate, opt-in Android companion instead of a normal Mochy BYOS module or a browser-only bridge.

The inspected Mochy module API covers source, lyrics, metadata, appearance and service-integration features, but does not currently expose a general callback for live player transitions. Mochy's app does expose a Media3 `MediaLibraryService` through its exported `.playback.MusicService`, so an external MediaBrowser can observe playback state without keeping Mochy's Activity visible.

Upstream references:
- [Mochy AndroidManifest.xml](https://github.com/realidkroo/Mochy-Music/blob/main/app/src/main/AndroidManifest.xml)
- [Mochy MusicService.kt](https://github.com/realidkroo/Mochy-Music/blob/main/app/src/main/kotlin/com/mochyy/mochymusic/playback/MusicService.kt)
- [Mochy MediaLibrarySessionCallback.kt](https://github.com/realidkroo/Mochy-Music/blob/main/app/src/main/kotlin/com/mochyy/mochymusic/playback/MediaLibrarySessionCallback.kt)
- [Android Media3 background playback](https://developer.android.com/media/media3/session/background-playback)

## Current implementation in MIZAKI

The first native companion is in `android/mochy-bridge/`. It connects to Mochy package `com.mochy.mochymusic` (debug package `com.mochy.mochymusic.debug`) and service `com.mochyy.mochymusic.playback.MusicService`.

The web integration adds:

- **Settings → Connections** for pairing, the master sharing toggle, Everyone/Friends/Nobody visibility and device disconnect.
- A one-time random pairing code that expires after five minutes.
- A bridge credential that is returned only to the companion once. MIZAKI stores only its SHA-256 hash; Android stores the credential encrypted with Android Keystore.
- A Worker endpoint for short-lived track updates. It accepts only a valid linked device token and only writes current playback when sharing is enabled.
- A `mochy_presence` table with row-level security. Visibility is checked in the database: owner, Everyone, or accepted Friends according to the owner's setting.
- A public-profile listening card that polls for unexpired data and does not show private presence to unauthorized viewers.
- A profile player card with album art, playback progress and a compact synced-lyrics preview. Lyrics are matched by track and artist through LRCLIB; Mochy's selected in-app provider and private lyric cache are not exposed by its external Media3 session, so the profile cannot guarantee it will show the exact translation or provider variant selected inside Mochy.
- Automatic expiry after 90 seconds without a fresh heartbeat.

## Built into the MIZAKI Android app

`android/mizaki-app` makes the companion unnecessary. It runs the same detection inside the MIZAKI app, adds a second detection layer (Android media sessions, optional notification access), links with one tap from Settings and uses a tested decision engine for when to send, clear and retry. The Worker API is unchanged. The standalone `android/mochy-bridge` app still works. See `android/mizaki-app/README.md`.

## Pairing and privacy flow

1. The signed-in member generates a code in MIZAKI Settings.
2. The Android companion exchanges it for a dedicated device token; the web session is never transferred to Android.
3. The user enables sharing and selects visibility in MIZAKI.
4. The companion sends title, artist, album, playback state, duration, position and best-effort artwork URL while its visible foreground service is active.
5. Disabling sharing clears current status. Disconnect revokes the linked token and clears the status.

The bridge does not read Mochy or Discord authentication tokens, request notification-listener access, request accessibility access or inspect Mochy's private library. Android's ongoing foreground-service notification offers an immediate Stop action.

## Device validation still required

GitHub Actions can compile the debug APK but cannot confirm behavior on a physical phone. The remaining manual checks are: pair from MIZAKI Settings, play a track in Mochy, turn the screen off, verify the MIZAKI profile updates, pause/skip/stop playback, and verify the presence disappears when sharing is disabled or the bridge stops reporting. Vendor battery restrictions may require the user to allow the companion to remain active in the background.
