package com.mizaki.app.presence

import android.content.Context

/** Local opt-in for reading metadata from Android media sessions. */
object MusicMonitorPrefs {
    private const val PREFS = "mizaki_music_presence"
    private const val KEY_ENABLED = "music_detection_enabled"

    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ENABLED, false)

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ENABLED, enabled)
            .apply()
    }
}
