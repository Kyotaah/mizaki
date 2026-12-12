package com.mizaki.app.core.common

/** Exponential backoff with a cap. Pass a jitter in [0,1) to spread out retries. */
object Backoff {
    fun delayMs(attempt: Int, baseMs: Long = 500, maxMs: Long = 30_000, jitter: Double = 0.0): Long {
        require(attempt >= 0) { "attempt must be >= 0" }
        val shift = attempt.coerceAtMost(20)
        val raw = (baseMs shl shift).coerceAtMost(maxMs)
        val spread = (raw * 0.25 * jitter.coerceIn(0.0, 1.0)).toLong()
        return (raw + spread).coerceAtMost(maxMs)
    }
}
