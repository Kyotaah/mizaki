package com.mizaki.app.mochy

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.mizaki.app.MainActivity
import com.mizaki.app.R

/** Foreground service that keeps listening to Mochy while the screen is off. The user can stop it any time. */
class MochyService : Service() {
    private var monitor: MochyMonitor? = null
    private var publisher: PresencePublisher? = null

    override fun onCreate() {
        super.onCreate()
        val channel = NotificationChannel(CHANNEL_ID, getString(R.string.mochy_channel), NotificationManager.IMPORTANCE_LOW)
            .apply {
                description = getString(R.string.mochy_channel_description)
                setShowBadge(false)
            }
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            MochyState.setMonitoringWanted(this, false)
            shutDown()
            return START_NOT_STICKY
        }
        // Restarted by Android with no intent: only continue if the user still wants listening.
        if (intent == null && !MochyState.monitoringWanted(this)) {
            stopSelf()
            return START_NOT_STICKY
        }

        startAsForeground(notification(getString(R.string.mochy_notification_waiting)))
        if (monitor == null) begin() else monitor?.recheckAccess()
        return START_STICKY
    }

    private fun begin() {
        val pub = PresencePublisher(
            this,
            onStatus = { message ->
                MochyState.publishStatus = message
                MochyState.changed()
            },
            onUnlinked = {
                MochyState.setMonitoringWanted(this, false)
                MochyState.changed()
                shutDown()
            },
        )
        publisher = pub
        monitor = MochyMonitor(
            this,
            onTrack = { track -> pub.submit(track) },
            onStatus = {
                val t = MochyState.track
                updateNotification(
                    if (t.hasTrack) "${t.playback.label}: ${t.title}" else getString(R.string.mochy_notification_waiting)
                )
                MochyState.changed()
            },
        ).also { it.start() }
        MochyState.changed()
    }

    private fun shutDown() {
        monitor?.stop()
        monitor = null
        publisher?.stop()
        publisher = null
        MochyState.reset()
        MochyState.changed()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        monitor?.stop()
        publisher?.stop()
        monitor = null
        publisher = null
        super.onDestroy()
    }

    private fun notification(text: String): Notification {
        val open = PendingIntent.getActivity(
            this, 1, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val stop = PendingIntent.getService(
            this, 2, Intent(this, MochyService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.mochy_notification_title))
            .setContentText(text)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .addAction(0, getString(R.string.mochy_stop), stop)
            .build()
    }

    private fun updateNotification(text: String) {
        getSystemService(NotificationManager::class.java).notify(NOTIFICATION_ID, notification(text))
    }

    private fun startAsForeground(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    companion object {
        private const val ACTION_STOP = "com.mizaki.app.action.STOP_MOCHY"
        private const val CHANNEL_ID = "mochy_listening"
        private const val NOTIFICATION_ID = 4121

        fun start(context: Context) {
            MochyState.setMonitoringWanted(context, true)
            ContextCompat.startForegroundService(context, Intent(context, MochyService::class.java))
        }

        fun stop(context: Context) {
            MochyState.setMonitoringWanted(context, false)
            context.startService(Intent(context, MochyService::class.java).setAction(ACTION_STOP))
        }
    }
}
