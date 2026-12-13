package com.mizaki.app.ui.profile

import com.mizaki.app.core.data.Profile
import com.mizaki.app.core.data.ProfileEdit
import com.mizaki.app.core.data.ProfileRules
import com.mizaki.app.design.ProfileAppearance

enum class ColorSlot { Background, Gradient, Accent }

/** The profile editor's state without any Android types, so its rules are unit-tested. */
data class EditForm(val original: Profile, val displayName: String, val bio: String, val appearance: ProfileAppearance) {
    val nameError: String? get() = ProfileRules.displayNameError(displayName)
    val bioError: String? get() = ProfileRules.bioError(bio)
    val dirty: Boolean get() = displayName.trim() != original.displayName || bio != original.bio || appearance != original.appearance
    val canSave: Boolean get() = dirty && nameError == null && bioError == null

    /** What the profile card shows while editing. An empty name keeps the saved one so the card never goes blank. */
    val preview: Profile get() = original.copy(displayName = displayName.trim().ifEmpty { original.displayName }, bio = bio, appearance = appearance)

    fun toEdit() = ProfileEdit(displayName, bio, appearance)

    fun color(slot: ColorSlot): String = when (slot) {
        ColorSlot.Background -> appearance.background
        ColorSlot.Gradient -> appearance.gradient
        ColorSlot.Accent -> appearance.accent
    }

    fun withColor(slot: ColorSlot, hex: String): EditForm = copy(appearance = when (slot) {
        ColorSlot.Background -> appearance.copy(background = hex)
        ColorSlot.Gradient -> appearance.copy(gradient = hex)
        ColorSlot.Accent -> appearance.copy(accent = hex)
    })

    /** After a successful save or a media change: the server's row becomes the baseline, typed text stays. */
    fun rebased(saved: Profile): EditForm = copy(original = saved)

    companion object {
        fun of(p: Profile) = EditForm(p, p.displayName, p.bio, p.appearance)
        val EFFECTS = listOf("none" to "Clean", "aurora" to "Aurora", "sparkle" to "Starlight", "grid" to "Tech grid")
        val LAYOUTS = listOf("classic" to "Classic", "wide" to "Wide", "compact" to "Compact")
    }
}

/** A line of feedback under the page title. */
data class UiMessage(val text: String, val error: Boolean)
