package com.mizaki.app.mochy

import android.content.Context
import androidx.core.app.NotificationManagerCompat
import com.mizaki.app.BuildConfig
import com.mizaki.app.SecureTokenStore
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArrayList

/** What the phone is doing right now. The web Settings page reads this through the JS bridge. */
object MochyState {
    private const val PREFS = "mizaki_app_state"
    private const val KEY_MONITORING = "monitoring"

    @Volatile var connection: String = "Not listening"
    @Volatile var track: Track = Track()
    @Volatile var source: Source = Source.NONE
    @Volatile var publishStatus: String = ""

    private val listeners = CopyOnWriteArrayList<() -> Unit>()

    fun addListener(listener: () -> Unit) { listeners.addIfAbsent(listener) }
    fun removeListener(listener: () -> Unit) { listeners.remove(listener) }
    fun changed() { listeners.forEach { runCatching(it) } }

    fun monitoringWanted(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_MONITORING, false)

    fun setMonitoringWanted(context: Context, wanted: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_MONITORING, wanted).apply()
    }

    fun reset() {
        connection = "Not listening"
        track = Track()
        source = Source.NONE
        publishStatus = ""
    }

    fun infoJson(context: Context): String {
        val app = context.applicationContext
        val t = track
        return JSONObject()
            .put("version", BuildConfig.VERSION_NAME)
            .put("linked", SecureTokenStore.isLinked(app))
            .put("monitoring", monitoringWanted(app))
            .put("mochyInstalled", MochyDiscovery.isMochyInstalled(app))
            .put("listenerAccess", MochyDiscovery.hasListenerAccess(app))
            .put("notificationsAllowed", NotificationManagerCompat.from(app).areNotificationsEnabled())
            .put("connection", connection)
            .put("playback", if (t.hasTrack) t.playback.label else "")
            .put("title", t.title)
            .put("artist", t.artist)
            .put("source", source.wire)
            .put("publishStatus", publishStatus)
            .toString()
    }
}
