package com.mizaki.app.design

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Golden values below were produced by running the website's own hexToHsl and hslToHex (src/pages/Profile.tsx) in Node. */
class HslColorTest {
    private val golden = mapOf(
        "#172033" to Triple(221, 38, 15), "#35234c" to Triple(266, 37, 22), "#b8a2ff" to Triple(254, 100, 82),
        "#78b7ff" to Triple(212, 100, 74), "#78d7b0" to Triple(155, 54, 66), "#f19ac7" to Triple(329, 76, 77),
        "#f0ad76" to Triple(27, 80, 70), "#f5f5f5" to Triple(0, 0, 96), "#111827" to Triple(221, 39, 11),
        "#dc6b78" to Triple(353, 62, 64), "#e0bd69" to Triple(42, 66, 65), "#45a7a0" to Triple(176, 42, 46),
        "#000000" to Triple(0, 0, 0), "#ffffff" to Triple(0, 0, 100), "#7f7f7f" to Triple(0, 0, 50),
    )
    private val backToHex = mapOf(
        "#172033" to "#182135", "#35234c" to "#35234d", "#b8a2ff" to "#b9a3ff", "#78b7ff" to "#7ab8ff",
        "#78d7b0" to "#79d7b0", "#f19ac7" to "#f198c6", "#f0ad76" to "#f0ac75", "#f5f5f5" to "#f5f5f5",
        "#111827" to "#111827", "#dc6b78" to "#dc6a78", "#e0bd69" to "#e1bd6b", "#45a7a0" to "#44a7a0",
        "#000000" to "#000000", "#ffffff" to "#ffffff", "#7f7f7f" to "#808080",
    )

    @Test fun hexToHslMatchesTheWebsite() {
        for ((hex, hsl) in golden) assertEquals(hex, hsl, HslColor.hexToHsl(hex))
    }

    @Test fun hslToHexMatchesTheWebsiteIncludingItsRounding() {
        for ((hex, expected) in backToHex) {
            val (h, s, l) = HslColor.hexToHsl(hex)
            assertEquals(hex, expected, HslColor.hslToHex(h.toDouble(), s.toDouble(), l.toDouble()))
        }
        assertEquals("#4095bf", HslColor.hslToHex(200.0, 50.0, 50.0))
        assertEquals("#e5eeff", HslColor.hslToHex(221.0, 100.0, 95.0))
    }

    @Test fun badHexFallsBackToTheDefaultBackground() {
        assertEquals(HslColor.hexToHsl("#172033"), HslColor.hexToHsl("nope"))
        assertEquals(HslColor.hexToHsl("#172033"), HslColor.hexToHsl("#12345"))
    }

    @Test fun presetsMatchTheWebsiteList() {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null && !File(dir, "src/pages/Profile.tsx").isFile) dir = dir.parentFile
        val src = checkNotNull(dir) { "website sources not found" }.resolve("src/pages/Profile.tsx").readText()
        val line = Regex("""const presets = \[(.*?)]""").find(src)!!.groupValues[1]
        val web = Regex("\"(#[0-9a-fA-F]{6})\"").findAll(line).map { it.groupValues[1] }.toList()
        assertEquals(web, HslColor.presets)
        assertTrue(web.size == 12)
    }
}
