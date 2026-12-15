package com.mizaki.app.ui.servers

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.mizaki.app.BuildConfig
import com.mizaki.app.core.chat.LinkSplitter
import com.mizaki.app.core.chat.MessageGroup
import com.mizaki.app.core.chat.Timeline
import com.mizaki.app.core.data.ChatMessage
import com.mizaki.app.core.data.MessageRules
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonSize
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizAvatar
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizChip
import com.mizaki.app.ui.components.MizEmpty
import com.mizaki.app.ui.components.MizField
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizIconButton
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.mizClickable
import com.mizaki.app.ui.theme.pressScale
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.delay

/** What the timeline list draws: a day divider or one message, with whether it opens a group. */
private sealed interface Item {
    val key: String
    data class Day(val date: LocalDate) : Item { override val key = "day-$date" }
    data class Msg(val message: ChatMessage, val first: Boolean) : Item { override val key = "m-${message.id}" }
}

private fun timelineItems(groups: List<MessageGroup>): List<Item> = buildList {
    for (g in groups) {
        g.newDay?.let { add(Item.Day(it)) }
        g.messages.forEachIndexed { i, m -> add(Item.Msg(m, first = i == 0)) }
    }
}

@Composable
fun ChatScreen(vm: ChatViewModel, myId: String, onBack: () -> Unit, modifier: Modifier = Modifier) {
    val ui by vm.state.collectAsState()
    val c = Miz.colors
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val clipboard = LocalClipboardManager.current
    var actionsFor by remember { mutableStateOf<ChatMessage?>(null) }
    val density = LocalDensity.current
    val imeOpen = WindowInsets.ime.getBottom(density) > 0
    // The page bottom padding leaves room for the tab bar plus 56dp of breathing space; the composer sits right above the bar.
    val composerBottom = if (imeOpen) 8.dp else (LocalBottomInset.current - 50.dp).coerceAtLeast(12.dp)

    // Live updates by polling until Realtime is added: every few seconds while the screen is visible.
    LaunchedEffect(lifecycle, vm) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                delay(3_500)
                vm.poll()
            }
        }
    }

    PageBox(modifier) { _, _ ->
        Column(Modifier.fillMaxSize()) {
            Header(ui.server?.name ?: "Server", ui.channel?.topic.orEmpty(), ui.server?.iconUrl, onBack,
                onInvite = ui.server?.let { s -> { copyInvite(clipboard, s.inviteCode); vm.showInfo("Invite link copied.") } })

            when {
                ui.loading -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                ui.loadError != null -> Column(Modifier.fillMaxWidth().padding(top = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    MizBanner(ui.loadError!!, title = "Couldn't open this server", kind = BannerKind.Error)
                    MizButton("Try again", { vm.load() }, style = ButtonStyle.Tinted)
                }
                else -> {
                    if (ui.channels.size > 1) {
                        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            ui.channels.forEach { ch -> MizChip("# ${ch.name}", ch.id == ui.channelId, { vm.openChannel(ch.id) }) }
                        }
                    }
                    if (ui.offline) MizBanner("Can't reach MIZAKI. Trying again…", kind = BannerKind.Info, modifier = Modifier.padding(vertical = 6.dp))

                    Box(Modifier.weight(1f).fillMaxWidth()) {
                        when {
                            ui.channels.isEmpty() -> MizEmpty("No channels yet", "This server has no text channels.", icon = IconKind.Hash)
                            ui.messagesLoading -> Box(Modifier.fillMaxSize(), Alignment.Center) { CircularProgressIndicator(color = c.accent) }
                            ui.messages.isEmpty() -> MizEmpty("No messages yet", "Say hello in #${ui.channel?.name.orEmpty()}.", icon = IconKind.Chat)
                            else -> MessageList(ui, myId, vm, onActions = { actionsFor = it })
                        }
                    }

                    ui.notice?.let {
                        MizBanner(it.text, kind = if (it.error) BannerKind.Error else BannerKind.Success, modifier = Modifier.padding(bottom = 8.dp))
                    }
                    if (ui.channelId != null) Composer(ui, vm, Modifier.padding(bottom = composerBottom))
                }
            }
        }
    }

    actionsFor?.let { m ->
        val mine = m.authorId == myId
        val hasFiles = m.attachmentCount > 0
        AlertDialog(
            onDismissRequest = { actionsFor = null },
            title = { Text(ui.nameOf(m.authorId)) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(m.content.take(160), style = MizType.sub, color = c.muted, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    MizButton("Reply", { vm.startReply(m); actionsFor = null }, style = ButtonStyle.Tinted, block = true)
                    if (m.content.isNotBlank()) MizButton("Copy text", { clipboard.setText(AnnotatedString(m.content)); actionsFor = null }, style = ButtonStyle.Gray, block = true)
                    if (mine) MizButton("Edit", { vm.startEdit(m); actionsFor = null }, style = ButtonStyle.Gray, block = true)
                    if ((mine || ui.canModerate) && !hasFiles) MizButton("Delete", { vm.delete(m); actionsFor = null }, style = ButtonStyle.Danger, block = true)
                    if (hasFiles) Text("Messages with attachments can be deleted on the website for now.", style = MizType.foot, color = c.muted)
                }
            },
            confirmButton = { MizButton("Close", { actionsFor = null }, style = ButtonStyle.Plain, size = ButtonSize.Sm) },
            containerColor = c.panel,
        )
    }
}

private fun copyInvite(clipboard: androidx.compose.ui.platform.ClipboardManager, code: String) {
    clipboard.setText(AnnotatedString("${BuildConfig.WORKER_URL}/join/$code"))
}

@Composable
private fun Header(title: String, topic: String, iconUrl: String?, onBack: () -> Unit, onInvite: (() -> Unit)?) {
    val c = Miz.colors
    Row(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MizIconButton(IconKind.Back, "Back to servers", onBack)
        MizAvatar(title, iconUrl, size = 36.dp)
        Column(Modifier.weight(1f)) {
            Text(title, style = MizType.headline, color = c.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (topic.isNotBlank()) Text(topic, style = MizType.foot, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (onInvite != null) MizButton("Invite", onInvite, style = ButtonStyle.Tinted, size = ButtonSize.Sm)
    }
}

@Composable
private fun MessageList(ui: ChatUi, myId: String, vm: ChatViewModel, onActions: (ChatMessage) -> Unit) {
    val zone = remember { ZoneId.systemDefault() }
    val rows = remember(ui.messages) { timelineItems(Timeline.groupMessages(ui.messages, zone)).asReversed() }
    val byId = remember(ui.messages) { ui.messages.associateBy { it.id } }
    val state = rememberLazyListState()

    // Stay at the bottom for new messages unless the member scrolled up to read.
    val newest = ui.messages.lastOrNull()?.id
    LaunchedEffect(newest) { if (state.firstVisibleItemIndex <= 1) state.animateScrollToItem(0) }
    // Reached the oldest loaded message: fetch the page before it.
    val atTop by remember {
        derivedStateOf { state.layoutInfo.let { it.totalItemsCount > 0 && (it.visibleItemsInfo.lastOrNull()?.index ?: 0) >= it.totalItemsCount - 3 } }
    }
    LaunchedEffect(atTop, ui.hasOlder) { if (atTop && ui.hasOlder) vm.loadOlder() }

    LazyColumn(Modifier.fillMaxSize(), state = state, reverseLayout = true, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        items(rows, key = { it.key }) { row ->
            when (row) {
                is Item.Day -> DayDivider(row.date)
                is Item.Msg -> MessageRow(ui, row, byId, myId, onActions)
            }
        }
        if (ui.loadingOlder) item(key = "loading-older") {
            Box(Modifier.fillMaxWidth().padding(12.dp), Alignment.Center) { CircularProgressIndicator(Modifier.size(22.dp), color = Miz.colors.accent, strokeWidth = 2.dp) }
        }
    }
}

@Composable
private fun DayDivider(date: LocalDate) {
    val c = Miz.colors
    val label = remember(date) {
        Timeline.dayLabel(date, LocalDate.now()) { DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).format(it) }
    }
    Box(Modifier.fillMaxWidth().padding(vertical = 10.dp), Alignment.Center) {
        Text(label, style = MizType.chip, color = c.muted, modifier = Modifier.clip(CircleShape).background(c.fill).padding(horizontal = 12.dp, vertical = 5.dp))
    }
}

private val timeFormat: DateTimeFormatter = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)

@Composable
private fun MessageRow(ui: ChatUi, row: Item.Msg, byId: Map<Long, ChatMessage>, myId: String, onActions: (ChatMessage) -> Unit) {
    val c = Miz.colors
    val m = row.message
    val name = ui.nameOf(m.authorId)
    val person = ui.people[m.authorId]
    Row(
        Modifier.fillMaxWidth()
            .pointerInput(m.id) { detectTapGestures(onLongPress = { onActions(m) }) }
            .semantics { onLongClick(label = "Message actions") { onActions(m); true } }
            .padding(top = if (row.first) 8.dp else 0.dp, bottom = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (row.first) MizAvatar(name, person?.avatarUrl, size = 36.dp) else Box(Modifier.size(36.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (row.first) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                    Text(name, style = MizType.rowTitle, color = if (m.authorId == myId) c.tintText else c.label, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                    Text(timeText(m.createdAt), style = MizType.foot, color = c.muted)
                }
            }
            m.replyTo?.let { id ->
                val original = byId[id]
                Text(
                    if (original == null) "Replying to an earlier message" else "Replying to ${ui.nameOf(original.authorId)}: ${original.content.take(80)}",
                    style = MizType.foot, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clip(CircleShape).background(c.fill).padding(horizontal = 10.dp, vertical = 3.dp),
                )
            }
            if (m.content.isNotBlank()) {
                Text(linked(m.content, m.editedAt != null, c.tintText, c.muted), style = MizType.body, color = c.label)
            }
            if (m.attachmentCount > 0) {
                Text(
                    if (m.attachmentCount == 1) "1 attachment. Open the website to view it." else "${m.attachmentCount} attachments. Open the website to view them.",
                    style = MizType.foot, color = c.muted,
                )
            }
        }
    }
}

private fun timeText(iso: String): String {
    val at: Instant = Timeline.instant(iso)
    return timeFormat.format(at.atZone(ZoneId.systemDefault()))
}

/** Message text with http(s) links made tappable and a quiet "(edited)" tail. */
private fun linked(text: String, edited: Boolean, linkColor: androidx.compose.ui.graphics.Color, muted: androidx.compose.ui.graphics.Color): AnnotatedString = buildAnnotatedString {
    for (part in LinkSplitter.split(text)) {
        val href = part.href
        if (href == null) append(part.text)
        else withLink(LinkAnnotation.Url(href, TextLinkStyles(SpanStyle(color = linkColor, textDecoration = TextDecoration.Underline)))) { append(part.text) }
    }
    if (edited) { pushStyle(SpanStyle(color = muted)); append("  (edited)"); pop() }
}

@Composable
private fun Composer(ui: ChatUi, vm: ChatViewModel, modifier: Modifier = Modifier) {
    val c = Miz.colors
    val replyTo = ui.replyTo
    val label = when {
        ui.editing != null -> "Editing your message"
        replyTo != null -> "Replying to ${ui.nameOf(replyTo.authorId)}"
        else -> null
    }
    val canSend = MessageRules.error(ui.draft) == null && !ui.sending
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (label != null) {
            Row(Modifier.fillMaxWidth().clip(CircleShape).background(c.fill).padding(start = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(label, style = MizType.foot, color = c.soft, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                MizIconButton(IconKind.Close, "Cancel", vm::cancelComposerMode, flat = true)
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
            MizField(
                ui.draft, vm::setDraft, Modifier.weight(1f),
                placeholder = "Message #${ui.channel?.name.orEmpty()}", singleLine = false, minLines = 1, maxLines = 5, enabled = !ui.sending,
            )
            SendButton(enabled = canSend, busy = ui.sending, onClick = vm::submit)
        }
        if (ui.draft.length > MessageRules.MAX_LENGTH - 200) {
            val left = MessageRules.MAX_LENGTH - ui.draft.length
            Text(if (left >= 0) "$left characters left" else "${-left} characters too many", style = MizType.foot, color = if (left >= 0) c.muted else c.red, modifier = Modifier.padding(start = 6.dp))
        }
    }
}

@Composable
private fun SendButton(enabled: Boolean, busy: Boolean, onClick: () -> Unit) {
    val c = Miz.colors
    val source = remember { MutableInteractionSource() }
    Box(
        Modifier.size(48.dp)
            .pressScale(source, 0.9f)
            .alpha(if (enabled || busy) 1f else 0.4f)
            .clip(CircleShape).background(c.accent)
            .mizClickable(source, enabled = enabled && !busy, role = Role.Button, onClick = onClick)
            .semantics { contentDescription = "Send" },
        contentAlignment = Alignment.Center,
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(20.dp), color = c.onAccent, strokeWidth = 2.dp)
        else MizIcon(IconKind.Send, c.onAccent, size = 22.dp)
    }
}
