package com.mizaki.app.presence

/** Pure event model so foreground lifecycle decisions can be unit-tested without UsageStatsManager. */
data class ForegroundSignal(
    val packageName: String,
    val foreground: Boolean,
    val timestamp: Long,
    val screenInteractive: Boolean = true,
)

object ForegroundActivityReducer {
    fun apply(currentPackage: String?, signals: List<ForegroundSignal>, allowedPackages: Set<String>): String? {
        var active = currentPackage
        signals.sortedBy { it.timestamp }.forEach { signal ->
            when {
                !signal.screenInteractive -> active = null
                signal.foreground -> active = signal.packageName
                active == signal.packageName -> active = null
            }
        }
        return active?.takeIf { it in allowedPackages }
    }
}
