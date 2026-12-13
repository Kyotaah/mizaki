package com.mizaki.app.design

/**
 * MIZAKI design tokens, ported from the website's src/styles/tokens.css.
 * Pure Kotlin (ARGB longs) so a unit test can compare every value with the CSS file.
 * If you change a value here, change tokens.css too (the test fails when they drift).
 */
enum class ThemeId(val id: String, val label: String) {
    Dark("dark", "Dark"), Midnight("midnight", "Midnight"), Amoled("amoled", "AMOLED"), Light("light", "Light");

    companion object {
        /** Same fallback as the website: anything unknown is Dark. */
        fun from(id: String?) = entries.firstOrNull { it.id == id } ?: Dark
    }
}

data class Tokens(
    val bg: Long, val panel: Long, val panel2: Long,
    val fill: Long, val fill2: Long, val line: Long,
    val label: Long, val soft: Long, val muted: Long, val faint: Long,
    val material: Long, val materialThick: Long, val scrim: Long,
    val blue: Long, val indigo: Long, val purple: Long, val pink: Long, val red: Long,
    val orange: Long, val yellow: Long, val green: Long, val mint: Long, val teal: Long, val gray: Long,
    val onAccent: Long,
    val isLight: Boolean,
) {
    companion object {
        private val darkBase = Tokens(
            bg = 0xFF0A0A0C, panel = 0xFF1C1C1F, panel2 = 0xFF2A2A2E,
            fill = rgba(120, 120, 128, 0.24), fill2 = rgba(120, 120, 128, 0.36), line = rgba(84, 84, 88, 0.55),
            label = 0xFFFFFFFF, soft = rgba(235, 235, 245, 0.78), muted = rgba(235, 235, 245, 0.6), faint = rgba(235, 235, 245, 0.32),
            material = rgba(28, 28, 31, 0.7), materialThick = rgba(36, 36, 40, 0.86), scrim = rgba(0, 0, 0, 0.5),
            blue = 0xFF0A84FF, indigo = 0xFF5E5CE6, purple = 0xFFBF5AF2, pink = 0xFFFF375F, red = 0xFFFF453A,
            orange = 0xFFFF9F0A, yellow = 0xFFFFD60A, green = 0xFF30D158, mint = 0xFF63E6E2, teal = 0xFF40C8E0, gray = 0xFF8E8E93,
            onAccent = 0xFF17102B, isLight = false,
        )

        fun forTheme(theme: ThemeId): Tokens = when (theme) {
            ThemeId.Dark -> darkBase
            ThemeId.Midnight -> darkBase.copy(
                bg = 0xFF070B18, panel = 0xFF131B30, panel2 = 0xFF1E2945,
                fill = rgba(110, 130, 190, 0.22), fill2 = rgba(110, 130, 190, 0.34), line = rgba(100, 120, 180, 0.3),
                soft = rgba(225, 233, 255, 0.8), muted = rgba(205, 218, 250, 0.6), faint = rgba(205, 218, 250, 0.32),
                material = rgba(16, 24, 44, 0.72), materialThick = rgba(22, 31, 56, 0.88),
            )
            ThemeId.Amoled -> darkBase.copy(
                bg = 0xFF000000, panel = 0xFF141416, panel2 = 0xFF232326,
                material = rgba(18, 18, 20, 0.72), materialThick = rgba(26, 26, 28, 0.9),
            )
            ThemeId.Light -> Tokens(
                bg = 0xFFF2F2F7, panel = 0xFFFFFFFF, panel2 = 0xFFFFFFFF,
                fill = rgba(120, 120, 128, 0.12), fill2 = rgba(120, 120, 128, 0.2), line = rgba(60, 60, 67, 0.16),
                label = 0xFF0B0B0F, soft = rgba(60, 60, 67, 0.85), muted = rgba(60, 60, 67, 0.62), faint = rgba(60, 60, 67, 0.32),
                material = rgba(249, 249, 251, 0.74), materialThick = rgba(255, 255, 255, 0.9), scrim = rgba(0, 0, 0, 0.32),
                blue = 0xFF007AFF, indigo = 0xFF5856D6, purple = 0xFFAF52DE, pink = 0xFFFF2D55, red = 0xFFFF3B30,
                orange = 0xFFFF9500, yellow = 0xFFFFCC00, green = 0xFF34C759, mint = 0xFF00C7BE, teal = 0xFF30B0C7, gray = 0xFF8E8E93,
                onAccent = 0xFF1A1233, isLight = true,
            )
        }
    }
}

/** Shape radii (--r-sm, --r-md, --r-lg, --r-xl) in dp. */
object Radii { const val SM = 10; const val MD = 14; const val LG = 20; const val XL = 28 }

/** Motion durations in ms (--t-fast, --t-base, --t-slow). */
object Durations { const val FAST = 160; const val BASE = 280; const val SLOW = 480 }

data class AccentOption(val name: String, val argb: Long)

/** The same five accents as Settings on the website. */
val Accents = listOf(
    AccentOption("Violet", 0xFFB8A2FF),
    AccentOption("Blue", 0xFF78B7FF),
    AccentOption("Mint", 0xFF78D7B0),
    AccentOption("Pink", 0xFFF19AC7),
    AccentOption("Orange", 0xFFF0AD76),
)

/** Status bar tint per theme (THEME_COLORS in src/lib/theme.ts). */
fun themeColor(theme: ThemeId): Long = Tokens.forTheme(theme).bg

fun rgba(r: Int, g: Int, b: Int, a: Double): Long =
    (Math.round(a * 255).toLong() shl 24) or (r.toLong() shl 16) or (g.toLong() shl 8) or b.toLong()

object ColorMath {
    fun alpha(argb: Long): Int = ((argb shr 24) and 0xFF).toInt()
    fun red(argb: Long): Int = ((argb shr 16) and 0xFF).toInt()
    fun green(argb: Long): Int = ((argb shr 8) and 0xFF).toInt()
    fun blue(argb: Long): Int = (argb and 0xFF).toInt()

    /** CSS `color-mix(in srgb, color pct%, transparent)`: same color, alpha scaled by pct. */
    fun withPercent(argb: Long, percent: Int): Long {
        val a = Math.round(alpha(argb) * percent / 100.0).toInt()
        return (a.toLong() shl 24) or (argb and 0xFFFFFF)
    }

    /** CSS `color-mix(in srgb, a pct%, b)` for opaque colors. */
    fun mix(a: Long, percent: Int, b: Long): Long {
        fun ch(x: Int, y: Int) = Math.round(x * percent / 100.0 + y * (100 - percent) / 100.0).toInt()
        return (0xFFL shl 24) or (ch(red(a), red(b)).toLong() shl 16) or
            (ch(green(a), green(b)).toLong() shl 8) or ch(blue(a), blue(b)).toLong()
    }

    const val WHITE = 0xFFFFFFFF
    const val BLACK = 0xFF000000
}

/** Accent-derived tints (--tint-soft, --tint-softer, --tint-text). */
object Tint {
    fun soft(accent: Long) = ColorMath.withPercent(accent, 17)
    fun softer(accent: Long) = ColorMath.withPercent(accent, 10)
    /** Dark themes use the accent itself; light mixes it toward a deep violet for contrast. */
    fun text(accent: Long, light: Boolean) = if (light) ColorMath.mix(accent, 58, 0xFF1A1233) else accent
}
