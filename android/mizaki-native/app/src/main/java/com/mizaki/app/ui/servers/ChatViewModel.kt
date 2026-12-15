package com.mizaki.app.ui.servers

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.chat.Timeline
import com.mizaki.app.core.data.Channel
import com.mizaki.app.core.data.ChatApi
import com.mizaki.app.core.data.ChatMessage
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.MessageRules
import com.mizaki.app.core.data.Person
import com.mizaki.app.core.data.Server
import com.mizaki.app.core.data.ServerMember
import com.mizaki.app.core.data.ServersApi
import com.mizaki.app.core.data.userMessage
import com.mizaki.app.ui.profile.UiMessage
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class ChatUi(
    val loading: Boolean = true,
    val loadError: String? = null,
    val server: Server? = null,
    val channels: List<Channel> = emptyList(),
    val channelId: String? = null,
    val messages: List<ChatMessage> = emptyList(),
    val messagesLoading: Boolean = false,
    val hasOlder: Boolean = false,
    val loadingOlder: Boolean = false,
    val people: Map<String, Person> = emptyMap(),
    val members: Map<String, ServerMember> = emptyMap(),
    /** The owner, or a member whose role may delete other people's messages. */
    val canModerate: Boolean = false,
    val draft: String = "",
    val replyTo: ChatMessage? = null,
    val editing: ChatMessage? = null,
    val sending: Boolean = false,
    val notice: UiMessage? = null,
    /** True after two polls in a row failed, so the screen can say it is trying to reconnect. */
    val offline: Boolean = false,
) {
    val channel get() = channels.firstOrNull { it.id == channelId }

    /** The name shown for an author: nickname in this server, else display name, else username. */
    fun nameOf(userId: String): String {
        members[userId]?.nickname?.takeIf { it.isNotBlank() }?.let { return it }
        val p = people[userId] ?: return "Member"
        return p.displayName.ifBlank { p.username }.ifBlank { "Member" }
    }
}

/** One server's chat. Updates arrive by polling for now: the screen calls [poll] every few seconds while it is visible. */
class ChatViewModel(
    private val auth: AuthRepository,
    private val servers: ServersApi,
    private val chat: ChatApi,
    private val serverId: String,
    private val myId: String,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) : ViewModel() {
    private val _state = MutableStateFlow(ChatUi())
    val state: StateFlow<ChatUi> = _state
    private var polls = 0
    private var failures = 0

    init { load() }

    fun load() {
        _state.update { it.copy(loading = it.server == null, loadError = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val loaded = withContext(io) {
                    val server = servers.get(session, serverId) ?: throw DataException(DataException.Kind.NotFound, "That server isn't available.")
                    val channels = servers.channels(session, serverId)
                    val members = servers.members(session, serverId)
                    val roles = servers.roles(session, serverId)
                    val mine = members.firstOrNull { it.userId == myId }
                    val role = roles.firstOrNull { it.id == mine?.roleId }
                    val moderator = server.ownerId == myId || role?.canDeleteMessages == true || role?.canManageServer == true
                    Loaded(server, channels, members.associateBy { it.userId }, moderator)
                }
                _state.update { it.copy(loading = false, server = loaded.server, channels = loaded.channels, members = loaded.members, canModerate = loaded.moderator) }
                val keep = _state.value.channelId?.takeIf { id -> loaded.channels.any { it.id == id } }
                val first = keep ?: loaded.channels.firstOrNull()?.id
                if (first != null) openChannel(first, force = keep == null)
            } catch (e: DataException) {
                _state.update { it.copy(loading = false, loadError = e.userMessage()) }
            }
        }
    }

    private class Loaded(val server: Server, val channels: List<Channel>, val members: Map<String, ServerMember>, val moderator: Boolean)

    fun openChannel(id: String, force: Boolean = false) {
        if (!force && _state.value.channelId == id) return
        polls = 0; failures = 0
        _state.update {
            it.copy(channelId = id, messages = emptyList(), messagesLoading = true, hasOlder = false, replyTo = null, editing = null, draft = "", notice = null, offline = false)
        }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val page = withContext(io) { chat.latest(session, id) }
                if (_state.value.channelId != id) return@launch
                _state.update { it.copy(messagesLoading = false, messages = page, hasOlder = page.size >= MessageRules.PAGE_SIZE) }
                loadPeople(page)
            } catch (e: DataException) {
                if (_state.value.channelId == id) _state.update { it.copy(messagesLoading = false, notice = UiMessage(e.userMessage(), true)) }
            }
        }
    }

    fun loadOlder() {
        val ui = _state.value
        val channel = ui.channelId ?: return
        val oldest = ui.messages.firstOrNull() ?: return
        if (!ui.hasOlder || ui.loadingOlder) return
        _state.update { it.copy(loadingOlder = true) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val page = withContext(io) { chat.before(session, channel, oldest.id) }
                if (_state.value.channelId != channel) return@launch
                _state.update { it.copy(loadingOlder = false, messages = Timeline.merge(it.messages, page), hasOlder = page.size >= MessageRules.PAGE_SIZE) }
                loadPeople(page)
            } catch (e: DataException) {
                _state.update { it.copy(loadingOlder = false, notice = UiMessage(e.userMessage(), true)) }
            }
        }
    }

    /**
     * One round of "what is new". Most rounds ask for messages after the newest one; every fifth also re-reads the
     * newest page so edits and deletions made by other people appear. Failures are silent until two happen in a row.
     */
    suspend fun poll() {
        val ui = _state.value
        val channel = ui.channelId ?: return
        if (ui.messagesLoading || ui.loading) return
        val session = auth.validSession() ?: return
        val newestAtRequest = ui.messages.lastOrNull()?.id ?: 0L
        polls++
        try {
            val refreshWindow = polls % 5 == 0
            val fresh = withContext(io) {
                if (refreshWindow) chat.latest(session, channel) else chat.after(session, channel, ui.messages.lastOrNull()?.id ?: 0L)
            }
            if (_state.value.channelId != channel) return
            failures = 0
            _state.update {
                it.copy(offline = false, messages = if (refreshWindow) Timeline.reconcile(it.messages, fresh, newestAtRequest) else Timeline.merge(it.messages, fresh))
            }
            loadPeople(fresh)
        } catch (e: DataException) {
            failures++
            if (failures >= 2 && !_state.value.offline) _state.update { it.copy(offline = true) }
        }
    }

    private suspend fun loadPeople(messages: List<ChatMessage>) {
        val known = _state.value.people.keys
        val missing = messages.map { it.authorId }.filter { it !in known }.distinct()
        if (missing.isEmpty()) return
        val session = auth.validSession() ?: return
        val found = try { withContext(io) { chat.people(session, missing) } } catch (e: DataException) { return }
        if (found.isNotEmpty()) _state.update { it.copy(people = it.people + found) }
    }

    fun setDraft(text: String) = _state.update { it.copy(draft = text.take(MessageRules.MAX_LENGTH + 200)) }
    fun startReply(m: ChatMessage) = _state.update { it.copy(replyTo = m, editing = null, notice = null) }
    fun startEdit(m: ChatMessage) = _state.update { it.copy(editing = m, replyTo = null, draft = m.content, notice = null) }
    fun cancelComposerMode() = _state.update { it.copy(replyTo = null, editing = null, draft = if (it.editing != null) "" else it.draft) }

    /** Sends the draft, or saves the edit. The draft stays in the box if anything goes wrong. */
    fun submit() {
        val ui = _state.value
        val channel = ui.channelId ?: return
        if (ui.sending) return
        MessageRules.error(ui.draft)?.let { msg -> _state.update { it.copy(notice = UiMessage(msg, true)) }; return }
        val text = ui.draft
        val editing = ui.editing
        val replyTo = ui.replyTo
        _state.update { it.copy(sending = true, notice = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val saved = withContext(io) {
                    if (editing != null) chat.edit(session, editing.id, text) else chat.send(session, channel, text, replyTo?.id)
                }
                _state.update {
                    if (it.channelId != channel) it.copy(sending = false)
                    else it.copy(sending = false, draft = "", replyTo = null, editing = null, messages = Timeline.merge(it.messages, listOf(saved)))
                }
                loadPeople(listOf(saved))
            } catch (e: DataException) {
                // After a dropped connection the message may have arrived anyway, so don't invite a blind retry.
                val text2 = if (e.kind == DataException.Kind.Network && editing == null) "Couldn't confirm the message was sent. Look at the chat before sending it again." else e.userMessage()
                _state.update { it.copy(sending = false, notice = UiMessage(text2, true)) }
            }
        }
    }

    fun delete(m: ChatMessage) {
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                withContext(io) { chat.delete(session, m.id) }
                _state.update { it.copy(messages = it.messages.filter { x -> x.id != m.id }, replyTo = it.replyTo?.takeIf { r -> r.id != m.id }, editing = it.editing?.takeIf { r -> r.id != m.id }, notice = UiMessage("Message deleted.", false)) }
            } catch (e: DataException) {
                _state.update { it.copy(notice = UiMessage(e.userMessage(), true)) }
            }
        }
    }

    fun dismissNotice() = _state.update { it.copy(notice = null) }
    fun showInfo(text: String) = _state.update { it.copy(notice = UiMessage(text, false)) }

    class Factory(
        private val auth: AuthRepository, private val servers: ServersApi, private val chat: ChatApi,
        private val serverId: String, private val myId: String,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ChatViewModel(auth, servers, chat, serverId, myId) as T
    }
}
