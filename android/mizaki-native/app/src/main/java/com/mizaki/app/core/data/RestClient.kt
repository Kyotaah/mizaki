package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.NetworkException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement

class DataException(val kind: Kind, message: String) : Exception(message) {
    enum class Kind { Network, Unauthorized, NotFound, Server }
}

/**
 * PostgREST and Worker calls. Row Level Security still applies to every read.
 * The publishable key goes in `apikey`; `Authorization` carries the user's access token.
 */
class RestClient(
    private val supabaseUrl: String,
    private val anonKey: String,
    private val workerUrl: String,
    private val http: Http,
) {
    private val json = Json { ignoreUnknownKeys = true }

    fun postgrest(pathAndQuery: String, session: Session): JsonElement =
        send("GET", supabaseUrl.trimEnd('/') + "/rest/v1/" + pathAndQuery, session, withKey = true)

    fun worker(method: String, pathAndQuery: String, session: Session?): JsonElement =
        send(method, workerUrl.trimEnd('/') + pathAndQuery, session, withKey = false)

    private fun send(method: String, url: String, session: Session?, withKey: Boolean): JsonElement {
        val headers = buildMap {
            put("Accept", "application/json")
            if (withKey) put("apikey", anonKey)
            if (session != null) put("Authorization", "Bearer ${session.accessToken}")
        }
        val res = try {
            http.execute(HttpRequest(method, url, headers))
        } catch (e: NetworkException) {
            throw DataException(DataException.Kind.Network, "Can't reach MIZAKI.")
        }
        when {
            res.status == 401 || res.status == 403 -> throw DataException(DataException.Kind.Unauthorized, "Session rejected.")
            res.status == 404 -> throw DataException(DataException.Kind.NotFound, "Not found.")
            !res.ok -> throw DataException(DataException.Kind.Server, "Server error ${res.status}.")
        }
        return try {
            json.parseToJsonElement(res.body.ifBlank { "null" })
        } catch (e: Exception) {
            throw DataException(DataException.Kind.Server, "Unexpected response.")
        }
    }
}
