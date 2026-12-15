package com.mizaki.app.core.chat

import com.mizaki.app.core.Timestamps
import com.mizaki.app.core.data.ChatMessage
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Consecutive messages from one author, with a day divider when the day changes. Same rules as groupMessages in src/lib/chat.ts. */
data class MessageGroup(val key: String, val newDay: LocalDate?, val authorId: String, val messages: List<ChatMessage>)

object Timeline {
    /** A new group starts after this long, like the website. */
    const val GROUP_WINDOW_MS = 5 * 60 * 1000L

    fun groupMessages(messages: List<ChatMessage>, zone: ZoneId = ZoneId.systemDefault()): List<MessageGroup> {
        val groups = mutableListOf<MessageGroup>()
        var previous: ChatMessage? = null
        for (m in messages) {
            val at = instant(m.createdAt)
            val day = at.atZone(zone).toLocalDate()
            val prev = previous
            val prevAt = prev?.let { instant(it.createdAt) }
            val newDay = prevAt == null || prevAt.atZone(zone).toLocalDate() != day
            val closeInTime = prevAt != null && at.toEpochMilli() - prevAt.toEpochMilli() < GROUP_WINDOW_MS
            val last = groups.lastOrNull()
            if (last != null && !newDay && closeInTime && last.authorId == m.authorId) {
                groups[groups.lastIndex] = last.copy(messages = last.messages + m)
            } else {
                groups += MessageGroup(m.id.toString(), if (newDay) day else null, m.authorId, listOf(m))
            }
            previous = m
        }
        return groups
    }

    /** Adds [incoming] to [current]: no duplicates, an edited copy replaces the old one, always ordered by id. */
    fun merge(current: List<ChatMessage>, incoming: List<ChatMessage>): List<ChatMessage> {
        if (incoming.isEmpty()) return current
        val byId = LinkedHashMap<Long, ChatMessage>(current.size + incoming.size)
        current.forEach { byId[it.id] = it }
        incoming.forEach { byId[it.id] = it }
        return byId.values.sortedBy { it.id }
    }

    /**
     * Replaces the newest window of [current] with a fresh [latest] page so edits and deletions made by other people
     * show up. Older history the member scrolled back to is kept. A message that arrived after the request was sent
     * (its id is above [newestAtRequest], for example one the member just sent) is kept too. A message that was already
     * on screen when the request went out and is missing from the page was deleted, even if it was the newest one.
     */
    fun reconcile(current: List<ChatMessage>, latest: List<ChatMessage>, newestAtRequest: Long): List<ChatMessage> {
        val floor = latest.firstOrNull()?.id ?: Long.MAX_VALUE
        val ceiling = maxOf(latest.lastOrNull()?.id ?: 0L, newestAtRequest)
        val kept = current.filter { (it.id < floor && latest.isNotEmpty()) || it.id > ceiling }
        return (kept + latest).sortedBy { it.id }
    }

    /** The label above a day: Today, Yesterday, or the date. Pass [format] to render the date in the phone's language. */
    fun dayLabel(day: LocalDate, today: LocalDate, format: (LocalDate) -> String): String = when (day) {
        today -> "Today"
        today.minusDays(1) -> "Yesterday"
        else -> format(day)
    }

    /** An unreadable timestamp sorts as the epoch instead of crashing the list. */
    fun instant(iso: String): Instant = Timestamps.parse(iso) ?: Instant.EPOCH
}

/** Plain and link parts of a message. Only http(s) links become links. Same rules as splitLinks in src/lib/chat.ts. */
data class TextPart(val text: String, val href: String? = null)

object LinkSplitter {
    private val pattern = Regex("""https?://[^\s<>"']+""", RegexOption.IGNORE_CASE)
    private val trailing = Regex("""[.,;:!?)\]}]+$""")

    fun split(text: String): List<TextPart> {
        val parts = mutableListOf<TextPart>()
        var last = 0
        for (match in pattern.findAll(text)) {
            val raw = match.value
            val url = raw.replace(trailing, "")
            val tail = raw.substring(url.length)
            if (match.range.first > last) parts += TextPart(text.substring(last, match.range.first))
            parts += TextPart(url, url)
            if (tail.isNotEmpty()) parts += TextPart(tail)
            last = match.range.last + 1
        }
        if (last < text.length) parts += TextPart(text.substring(last))
        return parts
    }
}
