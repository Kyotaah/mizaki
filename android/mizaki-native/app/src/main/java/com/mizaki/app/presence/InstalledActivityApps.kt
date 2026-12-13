package com.mizaki.app.presence

import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.app.AppOpsManager
import android.os.Process
import android.provider.Settings

data class InstalledActivityApp(val packageName: String, val label: String, val isGame: Boolean)

/** Lists launcher-visible apps only; it does not request broad QUERY_ALL_PACKAGES access. */
object InstalledActivityApps {
    fun load(context: Context): List<InstalledActivityApp> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val resolved = context.packageManager.queryIntentActivities(intent, 0)
        return resolved.mapNotNull { info ->
            val activity = info.activityInfo ?: return@mapNotNull null
            val packageName = activity.packageName
            if (packageName == context.packageName) return@mapNotNull null
            val appInfo = activity.applicationInfo
            InstalledActivityApp(
                packageName = packageName,
                label = runCatching { info.loadLabel(context.packageManager).toString() }.getOrDefault(packageName),
                isGame = appInfo.category == ApplicationInfo.CATEGORY_GAME,
            )
        }.distinctBy { it.packageName }
            .sortedWith(compareByDescending<InstalledActivityApp> { it.isGame }.thenBy { it.label.lowercase() })
    }

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        @Suppress("DEPRECATION")
        return appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName,
        ) == AppOpsManager.MODE_ALLOWED
    }

    fun openUsageAccessSettings(context: Context) {
        context.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
}
