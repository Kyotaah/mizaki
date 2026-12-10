plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The app loads the live MIZAKI site, so every web release reaches the phone without a new APK.
// Override with -PMIZAKI_WEB_URL=... or the MIZAKI_WEB_URL environment variable (HTTPS only).
val webUrl = providers.gradleProperty("MIZAKI_WEB_URL")
    .orElse(providers.environmentVariable("MIZAKI_WEB_URL"))
    .orElse("")
    .get()
    .ifBlank { "https://mizaki.mizaki.workers.dev" }
    .trimEnd('/')
require(webUrl.startsWith("https://")) { "MIZAKI_WEB_URL must start with https://" }

val appVersionCode = providers.environmentVariable("MIZAKI_VERSION_CODE").orElse("1").get().toIntOrNull() ?: 1

android {
    namespace = "com.mizaki.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mizaki.app"
        minSdk = 26
        targetSdk = 35
        versionCode = appVersionCode
        versionName = "1.0.0"
        buildConfigField("String", "MIZAKI_WEB_URL", "\"$webUrl\"")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.activity:activity-ktx:1.10.0")
    implementation("androidx.media3:media3-session:1.7.1")
    implementation("com.google.guava:guava:33.3.1-android")

    testImplementation("junit:junit:4.13.2")
}
