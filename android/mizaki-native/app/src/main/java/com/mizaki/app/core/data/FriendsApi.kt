package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import java.net.URLEncoder
import java.time.Instant
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull

data class Person(val id: String, val username: String, val displayName: String, val avatarUrl: String?)

enum class FriendStatus { Pending, Accepted }

data class Friendship(
    val id: String,
    val requesterId: String,
    val addresseeId: String,
    val status: FriendStatus,
    val createdAt: String,
    val person: Person,
    /** True when the signed-in member sent the request. */
    val sentByMe: Boolean,
)

/** The three lists the Friends page shows, split the same way as src/pages/Friends.tsx. */
data class FriendLists(val incoming: List<Friendship>, val outgoing: List<Friendship>, val friends: List<Friendship>) {
    val isEmpty get() = incoming.isEmpty() && outgoing.isEmpty() && friends.isEmpty()
    fun relationTo(personId: String): Friendship? = (incoming + outgoing + friends).firstOrNull { it.person.id == personId }

    companion object {
        val Empty = FriendLists(emptyList(), emptyList(), emptyList())

        fun from(rows: List<Friendship>): FriendLists = FriendLists(
            incoming = rows.filter { it.status == FriendStatus.Pending && !it.sentByMe }.sortedByDescending { it.createdAt },
            outgoing = rows.filter { it.status == FriendStatus.Pending && it.sentByMe }.sortedByDescending { it.createdAt },
            friends = rows.filter { it.status == FriendStatus.Accepted }.sortedBy { it.person.displayName.lowercase() },
        )
    }
}

/** Same queries as src/lib/friends.ts. Row Level Security decides what each call may see or change. */
class FriendsApi(private val rest: RestClient, private val now: () -> Instant = Instant::now) {
    fun list(session: Session): FriendLists {
        val me = session.userId
        val rows = rest.postgrest(
            "friendships?select=id,requester_id,addressee_id,status,created_at" +
                "&or=(requester_id.eq.$me,addressee_id.eq.$me)&order=created_at.desc", session,
        ).objects()
        if (rows.isEmpty()) return FriendLists.Empty

        val otherIds = rows.map { if (it.str("requester_id") == me) it.str("addressee_id") else it.str("requester_id") }.distinct()
        val people = rest.postgrest(
            "profiles?select=id,username,display_name,avatar_url&id=in.(${otherIds.joinToString(",")})", session,
        ).objects().map { it.toPerson() }.associateBy { it.id }

        return FriendLists.from(rows.mapNotNull { row ->
            val requester = row.str("requester_id")
            val addressee = row.str("addressee_id")
            val person = people[if (requester == me) addressee else requester] ?: return@mapNotNull null
            Friendship(
                id = row.str("id"), requesterId = requester, addresseeId = addressee,
                status = if (row.str("status") == "accepted") FriendStatus.Accepted else FriendStatus.Pending,
                createdAt = row.str("created_at"), person = person, sentByMe = requester == me,
            )
        })
    }

    /** Prefix search on usernames. Needs two usable characters, like the website. */
    fun search(session: Session, query: String): List<Person> {
        val term = cleanSearch(query)
        if (term.length < 2) return emptyList()
        return rest.postgrest(
            "profiles?select=id,username,display_name,avatar_url&username=ilike.${URLEncoder.encode("$term*", "UTF-8")}" +
                "&id=neq.${session.userId}&order=username.asc&limit=8", session,
        ).objects().map { it.toPerson() }
    }

    fun sendRequest(session: Session, toId: String) {
        rest.postgrestWrite("POST", "friendships", session, buildJsonObject {
            put("requester_id", JsonPrimitive(session.userId))
            put("addressee_id", JsonPrimitive(toId))
            put("status", JsonPrimitive("pending"))
        })
    }

    fun accept(session: Session, friendshipId: String) {
        rest.postgrestWrite(
            "PATCH", "friendships?id=eq.${enc(friendshipId)}&addressee_id=eq.${session.userId}&status=eq.pending", session,
            buildJsonObject {
                put("status", JsonPrimitive("accepted"))
                put("accepted_at", JsonPrimitive(now().toString()))
            },
        )
    }

    /** Declines or cancels a request, or removes a friend. Either side may do it. */
    fun remove(session: Session, friendshipId: String) {
        rest.postgrestWrite("DELETE", "friendships?id=eq.${enc(friendshipId)}", session, null)
    }

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
    private fun JsonObject.toPerson() = Person(str("id"), str("username"), str("display_name"), (this["avatar_url"] as? JsonPrimitive)?.contentOrNull)

    companion object {
        /** Usernames are letters, digits and underscores. Anything else is dropped so it can't change the query. */
        fun cleanSearch(raw: String): String = raw.trim().trimStart('@').filter { it.isLetterOrDigit() && it.code < 128 || it == '_' }.take(20)
    }
}

internal fun JsonElement.objects(): List<JsonObject> = (this as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
internal fun JsonObject.str(k: String): String = (this[k] as? JsonPrimitive)?.contentOrNull.orEmpty()
