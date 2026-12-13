package com.mizaki.app.ui.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.data.DataException
import com.mizaki.app.core.data.MediaKind
import com.mizaki.app.core.data.Profile
import com.mizaki.app.core.data.ProfileApi
import com.mizaki.app.core.data.userMessage
import com.mizaki.app.design.ProfileAppearance
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class EditUi(
    val form: EditForm,
    val saving: Boolean = false,
    val usernameBusy: Boolean = false,
    val mediaBusy: MediaKind? = null,
    val message: UiMessage? = null,
) {
    val busy get() = saving || usernameBusy || mediaBusy != null
}

/** [onProfile] hands every confirmed server row back to Home and Profile. */
class EditProfileViewModel(
    private val auth: AuthRepository,
    private val api: ProfileApi,
    initial: Profile,
    private val onProfile: (Profile) -> Unit,
) : ViewModel() {
    private val _state = MutableStateFlow(EditUi(EditForm.of(initial)))
    val state: StateFlow<EditUi> = _state

    fun setName(v: String) = edit { it.copy(displayName = v) }
    fun setBio(v: String) = edit { it.copy(bio = v) }
    fun setAppearance(a: ProfileAppearance) = edit { it.copy(appearance = a) }
    fun setColor(slot: ColorSlot, hex: String) = edit { it.withColor(slot, hex) }
    fun dismissMessage() = _state.update { it.copy(message = null) }

    private fun edit(change: (EditForm) -> EditForm) = _state.update { it.copy(form = change(it.form), message = null) }

    fun save() {
        val s = _state.value
        if (s.busy || !s.form.canSave) return
        _state.update { it.copy(saving = true, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val saved = withContext(Dispatchers.IO) { api.updateProfile(session, s.form.toEdit()) }
                onProfile(saved)
                _state.update { it.copy(saving = false, form = it.form.rebased(saved), message = UiMessage("Profile saved.", false)) }
            } catch (e: DataException) {
                fail(e) { it.copy(saving = false) }
            }
        }
    }

    fun changeUsername(username: String, password: String) {
        if (_state.value.busy) return
        _state.update { it.copy(usernameBusy = true, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val name = withContext(Dispatchers.IO) { api.changeUsername(session, username, password) }
                val updated = _state.value.form.original.copy(username = name)
                onProfile(updated)
                _state.update { it.copy(usernameBusy = false, form = it.form.rebased(updated), message = UiMessage("Your username is now @$name.", false)) }
            } catch (e: DataException) {
                fail(e) { it.copy(usernameBusy = false) }
            }
        }
    }

    /** [bytes] is null when the file was larger than the limit, so it was never fully read. */
    fun mediaPicked(kind: MediaKind, mime: String?, bytes: ByteArray?) {
        if (_state.value.busy) return
        if (bytes == null) {
            _state.update { it.copy(message = UiMessage("Maximum ${kind.maxBytes / (1024 * 1024)} MB for ${kind.field} images.", true)) }
            return
        }
        _state.update { it.copy(mediaBusy = kind, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val url = withContext(Dispatchers.IO) { api.uploadMedia(session, kind, mime, bytes) }
                val updated = when (kind) {
                    MediaKind.Avatar -> _state.value.form.original.copy(avatarUrl = url)
                    MediaKind.Banner -> _state.value.form.original.copy(bannerUrl = url)
                }
                onProfile(updated)
                _state.update {
                    it.copy(
                        mediaBusy = null,
                        form = it.form.rebased(updated),
                        message = UiMessage("${kind.label} updated and published.", false),
                    )
                }
            } catch (e: DataException) {
                fail(e) { it.copy(mediaBusy = null) }
            }
        }
    }

    fun removeMedia(kind: MediaKind) {
        if (_state.value.busy) return
        _state.update { it.copy(mediaBusy = kind, message = null) }
        viewModelScope.launch {
            val session = auth.validSession() ?: return@launch
            try {
                val saved = withContext(Dispatchers.IO) { api.removeMedia(session, kind) }
                onProfile(saved)
                _state.update { it.copy(mediaBusy = null, form = it.form.rebased(saved), message = UiMessage("${kind.label} removed.", false)) }
            } catch (e: DataException) {
                fail(e) { it.copy(mediaBusy = null) }
            }
        }
    }

    private fun fail(e: DataException, reset: (EditUi) -> EditUi) =
        _state.update { reset(it).copy(message = UiMessage(e.userMessage(), true)) }

    class Factory(
        private val auth: AuthRepository, private val api: ProfileApi, private val initial: Profile, private val onProfile: (Profile) -> Unit,
    ) : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST")
        override fun <T : ViewModel> create(modelClass: Class<T>): T = EditProfileViewModel(auth, api, initial, onProfile) as T
    }
}
