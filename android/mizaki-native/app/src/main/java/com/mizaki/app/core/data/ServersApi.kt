package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import java.net.URLEncoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull

data class Server(
    val id: String,
    val name: String,
    val description: String,
    val iconUrl: String?,
    val ownerId: String,
    val isPublic: Boolean,
    val inviteCode: String,
    val createdAt: String,
)

data class Channel(val id: String, val serverId: String, val name: String, val topic: String, val position: Int, val slowmodeSeconds: Int)

data class ServerRole(
    val id: String,
    val serverId: String,
    val name: String,
    val color: String,
    val position: Int,
    val isDefault: Boolean,
    val canDeleteMessages: Boolean,
    val canManageServer: Boolean,
)

data class ServerMember(
    val serverId: String,
    val userId: String,
    val roleId: String?,
    val joinedAt: String,
    /** Name shown in this server only. */
    val nickname: String?,
    /** While this is in the future the member cannot send messages. */
    val timedOutUntil: String?,
)

/** The limits the database enforces, checked first so a mistake is caught on the phone. */
object ServerRules {
    const val NAME_MIN = 2
    const val NAME_MAX = 40
    const val DESCRIPTION_MAX = 200

    /** Null when the input is fine, otherwise a sentence for the member. */
    fun createError(name: String, description: String): String? {
        val n = name.trim()
        return when {
            n.length < NAME_MIN -> "A server name needs at least $NAME_MIN characters."
            n.length > NAME_MAX -> "A server name can be up to $NAME_MAX characters."
            description.trim().length > DESCRIPTION_MAX -> "A description can be up to $DESCRIPTION_MAX characters."
            else -> null
        }
    }

    /**
     * Accepts a bare code or a full link such as https://site/join/abc123. Anything after ? or # is dropped first, so a
     * link with tracking parameters still works (the website takes the last piece of the whole string and would pick
     * the parameter instead).
     */
    fun inviteCodeFrom(raw: String): String =
        raw.trim().substringBefore('?').substringBefore('#').split('/').filter { it.isNotBlank() }.lastOrNull().orEmpty().lowercase()
}

/** Same queries as the server half of src/lib/chat.ts. Row Level Security decides what each call may see or change. */
class ServersApi(private val rest: RestClient) {
    /** Servers the member belongs to, oldest first. */
    fun mine(session: Session): List<Server> {
        val ids = rest.postgrest("server_members?select=server_id&user_id=eq.${session.userId}", session)
            .objects().map { it.str("server_id") }.filter { it.isNotBlank() }
        if (ids.isEmpty()) return emptyList()
        return rest.postgrest("servers?select=$SERVER_FIELDS&id=in.(${ids.joinToString(",")})&order=created_at.asc", session)
            .objects().map { it.toServer() }
    }

    /** One server the member can see (a member or a public one), or null. */
    fun get(session: Session, serverId: String): Server? =
        rest.postgrest("servers?select=$SERVER_FIELDS&id=eq.${enc(serverId)}", session).objects().firstOrNull()?.toServer()

    /** Public servers, newest first. */
    fun discover(session: Session): List<Server> =
        rest.postgrest("servers?select=$SERVER_FIELDS&is_public=eq.true&order=created_at.desc&limit=30", session)
            .objects().map { it.toServer() }

    /** Returns the new server's id. The database enforces the five-server limit. */
    fun create(session: Session, name: String, description: String, isPublic: Boolean): String {
        ServerRules.createError(name, description)?.let { throw DataException(DataException.Kind.Rejected, it) }
        val out = rest.rpc("create_server", session, buildJsonObject {
            put("p_name", JsonPrimitive(name.trim()))
            put("p_description", JsonPrimitive(description.trim()))
            put("p_is_public", JsonPrimitive(isPublic))
        })
        return out.scalarString() ?: throw DataException(DataException.Kind.Server, "Unexpected response.")
    }

    /** Joins with an invite code (or a pasted link). Returns the server id. */
    fun join(session: Session, invite: String): String {
        val code = ServerRules.inviteCodeFrom(invite)
        if (code.isEmpty()) throw DataException(DataException.Kind.Rejected, "Paste an invite code or link first.")
        val out = rest.rpc("join_server", session, buildJsonObject { put("p_invite", JsonPrimitive(code)) })
        return out.scalarString() ?: throw DataException(DataException.Kind.Server, "Unexpected response.")
    }

    fun leave(session: Session, serverId: String) {
        // PostgREST answers 204 even when nothing matched, so ask for the removed rows back and check.
        val gone = rest.postgrestWrite(
            "DELETE", "server_members?server_id=eq.${enc(serverId)}&user_id=eq.${session.userId}&select=user_id", session, null,
            prefer = "return=representation",
        )
        if (gone.objects().isEmpty()) throw DataException(DataException.Kind.Rejected, "You aren't a member of that server.")
    }

    fun channels(session: Session, serverId: String): List<Channel> {
        val base = "channels?server_id=eq.${enc(serverId)}&order=position.asc,created_at.asc"
        // Slowmode arrives with the Discord features migration; fall back until it is applied, like the website.
        val rows = try {
            rest.postgrest("$base&select=id,server_id,name,topic,position,slowmode_seconds", session)
        } catch (e: DataException) {
            if (e.kind != DataException.Kind.Server) throw e
            rest.postgrest("$base&select=id,server_id,name,topic,position", session)
        }
        return rows.objects().map {
            Channel(it.str("id"), it.str("server_id"), it.str("name"), it.str("topic"), it.int("position"), it.int("slowmode_seconds"))
        }
    }

    fun roles(session: Session, serverId: String): List<ServerRole> =
        rest.postgrest("server_roles?select=$ROLE_FIELDS&server_id=eq.${enc(serverId)}&order=position.asc", session)
            .objects().map {
                ServerRole(
                    it.str("id"), it.str("server_id"), it.str("name"), it.str("color"), it.int("position"),
                    it.bool("is_default"), it.bool("can_delete_messages"), it.bool("can_manage_server"),
                )
            }

    fun members(session: Session, serverId: String): List<ServerMember> {
        val base = "server_members?server_id=eq.${enc(serverId)}&order=joined_at.asc&limit=500"
        // Nicknames and timeouts arrive with the Discord features migration.
        val rows = try {
            rest.postgrest("$base&select=server_id,user_id,role_id,joined_at,nickname,timed_out_until", session)
        } catch (e: DataException) {
            if (e.kind != DataException.Kind.Server) throw e
            rest.postgrest("$base&select=server_id,user_id,role_id,joined_at", session)
        }
        return rows.objects().map {
            ServerMember(
                it.str("server_id"), it.str("user_id"), it.strOrNull("role_id"), it.str("joined_at"),
                it.strOrNull("nickname"), it.strOrNull("timed_out_until"),
            )
        }
    }

    private fun JsonObject.toServer() = Server(
        id = str("id"), name = str("name"), description = str("description"), iconUrl = strOrNull("icon_url"),
        ownerId = str("owner_id"), isPublic = bool("is_public"), inviteCode = str("invite_code"), createdAt = str("created_at"),
    )

    companion object {
        private const val SERVER_FIELDS = "id,name,description,icon_url,owner_id,is_public,invite_code,created_at"
        private const val ROLE_FIELDS = "id,server_id,name,color,position,is_default,can_delete_messages,can_manage_server"
    }
}

internal fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")
internal fun JsonObject.strOrNull(k: String): String? = (this[k] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull
internal fun JsonObject.int(k: String): Int = (this[k] as? JsonPrimitive)?.intOrNull ?: 0
internal fun JsonObject.bool(k: String): Boolean = (this[k] as? JsonPrimitive)?.booleanOrNull ?: false

/** A function that returns one uuid comes back as a bare JSON string. */
internal fun JsonElement.scalarString(): String? = when (this) {
    is JsonPrimitive -> if (this is JsonNull) null else contentOrNull?.takeIf { it.isNotBlank() }
    is JsonArray -> (firstOrNull() as? JsonPrimitive)?.contentOrNull
    else -> null
}
