package com.mizaki.app.design

/** Port of hexToHsl, hslToHex and the preset swatches in src/pages/Profile.tsx, rounding included. */
object HslColor {
    val presets = listOf(
        "#172033", "#35234c", "#b8a2ff", "#78b7ff", "#78d7b0", "#f19ac7",
        "#f0ad76", "#f5f5f5", "#111827", "#dc6b78", "#e0bd69", "#45a7a0",
    )
    private val HEX = Regex("^#[0-9a-fA-F]{6}$")

    fun isHex(s: String) = HEX.matches(s)

    /** Accepts what a person types into a hex box (`b8a2ff`, `#B8A2FF`, spaces) and returns `#b8a2ff`, or null. */
    fun parseHexInput(raw: String): String? {
        val t = raw.trim().removePrefix("#")
        return if (t.length == 6 && t.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' }) "#" + t.lowercase() else null
    }

    /** Hue 0-360, saturation 0-100, lightness 0-100, all rounded like the website. */
    fun hexToHsl(hex: String): Triple<Int, Int, Int> {
        val v = if (isHex(hex)) hex.substring(1) else "172033"
        val r = v.substring(0, 2).toInt(16) / 255.0
        val g = v.substring(2, 4).toInt(16) / 255.0
        val b = v.substring(4, 6).toInt(16) / 255.0
        val max = maxOf(r, g, b)
        val min = minOf(r, g, b)
        val delta = max - min
        var h = 0.0
        val l = (max + min) / 2
        val s = if (delta == 0.0) 0.0 else delta / (1 - Math.abs(2 * l - 1))
        if (delta != 0.0) {
            h = when (max) {
                r -> ((g - b) / delta) % 6
                g -> (b - r) / delta + 2
                else -> (r - g) / delta + 4
            }
            h *= 60
            if (h < 0) h += 360
        }
        return Triple(Math.round(h).toInt(), Math.round(s * 100).toInt(), Math.round(l * 100).toInt())
    }

    fun hslToHex(h: Double, s: Double, l: Double): String {
        val saturation = s / 100
        val lightness = l / 100
        val chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
        val x = chroma * (1 - Math.abs(((h / 60) % 2) - 1))
        val m = lightness - chroma / 2
        val (r, g, b) = when {
            h < 60 -> Triple(chroma, x, 0.0)
            h < 120 -> Triple(x, chroma, 0.0)
            h < 180 -> Triple(0.0, chroma, x)
            h < 240 -> Triple(0.0, x, chroma)
            h < 300 -> Triple(x, 0.0, chroma)
            else -> Triple(chroma, 0.0, x)
        }
        return "#" + listOf(r, g, b).joinToString("") { "%02x".format(Math.round((it + m) * 255).toInt().coerceIn(0, 255)) }
    }
}
