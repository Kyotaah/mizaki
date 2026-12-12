package com.mizaki.app.core

import com.mizaki.app.core.auth.AuthApi
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.auth.AuthState
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.auth.SessionStorage
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpResponse
import com.mizaki.app.core.http.NetworkException
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AuthRepositoryTest {
    private class MemStorage(var value: Session? = null) : SessionStorage {
        override fun load() = value
        override fun save(session: Session) { value = session }
        override fun clear() { value = null }
    }

    private val fresh = """{"access_token":"A2","refresh_token":"R2","expires_at":9000,"user":{"id":"u1"}}"""
    private val old = Session("A1", "R1", expiresAtEpochSec = 1_000, userId = "u1", email = null)

    private fun repo(storage: MemStorage, now: Long, http: Http) = AuthRepository(
        AuthApi("https://x.co", "anon", http, "https://x.co/v"), storage, { now }, UnconfinedTestDispatcher(),
    )

    @Test fun restoreWithoutSessionIsSignedOut() = runTest {
        val r = repo(MemStorage(), 0) { HttpResponse(200, "") }
        r.restore()
        assertEquals(AuthState.SignedOut, r.state.value)
    }

    @Test fun refreshesExpiredSessionAndPersists() = runTest {
        val st = MemStorage(old)
        val r = repo(st, now = 5_000) { HttpResponse(200, fresh) }
        r.restore()
        assertEquals("A2", r.validSession()?.accessToken)
        assertEquals("A2", st.value?.accessToken)
    }

    @Test fun validSessionIsNotRefreshedEarly() = runTest {
        var calls = 0
        val r = repo(MemStorage(old), now = 100) { calls++; HttpResponse(200, fresh) }
        r.restore()
        assertEquals("A1", r.validSession()?.accessToken)
        assertEquals(0, calls)
    }

    @Test fun networkFailureKeepsUserSignedIn() = runTest {
        val st = MemStorage(old)
        val r = repo(st, now = 5_000) { throw NetworkException(IOException("offline")) }
        r.restore()
        assertNotNull(r.validSession())
        assertTrue(r.state.value is AuthState.SignedIn)
        assertNotNull(st.value)
    }

    @Test fun rejectedRefreshTokenSignsOut() = runTest {
        val st = MemStorage(old)
        val r = repo(st, now = 5_000) { HttpResponse(400, """{"error_code":"refresh_token_not_found"}""") }
        r.restore()
        assertNull(r.validSession())
        assertEquals(AuthState.SignedOut, r.state.value)
        assertNull(st.value)
    }

    @Test fun signOutClearsStorageEvenIfRevokeFails() = runTest {
        val st = MemStorage(old)
        val r = repo(st, now = 100) { HttpResponse(500, "") }
        r.restore()
        r.signOut()
        assertEquals(AuthState.SignedOut, r.state.value)
        assertNull(st.value)
    }
}
