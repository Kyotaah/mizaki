package com.mizaki.app.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthException
import com.mizaki.app.core.auth.AuthFailure
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.auth.SignUpResult
import com.mizaki.app.core.common.Validators
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AuthUiState(
    val signUp: Boolean = false,
    val email: String = "",
    val password: String = "",
    val username: String = "",
    val displayName: String = "",
    val busy: Boolean = false,
    val error: String? = null,
    val info: String? = null,
    val canResend: Boolean = false,
    /** Set after sign up when the confirmation email is pending. */
    val verifyEmail: String? = null,
    val showPassword: Boolean = false,
)

class AuthViewModel(private val auth: AuthRepository, private val configured: Boolean) : ViewModel() {
    private val _state = MutableStateFlow(AuthUiState(error = if (configured) null else AuthFailure.NotConfigured.message))
    val state: StateFlow<AuthUiState> = _state

    fun setMode(signUp: Boolean) = _state.update { it.copy(signUp = signUp, error = null, info = null, canResend = false, verifyEmail = null) }
    fun toggleShowPassword() = _state.update { it.copy(showPassword = !it.showPassword) }
    fun backToSignIn() = _state.update { it.copy(signUp = false, verifyEmail = null, info = null, error = null, canResend = false) }
    fun setEmail(v: String) = _state.update { it.copy(email = v, error = null) }
    fun setPassword(v: String) = _state.update { it.copy(password = v, error = null) }
    fun setUsername(v: String) = _state.update { it.copy(username = v, error = null) }
    fun setDisplayName(v: String) = _state.update { it.copy(displayName = v, error = null) }

    fun submit() {
        val s = _state.value
        if (s.busy) return
        val problem = Validators.email(s.email) ?: Validators.password(s.password)
            ?: if (s.signUp) Validators.username(s.username) ?: Validators.displayName(s.displayName) else null
        if (problem != null) { _state.update { it.copy(error = problem) }; return }
        _state.update { it.copy(busy = true, error = null, info = null, canResend = false) }
        viewModelScope.launch {
            try {
                if (s.signUp) {
                    when (auth.signUp(s.email, s.password, s.username, s.displayName)) {
                        is SignUpResult.NeedsVerification -> _state.update {
                            it.copy(busy = false, password = "", canResend = true, verifyEmail = s.email.trim(), info = null)
                        }
                        is SignUpResult.SignedIn -> _state.update { it.copy(busy = false) }
                    }
                } else {
                    auth.signIn(s.email, s.password)
                    _state.update { it.copy(busy = false, password = "") }
                }
            } catch (e: AuthException) {
                _state.update { it.copy(busy = false, error = e.failure.message, canResend = e.failure == AuthFailure.EmailNotConfirmed) }
            }
        }
    }

    fun resend() {
        val email = _state.value.email
        if (_state.value.busy || Validators.email(email) != null) return
        _state.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            try {
                auth.resendConfirmation(email)
                _state.update { it.copy(busy = false, info = "Confirmation email sent again.") }
            } catch (e: AuthException) {
                _state.update { it.copy(busy = false, error = e.failure.message) }
            }
        }
    }

    class Factory(private val auth: AuthRepository, private val configured: Boolean) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = AuthViewModel(auth, configured) as T
    }
}
