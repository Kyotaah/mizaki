package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.longOrNull

/** One channel message. Attachments are only counted here: showing them arrives with a later slice. */
data class ChatMessage(
    val id: Long,
    val channelId: String,
    val serverId: String,
    val authorId: String,
    val content: String,
    val replyTo: Long?,
    val attachmentCount: Int,
    val createdAt: String,
    val editedAt: String?,
)

/** The same limits as src/lib/chat.ts and the database check on messages.content. */
object MessageRules {
    const val MAX_LENGTH = 2000
    const val PAGE_SIZE = 50
    const val POLL_BATCH = 100

    /** The text to send, or null when there is nothing to send or it is too long. */
    fun clean(raw: String): String? = raw.trim().takeIf { it.isNotEmpty() && it.length <= MAX_LENGTH }

    fun error(raw: String): String? = when {
        raw.isBlank() -> "Write a message first."
        raw.trim().length > MAX_LENGTH -> "Messages can be up to $MAX_LENGTH characters."
        else -> null
    }
}

/** Same queries as the channel half of src/lib/chat.ts. Row Level Security decides what each call may see or change. */
class ChatApi(private val rest: RestClient) {
    /** The newest page, oldest first. */
    fun latest(session: Session, channelId: String): List<ChatMessage> =
        page(session, channelId, "&order=id.desc&limit=${MessageRules.PAGE_SIZE}").sortedBy { it.id }

    /** The page before [beforeId], oldest first. */
    fun before(session: Session, channelId: String, beforeId: Long): List<ChatMessage> =
        page(session, channelId, "&id=lt.$beforeId&order=id.desc&limit=${MessageRules.PAGE_SIZE}").sortedBy { it.id }

    /** Anything newer than [afterId], oldest first. This is how the screen stays current until live updates arrive. */
    fun after(session: Session, channelId: String, afterId: Long): List<ChatMessage> =
        page(session, channelId, "&id=gt.$afterId&order=id.asc&limit=${MessageRules.POLL_BATCH}")

    fun send(session: Session, channelId: String, content: String, replyTo: Long?): ChatMessage {
        val text = MessageRules.clean(content) ?: throw DataException(DataException.Kind.Rejected, MessageRules.error(content) ?: "Write a message first.")
        val rows = rest.postgrestWrite("POST", "messages?select=$FIELDS", session, buildJsonObject {
            put("channel_id", JsonPrimitive(channelId))
            put("author_id", JsonPrimitive(session.userId))
            put("content", JsonPrimitive(text))
            put("reply_to", if (replyTo == null) JsonNull else JsonPrimitive(replyTo))
        }, prefer = "return=representation")
        return rows.firstMessage() ?: throw DataException(DataException.Kind.Server, "MIZAKI did not confirm the message.")
    }

    fun edit(session: Session, id: Long, content: String): ChatMessage {
        val text = MessageRules.clean(content) ?: throw DataException(DataException.Kind.Rejected, MessageRules.error(content) ?: "Write a message first.")
        // The author filter is a second lock behind the database policy.
        val rows = rest.postgrestWrite("PATCH", "messages?id=eq.$id&author_id=eq.${session.userId}&select=$FIELDS", session,
            buildJsonObject { put("content", JsonPrimitive(text)) }, prefer = "return=representation")
        return rows.firstMessage() ?: throw DataException(DataException.Kind.Rejected, "You can only edit your own messages.")
    }

    /** Deletes one message. The database lets the author, or someone with the delete permission, do this. */
    fun delete(session: Session, id: Long) {
        // PostgREST answers 204 even when a policy hid the row, so ask for the deleted rows back and check.
        val gone = rest.postgrestWrite("DELETE", "messages?id=eq.$id&select=id", session, null, prefer = "return=representation")
        if (gone.objects().isEmpty()) throw DataException(DataException.Kind.Rejected, "You can't delete that message.")
    }

    /** Names and avatars for message authors. Ids come from the database, in batches so the URL stays short. */
    fun people(session: Session, ids: Collection<String>): Map<String, Person> {
        val unique = ids.filter { it.isNotBlank() }.distinct()
        if (unique.isEmpty()) return emptyMap()
        val out = LinkedHashMap<String, Person>()
        for (batch in unique.chunked(50)) {
            rest.postgrest("profiles?select=id,username,display_name,avatar_url&id=in.(${batch.joinToString(",")})", session)
                .objects().forEach {
                    val p = Person(it.str("id"), it.str("username"), it.str("display_name"), it.strOrNull("avatar_url"))
                    out[p.id] = p
                }
        }
        return out
    }

    private fun page(session: Session, channelId: String, tail: String): List<ChatMessage> =
        rest.postgrest("messages?select=$FIELDS&channel_id=eq.${enc(channelId)}$tail", session).objects().map { it.toMessage() }

    private fun kotlinx.serialization.json.JsonElement.firstMessage(): ChatMessage? = objects().firstOrNull()?.toMessage()

    companion object {
        private const val FIELDS = "id,channel_id,server_id,author_id,content,reply_to,attachments,created_at,edited_at"
    }
}

internal fun JsonObject.toMessage() = ChatMessage(
    id = (this["id"] as? JsonPrimitive)?.longOrNull ?: 0L,
    channelId = str("channel_id"), serverId = str("server_id"), authorId = str("author_id"),
    content = str("content"),
    replyTo = (this["reply_to"] as? JsonPrimitive)?.longOrNull,
    attachmentCount = (this["attachments"] as? JsonArray)?.size ?: 0,
    createdAt = str("created_at"), editedAt = strOrNull("edited_at"),
)
