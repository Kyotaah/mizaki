package com.mizaki.app.core

import com.mizaki.app.core.auth.AuthErrorMapper
import com.mizaki.app.core.auth.AuthFailure
import org.junit.Assert.assertEquals
import org.junit.Test

class AuthErrorMapperTest {
    @Test fun mapsKnownCodes() {
        assertEquals(AuthFailure.InvalidCredentials, AuthErrorMapper.map(400, "invalid_credentials", null))
        assertEquals(AuthFailure.InvalidCredentials, AuthErrorMapper.map(400, null, "Invalid login credentials"))
        assertEquals(AuthFailure.EmailNotConfirmed, AuthErrorMapper.map(400, "email_not_confirmed", null))
        assertEquals(AuthFailure.UserExists, AuthErrorMapper.map(422, "user_already_exists", null))
        assertEquals(AuthFailure.WeakPassword, AuthErrorMapper.map(422, "weak_password", null))
        assertEquals(AuthFailure.RateLimited, AuthErrorMapper.map(429, "over_request_rate_limit", null))
        assertEquals(AuthFailure.RateLimited, AuthErrorMapper.map(429, null, null))
        assertEquals(AuthFailure.SessionExpired, AuthErrorMapper.map(400, "refresh_token_not_found", null))
    }

    @Test fun unknownFallsBack() {
        assertEquals(AuthFailure.Unknown, AuthErrorMapper.map(500, null, "boom"))
    }
}
