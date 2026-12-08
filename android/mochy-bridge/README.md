# MIZAKI Mochy Bridge (Android alpha)

This small native Android companion connects to Mochy Music's exported AndroidX Media3 playback service. It is separate from the MIZAKI website because a browser tab cannot reliably keep a native media-session connection alive after Android backgrounds or suspends the tab.

## What this alpha does

- Connects to the installed Mochy Music MediaLibraryService using an explicit Android MediaBrowser connection.
- Reads current title, artist, album, artwork URI, play/pause state, position, and duration from the media session.
- Keeps the connection in a user-started foreground service while the screen is off or another app is open.
- Shows a persistent notification with a Stop action.
- Retries if Mochy is closed, unavailable, or restarts.

It does **not** upload music data, read Mochy or Discord login tokens, control playback, or publish a MIZAKI profile presence yet. Those are separate next stages and will require a secure MIZAKI API and explicit account authorization.

## Mochy compatibility

The connector targets the current Mochy application ID `com.mochy.mochymusic` (and its debug ID) and service class `com.mochyy.mochymusic.playback.MusicService`. The upstream service is exported and advertises the Media3 `MediaLibraryService` action.

The connector uses the Media3 1.7.1 session client to match Mochy's current Media3 dependency. Mochy is a beta app and may change its service contract; connection failure is handled without requesting notification-listener or accessibility access.

## Build

The GitHub Actions workflow builds a debug APK and uploads it as an artifact for Android installation:

```sh
gradle -p android/mochy-bridge :app:assembleDebug
```

Install the APK, open **MIZAKI Mochy Bridge**, grant notification permission, then tap **Start background connection**. Open Mochy and start a track. The bridge should show the current track and keep its notification active after you switch apps or turn off the screen.

## Background-service note

The app uses Android's `specialUse` foreground-service category with a service-level description because this is a persistent user-enabled media-session observer, not an audio player. Android documents this category for valid long-running use cases that do not fit another foreground-service type. A store-distributed release would need to justify this use case during policy review.

## Privacy

Track metadata is kept in this companion's private app preferences for this prototype. It is not sent over the network. Users can stop monitoring from the app or its ongoing notification.
