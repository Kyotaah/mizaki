package com.mizaki.app.design.deco

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/** A 2D affine transform, the same six numbers SVG uses: [a c e; b d f]. */
data class Affine(val a: Double, val b: Double, val c: Double, val d: Double, val e: Double, val f: Double) {
    /** this * o: apply [o] first, then this. */
    operator fun times(o: Affine) = Affine(
        a * o.a + c * o.b, b * o.a + d * o.b,
        a * o.c + c * o.d, b * o.c + d * o.d,
        a * o.e + c * o.f + e, b * o.e + d * o.f + f,
    )

    fun mapX(x: Double, y: Double) = a * x + c * y + e
    fun mapY(x: Double, y: Double) = b * x + d * y + f
    val isIdentity: Boolean get() = this == Identity

    companion object {
        val Identity = Affine(1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
        fun translate(x: Double, y: Double) = Affine(1.0, 0.0, 0.0, 1.0, x, y)
        fun scale(x: Double, y: Double) = Affine(x, 0.0, 0.0, y, 0.0, 0.0)
        fun rotate(deg: Double): Affine {
            val r = deg * PI / 180.0
            return Affine(cos(r), sin(r), -sin(r), cos(r), 0.0, 0.0)
        }
    }
}

sealed interface SvgPaint {
    data object None : SvgPaint
    data class Solid(val argb: Long) : SvgPaint
    data class Ref(val id: String) : SvgPaint
}

object SvgValues {
    private val tfRe = Regex("""(translate|rotate|scale|matrix)\(([^)]*)\)""")
    private val numRe = Regex("""[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?""")

    fun numbers(s: String): List<Double> = numRe.findAll(s).map { it.value.toDouble() }.toList()

    /** Parses an SVG `transform` attribute: translate, rotate (optionally about a point), scale and matrix. */
    fun transform(s: String?): Affine {
        if (s.isNullOrBlank()) return Affine.Identity
        var m = Affine.Identity
        for (f in tfRe.findAll(s)) {
            val a = numbers(f.groupValues[2])
            val t = when (f.groupValues[1]) {
                "translate" -> Affine.translate(a[0], a.getOrElse(1) { 0.0 })
                "scale" -> Affine.scale(a[0], a.getOrElse(1) { a[0] })
                "rotate" ->
                    if (a.size >= 3) Affine.translate(a[1], a[2]) * Affine.rotate(a[0]) * Affine.translate(-a[1], -a[2])
                    else Affine.rotate(a[0])
                else -> Affine(a[0], a[1], a[2], a[3], a[4], a[5])
            }
            m *= t
        }
        return m
    }

    /** `fill`/`stroke`/`stop-color`: none, a colour, url(#id) or var(--accent). */
    fun paint(value: String?, accent: Long): SvgPaint? {
        val v = value?.trim() ?: return null
        if (v == "none" || v == "transparent") return SvgPaint.None
        if (v.startsWith("url(")) return SvgPaint.Ref(v.substringAfter("#").substringBefore(")").trim())
        return color(v, accent)?.let { SvgPaint.Solid(it) }
    }

    fun color(value: String, accent: Long): Long? {
        val v = value.trim()
        if (v.startsWith("#")) {
            val h = v.substring(1)
            return when (h.length) {
                3 -> 0xFF000000 or h.map { "$it$it" }.joinToString("").toLong(16)
                4 -> { val x = h.map { "$it$it" }.joinToString(""); (x.substring(6).toLong(16) shl 24) or x.substring(0, 6).toLong(16) }
                6 -> 0xFF000000 or h.toLong(16)
                8 -> (h.substring(6).toLong(16) shl 24) or h.substring(0, 6).toLong(16)
                else -> null
            }
        }
        if (v == "var(--accent)") return accent
        when (v) {
            "white" -> return 0xFFFFFFFF
            "black" -> return 0xFF000000
        }
        if (v.startsWith("hsl")) {
            val n = numbers(v.substringAfter("(").substringBefore(")"))
            if (n.size < 3) return null
            val alpha = if (n.size >= 4) n[3] else 1.0
            return hsl(n[0], n[1] / 100.0, n[2] / 100.0, alpha)
        }
        return null
    }

    private fun hsl(h: Double, s: Double, l: Double, alpha: Double): Long {
        val hue = ((h % 360) + 360) % 360 / 360.0
        val q = if (l < 0.5) l * (1 + s) else l + s - l * s
        val p = 2 * l - q
        fun channel(t0: Double): Int {
            var t = t0
            if (t < 0) t += 1.0
            if (t > 1) t -= 1.0
            val v = when {
                t < 1.0 / 6 -> p + (q - p) * 6 * t
                t < 0.5 -> q
                t < 2.0 / 3 -> p + (q - p) * (2.0 / 3 - t) * 6
                else -> p
            }
            return Math.round(v * 255).toInt()
        }
        val a = Math.round(alpha * 255).toLong()
        return (a shl 24) or (channel(hue + 1.0 / 3).toLong() shl 16) or (channel(hue).toLong() shl 8) or channel(hue - 1.0 / 3).toLong()
    }

    /** `--t: 6s; stroke: #fff` into a map. */
    fun style(s: String?): Map<String, String> {
        if (s.isNullOrBlank()) return emptyMap()
        val out = linkedMapOf<String, String>()
        for (decl in s.split(';')) {
            val k = decl.indexOf(':')
            if (k > 0) out[decl.substring(0, k).trim()] = decl.substring(k + 1).trim()
        }
        return out
    }

    /** `6s` or `1.2s` or `0.3s` into seconds. */
    fun seconds(s: String?, fallback: Double): Double {
        val v = s?.trim() ?: return fallback
        return when {
            v.endsWith("ms") -> v.removeSuffix("ms").toDoubleOrNull()?.div(1000.0)
            v.endsWith("s") -> v.removeSuffix("s").toDoubleOrNull()
            else -> v.toDoubleOrNull()
        } ?: fallback
    }

    fun almostEqual(a: Double, b: Double, eps: Double = 1e-6) = abs(a - b) < eps
}
