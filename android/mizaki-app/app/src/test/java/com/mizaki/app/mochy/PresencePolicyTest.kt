package com.mizaki.app.mochy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PresencePolicyTest {
    private fun track(
        title: String = "Song",
        playback: Playback = Playback.PLAYING,
        position: Long = 0L,
        at: Long = 0L,
        source: Source = Source.MEDIA_BROWSER,
    ) = Track(title, "Artist", "Album", playback, 200_000L, position, "", source, at)

    private fun sentOf(track: Track, at: Long, pausedSince: Long? = null) =
        PresencePolicy.Sent(track, at, pausedSince)

    @Test fun sendsFirstTrack() {
        val d = PresencePolicy.decide(null, null, track(), 1_000L)
        assertTrue(d is PresencePolicy.Decision.Send)
    }

    @Test fun staysQuietWithNothingPlaying() {
        assertEquals(PresencePolicy.Decision.Skip, PresencePolicy.decide(null, null, Track(), 0L))
    }

    @Test fun clearsWhenPlaybackStops() {
        val sent = sentOf(track(), 0L)
        assertEquals(PresencePolicy.Decision.Clear, PresencePolicy.decide(sent, null, Track(), 5_000L))
    }

    @Test fun sendsOnTrackAndStateChange() {
        val sent = sentOf(track(), 0L)
        assertEquals("track", (PresencePolicy.decide(sent, null, track(title = "Other"), 1_000L) as PresencePolicy.Decision.Send).reason)
        assertEquals("state", (PresencePolicy.decide(sent, null, track(playback = Playback.PAUSED), 1_000L) as PresencePolicy.Decision.Send).reason)
    }

    @Test fun skipsWhileNothingChanges() {
        val sent = sentOf(track(position = 0L, at = 0L), 0L)
        val now = track(position = 10_000L, at = 10_000L) // played normally for 10s
        assertEquals(PresencePolicy.Decision.Skip, PresencePolicy.decide(sent, null, now, 10_000L))
    }

    @Test fun detectsSeek() {
        val sent = sentOf(track(position = 0L, at = 0L), 0L)
        val now = track(position = 90_000L, at = 10_000L) // jumped forward
        assertEquals("seek", (PresencePolicy.decide(sent, null, now, 10_000L) as PresencePolicy.Decision.Send).reason)
    }

    @Test fun sendsHeartbeatWhenDue() {
        val sent = sentOf(track(position = 0L, at = 0L), 0L)
        val now = track(position = 31_000L, at = 31_000L)
        assertEquals("heartbeat", (PresencePolicy.decide(sent, null, now, 31_000L) as PresencePolicy.Decision.Send).reason)
    }

    @Test fun heartbeatStaysUnderServerExpiry() {
        // The Worker expires presence after 90 seconds.
        for (p in Playback.values()) assertTrue(PresencePolicy.heartbeatMs(p) < 90_000L)
    }

    @Test fun clearsLongPauseAndDoesNotReannounceIt() {
        val paused = track(playback = Playback.PAUSED)
        val sent = sentOf(paused, 0L, pausedSince = 0L)
        val later = PresencePolicy.PAUSED_CLEAR_AFTER_MS + 1_000L
        assertEquals(PresencePolicy.Decision.Clear, PresencePolicy.decide(sent, null, paused, later))
        val quiet = PresencePolicy.key(paused)
        assertEquals(PresencePolicy.Decision.Skip, PresencePolicy.decide(null, quiet, paused, later + 1_000L))
        // Resuming the song announces it again.
        val resumed = paused.copy(playback = Playback.PLAYING)
        assertTrue(PresencePolicy.decide(null, quiet, resumed, later + 2_000L) is PresencePolicy.Decision.Send)
    }

    @Test fun pauseTimerSurvivesHeartbeats() {
        val paused = track(playback = Playback.PAUSED)
        val first = PresencePolicy.afterSend(null, paused, 1_000L)
        val second = PresencePolicy.afterSend(first, paused, 50_000L)
        assertEquals(1_000L, second.pausedSinceMs)
        val playing = PresencePolicy.afterSend(second, paused.copy(playback = Playback.PLAYING), 60_000L)
        assertEquals(null, playing.pausedSinceMs)
    }

    @Test fun extrapolatesPositionOnlyWhilePlaying() {
        assertEquals(15_000L, track(position = 5_000L, at = 0L).positionAt(10_000L))
        assertEquals(5_000L, track(playback = Playback.PAUSED, position = 5_000L, at = 0L).positionAt(10_000L))
        assertEquals(200_000L, track(position = 199_000L, at = 0L).positionAt(60_000L)) // capped at duration
    }

    @Test fun sanitizesFieldsAndArtwork() {
        val dirty = Track("  Hello\n\tWorld  ", "a".repeat(400), "", Playback.PLAYING, -5L, -9L, "http://insecure/x.png", Source.MEDIA_SESSION, 0L)
        val clean = PresencePolicy.sanitize(dirty)
        assertEquals("Hello World", clean.title)
        assertEquals(PresencePolicy.MAX_FIELD, clean.artist.length)
        assertEquals("", clean.artworkUrl)
        assertEquals(0L, clean.durationMs)
        assertEquals(0L, clean.positionMs)
        assertEquals("https://cdn/x.png", PresencePolicy.sanitize(dirty.copy(artworkUrl = "https://cdn/x.png")).artworkUrl)
    }

    @Test fun backoffGrowsAndCaps() {
        assertEquals(0L, PresencePolicy.backoffMs(0))
        assertEquals(4_000L, PresencePolicy.backoffMs(1))
        assertEquals(8_000L, PresencePolicy.backoffMs(2))
        assertEquals(120_000L, PresencePolicy.backoffMs(20))
    }

    @Test fun picksPlayingOverPausedAndDirectConnectionOnTies() {
        val paused = track(title = "A", playback = Playback.PAUSED, at = 9L)
        val playing = track(title = "B", playback = Playback.PLAYING, at = 1L, source = Source.MEDIA_SESSION)
        assertEquals("B", PresencePolicy.pick(listOf(paused, playing)).title)
        val viaSession = track(title = "S", at = 5L, source = Source.MEDIA_SESSION)
        val viaBrowser = track(title = "D", at = 1L, source = Source.MEDIA_BROWSER)
        assertEquals("D", PresencePolicy.pick(listOf(viaSession, viaBrowser)).title)
        assertEquals("", PresencePolicy.pick(emptyList()).title)
    }

    @Test fun mapsSessionStates() {
        assertEquals(Playback.PLAYING, PresencePolicy.playbackFromSessionState(3))
        assertEquals(Playback.PAUSED, PresencePolicy.playbackFromSessionState(2))
        assertEquals(Playback.BUFFERING, PresencePolicy.playbackFromSessionState(6))
        assertEquals(Playback.IDLE, PresencePolicy.playbackFromSessionState(1))
        assertEquals(Playback.IDLE, PresencePolicy.playbackFromSessionState(0))
    }
}
