package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import com.mizaki.app.design.ProfileAppearance
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

data class Profile(
    val id: String,
    val username: String,
    val displayName: String,
    val bio: String,
    val avatarUrl: String?,
    val bannerUrl: String?,
    val decorationId: String?,
    val appearance: ProfileAppearance,
    val robloxUsername: String?,
    val robloxVerified: Boolean,
    val createdAt: String?,
)

class ProfileApi(private val rest: RestClient) {
    fun fetchProfile(session: Session): Profile {
        val select = "id,username,display_name,bio,avatar_url,banner_url,decoration_id,profile_appearance," +
            "roblox_username,roblox_verified_at,created_at"
        val body = rest.postgrest("profiles?select=$select&id=eq.${session.userId}&limit=1", session)
        val row = (body as? JsonArray)?.firstOrNull() as? JsonObject
            ?: throw DataException(DataException.Kind.NotFound, "Profile not found.")
        return row.toProfile()
    }

    internal fun JsonObject.toProfile(): Profile {
        fun s(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
        return Profile(
            id = s("id").orEmpty(),
            username = s("username").orEmpty(),
            displayName = s("display_name").orEmpty(),
            bio = s("bio").orEmpty(),
            avatarUrl = s("avatar_url"),
            bannerUrl = s("banner_url"),
            decorationId = s("decoration_id"),
            appearance = ProfileAppearance.from(this["profile_appearance"]),
            robloxUsername = s("roblox_username"),
            robloxVerified = s("roblox_verified_at") != null,
            createdAt = s("created_at"),
        )
    }
}
