package com.mizaki.app.ui.settings

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.mizaki.app.core.auth.Session
import com.mizaki.app.core.data.PresenceApi
import com.mizaki.app.core.data.PresenceSettings
import com.mizaki.app.core.data.PresenceUpdate
import com.mizaki.app.presence.ActivityMonitorPrefs
import com.mizaki.app.presence.ActivityMonitorService
import com.mizaki.app.presence.InstalledActivityApps
import com.mizaki.app.presence.InstalledActivityApp
import com.mizaki.app.ui.components.ButtonStyle
import com.mizaki.app.ui.components.GroupFooter
import com.mizaki.app.ui.components.MizButton
import com.mizaki.app.ui.components.MizGroup
import com.mizaki.app.ui.components.MizRow
import com.mizaki.app.ui.components.MizSwitch
import com.mizaki.app.ui.theme.Miz
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant

@Composable
fun PresenceSettingsSection(session: Session, api: PresenceApi) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val scope = rememberCoroutineScope()
    val colors = Miz.colors
    var enabled by remember(session.userId) { mutableStateOf(false) }
    var visibility by remember(session.userId) { mutableStateOf("friends") }
    var devices by remember(session.userId) { mutableStateOf(emptyList<com.mizaki.app.core.data.PresenceDevice>()) }
    var loading by remember(session.userId) { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var usageAccess by remember { mutableStateOf(InstalledActivityApps.hasUsageAccess(context)) }
    var monitoring by remember { mutableStateOf(ActivityMonitorPrefs.requested(context)) }
    var selectedPackages by remember { mutableStateOf(ActivityMonitorPrefs.selectedPackages(context)) }
    var showAppPicker by remember { mutableStateOf(false) }
    var apps by remember { mutableStateOf(InstalledActivityApps.load(context)) }
    var customTitle by remember { mutableStateOf("") }
    var customDetails by remember { mutableStateOf("") }
    var mochyEnabled by remember(session.userId) { mutableStateOf(false) }
    var mochyConnected by remember(session.userId) { mutableStateOf(false) }
    var mochyDeviceName by remember(session.userId) { mutableStateOf<String?>(null) }
    var mochyLastSeen by remember(session.userId) { mutableStateOf<String?>(null) }
    var mochyPairingCode by remember { mutableStateOf("") }
    var mochyPairingExpiresAt by remember { mutableStateOf("") }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            ActivityMonitorService.start(context)
            monitoring = true
            notice = "Activity detection is running. Use the ongoing notification to stop it at any time."
        } else {
            error = "Allow notifications so Android can show the visible Stop control while activity sharing runs."
        }
    }

    LaunchedEffect(session.userId) {
        loading = true
        error = ""
        try {
            val result = withContext(Dispatchers.IO) { api.settings(session) }
            enabled = result.enabled
            visibility = result.visibility
            devices = result.devices
            val music = runCatching { withContext(Dispatchers.IO) { api.mochyConnection(session) } }.getOrNull()
            mochyEnabled = music?.enabled == true
            mochyConnected = music?.connected == true
            mochyDeviceName = music?.deviceName
            mochyLastSeen = music?.lastSeenAt
        } catch (e: Exception) {
            error = e.message ?: "Could not load activity settings."
        } finally {
            loading = false
        }
    }

    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                usageAccess = InstalledActivityApps.hasUsageAccess(context)
                monitoring = ActivityMonitorPrefs.requested(context)
                selectedPackages = ActivityMonitorPrefs.selectedPackages(context)
                apps = InstalledActivityApps.load(context)
            }
        }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }

    fun saveSettings(nextEnabled: Boolean = enabled, nextVisibility: String = visibility) {
        if (busy) return
        busy = true
        error = ""
        notice = ""
        scope.launch {
            try {
                withContext(Dispatchers.IO) { api.updateSettings(session, nextEnabled, nextVisibility) }
                enabled = nextEnabled
                visibility = nextVisibility
                if (!nextEnabled) {
                    ActivityMonitorService.stop(context)
                    monitoring = false
                    mochyEnabled = false
                }
                notice = if (nextEnabled) "MIZAKI activity sharing is enabled." else "Activity sharing is off and current activities were cleared."
            } catch (e: Exception) {
                error = e.message ?: "Could not save activity settings."
            } finally {
                busy = false
            }
        }
    }

    fun startTracking() {
        if (!enabled) {
            error = "Turn on activity sharing first."
            return
        }
        if (selectedPackages.isEmpty()) {
            error = "Choose at least one app or game to share."
            return
        }
        if (!usageAccess) {
            InstalledActivityApps.openUsageAccessSettings(context)
            notice = "Enable usage access for MIZAKI, then return here."
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        ActivityMonitorService.start(context)
        monitoring = true
        error = ""
        notice = "Activity detection is running. Use the ongoing notification to stop it at any time."
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        MizGroup {
            MizRow(
                title = "Share activity",
                sub = "Master switch for supported app, game, music and custom activity. Off by default.",
                trailing = { MizSwitch(enabled, { saveSettings(nextEnabled = it) }) },
                divider = false,
            )
        }
        MizGroup {
            MizRow(
                title = "Who can see your activity?",
                sub = "This setting is enforced by MIZAKI before profile activity is returned.",
                divider = false,
            )
            Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("everyone" to "Everyone", "friends" to "Friends", "nobody" to "Nobody").forEach { (value, label) ->
                    MizButton(
                        label,
                        onClick = { saveSettings(nextVisibility = value) },
                        style = if (visibility == value) ButtonStyle.Primary else ButtonStyle.Gray,
                    )
                }
            }
        }
        MizGroup {
            MizRow(
                title = "Android app detection",
                sub = when {
                    monitoring -> "Running · selected foreground apps only"
                    usageAccess -> "Usage access is available on this device"
                    else -> "Requires your explicit Usage Access permission"
                },
                divider = false,
            )
            MizRow(
                title = "Choose apps and games",
                sub = if (selectedPackages.isEmpty()) "Nothing selected yet" else "${selectedPackages.size} selected · selection stays on this device",
                onClick = { showAppPicker = true },
                chevron = true,
            )
            MizRow(
                title = "Usage Access",
                sub = if (usageAccess) "Granted" else "Not granted",
                trailing = { MizButton("Open settings", onClick = {
                    InstalledActivityApps.openUsageAccessSettings(context)
                    notice = "Enable usage access for MIZAKI, then return here."
                }, style = ButtonStyle.Gray) },
            )
            MizRow(
                title = "Foreground detection",
                sub = "An ongoing Android notification is shown while detection is active.",
                trailing = {
                    if (monitoring) MizButton("Stop", onClick = {
                        ActivityMonitorService.stop(context)
                        monitoring = false
                        notice = "Activity detection stopped."
                    }, style = ButtonStyle.Danger)
                    else MizButton("Start", onClick = ::startTracking, enabled = !loading && !busy && enabled && selectedPackages.isNotEmpty())
                },
                divider = false,
            )
        }
        MizGroup {
            MizRow(
                title = "Mochy Music",
                sub = when {
                    mochyConnected -> "Connected to ${mochyDeviceName ?: "your Android companion"}"
                    else -> "Link the optional MIZAKI Mochy Bridge companion"
                },
                divider = false,
            )
            MizRow(
                title = "Share listening activity",
                sub = if (mochyEnabled) "Song details are included in your shared Rich Presence." else "Off until you enable it.",
                trailing = {
                    MizSwitch(mochyEnabled, { next ->
                        if (!enabled) {
                            error = "Turn on MIZAKI Rich Presence sharing first."
                        } else {
                            busy = true
                            scope.launch {
                                try {
                                    withContext(Dispatchers.IO) { api.updateMochySharing(session, next, visibility) }
                                    mochyEnabled = next
                                    notice = if (next) "Mochy listening activity is enabled." else "Mochy listening activity is paused."
                                } catch (e: Exception) {
                                    error = e.message ?: "Could not update Mochy sharing."
                                } finally {
                                    busy = false
                                }
                            }
                        }
                    })
                },
                divider = false,
            )
            Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MizButton(
                    if (mochyConnected) "Generate new code" else "Generate pairing code",
                    onClick = {
                        busy = true
                        scope.launch {
                            try {
                                val code = withContext(Dispatchers.IO) { api.createMochyPairingCode(session) }
                                mochyPairingCode = code.code
                                mochyPairingExpiresAt = code.expiresAt
                                notice = "Enter this code in the MIZAKI Mochy Bridge companion."
                            } catch (e: Exception) {
                                error = e.message ?: "Could not create Mochy pairing code."
                            } finally {
                                busy = false
                            }
                        }
                    },
                    enabled = !busy,
                    style = ButtonStyle.Tinted,
                )
                if (mochyConnected) {
                    MizButton(
                        "Disconnect",
                        onClick = {
                            busy = true
                            scope.launch {
                                try {
                                    withContext(Dispatchers.IO) { api.disconnectMochy(session) }
                                    mochyConnected = false
                                    mochyEnabled = false
                                    mochyDeviceName = null
                                    mochyLastSeen = null
                                    mochyPairingCode = ""
                                    notice = "Mochy companion disconnected and its token revoked."
                                } catch (e: Exception) {
                                    error = e.message ?: "Could not disconnect Mochy."
                                } finally {
                                    busy = false
                                }
                            }
                        },
                        enabled = !busy,
                        style = ButtonStyle.Danger,
                    )
                }
            }
            if (mochyConnected && mochyLastSeen != null) {
                Text("Last companion contact: ${mochyLastSeen}", color = colors.muted, modifier = Modifier.padding(horizontal = 16.dp))
            }
            if (mochyPairingCode.isNotBlank()) {
                Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("ONE-TIME MOCHY CODE", color = colors.muted)
                    Text(mochyPairingCode, color = colors.label)
                    Text("Expires ${mochyPairingExpiresAt}", color = colors.muted)
                }
            }
        }
        MizGroup {
            Text("Custom activity", color = colors.label, modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp))
            OutlinedTextField(
                value = customTitle,
                onValueChange = { customTitle = it.take(180) },
                label = { Text("What are you doing?") },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                singleLine = true,
            )
            OutlinedTextField(
                value = customDetails,
                onValueChange = { customDetails = it.take(120) },
                label = { Text("Details (optional)") },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                singleLine = true,
            )
            Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MizButton("Set activity", onClick = {
                    val title = customTitle.trim()
                    if (title.isBlank()) {
                        error = "Enter a custom activity first."
                    } else {
                        busy = true
                        scope.launch {
                            try {
                                withContext(Dispatchers.IO) {
                                    api.publish(session, PresenceUpdate(
                                        sourceKey = "manual",
                                        activityKey = "status",
                                        activityType = "custom",
                                        appId = "",
                                        appName = "Custom status",
                                        details = title,
                                        state = customDetails.trim(),
                                        startedAt = Instant.now().toString(),
                                    ))
                                }
                                notice = "Custom activity published."
                            } catch (e: Exception) {
                                error = e.message ?: "Could not publish custom activity."
                            } finally {
                                busy = false
                            }
                        }
                    }
                }, enabled = enabled && !busy, style = ButtonStyle.Primary)
                MizButton("Clear", onClick = {
                    busy = true
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) { api.clear(session, "manual", "status") }
                            notice = "Custom activity cleared."
                        } catch (e: Exception) {
                            error = e.message ?: "Could not clear custom activity."
                        } finally {
                            busy = false
                        }
                    }
                }, enabled = !busy, style = ButtonStyle.Gray)
            }
        }
        if (devices.isNotEmpty()) {
            MizGroup {
                MizRow(title = "Linked game integrations", sub = "${devices.size} connected", divider = false)
                devices.forEach { device ->
                    MizRow(
                        title = device.deviceName,
                        sub = "Game integration · Last contact ${device.lastSeenAt}",
                        trailing = { MizButton("Revoke", onClick = {
                            scope.launch {
                                try {
                                    withContext(Dispatchers.IO) { api.revokeDevice(session, device.id) }
                                    devices = devices.filterNot { it.id == device.id }
                                    notice = "Integration access revoked."
                                } catch (e: Exception) {
                                    error = e.message ?: "Could not revoke integration."
                                }
                            }
                        }, style = ButtonStyle.Danger) },
                    )
                }
            }
        }
        if (loading) GroupFooter("Loading activity settings…")
        if (error.isNotBlank()) Text(error, color = colors.red)
        if (notice.isNotBlank()) Text(notice, color = colors.soft)
        GroupFooter("Activity sharing is opt-in. Android reads only the foreground app name from Usage Access. The app allow-list stays on this device. An ongoing notification includes a Stop action; unsupported apps are never guessed.")
    }

    if (showAppPicker) {
        AlertDialog(
            onDismissRequest = { showAppPicker = false },
            title = { Text("Choose apps and games") },
            text = {
                Column(Modifier.heightIn(max = 480.dp).verticalScroll(rememberScrollState())) {
                    Text("Only selected launcher apps can appear in your activity. Names are sent only while that app is in the foreground.")
                    apps.forEach { app ->
                        Row(
                            Modifier.fillMaxWidth().padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Checkbox(
                                checked = app.packageName in selectedPackages,
                                onCheckedChange = { checked ->
                                    selectedPackages = if (checked) selectedPackages + app.packageName
                                    else selectedPackages - app.packageName
                                    ActivityMonitorPrefs.setSelectedPackages(context, selectedPackages)
                                },
                            )
                            Column(Modifier.weight(1f)) {
                                Text(app.label, color = colors.label)
                                Text(if (app.isGame) "Game" else "App", color = colors.soft)
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showAppPicker = false }) { Text("Done") }
            },
        )
    }
}
