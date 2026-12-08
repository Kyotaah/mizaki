package com.mizaki.mochybridge

import android.content.Context
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Small HTTPS client for the MIZAKI Worker. The Supabase session is never sent to this app. */
object MochyBridgeApi {
    // The current MIZAKI workers.dev origin; only HTTPS requests are made.
    private const val API_ROOT = "https://mizaki.mizaki.workers.dev"
    private val mainHandler = Handler(Looper.getMainLooper())

    fun exchangePairingCode(
        context: Context,
        code: String,
        deviceName: String,
        callback: (Result<Unit>) -> Unit
    ) {
        Thread {
            val result = runCatching {
                val payload = JSONObject()
                    .put("code", code.trim().uppercase().filter { it.isLetterOrDigit() })
                    .put("deviceName", deviceName.take(48))
                val response = request("/api/mochy/exchange", "POST", null, payload)
                val token = response.optString("bridgeToken").takeIf { it.length >= 40 }
                    ?: throw IllegalStateException("MIZAKI did not return a valid device credential.")
                SecureTokenStore.save(context.applicationContext, token)
            }
            mainHandler.post { callback(result) }
        }.start()
    }

    fun publish(
        context: Context,
        title: String,
        artist: String,
        album: String,
        playbackState: String,
        durationMs: Long,
        positionMs: Long,
        artworkUrl: String
    ) {
        val appContext = context.applicationContext
        val token = SecureTokenStore.read(appContext) ?: return
        Thread {
            try {
                val payload = JSONObject()
                    .put("title", title.take(180))
                    .put("artist", artist.take(180))
                    .put("album", album.take(180))
                    .put("playbackState", playbackState)
                    .put("durationMs", durationMs.coerceIn(0L, 86_400_000L))
                    .put("positionMs", positionMs.coerceAtLeast(0L))
                    .put("artworkUrl", artworkUrl.takeIf { it.startsWith("https://") } ?: "")
                request("/api/mochy/presence", "PUT", token, payload)
            } catch (error: Exception) {
                // A 401 means the user revoked or replaced this device in MIZAKI Settings.
                if (error.message?.startsWith("HTTP 401") == true) {
                    SecureTokenStore.clear(appContext)
                }
            }
        }.start()
    }

    fun clearPresence(context: Context) {
        val appContext = context.applicationContext
        val token = SecureTokenStore.read(appContext) ?: return
        Thread {
            try {
                request("/api/mochy/presence", "DELETE", token, null)
            } catch (error: Exception) {
                if (error.message?.startsWith("HTTP 401") == true) {
                    SecureTokenStore.clear(appContext)
                }
            }
        }.start()
    }

    @Throws(Exception::class)
    private fun request(
        path: String,
        method: String,
        token: String?,
        payload: JSONObject?
    ): JSONObject {
        val connection = (URL(API_ROOT + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 10_000
            useCaches = false
            setRequestProperty("Accept", "application/json")
            if (payload != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
            if (!token.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $token")
            }
        }

        try {
            if (payload != null) {
                connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (status !in 200..299) {
                val message = runCatching { JSONObject(text).optString("error") }.getOrNull()
                throw IllegalStateException("HTTP $status: ${message?.takeIf { it.isNotBlank() } ?: "MIZAKI request failed."}")
            }
            return if (text.isBlank()) JSONObject() else JSONObject(text)
        } finally {
            connection.disconnect()
        }
    }
}
