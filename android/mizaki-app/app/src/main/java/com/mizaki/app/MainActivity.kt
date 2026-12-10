package com.mizaki.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.ComponentActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import com.mizaki.app.mochy.MochyService
import com.mizaki.app.mochy.MochyState
import kotlin.math.max

/**
 * Hosts the live MIZAKI website full screen. Everything the site does on the web (chat, shop, profile
 * studio, admin) works here with the same styles, because it is the same site.
 */
class MainActivity : ComponentActivity() {
    private lateinit var root: FrameLayout
    private lateinit var webView: WebView
    private val baseUri: Uri = Uri.parse(BuildConfig.MIZAKI_WEB_URL)
    private val baseOriginRule: String = buildString {
        append("https://")
        append(baseUri.host?.lowercase() ?: error("MIZAKI_WEB_URL must include a host"))
        if (baseUri.port != -1 && baseUri.port != 443) append(":").append(baseUri.port)
    }
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var nativeBridge: NativeBridge

    // Injected only into the exact MIZAKI origin, before its page scripts run.
    // Native commands are sent through WebMessageListener, not JavascriptInterface.
    private val nativeBridgeScript = """
        (() => {
          if (window.top !== window) return;
          const host = window.MizakiNativeHost;
          if (!host || typeof host.postMessage !== "function") return;
          let cachedInfo = "{}";
          const send = (action, values = {}) => {
            try { host.postMessage(JSON.stringify({ action, ...values })); } catch (_) {}
          };
          window.addEventListener("mizaki-native-info", (event) => {
            if (typeof event.detail === "string") cachedInfo = event.detail;
          });
          Object.defineProperty(window, "MizakiNative", {
            configurable: false,
            enumerable: false,
            value: Object.freeze({
              getInfo: () => cachedInfo,
              pairWithCode: (code) => send("pairWithCode", { code: String(code) }),
              startMonitoring: () => send("startMonitoring"),
              stopMonitoring: () => send("stopMonitoring"),
              unlink: () => send("unlink"),
              openListenerSettings: () => send("openListenerSettings"),
              requestNotificationPermission: () => send("requestNotificationPermission"),
              openMochy: () => send("openMochy"),
              setChrome: (color, lightContent) => send("setChrome", {
                color: String(color), lightContent: Boolean(lightContent)
              })
            })
          });
        })();
    """.trimIndent()

    /** True while the MIZAKI page itself (not an error page or another site) is showing. */
    @Volatile var trustedPage: Boolean = false
        private set

    private var failedUrl: String? = null
    private var showingOffline = false
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermission: PermissionRequest? = null
    private var eventQueued = false

    private val fileLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data))
        fileCallback = null
    }

    private val micLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val request = pendingPermission
        pendingPermission = null
        if (request != null) {
            if (granted) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request.deny()
        }
    }

    private val notificationLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (!granted) prefs().edit().putBoolean(KEY_NOTIF_DENIED, true).apply()
        MochyState.changed()
    }

    private val stateListener: () -> Unit = { queueNativeEvent() }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            handler.post { if (showingOffline) retry() }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        root = FrameLayout(this).apply { setBackgroundColor(DEFAULT_BG) }
        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            setBackgroundColor(DEFAULT_BG)
            overScrollMode = View.OVER_SCROLL_NEVER
        }
        root.addView(webView)
        setContentView(root)
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        // Keep the page clear of the status bar, display cutout, navigation bar and keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
            view.setPadding(bars.left, bars.top, bars.right, max(bars.bottom, ime.bottom))
            WindowInsetsCompat.CONSUMED
        }

        configureWebView()
        // Never fall back to addJavascriptInterface: older WebViews simply get the web experience
        // without native-only features rather than receiving a less-secure bridge.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        ) {
            nativeBridge = NativeBridge(this)
            WebViewCompat.addWebMessageListener(
                webView,
                "MizakiNativeHost",
                setOf(baseOriginRule),
            ) { _, message, sourceOrigin, isMainFrame, _ ->
                nativeBridge.handleMessage(message.data.orEmpty(), sourceOrigin, isMainFrame)
            }
            WebViewCompat.addDocumentStartJavaScript(webView, nativeBridgeScript, setOf(baseOriginRule))
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
            }
        })

        getSystemService(ConnectivityManager::class.java)?.let { runCatching { it.registerDefaultNetworkCallback(networkCallback) } }
        MochyState.addListener(stateListener)

        if (savedInstanceState != null) webView.restoreState(savedInstanceState)
        if (webView.url == null) webView.loadUrl(startUrl(intent))
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            setSupportMultipleWindows(false)
            textZoom = 100 // the site has its own "Larger text" setting
            userAgentString = "$userAgentString MizakiAndroid/${BuildConfig.VERSION_NAME}"
        }
        CookieManager.getInstance().setAcceptCookie(true)

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                if (uri.scheme == "mizaki-retry") { retry(); return true }
                if (isOurs(uri)) return false
                openExternally(uri)
                return true
            }

            override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
                trustedPage = isOurs(Uri.parse(url))
            }

            override fun onPageFinished(view: WebView, url: String) {
                trustedPage = isOurs(Uri.parse(url))
                if (trustedPage) { showingOffline = false; failedUrl = null }
                CookieManager.getInstance().flush()
                queueNativeEvent()
            }

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame || error.errorCode == ERROR_UNKNOWN) return
                failedUrl = request.url.toString()
                showingOffline = true
                trustedPage = false
                view.loadUrl("file:///android_asset/offline.html")
            }

            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                // The renderer crashed or was reclaimed. Rebuild the activity instead of leaving a blank screen.
                handler.post { recreate() }
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams,
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    fileLauncher.launch(params.createIntent())
                    true
                } catch (_: Exception) {
                    fileCallback = null
                    false
                }
            }

            override fun onPermissionRequest(request: PermissionRequest) {
                // Only the MIZAKI site may ask, and only for the microphone (voice messages).
                val ours = isOurs(request.origin)
                val wantsMic = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                val wantsOther = request.resources.any { it != PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                if (!ours || !wantsMic || wantsOther) { request.deny(); return }
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingPermission?.deny()
                    pendingPermission = request
                    micLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }

        webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
            if (!url.startsWith("https://")) return@setDownloadListener
            runCatching {
                val request = DownloadManager.Request(Uri.parse(url))
                    .setMimeType(mimeType)
                    .addRequestHeader("User-Agent", userAgent)
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                    .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, URLUtil.guessFileName(url, contentDisposition, mimeType))
                getSystemService(DownloadManager::class.java).enqueue(request)
            }
        }
    }

    /** Exact HTTPS origin check, including the effective port; user-info authorities are rejected. */
    fun isTrustedOrigin(uri: Uri?): Boolean {
        if (uri == null || !uri.scheme.equals("https", ignoreCase = true)) return false
        if (uri.host?.equals(baseUri.host, ignoreCase = true) != true) return false
        if (uri.encodedAuthority?.contains("@") == true) return false
        val expectedPort = if (baseUri.port == -1) 443 else baseUri.port
        val actualPort = if (uri.port == -1) 443 else uri.port
        return actualPort == expectedPort
    }

    private fun isOurs(uri: Uri?): Boolean = isTrustedOrigin(uri)

    private fun startUrl(intent: Intent?): String {
        val data = intent?.data
        return if (data != null && isOurs(data)) data.toString() else BuildConfig.MIZAKI_WEB_URL
    }

    private fun openExternally(uri: Uri) {
        runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)) }
    }

    private fun retry() {
        showingOffline = false
        webView.loadUrl(failedUrl ?: BuildConfig.MIZAKI_WEB_URL)
    }

    /** Called by the bridge: match the status bar and navigation bar to the current theme. */
    fun applyChrome(color: Int, lightContent: Boolean) {
        root.setBackgroundColor(color)
        webView.setBackgroundColor(color)
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !lightContent
            isAppearanceLightNavigationBars = !lightContent
        }
    }

    fun askForNotifications() {
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED &&
            !prefs().getBoolean(KEY_NOTIF_DENIED, false)
        ) {
            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        // Already asked once, or older Android: the system settings page is the only place left.
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        runCatching { startActivity(intent) }
    }

    private fun prefs() = getSharedPreferences("mizaki_app_ui", Context.MODE_PRIVATE)

    /** Tells the page something changed, at most a few times a second. */
    private fun queueNativeEvent() {
        if (eventQueued) return
        eventQueued = true
        handler.postDelayed({
            eventQueued = false
            if (trustedPage && isOurs(Uri.parse(webView.url ?: ""))) {
                val info = JSONObject.quote(MochyState.infoJson(this))
                val script = "window.dispatchEvent(new CustomEvent('mizaki-native-info',{detail:$info}));" +
                    "window.dispatchEvent(new Event('mizaki-native'));"
                webView.evaluateJavascript(script, null)
            }
        }, 400L)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val data = intent.data
        if (data != null && isOurs(data)) webView.loadUrl(data.toString())
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        // Come back to listening if the user left it on and the service was stopped by the system.
        if (MochyState.monitoringWanted(this) && SecureTokenStore.isLinked(this)) MochyService.start(this)
        queueNativeEvent()
    }

    override fun onPause() {
        webView.onPause()
        CookieManager.getInstance().flush()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        MochyState.removeListener(stateListener)
        getSystemService(ConnectivityManager::class.java)?.let { runCatching { it.unregisterNetworkCallback(networkCallback) } }
        handler.removeCallbacksAndMessages(null)
        fileCallback?.onReceiveValue(null)
        fileCallback = null
        (webView.parent as? ViewGroup)?.removeView(webView)
        webView.destroy()
        super.onDestroy()
    }

    private companion object {
        const val DEFAULT_BG = 0xFF0A0A0C.toInt()
        const val KEY_NOTIF_DENIED = "notifications_denied_once"
    }
}
