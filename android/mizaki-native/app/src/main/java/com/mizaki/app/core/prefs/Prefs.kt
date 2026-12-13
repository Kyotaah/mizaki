package com.mizaki.app.core.prefs

import android.content.Context
import com.mizaki.app.design.Accents
import com.mizaki.app.design.ThemeId
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/** Same four settings the website keeps: theme, accent, reduced motion, glass effects. */
data class Appearance(
    val theme: ThemeId = ThemeId.Dark,
    val accent: Long = Accents.first().argb,
    val reducedMotion: Boolean = false,
    val glassEffects: Boolean = true,
)

/** Device-local preferences. Like the website, these are not synced across devices. */
class PrefsRepository(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("mizaki_prefs", Context.MODE_PRIVATE)
    private val _appearance = MutableStateFlow(read())
    val appearance: StateFlow<Appearance> = _appearance

    private fun read() = Appearance(
        theme = ThemeId.from(prefs.getString("theme", null)),
        accent = prefs.getLong("accent", Accents.first().argb).takeIf { a -> Accents.any { it.argb == a } }
            ?: Accents.first().argb,
        reducedMotion = prefs.getBoolean("reduced_motion", false),
        glassEffects = prefs.getBoolean("glass_effects", true),
    )

    fun setTheme(t: ThemeId) = update { prefs.edit().putString("theme", t.id).apply() }
    fun setAccent(argb: Long) = update { prefs.edit().putLong("accent", argb).apply() }
    fun setReducedMotion(v: Boolean) = update { prefs.edit().putBoolean("reduced_motion", v).apply() }
    fun setGlassEffects(v: Boolean) = update { prefs.edit().putBoolean("glass_effects", v).apply() }

    private inline fun update(write: () -> Unit) {
        write()
        _appearance.value = read()
    }
}
