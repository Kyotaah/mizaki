package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.http.FilePart
import com.mizaki.app.core.http.MultipartBody
import com.mizaki.app.design.ProfileAppearance
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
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
    private companion object {
        const val SELECT = "id,username,display_name,bio,avatar_url,banner_url,decoration_id,profile_appearance," +
            "roblox_username,roblox_verified_at,created_at"
    }

    fun fetchProfile(session: Session): Profile {
        val body = rest.postgrest("profiles?select=$SELECT&id=eq.${session.userId}&limit=1", session)
        val row = (body as? JsonArray)?.firstOrNull() as? JsonObject
            ?: throw DataException(DataException.Kind.NotFound, "Profile not found.")
        return row.toProfile()
    }

    /**
     * Saves name, bio and appearance. Unlike the website (which upserts the whole row) this only sends the
     * columns being changed, so it can never touch the username or the avatar and banner.
     */
    fun updateProfile(session: Session, edit: ProfileEdit): Profile {
        ProfileRules.displayNameError(edit.displayName)?.let { throw DataException(DataException.Kind.Rejected, it) }
        ProfileRules.bioError(edit.bio)?.let { throw DataException(DataException.Kind.Rejected, it) }
        val body = buildJsonObject {
            put("display_name", JsonPrimitive(edit.displayName.trim()))
            put("bio", JsonPrimitive(edit.bio))
            put("profile_appearance", edit.appearance.toJson())
        }
        return patch(session, body)
    }

    /** Asks the Worker to check the password and change the username. Returns the stored username. */
    fun changeUsername(session: Session, username: String, password: String): String {
        val name = ProfileRules.cleanUsername(username)
        ProfileRules.usernameError(name)?.let { throw DataException(DataException.Kind.Rejected, it) }
        if (password.isEmpty()) throw DataException(DataException.Kind.Rejected, "Enter your current password.")
        val reply = rest.workerJson("POST", "/api/profile/username", session, buildJsonObject {
            put("username", JsonPrimitive(name))
            put("password", JsonPrimitive(password))
        })
        return ((reply as? JsonObject)?.get("username") as? JsonPrimitive)?.contentOrNull ?: name
    }

    /** Uploads a validated image; the Worker publishes it and updates the profile before returning. */
    fun uploadMedia(session: Session, kind: MediaKind, mime: String?, bytes: ByteArray): String {
        ProfileMediaRules.error(kind, mime, bytes)?.let { throw DataException(DataException.Kind.Rejected, it) }
        val form = MultipartBody.build(
            mapOf("mediaType" to kind.field),
            FilePart("file", "upload." + ProfileMediaRules.extension(mime!!), mime, bytes),
        )
        val reply = rest.workerMultipart("/api/profile/media", session, form) as? JsonObject
        val status = (reply?.get("status") as? JsonPrimitive)?.contentOrNull
        val url = (reply?.get("url") as? JsonPrimitive)?.contentOrNull
        if (status != "published" || url.isNullOrBlank()) {
            throw DataException(DataException.Kind.Server, "MIZAKI did not confirm that the image was published.")
        }
        return url
    }

    /** Clearing a picture is allowed directly; new pictures are published by the Worker after validation. */
    fun removeMedia(session: Session, kind: MediaKind): Profile {
        val column = if (kind == MediaKind.Avatar) "avatar_url" else "banner_url"
        return patch(session, buildJsonObject { put(column, JsonNull) })
    }

    private fun patch(session: Session, body: JsonObject): Profile {
        val reply = rest.postgrestWrite("PATCH", "profiles?id=eq.${session.userId}&select=$SELECT", session, body, "return=representation")
        val row = (reply as? JsonArray)?.firstOrNull() as? JsonObject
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
