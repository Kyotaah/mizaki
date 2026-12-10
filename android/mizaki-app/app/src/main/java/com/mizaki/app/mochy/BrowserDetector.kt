package com.mizaki.app.mochy

import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.media3.common.Player
import androidx.media3.session.MediaBrowser
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.ExecutionException

/**
 * Layer 1: connects straight to Mochy's Media3 service. Event driven, so it needs no polling
 * and reads exact metadata. Reconnects with backoff when Mochy restarts.
 */
class BrowserDetector(
    private val context: Context,
    private val onTrack: (Track) -> Unit,
    private val onConnection: (connected: Boolean, message: String) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private var browser: MediaBrowser? = null
    private var pending: ListenableFuture<MediaBrowser>? = null
    private var stopped = true
    private var attempts = 0

    val isConnected: Boolean get() = browser != null

    private val retry = Runnable { connect() }

    private val playerListener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) = publish(player)
    }

    private val browserListener = object : MediaBrowser.Listener {
        override fun onDisconnected(controller: MediaController) {
            if (stopped) return
            release()
            onTrack(Track(source = Source.MEDIA_BROWSER, capturedAtMs = SystemClock.elapsedRealtime()))
            onConnection(false, "Mochy closed its media session. Reconnecting.")
            scheduleRetry()
        }
    }

    fun start() {
        if (!stopped) return
        stopped = false
        attempts = 0
        connect()
    }

    fun stop() {
        stopped = true
        handler.removeCallbacksAndMessages(null)
        release()
    }

    private fun release() {
        pending?.cancel(true)
        pending = null
        browser?.let {
            it.removeListener(playerListener)
            runCatching { it.release() }
        }
        browser = null
    }

    private fun connect() {
        if (stopped || browser != null || pending?.isDone == false) return
        val services = MochyDiscovery.findServices(context)
        if (services.isEmpty()) {
            onConnection(false, "Mochy Music was not found on this phone.")
            scheduleRetry(longWait = true)
            return
        }
        // Rotate through candidates so a debug build can't block the release build.
        val target = services[attempts % services.size]
        val future = try {
            MediaBrowser.Builder(context, SessionToken(context, target))
                .setListener(browserListener)
                .buildAsync()
        } catch (error: Exception) {
            fail(error)
            return
        }
        pending = future
        future.addListener({
            if (stopped || pending !== future) return@addListener
            try {
                val connected = future.get()
                pending = null
                attempts = 0
                browser = connected
                connected.addListener(playerListener)
                onConnection(true, "Connected to Mochy.")
                publish(connected)
            } catch (error: Exception) {
                pending = null
                fail(error)
            }
        }, ContextCompat.getMainExecutor(context))
    }

    private fun fail(error: Throwable) {
        if (stopped) return
        val cause = if (error is ExecutionException && error.cause != null) error.cause!! else error
        val message = if (cause is SecurityException) {
            "Mochy did not allow this connection. Update Mochy and try again."
        } else {
            "Waiting for Mochy. Open it and play a song."
        }
        onConnection(false, message)
        attempts++
        scheduleRetry()
    }

    private fun scheduleRetry(longWait: Boolean = false) {
        if (stopped) return
        val delay = if (longWait) 20_000L else (3_000L shl minOf(attempts, 4)).coerceAtMost(45_000L)
        handler.removeCallbacks(retry)
        handler.postDelayed(retry, delay)
    }

    private fun publish(player: Player) {
        if (stopped) return
        val meta = player.mediaMetadata
        val title = meta.title?.toString().orEmpty().ifBlank { meta.displayTitle?.toString().orEmpty() }
        val artist = meta.artist?.toString().orEmpty()
            .ifBlank { meta.albumArtist?.toString().orEmpty() }
            .ifBlank { meta.subtitle?.toString().orEmpty() }
        val playback = when {
            title.isBlank() -> Playback.IDLE
            player.isPlaying -> Playback.PLAYING
            player.playbackState == Player.STATE_BUFFERING -> Playback.BUFFERING
            player.playbackState == Player.STATE_ENDED || player.playbackState == Player.STATE_IDLE -> Playback.IDLE
            else -> Playback.PAUSED
        }
        onTrack(
            Track(
                title = title,
                artist = artist,
                album = meta.albumTitle?.toString().orEmpty(),
                playback = playback,
                durationMs = player.duration.takeIf { it > 0L } ?: 0L,
                positionMs = player.currentPosition.coerceAtLeast(0L),
                artworkUrl = meta.artworkUri?.toString().orEmpty(),
                source = Source.MEDIA_BROWSER,
                capturedAtMs = SystemClock.elapsedRealtime(),
            )
        )
    }
}
