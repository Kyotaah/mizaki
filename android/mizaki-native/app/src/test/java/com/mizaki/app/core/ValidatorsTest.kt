package com.mizaki.app.core

import com.mizaki.app.core.common.Validators
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class ValidatorsTest {
    @Test fun usernameAcceptsWebRules() {
        assertNull(Validators.username("abc"))
        assertNull(Validators.username("Mizaki_User_9"))
        assertNull(Validators.username("a".repeat(20)))
    }

    @Test fun usernameRejectsBadInput() {
        assertNotNull(Validators.username("ab"))
        assertNotNull(Validators.username("a".repeat(21)))
        assertNotNull(Validators.username("bad name"))
        assertNotNull(Validators.username("no-dash"))
        assertNotNull(Validators.username("emojié"))
        assertNotNull(Validators.username(""))
    }

    @Test fun emailChecks() {
        assertNull(Validators.email(" me@example.com "))
        assertNotNull(Validators.email("me@example"))
        assertNotNull(Validators.email("me example.com"))
    }

    @Test fun passwordAndDisplayName() {
        assertNull(Validators.password("12345678"))
        assertNotNull(Validators.password("1234567"))
        assertNull(Validators.displayName("a".repeat(32)))
        assertNotNull(Validators.displayName("a".repeat(33)))
    }
}
