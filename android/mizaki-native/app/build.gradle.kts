plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// CI exposes an unset secret as an empty variable, so blank values fall back.
fun setting(name: String): String =
    providers.gradleProperty(name).orElse(providers.environmentVariable(name)).orElse("").get()

val supabaseUrl = setting("MIZAKI_SUPABASE_URL").ifBlank { "https://fzlxobdhqhiujpzxzsdw.supabase.co" }
// Public publishable (anon) key only. Never put a service_role or secret key here.
val supabaseAnonKey = setting("MIZAKI_SUPABASE_ANON_KEY")
val appVersionCode = setting("MIZAKI_VERSION_CODE").toIntOrNull() ?: 2
val appVersionName = setting("MIZAKI_VERSION_NAME").ifBlank { "0.2.0-native-alpha2" }
val releaseStorePath = providers.environmentVariable("MIZAKI_RELEASE_KEYSTORE_PATH").orNull
val releaseStorePassword = providers.environmentVariable("MIZAKI_RELEASE_STORE_PASSWORD").orNull
val releaseKeyAlias = providers.environmentVariable("MIZAKI_RELEASE_KEY_ALIAS").orNull
val releaseKeyPassword = providers.environmentVariable("MIZAKI_RELEASE_KEY_PASSWORD").orNull

// Guard against shipping a privileged key. Accept only publishable keys (sb_publishable_...) or
// legacy anon JWTs. The value is never printed; the error names only the rule.
run {
    if (supabaseAnonKey.isNotBlank()) {
        val isPublishable = supabaseAnonKey.startsWith("sb_publishable_")
        val isLegacyAnonJwt = supabaseAnonKey.startsWith("eyJ") && !supabaseAnonKey.contains("service_role")
        require(isPublishable || isLegacyAnonJwt) {
            "MIZAKI_SUPABASE_ANON_KEY must be a publishable key (sb_publishable_...) or the anon key. Privileged keys are refused."
        }
    }
}

android {
    namespace = "com.mizaki.app"

    signingConfigs {
        create("release") {
            if (!releaseStorePath.isNullOrBlank()) storeFile = file(releaseStorePath)
            storePassword = releaseStorePassword
            keyAlias = releaseKeyAlias
            keyPassword = releaseKeyPassword
        }
    }
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mizaki.app"
        minSdk = 26
        targetSdk = 35
        versionCode = appVersionCode
        versionName = appVersionName
        buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"$supabaseAnonKey\"")
        buildConfigField("String", "WORKER_URL", "\"https://mizaki.mizaki.workers.dev\"")
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions { jvmTarget = "17" }

    buildTypes {
        // Keep the CI/debug APK installable beside the signed production app.
        debug {
            applicationIdSuffix = ".debug"
        }
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }

    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.navigation:navigation-compose:2.8.5")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    debugImplementation("androidx.compose.ui:ui-tooling")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
}
