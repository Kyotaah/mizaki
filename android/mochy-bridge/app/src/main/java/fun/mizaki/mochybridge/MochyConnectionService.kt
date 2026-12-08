package com.mizaki.mochybridge

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaBrowser
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.ExecutionException

class MochyConnectionService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var browser: MediaBrowser? = null
    private var browserFuture: ListenableFuture<MediaBrowser>? = null
    private var stopping = false
    private var lastPresenceFingerprint = ""
    private var lastPresenceSentAt = 0L

    private val retryTask = Runnable { connectToMochy() }
    private val presenceHeartbeat = object : Runnable {
        override fun run() {
            if (stopping) return
            browser?.let { publishPlayerState(it) }
            handler.postDelayed(this, HEARTBEAT_INTERVAL_MS)
        }
    }

    private val playerListener = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            publishPlayerState(player)
        }

        override fun onPlayerError(error: PlaybackException) {
            MochyBridgeApi.clearPresence(this@MochyConnectionService)
            lastPresenceFingerprint = ""
            updateState(
                connection = "Mochy connected",
                playback = "Playback unavailable",
                title = "Waiting for playback",
                artist = "",
                detail = "Mochy reported a playback error. The bridge is still listening."
            )
        }
    }

    private val browserListener = object : MediaBrowser.Listener {
        override fun onDisconnected(controller: MediaController) {
            if (stopping) return
            browser?.let { runCatching { it.release() } }
            browser = null
            browserFuture = null
            MochyBridgeApi.clearPresence(this@MochyConnectionService)
            lastPresenceFingerprint = ""
            updateState(
                connection = "Reconnecting…",
                playback = "Waiting for Mochy",
                title = "Connection interrupted",
                artist = "",
                detail = "Mochy closed its media session. The bridge will try again automatically."
            )
            updateNotification("Reconnecting to Mochy…")
            scheduleRetry()
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_REFRESH_PRESENCE) {
            val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
            if (prefs.getBoolean(KEY_ENABLED, false)) {
                stopping = false
                startAsForeground(buildNotification("Refreshing MIZAKI listening status…"))
                browser?.let { publishPlayerState(it, forcePresence = true) } ?: connectToMochy()
            }
            return START_STICKY
        }
        if (intent?.action == ACTION_STOP) {
            stopByUser()
            return START_NOT_STICKY
        }

        val prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
        if (intent == null && !prefs.getBoolean(KEY_ENABLED, false)) {
            stopSelf()
            return START_NOT_STICKY
        }

        stopping = false
        prefs.edit().putBoolean(KEY_ENABLED, true).apply()
        startAsForeground(buildNotification("Connecting to Mochy Music…"))
        updateState(
            connection = "Connecting…",
            playback = "Waiting for Mochy",
            title = "Nothing playing yet",
            artist = "",
            detail = "Looking for Mochy's background media session."
        )
        handler.removeCallbacks(presenceHeartbeat)
        handler.postDelayed(presenceHeartbeat, HEARTBEAT_INTERVAL_MS)
        connectToMochy()
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun connectToMochy() {
        if (stopping || browser != null || browserFuture?.isDone == false) return

        val targetPackage = findInstalledMochy()
        if (targetPackage == null) {
            updateState(
                connection = "Mochy not found",
                playback = "Not connected",
                title = "Install Mochy Music",
                artist = "",
                detail = "Install the official Mochy Music app, open it once, then leave this bridge enabled."
            )
            updateNotification("Mochy Music not found")
            scheduleRetry(RETRY_WHEN_MISSING_MS)
            return
        }

        val token = SessionToken(
            this,
            ComponentName(targetPackage, MOCHY_SERVICE_CLASS)
        )
        val pending = try {
            MediaBrowser.Builder(this, token)
                .setListener(browserListener)
                .buildAsync()
        } catch (error: Exception) {
            handleConnectionFailure(error)
            return
        }

        browserFuture = pending
        pending.addListener({
            if (stopping) return@addListener
            try {
                val connectedBrowser = pending.get()
                if (stopping) {
                    connectedBrowser.release()
                    return@addListener
                }
                browserFuture = null
                browser = connectedBrowser
                connectedBrowser.addListener(playerListener)
                updateNotification("Connected to Mochy Music")
                publishPlayerState(connectedBrowser)
                handler.removeCallbacks(presenceHeartbeat)
                handler.postDelayed(presenceHeartbeat, HEARTBEAT_INTERVAL_MS)
            } catch (error: Exception) {
                browserFuture = null
                handleConnectionFailure(error)
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun handleConnectionFailure(error: Throwable) {
        if (stopping) return
        val cause = if (error is ExecutionException && error.cause != null) error.cause!! else error
        val detail = when (cause) {
            is SecurityException -> "Mochy did not allow this connection. Update Mochy to its latest version and try again."
            else -> "Open Mochy Music, start playing a song, and keep this bridge enabled. It will retry automatically."
        }
        updateState(
            connection = "Mochy not connected",
            playback = "Waiting for Mochy",
            title = "No active connection",
            artist = "",
            detail = detail
        )
        updateNotification("Waiting for Mochy Music")
        scheduleRetry()
    }

    private fun publishPlayerState(player: Player, forcePresence: Boolean = false) {
        if (stopping) return
        val metadata = player.mediaMetadata
        val title = metadata.title?.toString()?.trim().orEmpty()
            .ifBlank { metadata.displayTitle?.toString()?.trim().orEmpty() }
        val artist = metadata.artist?.toString()?.trim().orEmpty()
        val album = metadata.albumTitle?.toString()?.trim().orEmpty()
        val artwork = metadata.artworkUri?.toString().orEmpty()
        val playback = when {
            player.isPlaying -> "Playing"
            player.playbackState == Player.STATE_BUFFERING -> "Buffering"
            player.playbackState == Player.STATE_ENDED || player.playbackState == Player.STATE_IDLE -> "Finished"
            title.isNotBlank() -> "Paused"
            else -> "Nothing playing"
        }
        val currentTitle = title.ifBlank { "Nothing playing yet" }
        val detail = if (title.isBlank()) {
            "Connected to Mochy. Start a song to see its details here."
        } else {
            listOfNotNull(artist.takeIf(String::isNotBlank), album.takeIf(String::isNotBlank))
                .joinToString(" · ")
                .ifBlank { "Track details supplied by Mochy" }
        }

        updateState(
            connection = "Connected to Mochy",
            playback = playback,
            title = currentTitle,
            artist = detail,
            album = album,
            artwork = artwork,
            position = player.currentPosition.coerceAtLeast(0L),
            duration = player.duration.takeIf { it > 0L } ?: 0L,
            detail = "Playback details stay on this phone unless you enable sharing in MIZAKI Settings."
        )
        updateNotification(
            if (title.isBlank()) "Connected · nothing playing" else "$playback · $currentTitle"
        )
        publishMochyPresence(
            title = title,
            artist = artist,
            album = album,
            playback = playback,
            durationMs = player.duration.takeIf { it > 0L } ?: 0L,
            positionMs = player.currentPosition.coerceAtLeast(0L),
            artwork = artwork,
            force = forcePresence
        )
    }

    private fun publishMochyPresence(
        title: String,
        artist: String,
        album: String,
        playback: String,
        durationMs: Long,
        positionMs: Long,
        artwork: String,
        force: Boolean = false
    ) {
        if (title.isBlank() || playback == "Finished") {
            if (lastPresenceFingerprint.isNotBlank()) {
                MochyBridgeApi.clearPresence(this)
                lastPresenceFingerprint = ""
            }
            return
        }
        val state = when (playback) {
            "Playing" -> "playing"
            "Buffering" -> "buffering"
            else -> "paused"
        }
        val fingerprint = "$title|$artist|$album|$state"
        val now = SystemClock.elapsedRealtime()
        if (!force && fingerprint == lastPresenceFingerprint &&
            now - lastPresenceSentAt < HEARTBEAT_INTERVAL_MS - 2_000L
        ) return

        lastPresenceFingerprint = fingerprint
        lastPresenceSentAt = now
        MochyBridgeApi.publish(
            context = this,
            title = title,
            artist = artist,
            album = album,
            playbackState = state,
            durationMs = durationMs,
            positionMs = positionMs,
            artworkUrl = artwork
        )
    }

    private fun updateState(
        connection: String,
        playback: String,
        title: String,
        artist: String,
        album: String = "",
        artwork: String = "",
        position: Long = 0L,
        duration: Long = 0L,
        detail: String
    ) {
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
            .putBoolean(KEY_ENABLED, !stopping)
            .putString(KEY_CONNECTION, connection)
            .putString(KEY_PLAYBACK, playback)
            .putString(KEY_TITLE, title)
            .putString(KEY_ARTIST, artist)
            .putString(KEY_ALBUM, album)
            .putString(KEY_ARTWORK, artwork)
            .putLong(KEY_POSITION, position)
            .putLong(KEY_DURATION, duration)
            .putString(KEY_DETAIL, detail)
            .apply()
        sendBroadcast(Intent(ACTION_STATE_CHANGED).setPackage(packageName))
    }

    private fun buildNotification(message: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            1,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopIntent = PendingIntent.getService(
            this,
            2,
            Intent(this, MochyConnectionService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_music_note)
            .setContentTitle("MIZAKI · Mochy Bridge")
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setContentIntent(openIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(0, "Stop", stopIntent)
            .build()
    }

    private fun startAsForeground(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun updateNotification(message: String) {
        val manager = getSystemService(NotificationManager::class.java)
        manager.notify(NOTIFICATION_ID, buildNotification(message))
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Mochy background connection",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Shows when MIZAKI is connected to Mochy Music."
                setShowBadge(false)
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun findInstalledMochy(): String? {
        val candidates = listOf(MOCHY_PACKAGE, MOCHY_DEBUG_PACKAGE)
        return candidates.firstOrNull { candidate ->
            runCatching {
                @Suppress("DEPRECATION")
                packageManager.getApplicationInfo(candidate, 0)
            }.isSuccess
        }
    }

    private fun scheduleRetry(delayMs: Long = RETRY_DELAY_MS) {
        if (stopping) return
        handler.removeCallbacks(retryTask)
        handler.postDelayed(retryTask, delayMs)
    }

    private fun stopByUser() {
        stopping = true
        handler.removeCallbacksAndMessages(null)
        MochyBridgeApi.clearPresence(this)
        lastPresenceFingerprint = ""
        browserFuture?.cancel(true)
        browserFuture = null
        browser?.removeListener(playerListener)
        browser?.let { runCatching { it.release() } }
        browser = null
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
            .putBoolean(KEY_ENABLED, false)
            .putString(KEY_CONNECTION, "Not connected")
            .putString(KEY_PLAYBACK, "Stopped")
            .putString(KEY_TITLE, "Nothing playing")
            .putString(KEY_ARTIST, "")
            .putString(KEY_ALBUM, "")
            .putString(KEY_ARTWORK, "")
            .putLong(KEY_POSITION, 0L)
            .putLong(KEY_DURATION, 0L)
            .putString(KEY_DETAIL, "Background monitoring is off.")
            .apply()
        sendBroadcast(Intent(ACTION_STATE_CHANGED).setPackage(packageName))
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        stopping = true
        handler.removeCallbacksAndMessages(null)
        browserFuture?.cancel(true)
        browserFuture = null
        browser?.removeListener(playerListener)
        browser?.let { runCatching { it.release() } }
        browser = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.mizaki.mochybridge.action.START"
        const val ACTION_STOP = "com.mizaki.mochybridge.action.STOP"
        const val ACTION_REFRESH_PRESENCE = "com.mizaki.mochybridge.action.REFRESH_PRESENCE"
        const val ACTION_STATE_CHANGED = "com.mizaki.mochybridge.action.STATE_CHANGED"

        const val PREFS_NAME = "mochy_bridge_state"
        const val KEY_ENABLED = "enabled"
        const val KEY_CONNECTION = "connection"
        const val KEY_PLAYBACK = "playback"
        const val KEY_TITLE = "title"
        const val KEY_ARTIST = "artist"
        const val KEY_ALBUM = "album"
        const val KEY_ARTWORK = "artwork"
        const val KEY_POSITION = "position"
        const val KEY_DURATION = "duration"
        const val KEY_DETAIL = "detail"
        const val KEY_PUBLISH_STATUS = "publish_status"

        private const val MOCHY_PACKAGE = "com.mochyy.mochymusic"
        private const val MOCHY_DEBUG_PACKAGE = "com.mochyy.mochymusic.debug"
        private const val MOCHY_SERVICE_CLASS = "com.mochyy.mochymusic.playback.MusicService"
        private const val CHANNEL_ID = "mochy_bridge_connection"
        private const val NOTIFICATION_ID = 812
        private const val HEARTBEAT_INTERVAL_MS = 25_000L
        private const val RETRY_DELAY_MS = 7_000L
        private const val RETRY_WHEN_MISSING_MS = 15_000L
    }
}
