package com.mizaki.app.design.deco

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The website's decoration animations (`d-spin`, `d-twinkle`, ...), read from decorations.json,
 * which gen-decorations.mjs builds from src/styles/decorations.css. Nothing here is typed in by hand:
 * if the CSS changes, regenerate and the native motion follows.
 */
enum class Timing { Linear, EaseInOut, EaseOut, EaseIn, StepEnd;
    companion object {
        fun parse(s: String): Timing = when (s.trim()) {
            "linear" -> Linear
            "ease-in-out" -> EaseInOut
            "ease-out" -> EaseOut
            "ease-in" -> EaseIn
            "steps(1, end)", "steps(1,end)" -> StepEnd
            else -> error("Unsupported animation-timing-function: $s")
        }
    }

    /** Maps linear progress 0..1 within one keyframe interval to eased progress. */
    fun apply(t: Double): Double = when (this) {
        Linear -> t
        EaseInOut -> bezier(0.42, 0.0, 0.58, 1.0, t)
        EaseOut -> bezier(0.0, 0.0, 0.58, 1.0, t)
        EaseIn -> bezier(0.42, 0.0, 1.0, 1.0, t)
        StepEnd -> if (t >= 1.0) 1.0 else 0.0
    }

    private fun bezier(x1: Double, y1: Double, x2: Double, y2: Double, x: Double): Double {
        if (x <= 0.0) return 0.0
        if (x >= 1.0) return 1.0
        fun cx(t: Double) = 3 * x1 * t * (1 - t) * (1 - t) + 3 * x2 * t * t * (1 - t) + t * t * t
        fun cy(t: Double) = 3 * y1 * t * (1 - t) * (1 - t) + 3 * y2 * t * t * (1 - t) + t * t * t
        var lo = 0.0
        var hi = 1.0
        repeat(40) {
            val mid = (lo + hi) / 2
            if (cx(mid) < x) lo = mid else hi = mid
        }
        return cy((lo + hi) / 2)
    }
}

enum class TransformBox { None, View, Fill }

/** Keyframes as the CSS lists them: transform rows are [pct, tx, ty, sx, sy, rotDeg], opacity rows are [pct, value]. */
class Keyframes(val transform: List<DoubleArray>, val opacity: List<DoubleArray>)

class ClassAnim(val name: String, val timing: Timing, val box: TransformBox, val ox: Double, val oy: Double, val base: Double?)

/** The animation an element ends up with, after classes and modifiers (`d-rev`, `d-soft`) are applied. */
class ResolvedAnim(
    val keyframes: Keyframes, val timing: Timing, val box: TransformBox, val ox: Double, val oy: Double, val reverse: Boolean,
    /** The opacity the stylesheet gives the class itself (the Saturn moons start hidden), used while the animation is not running. */
    val restOpacity: Double?,
) {
    /** Is there any transform to apply (so the renderer can skip matrix work for opacity-only animations)? */
    val hasTransform: Boolean get() = keyframes.transform.isNotEmpty()
    val hasOpacity: Boolean get() = keyframes.opacity.isNotEmpty()

    /**
     * The animated values at [timeSec]. Returns null while the animation has not started (a positive delay keeps the
     * element in its resting pose, like CSS with no fill mode).
     */
    fun at(timeSec: Double, durationSec: Double, delaySec: Double, baseOpacity: Double): AnimValue? {
        if (durationSec <= 0.0) return null
        val x = timeSec - delaySec
        if (x < 0.0) return null
        var phase = (x % durationSec) / durationSec
        if (reverse) phase = 1.0 - phase
        val pct = phase * 100.0

        val tf = track(keyframes.transform, pct, doubleArrayOf(0.0, 0.0, 1.0, 1.0, 0.0), 5)
        val op = track(keyframes.opacity, pct, doubleArrayOf(baseOpacity), 1)
        return AnimValue(
            tx = tf?.get(0) ?: 0.0, ty = tf?.get(1) ?: 0.0, sx = tf?.get(2) ?: 1.0, sy = tf?.get(3) ?: 1.0, rotDeg = tf?.get(4) ?: 0.0,
            opacity = op?.get(0),
        )
    }

    /** Interpolates one property's keyframes at [pct], easing each interval with the animation's timing function. */
    private fun track(rows: List<DoubleArray>, pct: Double, rest: DoubleArray, width: Int): DoubleArray? {
        if (rows.isEmpty()) return null
        val pts = ArrayList<Pair<Double, DoubleArray>>(rows.size + 2)
        if (rows.first()[0] > 0.0) pts.add(0.0 to rest)
        for (r in rows) pts.add(r[0] to DoubleArray(width) { r[it + 1] })
        if (rows.last()[0] < 100.0) pts.add(100.0 to rest)
        if (pct >= pts.last().first) return pts.last().second
        var i = 0
        while (i < pts.size - 2 && pts[i + 1].first <= pct) i++
        val (a, va) = pts[i]
        val (b, vb) = pts[i + 1]
        if (b <= a) return vb
        val local = timing.apply((pct - a) / (b - a))
        return DoubleArray(width) { va[it] + (vb[it] - va[it]) * local }
    }
}

class AnimValue(val tx: Double, val ty: Double, val sx: Double, val sy: Double, val rotDeg: Double, val opacity: Double?)

class AnimTable(
    val keyframes: Map<String, Keyframes>,
    val classes: Map<String, ClassAnim>,
    private val renames: Map<String, String>,
    private val reversed: Set<String>,
) {
    /** Resolves an element's class list to its animation, or null if it has none. */
    fun resolve(classNames: List<String>): ResolvedAnim? {
        val base = classNames.firstOrNull { it in classes } ?: return null
        val c = classes.getValue(base)
        var name = c.name
        var reverse = false
        for (other in classNames) {
            if (other == base) continue
            renames["$base.$other"]?.let { name = it }
            if ("$base.$other" in reversed) reverse = true
        }
        return ResolvedAnim(keyframes.getValue(name), c.timing, c.box, c.ox, c.oy, reverse, c.base)
    }

    companion object {
        private fun rows(a: JsonArray): List<DoubleArray> = a.map { r -> r.jsonArray.map { it.jsonPrimitive.double }.toDoubleArray() }

        fun from(json: JsonObject): AnimTable {
            val kf = json.getValue("keyframes").jsonObject.mapValues { (_, v) ->
                val o = v.jsonObject
                Keyframes(rows(o.getValue("transform").jsonArray), rows(o.getValue("opacity").jsonArray))
            }
            val classes = json.getValue("classes").jsonObject.mapValues { (name, v) ->
                val o = v.jsonObject
                ClassAnim(
                    name = o.getValue("name").jsonPrimitive.content,
                    timing = Timing.parse(o.getValue("timing").jsonPrimitive.content),
                    box = when (o.getValue("box").jsonPrimitive.content) { "view" -> TransformBox.View; "fill" -> TransformBox.Fill; else -> TransformBox.None },
                    ox = o.getValue("ox").jsonPrimitive.double,
                    oy = o.getValue("oy").jsonPrimitive.double,
                    base = o["base"]?.takeIf { it !is kotlinx.serialization.json.JsonNull }?.jsonPrimitive?.double,
                ).also { check(it.name in kf) { "$name uses missing keyframes ${it.name}" } }
            }
            val renames = HashMap<String, String>()
            val reversed = HashSet<String>()
            for ((k, v) in json.getValue("modifiers").jsonObject) {
                val o = v.jsonObject
                (o["name"] as? JsonPrimitive)?.let { renames[k] = it.content }
                if (o["reverse"]?.jsonPrimitive?.content == "true") reversed.add(k)
            }
            return AnimTable(kf, classes, renames, reversed)
        }
    }
}
