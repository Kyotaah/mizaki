package com.mizaki.app.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import androidx.compose.material3.minimumInteractiveComponentSize
import coil.compose.AsyncImage
import com.mizaki.app.design.Radii
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizMotion
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.mizClickable
import com.mizaki.app.ui.theme.pressScale
import kotlin.math.cos
import kotlin.math.sin

/** CSS `linear-gradient(<angle>deg, ...)` for a box of the given size. */
fun cssLinear(colors: List<Color>, angleDeg: Float, size: Size): Brush {
    val rad = Math.toRadians(angleDeg.toDouble())
    val dx = sin(rad).toFloat()
    val dy = -cos(rad).toFloat()
    val len = kotlin.math.abs(size.width * dx) + kotlin.math.abs(size.height * dy)
    val cx = size.width / 2f
    val cy = size.height / 2f
    return Brush.linearGradient(
        colors,
        start = Offset(cx - dx * len / 2f, cy - dy * len / 2f),
        end = Offset(cx + dx * len / 2f, cy + dy * len / 2f),
    )
}

/** The website's card surface: panel colour, a hairline highlight along the top, a faint shadow in light themes. */
@Composable
fun Modifier.panelSurface(shape: Shape = RoundedCornerShape(Radii.LG.dp), color: Color? = null): Modifier {
    val c = Miz.colors
    return this
        .then(if (c.isLight) Modifier.shadow(1.dp, shape, clip = false, ambientColor = Color.Black.copy(alpha = 0.04f), spotColor = Color.Black.copy(alpha = 0.04f)) else Modifier)
        .clip(shape)
        .background(color ?: c.panel)
        .drawWithContent {
            drawContent()
            val y = 0.25.dp.toPx()
            drawLine(c.highlight, Offset(0f, y), Offset(size.width, y), strokeWidth = 0.5.dp.toPx())
        }
}

@Composable
fun MizCard(
    modifier: Modifier = Modifier,
    padding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        modifier.fillMaxWidth().panelSurface().padding(padding),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        content = content,
    )
}

/** A grouped list (iOS Settings style): rows separated by hairlines inside one rounded panel. */
@Composable
fun MizGroup(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().panelSurface(), content = content)
}

@Composable
fun GroupTitle(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MizType.groupTitle, color = Miz.colors.muted, modifier = modifier.padding(start = 20.dp, bottom = 8.dp))
}

@Composable
fun GroupFooter(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MizType.foot, color = Miz.colors.muted, modifier = modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp))
}

/** The website's .row. Pass a [tile] for the coloured icon square; the divider then starts after it. */
@Composable
fun MizRow(
    title: String,
    modifier: Modifier = Modifier,
    sub: String? = null,
    value: String? = null,
    tile: (@Composable () -> Unit)? = null,
    divider: Boolean = true,
    danger: Boolean = false,
    chevron: Boolean = false,
    onClick: (() -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    val c = Miz.colors
    val source = remember { MutableInteractionSource() }
    val pressed by source.collectIsPressedAsState()
    val inset = if (tile != null) 60.dp else 16.dp
    Row(
        modifier
            .fillMaxWidth()
            .background(if (pressed && onClick != null) c.fill else Color.Transparent)
            .drawBehind {
                if (divider) {
                    val y = 0.25.dp.toPx()
                    drawLine(c.line, Offset(inset.toPx(), y), Offset(size.width, y), strokeWidth = 0.5.dp.toPx())
                }
            }
            .then(if (onClick != null) Modifier.mizClickable(source, role = Role.Button, onClick = onClick) else Modifier)
            .heightIn(min = 52.dp)
            .padding(horizontal = 16.dp, vertical = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        tile?.invoke()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = MizType.rowTitle, color = if (danger) c.red else c.label)
            if (sub != null) Text(sub, style = MizType.rowSub, color = c.muted)
        }
        if (value != null) Text(value, style = MizType.sub, color = c.muted)
        trailing?.invoke()
        if (chevron) MizIcon(IconKind.Chevron, c.faint, size = 18.dp)
    }
}

/** Settings-style coloured square (.tile). 30dp by default; 40 and 56 for larger ones. */
@Composable
fun MizTile(color: Color, modifier: Modifier = Modifier, size: Dp = 30.dp, content: @Composable () -> Unit) {
    val corner = when {
        size >= 56.dp -> 15.dp
        size >= 40.dp -> 11.dp
        else -> 8.dp
    }
    val shape = RoundedCornerShape(corner)
    Box(
        modifier
            .size(size)
            .clip(shape)
            .drawBehind {
                drawRect(Brush.verticalGradient(listOf(lerpWhite(color, 0.22f), color)))
                drawRoundRect(Color.White.copy(alpha = 0.18f), cornerRadius = androidx.compose.ui.geometry.CornerRadius(corner.toPx()), style = Stroke(0.5.dp.toPx()))
            },
        contentAlignment = Alignment.Center,
    ) { content() }
}

private fun lerpWhite(c: Color, t: Float) = Color(
    red = c.red + (1f - c.red) * t, green = c.green + (1f - c.green) * t, blue = c.blue + (1f - c.blue) * t, alpha = c.alpha,
)

enum class BannerKind { Info, Error, Success }

@Composable
fun MizBanner(text: String, modifier: Modifier = Modifier, title: String? = null, kind: BannerKind = BannerKind.Info) {
    val c = Miz.colors
    val (bg, tint, icon) = when (kind) {
        BannerKind.Info -> Triple(c.tintSoft, c.tintText, IconKind.Info)
        BannerKind.Error -> Triple(c.red.copy(alpha = 0.16f), c.red, IconKind.Alert)
        BannerKind.Success -> Triple(c.green.copy(alpha = 0.16f), c.green, IconKind.Check)
    }
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(Radii.MD.dp)).background(bg).padding(horizontal = 16.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        MizIcon(icon, tint, Modifier.padding(top = 1.dp), size = 20.dp)
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (title != null) Text(title, style = MizType.headline.copy(fontSize = 15.sp), color = c.label)
            Text(text, style = MizType.rowSub.copy(fontSize = 14.sp), color = c.soft)
        }
    }
}

/** A pill with explicit colours. Used for rarity chips, reward chips and verified marks. */
@Composable
fun MizPill(
    text: String, background: Color, foreground: Color, modifier: Modifier = Modifier,
    large: Boolean = false, leading: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null, selected: Boolean? = null,
) {
    val source = remember { MutableInteractionSource() }
    val height = if (large) 34.dp else 28.dp
    Row(
        modifier
            .then(if (onClick != null) Modifier.pressScale(source, 0.95f) else Modifier)
            .heightIn(min = height)
            .clip(CircleShape)
            .background(background)
            .then(if (onClick != null) Modifier.mizClickable(source, role = Role.Button, onClick = onClick) else Modifier)
            .padding(horizontal = if (large) 15.dp else 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        leading?.invoke()
        Text(text, style = if (large) MizType.chipLg else MizType.chip, color = foreground, maxLines = 1)
    }
}

/** Filter chip (.chip with aria-pressed): accent fill when selected. 48dp touch target around a 34dp pill. */
@Composable
fun MizChip(text: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = Miz.colors
    Box(modifier.minimumInteractiveComponentSize(), contentAlignment = Alignment.Center) {
        MizPill(
            text, if (selected) c.accent else c.fill, if (selected) c.onAccent else c.soft,
            large = true, onClick = onClick, selected = selected,
            modifier = Modifier.semantics { this.contentDescription = if (selected) "$text, selected" else text },
        )
    }
}

/** Avatar. Shows an initial on the accent gradient and lays the photo over it once it loads. */
@Composable
fun MizAvatar(name: String, imageUrl: String?, modifier: Modifier = Modifier, size: Dp = 40.dp, profile: Boolean = false) {
    val c = Miz.colors
    Box(
        modifier
            .size(size)
            .clip(CircleShape)
            .drawBehind {
                val stops = if (profile) listOf(c.mix(c.accent, 55, Color.White), c.accent)
                else listOf(c.mix(c.accent, 75, Color.White), c.mix(c.accent, 70, Color(0xFF3A2A78)))
                drawRect(cssLinear(stops, 160f, this.size))
            },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            name.trim().firstOrNull()?.uppercase() ?: "?",
            color = c.onAccent,
            style = MizType.headline.copy(fontSize = (size.value * 0.42f).sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em),
        )
        if (!imageUrl.isNullOrBlank()) {
            AsyncImage(model = imageUrl, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

@Composable
fun MizProgress(fraction: Float, modifier: Modifier = Modifier, height: Dp = 8.dp, description: String? = null) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val f by animateFloatAsState(fraction.coerceIn(0f, 1f), MizMotion.slow(reduced), label = "progress")
    Box(
        modifier
            .fillMaxWidth().height(height)
            .clip(CircleShape).background(c.fill)
            .semantics { if (description != null) contentDescription = description; progressBarRangeInfo = ProgressBarRangeInfo(fraction.coerceIn(0f, 1f), 0f..1f) },
    ) {
        Box(Modifier.fillMaxSize().drawBehind { drawRect(c.accent, size = Size(size.width * f, size.height)) })
    }
}

/** The achievements summary ring: 72dp, 7 of 64 stroke, fills in over 1.2s. */
@Composable
fun MizRing(percent: Int, modifier: Modifier = Modifier, size: Dp = 72.dp, content: @Composable () -> Unit = {}) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val sweep = remember { Animatable(0f) }
    LaunchedEffect(percent, reduced) {
        if (reduced) sweep.snapTo(percent / 100f)
        else sweep.animateTo(percent / 100f, tween(1200, easing = com.mizaki.app.ui.theme.EaseIos))
    }
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val stroke = 7f / 64f * this.size.width
            val inset = stroke / 2f
            val arcSize = Size(this.size.width - stroke, this.size.height - stroke)
            drawArc(c.fill2, 0f, 360f, false, Offset(inset, inset), arcSize, style = Stroke(stroke))
            drawArc(c.accent, -90f, 360f * sweep.value, false, Offset(inset, inset), arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
        }
        content()
    }
}

@Composable
fun MizEmpty(title: String, text: String, modifier: Modifier = Modifier, icon: IconKind = IconKind.Search, tone: Color = Miz.colors.orange) {
    val c = Miz.colors
    Column(
        modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 44.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        MizTile(tone, size = 56.dp) { MizIcon(icon, Color.White, size = 26.dp) }
        Text(title, style = MizType.headline, color = c.label, textAlign = TextAlign.Center)
        Text(text, style = MizType.sub, color = c.muted, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
    }
}
