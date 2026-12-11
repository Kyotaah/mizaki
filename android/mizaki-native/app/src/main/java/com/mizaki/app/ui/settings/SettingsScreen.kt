package com.mizaki.app.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import com.mizaki.app.BuildConfig
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.prefs.Accents
import com.mizaki.app.core.prefs.PrefsRepository
import com.mizaki.app.core.prefs.ThemeChoice
import com.mizaki.app.ui.components.Card
import com.mizaki.app.ui.components.Chip
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.SectionTitle
import com.mizaki.app.ui.theme.Miz

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(session: Session, prefs: PrefsRepository, onSignOut: () -> Unit, modifier: Modifier = Modifier) {
    val a by prefs.appearance.collectAsState()
    val c = Miz.colors
    Column(
        modifier.fillMaxSize().background(c.bg).verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text("Settings", color = c.label, fontSize = 28.sp, fontWeight = FontWeight.Bold)

        SectionTitle("Theme")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ThemeChoice.entries.forEach { t -> Chip(t.label, a.theme == t) { prefs.setTheme(t) } }
        }

        SectionTitle("Accent color")
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Accents.forEach { opt ->
                val on = a.accent == opt.argb
                Box(
                    Modifier.size(48.dp).clip(CircleShape).background(Color(opt.argb))
                        .then(if (on) Modifier.border(3.dp, c.label, CircleShape) else Modifier)
                        .semantics { contentDescription = opt.name; selected = on }
                        .clickable(role = Role.RadioButton) { prefs.setAccent(opt.argb) },
                )
            }
        }

        SectionTitle("Accessibility")
        Card {
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Reduce motion", color = c.label)
                    Text("Turns off screen transitions.", color = c.muted, fontSize = 13.sp)
                }
                Switch(
                    checked = a.reducedMotion, onCheckedChange = prefs::setReducedMotion,
                    colors = SwitchDefaults.colors(checkedTrackColor = c.accent, checkedThumbColor = c.onAccent),
                )
            }
        }

        SectionTitle("Account")
        Card {
            Text(session.email ?: "Signed in", color = c.label)
            MizButton("Sign out", onSignOut, Modifier.fillMaxWidth(), quiet = true)
        }

        SectionTitle("About")
        Card {
            Text("MIZAKI native ${BuildConfig.VERSION_NAME}", color = c.label)
            Text("Preferences are saved on this device only, like the website.", color = c.muted, fontSize = 13.sp)
        }
    }
}
