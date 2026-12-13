package com.mizaki.app.core.update

import com.mizaki.app.core.http.Http
import com.mizaki.app.core.http.HttpRequest
import java.net.URI
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

sealed class AppUpdateState {
    object Idle : AppUpdateState()
    object Checking : AppUpdateState()
    object NoRelease : AppUpdateState()
    data class UpToDate(val currentVersionName: String) : AppUpdateState()
    data class Available(val update: AppUpdate) : AppUpdateState()
    data class Failed(val message: String) : AppUpdateState()
}

data class AppUpdate(
    val versionCode: Int,
    val versionName: String,
    val notes: String,
    val apkUrl: String,
    val sha256: String,
)

/** Parses only release metadata that points to the official MIZAKI GitHub release APK. */
object UpdateManifest {
    fun parse(raw: String): AppUpdate {
        val root = kotlinx.serialization.json.Json.parseToJsonElement(raw).jsonObject
        val versionCode = root["versionCode"]?.jsonPrimitive?.content?.toIntOrNull()
            ?: throw IllegalArgumentException("Missing update version code")
        require(versionCode > 0) { "Invalid update version code" }

        val versionName = root["versionName"]?.jsonPrimitive?.content
            ?.takeIf { it.isNotBlank() && it.length <= 80 }
            ?: throw IllegalArgumentException("Missing update version name")
        val notes = root["notes"]?.jsonPrimitive?.content.orEmpty().take(4000)
        val apkUrl = root["apkUrl"]?.jsonPrimitive?.content
            ?: throw IllegalArgumentException("Missing APK URL")
        val sha256 = root["sha256"]?.jsonPrimitive?.content
            ?: throw IllegalArgumentException("Missing APK checksum")

        val uri = runCatching { URI(apkUrl) }.getOrNull()
            ?: throw IllegalArgumentException("Invalid APK URL")
        require(
            uri.scheme == "https" &&
                uri.host == "github.com" &&
                uri.userInfo == null &&
                uri.query == null &&
                uri.fragment == null &&
                uri.path.startsWith("/Kyotaah/mizaki/releases/download/") &&
                uri.path.endsWith("/mizaki-native-release.apk")
        ) { "APK URL is not an official MIZAKI release asset" }
        require(sha256.matches(Regex("^[a-fA-F0-9]{64}$"))) { "Invalid APK checksum" }

        return AppUpdate(versionCode, versionName, notes, apkUrl, sha256.lowercase())
    }
}

/**
 * Checks GitHub Releases on a background dispatcher. Installation is handed to Android/browser
 * UI so the user explicitly approves the update; this app never silently installs packages.
 */
class UpdateChecker(
    private val http: Http,
    private val installedVersionCode: Int,
    private val installedVersionName: String,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mutableState = MutableStateFlow<AppUpdateState>(AppUpdateState.Idle)
    val state: StateFlow<AppUpdateState> = mutableState

    fun check() {
        if (mutableState.value == AppUpdateState.Checking) return
        scope.launch {
            mutableState.value = AppUpdateState.Checking
            try {
                val releaseResponse = http.execute(
                    HttpRequest(
                        method = "GET",
                        url = "https://api.github.com/repos/Kyotaah/mizaki/releases/latest",
                        headers = mapOf(
                            "Accept" to "application/vnd.github+json",
                            "X-GitHub-Api-Version" to "2022-11-28",
                            "User-Agent" to "MIZAKI-Android-Updater",
                        ),
                    )
                )
                if (releaseResponse.status == 404) {
                    mutableState.value = AppUpdateState.NoRelease
                    return@launch
                }
                if (!releaseResponse.ok) throw IllegalStateException("Release lookup failed")

                val release = kotlinx.serialization.json.Json.parseToJsonElement(releaseResponse.body).jsonObject
                val assets = release["assets"]?.jsonArray
                    ?: throw IllegalStateException("Release assets are missing")
                val manifestUrl = assets.firstNotNullOfOrNull { element ->
                    val asset = element.jsonObject
                    if (asset["name"]?.jsonPrimitive?.content == "mizaki-update.json") {
                        asset["browser_download_url"]?.jsonPrimitive?.content
                    } else null
                } ?: throw IllegalStateException("Update metadata is missing")

                val metadataUri = runCatching { URI(manifestUrl) }.getOrNull()
                    ?: throw IllegalStateException("Update metadata URL is invalid")
                if (
                    metadataUri.scheme != "https" ||
                    metadataUri.host != "github.com" ||
                    metadataUri.userInfo != null ||
                    metadataUri.query != null ||
                    metadataUri.fragment != null ||
                    !metadataUri.path.startsWith("/Kyotaah/mizaki/releases/download/") ||
                    !metadataUri.path.endsWith("/mizaki-update.json")
                ) throw IllegalStateException("Update metadata is not from the official MIZAKI release")

                val metadataResponse = http.execute(
                    HttpRequest(
                        method = "GET",
                        url = manifestUrl,
                        headers = mapOf("User-Agent" to "MIZAKI-Android-Updater"),
                    )
                )
                if (!metadataResponse.ok) throw IllegalStateException("Update metadata could not be loaded")

                val update = UpdateManifest.parse(metadataResponse.body)
                mutableState.value = if (update.versionCode > installedVersionCode) {
                    AppUpdateState.Available(update)
                } else {
                    AppUpdateState.UpToDate(installedVersionName)
                }
            } catch (_: Exception) {
                mutableState.value = AppUpdateState.Failed(
                    "Couldn't check for updates. Check your connection and try again."
                )
            }
        }
    }
}
