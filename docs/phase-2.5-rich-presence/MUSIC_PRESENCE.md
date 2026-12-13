# MIZAKI Music Presence

## Current implementation

MIZAKI's native Android app can read active media sessions that Android exposes through
`MediaSessionManager`. The user must explicitly enable **Auto-detect music apps** and
grant MIZAKI access under Android's **Notification Access** settings.

The listener reads only published media-session fields:

- Player application label and package name
- Track title, artist, and album
- Playback state and playback position
- Duration and an optional HTTPS artwork URI

It does not inspect notification text, messages, accessibility trees, screens, browser
pages, or another app's private storage. It does not control playback.

Not every player publishes a complete media session. A missing or incomplete session
cannot be reliably inferred by MIZAKI. Sessions from non-music media apps may also appear
because Android's active-session API is not a music-only catalogue.

## Sharing and privacy

- Detection is off by default and is separately opt-in on the Android device.
- The existing MIZAKI Rich Presence master switch and audience settings remain authoritative.
- MIZAKI sends track metadata to its authenticated Worker only while Rich Presence sharing
  is enabled.
- The Worker applies the account's existing Everyone / Friends / Nobody audience policy.
- Music presence expires automatically if updates stop.
- Disabling music detection clears the active music card on the next listener refresh;
  disabling Rich Presence clears all shared activity immediately.
- No lyric text is stored in Supabase or sent to the Worker.

Android describes Notification Access as a system-level permission. MIZAKI's listener does
not consume notification content; it calls only Android's active media-session APIs.

## Lyrics

Automatic lyric matching and synchronization are a planned follow-up, not enabled in this
change. The existing public-profile LRCLIB fetch/display has been removed so MIZAKI does not
republish third-party lyric text to profile visitors without confirmed display rights.

A future lyrics provider must have terms or a licence that permit the intended in-app display.
Once that is confirmed, the app can match by title, artist, album and duration; parse line
timestamps and word-level timing when available; and synchronize locally against the
media-session playback position. Lyrics should remain device-local unless a separate,
explicitly licensed sharing feature is designed.

## Testing requirements

Test on a physical Android device with multiple media players:

1. Enable Rich Presence sharing.
2. Enable Auto-detect music apps and grant Notification Access.
3. Start playback in one supported player and verify the correct app and track are shown.
4. Pause, resume, seek, and switch players; verify the card follows the active session.
5. Disable music detection and confirm the music card clears.
6. Turn off the master Rich Presence switch and confirm no activity remains visible.

Do not assume support for a player until its media-session metadata has been verified on
a real device. Battery-management behavior can vary by Android vendor.
