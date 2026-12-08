package com.mizaki.mobile

import android.content.Context
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties

data class MizakiSession(
    val userId: String,
    val email: String,
    val accessToken: String,
    val refreshToken: String,
    val expiresAt: Long
)

data class MizakiProfile(
    val id: String,
    val username: String,
    val displayName: String,
    val bio: String,
    val avatarUrl: String?,
    val bannerUrl: String?,
    val robloxUsername: String?
)

data class MizakiServer(
    val id: String,
    val name: String,
    val description: String,
    val iconUrl: String?
)

data class MizakiFriend(
    val id: String,
    val username: String,
    val displayName: String,
    val avatarUrl: String?,
    val status: String,
    val outgoing: Boolean
)

data class MizakiAchievement(
    val id: String,
    val name: String,
    val description: String,
    val category: String,
    val rarity: String,
    val icon: String,
    val unlocked: Boolean
)

class SecureSessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("mizaki_secure_session", Context.MODE_PRIVATE)
    private val keyAlias = "mizaki_session_key"

    private fun secretKey(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = store.getKey(keyAlias, null) as? SecretKey
        if (existing != null) return existing
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                keyAlias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    fun save(session: MizakiSession) {
        val json = JSONObject()
            .put("userId", session.userId)
            .put("email", session.email)
            .put("accessToken", session.accessToken)
            .put("refreshToken", session.refreshToken)
            .put("expiresAt", session.expiresAt)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        val encrypted = cipher.doFinal(json.toString().toByteArray(Charsets.UTF_8))
        val packed = cipher.iv + encrypted
        prefs.edit().putString("session", Base64.encodeToString(packed, Base64.NO_WRAP)).apply()
    }

    fun read(): MizakiSession? {
        val encoded = prefs.getString("session", null) ?: return null
        return try {
            val packed = Base64.decode(encoded, Base64.NO_WRAP)
            if (packed.size < 13) return null
            val iv = packed.copyOfRange(0, 12)
            val ciphertext = packed.copyOfRange(12, packed.size)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, iv))
            val json = JSONObject(String(cipher.doFinal(ciphertext), Charsets.UTF_8))
            MizakiSession(
                userId = json.getString("userId"),
                email = json.optString("email"),
                accessToken = json.getString("accessToken"),
                refreshToken = json.getString("refreshToken"),
                expiresAt = json.optLong("expiresAt")
            )
        } catch (_: Exception) {
            clear()
            null
        }
    }

    fun clear() {
        prefs.edit().remove("session").apply()
    }
}

object MizakiApi {
    val configured: Boolean
        get() = BuildConfig.SUPABASE_URL.isNotBlank() && BuildConfig.SUPABASE_ANON_KEY.isNotBlank()

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    private suspend fun request(
        path: String,
        method: String = "GET",
        body: JSONObject? = null,
        session: MizakiSession? = null,
        prefer: String? = null
    ): String = withContext(Dispatchers.IO) {
        if (!configured) throw IllegalStateException("The Android build is missing its public Supabase key. Ask the project owner to configure the MIZAKI_SUPABASE_ANON_KEY GitHub secret and rebuild.")
        val connection = URL(BuildConfig.SUPABASE_URL.trimEnd('/') + "/" + path.trimStart('/')).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("apikey", BuildConfig.SUPABASE_ANON_KEY)
            connection.setRequestProperty("Authorization", "Bearer " + (session?.accessToken ?: BuildConfig.SUPABASE_ANON_KEY))
            connection.setRequestProperty("Accept", "application/json")
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            if (prefer != null) connection.setRequestProperty("Prefer", prefer)
            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val response = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            if (code !in 200..299) {
                val message = try {
                    val json = JSONObject(response)
                    json.optString("msg").ifBlank {
                        json.optString("message").ifBlank {
                            json.optString("error_description").ifBlank { "Request failed ($code)." }
                        }
                    }
                } catch (_: Exception) {
                    "Request failed ($code)."
                }
                throw IllegalStateException(message)
            }
            response
        } finally {
            connection.disconnect()
        }
    }

    private fun sessionFrom(json: JSONObject): MizakiSession {
        val user = json.optJSONObject("user") ?: throw IllegalStateException("The sign-in response did not include a user.")
        val expiresIn = json.optLong("expires_in", 3600L)
        val expiresAt = if (json.has("expires_at")) json.optLong("expires_at") * 1000L
            else System.currentTimeMillis() + expiresIn * 1000L
        return MizakiSession(
            userId = user.getString("id"),
            email = user.optString("email"),
            accessToken = json.getString("access_token"),
            refreshToken = json.getString("refresh_token"),
            expiresAt = expiresAt
        )
    }

    suspend fun signIn(email: String, password: String): MizakiSession {
        val result = request(
            "auth/v1/token?grant_type=password",
            "POST",
            JSONObject().put("email", email.trim()).put("password", password)
        )
        return sessionFrom(JSONObject(result))
    }

    suspend fun signUp(email: String, password: String, username: String, displayName: String): MizakiSession? {
        val redirect = encode(BuildConfig.MIZAKI_WEB_URL + "/auth/verify")
        val result = request(
            "auth/v1/signup?redirect_to=" + redirect,
            "POST",
            JSONObject()
                .put("email", email.trim())
                .put("password", password)
                .put("data", JSONObject().put("username", username).put("display_name", displayName.ifBlank { username }))
        )
        val json = JSONObject(result)
        return if (json.has("access_token") && json.has("refresh_token")) sessionFrom(json) else null
    }

    suspend fun refresh(session: MizakiSession): MizakiSession {
        val result = request(
            "auth/v1/token?grant_type=refresh_token",
            "POST",
            JSONObject().put("refresh_token", session.refreshToken)
        )
        return sessionFrom(JSONObject(result))
    }

    suspend fun signOut(session: MizakiSession) {
        runCatching { request("auth/v1/logout", "POST", session = session) }
    }

    suspend fun loadProfile(session: MizakiSession): MizakiProfile {
        val response = request(
            "rest/v1/profiles?select=id,username,display_name,bio,avatar_url,banner_url,roblox_username&id=eq." +
                encode(session.userId) + "&limit=1",
            session = session
        )
        val rows = JSONArray(response)
        if (rows.length() == 0) throw IllegalStateException("Your MIZAKI profile hasn't been created yet. Sign out and sign in again, or finish email verification first.")
        val row = rows.getJSONObject(0)
        return MizakiProfile(
            id = row.getString("id"),
            username = row.optString("username", "player"),
            displayName = row.optString("display_name", "MIZAKI Player"),
            bio = row.optString("bio"),
            avatarUrl = row.optString("avatar_url").takeIf { it.isNotBlank() && it != "null" },
            bannerUrl = row.optString("banner_url").takeIf { it.isNotBlank() && it != "null" },
            robloxUsername = row.optString("roblox_username").takeIf { it.isNotBlank() && it != "null" }
        )
    }

    suspend fun saveProfile(session: MizakiSession, displayName: String, bio: String): MizakiProfile {
        val body = JSONObject().put("display_name", displayName.trim()).put("bio", bio.trim())
        request(
            "rest/v1/profiles?id=eq." + encode(session.userId),
            "PATCH",
            body,
            session,
            "return=minimal"
        )
        return loadProfile(session)
    }

    suspend fun loadServers(session: MizakiSession): List<MizakiServer> {
        val membershipResponse = request(
            "rest/v1/server_members?select=server_id&user_id=eq." + encode(session.userId),
            session = session
        )
        val memberships = JSONArray(membershipResponse)
        if (memberships.length() == 0) return emptyList()
        val ids = (0 until memberships.length()).map { memberships.getJSONObject(it).getString("server_id") }
        val response = request(
            "rest/v1/servers?select=id,name,description,icon_url&id=in.(" + ids.joinToString(",") + ")&order=created_at.desc",
            session = session
        )
        val rows = JSONArray(response)
        return (0 until rows.length()).map { index ->
            val row = rows.getJSONObject(index)
            MizakiServer(row.getString("id"), row.optString("name"), row.optString("description"), row.optString("icon_url").takeIf { it.isNotBlank() && it != "null" })
        }
    }

    suspend fun loadFriends(session: MizakiSession): List<MizakiFriend> {
        val filter = "(requester_id.eq." + session.userId + ",addressee_id.eq." + session.userId + ")"
        val response = request(
            "rest/v1/friendships?select=id,requester_id,addressee_id,status&or=" + encode(filter) + "&order=created_at.desc",
            session = session
        )
        val rows = JSONArray(response)
        if (rows.length() == 0) return emptyList()
        val records = (0 until rows.length()).map { rows.getJSONObject(it) }
        val otherIds = records.map {
            if (it.getString("requester_id") == session.userId) it.getString("addressee_id") else it.getString("requester_id")
        }.distinct()
        val peopleResponse = request(
            "rest/v1/profiles?select=id,username,display_name,avatar_url&id=in.(" + otherIds.joinToString(",") + ")",
            session = session
        )
        val people = JSONArray(peopleResponse)
        val byId = (0 until people.length()).associate { i ->
            val p = people.getJSONObject(i)
            p.getString("id") to p
        }
        return records.mapNotNull { row ->
            val requester = row.getString("requester_id")
            val outgoing = requester == session.userId
            val otherId = if (outgoing) row.getString("addressee_id") else requester
            val person = byId[otherId] ?: return@mapNotNull null
            MizakiFriend(
                id = otherId,
                username = person.optString("username", "player"),
                displayName = person.optString("display_name", "MIZAKI Player"),
                avatarUrl = person.optString("avatar_url").takeIf { it.isNotBlank() && it != "null" },
                status = row.optString("status", "pending"),
                outgoing = outgoing
            )
        }
    }

    suspend fun findMember(session: MizakiSession, username: String): MizakiFriend? {
        val response = request(
            "rest/v1/profiles?select=id,username,display_name,avatar_url&username=eq." + encode(username.trim()) + "&limit=1",
            session = session
        )
        val rows = JSONArray(response)
        if (rows.length() == 0) return null
        val row = rows.getJSONObject(0)
        if (row.getString("id") == session.userId) throw IllegalStateException("That's your own username.")
        return MizakiFriend(
            row.getString("id"),
            row.optString("username"),
            row.optString("display_name"),
            row.optString("avatar_url").takeIf { it.isNotBlank() && it != "null" },
            "found",
            false
        )
    }

    suspend fun sendFriendRequest(session: MizakiSession, otherUserId: String) {
        request(
            "rest/v1/friendships",
            "POST",
            JSONObject().put("requester_id", session.userId).put("addressee_id", otherUserId).put("status", "pending"),
            session,
            "return=minimal"
        )
    }

    suspend fun acceptFriendRequest(session: MizakiSession, otherUserId: String) {
        request(
            "rest/v1/friendships?requester_id=eq." + encode(otherUserId) + "&addressee_id=eq." + encode(session.userId) + "&status=eq.pending",
            "PATCH",
            JSONObject().put("status", "accepted").put("accepted_at", java.time.Instant.now().toString()),
            session,
            "return=minimal"
        )
    }

    suspend fun deleteFriendRequest(session: MizakiSession, otherUserId: String, outgoing: Boolean) {
        val requester = if (outgoing) session.userId else otherUserId
        val addressee = if (outgoing) otherUserId else session.userId
        request(
            "rest/v1/friendships?requester_id=eq." + encode(requester) + "&addressee_id=eq." + encode(addressee),
            "DELETE",
            session = session,
            prefer = "return=minimal"
        )
    }

    suspend fun loadAchievements(session: MizakiSession): List<MizakiAchievement> {
        val definitions = JSONArray(request(
            "rest/v1/achievement_definitions?select=id,name,description,category,rarity,icon&is_active=eq.true&order=sort_order.asc",
            session = session
        ))
        val unlockedRows = JSONArray(request(
            "rest/v1/user_achievements?select=achievement_id&user_id=eq." + encode(session.userId),
            session = session
        ))
        val unlocked = (0 until unlockedRows.length()).map { unlockedRows.getJSONObject(it).optString("achievement_id") }.toSet()
        return (0 until definitions.length()).map { index ->
            val row = definitions.getJSONObject(index)
            val id = row.getString("id")
            MizakiAchievement(
                id = id,
                name = row.optString("name"),
                description = row.optString("description"),
                category = row.optString("category"),
                rarity = row.optString("rarity", "Common"),
                icon = row.optString("icon", "🏆"),
                unlocked = id in unlocked
            )
        }
    }
}
