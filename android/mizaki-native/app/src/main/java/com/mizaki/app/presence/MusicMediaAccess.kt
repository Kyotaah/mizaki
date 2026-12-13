package com.mizaki.app.presence

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.text.TextUtils

/** User-controlled Android Notification Access required to enumerate other apps' media sessions. */
object MusicMediaAccess {
    fun isGranted(context: Context): Boolean {
        val enabledListeners = Settings.Secure.getString(
            context.contentResolver,
            "enabled_notification_listeners",
        ).orEmpty()
        val expected = ComponentName(context, MusicMediaSessionListener::class.java)
        return enabledListeners.split(':').any { entry ->
            ComponentName.unflattenFromString(entry) == expected
        }
    }

    fun openSettings(context: Context) {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }
}
