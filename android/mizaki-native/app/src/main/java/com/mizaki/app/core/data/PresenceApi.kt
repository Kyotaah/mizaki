package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

data class PresenceDevice(val id: String, val sourceKey: String, val deviceName: String, val lastSeenAt: String)
data class PresenceSettings(val enabled: Boolean, val visibility: String, val devices: List<PresenceDevice>)
data class PresenceActivity(
    val sourceKey: String, val activityKey: String, val activityType: String, val appId: String,
    val appName: String, val details: String, val state: String, val startedAt: String,
    val updatedAt: String, val expiresAt: String,
)
data class MochyConnection(
    val enabled: Boolean,
    val connected: Boolean,
    val visibility: String,
    val deviceName: String?,
    val lastSeenAt: String?,
)
data class MochyPairingCode(val code: String, val expiresAt: String)
data class NativeMusicUpdate(
    val sourceApp: String,
    val sourcePackage: String,
    val title: String,
    val artist: String,
    val album: String,
    val playbackState: String,
    val durationMs: Long,
    val positionMs: Long,
    val artworkUrl: String?,
)

data class PresenceUpdate(
    val sourceKey: String, val activityKey: String, val activityType: String, val appId: String,
    val appName: String, val details: String, val state: String, val startedAt: String,
)

/** All native activity reads and writes go through the privacy-enforcing Worker API. */
class PresenceApi(private val rest: RestClient) {
    fun settings(session: Session): PresenceSettings {
        val obj = rest.worker("GET", "/api/presence/settings", session).jsonObject
        val devices = obj["devices"]?.jsonArray?.mapNotNull { item ->
            val row = item as? JsonObject ?: return@mapNotNull null
            PresenceDevice(row.text("id"), row.text("sourceKey"), row.text("deviceName"), row.text("lastSeenAt"))
        }.orEmpty()
        return PresenceSettings(
            enabled = obj["enabled"]?.jsonPrimitive?.booleanOrNull == true,
            visibility = obj.text("visibility").ifBlank { "friends" },
            devices = devices,
        )
    }

    fun updateSettings(session: Session, enabled: Boolean, visibility: String) {
        rest.workerJson("PUT", "/api/presence/settings", session, buildJsonObject {
            put("enabled", enabled)
            put("visibility", visibility)
        })
    }

    fun publish(session: Session, update: PresenceUpdate) {
        rest.workerJson("PUT", "/api/presence/activity", session, buildJsonObject {
            put("sourceKey", update.sourceKey)
            put("activityKey", update.activityKey)
            put("activityType", update.activityType)
            put("appId", update.appId)
            put("appName", update.appName)
            put("details", update.details)
            put("state", update.state)
            put("startedAt", update.startedAt)
        })
    }

    fun clear(session: Session, sourceKey: String, activityKey: String) {
        rest.worker("DELETE", "/api/presence/activity?sourceKey=$sourceKey&activityKey=$activityKey", session)
    }

    fun profile(session: Session?, userId: String): List<PresenceActivity> {
        val result = rest.worker("GET", "/api/presence/profile?userId=$userId", session).jsonObject
        return result["activities"]?.jsonArray?.mapNotNull { item ->
            val row = item as? JsonObject ?: return@mapNotNull null
            PresenceActivity(
                sourceKey = row.text("sourceKey"), activityKey = row.text("activityKey"),
                activityType = row.text("activityType"), appId = row.text("appId"),
                appName = row.text("appName"), details = row.text("details"), state = row.text("state"),
                startedAt = row.text("startedAt"), updatedAt = row.text("updatedAt"), expiresAt = row.text("expiresAt"),
            )
        }.orEmpty()
    }

    fun mochyConnection(session: Session): MochyConnection {
        val obj = rest.worker("GET", "/api/mochy/settings", session).jsonObject
        return MochyConnection(
            enabled = obj["enabled"]?.jsonPrimitive?.booleanOrNull == true,
            connected = obj["connected"]?.jsonPrimitive?.booleanOrNull == true,
            visibility = obj.text("visibility").ifBlank { "friends" },
            deviceName = obj.text("deviceName").takeIf { it.isNotBlank() },
            lastSeenAt = obj.text("lastSeenAt").takeIf { it.isNotBlank() },
        )
    }

    fun updateMochySharing(session: Session, enabled: Boolean, visibility: String) {
        rest.workerJson("PUT", "/api/mochy/settings", session, buildJsonObject {
            put("enabled", enabled)
            put("visibility", visibility)
        })
    }

    fun createMochyPairingCode(session: Session): MochyPairingCode {
        val obj = rest.workerJson("POST", "/api/mochy/pairing", session, buildJsonObject {}).jsonObject
        return MochyPairingCode(obj.text("code"), obj.text("expiresAt"))
    }

    fun disconnectMochy(session: Session) {
        rest.worker("DELETE", "/api/mochy/connection", session)
    }

    fun publishNativeMusic(session: Session, update: NativeMusicUpdate) {
        rest.workerJson("PUT", "/api/mochy/native", session, buildJsonObject {
            put("sourceApp", update.sourceApp)
            put("sourcePackage", update.sourcePackage)
            put("title", update.title)
            put("artist", update.artist)
            put("album", update.album)
            put("playbackState", update.playbackState)
            put("durationMs", update.durationMs)
            put("positionMs", update.positionMs)
            update.artworkUrl?.let { put("artworkUrl", it) }
        })
    }

    fun clearNativeMusic(session: Session) {
        rest.worker("DELETE", "/api/mochy/native", session)
    }

    fun revokeDevice(session: Session, id: String) {
        rest.worker("DELETE", "/api/presence/devices?id=$id", session)
    }

    private fun JsonObject.text(key: String): String = this[key]?.jsonPrimitive?.contentOrNull.orEmpty()
}
