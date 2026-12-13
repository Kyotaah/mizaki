package com.mizaki.app.ui.settings

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.widget.Toast

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mizaki.app.BuildConfig
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.PresenceApi
import com.mizaki.app.core.update.AppUpdateState
import com.mizaki.app.core.update.UpdateChecker
import com.mizaki.app.core.prefs.PrefsRepository
import com.mizaki.app.design.Accents
import com.mizaki.app.design.ThemeId
import com.mizaki.app.ui.LocalBottomInset
import com.mizaki.app.ui.PageBox
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.GroupFooter
import com.mizaki.app.ui.components.GroupTitle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.MizSwitch
import com.mizaki.app.ui.components.MizTile
import com.mizaki.app.ui.components.PageHeader
import com.mizaki.app.ui.components.panelSurface
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizMotion
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.mizClickable
import com.mizaki.app.ui.theme.pressScale

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(session: Session, prefs: PrefsRepository, updates: UpdateChecker, presence: PresenceApi, onSignOut: () -> Unit, modifier: Modifier = Modifier) {
    val a by prefs.appearance.collectAsState()
    val c = Miz.colors
    val updateState by updates.state.collectAsState()
    val context = LocalContext.current
    PageBox(modifier) { _, width ->
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = LocalBottomInset.current),
            verticalArrangement = Arrangement.spacedBy(24.dp),
        ) {
            PageHeader("Settings")

            Section("Account") {
                MizGroup {
                    MizRow(
                        title = session.email ?: "Signed in", sub = "Private. Only you can see this.", divider = false,
                        tile = { MizTile(c.green) { MizIcon(IconKind.Lock, Color.White, size = 17.dp) } },
                    )
                }
            }

            Section("App theme") {
                val columns = if (width >= 720) 4 else 2
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ThemeId.entries.chunked(columns).forEach { rowItems ->
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            rowItems.forEach { t -> ThemeOption(t, a.theme == t, { prefs.setTheme(t) }, Modifier.weight(1f)) }
                            repeat(columns - rowItems.size) { Box(Modifier.weight(1f)) }
                        }
                    }
                }
            }

            Section("Accent color") {
                val name = Accents.firstOrNull { it.argb == a.accent }?.name ?: "Violet"
                MizGroup {
                    FlowRow(
                        Modifier.fillMaxWidth().padding(16.dp),
                        horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Accents.forEach { opt -> AccentSwatch(opt.name, Color(opt.argb), a.accent == opt.argb) { prefs.setAccent(opt.argb) } }
                    }
                }
                GroupFooter("$name is used for buttons, links and highlights.")
            }

            Section("Interface effects") {
                MizGroup {
                    MizRow(
                        title = "Glass effects", sub = "Frosted, see-through bars and panels.",
                        trailing = { MizSwitch(a.glassEffects, prefs::setGlassEffects) },
                    )
                    MizRow(
                        title = "Reduce motion", sub = "Fewer animations and transitions.", divider = false,
                        trailing = { MizSwitch(a.reducedMotion, prefs::setReducedMotion) },
                    )
                }
                GroupFooter("Theme and effects are saved on this device only, like the website.")
            }

            Section("Rich Presence") {
                PresenceSettingsSection(session, presence)
            }

            Section("App updates") {
                val available = (updateState as? AppUpdateState.Available)?.update
                val statusText = when (val state = updateState) {
                    AppUpdateState.Idle -> "Update check has not run yet."
                    AppUpdateState.Checking -> "Checking GitHub Releases…"
                    AppUpdateState.NoRelease -> "No Android release has been published yet."
                    is AppUpdateState.UpToDate -> "You are using the latest published version."
                    is AppUpdateState.Available -> "Version ${state.update.versionName} is ready."
                    is AppUpdateState.Failed -> state.message
                }
                MizGroup {
                    MizRow(
                        title = "MIZAKI for Android",
                        sub = "Installed version ${BuildConfig.VERSION_NAME}",
                        divider = false,
                        tile = { MizTile(c.indigo) { MizIcon(IconKind.Info, Color.White, size = 17.dp) } },
                    )
                }
                Text(
                    statusText,
                    style = MizType.rowTitle.copy(fontSize = 13.sp),
                    color = c.soft,
                    modifier = Modifier.padding(start = 4.dp, top = 10.dp, bottom = 4.dp),
                )
                if (available != null) {
                    if (available.notes.isNotBlank()) {
                        Text(
                            available.notes,
                            style = MizType.rowTitle.copy(fontSize = 13.sp),
                            color = c.soft,
                            modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
                        )
                    }
                    MizButton(
                        "Download update · ${available.versionName}",
                        onClick = {
                            try {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(available.apkUrl)))
                            } catch (_: ActivityNotFoundException) {
                                Toast.makeText(context, "No browser is available to download the update.", Toast.LENGTH_LONG).show()
                            }
                        },
                        block = true,
                    )
                    MizButton(
                        "Check again",
                        onClick = updates::check,
                        style = ButtonStyle.Gray,
                        block = true,
                    )
                } else {
                    MizButton(
                        if (updateState == AppUpdateState.Checking) "Checking…" else "Check for updates",
                        onClick = updates::check,
                        enabled = updateState != AppUpdateState.Checking,
                        busy = updateState == AppUpdateState.Checking,
                        block = true,
                    )
                }
                GroupFooter("MIZAKI checks for updates when it opens. Android will ask you to approve installation after the APK downloads.")
            }
            Section("About") {
                MizGroup {
                    MizRow(
                        title = "MIZAKI for Android", sub = "Version ${BuildConfig.VERSION_NAME}", divider = false,
                        tile = { MizTile(c.indigo) { MizIcon(IconKind.Info, Color.White, size = 17.dp) } },
                    )
                }
            }

            MizButton("Sign out", onSignOut, style = ButtonStyle.Danger, block = true)
        }
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    Column {
        Text(title, style = MizType.groupTitle.copy(fontSize = 14.sp, fontWeight = FontWeight(650)), color = Miz.colors.soft, modifier = Modifier.padding(start = 4.dp, bottom = 10.dp))
        content()
    }
}

/** .theme-option: a tiny picture of the theme above its name, with an accent ring when selected. */
@Composable
private fun ThemeOption(theme: ThemeId, selected: Boolean, onClick: () -> Unit, modifier: Modifier) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val source = remember { MutableInteractionSource() }
    val shape = RoundedCornerShape(20.dp)
    val ringAlpha by animateFloatAsState(if (selected) 1f else 0f, MizMotion.base(reduced), label = "ring")
    Column(
        modifier
            .pressScale(source, 0.97f)
            .panelSurface(shape)
            .drawBehind { drawRoundRect(c.accent.copy(alpha = ringAlpha), cornerRadius = CornerRadius(20.dp.toPx()), style = androidx.compose.ui.graphics.drawscope.Stroke(2.5.dp.toPx())) }
            .mizClickable(source, role = Role.RadioButton, onClick = onClick)
            .semantics(mergeDescendants = true) { this.selected = selected; contentDescription = "${theme.label} theme" }
            .padding(start = 10.dp, end = 10.dp, top = 10.dp, bottom = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        ThemePreview(theme)
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            Text(theme.label, style = MizType.rowTitle.copy(fontSize = 15.sp, fontWeight = FontWeight.SemiBold), color = c.label)
            CheckDot(selected)
        }
    }
}

@Composable
private fun CheckDot(on: Boolean) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val pop = remember { Animatable(1f) }
    LaunchedEffect(on) {
        if (on && !reduced) { pop.snapTo(0.4f); pop.animateTo(1f, MizMotion.bouncy(false)) }
    }
    Box(
        Modifier.size(20.dp).graphicsLayer { scaleX = pop.value; scaleY = pop.value }.clip(CircleShape)
            .background(if (on) c.accent else Color.Transparent)
            .drawBehind { if (!on) drawCircle(c.faint, radius = 9.25.dp.toPx(), style = androidx.compose.ui.graphics.drawscope.Stroke(1.5.dp.toPx())) },
        contentAlignment = Alignment.Center,
    ) { if (on) MizIcon(IconKind.Check, c.onAccent, size = 13.dp) }
}

/** .theme-preview. The colours are fixed so each picture looks right whichever theme is active. */
@Composable
private fun ThemePreview(theme: ThemeId) {
    val c = Miz.colors
    val (bg, card, line) = when (theme) {
        ThemeId.Dark -> Triple(Color(0xFF111114), Color(0xFF24202D), Color.White.copy(alpha = 0.14f))
        ThemeId.Midnight -> Triple(Color(0xFF101522), Color(0xFF1B2940), Color(0xFF8EB8FF).copy(alpha = 0.28f))
        ThemeId.Amoled -> Triple(Color.Black, Color(0xFF171717), Color.White.copy(alpha = 0.16f))
        ThemeId.Light -> Triple(Color(0xFFF2F2F7), Color.White, Color(0xFF3C3C43).copy(alpha = 0.2f))
    }
    Canvas(Modifier.fillMaxWidth().height(92.dp).clip(RoundedCornerShape(12.dp))) {
        drawRect(bg)
        val d = 1.dp.toPx()
        drawRoundRect(line, Offset(10 * d, 10 * d), Size(size.width - 20 * d, 8 * d), CornerRadius(4 * d))
        drawRoundRect(card, Offset(10 * d, 28 * d), Size(size.width - 20 * d, 22 * d), CornerRadius(8 * d))
        drawRoundRect(card, Offset(10 * d, 56 * d), Size(size.width - 54 * d, 22 * d), CornerRadius(8 * d))
        drawCircle(c.accent, radius = 11 * d, center = Offset(size.width - 23 * d, size.height - 23 * d))
        drawRoundRect(Color(0xFF808080).copy(alpha = 0.35f), Offset.Zero, size, CornerRadius(12 * d), style = androidx.compose.ui.graphics.drawscope.Stroke(0.5.dp.toPx()))
    }
}

/** .accent-swatch: a 40dp dot; the chosen one grows and gets a ring, with a check that bounces in. */
@Composable
private fun AccentSwatch(name: String, color: Color, selected: Boolean, onClick: () -> Unit) {
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val source = remember { MutableInteractionSource() }
    val grow by animateFloatAsState(if (selected) 1.12f else 1f, MizMotion.bouncy(reduced), label = "grow")
    val check by animateFloatAsState(if (selected) 1f else 0f, MizMotion.bouncy(reduced), label = "check")
    // 48dp touch target around the 40dp dot.
    Box(
        Modifier.size(48.dp).pressScale(source, 0.9f)
            .mizClickable(source, role = Role.RadioButton, onClick = onClick)
            .semantics { this.selected = selected; contentDescription = name },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(40.dp).graphicsLayer { scaleX = grow; scaleY = grow }
                .drawBehind {
                    if (selected) {
                        drawCircle(color, radius = size.width / 2f + 5.dp.toPx())
                        drawCircle(c.panel, radius = size.width / 2f + 3.dp.toPx())
                    }
                    drawCircle(color, radius = size.width / 2f)
                    drawCircle(Color.Black.copy(alpha = 0.12f), radius = size.width / 2f - 0.25.dp.toPx(), style = androidx.compose.ui.graphics.drawscope.Stroke(0.5.dp.toPx()))
                },
            contentAlignment = Alignment.Center,
        ) {
            MizIcon(IconKind.Check, Color(0xFF17102B), Modifier.graphicsLayer { alpha = check; scaleX = 0.4f + 0.6f * check; scaleY = 0.4f + 0.6f * check }, size = 16.dp)
        }
    }
}
