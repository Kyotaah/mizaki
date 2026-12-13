package com.mizaki.app.core.data

import com.mizaki.app.design.ProfileAppearance
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject

/** What the member can change in the profile editor. Limits copy src/pages/Profile.tsx and the database. */
object ProfileRules {
    const val DISPLAY_NAME_MAX = 32
    const val BIO_MAX = 160
    const val USERNAME_MIN = 3
    const val USERNAME_MAX = 20
    private val USERNAME = Regex("^[a-zA-Z0-9_]+$")

    fun displayNameError(raw: String): String? {
        val v = raw.trim()
        return when {
            v.isEmpty() -> "Enter a display name."
            v.length > DISPLAY_NAME_MAX -> "Use $DISPLAY_NAME_MAX characters or fewer."
            else -> null
        }
    }

    fun bioError(raw: String): String? = if (raw.length > BIO_MAX) "Use $BIO_MAX characters or fewer." else null

    /** Same rule as the Worker's validUsername: 3 to 20 letters, digits or underscores. */
    fun usernameError(raw: String): String? = when {
        raw.length < USERNAME_MIN -> "Use at least $USERNAME_MIN characters."
        raw.length > USERNAME_MAX -> "Use $USERNAME_MAX characters or fewer."
        !USERNAME.matches(raw) -> "Use letters, numbers and underscores only."
        else -> null
    }

    /** The web lower-cases usernames as you type and the Worker lower-cases again. */
    fun cleanUsername(raw: String): String = raw.trim().lowercase()
}

enum class MediaKind(val field: String, val label: String, val maxBytes: Long) {
    Avatar("avatar", "Avatar", 5L * 1024 * 1024),
    Banner("banner", "Banner", 10L * 1024 * 1024),
}

/** Checks an image before it is sent, the same way the Worker does after it arrives. */
object ProfileMediaRules {
    val mimeTypes = listOf("image/jpeg", "image/png", "image/webp", "image/gif")

    fun extension(mime: String): String = when (mime) {
        "image/jpeg" -> "jpg"; "image/png" -> "png"; "image/webp" -> "webp"; "image/gif" -> "gif"; else -> "bin"
    }

    /** Null means the image is acceptable. */
    fun error(kind: MediaKind, mime: String?, bytes: ByteArray): String? = when {
        mime == null || mime !in mimeTypes -> "Use a JPG, PNG, WebP or GIF image."
        bytes.isEmpty() || bytes.size > kind.maxBytes -> "Maximum ${kind.maxBytes / (1024 * 1024)} MB for ${kind.field} images."
        !signatureMatches(bytes, mime) -> "That file does not match its image format."
        else -> null
    }

    /** Magic-number check, mirrors validImageSignature in worker/routes/profile.ts. */
    fun signatureMatches(b: ByteArray, mime: String): Boolean {
        fun at(i: Int) = if (i < b.size) b[i].toInt() and 0xFF else -1
        fun ascii(from: Int, to: Int) = if (b.size >= to) String(b, from, to - from, Charsets.US_ASCII) else ""
        return when (mime) {
            "image/jpeg" -> b.size > 3 && at(0) == 0xFF && at(1) == 0xD8 && at(2) == 0xFF
            "image/png" -> b.size > 8 && at(0) == 0x89 && at(1) == 0x50 && at(2) == 0x4E && at(3) == 0x47
            "image/gif" -> ascii(0, 6).let { it == "GIF87a" || it == "GIF89a" }
            "image/webp" -> ascii(0, 4) == "RIFF" && ascii(8, 12) == "WEBP"
            else -> false
        }
    }
}

/** What the editor saves in one call. Username and images go through the Worker instead. */
data class ProfileEdit(val displayName: String, val bio: String, val appearance: ProfileAppearance)

/** The JSON stored in profiles.profile_appearance, in the web's key order and types. */
fun ProfileAppearance.toJson(): JsonObject = buildJsonObject {
    put("background", JsonPrimitive(background))
    put("gradient", JsonPrimitive(gradient))
    put("accent", JsonPrimitive(accent))
    put("colorsEnabled", JsonPrimitive(colorsEnabled))
    put("effect", JsonPrimitive(effect))
    put("layout", JsonPrimitive(layout))
    put("radius", JsonPrimitive(radius))
}
