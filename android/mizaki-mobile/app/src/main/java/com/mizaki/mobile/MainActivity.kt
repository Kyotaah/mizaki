package com.mizaki.mobile

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.EmojiEvents
import androidx.compose.material.icons.rounded.Forum
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.People
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SportsEsports
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import kotlinx.coroutines.launch

private val Night = Color(0xFF090C14)
private val Panel = Color(0xFF141A29)
private val PanelRaised = Color(0xFF1B2335)
private val Purple = Color(0xFFAA96FF)
private val Cyan = Color(0xFF79D9E8)
private val White = Color(0xFFF5F6FC)
private val Muted = Color(0xFF9BA4B8)
private val Good = Color(0xFF83D8B0)
private val Danger = Color(0xFFFF8E9C)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = false
        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightNavigationBars = false
        setContent {
            MaterialTheme {
                MIZAKIApp(SecureSessionStore(this))
            }
        }
    }
}

private enum class Destination(val label: String) {
    HOME("Home"), SERVERS("Servers"), CHATS("Chats"), FRIENDS("Friends"),
    PROFILE("You"), ACHIEVEMENTS("Achievements"), ROBLOX("Roblox"),
    SHOP("Shop"), SETTINGS("Settings")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun MIZAKIApp(store: SecureSessionStore) {
    var session by remember { mutableStateOf(store.read()) }
    var checkingSession by remember { mutableStateOf(store.read() != null) }
    var destination by rememberSaveable { mutableStateOf(Destination.HOME.name) }
    var refreshKey by remember { mutableIntStateOf(0) }
    var profile by remember { mutableStateOf<MizakiProfile?>(null) }
    var servers by remember { mutableStateOf<List<MizakiServer>>(emptyList()) }
    var friends by remember { mutableStateOf<List<MizakiFriend>>(emptyList()) }
    var achievements by remember { mutableStateOf<List<MizakiAchievement>>(emptyList()) }
    var loading by remember { mutableStateOf(false) }
    var pageError by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val current = Destination.values().firstOrNull { it.name == destination } ?: Destination.HOME

    LaunchedEffect(Unit) {
        val saved = session
        if (saved != null && saved.expiresAt < System.currentTimeMillis() + 60_000L && MizakiApi.configured) {
            runCatching { MizakiApi.refresh(saved) }
                .onSuccess {
                    store.save(it)
                    session = it
                }
                .onFailure {
                    store.clear()
                    session = null
                }
        }
        checkingSession = false
    }

    LaunchedEffect(session?.userId, current, refreshKey) {
        val active = session ?: return@LaunchedEffect
        loading = true
        pageError = ""
        try {
            when (current) {
                Destination.HOME, Destination.PROFILE, Destination.ROBLOX -> {
                    profile = MizakiApi.loadProfile(active)
                    if (current == Destination.HOME) {
                        servers = MizakiApi.loadServers(active)
                        achievements = MizakiApi.loadAchievements(active)
                    }
                }
                Destination.SERVERS -> servers = MizakiApi.loadServers(active)
                Destination.FRIENDS -> friends = MizakiApi.loadFriends(active)
                Destination.ACHIEVEMENTS -> achievements = MizakiApi.loadAchievements(active)
                else -> Unit
            }
        } catch (error: Exception) {
            pageError = error.message ?: "Couldn't load this part of MIZAKI."
        } finally {
            loading = false
        }
    }

    if (checkingSession) {
        FullscreenLoader()
        return
    }
    if (session == null) {
        AuthScreen(onSignedIn = {
            store.save(it)
            session = it
            destination = Destination.HOME.name
        })
        return
    }

    val activeSession = session!!
    val title = if (current == Destination.PROFILE) {
        profile?.displayName?.ifBlank { "Your profile" } ?: "Your profile"
    } else current.label

    Scaffold(
        modifier = Modifier.fillMaxSize().background(Night),
        containerColor = Night,
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        BrandMark(34)
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text("MIZAKI", fontWeight = FontWeight.Black, letterSpacing = 2.sp, fontSize = 16.sp, color = White)
                            Text(title.uppercase(), fontSize = 9.sp, letterSpacing = 1.5.sp, color = Muted, fontWeight = FontWeight.SemiBold)
                        }
                    }
                },
                actions = {
                    IconButton(onClick = { refreshKey++ }) {
                        Icon(Icons.Rounded.Refresh, contentDescription = "Refresh", tint = Muted)
                    }
                    IconButton(onClick = {
                        scope.launch {
                            MizakiApi.signOut(activeSession)
                            store.clear()
                            session = null
                            profile = null
                        }
                    }) {
                        Icon(Icons.Rounded.Logout, contentDescription = "Sign out", tint = Muted)
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Night)
            )
        },
        bottomBar = {
            NavigationBar(
                containerColor = Color(0xFF101522),
                contentColor = White,
                windowInsets = WindowInsets.navigationBars
            ) {
                val tabs = listOf(
                    Triple(Destination.HOME, Icons.Rounded.Home, "Home"),
                    Triple(Destination.SERVERS, Icons.Rounded.SportsEsports, "Servers"),
                    Triple(Destination.CHATS, Icons.Rounded.Forum, "Chats"),
                    Triple(Destination.FRIENDS, Icons.Rounded.People, "Friends"),
                    Triple(Destination.PROFILE, Icons.Rounded.Person, "You")
                )
                tabs.forEach { tab ->
                    NavigationBarItem(
                        selected = current == tab.first,
                        onClick = { destination = tab.first.name },
                        icon = { Icon(tab.second, contentDescription = tab.third) },
                        label = { Text(tab.third, fontSize = 10.sp, fontWeight = FontWeight.Medium) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = Purple,
                            selectedTextColor = Purple,
                            indicatorColor = Color(0xFF29243F),
                            unselectedIconColor = Muted,
                            unselectedTextColor = Muted
                        )
                    )
                }
            }
        }
    ) { padding ->
        Box(
            Modifier.fillMaxSize().padding(padding)
                .background(Brush.verticalGradient(listOf(Night, Color(0xFF0E1320), Night)))
        ) {
            AnimatedContent(targetState = current, label = "mobile-page") { page ->
                when (page) {
                    Destination.HOME -> HomeScreen(profile, servers.size, achievements.count { it.unlocked }, loading) { destination = it.name }
                    Destination.SERVERS -> ServersScreen(servers, loading)
                    Destination.CHATS -> WebFeatureScreen(
                        "Messages",
                        "Your existing conversations remain available while the native inbox is being built.",
                        "Open the current inbox",
                        BuildConfig.MIZAKI_WEB_URL + "/messages"
                    )
                    Destination.FRIENDS -> FriendsScreen(friends, loading, activeSession) { refreshKey++ }
                    Destination.PROFILE -> ProfileScreen(profile, loading, activeSession) { profile = it }
                    Destination.ACHIEVEMENTS -> AchievementsScreen(achievements, loading)
                    Destination.ROBLOX -> WebFeatureScreen(
                        "Roblox Connect",
                        if (profile?.robloxUsername.isNullOrBlank()) "Verify your Roblox identity and bring it into MIZAKI." else "Verified Roblox account: " + profile?.robloxUsername,
                        "Open Roblox Connect",
                        BuildConfig.MIZAKI_WEB_URL + "/roblox"
                    )
                    Destination.SHOP -> WebFeatureScreen("Rozaki Shop", "Your wallet and decorations stay safely connected to your existing MIZAKI account.", "Open the shop", BuildConfig.MIZAKI_WEB_URL + "/shop")
                    Destination.SETTINGS -> WebFeatureScreen("Settings", "Account security, Profile Studio, themes, connections and Mochy controls.", "Open settings", BuildConfig.MIZAKI_WEB_URL + "/settings")
                }
            }
            if (pageError.isNotBlank()) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color(0xFF48232F)),
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.align(Alignment.BottomCenter).padding(14.dp).fillMaxWidth()
                ) {
                    Row(Modifier.padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(pageError, color = White, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        IconButton(onClick = { pageError = "" }) {
                            Icon(Icons.Rounded.Close, contentDescription = "Dismiss", tint = White)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AuthScreen(onSignedIn: (MizakiSession) -> Unit) {
    var mode by rememberSaveable { mutableStateOf("signin") }
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var displayName by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf("") }
    var success by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF101329), Night, Color(0xFF1A1530))))) {
        Column(
            modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 30.dp),
            verticalArrangement = Arrangement.Center
        ) {
            BrandMark(58)
            Spacer(Modifier.height(22.dp))
            Text("YOUR SPACE. YOUR PEOPLE.", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
            Text(if (mode == "signin") "Welcome back." else "Find your place.", color = White, fontSize = 34.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(top = 7.dp))
            Text("A gaming world built around your communities.", color = Muted, fontSize = 14.sp, modifier = Modifier.padding(top = 7.dp, bottom = 24.dp))
            Card(
                colors = CardDefaults.cardColors(containerColor = Panel),
                shape = RoundedCornerShape(26.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(Modifier.padding(19.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        ModeChip("Sign in", mode == "signin") { mode = "signin"; message = ""; success = false }
                        ModeChip("Create account", mode == "signup") { mode = "signup"; message = ""; success = false }
                    }
                    if (mode == "signup") {
                        MizakiField(username, { username = it }, "Username", "3–20 letters, numbers or _")
                        MizakiField(displayName, { displayName = it }, "Display name", "How people see you")
                    }
                    MizakiField(email, { email = it }, "Email", keyboard = KeyboardType.Email)
                    MizakiField(password, { password = it }, "Password", keyboard = KeyboardType.Password)
                    if (message.isNotBlank()) Text(message, color = if (success) Good else Danger, fontSize = 12.sp)
                    Button(
                        onClick = {
                            message = ""
                            if (!MizakiApi.configured) {
                                message = "This APK needs the public Supabase anon key configured in the GitHub build secret."
                            } else if (email.isBlank() || password.isBlank()) {
                                message = "Enter your email and password."
                            } else if (mode == "signup" && !Regex("^[A-Za-z0-9_]{3,20}$").matches(username.trim())) {
                                message = "Username must be 3–20 characters and use letters, numbers or underscores."
                            } else {
                                scope.launch {
                                    busy = true
                                    try {
                                        if (mode == "signin") {
                                            onSignedIn(MizakiApi.signIn(email, password))
                                        } else {
                                            val created = MizakiApi.signUp(email, password, username.trim(), displayName.trim())
                                            if (created != null) onSignedIn(created) else {
                                                success = true
                                                message = "Verification link sent. Confirm your email, then return here to sign in."
                                            }
                                        }
                                    } catch (error: Exception) {
                                        message = error.message ?: "Couldn't connect to MIZAKI."
                                    } finally {
                                        busy = false
                                    }
                                }
                            }
                        },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth().height(51.dp),
                        shape = RoundedCornerShape(15.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Purple, contentColor = Night)
                    ) {
                        if (busy) CircularProgressIndicator(Modifier.size(19.dp), strokeWidth = 2.dp, color = Night)
                        else Text(if (mode == "signin") "Sign in to MIZAKI" else "Create my account", fontWeight = FontWeight.Bold)
                    }
                }
            }
            Text("Your account stays synced with MIZAKI on the web.", color = Muted, fontSize = 11.sp, modifier = Modifier.align(Alignment.CenterHorizontally).padding(top = 18.dp))
        }
    }
}

@Composable
private fun ModeChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Surface(
        modifier = Modifier.clip(CircleShape).clickable(onClick = onClick),
        color = if (selected) Color(0xFF302A49) else PanelRaised,
        shape = CircleShape
    ) {
        Text(label, color = if (selected) Purple else Muted, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 15.dp, vertical = 9.dp))
    }
}

@Composable
private fun MizakiField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    hint: String = "",
    keyboard: KeyboardType = KeyboardType.Text,
    minLines: Int = 1
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        label = { Text(label) },
        placeholder = { if (hint.isNotBlank()) Text(hint) },
        modifier = Modifier.fillMaxWidth(),
        singleLine = minLines == 1,
        minLines = minLines,
        keyboardOptions = KeyboardOptions(keyboardType = keyboard),
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedTextColor = White,
            unfocusedTextColor = White,
            focusedBorderColor = Purple,
            unfocusedBorderColor = Color(0xFF333D52),
            focusedLabelColor = Purple,
            unfocusedLabelColor = Muted,
            cursorColor = Purple
        )
    )
}

@Composable
private fun FullscreenLoader() {
    Box(Modifier.fillMaxSize().background(Night), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
            BrandMark(52)
            CircularProgressIndicator(color = Purple, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
            Text("Preparing your space…", color = Muted, fontSize = 12.sp)
        }
    }
}

@Composable
private fun BrandMark(size: Int) {
    Box(
        Modifier.size(size.dp).shadow(14.dp, RoundedCornerShape((size / 3).dp))
            .background(Brush.linearGradient(listOf(Color(0xFFBBA8FF), Color(0xFF6F75CC), Color(0xFF4BADC5))), RoundedCornerShape((size / 3).dp)),
        contentAlignment = Alignment.Center
    ) {
        Text("M", color = Color(0xFF111323), fontSize = (size * .55f).sp, fontWeight = FontWeight.Black, letterSpacing = (-2).sp)
    }
}

@Composable
private fun HomeScreen(
    profile: MizakiProfile?,
    serverCount: Int,
    achievementCount: Int,
    loading: Boolean,
    onNavigate: (Destination) -> Unit
) {
    val name = profile?.displayName?.ifBlank { profile.username } ?: "Player"
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 12.dp)) {
        Text("GOOD TO SEE YOU", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Text(name, color = White, fontSize = 29.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(top = 4.dp))
        Text("Your communities are waiting.", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp, bottom = 18.dp))
        Card(shape = RoundedCornerShape(26.dp), colors = CardDefaults.cardColors(containerColor = Color.Transparent), modifier = Modifier.fillMaxWidth().height(184.dp)) {
            Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xFF34305B), Color(0xFF253B59), Color(0xFF20253B)))).padding(19.dp)) {
                Column(Modifier.align(Alignment.CenterStart)) {
                    Text("MIZAKI MOBILE", color = Cyan, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.5.sp)
                    Text("Your world,\nyour people.", color = White, fontSize = 27.sp, lineHeight = 30.sp, fontWeight = FontWeight.Black, modifier = Modifier.padding(top = 9.dp))
                    Text("Built to play together.", color = Color(0xFFD2D7E6), fontSize = 12.sp, modifier = Modifier.padding(top = 7.dp))
                }
            }
        }
        SectionHeading("YOUR SPACE", "A quick look at your account")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatCard("SERVERS", if (loading) "…" else serverCount.toString(), Icons.Rounded.SportsEsports, Modifier.weight(1f))
            StatCard("ACHIEVEMENTS", if (loading) "…" else achievementCount.toString(), Icons.Rounded.EmojiEvents, Modifier.weight(1f))
        }
        SectionHeading("JUMP BACK IN", "Pick up where you left off")
        QuickAction("Find communities", "Explore the servers you belong to", Icons.Rounded.People) { onNavigate(Destination.SERVERS) }
        QuickAction("Open messages", "Private conversations with your people", Icons.Rounded.Forum) { onNavigate(Destination.CHATS) }
        QuickAction("Your achievements", "Every milestone you have unlocked", Icons.Rounded.EmojiEvents) { onNavigate(Destination.ACHIEVEMENTS) }
        QuickAction("Connect Roblox", "Bring your Roblox identity to MIZAKI", Icons.Rounded.Link) { onNavigate(Destination.ROBLOX) }
        QuickAction("Personalize your app", "Themes, profile and connections", Icons.Rounded.Settings) { onNavigate(Destination.SETTINGS) }
        Spacer(Modifier.height(18.dp))
    }
}

@Composable
private fun SectionHeading(title: String, subtitle: String) {
    Column(Modifier.padding(top = 22.dp, bottom = 11.dp)) {
        Text(title, color = White, fontSize = 12.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.3.sp)
        Text(subtitle, color = Muted, fontSize = 11.sp, modifier = Modifier.padding(top = 3.dp))
    }
}

@Composable
private fun StatCard(label: String, value: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier = Modifier) {
    Card(modifier = modifier.height(108.dp), colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(19.dp)) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.SpaceBetween) {
            Icon(icon, contentDescription = null, tint = Purple, modifier = Modifier.size(20.dp))
            Text(value, color = White, fontWeight = FontWeight.ExtraBold, fontSize = 24.sp)
            Text(label, color = Muted, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp)
        }
    }
}

@Composable
private fun QuickAction(title: String, subtitle: String, icon: androidx.compose.ui.graphics.vector.ImageVector, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(bottom = 9.dp).clip(RoundedCornerShape(17.dp))
            .background(Panel).clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFF292643)), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = Purple, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f).padding(start = 12.dp)) {
            Text(title, color = White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
            Text(subtitle, color = Muted, fontSize = 10.sp, modifier = Modifier.padding(top = 3.dp))
        }
        Icon(Icons.Rounded.ArrowForward, contentDescription = null, tint = Muted, modifier = Modifier.size(17.dp))
    }
}

@Composable
private fun ServersScreen(servers: List<MizakiServer>, loading: Boolean) {
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 12.dp)) {
        Text("YOUR COMMUNITIES", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Text("Servers", color = White, fontWeight = FontWeight.ExtraBold, fontSize = 29.sp, modifier = Modifier.padding(top = 4.dp))
        Text("Places where your people meet.", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp, bottom = 18.dp))
        when {
            loading -> Box(Modifier.fillMaxWidth().padding(34.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Purple) }
            servers.isEmpty() -> EmptyState("No servers yet", "When you join or create a community on MIZAKI, it will appear here.", Icons.Rounded.SportsEsports)
            else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(9.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                items(servers, key = { it.id }) { server ->
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(17.dp)).background(Panel).padding(14.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(46.dp).clip(RoundedCornerShape(14.dp)).background(Brush.linearGradient(listOf(Purple, Color(0xFF596FB8)))), contentAlignment = Alignment.Center) {
                            Text(server.name.take(1).uppercase(), fontWeight = FontWeight.Black, color = Night, fontSize = 19.sp)
                        }
                        Column(Modifier.weight(1f).padding(start = 12.dp)) {
                            Text(server.name, color = White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
                            Text(server.description.ifBlank { "Your community on MIZAKI" }, color = Muted, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FriendsScreen(
    friends: List<MizakiFriend>,
    loading: Boolean,
    session: MizakiSession,
    onChanged: () -> Unit
) {
    var search by rememberSaveable { mutableStateOf("") }
    var found by remember { mutableStateOf<MizakiFriend?>(null) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 12.dp)) {
        Text("YOUR PEOPLE", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Text("Friends", color = White, fontWeight = FontWeight.ExtraBold, fontSize = 29.sp, modifier = Modifier.padding(top = 4.dp))
        Text("Find players and keep your crew close.", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp, bottom = 16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { MizakiField(search, { search = it; found = null; message = "" }, "Find by exact username") }
            Spacer(Modifier.width(8.dp))
            Button(
                onClick = {
                    scope.launch {
                        busy = true
                        message = ""
                        try {
                            found = MizakiApi.findMember(session, search)
                            if (found == null) message = "No member with that username was found."
                        } catch (error: Exception) {
                            message = error.message ?: "Search failed."
                        } finally { busy = false }
                    }
                },
                enabled = search.isNotBlank() && !busy,
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 14.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Purple, contentColor = Night)
            ) {
                if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Night)
                else Icon(Icons.Rounded.Search, contentDescription = "Search")
            }
        }
        if (found != null) {
            Row(Modifier.fillMaxWidth().padding(top = 10.dp).clip(RoundedCornerShape(15.dp)).background(PanelRaised).padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(found!!.displayName, color = White, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Text("@" + found!!.username, color = Muted, fontSize = 11.sp)
                }
                Button(
                    onClick = {
                        scope.launch {
                            busy = true
                            try {
                                MizakiApi.sendFriendRequest(session, found!!.id)
                                message = "Friend request sent."
                                found = null
                                onChanged()
                            } catch (error: Exception) {
                                message = error.message ?: "Couldn't send request."
                            } finally { busy = false }
                        }
                    },
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Purple, contentColor = Night)
                ) { Text("Add") }
            }
        }
        if (message.isNotBlank()) Text(message, color = if (message.contains("sent")) Good else Danger, fontSize = 11.sp, modifier = Modifier.padding(top = 8.dp))
        SectionHeading("YOUR NETWORK", "Accepted friends and pending requests")
        when {
            loading -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Purple) }
            friends.isEmpty() -> EmptyState("Your circle starts here", "Search for a MIZAKI username above to send your first friend request.", Icons.Rounded.People)
            else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 18.dp)) {
                items(friends, key = { it.id }) { friend ->
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(Panel).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        AvatarLetter(friend.displayName)
                        Column(Modifier.weight(1f).padding(start = 10.dp)) {
                            Text(friend.displayName, color = White, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                            Text("@" + friend.username, color = Muted, fontSize = 10.sp)
                            Text(
                                if (friend.status == "accepted") "Friend" else if (friend.outgoing) "Request sent" else "Incoming request",
                                color = if (friend.status == "accepted") Good else Cyan,
                                fontSize = 10.sp,
                                modifier = Modifier.padding(top = 2.dp)
                            )
                        }
                        if (friend.status == "pending" && !friend.outgoing) {
                            IconButton(onClick = {
                                scope.launch {
                                    runCatching { MizakiApi.acceptFriendRequest(session, friend.id) }
                                        .onSuccess { onChanged() }
                                        .onFailure { message = it.message ?: "Couldn't accept request." }
                                }
                            }) { Icon(Icons.Rounded.Check, contentDescription = "Accept request", tint = Good) }
                        } else if (friend.status == "pending") {
                            IconButton(onClick = {
                                scope.launch {
                                    runCatching { MizakiApi.deleteFriendRequest(session, friend.id, friend.outgoing) }
                                        .onSuccess { onChanged() }
                                        .onFailure { message = it.message ?: "Couldn't cancel request." }
                                }
                            }) { Icon(Icons.Rounded.Close, contentDescription = "Cancel request", tint = Muted) }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ProfileScreen(profile: MizakiProfile?, loading: Boolean, session: MizakiSession, onSaved: (MizakiProfile) -> Unit) {
    var displayName by remember(profile?.displayName) { mutableStateOf(profile?.displayName.orEmpty()) }
    var bio by remember(profile?.bio) { mutableStateOf(profile?.bio.orEmpty()) }
    var notice by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 12.dp)) {
        Text("YOUR IDENTITY", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Text("Profile", color = White, fontWeight = FontWeight.ExtraBold, fontSize = 29.sp, modifier = Modifier.padding(top = 4.dp))
        Text("Make your MIZAKI profile yours.", color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 4.dp, bottom = 18.dp))
        if (profile == null && loading) {
            Box(Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Purple) }
        } else if (profile != null) {
            Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(21.dp), modifier = Modifier.fillMaxWidth()) {
                Row(Modifier.background(Brush.linearGradient(listOf(Color(0xFF3D345F), Color(0xFF1D4A63,)))) .padding(17.dp), verticalAlignment = Alignment.CenterVertically) {
                    AvatarLetter(profile.displayName, 60)
                    Column(Modifier.padding(start = 13.dp)) {
                        Text(profile.displayName, color = White, fontWeight = FontWeight.Black, fontSize = 18.sp)
                        Text("@" + profile.username, color = Color(0xFFD3D7E7), fontSize = 11.sp)
                        if (!profile.robloxUsername.isNullOrBlank()) Text("ROBLOX ✓ " + profile.robloxUsername, color = Cyan, fontSize = 10.sp)
                    }
                }
            }
            SectionHeading("PUBLIC DETAILS", "Your username stays protected by verified changes")
            MizakiField(profile.username, {}, "Username")
            Spacer(Modifier.height(9.dp))
            MizakiField(displayName, { displayName = it.take(32) }, "Display name")
            Spacer(Modifier.height(9.dp))
            MizakiField(bio, { bio = it.take(160) }, "About you", "A little about your gaming world", minLines = 3)
            Text(bio.length.toString() + "/160", color = Muted, fontSize = 10.sp, modifier = Modifier.align(Alignment.End).padding(top = 4.dp))
            if (notice.isNotBlank()) Text(notice, color = if (notice.startsWith("Saved")) Good else Danger, fontSize = 11.sp, modifier = Modifier.padding(top = 8.dp))
            Button(
                onClick = {
                    scope.launch {
                        saving = true
                        notice = ""
                        try {
                            val saved = MizakiApi.saveProfile(session, displayName, bio)
                            onSaved(saved)
                            notice = "Saved to your MIZAKI account."
                        } catch (error: Exception) {
                            notice = error.message ?: "Couldn't save your profile."
                        } finally { saving = false }
                    }
                },
                enabled = !saving && displayName.isNotBlank(),
                modifier = Modifier.fillMaxWidth().padding(top = 13.dp).height(49.dp),
                shape = RoundedCornerShape(15.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Purple, contentColor = Night)
            ) {
                if (saving) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = Night)
                else Text("Save profile", fontWeight = FontWeight.Bold)
            }
        } else {
            EmptyState("Profile unavailable", "Refresh after confirming your email and signing in.", Icons.Rounded.Person)
        }
        Spacer(Modifier.height(22.dp))
    }
}

@Composable
private fun AchievementsScreen(achievements: List<MizakiAchievement>, loading: Boolean) {
    val earned = achievements.count { it.unlocked }
    val progress = if (achievements.isEmpty()) 0f else earned.toFloat() / achievements.size
    val animatedProgress by animateFloatAsState(progress, label = "collection-progress")
    Column(Modifier.fillMaxSize().padding(horizontal = 18.dp, vertical = 12.dp)) {
        Text("THE COLLECTION", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Text("Achievements", color = White, fontWeight = FontWeight.ExtraBold, fontSize = 28.sp, modifier = Modifier.padding(top = 4.dp))
        Text(earned.toString() + " / " + achievements.size + " unlocked", color = Muted, fontSize = 12.sp, modifier = Modifier.padding(top = 4.dp, bottom = 14.dp))
        Box(Modifier.fillMaxWidth().height(7.dp).clip(CircleShape).background(PanelRaised)) {
            Box(Modifier.fillMaxWidth(animatedProgress).height(7.dp).clip(CircleShape).background(Brush.horizontalGradient(listOf(Purple, Cyan))))
        }
        Spacer(Modifier.height(15.dp))
        when {
            loading -> Box(Modifier.fillMaxWidth().padding(28.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = Purple) }
            achievements.isEmpty() -> EmptyState("No achievements to show yet", "Your active public achievements will appear here.", Icons.Rounded.EmojiEvents)
            else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(bottom = 20.dp)) {
                items(achievements, key = { it.id }) { item ->
                    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(15.dp)).background(Panel).padding(13.dp), verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(42.dp).clip(RoundedCornerShape(13.dp)).background(if (item.unlocked) Color(0xFF3B3557) else PanelRaised), contentAlignment = Alignment.Center) {
                            Text(item.icon.ifBlank { "🏆" }, fontSize = 20.sp)
                        }
                        Column(Modifier.weight(1f).padding(start = 11.dp)) {
                            Text(item.name, color = if (item.unlocked) White else Muted, fontSize = 13.sp, fontWeight = FontWeight.Bold)
                            Text(item.description.ifBlank { item.category }, color = Muted, fontSize = 10.sp, maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp))
                            Text(item.rarity.uppercase(), color = Purple, fontSize = 9.sp, fontWeight = FontWeight.Bold, letterSpacing = 1.sp, modifier = Modifier.padding(top = 5.dp))
                        }
                        if (item.unlocked) Icon(Icons.Rounded.Check, contentDescription = "Unlocked", tint = Good)
                    }
                }
            }
        }
    }
}

@Composable
private fun WebFeatureScreen(title: String, description: String, action: String, url: String) {
    val context = LocalContext.current
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 12.dp)) {
        Text("MIZAKI FEATURES", color = Cyan, fontSize = 10.sp, fontWeight = FontWeight.Bold, letterSpacing = 2.sp)
        Text(title, color = White, fontWeight = FontWeight.ExtraBold, fontSize = 28.sp, modifier = Modifier.padding(top = 4.dp))
        Text(description, color = Muted, fontSize = 13.sp, modifier = Modifier.padding(top = 5.dp, bottom = 18.dp))
        EmptyState("Native upgrade in progress", "This feature remains available on the MIZAKI website while its complete native version is being built.", Icons.Rounded.Link)
        Button(
            onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) },
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(15.dp),
            colors = ButtonDefaults.buttonColors(containerColor = Purple, contentColor = Night)
        ) {
            Text(action, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(8.dp))
            Icon(Icons.Rounded.ArrowForward, contentDescription = null, modifier = Modifier.size(17.dp))
        }
    }
}

@Composable
private fun EmptyState(title: String, subtitle: String, icon: androidx.compose.ui.graphics.vector.ImageVector) {
    Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(21.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 22.dp, vertical = 25.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.size(54.dp).clip(RoundedCornerShape(18.dp)).background(Color(0xFF2A2942)), contentAlignment = Alignment.Center) {
                Icon(icon, contentDescription = null, tint = Purple, modifier = Modifier.size(25.dp))
            }
            Text(title, color = White, fontWeight = FontWeight.Bold, fontSize = 15.sp, modifier = Modifier.padding(top = 13.dp))
            Text(subtitle, color = Muted, fontSize = 11.sp, lineHeight = 17.sp, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
private fun AvatarLetter(name: String, size: Int = 44) {
    Box(Modifier.size(size.dp).clip(CircleShape).background(Brush.linearGradient(listOf(Color(0xFFB7A1FF), Color(0xFF66C9D8)))), contentAlignment = Alignment.Center) {
        Text(name.take(1).uppercase().ifBlank { "M" }, color = Night, fontSize = (size * .38f).sp, fontWeight = FontWeight.Black)
    }
}
