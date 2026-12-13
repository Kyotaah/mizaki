package com.mizaki.app.ui.achievements

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.mizaki.app.core.data.AchievementCard
import com.mizaki.app.core.data.AchievementsModel
import com.mizaki.app.design.Glyphs
import com.mizaki.app.design.Layout
import com.mizaki.app.design.Rarity
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizChip
import com.mizaki.app.ui.components.MizEmpty
import com.mizaki.app.ui.components.MizField
import com.mizaki.app.ui.components.MizGlyph
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizPill
import com.mizaki.app.ui.components.MizProgress
import com.mizaki.app.ui.components.MizRing
import com.mizaki.app.ui.components.MizSegmented
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.components.RozakiCoin
import com.mizaki.app.ui.components.panelSurface
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizMotion
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.toArgbLong
import java.util.Locale

@Composable
fun AchievementsScreen(vm: AchievementsViewModel, modifier: Modifier = Modifier) {
    val ui by vm.state.collectAsState()
    val c = Miz.colors
    PageBox(modifier) { _, width ->
        when (val load = ui.load) {
            AchievementsLoad.Loading -> Column {
                PageHeader("Achievements", subtitle = "Loading your collection…")
                Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
            }
            is AchievementsLoad.Failed -> Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                PageHeader("Achievements")
                MizBanner(load.message, title = "Couldn't load achievements", kind = BannerKind.Error)
                MizButton("Try again", vm::reload, style = ButtonStyle.Tinted)
            }
            is AchievementsLoad.Ready -> AchievementList(ui, load.cards, width, vm)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AchievementList(ui: AchievementsUi, cards: List<AchievementCard>, width: Int, vm: AchievementsViewModel) {
    val c = Miz.colors
    val earned = cards.count { it.unlocked }
    val percent = AchievementsModel.percent(cards)
    val categories = remember(cards) { AchievementsModel.categories(cards) }
    val filtered = remember(cards, ui.category, ui.search, ui.unlockedOnly) {
        AchievementsModel.filter(cards, ui.category, ui.search, ui.unlockedOnly)
    }
    val columns = Layout.achievementColumns(width)
    val rows = remember(filtered, columns) { filtered.withIndex().toList().chunked(columns) }

    LazyColumn(
        Modifier.fillMaxSize(),
        state = rememberLazyListState(),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = LocalBottomInset.current),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { PageHeader("Achievements", subtitle = "Every milestone tells a story. Start collecting yours.") }
        item {
            Summary(
                earned, cards.size, percent,
                Modifier.then(if (width >= 1024) Modifier.widthIn(max = Layout.ACHIEVEMENT_SUMMARY_MAX_DP.dp) else Modifier),
            )
        }
        item {
            val search: @Composable (Modifier) -> Unit = { m ->
                MizField(
                    ui.search, vm::setSearch, placeholder = "Search achievements",
                    leading = { MizIcon(IconKind.Search, c.muted, size = 17.dp) },
                    imeAction = androidx.compose.ui.text.input.ImeAction.Search,
                    modifier = m.semantics { contentDescription = "Search achievements" },
                )
            }
            val segments: @Composable (Modifier) -> Unit = { m ->
                MizSegmented(listOf("All", "Unlocked"), if (ui.unlockedOnly) 1 else 0, { vm.setUnlockedOnly(it == 1) }, m)
            }
            Column(Modifier.padding(top = 8.dp)) {
                if (Layout.achievementToolbarSplit(width)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        search(Modifier.weight(1f))
                        segments(Modifier.width(Layout.ACHIEVEMENT_SEGMENT_DP.dp))
                    }
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { search(Modifier); segments(Modifier) }
                }
            }
        }
        item {
            // Sideways on phones; wraps from 1024 like the website's .chip-row.
            if (Layout.chipsWrap(width)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(0.dp)) {
                    categories.forEach { name -> MizChip(name, ui.category == name, { vm.setCategory(name) }) }
                }
            } else {
                Row(Modifier.horizontalScroll(rememberScrollState())) {
                    categories.forEach { name -> MizChip(name, ui.category == name, { vm.setCategory(name) }) }
                }
            }
        }
        item {
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                Text(if (ui.category == "All") "All achievements" else ui.category, style = MizType.title3, color = c.label)
                Text("${filtered.size}", style = MizType.sub.copy(fontWeight = FontWeight.Medium), color = c.muted, modifier = Modifier.padding(bottom = 2.dp))
            }
        }
        items(rows, key = { row -> row.first().value.id }) { row ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                row.forEach { (index, card) -> AchievementCardView(card, index, Modifier.weight(1f)) }
                repeat(columns - row.size) { Box(Modifier.weight(1f)) }
            }
        }
        if (filtered.isEmpty()) {
            item { MizEmpty("No achievements found", "Try a different search or category.") }
        }
    }
}

@Composable
private fun Summary(earned: Int, total: Int, percent: Int, modifier: Modifier) {
    val c = Miz.colors
    Row(
        modifier.fillMaxWidth().panelSurface(RoundedCornerShape(28.dp)).padding(horizontal = 20.dp, vertical = 18.dp)
            .semantics(mergeDescendants = true) { contentDescription = "$earned of $total achievements unlocked, $percent percent" },
        horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically,
    ) {
        MizRing(percent) { MizIcon(IconKind.Trophy, c.tintText, size = 22.dp) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("$earned", style = MizType.title1.copy(fontSize = 32.sp, letterSpacing = (-0.03).em), color = c.label)
                Text("of $total", style = MizType.headline.copy(fontWeight = FontWeight.Medium), color = c.muted, modifier = Modifier.padding(bottom = 3.dp))
            }
            Text("achievements unlocked", style = MizType.sub, color = c.muted)
        }
        Text("$percent%", style = MizType.title2.copy(letterSpacing = (-0.02).em), color = c.tintText)
    }
}

@Composable
private fun AchievementCardView(card: AchievementCard, index: Int, modifier: Modifier) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val rarity = Rarity.from(card.rarity)
    val tint = Color(rarity.color(c.tokens, c.tintText.toArgbLong()))

    // card-in: first dozen cards fade and rise with a 35ms stagger.
    val appear = remember { Animatable(if (reduced || index >= 12) 1f else 0f) }
    LaunchedEffect(Unit) {
        if (appear.value < 1f) {
            kotlinx.coroutines.delay(index * 35L)
            appear.animateTo(1f, MizMotion.gentle(false))
        }
    }
    Column(
        modifier
            .graphicsLayer { alpha = appear.value; translationY = (1f - appear.value) * 14.dp.toPx() }
            .semantics(mergeDescendants = true) {
                contentDescription = "${card.name}. ${card.rarity}. ${AchievementsModel.status(card)}. ${card.description}"
            }
            .panelSurface()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            AchievementArt(card, tint)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                val coinText = if (c.isLight) Color(0xFF8A5A00) else c.yellow
                MizPill(
                    String.format(Locale.US, "%,d", rarity.reward), c.yellow.copy(alpha = 0.22f), coinText,
                    leading = { RozakiCoin(size = 14.dp) },
                )
                val chipBase = Color(rarity.chipBase(c.tokens, c.tintText.toArgbLong()))
                if (rarity.chipPercent == 0) MizPill(card.rarity, c.fill, c.soft)
                else MizPill(card.rarity, chipBase.copy(alpha = rarity.chipPercent / 100f), Color(rarity.chipText(c.tokens, 0L)))
            }
        }
        Text(card.name, style = MizType.headline.copy(fontWeight = FontWeight.SemiBold, letterSpacing = (-0.015).em), color = c.label, modifier = Modifier.padding(top = 4.dp))
        Text(card.description, style = MizType.sub.copy(fontSize = 14.5.sp), color = c.muted)
        Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(AchievementsModel.status(card), style = MizType.foot.copy(fontWeight = FontWeight.SemiBold), color = if (card.unlocked) c.label else c.muted)
            if (card.unlocked) MizIcon(IconKind.Trophy, c.orange, size = 16.dp) else MizIcon(IconKind.Lock, c.muted, size = 15.dp)
        }
        if (!card.unlocked && card.progressTracked) {
            MizProgress((card.progress.toFloat() / card.goal.toFloat()), height = 6.dp, description = "${card.progress} of ${card.goal}")
        }
    }
}

/** The 54dp art tile: glyph or image, tinted by rarity once unlocked (.achievement-art). */
@Composable
private fun AchievementArt(card: AchievementCard, tint: Color) {
    val c = Miz.colors
    val shape = RoundedCornerShape(16.dp)
    Box(
        Modifier.size(54.dp).clip(shape)
            .drawBehind {
                if (card.unlocked) {
                    drawRect(c.mix(tint, 12, c.fill.compositeOver(c.panel)))
                    // radial-gradient(120% 120% at 20% 0%, rar 32%, transparent 70%)
                    drawCircle(
                        Brush.radialGradient(listOf(tint.copy(alpha = 0.32f), Color.Transparent), center = Offset(size.width * 0.2f, 0f), radius = size.width * 1.2f * 0.7f),
                        radius = size.width * 1.2f * 0.7f, center = Offset(size.width * 0.2f, 0f),
                    )
                    drawRoundRect(tint.copy(alpha = 0.4f), cornerRadius = CornerRadius(16.dp.toPx()), style = Stroke(0.5.dp.toPx()))
                } else {
                    drawRect(c.fill)
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        if (Glyphs.isImageUrl(card.icon)) {
            val filter = if (card.unlocked) null else ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) })
            AsyncImage(
                card.icon.trim(), contentDescription = null, contentScale = ContentScale.Fit, colorFilter = filter,
                alpha = if (card.unlocked) 1f else 0.55f, modifier = Modifier.size(54.dp),
            )
        } else {
            MizGlyph(Glyphs.nameFor(card.icon), if (card.unlocked) tint else c.faint, size = 28.dp)
        }
    }
}
