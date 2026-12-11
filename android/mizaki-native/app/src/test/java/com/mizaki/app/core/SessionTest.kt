package com.mizaki.app.core

import com.mizaki.app.core.auth.Session
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SessionTest {
    private val s = Session("secret-access", "secret-refresh", 1_000, "u1", "a@b.co")

    @Test fun refreshWindow() {
        assertFalse(s.needsRefresh(nowEpochSec = 900))
        assertTrue(s.needsRefresh(nowEpochSec = 940))
        assertTrue(s.needsRefresh(nowEpochSec = 2_000))
    }

    @Test fun toStringNeverLeaksTokens() {
        val text = s.toString()
        assertFalse(text.contains("secret"))
    }
}
