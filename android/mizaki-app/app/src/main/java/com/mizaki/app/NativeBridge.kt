package com.mizaki.app

import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.webkit.JavascriptInterface
import com.mizaki.app.mochy.MochyApi
import com.mizaki.app.mochy.MochyDiscovery
import com.mizaki.app.mochy.MochyService
import com.mizaki.app.mochy.MochyState
import kotlin.concurrent.thread

/**
 * The `window.MizakiNative` object the website talks to. Only the MIZAKI origin is ever loaded
 * in the main frame, and every call here is also refused unless that page is showing. The page never
 * hands native code its sign-in. It passes a one-time pairing code, and native code exchanges that
 * for a revocable device token of its own.
 */
class NativeBridge(private val activity: MainActivity) {

    private fun trusted(): Boolean = activity.trustedPage

    @JavascriptInterface
    fun getInfo(): String = if (trusted()) MochyState.infoJson(activity) else "{}"

    @JavascriptInterface
    fun pairWithCode(code: String) {
        if (!trusted()) return
        val name = "MIZAKI app on ${Build.MANUFACTURER} ${Build.MODEL}".take(48)
        thread(name = "mizaki-pair") {
            MochyApi.exchange(code, name)
                .onSuccess { token ->
                    SecureTokenStore.save(activity.applicationContext, token)
                    MochyState.publishStatus = "This phone is linked."
                    activity.runOnUiThread {
                        MochyService.start(activity)
                        MochyState.changed()
                    }
                }
                .onFailure { error ->
                    MochyState.publishStatus = "Linking failed: ${error.message ?: "try again."}".take(160)
                    MochyState.changed()
                }
        }
    }

    @JavascriptInterface
    fun startMonitoring() {
        if (!trusted()) return
        activity.runOnUiThread {
            if (SecureTokenStore.isLinked(activity)) MochyService.start(activity)
            MochyState.changed()
        }
    }

    @JavascriptInterface
    fun stopMonitoring() {
        if (!trusted()) return
        activity.runOnUiThread {
            MochyService.stop(activity)
            MochyState.changed()
        }
    }

    @JavascriptInterface
    fun unlink() {
        if (!trusted()) return
        activity.runOnUiThread {
            MochyService.stop(activity)
            SecureTokenStore.clear(activity)
            MochyState.reset()
            MochyState.changed()
        }
    }

    @JavascriptInterface
    fun openListenerSettings() {
        if (!trusted()) return
        activity.runOnUiThread {
            val intent = Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { activity.startActivity(intent) }
        }
    }

    @JavascriptInterface
    fun requestNotificationPermission() {
        if (!trusted()) return
        activity.runOnUiThread { activity.askForNotifications() }
    }

    @JavascriptInterface
    fun openMochy() {
        if (!trusted()) return
        activity.runOnUiThread {
            MochyDiscovery.launchIntent(activity)?.let { runCatching { activity.startActivity(it) } }
        }
    }

    @JavascriptInterface
    fun setChrome(color: String, lightContent: Boolean) {
        if (!trusted()) return
        val parsed = runCatching { Color.parseColor(color) }.getOrNull() ?: return
        activity.runOnUiThread { activity.applyChrome(parsed, lightContent) }
    }
}
