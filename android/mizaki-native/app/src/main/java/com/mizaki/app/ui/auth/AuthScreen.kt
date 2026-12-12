package com.mizaki.app.ui.auth

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.animation.core.Animatable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mizaki.app.ui.components.BannerKind
import com.mizaki.app.ui.components.BrandMark
import com.mizaki.app.ui.components.ButtonSize
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizBanner
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizFormRow
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.components.MizSegmented
import com.mizaki.app.ui.components.MizTile
import com.mizaki.app.ui.components.Wallpaper
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizMotion
import com.mizaki.app.ui.theme.MizType
import com.mizaki.app.ui.theme.mizClickable

@Composable
fun AuthScreen(vm: AuthViewModel) {
    val s by vm.state.collectAsState()
    val c = Miz.colors
    val reduced = LocalReducedMotion.current

    // auth-card-in: fade and rise on first show.
    val appear = remember { Animatable(if (reduced) 1f else 0f) }
    LaunchedEffect(Unit) { if (!reduced) appear.animateTo(1f, MizMotion.gentle(false)) }

    val verifying = s.verifyEmail != null
    val heading = when {
        !s.signUp -> if (verifying) "Check your inbox" else "Welcome back"
        else -> "Create your space"
    }
    val sub = when {
        verifying -> "Open the link we sent to ${s.verifyEmail} to activate your account."
        s.signUp -> "Choose how other players will know you."
        else -> "Sign in to pick up where you left off."
    }

    Box(Modifier.fillMaxSize().background(c.bg)) {
        Wallpaper(auth = true)
        Box(
            Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 24.dp),
            contentAlignment = Alignment.Center,
        ) {
            Column(
                Modifier.widthIn(max = 420.dp).fillMaxWidth()
                    .graphicsLayer { alpha = appear.value; translationY = (1f - appear.value) * 18.dp.toPx() },
                verticalArrangement = Arrangement.spacedBy(22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                BrandMark(size = 64.dp)
                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(heading, style = MizType.title1.copy(fontSize = androidx.compose.ui.unit.TextUnit(30f, androidx.compose.ui.unit.TextUnitType.Sp)), color = c.label, textAlign = TextAlign.Center)
                    Text(sub, style = MizType.body, color = c.muted, textAlign = TextAlign.Center)
                }

                if (verifying) {
                    MizTile(c.green, size = 56.dp) { MizIcon(IconKind.Check, androidx.compose.ui.graphics.Color.White, size = 26.dp) }
                    s.error?.let { MizBanner(it, kind = BannerKind.Error) }
                    s.info?.let { MizBanner(it, kind = BannerKind.Success) }
                    MizButton("Resend confirmation email", vm::resend, Modifier.fillMaxWidth(), style = ButtonStyle.Tinted, size = ButtonSize.Lg, busy = s.busy, block = true)
                    MizButton("Back to sign in", vm::backToSignIn, Modifier.fillMaxWidth(), style = ButtonStyle.Plain, block = true)
                } else {
                    MizSegmented(listOf("Create account", "Sign in"), if (s.signUp) 0 else 1, { vm.setMode(it == 0) })
                    MizGroup {
                        if (s.signUp) {
                            MizFormRow("Username", s.username, vm::setUsername, divider = false, enabled = !s.busy, placeholder = "your_name")
                            MizFormRow("Name", s.displayName, vm::setDisplayName, enabled = !s.busy, placeholder = "Display name")
                            MizFormRow("Email", s.email, vm::setEmail, keyboardType = KeyboardType.Email, enabled = !s.busy, placeholder = "you@example.com")
                        } else {
                            MizFormRow("Email", s.email, vm::setEmail, divider = false, keyboardType = KeyboardType.Email, enabled = !s.busy, placeholder = "you@example.com")
                        }
                        MizFormRow(
                            "Password", s.password, vm::setPassword, password = !s.showPassword, enabled = !s.busy,
                            imeAction = ImeAction.Go, onDone = vm::submit, placeholder = "At least 8 characters",
                            trailing = {
                                val source = remember { MutableInteractionSource() }
                                Box(
                                    Modifier.padding(end = 0.dp).mizClickable(source, onClick = vm::toggleShowPassword)
                                        .semantics { contentDescription = if (s.showPassword) "Hide password" else "Show password" }
                                        .padding(12.dp),
                                ) { MizIcon(if (s.showPassword) IconKind.EyeOff else IconKind.Eye, c.muted, size = 18.dp) }
                            },
                        )
                    }
                    // One live region so screen readers announce errors and confirmations.
                    Column(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        s.error?.let { MizBanner(it, kind = BannerKind.Error) }
                        s.info?.let { MizBanner(it, kind = BannerKind.Success) }
                    }
                    MizButton(
                        if (s.signUp) "Create account" else "Sign in", vm::submit, Modifier.fillMaxWidth(),
                        size = ButtonSize.Lg, busy = s.busy, block = true,
                    )
                    if (s.canResend) MizButton("Resend confirmation email", vm::resend, Modifier.fillMaxWidth(), style = ButtonStyle.Tinted, size = ButtonSize.Lg, enabled = !s.busy, block = true)
                }
            }
        }
    }
}
