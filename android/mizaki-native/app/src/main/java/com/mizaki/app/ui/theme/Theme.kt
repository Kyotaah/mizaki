package com.mizaki.app.ui.theme

import android.provider.Settings
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import com.mizaki.app.core.prefs.Appearance
import com.mizaki.app.design.ColorMath
import com.mizaki.app.design.ThemeId
import com.mizaki.app.design.Tint
import com.mizaki.app.design.Tokens

/** Compose colors built from the shared design tokens plus the chosen accent. */
@Immutable
class MizColors(val tokens: Tokens, accentArgb: Long) {
    val isLight = tokens.isLight
    val bg = Color(tokens.bg)
    val panel = Color(tokens.panel)
    val panel2 = Color(tokens.panel2)
    val fill = Color(tokens.fill)
    val fill2 = Color(tokens.fill2)
    val line = Color(tokens.line)
    val label = Color(tokens.label)
    val soft = Color(tokens.soft)
    val muted = Color(tokens.muted)
    val faint = Color(tokens.faint)
    val material = Color(tokens.material)
    val materialThick = Color(tokens.materialThick)
    val scrim = Color(tokens.scrim)
    val blue = Color(tokens.blue)
    val indigo = Color(tokens.indigo)
    val purple = Color(tokens.purple)
    val pink = Color(tokens.pink)
    val red = Color(tokens.red)
    val orange = Color(tokens.orange)
    val yellow = Color(tokens.yellow)
    val green = Color(tokens.green)
    val mint = Color(tokens.mint)
    val teal = Color(tokens.teal)
    val gray = Color(tokens.gray)
    val accentArgb = accentArgb
    val accent = Color(accentArgb)
    val onAccent = Color(tokens.onAccent)
    val tintSoft = Color(Tint.soft(accentArgb))
    val tintSofter = Color(Tint.softer(accentArgb))
    val tintText = Color(Tint.text(accentArgb, tokens.isLight))
    /** --highlight: a hairline of light along the top edge of surfaces. */
    val highlight = if (tokens.isLight) Color.White.copy(alpha = 0.9f) else Color.White.copy(alpha = 0.1f)

    fun mix(a: Color, percent: Int, b: Color): Color = Color(ColorMath.mix(a.toArgbLong(), percent, b.toArgbLong()))
    fun alpha(c: Color, percent: Int): Color = c.copy(alpha = c.alpha * percent / 100f)
}

fun Color.toArgbLong(): Long {
    val a = Math.round(alpha * 255).toLong()
    val r = Math.round(red * 255).toLong()
    val g = Math.round(green * 255).toLong()
    val b = Math.round(blue * 255).toLong()
    return (a shl 24) or (r shl 16) or (g shl 8) or b
}

val LocalMiz = staticCompositionLocalOf { MizColors(Tokens.forTheme(ThemeId.Dark), 0xFFB8A2FF) }
val LocalReducedMotion = staticCompositionLocalOf { false }
val LocalGlass = staticCompositionLocalOf { true }

object Miz {
    val colors: MizColors @Composable get() = LocalMiz.current
}

@Composable
fun MizakiTheme(appearance: Appearance, content: @Composable () -> Unit) {
    val c = MizColors(Tokens.forTheme(appearance.theme), appearance.accent)
    // Honour the Android "remove animations" setting as well as the in-app switch, like the website.
    val resolver = LocalContext.current.contentResolver
    val systemReduced = runCatching {
        Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }.getOrDefault(false)
    val scheme = if (c.isLight) {
        lightColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.panel,
            onBackground = c.label, onSurface = c.label, error = c.red)
    } else {
        darkColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.panel,
            onBackground = c.label, onSurface = c.label, error = c.red)
    }
    CompositionLocalProvider(
        LocalMiz provides c,
        LocalReducedMotion provides (appearance.reducedMotion || systemReduced),
        LocalGlass provides appearance.glassEffects,
    ) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
