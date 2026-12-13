package com.mizaki.app.core.auth

data class Session(
    val accessToken: String,
    val refreshToken: String,
    val expiresAtEpochSec: Long,
    val userId: String,
    val email: String?,
) {
    /** True when the access token is expired or within [skewSec] of expiring. */
    fun needsRefresh(nowEpochSec: Long, skewSec: Long = 60): Boolean =
        nowEpochSec >= expiresAtEpochSec - skewSec

    // Never print tokens.
    override fun toString(): String = "Session(userId=$userId, expiresAt=$expiresAtEpochSec)"
}
