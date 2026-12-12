package com.mizaki.app.ui.achievements

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.data.AchievementCard
import com.mizaki.app.core.data.AchievementsApi
import com.mizaki.app.core.data.AchievementsModel
import com.mizaki.app.core.data.DataException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

sealed interface AchievementsLoad {
    data object Loading : AchievementsLoad
    data class Failed(val message: String) : AchievementsLoad
    data class Ready(val cards: List<AchievementCard>) : AchievementsLoad
}

data class AchievementsUi(
    val load: AchievementsLoad = AchievementsLoad.Loading,
    val search: String = "",
    val category: String = "All",
    val unlockedOnly: Boolean = false,
)

class AchievementsViewModel(private val auth: AuthRepository, private val api: AchievementsApi) : ViewModel() {
    private val _state = MutableStateFlow(AchievementsUi())
    val state: StateFlow<AchievementsUi> = _state

    init { reload() }

    fun reload() {
        _state.update { it.copy(load = AchievementsLoad.Loading) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            val result = try {
                AchievementsLoad.Ready(withContext(Dispatchers.IO) { api.load(session) })
            } catch (e: DataException) {
                AchievementsLoad.Failed(
                    when (e.kind) {
                        DataException.Kind.Network -> "Can't reach MIZAKI. Check your connection."
                        DataException.Kind.Unauthorized -> "Your session was rejected. Sign out and sign in again."
                        else -> "MIZAKI had a problem loading achievements."
                    }
                )
            }
            _state.update { it.copy(load = result) }
        }
    }

    fun setSearch(v: String) = _state.update { it.copy(search = v) }
    fun setCategory(v: String) = _state.update { it.copy(category = v) }
    fun setUnlockedOnly(v: Boolean) = _state.update { it.copy(unlockedOnly = v) }

    class Factory(private val auth: AuthRepository, private val api: AchievementsApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = AchievementsViewModel(auth, api) as T
    }
}
