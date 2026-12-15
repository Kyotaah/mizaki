package com.mizaki.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mizaki.app.design.GlyphData

/** Parsed SVG paths are immutable for our use, so cache them by string. */
internal object PathCache {
    private val cache = HashMap<String, Path>()
    fun get(d: String): Path = synchronized(cache) { cache.getOrPut(d) { PathParser().parsePathString(d).toPath() } }
}

/** Line icons on a 24 by 24 grid, 1.8 stroke, round caps. Custom drawn, no icon font and no emoji. */
enum class IconKind(val paths: List<String>) {
    Home(listOf("M4 10.5L12 4l8 6.5V19.5h-5.5V14h-5v5.5H4z")),
    User(listOf("M12 3.8a4.2 4.2 0 1 0 0 8.4 4.2 4.2 0 0 0 0-8.4z", "M4.5 20.2a7.5 7.5 0 0 1 15 0")),
    Trophy(listOf(
        "M7.5 3.8h9v6.2a4.5 4.5 0 0 1-9 0V3.8z", "M7.5 5.6H5a.7.7 0 0 0-.7.7c0 2.5 1.5 4.2 3.6 4.7",
        "M16.5 5.6H19a.7.7 0 0 1 .7.7c0 2.5-1.5 4.2-3.6 4.7", "M12 14.5v3.3",
        "M8.6 20.4v-1.6c0-.5.4-1 1-1h4.8c.6 0 1 .5 1 1v1.6H8.6z",
    )),
    Sliders(listOf(
        "M4 7h7.5M16.5 7H20M4 12h2.5M11.5 12H20M4 17h7M16 17h4",
        "M14 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z", "M9 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
        "M13.5 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
    )),
    Info(listOf("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 11v5.2", "M12 7.8v.1")),
    Check(listOf("M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M8.2 12.3l2.7 2.7 5-5.4")),
    Alert(listOf("M12 4L3.6 19h16.8L12 4z", "M12 10v4M12 16.8v.1")),
    Eye(listOf("M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z")),
    EyeOff(listOf("M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z", "M12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z", "M4 4l16 16")),
    Search(listOf("M10.8 4a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6z", "M16 16l4.5 4.5")),
    Chevron(listOf("M9.5 5.5L16 12l-6.5 6.5")),
    Lock(listOf("M7 11V8a5 5 0 0 1 10 0v3", "M5.5 11h13v9h-13z")),
    Palette(listOf("M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.5-1.8-.4-1.2.3-2.2 1.5-2.2H17a4 4 0 0 0 4-4c0-5-4-10-9-10z", "M7.6 11.5v.1M10 7.6v.1M14.2 7.6v.1")),
    Accessibility(listOf("M12 3.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z", "M4.5 8.4l7.5 1.2 7.5-1.2", "M12 9.6v4.4M12 14l-3 6M12 14l3 6")),
    Device(listOf("M7 3h10a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 17 21H7a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 7 3z", "M10.5 18h3")),
    Back(listOf("M14.5 5.5L8 12l6.5 6.5")),
    Close(listOf("M6 6l12 12M18 6L6 18")),
    Bell(listOf("M6 9.5a6 6 0 0 1 12 0c0 5.5 2 6.5 2 6.5H4s2-1 2-6.5z", "M10 19.5a2 2 0 0 0 4 0")),
    Users(listOf("M9.5 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z", "M3 19.5a6.5 6.5 0 0 1 13 0", "M16 4.4a3.5 3.5 0 0 1 0 6.2", "M18.5 13.6a6.5 6.5 0 0 1 2.5 5.9")),
    UserPlus(listOf("M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M3 20a7 7 0 0 1 14 0", "M19 8v6M16 11h6")),
    Image(listOf("M4.5 5h15a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", "M8.5 9.2a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z", "M3.5 17l5-5 4 4 3-3 5 5")),
    Out(listOf("M9 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5H9", "M15 8l4 4-4 4M19 12H9.5")),
    Chat(listOf("M5 5.5h14a1 1 0 0 1 1 1V15a1 1 0 0 1-1 1h-6.8L8 19.5V16H5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1z")),
    Plus(listOf("M12 5v14M5 12h14")),
    Hash(listOf("M9.5 4L8 20M16 4l-1.5 16M5 9h15M4 15h15")),
    Send(listOf("M12 19V5M5.5 11.5L12 5l6.5 6.5")),
    Reply(listOf("M9.5 6L4.5 11l5 5", "M4.5 11H14a5.5 5.5 0 0 1 5.5 5.5V19")),
}

@Composable
fun MizIcon(kind: IconKind, tint: Color, modifier: Modifier = Modifier, size: Dp = 24.dp, description: String? = null) {
    val a11y = if (description != null) Modifier.semantics { contentDescription = description } else Modifier
    Canvas(modifier.size(size).then(a11y)) {
        val s = this.size.width / 24f
        scale(s, s, Offset.Zero) {
            val stroke = Stroke(width = 1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)
            kind.paths.forEach { drawPath(PathCache.get(it), tint, style = stroke) }
        }
    }
}

/** An achievement glyph from the website's set: a soft fill under a round outline (see Glyph.tsx). */
@Composable
fun MizGlyph(name: String, tint: Color, modifier: Modifier = Modifier, size: Dp = 28.dp) {
    val def = GlyphData.glyphs[name] ?: GlyphData.glyphs.getValue("medal")
    Canvas(modifier.size(size)) {
        val s = this.size.width / 24f
        scale(s, s, Offset.Zero) {
            val line = Stroke(width = 1.7f, cap = StrokeCap.Round, join = StrokeJoin.Round)
            for (part in def.parts) {
                val path = PathCache.get(part.d)
                if (part.dot) {
                    drawPath(path, tint)
                } else {
                    if (part.fill) drawPath(path, tint.copy(alpha = tint.alpha * 0.2f))
                    drawPath(path, tint, style = line)
                }
            }
        }
    }
}
