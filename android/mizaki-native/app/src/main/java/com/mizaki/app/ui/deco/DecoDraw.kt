package com.mizaki.app.ui.deco

import android.graphics.BlurMaskFilter
import android.os.Build
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Matrix
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.PaintingStyle
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.withTransform
import com.mizaki.app.design.deco.Affine
import com.mizaki.app.design.deco.TransformBox

/** What a frame needs to know: how far the animation clock has run, and whether to move at all. */
internal class DecoFrame(val seconds: Double, val animate: Boolean)

private val blurSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P

/** Draws one layer. The art is 100 by 100 units; this scales the canvas so one unit is size/100 pixels. */
internal fun DrawScope.drawDecoLayer(root: RNode, frame: DecoFrame) {
    scale(size.width / 100f, size.width / 100f, pivot = Offset.Zero) { drawNode(root, frame, 1f, 0f) }
}

private fun DrawScope.drawNode(n: RNode, frame: DecoFrame, alphaIn: Float, blurIn: Float) {
    val a = n.anim
    val value = if (a != null && frame.animate) a.at(frame.seconds, n.durSec, n.delaySec, n.opacity.toDouble()) else null
    // An animated opacity replaces the element's own; a class that is not running keeps the stylesheet's resting opacity.
    val opacity = when {
        value != null -> value.opacity?.toFloat() ?: n.opacity
        a?.restOpacity != null -> a.restOpacity!!.toFloat()
        else -> n.opacity
    }
    if (opacity <= 0.001f) return
    val blur = if (n.blurSigma > 0f) n.blurSigma else blurIn
    if (blur > 0f && !blurSupported) return

    val matrix = matrixFor(n, value)
    val body: DrawScope.() -> Unit = {
        val clip = n.clip
        val inner: DrawScope.() -> Unit = {
            val shape = n.shape
            if (shape != null) {
                drawShape(shape, alphaIn * opacity, blur)
            } else if (opacity < 0.999f && n.shapeCount > 1) {
                // A faded group fades as one picture, so overlapping children do not show through each other.
                val paint = Paint().apply { alpha = opacity * alphaIn }
                drawContext.canvas.saveLayer(Rect(-1000f, -1000f, 1000f, 1000f), paint)
                n.children.forEach { drawNode(it, frame, 1f, blur) }
                drawContext.canvas.restore()
            } else {
                val passed = alphaIn * opacity
                n.children.forEach { drawNode(it, frame, passed, blur) }
            }
        }
        if (clip != null) clipPath(clip) { inner() } else inner()
    }
    if (matrix == null) body() else withTransform({ transform(matrix) }, body)
}

/** The node's own transform, with the animation turning about its pivot (CSS transform-origin). Null means "no transform". */
private fun matrixFor(n: RNode, v: com.mizaki.app.design.deco.AnimValue?): Matrix? {
    val a = n.anim
    if (v == null || a == null || !a.hasTransform) return n.baseMatrix
    val pivotX: Double
    val pivotY: Double
    when (a.box) {
        TransformBox.View -> { pivotX = a.ox; pivotY = a.oy }
        TransformBox.Fill -> { pivotX = n.bounds.left + a.ox * n.bounds.width; pivotY = n.bounds.top + a.oy * n.bounds.height }
        TransformBox.None -> { pivotX = 0.0; pivotY = 0.0 }
    }
    // CSS order: translate to the origin, apply translate, rotate and scale as written, move back.
    val turn = Affine.translate(pivotX, pivotY) *
        Affine.translate(v.tx, v.ty) * Affine.rotate(v.rotDeg) * Affine.scale(v.sx, v.sy) *
        Affine.translate(-pivotX, -pivotY)
    return (n.transform * turn).toMatrix()
}

private fun DrawScope.drawShape(s: RShape, alpha: Float, blur: Float) {
    if (blur > 0f) { drawBlurred(s, alpha, blur); return }
    s.fill?.let { drawPath(s.path, it, alpha = alpha * s.fillAlpha) }
    s.stroke?.let {
        drawPath(
            s.path, it, alpha = alpha * s.strokeAlpha,
            style = Stroke(width = s.strokeWidth, cap = s.cap, join = s.join, pathEffect = s.dash?.let { d -> PathEffect.dashPathEffect(d, 0f) }),
        )
    }
}

/** Glows: the art blurs a copy of the shape. A mask filter does that cheaply on the GPU from Android 9. */
private fun DrawScope.drawBlurred(s: RShape, alpha: Float, sigma: Float) {
    val radius = sigma * 1.732f
    drawIntoCanvas { canvas ->
        fun paint(style: PaintingStyle): Paint = Paint().also {
            it.style = style
            it.asFrameworkPaint().maskFilter = BlurMaskFilter(radius.coerceAtLeast(0.1f), BlurMaskFilter.Blur.NORMAL)
        }
        s.fill?.let { brush ->
            val p = paint(PaintingStyle.Fill)
            brush.applyTo(size, p, alpha * s.fillAlpha)
            canvas.drawPath(s.path, p)
        }
        s.stroke?.let { brush ->
            val p = paint(PaintingStyle.Stroke)
            p.strokeWidth = s.strokeWidth; p.strokeCap = s.cap; p.strokeJoin = s.join
            brush.applyTo(size, p, alpha * s.strokeAlpha)
            canvas.drawPath(s.path, p)
        }
    }
}
