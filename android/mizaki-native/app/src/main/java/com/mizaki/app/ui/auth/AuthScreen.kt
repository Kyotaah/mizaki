package com.mizaki.app.ui.auth

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.background
import com.mizaki.app.ui.components.Chip
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizField
import com.mizaki.app.ui.components.Row2
import com.mizaki.app.ui.theme.Miz

@Composable
fun AuthScreen(vm: AuthViewModel) {
    val s by vm.state.collectAsState()
    val c = Miz.colors
    Column(
        Modifier.fillMaxSize().background(c.bg).safeDrawingPadding().imePadding()
            .verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 24.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("MIZAKI", color = c.accent, fontSize = 34.sp, fontWeight = FontWeight.Bold)
        Text(
            if (s.signUp) "Create your account" else "Welcome back",
            color = c.label, fontSize = 24.sp, fontWeight = FontWeight.SemiBold,
        )
        Row2 {
            Chip("Sign in", !s.signUp) { vm.setMode(false) }
            Chip("Create account", s.signUp) { vm.setMode(true) }
        }
        if (s.signUp) {
            MizField(s.username, vm::setUsername, "Username", enabled = !s.busy,
                supporting = "3 to 20 letters, numbers or underscores")
            MizField(s.displayName, vm::setDisplayName, "Display name (optional)", enabled = !s.busy)
        }
        MizField(s.email, vm::setEmail, "Email", keyboard = KeyboardType.Email, enabled = !s.busy)
        MizField(s.password, vm::setPassword, "Password", password = true, enabled = !s.busy)

        // One live region so screen readers announce errors and confirmations.
        Column(Modifier.fillMaxWidth().semantics { liveRegion = LiveRegionMode.Polite }) {
            s.error?.let { Text(it, color = c.danger, fontSize = 14.sp) }
            s.info?.let { Text(it, color = c.success, fontSize = 14.sp) }
        }

        MizButton(
            if (s.signUp) "Create account" else "Sign in", vm::submit,
            Modifier.fillMaxWidth(), busy = s.busy,
        )
        if (s.canResend) MizButton("Resend confirmation email", vm::resend, Modifier.fillMaxWidth(), enabled = !s.busy, quiet = true)
    }
}
