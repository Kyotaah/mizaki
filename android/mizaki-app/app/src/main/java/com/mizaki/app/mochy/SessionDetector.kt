package com.mizaki.app.mochy

import android.content.ComponentName
import android.content.Context
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock

/**
 * Layer 2: reads Mochy through Android's system media controls. It needs the user to grant
 * notification access, and uses it only to list active media sessions. Notification text is never read.
 * It still works if Mochy renames its service, and it also catches Mochy variants that
 * publish a plain MediaSession.
 */
class SessionDetector(
    private val context: Context,
    private val listener: ComponentName,
    private val onTrack: (Track) -> Unit,
    private val onAvailability: (available: Boolean) -> Unit,
) {
    private val handler = Handler(Looper.getMainLooper())
    private val manager = context.getSystemService(MediaSessionManager::class.java)
    private val controllers = HashMap<MediaSession.Token, MediaController>()
    private val callbacks = HashMap<MediaSession.Token, MediaController.Callback>()
    private var running = false

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
        refresh(list.orEmpty())
    }

    fun start() {
        if (running) return
        running = true
        reload()
    }

    /** Call again after notification access is granted or the listener service reconnects. */
    fun reload() {
        if (!running) return
        try {
            manager.removeOnActiveSessionsChangedListener(sessionsListener)
            manager.addOnActiveSessionsChangedListener(sessionsListener, listener, handler)
            refresh(manager.getActiveSessions(listener))
            onAvailability(true)
        } catch (_: SecurityException) {
            clearControllers()
            onAvailability(false)
        }
    }

    fun stop() {
        running = false
        runCatching { manager.removeOnActiveSessionsChangedListener(sessionsListener) }
        clearControllers()
    }

    private fun clearControllers() {
        for ((token, controller) in controllers) callbacks[token]?.let { runCatching { controller.unregisterCallback(it) } }
        controllers.clear()
        callbacks.clear()
    }

    private fun refresh(active: List<MediaController>) {
        val mochy = active.filter { MochyDiscovery.isMochyPackage(it.packageName) }
        val liveTokens = mochy.map { it.sessionToken }.toSet()

        for (token in controllers.keys.toList()) {
            if (token !in liveTokens) {
                callbacks.remove(token)?.let { runCatching { controllers[token]?.unregisterCallback(it) } }
                controllers.remove(token)
            }
        }
        for (controller in mochy) {
            val token = controller.sessionToken
            if (controllers.containsKey(token)) continue
            val callback = object : MediaController.Callback() {
                override fun onMetadataChanged(metadata: MediaMetadata?) = emit()
                override fun onPlaybackStateChanged(state: PlaybackState?) = emit()
                override fun onSessionDestroyed() = refresh(runCatching { manager.getActiveSessions(listener) }.getOrDefault(emptyList()))
            }
            controllers[token] = controller
            callbacks[token] = callback
            controller.registerCallback(callback, handler)
        }
        emit()
    }

    private fun emit() {
        if (!running) return
        val readings = controllers.values.map(::read)
        onTrack(PresencePolicy.pick(readings).let { if (it.hasTrack) it else Track(source = Source.MEDIA_SESSION, capturedAtMs = SystemClock.elapsedRealtime()) })
    }

    private fun read(controller: MediaController): Track {
        val meta = controller.metadata
        val state = controller.playbackState
        val now = SystemClock.elapsedRealtime()
        fun text(vararg keys: String): String =
            keys.firstNotNullOfOrNull { key -> meta?.getString(key)?.takeIf { it.isNotBlank() } }.orEmpty()

        val playback = if (meta == null || state == null) Playback.IDLE
        else PresencePolicy.playbackFromSessionState(state.state)

        // PlaybackState.position is a snapshot taken at lastPositionUpdateTime; bring it up to date.
        val position = if (state == null) 0L else {
            val drift = if (playback == Playback.PLAYING && state.lastPositionUpdateTime > 0L) {
                ((now - state.lastPositionUpdateTime) * state.playbackSpeed).toLong().coerceAtLeast(0L)
            } else 0L
            (state.position + drift).coerceAtLeast(0L)
        }
        return Track(
            title = text(MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE),
            artist = text(MediaMetadata.METADATA_KEY_ARTIST, MediaMetadata.METADATA_KEY_ALBUM_ARTIST, MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE),
            album = text(MediaMetadata.METADATA_KEY_ALBUM),
            playback = playback,
            durationMs = meta?.getLong(MediaMetadata.METADATA_KEY_DURATION) ?: 0L,
            positionMs = position,
            artworkUrl = text(MediaMetadata.METADATA_KEY_ART_URI, MediaMetadata.METADATA_KEY_ALBUM_ART_URI, MediaMetadata.METADATA_KEY_DISPLAY_ICON_URI),
            source = Source.MEDIA_SESSION,
            capturedAtMs = now,
        )
    }
}
