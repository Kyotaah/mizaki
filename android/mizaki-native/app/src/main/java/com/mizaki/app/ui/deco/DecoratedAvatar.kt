package com.mizaki.app.ui.deco

import android.content.Context
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import com.mizaki.app.design.deco.DecorationPack
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** The decoration catalogue and artwork, loaded once from assets/decorations/decorations.json. Null until it has loaded. */
val LocalDecorations = staticCompositionLocalOf<DecorationPack?> { null }

object DecorationLibrary {
    @Volatile private var cached: DecorationPack? = null

    suspend fun load(context: Context): DecorationPack? {
        cached?.let { return it }
        return withContext(Dispatchers.IO) {
            runCatching {
                context.applicationContext.assets.open("decorations/decorations.json").bufferedReader().use { DecorationPack.parse(it.readText()) }
            }.getOrNull()?.also { cached = it }
        }
    }
}

@Composable
fun rememberDecorationPack(): DecorationPack? {
    val context = LocalContext.current
    return produceState<DecorationPack?>(null, context) { value = DecorationLibrary.load(context) }.value
}

/**
 * Puts a decoration around any avatar, like DecoratedAvatar on the website. The art is 100 units wide and the avatar
 * fills the middle 72 of them, so the art is drawn 138.89% of the avatar's size and centred on it. One layer sits behind
 * the photo (wings, flames) and one in front (crowns, rings).
 */
@Composable
fun DecoratedAvatar(
    decorationId: String?,
    size: Dp,
    modifier: Modifier = Modifier,
    /** Set false to freeze the animation (list rows, previews). */
    live: Boolean = true,
    content: @Composable BoxScope.() -> Unit,
) {
    val pack = LocalDecorations.current
    val item = pack?.get(decorationId)
    val accent = Miz.colors.accentArgb
    val scene = remember(pack, item?.id, accent) { if (pack != null && item != null) DecoScene.build(item, pack.anim, accent) else null }
    val reduced = LocalReducedMotion.current
    val animate = live && !reduced && scene?.animated == true

    val clock = remember { mutableDoubleStateOf(0.0) }
    if (animate) {
        LaunchedEffect(scene) {
            var start = -1L
            while (true) {
                androidx.compose.runtime.withFrameNanos { ns ->
                    if (start < 0) start = ns
                    clock.doubleValue = (ns - start) / 1_000_000_000.0
                }
            }
        }
    }

    Box(modifier.size(size)) {
        scene?.back?.let { DecoLayer(it, size, clock::doubleValue, animate) }
        content()
        scene?.front?.let { DecoLayer(it, size, clock::doubleValue, animate) }
    }
}

@Composable
private fun BoxScope.DecoLayer(node: RNode, size: Dp, seconds: () -> Double, animate: Boolean) {
    Canvas(Modifier.align(Alignment.Center).requiredSize(size * (100f / 72f))) {
        drawDecoLayer(node, DecoFrame(seconds(), animate))
    }
}
