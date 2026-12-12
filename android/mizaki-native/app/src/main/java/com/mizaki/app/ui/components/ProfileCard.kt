package com.mizaki.app.ui.components

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.layout
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.mizaki.app.core.data.Profile
import com.mizaki.app.design.ProfileAppearance
import com.mizaki.app.design.Radii
import com.mizaki.app.design.hexToArgb
import com.mizaki.app.design.deco.SvgValues
import com.mizaki.app.ui.deco.DecoratedAvatar
import com.mizaki.app.ui.deco.LocalDecorations
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType

/**
 * The profile card from the website (.profile-preview-card): a 128dp cover, an 88dp avatar that overlaps
 * it, then name, handle, bio and chips. Honours the saved profile colours, effect, layout and radius.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileCard(
    profile: Profile,
    modifier: Modifier = Modifier,
    avatar: @Composable (size: androidx.compose.ui.unit.Dp) -> Unit = { s -> MizAvatar(profile.displayName.ifBlank { "M" }, profile.avatarUrl, size = s, profile = true) },
) {
    val c = Miz.colors
    val a = profile.appearance
    val custom = a.colorsEnabled
    val bg = if (custom) Color(hexToArgb(a.background)) else c.panel
    val grad = if (custom) Color(hexToArgb(a.gradient)) else c.panel2
    val accent = if (custom) Color(hexToArgb(a.accent)) else c.accent
    val (textPrimary, textMuted) = if (custom) {
        val (p, m) = ProfileAppearance.textColors(a.background, a.gradient)
        Color(p) to Color(m)
    } else c.label to c.soft
    val shape = RoundedCornerShape(if (a.radius > 0) a.radius.dp else Radii.XL.dp)
    val reduced = LocalReducedMotion.current
    // The worn decoration tints the whole card (profileTone on the website) and, if it moves, makes the aura breathe.
    val deco = LocalDecorations.current?.get(profile.decorationId)
    val tone = deco?.let { Color(if (it.tone == "accent") c.accentArgb else SvgValues.color(it.tone, c.accentArgb) ?: c.accentArgb) }
    val decorationLive = deco?.animated == true
    val bodyPadH = if (a.layout == "wide") 22.dp else 20.dp
    val bodyTop = if (a.layout == "compact") 10.dp else 12.dp
    val bodyBottom = if (a.layout == "compact") 12.dp else 18.dp

    Column(
        modifier.fillMaxWidth()
            .clip(shape)
            .drawBehind {
                drawRect(cssLinear(listOf(bg, grad), 145f, size))
            }
            .drawWithContent {
                drawContent()
                // inset ring: 1px of the profile accent at 24%, or the decoration tone at 36%
                val ring = (tone ?: accent).copy(alpha = if (tone != null) 0.36f else 0.24f)
                drawRoundRect(ring, cornerRadius = androidx.compose.ui.geometry.CornerRadius(a.radius.dp.toPx()), style = Stroke(1.dp.toPx()))
            },
    ) {
        // Cover
        Box(Modifier.fillMaxWidth().height(128.dp).drawBehind {
            drawRect(cssLinear(listOf(bg.copy(alpha = 0.76f), grad.copy(alpha = 0.70f)), 140f, size))
        }) {
            if (!profile.bannerUrl.isNullOrBlank()) {
                AsyncImage(model = profile.bannerUrl, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
            }
            CoverEffect(a.effect, accent, grad, reduced)
            if (tone != null) ProfileAura(tone, decorationLive && !reduced)
        }
        // Avatar overlaps the cover by 42dp, ringed in the card colour
        // .profile-avatar: 88dp, a 5dp ring in the card colour outside it, art around that.
        Box(Modifier.padding(horizontal = 20.dp).negativeTopMargin(42.dp)) {
            DecoratedAvatar(
                profile.decorationId, 88.dp,
                Modifier.drawBehind { drawCircle(bg, radius = size.width / 2f + 5.dp.toPx()) },
            ) {
                Box(Modifier.fillMaxSize().clip(CircleShape)) { avatar(88.dp) }
            }
        }
        Column(
            Modifier.padding(start = bodyPadH, end = bodyPadH, top = bodyTop, bottom = bodyBottom),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                profile.displayName.ifBlank { profile.username },
                style = MizType.title2.copy(fontSize = 26.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.022).em),
                color = textPrimary, maxLines = 1,
            )
            Text("@${profile.username}", style = MizType.sub, color = textPrimary.copy(alpha = 0.88f))
            Text(
                profile.bio.ifBlank { "No bio yet." },
                style = MizType.body, color = textMuted, modifier = Modifier.padding(top = 8.dp),
            )
            FlowRow(
                Modifier.padding(top = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(if (a.layout == "compact") 5.dp else 8.dp),
                verticalArrangement = Arrangement.spacedBy(if (a.layout == "compact") 5.dp else 8.dp),
            ) {
                MizPill("MIZAKI player", c.fill, c.soft, leading = { MizIcon(IconKind.Check, c.soft, size = 14.dp) })
                if (profile.robloxVerified) {
                    MizPill("Roblox verified", c.green.copy(alpha = 0.16f), c.green, leading = { MizIcon(IconKind.Check, c.green, size = 14.dp) })
                }
            }
        }
    }
}

/** The aurora, sparkle and grid cover effects (settings.css .profile-studio-preview[data-profile-effect]). */
@Composable
private fun CoverEffect(effect: String, accent: Color, gradient: Color, reduced: Boolean) {
    if (effect == "none") return
    val t = rememberInfiniteTransition(label = "cover")
    val drift by t.animateFloat(
        0f, 1f,
        infiniteRepeatable(tween(if (reduced) 1 else 8000), RepeatMode.Reverse), label = "drift",
    )
    val phase = if (reduced) 0.5f else drift
    Canvas(Modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height
        when (effect) {
            "aurora" -> {
                val dx = (phase - 0.5f) * w * 0.2f
                glowEllipse(w * 0.15f + dx, h * 1.1f, w * 0.6f, h * 1.3f, accent.copy(alpha = 0.88f * 0.76f))
                glowEllipse(w * 0.9f - dx, 0f, w * 0.6f, h * 1.2f, gradient.copy(alpha = 0.84f * 0.76f))
                drawRect(
                    Brush.linearGradient(
                        listOf(Color.Transparent, accent.copy(alpha = 0.36f * 0.76f), Color.Transparent),
                        start = Offset(w * (0.2f + (phase - 0.5f) * 0.4f), 0f), end = Offset(w * (0.8f + (phase - 0.5f) * 0.4f), h),
                    ),
                )
            }
            "sparkle" -> {
                val warm = Color.White.copy(alpha = 0.42f)
                val tint = Color(
                    red = accent.red * 0.85f + 0.15f, green = accent.green * 0.85f + 0.15f, blue = accent.blue * 0.85f + 0.15f,
                ).copy(alpha = 0.42f)
                val shift = if (reduced) 0f else phase * 34.dp.toPx()
                var x = 3.dp.toPx() - 34.dp.toPx() + shift % 34.dp.toPx()
                while (x < w) {
                    var y = 4.dp.toPx()
                    while (y < h) { drawCircle(warm, 1.dp.toPx(), Offset(x, y)); y += 34.dp.toPx() }
                    x += 34.dp.toPx()
                }
                x = 18.dp.toPx()
                while (x < w) {
                    var y = 21.dp.toPx()
                    while (y < h) { drawCircle(tint, 1.dp.toPx(), Offset(x, y)); y += 53.dp.toPx() }
                    x += 53.dp.toPx()
                }
            }
            "grid" -> {
                val line = accent.copy(alpha = 0.34f * 0.5f)
                val step = 22.dp.toPx()
                var x = 0f
                while (x < w) { drawLine(line, Offset(x, 0f), Offset(x, h), 1.dp.toPx()); x += step }
                var y = 0f
                while (y < h) { drawLine(line, Offset(0f, y), Offset(w, y), 1.dp.toPx()); y += step }
            }
        }
    }
}

private fun DrawScope.glowEllipse(cx: Float, cy: Float, rx: Float, ry: Float, color: Color) {
    withTransform({
        translate(cx, cy)
        scale(1f, ry / rx, Offset.Zero)
    }) {
        drawCircle(Brush.radialGradient(listOf(color, Color.Transparent), center = Offset.Zero, radius = rx * 0.72f), radius = rx * 0.72f, center = Offset.Zero)
    }
}

/** A glow in the decoration's colour with a few four-point glints (ProfileAura.tsx). */
@Composable
fun ProfileAura(tone: Color, live: Boolean) {
    val t = rememberInfiniteTransition(label = "aura")
    val breathe by t.animateFloat(0.72f, 1f, infiniteRepeatable(tween(2600), RepeatMode.Reverse), label = "breathe")
    val twinkle by t.animateFloat(0f, 1f, infiniteRepeatable(tween(1700), RepeatMode.Reverse), label = "twinkle")
    val glowAlpha = if (live) breathe else 1f
    Canvas(Modifier.fillMaxSize().semantics { contentDescription = "" }) {
        val w = size.width
        val h = size.height
        glowEllipse(w * 0.16f, h * 1.12f, w * 0.62f, h * 1.5f, tone.copy(alpha = 0.78f * glowAlpha))
        glowEllipse(w * 1.0f, 0f, w * 0.54f, h * 1.1f, tone.copy(alpha = 0.42f * glowAlpha))
        val spots = listOf(
            Triple(56f, 24f, 8f), Triple(71f, 64f, 5f), Triple(83f, 22f, 10f), Triple(92f, 68f, 6f),
            Triple(45f, 70f, 4.5f), Triple(65f, 42f, 4f), Triple(32f, 26f, 5.5f),
        )
        spots.forEachIndexed { i, (px, py, r) ->
            val local = if (live) ((twinkle + i * 0.2f) % 1f).let { if (it > 0.5f) 1f - it else it } * 2f else 1f
            val scale = 0.45f + 0.55f * local
            val alpha = if (live) 0.3f + 0.7f * local else 0.6f
            val center = Offset(w * px / 100f, h * py / 100f)
            val len = r.dp.toPx() * 1.8f * scale
            // four-point star: two thin diamonds
            drawStar(center, len, Color.White.copy(alpha = alpha))
            drawStar(center, len * 0.4f, Color.White.copy(alpha = alpha * 0.9f), rotate = true)
        }
    }
}

private fun DrawScope.drawStar(center: Offset, r: Float, color: Color, rotate: Boolean = false) {
    val path = androidx.compose.ui.graphics.Path().apply {
        val k = r * 0.22f
        moveTo(center.x, center.y - r)
        quadraticTo(center.x + k, center.y - k, center.x + r, center.y)
        quadraticTo(center.x + k, center.y + k, center.x, center.y + r)
        quadraticTo(center.x - k, center.y + k, center.x - r, center.y)
        quadraticTo(center.x - k, center.y - k, center.x, center.y - r)
        close()
    }
    if (rotate) withTransform({ rotate(45f, center) }) { drawPath(path, color) } else drawPath(path, color)
}

/** CSS negative margin-top: the child is placed higher and takes that much less room. */
private fun Modifier.negativeTopMargin(amount: androidx.compose.ui.unit.Dp): Modifier = this.layout { measurable, constraints ->
    val px = amount.roundToPx()
    val p = measurable.measure(constraints)
    layout(p.width, (p.height - px).coerceAtLeast(0)) { p.place(0, -px) }
}
