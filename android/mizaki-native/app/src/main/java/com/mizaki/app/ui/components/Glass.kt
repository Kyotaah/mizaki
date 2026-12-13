package com.mizaki.app.ui.components

import android.os.Build
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mizaki.app.design.Layout
import com.mizaki.app.ui.theme.LocalGlass
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizMotion
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.mizClickable
import com.mizaki.app.ui.theme.pressScale

/** The page content, recorded as a layer so glass surfaces can draw a blurred copy of what is behind them. */
val LocalBackdrop = compositionLocalOf<GraphicsLayer?> { null }

/**
 * Frosted glass (the website's --material with backdrop-filter blur + saturate).
 * With "Glass effects" on and Android 12 or newer, the area behind is blurred for real.
 * On older Android, or with glass off, it falls back to the solid or translucent material colour.
 */
@Composable
fun GlassSurface(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(34.dp),
    thick: Boolean = false,
    floating: Boolean = true,
    content: @Composable () -> Unit,
) {
    val c = Miz.colors
    val glass = LocalGlass.current
    val backdrop = LocalBackdrop.current
    var origin by remember { mutableStateOf(Offset.Zero) }
    val blur = glass && backdrop != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
    val tint = if (!glass) c.panel else if (thick) c.materialThick else c.material
    Box(
        modifier
            .then(if (floating) Modifier.shadow(14.dp, shape, ambientColor = Color.Black.copy(alpha = 0.25f), spotColor = Color.Black.copy(alpha = 0.35f)) else Modifier)
            .onGloballyPositioned { origin = it.positionInRoot() }
            .clip(shape),
    ) {
        if (blur && backdrop != null) {
            Box(
                Modifier.matchParentSize()
                    .graphicsLayer {
                        val radius = 28.dp.toPx()
                        renderEffect = BlurEffect(radius, radius, TileMode.Clamp)
                        clip = true
                    }
                    .drawBehind { translate(-origin.x, -origin.y) { drawLayer(backdrop) } },
            )
        }
        Box(Modifier.matchParentSize().background(tint))
        Box(
            Modifier.matchParentSize().drawBehind {
                val y = 0.25.dp.toPx()
                drawLine(c.highlight, Offset(0f, y), Offset(size.width, y), strokeWidth = 0.5.dp.toPx())
            },
        )
        content()
    }
}

/** A soft ellipse of colour fading to transparent: CSS radial-gradient(rx ry at cx cy, color, transparent stop). */
private fun DrawScope.glow(cx: Float, cy: Float, rx: Float, ry: Float, color: Color, stop: Float) {
    withTransform({
        translate(cx, cy)
        scale(1f, ry / rx, Offset.Zero)
    }) {
        drawCircle(Brush.radialGradient(listOf(color, Color.Transparent), center = Offset.Zero, radius = rx * stop), radius = rx * stop, center = Offset.Zero)
    }
}

/** The faint accent and indigo glow behind every page, so the glass has something to blur. */
@Composable
fun Wallpaper(modifier: Modifier = Modifier, auth: Boolean = false) {
    val c = Miz.colors
    val strength = when {
        auth -> 1f
        c.isLight -> 0.6f
        c.tokens.bg == 0xFF000000 -> 0.7f
        else -> 1f
    }
    Canvas(modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height
        if (auth) {
            glow(w * 0.5f, -h * 0.08f, w * 0.7f, h * 0.5f, c.accent.copy(alpha = 0.26f * strength), 0.72f)
            glow(w, h, w * 0.5f, h * 0.4f, c.indigo.copy(alpha = 0.18f * strength), 0.7f)
        } else {
            glow(w * 0.1f, -h * 0.1f, w * 0.6f, h * 0.48f, c.accent.copy(alpha = 0.20f * strength), 0.7f)
            glow(w * 1.05f, h * 1.08f, w * 0.5f, h * 0.45f, c.indigo.copy(alpha = 0.16f * strength), 0.7f)
        }
    }
}

/** The "M" brand square (.brand-mark). */
@Composable
fun BrandMark(modifier: Modifier = Modifier, size: androidx.compose.ui.unit.Dp = 34.dp) {
    val c = Miz.colors
    val corner = (size.value * 0.3f).dp
    Box(
        modifier.size(size).clip(RoundedCornerShape(corner))
            .drawBehind { drawRect(cssLinear(listOf(c.mix(c.accent, 52, Color.White), c.accent), 160f, this.size)) },
        contentAlignment = Alignment.Center,
    ) {
        Text("M", style = MizType.brand.copy(fontSize = (size.value * 0.56f).sp), color = c.onAccent)
    }
}

/** [short] is the tab bar label when the full name is too wide (the website uses "Awards"). [badge] is a count of things waiting. The tab bar shows a dot (.count-dot), the sidebar a number (.count-badge). */
data class NavItem(val label: String, val icon: IconKind, val badge: Int = 0, val short: String? = null)

/** Scales in the way the website's count-pop animation does (from 40% with a bounce). */
@Composable
private fun rememberPop(visible: Boolean): Float {
    val reduced = LocalReducedMotion.current
    val pop = remember { Animatable(if (visible && !reduced) 0.4f else 1f) }
    LaunchedEffect(visible) { if (visible && !reduced) { pop.snapTo(0.4f); pop.animateTo(1f, MizMotion.bouncy(false)) } }
    return pop.value
}

@Composable
private fun CountDot(modifier: Modifier = Modifier) {
    val c = Miz.colors
    val scale = rememberPop(true)
    Box(modifier.size(13.dp).graphicsLayer { scaleX = scale; scaleY = scale; alpha = scale.coerceIn(0f, 1f) }.background(c.bg, CircleShape).padding(2.dp).background(c.red, CircleShape))
}

@Composable
private fun CountBadge(count: Int, modifier: Modifier = Modifier) {
    val c = Miz.colors
    val scale = rememberPop(true)
    Box(
        modifier.defaultMinSize(minWidth = 20.dp, minHeight = 20.dp).graphicsLayer { scaleX = scale; scaleY = scale }
            .background(c.red, RoundedCornerShape(10.dp)).padding(horizontal = 6.dp),
        contentAlignment = Alignment.Center,
    ) { Text(if (count > 99) "99+" else count.toString(), style = MizType.cap.copy(fontSize = 12.sp, fontWeight = FontWeight.Bold), color = Color.White, maxLines = 1) }
}

/** The floating pill tab bar of the website's phone layout (.tabbar). */
@Composable
fun GlassTabBar(items: List<NavItem>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    GlassSurface(modifier.fillMaxWidth().height(Layout.TAB_BAR_HEIGHT_DP.dp), RoundedCornerShape(34.dp)) {
        Row(Modifier.fillMaxSize().padding(6.dp), horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            items.forEachIndexed { i, item -> TabCell(item, i == selected, { onSelect(i) }, Modifier.weight(1f).fillMaxHeight()) }
        }
    }
}

@Composable
private fun TabCell(item: NavItem, active: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val source = remember { MutableInteractionSource() }
    val pop = remember { Animatable(1f) }
    LaunchedEffect(active) {
        if (active && !reduced) {
            pop.snapTo(0.72f)
            pop.animateTo(1f, MizMotion.bouncy(false))
        }
    }
    Column(
        modifier
            .pressScale(source, 0.92f)
            .clip(RoundedCornerShape(28.dp))
            .background(if (active) c.tintSoft else Color.Transparent)
            .mizClickable(source, role = Role.Tab, onClick = onClick)
            .semantics { selected = active; contentDescription = item.label },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
    ) {
        Box {
            MizIcon(item.icon, if (active) c.tintText else c.muted, Modifier.graphicsLayer { scaleX = pop.value; scaleY = pop.value }, size = 22.dp)
            if (item.badge > 0) CountDot(Modifier.align(Alignment.TopEnd).offset(x = 4.dp, y = (-2).dp))
        }
        Text(item.short ?: item.label, style = MizType.cap.copy(fontSize = 10.5.sp, fontWeight = FontWeight.SemiBold), color = if (active) c.tintText else c.muted, maxLines = 1)
    }
}

/** The website's sidebar, used on wide screens (tablets, foldables, landscape). */
@Composable
fun GlassSidebar(items: List<NavItem>, selected: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val c = Miz.colors
    GlassSurface(modifier.fillMaxHeight().width(Layout.SIDEBAR_DP.dp), RoundedCornerShape(0.dp), thick = false, floating = false) {
        Column(
            Modifier.fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Bottom + WindowInsetsSides.Start))
                .padding(start = 14.dp, end = 14.dp, top = 18.dp, bottom = 14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(Modifier.padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                BrandMark()
                Text("MIZAKI", style = MizType.headline.copy(fontWeight = FontWeight.ExtraBold, letterSpacing = 0.06f.sp * 0.7f), color = c.label)
            }
            items.forEachIndexed { i, item ->
                val source = remember { MutableInteractionSource() }
                val active = i == selected
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 48.dp).pressScale(source, 0.97f)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (active) c.tintSoft else Color.Transparent)
                        .mizClickable(source, role = Role.Tab, onClick = { onSelect(i) })
                        .semantics { this.selected = active }
                        .padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    MizIcon(item.icon, if (active) c.tintText else c.muted, size = 22.dp)
                    Text(item.label, style = MizType.rowTitle, color = if (active) c.tintText else c.soft, modifier = Modifier.weight(1f))
                    if (item.badge > 0) CountBadge(item.badge)
                }
            }
        }
    }
}
