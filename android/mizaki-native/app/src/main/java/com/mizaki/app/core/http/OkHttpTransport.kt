package com.mizaki.app.core.http

import java.io.IOException
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

class OkHttpTransport(private val client: OkHttpClient) : Http {
    override fun execute(request: HttpRequest): HttpResponse {
        val builder = Request.Builder().url(request.url)
        request.headers.forEach { (k, v) -> builder.header(k, v) }
        val body = when {
            request.bodyBytes != null -> request.bodyBytes.toRequestBody((request.contentType ?: "application/octet-stream").toMediaType())
            request.body != null -> request.body.toRequestBody((request.contentType ?: "application/json; charset=utf-8").toMediaType())
            else -> null
        }
        builder.method(request.method, body ?: if (request.method == "GET" || request.method == "HEAD") null else "".toRequestBody())
        try {
            client.newCall(builder.build()).execute().use { response ->
                val headers = response.headers.toMultimap().mapValues { it.value.firstOrNull().orEmpty() }
                return HttpResponse(response.code, response.body?.string().orEmpty(), headers)
            }
        } catch (e: IOException) {
            throw NetworkException(e)
        }
    }
}
