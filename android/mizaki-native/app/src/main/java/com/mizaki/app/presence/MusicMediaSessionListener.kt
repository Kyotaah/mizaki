package com.mizaki.app.presence

import android.content.ComponentName
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.util.Log
import com.mizaki.app.MizakiApp
import com.mizaki.app.core.data.NativeMusicUpdate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Instant

/**
 * Uses Android's published media sessions only. It does not inspect notification text,
 * accessibility trees, screens, browser pages, or another app's private storage.
 *
 * Android binds this service only after the user explicitly enables Notification Access.
 */
class MusicMediaSessionListener : NotificationListenerService() {
    private val handler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var manager: MediaSessionManager? = null
    private var connected = false
    private var controllers: List<MediaController> = emptyList()
    private var lastPublishedSignature: String? = null
    private var lastPublishAt = 0L
    private var startedAt = Instant.now().toString()

    private val component by lazy { ComponentName(this, MusicMediaSessionListener::class.java) }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { sessions ->
        refreshSessions(sessions.orEmpty())
    }

    private val refreshRunnable = object : Runnable {
        override fun run() {
            if (!connected) return
            refreshSessions()
            handler.postDelayed(this, REFRESH_INTERVAL_MS)
        }
    }

    private val controllerCallback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) {
            refreshSessions()
        }

        override fun onPlaybackStateChanged(state: PlaybackState?) {
            refreshSessions()
        }

        override fun onSessionDestroyed() {
            refreshSessions()
        }
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        connected = true
        manager = getSystemService(MediaSessionManager::class.java)
        try {
            manager?.addOnActiveSessionsChangedListener(sessionsListener, component, handler)
            refreshSessions()
            handler.removeCallbacks(refreshRunnable)
            handler.post(refreshRunnable)
        } catch (error: SecurityException) {
            Log.w(TAG, "Media-session access is unavailable.", error)
            clearPublished()
        }
    }

    override fun onListenerDisconnected() {
        connected = false
        handler.removeCallbacks(refreshRunnable)
        unregisterControllerCallbacks()
        clearPublished()
        manager?.removeOnActiveSessionsChangedListener(sessionsListener)
        manager = null
        super.onListenerDisconnected()
    }

    private fun refreshSessions(sessions: List<MediaController>? = null) {
        if (!connected) return
        if (!MusicMonitorPrefs.isEnabled(this)) {
            clearPublished()
            return
        }

        val active = sessions ?: runCatching {
            manager?.getActiveSessions(component).orEmpty()
        }.getOrElse {
            Log.w(TAG, "Could not query active media sessions.", it)
            emptyList()
        }

        updateControllerCallbacks(active)

        val candidate = active
            .asSequence()
            .filter { it.packageName != packageName }
            .mapNotNull { controller ->
                val metadata = controller.metadata ?: return@mapNotNull null
                val title = metadata.text(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
                    .ifBlank { metadata.text(MediaMetadata.METADATA_KEY_TITLE) }
                val artist = metadata.text(MediaMetadata.METADATA_KEY_ARTIST)
                    .ifBlank { metadata.text(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) }
                if (title.isBlank() || artist.isBlank()) return@mapNotNull null
                val state = controller.playbackState
                val playback = state?.state ?: PlaybackState.STATE_NONE
                if (playback !in SUPPORTED_STATES) return@mapNotNull null
                Triple(controller, metadata, state)
            }
            .toList()
            .let { tracks ->
                tracks.firstOrNull { it.third?.state == PlaybackState.STATE_PLAYING }
                    ?: tracks.firstOrNull { it.third?.state == PlaybackState.STATE_BUFFERING }
                    ?: tracks.firstOrNull { it.third?.state == PlaybackState.STATE_PAUSED }
            }

        if (candidate == null) {
            clearPublished()
            return
        }

        val (controller, metadata, playbackState) = candidate
        publishTrack(controller, metadata, playbackState)
    }

    private fun updateControllerCallbacks(next: List<MediaController>) {
        val nextTokens = next.map { it.sessionToken }.toSet()
        val currentTokens = controllers.map { it.sessionToken }.toSet()
        if (nextTokens == currentTokens) return
        unregisterControllerCallbacks()
        controllers = next
        controllers.forEach { controller ->
            runCatching { controller.registerCallback(controllerCallback, handler) }
        }
    }

    private fun unregisterControllerCallbacks() {
        controllers.forEach { controller ->
            runCatching { controller.unregisterCallback(controllerCallback) }
        }
        controllers = emptyList()
    }

    private fun publishTrack(
        controller: MediaController,
        metadata: MediaMetadata,
        playbackState: PlaybackState?,
    ) {
        val title = metadata.text(MediaMetadata.METADATA_KEY_DISPLAY_TITLE)
            .ifBlank { metadata.text(MediaMetadata.METADATA_KEY_TITLE) }
            .take(180)
        val artist = metadata.text(MediaMetadata.METADATA_KEY_ARTIST)
            .ifBlank { metadata.text(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) }
            .take(180)
        val album = metadata.text(MediaMetadata.METADATA_KEY_ALBUM).take(180)
        if (title.isBlank() || artist.isBlank()) {
            clearPublished()
            return
        }

        val state = when (playbackState?.state) {
            PlaybackState.STATE_PLAYING -> "playing"
            PlaybackState.STATE_BUFFERING, PlaybackState.STATE_CONNECTING -> "buffering"
            PlaybackState.STATE_PAUSED -> "paused"
            else -> {
                clearPublished()
                return
            }
        }
        val duration = metadata.getLong(MediaMetadata.METADATA_KEY_DURATION).coerceAtLeast(0L)
        val position = playbackState?.let { stateInfo ->
            val base = stateInfo.position.coerceAtLeast(0L)
            if (stateInfo.state == PlaybackState.STATE_PLAYING) {
                val elapsed = (SystemClock.elapsedRealtime() - stateInfo.lastPositionUpdateTime).coerceAtLeast(0L)
                (base + (elapsed * stateInfo.playbackSpeed).toLong().coerceAtLeast(0L))
            } else base
        }?.coerceAtMost(duration.takeIf { it > 0 } ?: Long.MAX_VALUE) ?: 0L

        val appName = runCatching {
            packageManager.getApplicationLabel(packageManager.getApplicationInfo(controller.packageName, 0)).toString()
        }.getOrDefault(controller.packageName).take(100)
        val artworkUrl = metadata.text(MediaMetadata.METADATA_KEY_ART_URI)
            .ifBlank { metadata.text(MediaMetadata.METADATA_KEY_ALBUM_ART_URI) }
            .takeIf { value -> value.startsWith("https://", ignoreCase = true) && value.length <= 2048 }

        val signature = "${controller.packageName}|$title|$artist|$album"
        val now = SystemClock.elapsedRealtime()
        if (signature != lastPublishedSignature) {
            startedAt = Instant.now().toString()
            lastPublishedSignature = signature
        }
        if (signature == lastPublishedSignature && now - lastPublishAt < PUBLISH_INTERVAL_MS) return
        lastPublishAt = now

        val update = NativeMusicUpdate(
            sourceApp = appName,
            sourcePackage = controller.packageName.take(128),
            title = title,
            artist = artist,
            album = album,
            playbackState = state,
            durationMs = duration.coerceAtMost(MAX_TRACK_MS),
            positionMs = position.coerceAtMost(MAX_TRACK_MS),
            artworkUrl = artworkUrl,
        )
        scope.launch {
            runCatching {
                (application as MizakiApp).container.auth.validSession()?.let { session ->
                    (application as MizakiApp).container.presenceApi.publishNativeMusic(session, update)
                }
            }.onFailure { Log.w(TAG, "Could not publish media-session activity.", it) }
        }
    }

    private fun clearPublished() {
        if (lastPublishedSignature == null) return
        lastPublishedSignature = null
        lastPublishAt = 0L
        scope.launch {
            runCatching {
                (application as MizakiApp).container.auth.validSession()?.let { session ->
                    (application as MizakiApp).container.presenceApi.clearNativeMusic(session)
                }
            }.onFailure { Log.w(TAG, "Could not clear media-session activity.", it) }
        }
    }

    private fun MediaMetadata.text(key: String): String =
        getString(key)?.trim().orEmpty()

    override fun onDestroy() {
        connected = false
        handler.removeCallbacks(refreshRunnable)
        unregisterControllerCallbacks()
        manager?.removeOnActiveSessionsChangedListener(sessionsListener)
        clearPublished()
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "MizakiMusicPresence"
        private const val REFRESH_INTERVAL_MS = 15_000L
        private const val PUBLISH_INTERVAL_MS = 12_000L
        private const val MAX_TRACK_MS = 86_400_000L
        private val SUPPORTED_STATES = setOf(
            PlaybackState.STATE_PLAYING,
            PlaybackState.STATE_BUFFERING,
            PlaybackState.STATE_CONNECTING,
            PlaybackState.STATE_PAUSED,
        )
    }
}
