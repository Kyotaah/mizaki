package com.mizaki.app.presence

import android.content.Context

/** The selected app allow-list remains on this device; it is never uploaded to MIZAKI. */
object ActivityMonitorPrefs {
    private const val FILE = "mizaki_activity_monitor"
    private const val KEY_PACKAGES = "selected_packages"
    private const val KEY_RUNNING = "monitor_requested"

    fun selectedPackages(context: Context): Set<String> =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
            .getStringSet(KEY_PACKAGES, emptySet())?.toSet().orEmpty()

    fun setSelectedPackages(context: Context, packages: Set<String>) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit()
            .putStringSet(KEY_PACKAGES, packages.toSet()).apply()
    }

    fun requested(context: Context): Boolean =
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).getBoolean(KEY_RUNNING, false)

    fun setRequested(context: Context, requested: Boolean) {
        context.getSharedPreferences(FILE, Context.MODE_PRIVATE).edit().putBoolean(KEY_RUNNING, requested).apply()
    }
}
