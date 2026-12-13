package com.mizaki.app.ui.profile

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.mizaki.app.core.data.MediaKind
import com.mizaki.app.core.data.ProfileMediaRules
import com.mizaki.app.core.data.ProfileRules
import com.mizaki.app.core.io.readUpTo
import com.mizaki.app.design.HslColor
import com.mizaki.app.design.Layout
import com.mizaki.app.design.hexToArgb
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.ButtonSize
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.GroupFooter
import com.mizaki.app.ui.components.GroupTitle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizAvatar
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizChip
import com.mizaki.app.ui.components.MizField
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizIconButton
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.MizSlider
import com.mizaki.app.ui.components.MizSwitch
import com.mizaki.app.ui.components.MizTile
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.components.ProfileCard
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun EditProfileScreen(vm: EditProfileViewModel, onBack: () -> Unit, modifier: Modifier = Modifier) {
    val ui by vm.state.collectAsState()
    val form = ui.form
    PageBox(modifier) { _, width ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            Row(Modifier.fillMaxWidth().padding(top = 4.dp)) { MizIconButton(IconKind.Back, "Back", onBack, flat = true) }
            PageHeader("Edit profile")
            ui.message?.let { MizBanner(it.text, kind = if (it.error) BannerKind.Error else BannerKind.Success) }
            if (Layout.profileTwoPane(width)) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(32.dp), verticalAlignment = Alignment.Top) {
                    ProfileCard(form.preview, Modifier.widthIn(min = 300.dp, max = 360.dp))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(20.dp)) { EditSections(vm, ui) }
                }
            } else {
                ProfileCard(form.preview)
                EditSections(vm, ui)
            }
        }
    }
}

@Composable
private fun EditSections(vm: EditProfileViewModel, ui: EditUi) {
    PicturesSection(vm, ui)
    DetailsSection(vm, ui)
    UsernameSection(vm, ui)
    ColorsSection(vm, ui)
    LookSection(vm, ui)
}

@Composable
private fun PicturesSection(vm: EditProfileViewModel, ui: EditUi) {
    val c = Miz.colors
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var picking by remember { mutableStateOf(MediaKind.Avatar) }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        val kind = picking
        scope.launch {
            // Read on a background thread, and never more than the limit: a picked file can be any size.
            val mime = context.contentResolver.getType(uri)
            val bytes = withContext(Dispatchers.IO) {
                runCatching { context.contentResolver.openInputStream(uri)?.use { it.readUpTo(kind.maxBytes.toInt()) } }.getOrNull()
            }
            vm.mediaPicked(kind, mime, bytes)
        }
    }
    fun pick(kind: MediaKind) {
        picking = kind
        picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
    }

    val p = ui.form.original
    Column {
        GroupTitle("Pictures")
        MizGroup {
            MizRow(
                title = "Avatar", sub = if (p.avatarUrl != null) "Shown on your profile" else "No picture yet", divider = true,
                tile = { MizAvatar(p.displayName.ifBlank { p.username }, p.avatarUrl, size = 40.dp) },
                trailing = { MediaButtons(MediaKind.Avatar, p.avatarUrl != null, ui, ::pick) { vm.removeMedia(MediaKind.Avatar) } },
            )
            MizRow(
                title = "Banner", sub = if (p.bannerUrl != null) "Shown behind your avatar" else "No banner yet", divider = false,
                tile = { MizTile(c.indigo, size = 40.dp) { MizIcon(IconKind.Image, Color.White, size = 20.dp) } },
                trailing = { MediaButtons(MediaKind.Banner, p.bannerUrl != null, ui, ::pick) { vm.removeMedia(MediaKind.Banner) } },
            )
        }
        GroupFooter("New pictures are checked by MIZAKI before they show on your profile. JPG, PNG, WebP or GIF. Avatars up to 5 MB, banners up to 10 MB.")
    }
}

@Composable
private fun MediaButtons(kind: MediaKind, has: Boolean, ui: EditUi, pick: (MediaKind) -> Unit, remove: () -> Unit) {
    val busy = ui.mediaBusy == kind
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
        MizButton("Change", { pick(kind) }, style = ButtonStyle.Tinted, size = ButtonSize.Sm, enabled = !ui.busy || busy, busy = busy)
        if (has) MizButton("Remove", remove, style = ButtonStyle.Danger, size = ButtonSize.Sm, enabled = !ui.busy)
    }
}

@Composable
private fun DetailsSection(vm: EditProfileViewModel, ui: EditUi) {
    val f = ui.form
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        GroupTitle("Details")
        MizField(
            f.displayName, vm::setName, label = "Display name", enabled = !ui.saving,
            hint = f.nameError ?: "${f.displayName.length}/${ProfileRules.DISPLAY_NAME_MAX}",
        )
        MizField(
            f.bio, vm::setBio, label = "Bio", enabled = !ui.saving, singleLine = false, minLines = 3, maxLines = 6,
            imeAction = ImeAction.Default,
            hint = f.bioError ?: "${f.bio.length}/${ProfileRules.BIO_MAX}",
        )
        MizButton("Save changes", vm::save, block = true, enabled = f.canSave && !ui.busy, busy = ui.saving)
    }
}

@Composable
private fun UsernameSection(vm: EditProfileViewModel, ui: EditUi) {
    var open by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    // Never rememberSaveable: the password must not be written into the saved instance state.
    var password by remember { mutableStateOf("") }
    // Clear the password as soon as the request finishes, whatever the result.
    LaunchedEffect(ui.usernameBusy) { if (!ui.usernameBusy) password = "" }
    LaunchedEffect(ui.form.original.username) {
        if (open && ProfileRules.cleanUsername(name) == ui.form.original.username) { open = false; name = "" }
    }

    val clean = ProfileRules.cleanUsername(name)
    val error = if (name.isBlank()) null else ProfileRules.usernameError(clean)
    Column {
        GroupTitle("Username")
        MizGroup {
            MizRow(
                title = "@${ui.form.original.username}", sub = "Changing it needs your password.", divider = open, chevron = !open,
                onClick = { open = !open },
                trailing = { if (open) MizIcon(IconKind.Close, Miz.colors.muted, size = 18.dp) },
            )
            if (open) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                    MizField(
                        name, { name = it }, label = "New username", placeholder = "3 to 20 letters, numbers or _",
                        hint = error ?: "Letters, numbers and underscores.", enabled = !ui.usernameBusy,
                    )
                    MizField(
                        password, { password = it }, label = "Current password", password = true, enabled = !ui.usernameBusy,
                        imeAction = ImeAction.Done, onDone = {
                            if (error == null && clean.isNotEmpty() && password.isNotEmpty()) vm.changeUsername(clean, password)
                        },
                    )
                    MizButton(
                        "Change username", { vm.changeUsername(clean, password) }, block = true,
                        enabled = error == null && clean.isNotEmpty() && password.isNotEmpty() && !ui.busy, busy = ui.usernameBusy,
                    )
                }
            }
        }
    }
}

@Composable
private fun ColorsSection(vm: EditProfileViewModel, ui: EditUi) {
    val c = Miz.colors
    val a = ui.form.appearance
    Column {
        GroupTitle("Colors and gradients")
        MizGroup {
            MizRow(
                title = "Custom colors", sub = if (a.colorsEnabled) "Your own background, gradient and accent" else "Following your MIZAKI theme",
                divider = false,
                trailing = { MizSwitch(a.colorsEnabled, { vm.setAppearance(a.copy(colorsEnabled = it)) }) },
            )
        }
        if (!a.colorsEnabled) {
            GroupFooter("Your profile uses the theme you picked in Settings. Turn on custom colors to make your own look.")
        } else {
            Column(Modifier.padding(top = 14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                ColorEditor("Background", ui.form.color(ColorSlot.Background), c.line) { vm.setColor(ColorSlot.Background, it) }
                ColorEditor("Gradient", ui.form.color(ColorSlot.Gradient), c.line) { vm.setColor(ColorSlot.Gradient, it) }
                ColorEditor("Accent", ui.form.color(ColorSlot.Accent), c.line) { vm.setColor(ColorSlot.Accent, it) }
            }
        }
    }
}

/** Hue, saturation and brightness sliders plus the website's twelve suggested colors and a hex box. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ColorEditor(label: String, hex: String, outline: Color, onChange: (String) -> Unit) {
    val c = Miz.colors
    // Sliders keep their own position while dragging; hex is derived (and rounded) from it, like the website.
    var hsl by remember { mutableStateOf(HslColor.hexToHsl(hex)) }
    LaunchedEffect(hex) { if (HslColor.hslToHex(hsl.first.toDouble(), hsl.second.toDouble(), hsl.third.toDouble()) != hex) hsl = HslColor.hexToHsl(hex) }
    var typed by remember { mutableStateOf(hex) }
    LaunchedEffect(hex) { typed = hex }
    fun push(h: Int, s: Int, l: Int) {
        hsl = Triple(h, s, l)
        onChange(HslColor.hslToHex(h.toDouble(), s.toDouble(), l.toDouble()))
    }

    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(c.panel).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(label, style = MizType.headline, color = c.label, modifier = Modifier.weight(1f))
            Box(
                Modifier.size(28.dp).clip(CircleShape).background(Color(hexToArgb(hex))).border(1.dp, outline, CircleShape)
                    .semantics { contentDescription = "$label color preview" },
            )
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            for (preset in HslColor.presets) {
                val selected = preset.equals(hex, ignoreCase = true)
                Box(
                    Modifier.size(32.dp).clip(CircleShape).background(Color(hexToArgb(preset)))
                        .border(if (selected) 3.dp else 1.dp, if (selected) c.accent else outline, CircleShape)
                        .clickable(role = Role.Button) { onChange(preset) }
                        .semantics { contentDescription = "$label $preset" + if (selected) ", selected" else "" },
                )
            }
        }
        SliderRow("Hue", hsl.first.toFloat(), 0f..360f, "$label hue") { push(it.toInt(), hsl.second, hsl.third) }
        SliderRow("Saturation", hsl.second.toFloat(), 0f..100f, "$label saturation") { push(hsl.first, it.toInt(), hsl.third) }
        SliderRow("Brightness", hsl.third.toFloat(), 5f..95f, "$label brightness") { push(hsl.first, hsl.second, it.toInt()) }
        MizField(
            typed, { v ->
                typed = v
                HslColor.parseHexInput(v)?.let(onChange)
            }, label = "Hex", placeholder = "#b8a2ff",
            hint = if (typed.isBlank() || HslColor.parseHexInput(typed) != null) null else "Use 6 hex digits, like #b8a2ff.",
        )
    }
}

@Composable
private fun SliderRow(label: String, value: Float, range: ClosedFloatingPointRange<Float>, description: String, onChange: (Float) -> Unit) {
    val c = Miz.colors
    Column {
        Row(Modifier.fillMaxWidth()) {
            Text(label, style = MizType.sub, color = c.muted, modifier = Modifier.weight(1f))
            Text(value.toInt().toString(), style = MizType.sub, color = c.muted)
        }
        MizSlider(value, onChange, range, description)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LookSection(vm: EditProfileViewModel, ui: EditUi) {
    val a = ui.form.appearance
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Column {
            GroupTitle("Atmosphere")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((value, label) in EditForm.EFFECTS) MizChip(label, a.effect == value, { vm.setAppearance(a.copy(effect = value)) })
            }
        }
        Column {
            GroupTitle("Layout")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((value, label) in EditForm.LAYOUTS) MizChip(label, a.layout == value, { vm.setAppearance(a.copy(layout = value)) })
            }
        }
        Column {
            GroupTitle("Corner shape  ${a.radius}")
            MizSlider(a.radius.toFloat(), { vm.setAppearance(a.copy(radius = it.toInt())) }, 12f..36f, "Profile corner radius", steps = 23)
        }
        MizButton("Save changes", vm::save, block = true, enabled = ui.form.canSave && !ui.busy, busy = ui.saving)
    }
}
