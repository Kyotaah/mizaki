package com.mizaki.app

import android.net.Uri
import android.os.Build
import android.graphics.Color
import android.content.Intent
import org.json.JSONObject
import com.mizaki.app.mochy.MochyApi
import com.mizaki.app.mochy.MochyDiscovery
import com.mizaki.app.mochy.MochyService
import com.mizaki.app.mochy.MochyState
import kotlin.concurrent.thread

/**
 * Handles messages delivered by AndroidX WebKit's origin-restricted WebMessageListener.
 * It accepts commands only from the top-level MIZAKI origin; no JavascriptInterface is exposed
 * to arbitrary frames. The page sends only a one-time pairing code, never its sign-in session.
 */
class NativeBridge(private val activity: MainActivity) {

    fun handleMessage(raw: String, sourceOrigin: Uri, isMainFrame: Boolean) {
        if (!isMainFrame || !activity.trustedPage || !activity.isTrustedOrigin(sourceOrigin)) return
        if (raw.length > MAX_MESSAGE_LENGTH) return
        val payload = runCatching { JSONObject(raw) }.getOrNull() ?: return

        when (payload.optString("action")) {
            "pairWithCode" -> pairWithCode(payload.optString("code"))
            "startMonitoring" -> startMonitoring()
            "stopMonitoring" -> stopMonitoring()
            "unlink" -> unlink()
            "openListenerSettings" -> openListenerSettings()
            "requestNotificationPermission" -> requestNotificationPermission()
            "openMochy" -> openMochy()
            "setChrome" -> setChrome(payload.optString("color"), payload.optBoolean("lightContent"))
        }
    }

    private fun pairWithCode(code: String) {
        if (code.isBlank() || code.length > 128) return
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

    private fun startMonitoring() {
        activity.runOnUiThread {
            if (SecureTokenStore.isLinked(activity)) MochyService.start(activity)
            MochyState.changed()
        }
    }

    private fun stopMonitoring() {
        activity.runOnUiThread {
            MochyService.stop(activity)
            MochyState.changed()
        }
    }

    private fun unlink() {
        activity.runOnUiThread {
            MochyService.stop(activity)
            SecureTokenStore.clear(activity)
            MochyState.reset()
            MochyState.changed()
        }
    }

    private fun openListenerSettings() {
        activity.runOnUiThread {
            val intent = Intent("android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            runCatching { activity.startActivity(intent) }
        }
    }

    private fun requestNotificationPermission() {
        activity.runOnUiThread { activity.askForNotifications() }
    }

    private fun openMochy() {
        activity.runOnUiThread {
            MochyDiscovery.launchIntent(activity)?.let { runCatching { activity.startActivity(it) } }
        }
    }

    private fun setChrome(color: String, lightContent: Boolean) {
        if (color.length > 32) return
        val parsed = runCatching { Color.parseColor(color) }.getOrNull() ?: return
        activity.runOnUiThread { activity.applyChrome(parsed, lightContent) }
    }

    private companion object {
        const val MAX_MESSAGE_LENGTH = 8_192
    }
}
