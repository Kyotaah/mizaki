package com.mizaki.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import com.mizaki.app.core.prefs.Appearance
import com.mizaki.app.core.prefs.ThemeChoice

/** Tokens ported from the website's src/styles/tokens.css. */
data class MizColors(
    val bg: Color, val panel: Color, val panel2: Color, val fill: Color, val line: Color,
    val label: Color, val soft: Color, val muted: Color, val faint: Color,
    val accent: Color, val onAccent: Color, val danger: Color, val success: Color, val isLight: Boolean,
)

private fun palette(theme: ThemeChoice, accent: Color): MizColors {
    val onAccent = Color(0xFF17102B)
    return when (theme) {
        ThemeChoice.Light -> MizColors(
            bg = Color(0xFFF2F2F7), panel = Color.White, panel2 = Color.White,
            fill = Color(0x1F787880), line = Color(0x293C3C43),
            label = Color(0xFF0B0B0F), soft = Color(0xD93C3C43), muted = Color(0x9E3C3C43), faint = Color(0x523C3C43),
            accent = accent, onAccent = Color(0xFF1A1233), danger = Color(0xFFFF3B30), success = Color(0xFF34C759), isLight = true,
        )
        ThemeChoice.Midnight -> MizColors(
            bg = Color(0xFF070B18), panel = Color(0xFF131B30), panel2 = Color(0xFF1E2945),
            fill = Color(0x386E82BE), line = Color(0x4D6478B4),
            label = Color.White, soft = Color(0xCCE1E9FF), muted = Color(0x99CDDAFA), faint = Color(0x52CDDAFA),
            accent = accent, onAccent = onAccent, danger = Color(0xFFFF453A), success = Color(0xFF30D158), isLight = false,
        )
        ThemeChoice.Amoled -> darkBase(Color.Black, Color(0xFF141416), Color(0xFF232326), accent, onAccent)
        else -> darkBase(Color(0xFF0A0A0C), Color(0xFF1C1C1F), Color(0xFF2A2A2E), accent, onAccent)
    }
}

private fun darkBase(bg: Color, panel: Color, panel2: Color, accent: Color, onAccent: Color) = MizColors(
    bg = bg, panel = panel, panel2 = panel2,
    fill = Color(0x3D787880), line = Color(0x8C545458),
    label = Color.White, soft = Color(0xC7EBEBF5), muted = Color(0x99EBEBF5), faint = Color(0x52EBEBF5),
    accent = accent, onAccent = onAccent, danger = Color(0xFFFF453A), success = Color(0xFF30D158), isLight = false,
)

val LocalMiz = staticCompositionLocalOf { palette(ThemeChoice.Dark, Color(0xFFB8A2FF)) }
val LocalReducedMotion = staticCompositionLocalOf { false }

object Miz {
    val colors: MizColors @Composable get() = LocalMiz.current
}

@Composable
fun MizakiTheme(appearance: Appearance, content: @Composable () -> Unit) {
    val effective = if (appearance.theme == ThemeChoice.Auto) {
        if (isSystemInDarkTheme()) ThemeChoice.Dark else ThemeChoice.Light
    } else appearance.theme
    val c = palette(effective, Color(appearance.accent))
    val scheme = if (c.isLight) {
        lightColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.panel,
            onBackground = c.label, onSurface = c.label, error = c.danger)
    } else {
        darkColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.panel,
            onBackground = c.label, onSurface = c.label, error = c.danger)
    }
    CompositionLocalProvider(LocalMiz provides c, LocalReducedMotion provides appearance.reducedMotion) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
