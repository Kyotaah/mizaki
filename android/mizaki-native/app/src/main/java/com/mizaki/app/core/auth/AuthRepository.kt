package com.mizaki.app.core.auth

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

sealed interface AuthState {
    data object Loading : AuthState
    data object SignedOut : AuthState
    data class SignedIn(val session: Session) : AuthState
}

/** Persistence seam so the repository can be tested without Android. */
interface SessionStorage {
    fun load(): Session?
    fun save(session: Session)
    fun clear()
}

class AuthRepository(
    private val api: AuthApi,
    private val storage: SessionStorage,
    private val nowEpochSec: () -> Long = { System.currentTimeMillis() / 1000 },
    private val io: kotlinx.coroutines.CoroutineDispatcher = Dispatchers.IO,
) {
    private val _state = MutableStateFlow<AuthState>(AuthState.Loading)
    val state: StateFlow<AuthState> = _state
    private val refreshLock = Mutex()

    suspend fun restore() {
        val saved = withContext(io) { storage.load() }
        _state.value = if (saved == null) AuthState.SignedOut else AuthState.SignedIn(saved)
    }

    suspend fun signIn(email: String, password: String) {
        val s = withContext(io) { api.signIn(email, password) }
        withContext(io) { storage.save(s) }
        _state.value = AuthState.SignedIn(s)
    }

    suspend fun signUp(email: String, password: String, username: String, displayName: String): SignUpResult {
        val r = withContext(io) { api.signUp(email, password, username, displayName) }
        if (r is SignUpResult.SignedIn) {
            withContext(io) { storage.save(r.session) }
            _state.value = AuthState.SignedIn(r.session)
        }
        return r
    }

    suspend fun resendConfirmation(email: String) = withContext(io) { api.resendConfirmation(email) }

    suspend fun signOut() {
        val current = (_state.value as? AuthState.SignedIn)?.session
        withContext(io) {
            current?.let { api.signOut(it.accessToken) }
            storage.clear()
        }
        _state.value = AuthState.SignedOut
    }

    /**
     * Returns a usable session, refreshing it when close to expiry.
     * A network failure keeps the user signed in and returns the stale session
     * so the caller's request can fail on its own. A rejected refresh token signs out.
     */
    suspend fun validSession(): Session? = refreshLock.withLock {
        val current = (_state.value as? AuthState.SignedIn)?.session ?: return null
        if (!current.needsRefresh(nowEpochSec())) return current
        try {
            val fresh = withContext(io) { api.refresh(current.refreshToken) }
            withContext(io) { storage.save(fresh) }
            _state.value = AuthState.SignedIn(fresh)
            fresh
        } catch (e: AuthException) {
            when (e.failure) {
                AuthFailure.Network, AuthFailure.RateLimited -> current
                else -> {
                    withContext(io) { storage.clear() }
                    _state.value = AuthState.SignedOut
                    null
                }
            }
        }
    }
}
