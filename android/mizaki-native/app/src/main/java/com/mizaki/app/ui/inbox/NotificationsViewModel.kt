package com.mizaki.app.ui.inbox

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.NotificationItem
import com.mizaki.app.core.data.NotificationsApi
import com.mizaki.app.core.data.userMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class InboxUi(
    val loading: Boolean = true,
    val error: String? = null,
    val items: List<NotificationItem> = emptyList(),
    val marking: Boolean = false,
) {
    val unread get() = items.count { !it.read }
}

class NotificationsViewModel(private val auth: AuthRepository, private val api: NotificationsApi) : ViewModel() {
    private val _state = MutableStateFlow(InboxUi())
    val state: StateFlow<InboxUi> = _state

    init { refresh() }

    fun refresh(silent: Boolean = false) {
        if (!silent) _state.update { it.copy(loading = it.items.isEmpty(), error = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val items = withContext(Dispatchers.IO) { api.list(session) }
                _state.update { it.copy(loading = false, error = null, items = items) }
            } catch (e: DataException) {
                if (!silent || _state.value.items.isEmpty()) _state.update { it.copy(loading = false, error = e.userMessage()) }
            }
        }
    }

    fun markAllRead() {
        if (_state.value.marking || _state.value.unread == 0) return
        _state.update { it.copy(marking = true) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                withContext(Dispatchers.IO) { api.markRead(session, null) }
                // Show them read at once; the next refresh confirms it.
                _state.update { s -> s.copy(marking = false, items = s.items.map { it.copy(read = true) }) }
            } catch (e: DataException) {
                _state.update { it.copy(marking = false, error = e.userMessage()) }
            }
        }
    }

    class Factory(private val auth: AuthRepository, private val api: NotificationsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = NotificationsViewModel(auth, api) as T
    }
}
