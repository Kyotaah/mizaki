package com.mizaki.app.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.userMessage
import com.mizaki.app.core.data.Profile
import com.mizaki.app.core.data.ProfileApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

sealed interface ProfileUi {
    data object Loading : ProfileUi
    data class Ready(val profile: Profile) : ProfileUi
    data class Failed(val message: String) : ProfileUi
}

class HomeViewModel(private val auth: AuthRepository, private val api: ProfileApi) : ViewModel() {
    private val _state = MutableStateFlow<ProfileUi>(ProfileUi.Loading)
    val state: StateFlow<ProfileUi> = _state

    init { load() }

    fun load() {
        _state.value = ProfileUi.Loading
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch // signed out: root swaps screens
            _state.value = try {
                ProfileUi.Ready(withContext(Dispatchers.IO) { api.fetchProfile(session) })
            } catch (e: DataException) {
                ProfileUi.Failed(
                    if (e.kind == DataException.Kind.NotFound) "Your profile row is missing. Open the website once to finish setup."
                    else e.userMessage()
                )
            }
        }
    }

    /** Called by the editor after a save so Home and Profile show the new values without another request. */
    fun applyProfile(profile: com.mizaki.app.core.data.Profile) { _state.value = ProfileUi.Ready(profile) }

    class Factory(private val auth: AuthRepository, private val api: ProfileApi) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = HomeViewModel(auth, api) as T
    }
}
