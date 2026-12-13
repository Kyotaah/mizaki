package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.longOrNull

enum class NotificationKind { Mention, Reply, Everyone }

data class NotificationItem(
    val id: Long,
    val kind: NotificationKind,
    val actorName: String?,
    val preview: String,
    val createdAt: String,
    val read: Boolean,
)

/**
 * Mentions and replies, written by the database when someone posts in a server.
 * The website treats a missing table as "no notifications yet" (the migration may not be applied), so do we.
 */
class NotificationsApi(private val rest: RestClient) {
    fun list(session: Session, limit: Int = 40): List<NotificationItem> {
        val rows = try {
            rest.postgrest(
                "notifications?select=id,kind,actor_id,preview,created_at,read_at&order=id.desc&limit=$limit", session,
            ).objects()
        } catch (e: DataException) {
            if (e.kind == DataException.Kind.NotFound) return emptyList() else throw e
        }
        if (rows.isEmpty()) return emptyList()

        val actorIds = rows.map { it.str("actor_id") }.filter { it.isNotEmpty() }.distinct()
        val names = if (actorIds.isEmpty()) emptyMap() else rest.postgrest(
            "profiles?select=id,display_name&id=in.(${actorIds.joinToString(",")})", session,
        ).objects().associate { it.str("id") to it.str("display_name") }

        return rows.mapNotNull { row ->
            val id = (row["id"] as? JsonPrimitive)?.longOrNull ?: return@mapNotNull null
            NotificationItem(
                id = id,
                kind = when (row.str("kind")) { "reply" -> NotificationKind.Reply; "everyone" -> NotificationKind.Everyone; else -> NotificationKind.Mention },
                actorName = names[row.str("actor_id")],
                preview = row.str("preview"),
                createdAt = row.str("created_at"),
                read = row["read_at"] !is JsonNull && row.str("read_at").isNotEmpty(),
            )
        }
    }

    /** Marks the given ids (or everything, when null) as read. Also deletes anything older than 60 days, server-side. */
    fun markRead(session: Session, ids: List<Long>?) {
        val args = buildJsonObject {
            put("p_ids", if (ids == null) JsonNull else JsonArray(ids.map { JsonPrimitive(it) }))
        }
        try {
            rest.rpc("mark_notifications_read", session, args)
        } catch (e: DataException) {
            if (e.kind != DataException.Kind.NotFound) throw e
        }
    }
}
