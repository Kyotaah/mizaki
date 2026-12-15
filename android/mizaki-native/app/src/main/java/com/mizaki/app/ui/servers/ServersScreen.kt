package com.mizaki.app.ui.servers

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.mizaki.app.core.data.Server
import com.mizaki.app.core.data.ServerRules
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonSize
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.GroupFooter
import com.mizaki.app.ui.components.GroupTitle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizAvatar
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizEmpty
import com.mizaki.app.ui.components.MizField
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType

@Composable
fun ServersScreen(vm: ServersViewModel, myId: String, onOpen: (String) -> Unit, modifier: Modifier = Modifier) {
    val ui by vm.state.collectAsState()
    val c = Miz.colors
    var dialog by remember { mutableStateOf<Dialog?>(null) }
    var leaving by remember { mutableStateOf<Server?>(null) }
    // Opening the tab refreshes the lists.
    LaunchedEffect(Unit) { vm.refresh(silent = true) }

    PageBox(modifier) { _, _ ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            PageHeader("Servers")
            ui.message?.let { MizBanner(it.text, kind = if (it.error) BannerKind.Error else BannerKind.Success) }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                MizButton("New server", { dialog = Dialog.Create }, Modifier.weight(1f), block = true)
                MizButton("Join with invite", { dialog = Dialog.Join }, Modifier.weight(1f), style = ButtonStyle.Tinted, block = true)
            }

            when {
                ui.loading -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                ui.loadError != null -> {
                    MizBanner(ui.loadError!!, title = "Couldn't load servers", kind = BannerKind.Error)
                    MizButton("Try again", { vm.refresh() }, style = ButtonStyle.Tinted)
                }
                else -> {
                    if (ui.mine.isEmpty()) {
                        MizEmpty("You are not in a server yet", "Join one below, paste an invite link, or start your own.", icon = IconKind.Chat)
                    } else {
                        Column {
                            GroupTitle("Your servers  ${ui.mine.size}")
                            MizGroup {
                                ui.mine.forEachIndexed { i, s ->
                                    ServerRow(s, divider = i < ui.mine.lastIndex, onClick = { onOpen(s.id) }, sub = if (s.ownerId == myId) "You own this server" else s.description.ifBlank { "Member" }) {
                                        if (s.ownerId != myId) {
                                            MizButton("Leave", { leaving = s }, style = ButtonStyle.Gray, size = ButtonSize.Sm, enabled = s.id !in ui.busy, busy = s.id in ui.busy)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    val more = ui.discoverable
                    if (more.isNotEmpty()) {
                        Column {
                            GroupTitle("Discover")
                            MizGroup {
                                more.forEachIndexed { i, s ->
                                    ServerRow(s, divider = i < more.lastIndex, onClick = null, sub = s.description.ifBlank { "Public server" }) {
                                        MizButton("Join", { vm.joinPublic(s, onOpen) }, size = ButtonSize.Sm, enabled = s.id !in ui.busy, busy = s.id in ui.busy)
                                    }
                                }
                            }
                            GroupFooter("Public servers anyone can join. Only you decide which ones you open.")
                        }
                    }
                }
            }
        }
    }

    when (dialog) {
        Dialog.Create -> CreateDialog(busy = "create" in ui.busy, onDismiss = { dialog = null }) { name, desc, isPublic ->
            vm.create(name, desc, isPublic) { id -> dialog = null; onOpen(id) }
        }
        Dialog.Join -> JoinDialog(busy = "join" in ui.busy, onDismiss = { dialog = null }) { invite ->
            vm.join(invite) { id -> dialog = null; onOpen(id) }
        }
        null -> Unit
    }

    leaving?.let { s ->
        AlertDialog(
            onDismissRequest = { leaving = null },
            title = { Text("Leave ${s.name}?") },
            text = { Text("You can join again later with an invite${if (s.isPublic) "" else ". This server is private, so you will need a new one"}.") },
            confirmButton = { MizButton("Leave server", { vm.leave(s); leaving = null }, style = ButtonStyle.Danger, size = ButtonSize.Sm) },
            dismissButton = { MizButton("Stay", { leaving = null }, style = ButtonStyle.Plain, size = ButtonSize.Sm) },
            containerColor = c.panel,
        )
    }
}

private enum class Dialog { Create, Join }

@Composable
private fun ServerRow(server: Server, divider: Boolean, onClick: (() -> Unit)?, sub: String, trailing: @Composable () -> Unit) {
    MizRow(
        title = server.name, sub = sub, divider = divider, onClick = onClick, chevron = onClick != null,
        tile = { MizAvatar(server.name, server.iconUrl, size = 40.dp) },
        trailing = trailing,
    )
}

@Composable
private fun CreateDialog(busy: Boolean, onDismiss: () -> Unit, onCreate: (String, String, Boolean) -> Unit) {
    val c = Miz.colors
    var name by remember { mutableStateOf("") }
    var description by remember { mutableStateOf("") }
    var isPublic by remember { mutableStateOf(true) }
    val error = if (name.isBlank()) null else ServerRules.createError(name, description)
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("New server") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                MizField(name, { name = it.take(ServerRules.NAME_MAX + 10) }, label = "Name", placeholder = "Obby Builders", enabled = !busy)
                MizField(description, { description = it.take(ServerRules.DESCRIPTION_MAX + 10) }, label = "Description", placeholder = "Optional", enabled = !busy)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Column(Modifier.weight(1f)) {
                        Text("Public", style = MizType.rowTitle, color = c.label)
                        Text(if (isPublic) "Anyone can find and join it." else "Only people with an invite can join.", style = MizType.rowSub, color = c.muted)
                    }
                    Switch(checked = isPublic, onCheckedChange = { isPublic = it }, enabled = !busy)
                }
                error?.let { Text(it, style = MizType.foot, color = c.red) }
            }
        },
        confirmButton = {
            MizButton("Create", { onCreate(name, description, isPublic) }, size = ButtonSize.Sm, enabled = ServerRules.createError(name, description) == null && !busy, busy = busy)
        },
        dismissButton = { MizButton("Cancel", onDismiss, style = ButtonStyle.Plain, size = ButtonSize.Sm, enabled = !busy) },
        containerColor = c.panel,
    )
}

@Composable
private fun JoinDialog(busy: Boolean, onDismiss: () -> Unit, onJoin: (String) -> Unit) {
    val c = Miz.colors
    var invite by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text("Join with an invite") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                MizField(
                    invite, { invite = it }, placeholder = "Invite code or link", enabled = !busy,
                    imeAction = ImeAction.Go, onDone = { if (ServerRules.inviteCodeFrom(invite).isNotEmpty() && !busy) onJoin(invite) },
                )
                Text("Paste the code, or the whole link someone sent you.", style = MizType.foot, color = c.muted)
            }
        },
        confirmButton = { MizButton("Join", { onJoin(invite) }, size = ButtonSize.Sm, enabled = ServerRules.inviteCodeFrom(invite).isNotEmpty() && !busy, busy = busy) },
        dismissButton = { MizButton("Cancel", onDismiss, style = ButtonStyle.Plain, size = ButtonSize.Sm, enabled = !busy) },
        containerColor = c.panel,
    )
}
