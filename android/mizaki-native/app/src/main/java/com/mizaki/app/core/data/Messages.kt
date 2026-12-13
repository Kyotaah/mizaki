package com.mizaki.app.core.data

/** Plain-language text for a failed call. Matches the website's friendError wording where there is one. */
fun DataException.userMessage(duplicate: String = "That already exists."): String = when (kind) {
    DataException.Kind.Network -> "Can't reach MIZAKI. Check your connection."
    DataException.Kind.Unauthorized -> "Your session was rejected. Sign out and sign in again."
    DataException.Kind.NotFound -> "MIZAKI couldn't find that."
    DataException.Kind.Server -> "MIZAKI had a problem. Please try again."
    DataException.Kind.Rejected -> when {
        code == "23505" || message.orEmpty().contains("duplicate key", ignoreCase = true) -> duplicate
        code == "42501" && message.orEmpty().contains("media", ignoreCase = true) -> message.orEmpty()
        code == "42501" || message.orEmpty().contains("row-level security", ignoreCase = true) ||
            message.orEmpty().contains("permission denied", ignoreCase = true) -> "You do not have permission to do that."
        else -> message.orEmpty().ifBlank { "MIZAKI didn't accept that." }
    }
}
