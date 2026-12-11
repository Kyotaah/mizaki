package com.mizaki.app.core

import com.mizaki.app.core.common.Backoff
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BackoffTest {
    @Test fun doublesThenCaps() {
        assertEquals(500, Backoff.delayMs(0))
        assertEquals(1000, Backoff.delayMs(1))
        assertEquals(2000, Backoff.delayMs(2))
        assertEquals(30_000, Backoff.delayMs(10))
        assertEquals(30_000, Backoff.delayMs(500))
    }

    @Test fun jitterNeverExceedsCap() {
        for (a in 0..30) assertTrue(Backoff.delayMs(a, jitter = 0.99) <= 30_000)
        assertTrue(Backoff.delayMs(1, jitter = 0.5) > Backoff.delayMs(1))
    }
}
