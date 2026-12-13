package com.mizaki.app.ui.inbox

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import com.mizaki.app.core.data.NotificationItem
import com.mizaki.app.core.data.NotificationKind
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonSize
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizEmpty
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizIconButton
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.MizTile
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.theme.Miz
import java.time.Duration
import java.time.Instant

@Composable
fun NotificationsScreen(vm: NotificationsViewModel, onBack: () -> Unit, modifier: Modifier = Modifier) {
    val ui by vm.state.collectAsState()
    val c = Miz.colors
    LaunchedEffect(Unit) { vm.refresh(silent = true) }

    PageBox(modifier) { _, _ ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                MizIconButton(IconKind.Back, "Back", onBack, flat = true)
                Box(Modifier.weight(1f))
                if (ui.unread > 0) MizButton("Mark all read", vm::markAllRead, style = ButtonStyle.Tinted, size = ButtonSize.Sm, busy = ui.marking)
            }
            PageHeader("Notifications", subtitle = "Mentions and replies from your servers.")
            when {
                ui.loading -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                ui.error != null -> {
                    MizBanner(ui.error!!, title = "Couldn't load notifications", kind = BannerKind.Error)
                    MizButton("Try again", { vm.refresh() }, style = ButtonStyle.Tinted)
                }
                ui.items.isEmpty() -> MizEmpty("All caught up", "When someone mentions or replies to you in a server, it shows up here.", icon = IconKind.Bell)
                else -> {
                    MizGroup {
                        ui.items.forEachIndexed { i, item -> NotificationRow(item, divider = i < ui.items.lastIndex) }
                    }
                    MizBanner("Opening a server from a notification arrives with servers in a later phase.", kind = BannerKind.Info)
                }
            }
        }
    }
}

@Composable
private fun NotificationRow(item: NotificationItem, divider: Boolean) {
    val c = Miz.colors
    val who = item.actorName ?: "Someone"
    val title = when (item.kind) {
        NotificationKind.Mention -> "$who mentioned you"
        NotificationKind.Reply -> "$who replied to you"
        NotificationKind.Everyone -> "$who pinged everyone"
    }
    MizRow(
        title = title, sub = item.preview.ifBlank { null }, value = timeAgo(item.createdAt), divider = divider,
        tile = { MizTile(if (item.read) c.gray else c.accent) { MizIcon(IconKind.Bell, androidx.compose.ui.graphics.Color.White, size = 18.dp) } },
        trailing = { if (!item.read) Box(Modifier.size(10.dp).clip(CircleShape).background(c.red)) },
    )
}

/** Compact relative time for a list row: "now", "5m", "3h", "2d", then the date. */
internal fun timeAgo(iso: String, now: Instant = Instant.now()): String {
    val then = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
    val d = Duration.between(then, now)
    return when {
        d.isNegative || d.seconds < 60 -> "now"
        d.toMinutes() < 60 -> "${d.toMinutes()}m"
        d.toHours() < 24 -> "${d.toHours()}h"
        d.toDays() < 30 -> "${d.toDays()}d"
        else -> iso.take(10)
    }
}
