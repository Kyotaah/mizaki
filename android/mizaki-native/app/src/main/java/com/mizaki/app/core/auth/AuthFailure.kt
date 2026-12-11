package com.mizaki.app.core.auth

enum class AuthFailure(val message: String) {
    InvalidCredentials("Email or password is incorrect."),
    EmailNotConfirmed("Confirm your email first. Open the link we sent, then sign in."),
    UserExists("An account with this email already exists. Try signing in."),
    WeakPassword("That password is too weak. Use a longer, less common password."),
    RateLimited("Too many attempts. Wait a minute and try again."),
    SessionExpired("Your session ended. Sign in again."),
    Network("Can't reach MIZAKI. Check your connection and try again."),
    NotConfigured("This build has no Supabase key, so sign in is unavailable."),
    Unknown("Something went wrong. Try again."),
}

class AuthException(val failure: AuthFailure) : Exception(failure.message)

object AuthErrorMapper {
    /** Maps a Supabase Auth error response to a user-facing failure. */
    fun map(status: Int, code: String?, message: String?): AuthFailure {
        val c = code.orEmpty().lowercase()
        val m = message.orEmpty().lowercase()
        return when {
            c == "invalid_credentials" || "invalid login credentials" in m -> AuthFailure.InvalidCredentials
            c == "email_not_confirmed" || "email not confirmed" in m -> AuthFailure.EmailNotConfirmed
            c == "user_already_exists" || c == "email_exists" || "already registered" in m -> AuthFailure.UserExists
            c == "weak_password" || "password should be" in m -> AuthFailure.WeakPassword
            status == 429 || c.contains("rate_limit") -> AuthFailure.RateLimited
            c == "refresh_token_not_found" || c == "refresh_token_already_used" ||
                c == "session_not_found" || "invalid refresh token" in m -> AuthFailure.SessionExpired
            else -> AuthFailure.Unknown
        }
    }
}
