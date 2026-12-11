package com.mizaki.app.core.prefs

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

enum class ThemeChoice(val id: String, val label: String) {
    Auto("auto", "Auto"), Dark("dark", "Dark"), Midnight("midnight", "Midnight"),
    Amoled("amoled", "AMOLED"), Light("light", "Light");

    companion object {
        fun from(id: String?) = entries.firstOrNull { it.id == id } ?: Auto
    }
}

data class Appearance(
    val theme: ThemeChoice = ThemeChoice.Auto,
    /** ARGB, same five accents as the website. */
    val accent: Long = Accents.first().argb,
    val reducedMotion: Boolean = false,
)

data class AccentOption(val name: String, val argb: Long)

val Accents = listOf(
    AccentOption("Violet", 0xFFB8A2FF),
    AccentOption("Blue", 0xFF78B7FF),
    AccentOption("Mint", 0xFF78D7B0),
    AccentOption("Pink", 0xFFF19AC7),
    AccentOption("Orange", 0xFFF0AD76),
)

/** Device-local preferences. Like the website, these are not synced across devices. */
class PrefsRepository(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("mizaki_prefs", Context.MODE_PRIVATE)
    private val _appearance = MutableStateFlow(read())
    val appearance: StateFlow<Appearance> = _appearance

    private fun read() = Appearance(
        theme = ThemeChoice.from(prefs.getString("theme", null)),
        accent = prefs.getLong("accent", Accents.first().argb).takeIf { a -> Accents.any { it.argb == a } }
            ?: Accents.first().argb,
        reducedMotion = prefs.getBoolean("reduced_motion", false),
    )

    fun setTheme(t: ThemeChoice) = update { prefs.edit().putString("theme", t.id).apply() }
    fun setAccent(argb: Long) = update { prefs.edit().putLong("accent", argb).apply() }
    fun setReducedMotion(v: Boolean) = update { prefs.edit().putBoolean("reduced_motion", v).apply() }

    private inline fun update(write: () -> Unit) {
        write()
        _appearance.value = read()
    }
}
