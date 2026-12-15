package com.mizaki.app.core

import java.time.Instant
import java.time.OffsetDateTime

/**
 * Parses the timestamps PostgREST sends, such as 2026-12-14T09:13:00.123456+00:00.
 * Instant.parse only accepts a trailing Z on the Java 8 library that Android 8 to 11 ship, so it would fail there.
 * OffsetDateTime.parse accepts both forms on every supported version.
 */
object Timestamps {
    fun parse(iso: String): Instant? =
        runCatching { OffsetDateTime.parse(iso.trim()).toInstant() }.getOrNull()
            ?: runCatching { Instant.parse(iso.trim()) }.getOrNull()
}
