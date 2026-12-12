package com.mizaki.app.core.auth

import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.NetworkException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

sealed interface SignUpResult {
    data class SignedIn(val session: Session) : SignUpResult
    /** Email confirmation is on, so no session exists until the link is opened. */
    data object NeedsVerification : SignUpResult
}

/**
 * Thin Supabase GoTrue client. Uses only the public anon key.
 * The email link points at the same /auth/verify page the website uses.
 */
class AuthApi(
    private val supabaseUrl: String,
    private val anonKey: String,
    private val http: Http,
    private val verifyRedirect: String,
    private val nowEpochSec: () -> Long = { System.currentTimeMillis() / 1000 },
) {
    private val json = Json { ignoreUnknownKeys = true }
    private val base get() = supabaseUrl.trimEnd('/') + "/auth/v1"

    fun signIn(email: String, password: String): Session {
        val res = post("/token?grant_type=password", buildJsonObject {
            put("email", email.trim()); put("password", password)
        })
        return parseSession(res) ?: throw AuthException(AuthFailure.Unknown)
    }

    fun refresh(refreshToken: String): Session {
        val res = post("/token?grant_type=refresh_token", buildJsonObject { put("refresh_token", refreshToken) })
        return parseSession(res) ?: throw AuthException(AuthFailure.SessionExpired)
    }

    fun signUp(email: String, password: String, username: String, displayName: String): SignUpResult {
        val res = post("/signup?redirect_to=${java.net.URLEncoder.encode(verifyRedirect, "UTF-8")}", buildJsonObject {
            put("email", email.trim()); put("password", password)
            put("data", buildJsonObject {
                put("username", username)
                put("display_name", displayName.ifBlank { username })
            })
        })
        val session = parseSession(res)
        return if (session != null) SignUpResult.SignedIn(session) else SignUpResult.NeedsVerification
    }

    fun resendConfirmation(email: String) {
        post("/resend?redirect_to=${java.net.URLEncoder.encode(verifyRedirect, "UTF-8")}", buildJsonObject {
            put("type", "signup"); put("email", email.trim())
        })
    }

    /** Best effort. A failed revoke must not stop the local sign out. */
    fun signOut(accessToken: String) {
        try {
            exec("POST", "/logout", "{}", accessToken)
        } catch (_: AuthException) {
        }
    }

    private fun post(path: String, body: JsonObject): HttpResponse = exec("POST", path, body.toString(), null)

    private fun exec(method: String, path: String, body: String, bearer: String?): HttpResponse {
        if (anonKey.isBlank()) throw AuthException(AuthFailure.NotConfigured)
        // The publishable key (sb_publishable_...) is not a JWT, so it goes only in apikey.
        // Authorization carries a user access token when one exists, never the key itself.
        val headers = buildMap {
            put("apikey", anonKey)
            put("Content-Type", "application/json")
            if (bearer != null) put("Authorization", "Bearer $bearer")
        }
        val res = try {
            http.execute(HttpRequest(method, base + path, headers, body))
        } catch (e: NetworkException) {
            throw AuthException(AuthFailure.Network)
        }
        if (!res.ok) throw AuthException(parseError(res))
        return res
    }

    private fun parseError(res: HttpResponse): AuthFailure {
        val obj = runCatching { json.parseToJsonElement(res.body).jsonObject }.getOrNull()
        fun str(key: String) = (obj?.get(key) as? JsonPrimitive)?.contentOrNull
        val code = str("error_code") ?: str("error")
        val message = str("msg") ?: str("message") ?: str("error_description")
        return AuthErrorMapper.map(res.status, code, message)
    }

    private fun parseSession(res: HttpResponse): Session? {
        val obj = runCatching { json.parseToJsonElement(res.body).jsonObject }.getOrNull() ?: return null
        val access = obj["access_token"]?.jsonPrimitive?.contentOrNull ?: return null
        val refresh = obj["refresh_token"]?.jsonPrimitive?.contentOrNull ?: return null
        val user = obj["user"] as? JsonObject
        val userId = user?.get("id")?.jsonPrimitive?.contentOrNull ?: return null
        val expiresAt = obj["expires_at"]?.jsonPrimitive?.longOrNull
            ?: (nowEpochSec() + (obj["expires_in"]?.jsonPrimitive?.longOrNull ?: 3600))
        return Session(access, refresh, expiresAt, userId, user["email"]?.jsonPrimitive?.contentOrNull)
    }
}
