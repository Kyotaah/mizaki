package com.mizaki.app.design

import org.junit.Assert.assertEquals
import org.junit.Test

/** Every Android design token must equal the website's tokens.css value for the same theme. */
class TokensParityTest {
    private fun fields(t: Tokens): Map<String, Long> = mapOf(
        "bg" to t.bg, "panel" to t.panel, "panel2" to t.panel2, "fill" to t.fill, "fill-2" to t.fill2, "line" to t.line,
        "label" to t.label, "soft" to t.soft, "muted" to t.muted, "faint" to t.faint,
        "material" to t.material, "material-thick" to t.materialThick, "scrim" to t.scrim,
        "blue" to t.blue, "indigo" to t.indigo, "purple" to t.purple, "pink" to t.pink, "red" to t.red,
        "orange" to t.orange, "yellow" to t.yellow, "green" to t.green, "mint" to t.mint, "teal" to t.teal, "gray" to t.gray,
        "on-accent" to t.onAccent,
    )

    @Test fun everyTokenMatchesTheWebInEveryTheme() {
        for (theme in ThemeId.entries) {
            for ((name, actual) in fields(Tokens.forTheme(theme))) {
                val expected = CssTokens.color(theme.id, name)
                assertEquals("--$name in ${theme.id}: expected %08X but was %08X".format(expected, actual), expected, actual)
            }
        }
    }

    @Test fun lightFlagFollowsTheWebColorScheme() {
        for (theme in ThemeId.entries) assertEquals(theme.id, theme == ThemeId.Light, Tokens.forTheme(theme).isLight)
    }

    @Test fun radiiMatch() {
        assertEquals(CssTokens.px("r-sm"), Radii.SM)
        assertEquals(CssTokens.px("r-md"), Radii.MD)
        assertEquals(CssTokens.px("r-lg"), Radii.LG)
        assertEquals(CssTokens.px("r-xl"), Radii.XL)
    }

    @Test fun durationsMatch() {
        assertEquals(CssTokens.ms("t-fast"), Durations.FAST)
        assertEquals(CssTokens.ms("t-base"), Durations.BASE)
        assertEquals(CssTokens.ms("t-slow"), Durations.SLOW)
    }

    @Test fun defaultAccentIsTheWebsiteDefault() {
        assertEquals(CssTokens.color("dark", "accent"), Accents.first().argb)
    }

    @Test fun accentListMatchesSettingsPage() {
        val src = WebSources.read("src/pages/Settings.tsx")
        val web = Regex("""\{\s*name:\s*"(\w+)",\s*value:\s*"(#[0-9a-fA-F]{6})"\s*}""").findAll(src.substringAfter("const accents")
            .substringBefore("];")).map { it.groupValues[1] to (0xFF000000 or it.groupValues[2].substring(1).toLong(16)) }.toList()
        assertEquals(web, Accents.map { it.name to it.argb })
    }

    @Test fun themeListMatchesSettingsPage() {
        val src = WebSources.read("src/pages/Settings.tsx")
        val web = Regex("""\{\s*id:\s*"(\w+)",\s*name:\s*"([^"]+)"\s*}""").findAll(src.substringAfter("const themes").substringBefore("];"))
            .map { it.groupValues[1] to it.groupValues[2] }.toList()
        assertEquals(web, ThemeId.entries.map { it.id to it.label })
    }

    @Test fun statusBarColorsMatchTheWebsiteThemeColors() {
        val src = WebSources.read("src/lib/theme.ts").substringAfter("THEME_COLORS").substringBefore("};")
        for (theme in ThemeId.entries) {
            val hex = Regex("""\b${theme.id}:\s*"#([0-9a-fA-F]{6})"""").find(src)!!.groupValues[1]
            assertEquals(theme.id, 0xFF000000 or hex.toLong(16), themeColor(theme))
        }
    }

    @Test fun lightTintTextUsesTheWebsiteMix() {
        // --tint-text: color-mix(in srgb, accent 58%, #1a1233) in light; the accent itself in dark themes.
        val a = Accents.first().argb
        assertEquals(a, Tint.text(a, light = false))
        assertEquals(ColorMath.mix(a, 58, 0xFF1A1233), Tint.text(a, light = true))
    }

    @Test fun tintSoftIsSeventeenPercentOfAccent() {
        val a = Accents.first().argb
        assertEquals(Math.round(255 * 0.17).toInt(), ColorMath.alpha(Tint.soft(a)))
        assertEquals(Math.round(255 * 0.10).toInt(), ColorMath.alpha(Tint.softer(a)))
        assertEquals(a and 0xFFFFFF, Tint.soft(a) and 0xFFFFFF)
    }

    @Test fun unknownThemeFallsBackToDarkLikeTheWebsite() {
        assertEquals(ThemeId.Dark, ThemeId.from("auto"))
        assertEquals(ThemeId.Dark, ThemeId.from(null))
        assertEquals(ThemeId.Light, ThemeId.from("light"))
    }
}
