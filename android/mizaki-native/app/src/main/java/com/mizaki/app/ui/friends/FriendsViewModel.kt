package com.mizaki.app.ui.friends

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.FriendLists
import com.mizaki.app.core.data.FriendsApi
import com.mizaki.app.core.data.Person
import com.mizaki.app.core.data.userMessage
import com.mizaki.app.ui.profile.UiMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class FriendsUi(
    val loading: Boolean = true,
    val loadError: String? = null,
    val lists: FriendLists = FriendLists.Empty,
    val query: String = "",
    val results: List<Person> = emptyList(),
    val searching: Boolean = false,
    /** Person ids or friendship ids with a request in flight, so a button can't be tapped twice. */
    val busy: Set<String> = emptySet(),
    val message: UiMessage? = null,
) {
    val incomingCount get() = lists.incoming.size
}

private const val DUPLICATE = "A request or friendship with this member already exists."

class FriendsViewModel(private val auth: AuthRepository, private val api: FriendsApi) : ViewModel() {
    private val _state = MutableStateFlow(FriendsUi())
    val state: StateFlow<FriendsUi> = _state
    private var searchJob: Job? = null

    init { refresh() }

    /** Called on start, when the tab opens and on a timer. A silent refresh keeps the list on screen. */
    fun refresh(silent: Boolean = false) {
        if (!silent) _state.update { it.copy(loading = it.lists.isEmpty, loadError = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val lists = withContext(Dispatchers.IO) { api.list(session) }
                _state.update { it.copy(loading = false, loadError = null, lists = lists) }
            } catch (e: DataException) {
                // A failed background refresh must not wipe a list that is already showing.
                if (!silent || _state.value.lists.isEmpty) _state.update { it.copy(loading = false, loadError = e.userMessage()) }
            }
        }
    }

    fun setQuery(q: String) {
        _state.update { it.copy(query = q, message = null) }
        searchJob?.cancel()
        if (FriendsApi.cleanSearch(q).length < 2) {
            _state.update { it.copy(results = emptyList(), searching = false) }
            return
        }
        searchJob = viewModelScope.launch {
            delay(300) // wait for a pause in typing, like the website's debounce
            _state.update { it.copy(searching = true) }
            val session = auth.validSession() ?: return@launch
            try {
                val found = withContext(Dispatchers.IO) { api.search(session, q) }
                _state.update { it.copy(results = found, searching = false) }
            } catch (e: DataException) {
                _state.update { it.copy(results = emptyList(), searching = false, message = UiMessage(e.userMessage(), true)) }
            }
        }
    }

    fun add(person: Person) = act(person.id, "Request sent to ${person.displayName}.") { s -> api.sendRequest(s, person.id) }
    fun accept(friendshipId: String, name: String) = act(friendshipId, "You and $name are now friends.") { s -> api.accept(s, friendshipId) }
    fun remove(friendshipId: String, done: String) = act(friendshipId, done) { s -> api.remove(s, friendshipId) }

    private fun act(key: String, success: String, call: (com.mizaki.app.core.auth.Session) -> Unit) {
        if (key in _state.value.busy) return
        _state.update { it.copy(busy = it.busy + key, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                withContext(Dispatchers.IO) { call(session) }
                val lists = withContext(Dispatchers.IO) { api.list(session) }
                _state.update { it.copy(busy = it.busy - key, lists = lists, message = UiMessage(success, false)) }
            } catch (e: DataException) {
                _state.update { it.copy(busy = it.busy - key, message = UiMessage(e.userMessage(DUPLICATE), true)) }
            }
        }
    }

    fun dismissMessage() = _state.update { it.copy(message = null) }

    class Factory(private val auth: AuthRepository, private val api: FriendsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = FriendsViewModel(auth, api) as T
    }
}
