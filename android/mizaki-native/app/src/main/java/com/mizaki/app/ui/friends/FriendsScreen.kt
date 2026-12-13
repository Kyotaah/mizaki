package com.mizaki.app.ui.friends

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.mizaki.app.core.data.FriendStatus
import com.mizaki.app.core.data.FriendsApi
import com.mizaki.app.core.data.Friendship
import com.mizaki.app.core.data.Person
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonSize
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.GroupTitle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizAvatar
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizEmpty
import com.mizaki.app.ui.components.MizField
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType

@Composable
fun FriendsScreen(vm: FriendsViewModel, modifier: Modifier = Modifier) {
    val ui by vm.state.collectAsState()
    val c = Miz.colors
    // Opening the tab refreshes the list.
    LaunchedEffect(Unit) { vm.refresh(silent = true) }

    PageBox(modifier) { _, _ ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            PageHeader("Friends")
            ui.message?.let { MizBanner(it.text, kind = if (it.error) BannerKind.Error else BannerKind.Success) }

            MizField(
                ui.query, vm::setQuery, placeholder = "Find people by username", imeAction = ImeAction.Search,
                leading = { MizIcon(IconKind.Search, c.muted, size = 20.dp) },
            )

            if (canSearch(ui.query)) {
                SearchResults(ui, vm)
            }

            when {
                ui.loading -> Box(Modifier.fillMaxWidth().padding(40.dp), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                ui.loadError != null -> {
                    MizBanner(ui.loadError!!, title = "Couldn't load your friends", kind = BannerKind.Error)
                    MizButton("Try again", { vm.refresh() }, style = ButtonStyle.Tinted)
                }
                ui.lists.isEmpty && ui.query.isBlank() -> MizEmpty(
                    "No friends yet", "Search for a username above to send your first request.", icon = IconKind.Users,
                )
                else -> Lists(ui, vm)
            }
        }
    }
}

/** True once the search box holds enough to search for. */
private fun canSearch(q: String) = FriendsApi.cleanSearch(q).length >= 2

@Composable
private fun SearchResults(ui: FriendsUi, vm: FriendsViewModel) {
    Column {
        GroupTitle(if (ui.searching) "Searching" else "People")
        if (ui.results.isEmpty() && !ui.searching) {
            MizBanner("No one matches that username.", kind = BannerKind.Info)
        } else {
            MizGroup {
                ui.results.forEachIndexed { i, person ->
                    val relation = ui.lists.relationTo(person.id)
                    PersonRow(person, divider = i < ui.results.lastIndex) {
                        when {
                            relation?.status == FriendStatus.Accepted -> StatusText("Friends")
                            relation != null && relation.sentByMe -> StatusText("Requested")
                            relation != null -> MizButton(
                                "Accept", { vm.accept(relation.id, person.displayName) }, size = ButtonSize.Sm,
                                busy = relation.id in ui.busy, enabled = relation.id !in ui.busy,
                            )
                            else -> MizButton(
                                "Add", { vm.add(person) }, style = ButtonStyle.Tinted, size = ButtonSize.Sm,
                                busy = person.id in ui.busy, enabled = person.id !in ui.busy,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Lists(ui: FriendsUi, vm: FriendsViewModel) {
    val lists = ui.lists
    if (lists.incoming.isNotEmpty()) {
        FriendGroup("Requests for you", lists.incoming) { f ->
            val busy = f.id in ui.busy
            MizButton("Accept", { vm.accept(f.id, f.person.displayName) }, size = ButtonSize.Sm, busy = busy, enabled = !busy)
            MizButton("Decline", { vm.remove(f.id, "Request declined.") }, style = ButtonStyle.Gray, size = ButtonSize.Sm, enabled = !busy)
        }
    }
    if (lists.outgoing.isNotEmpty()) {
        FriendGroup("Sent by you", lists.outgoing) { f ->
            MizButton("Cancel", { vm.remove(f.id, "Request cancelled.") }, style = ButtonStyle.Gray, size = ButtonSize.Sm, enabled = f.id !in ui.busy)
        }
    }
    if (lists.friends.isNotEmpty()) {
        FriendGroup("Friends  ${lists.friends.size}", lists.friends) { f ->
            MizButton("Remove", { vm.remove(f.id, "${f.person.displayName} was removed from your friends.") }, style = ButtonStyle.Danger, size = ButtonSize.Sm, enabled = f.id !in ui.busy)
        }
    }
}

@Composable
private fun FriendGroup(title: String, rows: List<Friendship>, actions: @Composable RowScope.(Friendship) -> Unit) {
    Column {
        GroupTitle(title)
        MizGroup {
            rows.forEachIndexed { i, f ->
                PersonRow(f.person, divider = i < rows.lastIndex) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { actions(f) }
                }
            }
        }
    }
}

@Composable
private fun PersonRow(person: Person, divider: Boolean, trailing: @Composable () -> Unit) {
    MizRow(
        title = person.displayName.ifBlank { person.username }, sub = "@${person.username}", divider = divider,
        tile = { MizAvatar(person.displayName.ifBlank { person.username }, person.avatarUrl, size = 40.dp) },
        trailing = trailing,
    )
}

@Composable
private fun StatusText(text: String) {
    Text(text, style = MizType.sub, color = Miz.colors.muted)
}
