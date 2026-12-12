package com.mizaki.app.design

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ProfileAppearanceTest {
    private fun parse(json: String?) = ProfileAppearance.from(json?.let { Json.parseToJsonElement(it) })

    @Test fun missingOrBrokenDataGivesTheWebDefaults() {
        for (v in listOf(null, "null", "\"text\"", "[]", "{}")) {
            val a = parse(v)
            assertEquals(ProfileAppearance.Default.copy(effect = "none"), a)
        }
    }

    @Test fun badColoursFallBackAndGoodOnesStay() {
        val a = parse("""{"background":"#ABCDEF","gradient":"red","accent":"#12345","colorsEnabled":true}""")
        assertEquals("#ABCDEF", a.background)
        assertEquals(ProfileAppearance.Default.gradient, a.gradient)
        assertEquals(ProfileAppearance.Default.accent, a.accent)
        assertTrue(a.colorsEnabled)
    }

    @Test fun colorsEnabledMustBeTheBooleanTrue() {
        assertFalse(parse("""{"colorsEnabled":"true"}""").colorsEnabled)
        assertFalse(parse("""{"colorsEnabled":1}""").colorsEnabled)
    }

    @Test fun effectLayoutAndRadiusAreClamped() {
        assertEquals("sparkle", parse("""{"effect":"sparkle"}""").effect)
        assertEquals("none", parse("""{"effect":"fire"}""").effect)
        assertEquals("wide", parse("""{"layout":"wide"}""").layout)
        assertEquals("classic", parse("""{"layout":"huge"}""").layout)
        assertEquals(12, parse("""{"radius":2}""").radius)
        assertEquals(36, parse("""{"radius":99}""").radius)
        assertEquals(25, parse("""{"radius":24.5}""").radius)   // JS Math.round rounds .5 up
        assertEquals(24, parse("""{"radius":"30"}""").radius)
    }

    @Test fun textColourPicksTheBetterContrast() {
        // Same two pairs the website would choose.
        assertEquals(0xFFF8F9FFL to 0xFFE3E5F0L, ProfileAppearance.textColors("#172033", "#35234c"))
        assertEquals(0xFF171923L to 0xFF343746L, ProfileAppearance.textColors("#ffffff", "#f0f0f0"))
        assertTrue(ProfileAppearance.prefersDarkText("#fff7c2", "#ffd6a5"))
        assertFalse(ProfileAppearance.prefersDarkText("#000000", "#1a1a1a"))
    }

    @Test fun hexParses() {
        assertEquals(0xFFB8A2FFL, hexToArgb("#b8a2ff"))
    }
}

class RarityAndGlyphTest {
    private val rozaki = WebSources.read("src/lib/rozaki.ts").substringAfter("const ACHIEVEMENT_REWARDS").substringBefore("};")

    @Test fun rewardsMatchTheWebsite() {
        val web = Regex("""(\w+):\s*(\d+)""").findAll(rozaki).associate { it.groupValues[1] to it.groupValues[2].toInt() }
        assertEquals(8, web.size)
        for ((key, value) in web) assertEquals(key, value, Rarity.from(key).reward)
        assertEquals(25, Rarity.from("something-new").reward)
    }

    @Test fun rarityLookupIsCaseAndSpaceInsensitive() {
        assertEquals(Rarity.Epic, Rarity.from(" EPIC "))
        assertEquals(Rarity.Unknown, Rarity.from(null))
        assertEquals(Rarity.Unknown, Rarity.from("unknown"))
    }

    @Test fun legendaryChipIsYellowButItsCardIsOrange() {
        val t = Tokens.forTheme(ThemeId.Dark)
        assertEquals(t.orange, Rarity.Legendary.color(t, 0))
        assertEquals(t.yellow, Rarity.Legendary.chipBase(t, 0))
        assertEquals(t.indigo, Rarity.Mythical.color(t, 0))
    }

    @Test fun lightThemeDarkensGreenAndGoldChipText() {
        val light = Tokens.forTheme(ThemeId.Light)
        val dark = Tokens.forTheme(ThemeId.Dark)
        assertEquals(0xFF1F8A3BL, Rarity.Uncommon.chipText(light, 0))
        assertEquals(dark.green, Rarity.Uncommon.chipText(dark, 0))
        assertEquals(0xFFA06800L, Rarity.Legendary.chipText(light, 0))
    }

    @Test fun glyphNamesFallBackToMedal() {
        assertEquals("trophy", Glyphs.nameFor("glyph:trophy"))
        assertEquals("medal", Glyphs.nameFor("glyph:does-not-exist"))
        assertEquals("medal", Glyphs.nameFor(""))
        assertEquals("medal", Glyphs.nameFor(null))
    }

    @Test fun legacyEmojiMapToTheSameGlyphsAsTheWebsite() {
        assertEquals("trophy", Glyphs.nameFor("🏆"))     // U+1F3C6
        assertEquals("star", Glyphs.nameFor("⭐"))
        assertEquals("shield", Glyphs.nameFor("🛡️")) // variation selector is ignored
    }

    @Test fun imageUrlsAreRecognised() {
        assertTrue(Glyphs.isImageUrl("https://cdn.example.com/a.png"))
        assertFalse(Glyphs.isImageUrl("glyph:star"))
        assertFalse(Glyphs.isImageUrl(null))
    }

    @Test fun generatedGlyphDataIsUpToDateWithGlyphTsx() {
        val src = WebSources.read("src/components/Glyph.tsx")
        val names = Regex("""^\s{2}(\w+):\s*\{\s*label:""", RegexOption.MULTILINE).findAll(src).map { it.groupValues[1] }.toList()
        assertEquals("glyph names in Glyph.tsx", names.sorted(), GlyphData.glyphs.keys.sorted())
        // A path is either written out in Glyph.tsx or built by its ring(cx, cy, r) / dot(cx, cy, r) helper.
        val rings = Regex("""(?:ring|dot)\(\s*(-?[\d.]+),\s*(-?[\d.]+),\s*(-?[\d.]+)\s*\)""").findAll(src).map { m ->
            fun n(v: String) = v.toDouble()
            fun f(v: Double) = if (v == Math.floor(v)) v.toLong().toString() else v.toString()
            val (cx, cy, r) = listOf(n(m.groupValues[1]), n(m.groupValues[2]), n(m.groupValues[3]))
            "M${f(cx - r)} ${f(cy)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0z"
        }.toSet()
        for ((name, def) in GlyphData.glyphs) for (part in def.parts) {
            assertTrue("$name path missing from Glyph.tsx: ${part.d}", src.contains("\"${part.d}\"") || part.d in rings)
        }
        for (name in GlyphData.legacy.values) assertTrue("legacy target $name", name in GlyphData.glyphs)
    }
}
