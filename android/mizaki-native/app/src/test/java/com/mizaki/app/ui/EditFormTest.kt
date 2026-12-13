package com.mizaki.app.ui

import com.mizaki.app.core.data.Profile
import com.mizaki.app.design.HslColor
import com.mizaki.app.design.ProfileAppearance
import com.mizaki.app.ui.profile.ColorSlot
import com.mizaki.app.ui.profile.EditForm
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EditFormTest {
    private val profile = Profile("u1", "kyo", "Kyo", "hello", null, null, null, ProfileAppearance.Default, null, false, null)

    @Test fun anUntouchedFormCannotBeSaved() {
        val f = EditForm.of(profile)
        assertFalse(f.dirty); assertFalse(f.canSave)
    }

    @Test fun editsMakeItDirtyAndSavable() {
        assertTrue(EditForm.of(profile).copy(displayName = "Kyo K").canSave)
        assertTrue(EditForm.of(profile).copy(bio = "new").canSave)
        assertTrue(EditForm.of(profile).withColor(ColorSlot.Accent, "#78b7ff").canSave)
    }

    @Test fun surroundingSpacesAloneAreNotAChange() {
        assertFalse(EditForm.of(profile).copy(displayName = "  Kyo ").dirty)
    }

    @Test fun invalidTextBlocksSavingAndSaysWhy() {
        val empty = EditForm.of(profile).copy(displayName = "  ")
        assertEquals("Enter a display name.", empty.nameError); assertFalse(empty.canSave)
        val long = EditForm.of(profile).copy(bio = "x".repeat(161))
        assertEquals("Use 160 characters or fewer.", long.bioError); assertFalse(long.canSave)
        assertNull(EditForm.of(profile).nameError)
    }

    @Test fun previewKeepsTheSavedNameWhileTheFieldIsEmpty() {
        assertEquals("Kyo", EditForm.of(profile).copy(displayName = "").preview.displayName)
        assertEquals("New", EditForm.of(profile).copy(displayName = " New ").preview.displayName)
    }

    @Test fun colorSlotsChangeOnlyTheirOwnColor() {
        val f = EditForm.of(profile).withColor(ColorSlot.Background, "#000000")
        assertEquals("#000000", f.color(ColorSlot.Background))
        assertEquals(ProfileAppearance.Default.gradient, f.color(ColorSlot.Gradient))
        assertEquals(ProfileAppearance.Default.accent, f.color(ColorSlot.Accent))
    }

    @Test fun savingRebasesTheBaselineAndKeepsWhatWasTyped() {
        val edited = EditForm.of(profile).copy(displayName = "Kyo K")
        val saved = edited.rebased(profile.copy(displayName = "Kyo K"))
        assertFalse(saved.dirty)
        assertEquals("Kyo K", saved.displayName)
    }

    @Test fun effectsAndLayoutsAreTheWebsiteValues() {
        assertEquals(listOf("none", "aurora", "sparkle", "grid"), EditForm.EFFECTS.map { it.first })
        assertEquals(listOf("classic", "wide", "compact"), EditForm.LAYOUTS.map { it.first })
        for ((value, _) in EditForm.EFFECTS) assertEquals(value, ProfileAppearance.fromRaw(null, null, null, null, value, null, null).effect)
        for ((value, _) in EditForm.LAYOUTS) assertEquals(value, ProfileAppearance.fromRaw(null, null, null, null, null, value, null).layout)
    }

    @Test fun hexInputIsForgiving() {
        assertEquals("#b8a2ff", HslColor.parseHexInput("B8A2FF"))
        assertEquals("#b8a2ff", HslColor.parseHexInput("  #b8a2ff "))
        assertNull(HslColor.parseHexInput("#b8a2f"))
        assertNull(HslColor.parseHexInput("#b8a2fg"))
        assertNull(HslColor.parseHexInput(""))
    }
}
