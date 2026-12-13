package com.mizaki.app.core.io

import java.io.InputStream

/**
 * Reads at most [limit] bytes. Returns null when the stream holds more than that, without ever loading
 * more than [limit] + 1 bytes (a picked file can be any size). Avoids InputStream.readNBytes, which needs Android 13.
 */
fun InputStream.readUpTo(limit: Int): ByteArray? {
    val out = java.io.ByteArrayOutputStream(minOf(limit, 64 * 1024))
    val buffer = ByteArray(16 * 1024)
    var total = 0
    while (true) {
        val n = read(buffer)
        if (n < 0) break
        total += n
        if (total > limit) return null
        out.write(buffer, 0, n)
    }
    return out.toByteArray()
}
