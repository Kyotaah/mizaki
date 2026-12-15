package com.mizaki.app.ui

import android.graphics.Color as AndroidColor
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import com.mizaki.app.ui.friends.FriendsScreen
import com.mizaki.app.ui.friends.FriendsViewModel
import com.mizaki.app.ui.home.ProfileUi
import com.mizaki.app.ui.inbox.NotificationsScreen
import com.mizaki.app.ui.servers.ChatScreen
import com.mizaki.app.ui.servers.ChatViewModel
import com.mizaki.app.ui.servers.ServersScreen
import com.mizaki.app.ui.servers.ServersViewModel
import com.mizaki.app.ui.inbox.NotificationsViewModel
import com.mizaki.app.ui.profile.EditProfileScreen
import com.mizaki.app.ui.profile.EditProfileViewModel
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toIntSize
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.mizaki.app.AppContainer
import com.mizaki.app.core.auth.AuthState
import com.mizaki.app.design.Layout
import com.mizaki.app.ui.achievements.AchievementsScreen
import com.mizaki.app.ui.achievements.AchievementsViewModel
import com.mizaki.app.ui.auth.AuthScreen
import com.mizaki.app.ui.auth.AuthViewModel
import com.mizaki.app.ui.components.GlassSidebar
import com.mizaki.app.ui.components.GlassTabBar
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.LocalBackdrop
import com.mizaki.app.ui.components.NavItem
import com.mizaki.app.ui.components.Wallpaper
import com.mizaki.app.ui.home.HomeScreen
import com.mizaki.app.ui.home.HomeViewModel
import com.mizaki.app.ui.home.ProfileScreen
import com.mizaki.app.ui.deco.LocalDecorations
import com.mizaki.app.ui.deco.rememberDecorationPack
import com.mizaki.app.ui.settings.SettingsScreen
import com.mizaki.app.presence.ActivityMonitorService
import com.mizaki.app.ui.theme.EaseIos
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizakiTheme
import kotlinx.coroutines.launch

@Composable
fun MizakiRoot(container: AppContainer) {
    val appearance by container.prefs.appearance.collectAsState()
    val auth by container.auth.state.collectAsState()
    LaunchedEffect(Unit) {
        container.auth.restore()
        container.updates.check()
    }

    MizakiTheme(appearance) {
        SystemBars(light = Miz.colors.isLight)
        when (val state = auth) {
            AuthState.Loading -> Box(Modifier.fillMaxSize().background(Miz.colors.bg), Alignment.Center) {
                CircularProgressIndicator(color = Miz.colors.accent)
            }
            AuthState.SignedOut -> {
                val vm: AuthViewModel = viewModel(factory = AuthViewModel.Factory(container.auth, container.configured))
                AuthScreen(vm)
            }
            is AuthState.SignedIn -> Shell(container, state)
        }
    }
}

/** Status and navigation bar icons follow the chosen theme (the website tints the status bar with each theme's background). */
@Composable
private fun SystemBars(light: Boolean) {
    val activity = LocalContext.current as? ComponentActivity ?: return
    SideEffect {
        val style = if (light) SystemBarStyle.light(AndroidColor.TRANSPARENT, AndroidColor.TRANSPARENT)
        else SystemBarStyle.dark(AndroidColor.TRANSPARENT)
        activity.enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    }
}

private object Route {
    const val HOME = "home"
    const val SERVERS = "servers"
    const val SERVER = "servers/{serverId}"
    const val FRIENDS = "friends"
    const val PROFILE = "profile"
    const val ACHIEVEMENTS = "achievements"
    const val SETTINGS = "settings"
    const val EDIT_PROFILE = "profile/edit"
    const val NOTIFICATIONS = "notifications"
    val tabs = listOf(HOME, SERVERS, FRIENDS, ACHIEVEMENTS, SETTINGS)

    fun server(id: String) = "servers/$id"

    /** Pages that open from a tab keep that tab highlighted. */
    fun tabFor(route: String?): String? = when (route) {
        PROFILE, EDIT_PROFILE, NOTIFICATIONS -> HOME
        SERVER -> SERVERS
        else -> route
    }
}

private fun tabItems(friendRequests: Int, unreadNotifications: Int) = listOf(
    NavItem("Home", IconKind.Home, badge = unreadNotifications),
    NavItem("Servers", IconKind.Chat),
    NavItem("Friends", IconKind.Users, badge = friendRequests),
    NavItem("Achievements", IconKind.Trophy, short = "Awards"),
    NavItem("Settings", IconKind.Sliders),
)

private fun NavHostController.goTab(route: String) {
    navigate(route) {
        popUpTo(Route.HOME) { inclusive = false }
        launchSingleTop = true
    }
}

@Composable
private fun Shell(container: AppContainer, state: AuthState.SignedIn) {
    val nav = rememberNavController()
    val scope = rememberCoroutineScope()
    val appContext = LocalContext.current
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val route = nav.currentBackStackEntryAsState().value?.destination?.route
    val selected = Route.tabs.indexOf(Route.tabFor(route)).coerceAtLeast(0)
    val uid = state.session.userId
    val homeVm: HomeViewModel = viewModel(key = "home-$uid", factory = HomeViewModel.Factory(container.auth, container.profileApi))
    val achievementsVm: AchievementsViewModel =
        viewModel(key = "ach-$uid", factory = AchievementsViewModel.Factory(container.auth, container.achievementsApi))
    val friendsVm: FriendsViewModel = viewModel(key = "friends-$uid", factory = FriendsViewModel.Factory(container.auth, container.friendsApi))
    val inboxVm: NotificationsViewModel =
        viewModel(key = "inbox-$uid", factory = NotificationsViewModel.Factory(container.auth, container.notificationsApi))
    val serversVm: ServersViewModel =
        viewModel(key = "servers-$uid", factory = ServersViewModel.Factory(container.auth, container.serversApi))
    val friendsUi by friendsVm.state.collectAsState()
    val inboxUi by inboxVm.state.collectAsState()
    val tabItems = tabItems(friendsUi.incomingCount, inboxUi.unread)

    // Keeps the badges fresh while the app is on screen: every 90 seconds, and straight away when it comes back.
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(uid, lifecycle) {
        var first = true
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                if (!first) { friendsVm.refresh(silent = true); inboxVm.refresh(silent = true) }
                first = false
                delay(90_000)
            }
        }
    }

    val width = widthDp()
    val sidebar = Layout.useSidebar(width)
    val density = LocalDensity.current
    val imeOpen = WindowInsets.ime.getBottom(density) > 0
    val navBarBottom = with(density) { WindowInsets.navigationBars.getBottom(density).toDp() }

    // Page content, wallpaper included, is recorded so the glass bars can blur what scrolls behind them.
    val backdrop = rememberGraphicsLayer()
    // The website's page bottom padding: tab bar + its gap + system bar + 56 (72 with the sidebar).
    val bottomInset = Layout.pageBottomDp(sidebar).dp + navBarBottom

    val decorations = rememberDecorationPack()

    CompositionLocalProvider(LocalBackdrop provides backdrop, LocalBottomInset provides bottomInset, LocalDecorations provides decorations) {
        Box(Modifier.fillMaxSize().background(c.bg)) {
            Box(
                Modifier.fillMaxSize().drawWithContent {
                    backdrop.record(this, layoutDirection, size.toIntSize()) { this@drawWithContent.drawContent() }
                    drawLayer(backdrop)
                },
            ) {
                Wallpaper()
                Row(Modifier.fillMaxSize()) {
                    if (sidebar) Spacer(Modifier.width(Layout.SIDEBAR_DP.dp))
                    Box(
                        Modifier.weight(1f).fillMaxSize()
                            .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal))
                            .imePadding(),
                    ) {
                        val enter = if (reduced) EnterTransition.None
                        else fadeIn(tween(280, easing = EaseIos)) + slideInVertically(tween(280, easing = EaseIos)) { it / 60 }
                        val exit = if (reduced) ExitTransition.None else fadeOut(tween(120))
                        NavHost(
                            nav, startDestination = Route.HOME,
                            enterTransition = { enter }, exitTransition = { exit },
                            popEnterTransition = { enter }, popExitTransition = { exit },
                        ) {
                            composable(Route.HOME) {
                                HomeScreen(
                                    homeVm,
                                    unreadNotifications = inboxUi.unread,
                                    onOpenProfile = { nav.goTab(Route.PROFILE) },
                                    onOpenNotifications = { nav.navigate(Route.NOTIFICATIONS) { launchSingleTop = true } },
                                    onOpenAchievements = { nav.goTab(Route.ACHIEVEMENTS) },
                                    onOpenSettings = { nav.goTab(Route.SETTINGS) },
                                )
                            }
                            composable(Route.SERVERS) {
                                ServersScreen(serversVm, uid, onOpen = { id -> nav.navigate(Route.server(id)) { launchSingleTop = true } })
                            }
                            composable(Route.SERVER, arguments = listOf(navArgument("serverId") { type = NavType.StringType })) { entry ->
                                val serverId = entry.arguments?.getString("serverId").orEmpty()
                                val chatVm: ChatViewModel = viewModel(
                                    key = "chat-$uid-$serverId",
                                    factory = ChatViewModel.Factory(container.auth, container.serversApi, container.chatApi, serverId, uid),
                                )
                                ChatScreen(chatVm, uid, onBack = { nav.popBackStack() })
                            }
                            composable(Route.FRIENDS) { FriendsScreen(friendsVm) }
                            composable(Route.PROFILE) { ProfileScreen(homeVm, state.session, container.presenceApi, onEdit = { nav.navigate(Route.EDIT_PROFILE) { launchSingleTop = true } }) }
                            composable(Route.EDIT_PROFILE) {
                                val profile = (homeVm.state.value as? ProfileUi.Ready)?.profile
                                if (profile == null) {
                                    LaunchedEffect(Unit) { nav.popBackStack() }
                                } else {
                                    val editVm: EditProfileViewModel = viewModel(
                                        key = "edit-$uid",
                                        factory = EditProfileViewModel.Factory(container.auth, container.profileApi, profile, homeVm::applyProfile),
                                    )
                                    EditProfileScreen(editVm, onBack = { nav.popBackStack() })
                                }
                            }
                            composable(Route.NOTIFICATIONS) { NotificationsScreen(inboxVm, onBack = { nav.popBackStack() }) }
                            composable(Route.ACHIEVEMENTS) { AchievementsScreen(achievementsVm) }
                            composable(Route.SETTINGS) {
                                SettingsScreen(state.session, container.prefs, container.updates, container.presenceApi, onSignOut = { ActivityMonitorService.stop(appContext); scope.launch { container.auth.signOut() } })
                            }
                        }
                    }
                }
            }

            // Navigation floats above the recorded content.
            if (sidebar) {
                GlassSidebar(tabItems, selected, { nav.goTab(Route.tabs[it]) }, Modifier.align(Alignment.CenterStart))
            } else if (!imeOpen) {
                Box(
                    Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                        .windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Bottom + WindowInsetsSides.Horizontal))
                        .padding(start = Layout.TAB_BAR_SIDE_MARGIN_DP.dp, end = Layout.TAB_BAR_SIDE_MARGIN_DP.dp, bottom = Layout.TAB_BAR_BOTTOM_MARGIN_DP.dp),
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    GlassTabBar(tabItems, selected, { nav.goTab(Route.tabs[it]) }, Modifier.widthIn(max = Layout.TAB_BAR_MAX_DP.dp))
                }
            }
        }
    }
}
