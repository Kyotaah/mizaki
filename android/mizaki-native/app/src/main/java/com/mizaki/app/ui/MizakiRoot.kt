package com.mizaki.app.ui

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.mizaki.app.AppContainer
import com.mizaki.app.core.auth.AuthState
import com.mizaki.app.ui.auth.AuthScreen
import com.mizaki.app.ui.auth.AuthViewModel
import com.mizaki.app.ui.components.IconKind
import com.mizaki.app.ui.components.MizIcon
import com.mizaki.app.ui.home.HomeScreen
import com.mizaki.app.ui.home.HomeViewModel
import com.mizaki.app.ui.settings.SettingsScreen
import com.mizaki.app.ui.theme.LocalReducedMotion
import com.mizaki.app.ui.theme.Miz
import com.mizaki.app.ui.theme.MizakiTheme
import kotlinx.coroutines.launch

@Composable
fun MizakiRoot(container: AppContainer) {
    val appearance by container.prefs.appearance.collectAsState()
    val auth by container.auth.state.collectAsState()
    LaunchedEffect(Unit) { container.auth.restore() }

    MizakiTheme(appearance) {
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

private const val HOME = "home"
private const val SETTINGS = "settings"

@Composable
private fun Shell(container: AppContainer, state: AuthState.SignedIn) {
    val nav = rememberNavController()
    val scope = rememberCoroutineScope()
    val c = Miz.colors
    val reduced = LocalReducedMotion.current
    val route = nav.currentBackStackEntryAsState().value?.destination?.route
    val homeVm: HomeViewModel = viewModel(key = "home-${state.session.userId}", factory = HomeViewModel.Factory(container.auth, container.profileApi))

    Scaffold(
        containerColor = c.bg,
        bottomBar = {
            NavigationBar(containerColor = c.panel) {
                listOf(Triple(HOME, "Home", IconKind.Home), Triple(SETTINGS, "Settings", IconKind.Sliders)).forEach { (r, label, icon) ->
                    NavigationBarItem(
                        selected = route == r,
                        onClick = {
                            if (route != r) nav.navigate(r) { popUpTo(HOME); launchSingleTop = true }
                        },
                        icon = { MizIcon(icon, if (route == r) c.accent else c.muted) },
                        label = { Text(label) },
                        colors = NavigationBarItemDefaults.colors(
                            selectedTextColor = c.accent, unselectedTextColor = c.muted, indicatorColor = c.fill,
                        ),
                    )
                }
            }
        },
    ) { padding ->
        val enter = if (reduced) EnterTransition.None else fadeIn(tween(200))
        val exit = if (reduced) ExitTransition.None else fadeOut(tween(120))
        NavHost(
            nav, startDestination = HOME, modifier = Modifier.padding(padding),
            enterTransition = { enter }, exitTransition = { exit },
            popEnterTransition = { enter }, popExitTransition = { exit },
        ) {
            composable(HOME) { HomeScreen(homeVm) }
            composable(SETTINGS) {
                SettingsScreen(state.session, container.prefs, onSignOut = { scope.launch { container.auth.signOut() } })
            }
        }
    }
}
