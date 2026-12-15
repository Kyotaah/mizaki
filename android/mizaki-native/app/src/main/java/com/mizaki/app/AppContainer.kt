package com.mizaki.app

import android.content.Context
import com.mizaki.app.core.auth.AuthApi
import com.mizaki.app.core.auth.AuthRepository
import com.mizaki.app.core.auth.KeystoreSessionStorage
import com.mizaki.app.core.auth.SecureSessionStore
import com.mizaki.app.core.data.AchievementsApi
import com.mizaki.app.core.data.ChatApi
import com.mizaki.app.core.data.ServersApi
import com.mizaki.app.core.data.FriendsApi
import com.mizaki.app.core.data.NotificationsApi
import com.mizaki.app.core.data.ProfileApi
import com.mizaki.app.core.data.PresenceApi
import com.mizaki.app.core.data.RestClient
import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.OkHttpTransport
import com.mizaki.app.core.prefs.PrefsRepository
import com.mizaki.app.core.update.UpdateChecker
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient

/** Hand-wired dependencies. Small on purpose; Hilt can replace this if the graph grows. */
class AppContainer(context: Context) {
    val configured = BuildConfig.SUPABASE_ANON_KEY.isNotBlank()
    val http: Http = OkHttpTransport(
        OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(25, TimeUnit.SECONDS)
            .callTimeout(40, TimeUnit.SECONDS)
            .build()
    )
    private val authApi = AuthApi(
        BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_ANON_KEY, http,
        verifyRedirect = BuildConfig.WORKER_URL + "/auth/verify",
    )
    val auth = AuthRepository(authApi, KeystoreSessionStorage(SecureSessionStore(context)))
    private val rest = RestClient(BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_ANON_KEY, BuildConfig.WORKER_URL, http)
    val profileApi = ProfileApi(rest)
    val presenceApi = PresenceApi(rest)
    val achievementsApi = AchievementsApi(rest)
    val friendsApi = FriendsApi(rest)
    val serversApi = ServersApi(rest)
    val chatApi = ChatApi(rest)
    val notificationsApi = NotificationsApi(rest)
    val prefs = PrefsRepository(context)
    val updates = UpdateChecker(http, BuildConfig.VERSION_CODE, BuildConfig.VERSION_NAME)
}
