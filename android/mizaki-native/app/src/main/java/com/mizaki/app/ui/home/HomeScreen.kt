package com.mizaki.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mizaki.app.ui.components.Avatar
import com.mizaki.app.ui.components.Card
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.theme.Miz

@Composable
fun HomeScreen(vm: HomeViewModel, modifier: Modifier = Modifier) {
    val state by vm.state.collectAsState()
    val c = Miz.colors
    Column(
        modifier.fillMaxSize().background(c.bg).verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text("Home", color = c.label, fontSize = 28.sp, fontWeight = FontWeight.Bold)
        when (val s = state) {
            ProfileUi.Loading -> CircularProgressIndicator(Modifier.align(Alignment.CenterHorizontally), color = c.accent)
            is ProfileUi.Failed -> Card {
                Text(s.message, color = c.danger)
                MizButton("Try again", vm::load)
            }
            is ProfileUi.Ready -> {
                val p = s.profile
                Card {
                    Avatar(p.displayName.ifBlank { p.username })
                    Text(p.displayName.ifBlank { p.username }, color = c.label, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                    Text("@${p.username}", color = c.muted)
                    if (p.bio.isNotBlank()) Text(p.bio, color = c.soft)
                }
                Card {
                    Text("Roblox", color = c.label, fontWeight = FontWeight.SemiBold)
                    Text(
                        when {
                            p.robloxUsername != null && p.robloxVerified -> "Verified as ${p.robloxUsername}"
                            else -> "Not linked yet. Linking arrives in a later phase."
                        },
                        color = c.soft,
                    )
                }
                Text(
                    "Servers, messages and friends are coming in the next phases. Use the website for those for now.",
                    color = c.muted, fontSize = 13.sp,
                )
            }
        }
    }
}
