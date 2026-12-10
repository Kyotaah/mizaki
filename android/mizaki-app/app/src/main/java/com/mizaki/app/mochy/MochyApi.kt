package com.mizaki.app.mochy

import com.mizaki.app.BuildConfig
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * HTTPS client for the MIZAKI Worker. All calls block, so run them off the main thread.
 * Only a revocable device token is ever sent. The MIZAKI sign-in never reaches native code.
 */
object MochyApi {
    sealed interface Outcome {
        data object Accepted : Outcome
        data object Cleared : Outcome
        data object SharingOff : Outcome
        /** The token was revoked or replaced (HTTP 401). */
        data object Unlinked : Outcome
        data class Failed(val message: String) : Outcome
    }

    private class HttpFailure(val status: Int, message: String) : Exception(message)

    /** Trades a one-time pairing code for this phone's device token. */
    fun exchange(code: String, deviceName: String): Result<String> = runCatching {
        val payload = JSONObject()
            .put("code", code.trim().uppercase().filter { it.isLetterOrDigit() })
            .put("deviceName", deviceName.take(48))
        val token = request("/api/mochy/exchange", "POST", null, payload).optString("bridgeToken")
        check(token.length >= 40) { "MIZAKI did not return a valid device credential." }
        token
    }

    fun put(token: String, track: Track): Outcome = runCatching {
        val payload = JSONObject()
            .put("title", track.title)
            .put("artist", track.artist)
            .put("album", track.album)
            .put("playbackState", track.playback.wire)
            .put("durationMs", track.durationMs)
            .put("positionMs", track.positionAt(android.os.SystemClock.elapsedRealtime()))
            .put("artworkUrl", track.artworkUrl)
        val response = request("/api/mochy/presence", "PUT", token, payload)
        when {
            response.optString("reason") == "sharing_disabled" -> Outcome.SharingOff
            response.optBoolean("accepted") && response.optBoolean("cleared") -> Outcome.Cleared
            response.optBoolean("accepted") -> Outcome.Accepted
            else -> Outcome.Failed("MIZAKI did not accept the update.")
        }
    }.getOrElse(::toOutcome)

    fun delete(token: String): Outcome = runCatching {
        request("/api/mochy/presence", "DELETE", token, null)
        Outcome.Cleared as Outcome
    }.getOrElse(::toOutcome)

    private fun toOutcome(error: Throwable): Outcome =
        if (error is HttpFailure && error.status == 401) Outcome.Unlinked
        else Outcome.Failed(error.message?.take(110) ?: "Network request failed.")

    private fun request(path: String, method: String, token: String?, payload: JSONObject?): JSONObject {
        val connection = (URL(BuildConfig.MIZAKI_WEB_URL + path).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 10_000
            readTimeout = 10_000
            useCaches = false
            setRequestProperty("Accept", "application/json")
            if (payload != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
            if (!token.isNullOrBlank()) setRequestProperty("Authorization", "Bearer $token")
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
                throw HttpFailure(status, message?.takeIf { it.isNotBlank() } ?: "MIZAKI request failed (HTTP $status).")
            }
            return if (text.isBlank()) JSONObject() else JSONObject(text)
        } finally {
            connection.disconnect()
        }
    }
}
