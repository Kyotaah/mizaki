package com.mizaki.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.PresenceApi
import com.mizaki.app.core.data.PresenceActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import com.mizaki.app.core.data.Profile
import com.mizaki.app.design.Layout
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.GroupTitle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.MizTile
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.components.ProfileCard
import com.mizaki.app.ui.theme.Miz
import androidx.compose.material3.Text

@Composable
fun ProfileScreen(vm: HomeViewModel, session: Session, presenceApi: PresenceApi, onEdit: () -> Unit, modifier: Modifier = Modifier) {
    val state by vm.state.collectAsState()
    val c = Miz.colors
    PageBox(modifier) { _, width ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            PageHeader("Profile")
            when (val s = state) {
                ProfileUi.Loading -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                is ProfileUi.Failed -> {
                    MizBanner(s.message, title = "Couldn't load your profile", kind = BannerKind.Error)
                    MizButton("Try again", vm::load, style = ButtonStyle.Tinted)
                }
                is ProfileUi.Ready -> {
                    MizButton("Edit profile", onEdit, style = ButtonStyle.Tinted, block = true)
                    // Side by side from 720dp, like the website's profile layout.
                    if (Layout.profileTwoPane(width)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(32.dp), verticalAlignment = Alignment.Top) {
                            ProfileCard(s.profile, Modifier.widthIn(min = 300.dp, max = 360.dp))
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(20.dp)) { ProfileDetails(s.profile) }
                        }
                    } else {
                        ProfileCard(s.profile)
                        ProfileDetails(s.profile)
                    }
                    SharedActivityList(
                        userId = s.profile.id,
                        session = session,
                        api = presenceApi,
                    )
                }
            }
        }
    }
}

@Composable
private fun ProfileDetails(p: Profile) {
    val c = Miz.colors
    Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
        GroupTitle("Roblox")
        MizGroup {
            if (p.robloxUsername != null && p.robloxVerified) {
                MizRow(
                    title = p.robloxUsername, sub = "Verified on Roblox", divider = false,
                    tile = { MizTile(c.green) { MizIcon(IconKind.Check, Color.White, size = 18.dp) } },
                )
            } else {
                MizRow(
                    title = "Not linked", sub = "Linking your Roblox account arrives in a later phase.", divider = false,
                    tile = { MizTile(c.gray) { MizIcon(IconKind.Lock, Color.White, size = 18.dp) } },
                )
            }
        }
    }
}


@Composable
private fun SharedActivityList(userId: String, session: Session, api: PresenceApi) {
    val colors = Miz.colors
    var activities by remember(userId) { mutableStateOf(emptyList<PresenceActivity>()) }

    LaunchedEffect(userId, session.userId) {
        while (true) {
            activities = runCatching {
                withContext(Dispatchers.IO) { api.profile(session, userId) }
            }.getOrDefault(emptyList())
            delay(15_000)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
        GroupTitle("Rich Presence")
        MizGroup {
            if (activities.isEmpty()) {
                MizRow(
                    title = "Nothing active right now",
                    sub = "Connected games, selected Android apps and custom status appear here when sharing is enabled.",
                    divider = false,
                )
            } else {
                activities.forEachIndexed { index, activity ->
                    val source = when (activity.sourceKey) {
                        "android-usage" -> "Android activity"
                        "game-sdk" -> "Connected game integration"
                        "mochy" -> "Mochy Music"
                        else -> "Custom activity"
                    }
                    val details = listOf(activity.details, activity.state, source)
                        .filter { it.isNotBlank() }
                        .joinToString(" · ")
                    MizRow(
                        title = activity.appName,
                        sub = details,
                        divider = index != activities.lastIndex,
                    )
                }
            }
        }
        Text(
            "Activity refreshes automatically. Your sharing audience is controlled in Settings.",
            color = colors.muted,
            modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp),
        )
    }
}
