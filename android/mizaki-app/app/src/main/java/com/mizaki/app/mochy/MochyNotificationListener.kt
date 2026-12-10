package com.mizaki.app.mochy

import android.service.notification.NotificationListenerService

/**
 * Exists only so Android lets MIZAKI list active media sessions once the user grants notification access.
 * It never overrides the notification callbacks, so no notification content is ever read or stored.
 */
class MochyNotificationListener : NotificationListenerService() {
    override fun onListenerConnected() {
        super.onListenerConnected()
        MochyRuntime.listenerChanged()
    }

    override fun onListenerDisconnected() {
        super.onListenerDisconnected()
        MochyRuntime.listenerChanged()
    }
}

/** Lets the listener service nudge the running monitor without holding a reference to it. */
object MochyRuntime {
    @Volatile var onListenerChange: (() -> Unit)? = null
    fun listenerChanged() { onListenerChange?.invoke() }
}
