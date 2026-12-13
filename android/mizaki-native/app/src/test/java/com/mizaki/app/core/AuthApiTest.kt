package com.mizaki.app.core

import com.mizaki.app.core.auth.AuthApi
import com.mizaki.app.core.auth.AuthException
import com.mizaki.app.core.auth.AuthFailure
import com.mizaki.app.core.auth.SignUpResult
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.NetworkException
import java.io.IOException
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class AuthApiTest {
    private val last = mutableListOf<HttpRequest>()

    private fun api(key: String = "anon", handler: (HttpRequest) -> HttpResponse) =
        AuthApi("https://x.supabase.co/", key, Http { last += it; handler(it) }, "https://app.test/auth/verify") { 1_000L }

    private val sessionJson = """{"access_token":"A","refresh_token":"R","expires_in":3600,"user":{"id":"u1","email":"a@b.co"}}"""

    @Test fun signInParsesSessionAndUsesAnonKeyOnly() {
        val s = api { HttpResponse(200, sessionJson) }.signIn(" a@b.co ", "pw")
        assertEquals("A", s.accessToken); assertEquals("R", s.refreshToken)
        assertEquals("u1", s.userId); assertEquals(4_600L, s.expiresAtEpochSec)
        val req = last.single()
        assertEquals("https://x.supabase.co/auth/v1/token?grant_type=password", req.url)
        assertEquals("anon", req.headers["apikey"]); assertNull(req.headers["Authorization"])
        assertTrue(req.body!!.contains("\"email\":\"a@b.co\""))
    }

    @Test fun prefersServerExpiresAt() {
        val body = """{"access_token":"A","refresh_token":"R","expires_at":9999,"user":{"id":"u1"}}"""
        assertEquals(9_999L, api { HttpResponse(200, body) }.signIn("a@b.co", "pw").expiresAtEpochSec)
    }

    @Test fun wrongPasswordMapsToFailure() {
        val a = api { HttpResponse(400, """{"error_code":"invalid_credentials","msg":"Invalid login credentials"}""") }
        try { a.signIn("a@b.co", "bad"); fail() } catch (e: AuthException) {
            assertEquals(AuthFailure.InvalidCredentials, e.failure)
        }
    }

    @Test fun networkErrorMapsToNetwork() {
        val a = api { throw NetworkException(IOException("down")) }
        try { a.signIn("a@b.co", "pw"); fail() } catch (e: AuthException) {
            assertEquals(AuthFailure.Network, e.failure)
        }
    }

    @Test fun publishableKeyIsSentOnlyAsApiKey() {
        val key = "sb_publishable_" + "x".repeat(20)
        api(key = key) { HttpResponse(200, sessionJson) }.signIn("a@b.co", "pw")
        val h = last.single().headers
        assertEquals(key, h["apikey"])
        assertNull(h["Authorization"])
    }

    @Test fun blankAnonKeyMakesNoRequest() {
        val a = api(key = "") { HttpResponse(200, sessionJson) }
        try { a.signIn("a@b.co", "pw"); fail() } catch (e: AuthException) {
            assertEquals(AuthFailure.NotConfigured, e.failure)
        }
        assertTrue(last.isEmpty())
    }

    @Test fun signUpWithoutSessionNeedsVerification() {
        val a = api { HttpResponse(200, """{"id":"u2","email":"n@b.co"}""") }
        assertEquals(SignUpResult.NeedsVerification, a.signUp("n@b.co", "password1", "newuser", ""))
        val req = last.single()
        assertTrue(req.url.contains("redirect_to=https%3A%2F%2Fapp.test%2Fauth%2Fverify"))
        assertTrue(req.body!!.contains("\"display_name\":\"newuser\""))
    }

    @Test fun signOutSwallowsFailure() {
        api { HttpResponse(500, "") }.signOut("tok")
        assertEquals("Bearer tok", last.single().headers["Authorization"])
    }
}
