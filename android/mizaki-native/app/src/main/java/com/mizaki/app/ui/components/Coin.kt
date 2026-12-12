package com.mizaki.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The Rozaki coin from RozakiCoin in decorations/index.tsx: gold with a four-point sparkle struck in. */
@Composable
fun RozakiCoin(modifier: Modifier = Modifier, size: Dp = 18.dp) {
    Canvas(modifier.size(size)) {
        val s = this.size.width / 24f
        scale(s, s, Offset.Zero) {
            val gradient = Brush.linearGradient(
                0f to Color(0xFFFFEAA8), 0.55f to Color(0xFFF6BB30), 1f to Color(0xFFD58A10),
                start = Offset(2.4f, 0f), end = Offset(21.6f, 24f),
            )
            drawCircle(gradient, radius = 10.6f, center = Offset(12f, 12f))
            drawCircle(Color(0xFFB9770E), radius = 10.6f, center = Offset(12f, 12f), style = Stroke(1f))
            drawCircle(Color(0xFFFFF3C4).copy(alpha = 0.8f), radius = 8f, center = Offset(12f, 12f), style = Stroke(0.9f))
            translate(12f, 12f) {
                drawPath(PathCache.get(star4Path(5.4f)), Color(0xFFA8660A))
                drawPath(PathCache.get(star4Path(2.6f)), Color(0xFFFFE9A0))
            }
            drawPath(PathCache.get("M6.3 8.2A7 7 0 0 1 10 5.3"), Color.White.copy(alpha = 0.85f), style = Stroke(0.9f, cap = StrokeCap.Round))
        }
    }
}

/** Same shape as star4() in decorations/geometry.ts. */
internal fun star4Path(s: Float): String {
    val k = Math.round(s * 0.16f * 100f) / 100f
    return "M0 ${-s}Q$k ${-k} $s 0Q$k $k 0 ${s}Q${-k} $k ${-s} 0Q${-k} ${-k} 0 ${-s}Z"
}
