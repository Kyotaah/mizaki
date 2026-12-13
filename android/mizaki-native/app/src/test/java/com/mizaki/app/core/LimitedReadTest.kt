package com.mizaki.app.core

import com.mizaki.app.core.io.readUpTo
import java.io.ByteArrayInputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class LimitedReadTest {
    @Test fun readsEverythingUnderTheLimit() {
        val data = ByteArray(40_000) { (it % 251).toByte() }
        assertArrayEquals(data, ByteArrayInputStream(data).readUpTo(40_000))
        assertEquals(0, ByteArrayInputStream(ByteArray(0)).readUpTo(10)!!.size)
    }

    @Test fun oneByteOverTheLimitIsRefused() {
        assertNull(ByteArrayInputStream(ByteArray(10_001)).readUpTo(10_000))
    }

    @Test fun neverReadsFarPastTheLimit() {
        var served = 0L
        val endless = object : java.io.InputStream() {
            override fun read() = 1.also { served++ }
            override fun read(b: ByteArray, off: Int, len: Int): Int { served += len; java.util.Arrays.fill(b, off, off + len, 1); return len }
        }
        assertNull(endless.readUpTo(100_000))
        assert(served < 100_000 + 32 * 1024) { "read $served bytes" }
    }
}
