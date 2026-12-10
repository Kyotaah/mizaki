package com.mizaki.app.mochy

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.mizaki.app.SecureTokenStore
import java.util.concurrent.Executors

/**
 * Sends presence to MIZAKI using PresencePolicy. Logic stays on the main thread; only the
 * HTTP call runs on a single background thread, so updates can never overlap or reorder.
 */
class PresencePublisher(
    private val context: Context,
    private val onStatus: (String) -> Unit,
    private val onUnlinked: () -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private val appContext = context.applicationContext

    private var sent: PresencePolicy.Sent? = null
    private var latest = Track()
    private var quietKey: String? = null
    private var failures = 0
    private var retryAt = 0L
    private var inFlight = false
    private var dirty = false
    private var stopped = false

    private val tick = Runnable { evaluate() }

    /** Called for every reading. Rapid changes collapse into one update after a short settle time. */
    fun submit(track: Track) {
        if (stopped) return
        latest = PresencePolicy.sanitize(track)
        val newSong = latest.hasTrack && sent?.track?.identity != latest.identity
        handler.removeCallbacks(tick)
        handler.postDelayed(tick, if (newSong) PresencePolicy.SETTLE_MS else PresencePolicy.QUICK_SETTLE_MS)
    }

    fun stop() {
        stopped = true
        handler.removeCallbacksAndMessages(null)
        val token = SecureTokenStore.read(appContext)
        if (sent != null && token != null) io.execute { MochyApi.delete(token) }
        sent = null
        io.shutdown() // lets the queued clear finish, then ends the thread
    }

    private fun evaluate() {
        if (stopped) return
        if (inFlight) { dirty = true; return }
        val now = SystemClock.elapsedRealtime()
        if (now < retryAt) { schedule(retryAt - now); return }
        val token = SecureTokenStore.read(appContext)
        if (token == null) { onStatus("This phone is not linked. Link it from Settings, Connections."); return }

        when (PresencePolicy.decide(sent, quietKey, latest, now)) {
            PresencePolicy.Decision.Skip -> scheduleHeartbeat(now)
            PresencePolicy.Decision.Clear -> clear(token)
            is PresencePolicy.Decision.Send -> send(token, latest, now)
        }
    }

    private fun send(token: String, track: Track, now: Long) {
        inFlight = true
        quietKey = null
        io.execute {
            val outcome = MochyApi.put(token, track)
            handler.post { onSent(outcome, track, now) }
        }
    }

    private fun clear(token: String) {
        inFlight = true
        // After a long pause, stay quiet about this song until it changes or resumes.
        if (latest.hasTrack && latest.playback != Playback.IDLE) quietKey = PresencePolicy.key(latest)
        io.execute {
            val outcome = MochyApi.delete(token)
            handler.post { onCleared(outcome) }
        }
    }

    private fun onSent(outcome: MochyApi.Outcome, track: Track, at: Long) {
        inFlight = false
        if (stopped) return
        when (outcome) {
            MochyApi.Outcome.Accepted -> {
                failures = 0
                sent = PresencePolicy.afterSend(sent, track, at)
                onStatus("MIZAKI received your current track.")
            }
            MochyApi.Outcome.Cleared -> {
                failures = 0
                sent = null
                onStatus("MIZAKI cleared your listening status.")
            }
            MochyApi.Outcome.SharingOff -> {
                failures = 0
                // Space out checks while sharing is off, so the Worker isn't hit every few seconds.
                sent = PresencePolicy.afterSend(sent, track, at)
                onStatus("Listening is detected, but Share listening activity is off in MIZAKI Settings.")
            }
            MochyApi.Outcome.Unlinked -> {
                SecureTokenStore.clear(appContext)
                sent = null
                onStatus("This phone was unlinked. Link it again from Settings, Connections.")
                onUnlinked()
                return
            }
            is MochyApi.Outcome.Failed -> {
                failures++
                retryAt = SystemClock.elapsedRealtime() + PresencePolicy.backoffMs(failures)
                onStatus("Could not reach MIZAKI: ${outcome.message}")
            }
        }
        followUp()
    }

    private fun onCleared(outcome: MochyApi.Outcome) {
        inFlight = false
        if (stopped) return
        when (outcome) {
            MochyApi.Outcome.Unlinked -> {
                SecureTokenStore.clear(appContext)
                sent = null
                onStatus("This phone was unlinked. Link it again from Settings, Connections.")
                onUnlinked()
                return
            }
            is MochyApi.Outcome.Failed -> {
                failures++
                retryAt = SystemClock.elapsedRealtime() + PresencePolicy.backoffMs(failures)
                onStatus("Could not reach MIZAKI: ${outcome.message}")
            }
            else -> {
                failures = 0
                sent = null
                onStatus("Nothing playing. Your listening status is cleared.")
            }
        }
        followUp()
    }

    private fun followUp() {
        val now = SystemClock.elapsedRealtime()
        when {
            dirty -> { dirty = false; evaluate() }
            now < retryAt -> schedule(retryAt - now) // a request failed; try again after the backoff
            else -> scheduleHeartbeat(now)
        }
    }

    private fun scheduleHeartbeat(now: Long) {
        val current = sent ?: return
        schedule(PresencePolicy.nextHeartbeatDelayMs(current, latest, now))
    }

    private fun schedule(delayMs: Long) {
        handler.removeCallbacks(tick)
        handler.postDelayed(tick, delayMs)
    }
}
