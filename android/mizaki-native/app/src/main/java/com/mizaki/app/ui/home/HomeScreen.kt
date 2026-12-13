package com.mizaki.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizAvatar
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.MizTile
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.theme.Miz
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun HomeScreen(
    vm: HomeViewModel, unreadNotifications: Int, onOpenProfile: () -> Unit, onOpenNotifications: () -> Unit,
    onOpenAchievements: () -> Unit, onOpenSettings: () -> Unit, modifier: Modifier = Modifier,
) {
    val state by vm.state.collectAsState()
    val c = Miz.colors
    val caption = LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE, MMMM d", Locale.getDefault()))
    PageBox(modifier) { _, _ ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            PageHeader("Home", caption = caption)
            when (val s = state) {
                ProfileUi.Loading -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                is ProfileUi.Failed -> {
                    MizBanner(s.message, title = "Couldn't load your profile", kind = BannerKind.Error)
                    MizButton("Try again", vm::load, style = ButtonStyle.Tinted)
                }
                is ProfileUi.Ready -> {
                    val p = s.profile
                    MizGroup {
                        MizRow(
                            title = p.displayName.ifBlank { p.username }, sub = "@${p.username}", divider = false, chevron = true, onClick = onOpenProfile,
                            tile = { MizAvatar(p.displayName.ifBlank { p.username }, p.avatarUrl, size = 40.dp) },
                        )
                        MizRow(
                            title = "Notifications", sub = if (unreadNotifications > 0) "$unreadNotifications unread" else "Mentions and replies", chevron = true, onClick = onOpenNotifications,
                            tile = { MizTile(c.red) { MizIcon(IconKind.Bell, Color.White, size = 18.dp) } },
                        )
                        MizRow(
                            title = "Achievements", sub = "See what you have unlocked", chevron = true, onClick = onOpenAchievements,
                            tile = { MizTile(c.orange) { MizIcon(IconKind.Trophy, Color.White, size = 18.dp) } },
                        )
                        MizRow(
                            title = "Settings", sub = "Theme, accent and accessibility", chevron = true, onClick = onOpenSettings,
                            tile = { MizTile(c.indigo) { MizIcon(IconKind.Sliders, Color.White, size = 18.dp) } },
                        )
                    }
                    MizBanner("Servers and messages are coming in the next phases. Use the website for those for now.", kind = BannerKind.Info)
                }
            }
        }
    }
}
