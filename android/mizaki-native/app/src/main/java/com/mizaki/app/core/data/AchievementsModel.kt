package com.mizaki.app.core.data

/** One card on the Achievements screen. Mirrors AchievementCard in src/pages/Achievements.tsx. */
data class AchievementCard(
    val id: String,
    val name: String,
    val description: String,
    val category: String,
    val rarity: String,
    val icon: String,
    val requirementType: String,
    val progress: Long,
    val goal: Long,
    val progressTracked: Boolean,
    val unlocked: Boolean,
)

data class AchievementDefinition(
    val id: String, val name: String, val description: String, val category: String,
    val rarity: String, val icon: String, val requirementType: String, val goal: Long,
)

data class SecretAchievement(
    val id: String, val name: String, val description: String, val category: String,
    val rarity: String, val icon: String,
)

object AchievementsModel {
    private val TRACKED = setOf("roblox_badge_count", "profile_complete", "roblox_linked")

    fun build(
        definitions: List<AchievementDefinition>,
        unlockedIds: Set<String>,
        progress: Map<String, Long>,
        secrets: List<SecretAchievement>,
    ): List<AchievementCard> {
        val regular = definitions.map {
            AchievementCard(
                it.id, it.name, it.description, it.category, it.rarity, it.icon, it.requirementType,
                progress = progress[it.id] ?: 0L, goal = maxOf(1L, it.goal),
                progressTracked = it.requirementType in TRACKED, unlocked = it.id in unlockedIds,
            )
        }
        val known = regular.map { it.id }.toSet()
        // Earned secrets are shown only once earned, and never twice.
        val extra = secrets.filter { it.id !in known }.map {
            AchievementCard(
                it.id, it.name, it.description, it.category, it.rarity, it.icon, "manual",
                progress = 1, goal = 1, progressTracked = false, unlocked = true,
            )
        }
        return regular + extra
    }

    fun categories(cards: List<AchievementCard>): List<String> = listOf("All") + cards.map { it.category }.distinct()

    fun filter(cards: List<AchievementCard>, category: String, search: String, unlockedOnly: Boolean): List<AchievementCard> {
        val q = search.trim().lowercase()
        return cards.filter {
            (category == "All" || it.category == category) &&
                "${it.name} ${it.description}".lowercase().contains(q) &&
                (!unlockedOnly || it.unlocked)
        }
    }

    fun percent(cards: List<AchievementCard>): Int =
        if (cards.isEmpty()) 0 else Math.round(cards.count { it.unlocked } * 100.0 / cards.size).toInt()

    /** The bottom line of a card. */
    fun status(card: AchievementCard): String = when {
        card.unlocked -> "Unlocked"
        card.progressTracked -> "${grouped(card.progress)} of ${grouped(card.goal)}"
        card.requirementType == "manual" -> "Awarded by staff"
        else -> "Complete the requirement"
    }

    private fun grouped(n: Long) = String.format(java.util.Locale.US, "%,d", n)
}
