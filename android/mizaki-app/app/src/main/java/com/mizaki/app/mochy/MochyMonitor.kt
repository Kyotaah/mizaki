package com.mizaki.app.mochy

import android.content.ComponentName
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/**
 * Runs both detection layers and reports one merged reading. Layer 1 (direct Media3 connection)
 * always runs. Layer 2 (system media sessions) runs once notification access is granted.
 */
class MochyMonitor(
    private val context: Context,
    private val onTrack: (Track) -> Unit,
    private val onStatus: () -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private var browserTrack = Track()
    private var sessionTrack = Track()
    private var browserMessage = "Looking for Mochy."
    private var sessionAvailable = false
    private var started = false

    private val browser = BrowserDetector(
        context,
        onTrack = { browserTrack = it; merge() },
        onConnection = { _, message -> browserMessage = message; merge() },
    )

    private val session = SessionDetector(
        context,
        ComponentName(context, MochyNotificationListener::class.java),
        onTrack = { sessionTrack = it; merge() },
        onAvailability = { sessionAvailable = it; merge() },
    )

    fun start() {
        if (started) return
        started = true
        MochyRuntime.onListenerChange = { handler.post { if (started) session.reload() } }
        browser.start()
        if (MochyDiscovery.hasListenerAccess(context)) session.start()
    }

    /** Called when the app returns to the foreground, in case access was just granted or revoked. */
    fun recheckAccess() {
        if (!started) return
        if (MochyDiscovery.hasListenerAccess(context)) { session.start(); session.reload() } else session.stop()
    }

    fun stop() {
        started = false
        MochyRuntime.onListenerChange = null
        browser.stop()
        session.stop()
        browserTrack = Track()
        sessionTrack = Track()
        sessionAvailable = false
    }

    private fun merge() {
        if (!started) return
        val picked = PresencePolicy.pick(listOf(browserTrack, sessionTrack))
        MochyState.track = picked
        MochyState.source = if (picked.hasTrack) picked.source else Source.NONE
        MochyState.connection = when {
            browser.isConnected -> "Connected to Mochy."
            sessionAvailable && sessionTrack.hasTrack -> "Reading Mochy through Android media controls."
            else -> browserMessage
        }
        onTrack(picked.copy(capturedAtMs = picked.capturedAtMs.takeIf { it > 0L } ?: SystemClock.elapsedRealtime()))
        onStatus()
    }
}
