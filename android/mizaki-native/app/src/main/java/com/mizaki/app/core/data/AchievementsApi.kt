package com.mizaki.app.core.data

import com.mizaki.app.core.auth.Session
import java.net.URLEncoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject

/** Same calls as the website's Achievements page: server-side check, then three reads and the secrets route. */
class AchievementsApi(private val rest: RestClient) {
    fun load(session: Session): List<AchievementCard> {
        // The check awards automatic achievements. If it fails, still show what we can read.
        runCatching { rest.worker("POST", "/api/achievements/check", session) }
            .onFailure { if (it is DataException && it.kind == DataException.Kind.Unauthorized) throw it }

        val defs = rest.postgrest(
            "achievement_definitions?select=id,name,description,category,rarity,icon,requirement_type,requirement_value" +
                "&is_active=eq.true&order=sort_order", session,
        ).rows().map {
            AchievementDefinition(
                it.str("id"), it.str("name"), it.str("description"), it.str("category"),
                it.str("rarity"), it.str("icon"), it.str("requirement_type"),
                goal = ((it["requirement_value"] as? JsonObject)?.get("count") as? JsonPrimitive)?.doubleOrNull?.toLong() ?: 1L,
            )
        }
        val uid = session.userId
        val unlocked = rest.postgrest("user_achievements?select=achievement_id&user_id=eq.$uid", session)
            .rows().map { it.str("achievement_id") }.toSet()
        val progress = rest.postgrest("achievement_progress?select=achievement_id,current_value&user_id=eq.$uid", session)
            .rows().associate { it.str("achievement_id") to ((it["current_value"] as? JsonPrimitive)?.doubleOrNull?.toLong() ?: 0L) }

        val secrets = runCatching {
            val body = rest.worker("GET", "/api/achievements/earned-secrets?user_id=" + URLEncoder.encode(uid, "UTF-8"), session)
            ((body as? JsonObject)?.get("achievements") as? JsonArray).orEmpty().map { it.jsonObject }.map {
                SecretAchievement(it.str("id"), it.str("name"), it.str("description"), it.str("category"), it.str("rarity"), it.str("icon"))
            }
        }.getOrDefault(emptyList())

        return AchievementsModel.build(defs, unlocked, progress, secrets)
    }

    private fun JsonElement.rows(): List<JsonObject> = (this as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }
    private fun JsonObject.str(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull.orEmpty()
}
