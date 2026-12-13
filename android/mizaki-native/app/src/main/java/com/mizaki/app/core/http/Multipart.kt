package com.mizaki.app.core.http

import java.io.ByteArrayOutputStream
import java.util.UUID

class FilePart(val field: String, val filename: String, val mime: String, val bytes: ByteArray)

/** A multipart/form-data body, built by hand so it can be unit-tested without Android. */
class MultipartBody(val boundary: String, val bytes: ByteArray) {
    val contentType: String get() = "multipart/form-data; boundary=$boundary"

    companion object {
        fun build(fields: Map<String, String>, file: FilePart, boundary: String = "MizakiBoundary" + UUID.randomUUID().toString().replace("-", "")): MultipartBody {
            require(boundary.isNotEmpty() && boundary.none { it == '"' || it == '\r' || it == '\n' }) { "Bad boundary" }
            val out = ByteArrayOutputStream()
            fun text(s: String) = out.write(s.toByteArray(Charsets.UTF_8))
            for ((name, value) in fields) {
                text("--$boundary\r\nContent-Disposition: form-data; name=\"${clean(name)}\"\r\n\r\n$value\r\n")
            }
            text("--$boundary\r\nContent-Disposition: form-data; name=\"${clean(file.field)}\"; filename=\"${clean(file.filename)}\"\r\nContent-Type: ${clean(file.mime)}\r\n\r\n")
            out.write(file.bytes)
            text("\r\n--$boundary--\r\n")
            return MultipartBody(boundary, out.toByteArray())
        }

        /** Header values and field names must not be able to break out of their line or quotes. */
        private fun clean(s: String) = s.filter { it != '"' && it != '\r' && it != '\n' }
    }
}
