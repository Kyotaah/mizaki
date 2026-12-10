package com.mizaki.app.mochy

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationManagerCompat

/** Finds Mochy on this phone without relying on one hard-coded class name. */
object MochyDiscovery {
    // Known package names, kept as a fallback when service discovery finds nothing.
    private val KNOWN_PACKAGES = listOf("com.mochyy.mochymusic", "com.mochyy.mochymusic.debug")
    private const val KNOWN_SERVICE = "com.mochyy.mochymusic.playback.MusicService"

    // Every way an Android music app can publish a controllable media session.
    private val MEDIA_ACTIONS = listOf(
        "androidx.media3.session.MediaLibraryService",
        "androidx.media3.session.MediaSessionService",
        "android.media.browse.MediaBrowserService",
    )

    fun isMochyPackage(packageName: String?): Boolean =
        packageName != null && (packageName in KNOWN_PACKAGES || packageName.contains("mochy", ignoreCase = true))

    /** Media services published by Mochy, best match first. */
    fun findServices(context: Context): List<ComponentName> {
        val pm = context.packageManager
        val found = LinkedHashSet<ComponentName>()
        for (action in MEDIA_ACTIONS) {
            val services = runCatching { pm.queryIntentServices(Intent(action), 0) }.getOrDefault(emptyList())
            for (info in services) {
                val service = info.serviceInfo ?: continue
                if (isMochyPackage(service.packageName)) found.add(ComponentName(service.packageName, service.name))
            }
        }
        for (pkg in KNOWN_PACKAGES) {
            if (isInstalled(pm, pkg)) found.add(ComponentName(pkg, KNOWN_SERVICE))
        }
        // The release build comes before the debug build.
        return found.sortedBy { it.packageName.endsWith(".debug") }
    }

    fun isMochyInstalled(context: Context): Boolean =
        KNOWN_PACKAGES.any { isInstalled(context.packageManager, it) } || findServices(context).isNotEmpty()

    fun launchIntent(context: Context): Intent? {
        val pm = context.packageManager
        val packages = KNOWN_PACKAGES + findServices(context).map { it.packageName }
        return packages.firstNotNullOfOrNull { pm.getLaunchIntentForPackage(it) }
    }

    fun hasListenerAccess(context: Context): Boolean =
        NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.packageName)

    private fun isInstalled(pm: PackageManager, pkg: String): Boolean = runCatching {
        @Suppress("DEPRECATION")
        pm.getApplicationInfo(pkg, 0)
    }.isSuccess
}
