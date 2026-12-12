package com.mizaki.app.ui.deco

import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.PathParser
import com.mizaki.app.design.deco.Affine
import com.mizaki.app.design.deco.AnimTable
import com.mizaki.app.design.deco.DecorationItem
import com.mizaki.app.design.deco.ResolvedAnim
import com.mizaki.app.design.deco.SvgElement
import com.mizaki.app.design.deco.SvgPaint
import com.mizaki.app.design.deco.SvgParser
import com.mizaki.app.design.deco.SvgValues
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** One decoration ready to draw: the layer behind the photo, the layer in front, and whether anything moves. */
class DecoScene internal constructor(internal val back: RNode?, internal val front: RNode?, val animated: Boolean) {
    companion object {
        fun build(item: DecorationItem, anim: AnimTable, accent: Long): DecoScene {
            val builder = DecoBuilder(accent, anim)
            return DecoScene(item.backSvg?.let(builder::layer), item.frontSvg?.let(builder::layer), item.animated)
        }
    }
}

/** A paint in the art's coordinates: a colour or gradient, plus the opacity the element asked for. */
internal class RShape(
    val path: Path,
    val fill: Brush?,
    val fillAlpha: Float,
    val stroke: Brush?,
    val strokeAlpha: Float,
    val strokeWidth: Float,
    val cap: StrokeCap,
    val join: StrokeJoin,
    val dash: FloatArray?,
)

/** A node of the drawing tree. Shapes carry [shape]; groups carry [children]. */
internal class RNode(
    val transform: Affine,
    val baseMatrix: Matrix?,
    val opacity: Float,
    val anim: ResolvedAnim?,
    val durSec: Double,
    val delaySec: Double,
    /** Gaussian blur from an SVG filter, in art units; 0 means none. */
    val blurSigma: Float,
    val clip: Path?,
    val children: List<RNode>,
    val shape: RShape?,
    /** Bounds of everything inside, in this node's own coordinates (SVG's fill box). */
    val bounds: Rect,
    val shapeCount: Int,
)

/** Presentation attributes that SVG lets children inherit. */
private data class Style(
    val fill: SvgPaint = SvgPaint.Solid(0xFF000000),
    val stroke: SvgPaint = SvgPaint.None,
    val strokeWidth: Float = 1f,
    val cap: StrokeCap = StrokeCap.Butt,
    val join: StrokeJoin = StrokeJoin.Miter,
    val dash: List<Double>? = null,
    val fillOpacity: Float = 1f,
    val strokeOpacity: Float = 1f,
    val evenOdd: Boolean = false,
)

/** Turns parsed SVG into the drawing tree. Done once per decoration and accent colour, then reused every frame. */
internal class DecoBuilder(private val accent: Long, private val table: AnimTable) {
    private var defs: Map<String, SvgElement> = emptyMap()

    fun layer(markup: String): RNode {
        val roots = SvgParser.parse(markup)
        val ids = HashMap<String, SvgElement>()
        fun collect(e: SvgElement) { e.id?.let { ids[it] = e }; e.children.forEach(::collect) }
        roots.forEach(::collect)
        defs = ids
        val kids = roots.mapNotNull { node(it, Style()) }
        return RNode(Affine.Identity, null, 1f, null, 0.0, 0.0, 0f, null, kids, null, unionBounds(kids), kids.sumOf { it.shapeCount })
    }

    private fun node(e: SvgElement, parent: Style): RNode? {
        when (e.tag) {
            "defs", "linearGradient", "radialGradient", "filter", "clipPath", "stop", "feGaussianBlur" -> return null
        }
        val style = inherit(parent, e)
        val transform = SvgValues.transform(e.attrs["transform"])
        val opacity = e.attrs["opacity"]?.toFloatOrNull() ?: 1f
        val anim = table.resolve(e.classes)
        val vars = SvgValues.style(e.attrs["style"])
        val dur = SvgValues.seconds(vars["--t"], 6.0)
        val delay = SvgValues.seconds(vars["--d"], 0.0)
        val blur = e.attrs["filter"]?.let(::blurOf) ?: 0f
        val clip = e.attrs["clip-path"]?.let(::clipOf)

        return if (e.tag == "g") {
            val kids = e.children.mapNotNull { node(it, style) }
            RNode(transform, matrixOf(transform), opacity, anim, dur, delay, blur, clip, kids, null, unionBounds(kids), kids.sumOf { it.shapeCount })
        } else {
            val path = pathOf(e) ?: return null
            val b = path.getBounds()
            val shape = RShape(
                path = path,
                fill = brush(style.fill, b),
                fillAlpha = style.fillOpacity,
                stroke = brush(style.stroke, b),
                strokeAlpha = style.strokeOpacity,
                strokeWidth = style.strokeWidth,
                cap = style.cap,
                join = style.join,
                dash = style.dash?.map { it.toFloat() }?.toFloatArray(),
            )
            RNode(transform, matrixOf(transform), opacity, anim, dur, delay, blur, clip, emptyList(), shape, b, 1)
        }
    }

    private fun inherit(p: Style, e: SvgElement): Style {
        val css = SvgValues.style(e.attrs["style"])
        fun attr(name: String): String? = css[name] ?: e.attrs[name]
        var s = p
        attr("fill")?.let { v -> SvgValues.paint(v, accent)?.let { s = s.copy(fill = it) } }
        attr("stroke")?.let { v -> SvgValues.paint(v, accent)?.let { s = s.copy(stroke = it) } }
        attr("stroke-width")?.toFloatOrNull()?.let { s = s.copy(strokeWidth = it) }
        attr("stroke-linecap")?.let { s = s.copy(cap = when (it) { "round" -> StrokeCap.Round; "square" -> StrokeCap.Square; else -> StrokeCap.Butt }) }
        attr("stroke-linejoin")?.let { s = s.copy(join = when (it) { "round" -> StrokeJoin.Round; "bevel" -> StrokeJoin.Bevel; else -> StrokeJoin.Miter }) }
        attr("stroke-dasharray")?.let { v -> s = s.copy(dash = if (v == "none") null else SvgValues.numbers(v).takeIf { it.size >= 2 }) }
        attr("fill-opacity")?.toFloatOrNull()?.let { s = s.copy(fillOpacity = it) }
        attr("stroke-opacity")?.toFloatOrNull()?.let { s = s.copy(strokeOpacity = it) }
        attr("fill-rule")?.let { s = s.copy(evenOdd = it == "evenodd") }
        return s
    }

    private fun matrixOf(a: Affine): Matrix? = if (a.isIdentity) null else a.toMatrix()

    private fun pathOf(e: SvgElement): Path? {
        fun n(k: String, def: Double = 0.0) = e.attrs[k]?.toDoubleOrNull() ?: def
        val evenOdd = (e.attrs["fill-rule"] ?: SvgValues.style(e.attrs["style"])["fill-rule"]) == "evenodd"
        val path = when (e.tag) {
            "path" -> PathParser().parsePathString(e.attrs["d"] ?: return null).toPath()
            "circle" -> Path().apply { val r = n("r").toFloat(); addOval(Rect(n("cx").toFloat() - r, n("cy").toFloat() - r, n("cx").toFloat() + r, n("cy").toFloat() + r)) }
            "ellipse" -> Path().apply {
                val rx = n("rx").toFloat(); val ry = n("ry").toFloat()
                addOval(Rect(n("cx").toFloat() - rx, n("cy").toFloat() - ry, n("cx").toFloat() + rx, n("cy").toFloat() + ry))
            }
            "rect" -> Path().apply {
                val x = n("x").toFloat(); val y = n("y").toFloat(); val w = n("width").toFloat(); val h = n("height").toFloat()
                val rx = e.attrs["rx"]?.toFloatOrNull() ?: e.attrs["ry"]?.toFloatOrNull() ?: 0f
                val ry = e.attrs["ry"]?.toFloatOrNull() ?: rx
                if (rx > 0f || ry > 0f) addRoundRect(RoundRect(Rect(x, y, x + w, y + h), CornerRadius(rx, ry))) else addRect(Rect(x, y, x + w, y + h))
            }
            "line" -> Path().apply { moveTo(n("x1").toFloat(), n("y1").toFloat()); lineTo(n("x2").toFloat(), n("y2").toFloat()) }
            else -> return null
        }
        if (evenOdd) path.fillType = PathFillType.EvenOdd
        return path
    }

    private fun refId(v: String): String? = if (v.startsWith("url(")) v.substringAfter("#").substringBefore(")").trim() else null

    private fun blurOf(v: String): Float {
        val filter = defs[refId(v) ?: return 0f] ?: return 0f
        val blur = filter.children.firstOrNull { it.tag == "feGaussianBlur" } ?: return 0f
        return blur.attrs["stdDeviation"]?.toFloatOrNull() ?: 0f
    }

    private fun clipOf(v: String): Path? {
        val clip = defs[refId(v) ?: return null] ?: return null
        val out = Path()
        for (child in clip.children) {
            val p = pathOf(child) ?: continue
            val t = SvgValues.transform(child.attrs["transform"])
            if (!t.isIdentity) p.transform(t.toMatrix())
            out.addPath(p)
        }
        return out
    }

    private fun brush(paint: SvgPaint, b: Rect): Brush? = when (paint) {
        SvgPaint.None -> null
        is SvgPaint.Solid -> SolidColor(Color(paint.argb))
        is SvgPaint.Ref -> gradient(defs[paint.id], b)
    }

    private fun stops(el: SvgElement): List<Pair<Float, Color>> {
        var last = 0f
        return el.children.filter { it.tag == "stop" }.map { s ->
            val raw = s.attrs["offset"] ?: "0"
            val off = (if (raw.endsWith("%")) raw.removeSuffix("%").toFloat() / 100f else raw.toFloat()).coerceIn(0f, 1f).coerceAtLeast(last)
            last = off
            val argb = SvgValues.color(s.attrs["stop-color"] ?: "#000000", accent) ?: 0xFF000000
            val so = s.attrs["stop-opacity"]?.toFloatOrNull() ?: 1f
            off to Color(argb).let { it.copy(alpha = it.alpha * so) }
        }
    }

    private fun gradient(el: SvgElement?, b: Rect): Brush? {
        el ?: return null
        val st = stops(el)
        if (st.isEmpty()) return null
        if (st.size == 1 || b.width <= 0f && b.height <= 0f) return SolidColor(st.first().second)
        val userSpace = el.attrs["gradientUnits"] == "userSpaceOnUse"
        fun fx(v: Double) = if (userSpace) v.toFloat() else b.left + v.toFloat() * b.width
        fun fy(v: Double) = if (userSpace) v.toFloat() else b.top + v.toFloat() * b.height
        fun num(k: String, d: Double) = el.attrs[k]?.toDoubleOrNull() ?: d
        val arr = st.toTypedArray()
        return when (el.tag) {
            "linearGradient" -> Brush.linearGradient(
                *arr,
                start = Offset(fx(num("x1", 0.0)), fy(num("y1", 0.0))),
                end = Offset(fx(num("x2", 1.0)), fy(num("y2", 0.0))),
            )
            else -> {
                val r = num("r", 0.5).toFloat()
                val radius = if (userSpace) r else r * sqrt(max(b.width, 0.0001f) * max(b.height, 0.0001f))
                Brush.radialGradient(*arr, center = Offset(fx(num("cx", 0.5)), fy(num("cy", 0.5))), radius = max(radius, 0.01f))
            }
        }
    }

    /** The box around [kids], each mapped through its own transform. */
    private fun unionBounds(kids: List<RNode>): Rect {
        var l = Float.POSITIVE_INFINITY; var t = Float.POSITIVE_INFINITY; var r = Float.NEGATIVE_INFINITY; var b = Float.NEGATIVE_INFINITY
        for (k in kids) {
            val kb = k.bounds
            if (kb.right < kb.left) continue
            val m = k.transform
            for ((x, y) in listOf(kb.left to kb.top, kb.right to kb.top, kb.left to kb.bottom, kb.right to kb.bottom)) {
                val px = m.mapX(x.toDouble(), y.toDouble()).toFloat()
                val py = m.mapY(x.toDouble(), y.toDouble()).toFloat()
                l = min(l, px); t = min(t, py); r = max(r, px); b = max(b, py)
            }
        }
        return if (l > r) Rect(0f, 0f, 0f, 0f) else Rect(l, t, r, b)
    }
}

/** Compose matrices are column-major 4x4; an SVG affine only fills the 2D corner. */
internal fun Affine.toMatrix(): Matrix = Matrix(
    floatArrayOf(
        a.toFloat(), b.toFloat(), 0f, 0f,
        c.toFloat(), d.toFloat(), 0f, 0f,
        0f, 0f, 1f, 0f,
        e.toFloat(), f.toFloat(), 0f, 1f,
    )
)
