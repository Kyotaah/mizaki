package com.mizaki.app.core.common

/** Client-side checks that mirror the web app. The server remains the authority. */
object Validators {
    private val USERNAME = Regex("^[a-zA-Z0-9_]{3,20}$")
    private val EMAIL = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

    const val MIN_PASSWORD = 8
    const val MAX_DISPLAY_NAME = 32

    fun username(value: String): String? =
        if (USERNAME.matches(value)) null
        else "Username must be 3 to 20 characters: letters, numbers or underscores."

    fun email(value: String): String? =
        if (EMAIL.matches(value.trim())) null else "Enter a valid email address."

    fun password(value: String): String? =
        if (value.length >= MIN_PASSWORD) null else "Password must be at least $MIN_PASSWORD characters."

    fun displayName(value: String): String? =
        if (value.length <= MAX_DISPLAY_NAME) null else "Display name can be up to $MAX_DISPLAY_NAME characters."
}
