package com.mizaki.app.mochy

import kotlin.math.abs
import kotlin.math.min

/*
 * Pure decision logic for Mochy rich presence. Nothing in this file touches Android,
 * so it runs in plain JVM unit tests (see src/test).
 */

enum class Playback(val wire: String, val label: String) {
    PLAYING("playing", "Playing"),
    BUFFERING("buffering", "Buffering"),
    PAUSED("paused", "Paused"),
    IDLE("idle", "Nothing playing"),
}

enum class Source(val wire: String) {
    MEDIA_BROWSER("media-browser"),
    MEDIA_SESSION("media-session"),
    NONE("none"),
}

/** One reading of what Mochy is doing. `capturedAtMs` uses the monotonic clock (elapsedRealtime). */
data class Track(
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val playback: Playback = Playback.IDLE,
    val durationMs: Long = 0L,
    val positionMs: Long = 0L,
    val artworkUrl: String = "",
    val source: Source = Source.NONE,
    val capturedAtMs: Long = 0L,
) {
    val hasTrack: Boolean get() = title.isNotBlank()

    /** Same song, regardless of play state or position. */
    val identity: String get() = "$title\u0000$artist\u0000$album"

    /** Where playback is at `nowMs`, extrapolated while playing so we never poll the player. */
    fun positionAt(nowMs: Long): Long {
        if (playback != Playback.PLAYING) return positionMs
        val moved = positionMs + (nowMs - capturedAtMs).coerceAtLeast(0L)
        return if (durationMs > 0L) min(moved, durationMs) else moved
    }
}

object PresencePolicy {
    const val PLAYING_HEARTBEAT_MS = 30_000L
    const val BUFFERING_HEARTBEAT_MS = 20_000L
    const val PAUSED_HEARTBEAT_MS = 45_000L

    /** After this long on pause, stop advertising the song. It comes back when playback resumes. */
    const val PAUSED_CLEAR_AFTER_MS = 10 * 60_000L

    /** A jump bigger than this between expected and real position counts as a seek. */
    const val SEEK_TOLERANCE_MS = 3_000L

    /** Wait this long after a track change so rapid skipping sends one update, not five. */
    const val SETTLE_MS = 700L
    const val QUICK_SETTLE_MS = 150L

    const val MAX_FIELD = 180
    private const val MAX_DURATION_MS = 86_400_000L
    private const val MAX_ARTWORK_URL = 2048

    sealed interface Decision {
        data class Send(val reason: String) : Decision
        data object Clear : Decision
        data object Skip : Decision
    }

    /** What the Worker last accepted from this phone. */
    data class Sent(val track: Track, val sentAtMs: Long, val pausedSinceMs: Long?)

    fun clean(raw: String): String = raw.replace(Regex("[\\p{Cntrl}\\s]+"), " ").trim().take(MAX_FIELD)

    fun sanitize(track: Track): Track = track.copy(
        title = clean(track.title),
        artist = clean(track.artist),
        album = clean(track.album),
        artworkUrl = track.artworkUrl.takeIf { it.length <= MAX_ARTWORK_URL && it.startsWith("https://") } ?: "",
        durationMs = track.durationMs.coerceIn(0L, MAX_DURATION_MS),
        positionMs = track.positionMs.coerceAtLeast(0L),
    )

    fun heartbeatMs(playback: Playback): Long = when (playback) {
        Playback.PLAYING -> PLAYING_HEARTBEAT_MS
        Playback.BUFFERING -> BUFFERING_HEARTBEAT_MS
        Playback.PAUSED, Playback.IDLE -> PAUSED_HEARTBEAT_MS
    }

    /** Identifies "this song in this state", used to avoid re-announcing after a pause timeout. */
    fun key(track: Track): String = "${track.identity}|${track.playback.wire}"

    fun decide(sent: Sent?, quietKey: String?, now: Track, nowMs: Long): Decision {
        if (!now.hasTrack || now.playback == Playback.IDLE) {
            return if (sent != null) Decision.Clear else Decision.Skip
        }
        if (sent == null) {
            return if (quietKey != null && quietKey == key(now)) Decision.Skip else Decision.Send("new")
        }
        if (sent.track.identity != now.identity) return Decision.Send("track")
        if (sent.track.playback != now.playback) return Decision.Send("state")

        if (now.playback == Playback.PAUSED) {
            val since = sent.pausedSinceMs ?: sent.sentAtMs
            if (nowMs - since >= PAUSED_CLEAR_AFTER_MS) return Decision.Clear
        }
        if (now.playback == Playback.PLAYING) {
            val expected = sent.track.positionAt(nowMs)
            val actual = now.positionAt(nowMs)
            if (abs(expected - actual) > SEEK_TOLERANCE_MS) return Decision.Send("seek")
        }
        if (nowMs - sent.sentAtMs >= heartbeatMs(now.playback)) return Decision.Send("heartbeat")
        return Decision.Skip
    }

    fun afterSend(previous: Sent?, track: Track, nowMs: Long): Sent {
        val pausedSince = when {
            track.playback != Playback.PAUSED -> null
            previous != null && previous.track.identity == track.identity && previous.pausedSinceMs != null ->
                previous.pausedSinceMs
            else -> nowMs
        }
        return Sent(track, nowMs, pausedSince)
    }

    /** Milliseconds until the next heartbeat is due, never less than a second. */
    fun nextHeartbeatDelayMs(sent: Sent, current: Track, nowMs: Long): Long {
        val due = heartbeatMs(current.playback) - (nowMs - sent.sentAtMs)
        return due.coerceAtLeast(1_000L)
    }

    /** 4s, 8s, 16s ... capped at two minutes. */
    fun backoffMs(failures: Int): Long {
        if (failures <= 0) return 0L
        return min(120_000L, 4_000L shl min(failures - 1, 5))
    }

    private fun rank(playback: Playback): Int = when (playback) {
        Playback.PLAYING -> 3
        Playback.BUFFERING -> 2
        Playback.PAUSED -> 1
        Playback.IDLE -> 0
    }

    /** Chooses the most trustworthy reading when two detection layers disagree. */
    fun pick(candidates: List<Track>): Track {
        val usable = candidates.filter { it.hasTrack }
        if (usable.isEmpty()) return candidates.maxByOrNull { it.capturedAtMs } ?: Track()
        return usable.sortedWith(
            compareByDescending<Track> { rank(it.playback) }
                .thenByDescending { if (it.source == Source.MEDIA_BROWSER) 1 else 0 }
                .thenByDescending { it.capturedAtMs }
        ).first()
    }

    /** Maps android.media.session.PlaybackState constants (numbers match the SDK). */
    fun playbackFromSessionState(state: Int): Playback = when (state) {
        3, 4, 5 -> Playback.PLAYING           // PLAYING, FAST_FORWARDING, REWINDING
        6, 8, 9, 10, 11 -> Playback.BUFFERING // BUFFERING, CONNECTING, SKIPPING_TO_PREVIOUS/NEXT/QUEUE_ITEM
        2 -> Playback.PAUSED                  // PAUSED
        else -> Playback.IDLE                 // NONE, STOPPED, ERROR
    }
}
