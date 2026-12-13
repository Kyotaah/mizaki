package com.mizaki.app.core.http

import java.io.IOException

data class HttpRequest(
    val method: String,
    val url: String,
    val headers: Map<String, String> = emptyMap(),
    /** A JSON body. Sent as application/json unless [contentType] says otherwise. */
    val body: String? = null,
    /** A raw body (for example multipart). Wins over [body]. */
    val bodyBytes: ByteArray? = null,
    val contentType: String? = null,
)

data class HttpResponse(
    val status: Int,
    val body: String,
    val headers: Map<String, String> = emptyMap(),
) {
    val ok: Boolean get() = status in 200..299
}

class NetworkException(cause: Throwable) : IOException(cause.message ?: "Network error", cause)

/** Blocking transport. Call from Dispatchers.IO. Kept tiny so tests can fake it. */
fun interface Http {
    fun execute(request: HttpRequest): HttpResponse
}
