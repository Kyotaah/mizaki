package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.NetworkException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject

data class Profile(
    val id: String,
    val username: String,
    val displayName: String,
    val bio: String,
    val avatarUrl: String?,
    val robloxUsername: String?,
    val robloxVerified: Boolean,
    val createdAt: String?,
)

class DataException(val kind: Kind, message: String) : Exception(message) {
    enum class Kind { Network, Unauthorized, NotFound, Server }
}

/** Minimal PostgREST client for the public profile row. Row Level Security still applies. */
class ProfileApi(
    private val supabaseUrl: String,
    private val anonKey: String,
    private val http: Http,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun fetchProfile(session: Session): Profile {
        val url = supabaseUrl.trimEnd('/') + "/rest/v1/profiles" +
            "?select=id,username,display_name,bio,avatar_url,roblox_username,roblox_verified_at,created_at" +
            "&id=eq.${session.userId}&limit=1"
        val res = try {
            http.execute(
                HttpRequest(
                    "GET", url,
                    mapOf("apikey" to anonKey, "Authorization" to "Bearer ${session.accessToken}", "Accept" to "application/json"),
                )
            )
        } catch (e: NetworkException) {
            throw DataException(DataException.Kind.Network, "Can't reach MIZAKI.")
        }
        when {
            res.status == 401 || res.status == 403 -> throw DataException(DataException.Kind.Unauthorized, "Session rejected.")
            !res.ok -> throw DataException(DataException.Kind.Server, "Server error ${res.status}.")
        }
        val rows: JsonArray = try {
            json.parseToJsonElement(res.body).jsonArray
        } catch (e: Exception) {
            throw DataException(DataException.Kind.Server, "Unexpected response.")
        }
        val o = rows.firstOrNull()?.jsonObject
            ?: throw DataException(DataException.Kind.NotFound, "Profile not found.")
        return o.toProfile()
    }

    private fun JsonObject.toProfile(): Profile {
        fun s(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull
        return Profile(
            id = s("id").orEmpty(),
            username = s("username").orEmpty(),
            displayName = s("display_name").orEmpty(),
            bio = s("bio").orEmpty(),
            avatarUrl = s("avatar_url"),
            robloxUsername = s("roblox_username"),
            robloxVerified = s("roblox_verified_at") != null,
            createdAt = s("created_at"),
        )
    }
}
