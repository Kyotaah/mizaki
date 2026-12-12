package com.mizaki.app.design

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull

/** Port of normalizeProfileAppearance / profileTextColors in src/lib/profile.ts. */
data class ProfileAppearance(
    val background: String = "#172033",
    val gradient: String = "#35234c",
    val accent: String = "#b8a2ff",
    val colorsEnabled: Boolean = false,
    val effect: String = "aurora",
    val layout: String = "classic",
    val radius: Int = 24,
) {
    companion object {
        val Default = ProfileAppearance()
        private val HEX = Regex("^#[0-9a-fA-F]{6}$")

        private fun color(raw: String?, fallback: String) = if (raw != null && HEX.matches(raw)) raw else fallback

        fun from(value: JsonElement?): ProfileAppearance {
            val o = value as? JsonObject ?: return fromRaw(null, null, null, null, null, null, null)
            fun s(k: String) = (o[k] as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
            val radius = (o["radius"] as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
            val enabled = (o["colorsEnabled"] as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
            return fromRaw(s("background"), s("gradient"), s("accent"), enabled, s("effect"), s("layout"), radius)
        }

        fun fromRaw(
            background: String?, gradient: String?, accent: String?, colorsEnabled: Boolean?,
            effect: String?, layout: String?, radius: Double?,
        ) = ProfileAppearance(
            background = color(background, Default.background),
            gradient = color(gradient, Default.gradient),
            accent = color(accent, Default.accent),
            colorsEnabled = colorsEnabled == true,
            effect = if (effect == "aurora" || effect == "sparkle" || effect == "grid") effect else "none",
            layout = if (layout == "wide" || layout == "compact") layout else "classic",
            radius = if (radius != null && radius.isFinite()) Math.round(radius).toInt().coerceIn(12, 36) else Default.radius,
        )

        private fun luminance(hex: String): Double {
            val v = if (HEX.matches(hex)) hex.substring(1) else "172033"
            val c = (0..2).map { i ->
                val ch = v.substring(i * 2, i * 2 + 2).toInt(16) / 255.0
                if (ch <= 0.04045) ch / 12.92 else Math.pow((ch + 0.055) / 1.055, 2.4)
            }
            return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
        }

        /** Text colours for the profile card (primary, muted), as ARGB. Matches profileTextColors on the web. */
        fun textColors(background: String, gradient: String): Pair<Long, Long> =
            if (prefersDarkText(background, gradient)) 0xFF171923 to 0xFF343746 else 0xFFF8F9FF to 0xFFE3E5F0

        /** True when dark text reads better on this background than light text. */
        fun prefersDarkText(background: String, gradient: String): Boolean {
            val backs = listOf(luminance(background), luminance(gradient))
            fun contrast(fg: Double, back: Double) = (maxOf(fg, back) + 0.05) / (minOf(fg, back) + 0.05)
            fun minContrast(fg: Double) = backs.minOf { contrast(fg, it) }
            return minContrast(0.0) >= minContrast(1.0)
        }
    }
}

fun hexToArgb(hex: String): Long = 0xFF000000 or hex.removePrefix("#").toLong(16)
