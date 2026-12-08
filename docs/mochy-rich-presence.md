# Mochy Music Rich Presence

## Decision

Build MIZAKI Rich Presence as an **opt-in Android companion integration**, not as a browser-only feature and not as a normal Mochy BYOS module.

Target behaviour: while Mochy keeps playing, including with its screen off or while another app is foregrounded, MIZAKI can show the user's current track, artist, album (when available), artwork (when accessible), and playing/paused state.

## What the current Mochy API exposes

The current `realidkroo/Mochy-Music` module API has module contracts for sources, lyrics, metadata, looks, surfaces, and service integrations. The service-integration contract covers things such as library browsing, listening history, search, and recommendations. The documented `MochyModule` lifecycle does not expose a general callback for every playback transition or current-player state.

Relevant upstream code:
- [MochyModule.kt](https://github.com/realidkroo/Mochy-Music/blob/main/modules/api/src/main/kotlin/com/mochyy/mochymusic/module/MochyModule.kt)
- [ServiceIntegration.kt](https://github.com/realidkroo/Mochy-Music/blob/main/modules/api/src/main/kotlin/com/mochyy/mochymusic/module/ServiceIntegration.kt)

That means a conventional module cannot currently be relied on to publish live now-playing state. Do not fake this with periodic catalog searches; they cannot reliably identify the track currently playing.

## Supported background path

Mochy currently declares an exported `.playback.MusicService` with Media3 `MediaLibraryService` and platform `MediaBrowserService` intent actions, and its service exposes a `MediaLibrarySession`.

Relevant upstream code:
- [AndroidManifest.xml](https://github.com/realidkroo/Mochy-Music/blob/main/app/src/main/AndroidManifest.xml)
- [MusicService.kt](https://github.com/realidkroo/Mochy-Music/blob/main/app/src/main/kotlin/com/mochyy/mochymusic/playback/MusicService.kt)
- [MediaLibrarySessionCallback.kt](https://github.com/realidkroo/Mochy-Music/blob/main/app/src/main/kotlin/com/mochyy/mochymusic/playback/MediaLibrarySessionCallback.kt)

Android Media3 supports external clients connecting to a `MediaLibraryService` through a `MediaBrowser`, which also acts as a `MediaController`. The player/session lives in a service separate from Mochy's Activity, so a companion can observe metadata and playback state without keeping Mochy's screen open. See the [Android background playback guide](https://developer.android.com/media/media3/session/background-playback) and [Media3 MediaBrowser reference](https://developer.android.com/reference/androidx/media3/session/MediaBrowser).

## Proposed implementation

1. Add a small Android companion application (or a native Android shell for MIZAKI) that explicitly connects to Mochy's Media3 service.
2. Ask the user to enable sharing in MIZAKI and start the companion's visible, user-controlled monitoring service. Show a persistent Android notification while monitoring is active.
3. Observe Media3 metadata and player state changes. Publish only track fields that are actually available; treat artwork as best-effort because some artwork URIs may not be readable by another app.
4. Send signed, short-lived presence updates to MIZAKI using the user's own authenticated session. Never ask for or reuse Mochy's Discord token.
5. Let users turn sharing off, disconnect, clear their current status, and choose Everyone, Friends, or Nobody visibility.
6. Expire stale presence automatically when the companion disconnects or stops reporting.

## Why the web app alone is not enough

MIZAKI is currently a React web app served by Cloudflare. A browser tab or installed PWA cannot depend on a permanent connection to another Android app's native media session after Android suspends the browser process. Background presence therefore requires a native companion component, or an upstream Mochy API specifically designed to forward now-playing events to third parties.

## Not implemented yet

This document records the researched architecture only. It does not claim a live Mochy connection, Android companion APK, database presence table, or working Rich Presence UI has been built. The next implementation stage needs a separate native Android project and a secure MIZAKI presence API.
