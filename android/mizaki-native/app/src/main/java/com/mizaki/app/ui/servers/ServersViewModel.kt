package com.mizaki.app.ui.servers

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.Server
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

data class ServersUi(
    val loading: Boolean = true,
    val loadError: String? = null,
    val mine: List<Server> = emptyList(),
    val discover: List<Server> = emptyList(),
    /** Server ids, or "create" / "join", with a request in flight. */
    val busy: Set<String> = emptySet(),
    val message: UiMessage? = null,
) {
    /** Public servers the member is not in yet. */
    val discoverable get() = discover.filter { d -> mine.none { it.id == d.id } }
}

class ServersViewModel(
    private val auth: AuthRepository,
    private val api: ServersApi,
    private val io: CoroutineDispatcher = Dispatchers.IO,
) : ViewModel() {
    private val _state = MutableStateFlow(ServersUi())
    val state: StateFlow<ServersUi> = _state

    init { refresh() }

    fun refresh(silent: Boolean = false) {
        if (!silent) _state.update { it.copy(loading = it.mine.isEmpty() && it.discover.isEmpty(), loadError = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val (mine, discover) = withContext(io) { api.mine(session) to api.discover(session) }
                _state.update { it.copy(loading = false, loadError = null, mine = mine, discover = discover) }
            } catch (e: DataException) {
                if (!silent || _state.value.mine.isEmpty()) _state.update { it.copy(loading = false, loadError = e.userMessage()) }
            }
        }
    }

    fun create(name: String, description: String, isPublic: Boolean, onDone: (String) -> Unit) =
        act("create", "Server created.", { s -> api.create(s, name, description, isPublic) }, onDone)

    /** [invite] is a code or a pasted link. */
    fun join(invite: String, onDone: (String) -> Unit) = act("join", "You joined the server.", { s -> api.join(s, invite) }, onDone)

    fun joinPublic(server: Server, onDone: (String) -> Unit) = act(server.id, "You joined ${server.name}.", { s -> api.join(s, server.inviteCode) }, onDone)

    fun leave(server: Server) {
        if (server.id in _state.value.busy) return
        _state.update { it.copy(busy = it.busy + server.id, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                withContext(io) { api.leave(session, server.id) }
                val mine = withContext(io) { api.mine(session) }
                _state.update { it.copy(busy = it.busy - server.id, mine = mine, message = UiMessage("You left ${server.name}.", false)) }
            } catch (e: DataException) {
                _state.update { it.copy(busy = it.busy - server.id, message = UiMessage(e.userMessage(), true)) }
            }
        }
    }

    private fun act(key: String, success: String, call: (Session) -> String, onDone: (String) -> Unit) {
        if (key in _state.value.busy) return
        _state.update { it.copy(busy = it.busy + key, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val id = withContext(io) { call(session) }
                val mine = runCatching { withContext(io) { api.mine(session) } }.getOrNull()
                _state.update { it.copy(busy = it.busy - key, mine = mine ?: it.mine, message = UiMessage(success, false)) }
                onDone(id)
            } catch (e: DataException) {
                _state.update { it.copy(busy = it.busy - key, message = UiMessage(e.userMessage("You are already in that server."), true)) }
            }
        }
    }

    fun dismissMessage() = _state.update { it.copy(message = null) }

    class Factory(private val auth: AuthRepository, private val api: ServersApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = ServersViewModel(auth, api) as T
    }
}
