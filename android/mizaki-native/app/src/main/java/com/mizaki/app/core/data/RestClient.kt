package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.MultipartBody
import com.mizaki.app.core.http.NetworkException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

/**
 * [Kind.Rejected] means the server understood the request and said no (a taken username, a wrong password,
 * a database rule). Its message is safe to show: it comes from the server and never contains tokens or keys.
 */
class DataException(val kind: Kind, message: String, val code: String? = null) : Exception(message) {
    enum class Kind { Network, Unauthorized, NotFound, Server, Rejected }
}

/**
 * PostgREST and Worker calls. Row Level Security still applies to every call.
 * The publishable key goes in `apikey`; `Authorization` carries the user's access token.
 * Request bodies are never copied into errors (a body can hold a password).
 */
class RestClient(
    private val supabaseUrl: String,
    private val anonKey: String,
    private val workerUrl: String,
    private val http: Http,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun postgrest(pathAndQuery: String, session: Session): JsonElement =
        send(Call("GET", supabaseUrl.trimEnd('/') + "/rest/v1/" + pathAndQuery, session, withKey = true))

    fun worker(method: String, pathAndQuery: String, session: Session?): JsonElement =
        send(Call(method, workerUrl.trimEnd('/') + pathAndQuery, session, withKey = false))

    /** INSERT, UPDATE or DELETE through PostgREST. [prefer] is the Prefer header, for example `return=representation`. */
    fun postgrestWrite(method: String, pathAndQuery: String, session: Session, body: JsonElement?, prefer: String? = null): JsonElement =
        send(Call(method, supabaseUrl.trimEnd('/') + "/rest/v1/" + pathAndQuery, session, withKey = true, body = body?.toString(), prefer = prefer, write = true))

    /** Calls a Postgres function as the signed-in member. */
    fun rpc(function: String, session: Session, args: JsonObject): JsonElement =
        send(Call("POST", supabaseUrl.trimEnd('/') + "/rest/v1/rpc/" + function, session, withKey = true, body = args.toString(), write = true))

    fun workerJson(method: String, path: String, session: Session, body: JsonElement): JsonElement =
        send(Call(method, workerUrl.trimEnd('/') + path, session, withKey = false, body = body.toString(), write = true))

    fun workerMultipart(path: String, session: Session, body: MultipartBody): JsonElement =
        send(Call("POST", workerUrl.trimEnd('/') + path, session, withKey = false, bytes = body.bytes, contentType = body.contentType, write = true))

    private class Call(
        val method: String, val url: String, val session: Session?, val withKey: Boolean,
        val body: String? = null, val bytes: ByteArray? = null, val contentType: String? = null,
        val prefer: String? = null, val write: Boolean = false,
    )

    private fun send(call: Call): JsonElement {
        val headers = buildMap {
            put("Accept", "application/json")
            if (call.withKey) put("apikey", anonKey)
            if (call.session != null) put("Authorization", "Bearer ${call.session.accessToken}")
            if (call.prefer != null) put("Prefer", call.prefer)
        }
        val res = try {
            http.execute(HttpRequest(call.method, call.url, headers, call.body, call.bytes, call.contentType))
        } catch (e: NetworkException) {
            throw DataException(DataException.Kind.Network, "Can't reach MIZAKI.")
        }
        when {
            res.status == 401 -> throw DataException(DataException.Kind.Unauthorized, "Session rejected.")
            res.status == 404 -> throw DataException(DataException.Kind.NotFound, "Not found.")
            call.write && res.status in 400..499 -> throw rejected(res)
            res.status == 403 -> throw DataException(DataException.Kind.Unauthorized, "Session rejected.")
            !res.ok -> throw DataException(DataException.Kind.Server, "Server error ${res.status}.")
        }
        return try {
            json.parseToJsonElement(res.body.ifBlank { "null" })
        } catch (e: Exception) {
            throw DataException(DataException.Kind.Server, "Unexpected response.")
        }
    }

    /** Worker errors look like {"error": "..."}; PostgREST errors like {"message": "...", "code": "..."}. */
    private fun rejected(res: HttpResponse): DataException {
        val obj = runCatching { json.parseToJsonElement(res.body) as? JsonObject }.getOrNull()
        fun s(k: String) = (obj?.get(k) as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
        val code = s("code")
        val raw = s("error") ?: s("message")
        val message = when {
            res.status == 429 -> "Too many requests. Wait a moment and try again."
            raw.isNullOrBlank() -> "MIZAKI didn't accept that (${res.status})."
            else -> raw.take(200)
        }
        return DataException(DataException.Kind.Rejected, message.replace(anonKey, "").trim(), code)
    }
}
