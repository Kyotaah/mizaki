package com.mizaki.app.presence

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import com.mizaki.app.MizakiApp
import com.mizaki.app.R
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.PresenceUpdate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.time.Instant

/**
 * User-started monitoring. It reads only app foreground/background event package names,
 * never notification content, messages, accessibility trees, or other app data.
 */
class ActivityMonitorService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var monitorJob: Job? = null
    private var currentPackage: String? = null
    private var lastProcessedTimestamp = 0L
    private var lastPublishedPackage: String? = null
    private var startedAt = Instant.now().toString()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopAndClear()
            return START_NOT_STICKY
        }
        createNotificationChannel()
        startAsForeground(buildNotification("Waiting for a supported app…"))
        ActivityMonitorPrefs.setRequested(this, true)
        if (monitorJob?.isActive != true) monitorJob = scope.launch { monitorLoop() }
        return START_STICKY
    }

    private suspend fun monitorLoop() {
        val container = (application as MizakiApp).container
        val usage = getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        if (lastProcessedTimestamp == 0L) lastProcessedTimestamp = System.currentTimeMillis() - INITIAL_LOOKBACK_MS

        while (scope.isActive) {
            try {
                if (!InstalledActivityApps.hasUsageAccess(this)) {
                    clearPublished(container.auth.validSession())
                    updateNotification("Usage access was removed. Open MIZAKI to reconnect.")
                    delay(POLL_INTERVAL_MS)
                    continue
                }

                val now = System.currentTimeMillis()
                val events = usage.queryEvents((lastProcessedTimestamp - EVENT_OVERLAP_MS).coerceAtLeast(0L), now)
                val signals = mutableListOf<ForegroundSignal>()
                val event = UsageEvents.Event()
                var maxTimestamp = lastProcessedTimestamp
                while (events.hasNextEvent()) {
                    events.getNextEvent(event)
                    if (event.timeStamp <= lastProcessedTimestamp) continue
                    maxTimestamp = maxOf(maxTimestamp, event.timeStamp)
                    val foreground = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        event.eventType == UsageEvents.Event.ACTIVITY_RESUMED ||
                            event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
                    } else event.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND
                    val background = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        event.eventType == UsageEvents.Event.ACTIVITY_PAUSED ||
                            event.eventType == UsageEvents.Event.MOVE_TO_BACKGROUND
                    } else event.eventType == UsageEvents.Event.MOVE_TO_BACKGROUND
                    if (foreground || background) {
                        signals += ForegroundSignal(event.packageName ?: "", foreground, event.timeStamp)
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
                        event.eventType == UsageEvents.Event.SCREEN_NON_INTERACTIVE
                    ) {
                        signals += ForegroundSignal("", false, event.timeStamp, screenInteractive = false)
                    }
                }
                lastProcessedTimestamp = maxOf(now, maxTimestamp)

                val selected = ActivityMonitorPrefs.selectedPackages(this)
                currentPackage = ForegroundActivityReducer.apply(currentPackage, signals, selected)
                val activePackage = currentPackage
                val session = container.auth.validSession()
                val globalSharingEnabled = session?.let { signedIn ->
                    runCatching { container.presenceApi.settings(signedIn).enabled }.getOrDefault(false)
                } == true

                if (activePackage != null && activePackage in selected && session != null && globalSharingEnabled) {
                    val appInfo = runCatching { packageManager.getApplicationInfo(activePackage, 0) }.getOrNull()
                    if (appInfo != null) {
                        val label = runCatching { packageManager.getApplicationLabel(appInfo).toString() }
                            .getOrDefault(activePackage)
                        val isGame = appInfo.category == ApplicationInfo.CATEGORY_GAME
                        if (lastPublishedPackage != activePackage) startedAt = Instant.now().toString()
                        container.presenceApi.publish(
                            session,
                            PresenceUpdate(
                                sourceKey = "android-usage",
                                activityKey = "foreground",
                                activityType = if (isGame) "game" else "app",
                                appId = activePackage,
                                appName = label.take(100),
                                details = if (isGame) "Playing on Android" else "Using on Android",
                                state = if (isGame) "Playing" else "Active",
                                startedAt = startedAt,
                            ),
                        )
                        lastPublishedPackage = activePackage
                        updateNotification("Sharing ${label.take(48)} activity · Stop to pause")
                    } else clearPublished(session)
                } else {
                    if (session != null) clearPublished(session)
                    updateNotification(
                        if (!globalSharingEnabled) "Activity sharing is off in MIZAKI Settings."
                        else "Waiting for a selected app…"
                    )
                }
            } catch (_: SecurityException) {
                clearPublished(container.auth.validSession())
                updateNotification("Usage access is unavailable. Open MIZAKI to reconnect.")
            } catch (_: Exception) {
                updateNotification("Activity sync paused · Retrying")
            }
            delay(POLL_INTERVAL_MS)
        }
    }

    private fun clearPublished(session: Session?) {
        if (session != null && lastPublishedPackage != null) {
            runCatching { (application as MizakiApp).container.presenceApi.clear(session, "android-usage", "foreground") }
        }
        lastPublishedPackage = null
    }

    private fun stopAndClear() {
        monitorJob?.cancel()
        monitorJob = null
        ActivityMonitorPrefs.setRequested(this, false)
        scope.launch {
            clearPublished((application as MizakiApp).container.auth.validSession())
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }

    private fun updateNotification(message: String) {
        val manager = getSystemService(NotificationManager::class.java)
        manager.notify(NOTIFICATION_ID, buildNotification(message))
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID, "MIZAKI activity sharing", NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "Visible indicator while MIZAKI shares selected app activity."
                setShowBadge(false)
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun buildNotification(message: String): Notification {
        val stopIntent = PendingIntent.getService(
            this, 44, Intent(this, ActivityMonitorService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_mizaki)
            .setContentTitle("MIZAKI · Activity sharing")
            .setContentText(message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(message))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(0, "Stop sharing", stopIntent)
            .build()
    }

    private fun startAsForeground(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else startForeground(NOTIFICATION_ID, notification)
    }

    override fun onDestroy() {
        monitorJob?.cancel()
        scope.cancel()
        ActivityMonitorPrefs.setRequested(this, false)
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.mizaki.app.presence.START"
        const val ACTION_STOP = "com.mizaki.app.presence.STOP"
        const val CHANNEL_ID = "mizaki_activity_sharing"
        private const val NOTIFICATION_ID = 826
        private const val POLL_INTERVAL_MS = 20_000L
        private const val INITIAL_LOOKBACK_MS = 120_000L
        private const val EVENT_OVERLAP_MS = 2_000L

        fun start(context: Context) {
            val intent = Intent(context, ActivityMonitorService::class.java).setAction(ACTION_START)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
            else context.startService(intent)
        }

        fun stop(context: Context) {
            context.startService(Intent(context, ActivityMonitorService::class.java).setAction(ACTION_STOP))
        }
    }
}
