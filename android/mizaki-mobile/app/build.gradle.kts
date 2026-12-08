plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// GitHub Actions can expose an unset secret as an empty environment variable.
// Normalize blank values before applying the project URL fallback.
val configuredSupabaseUrl = providers.gradleProperty("MIZAKI_SUPABASE_URL")
    .orElse(providers.environmentVariable("MIZAKI_SUPABASE_URL"))
    .orElse("")
    .get()
val supabaseUrl = configuredSupabaseUrl.ifBlank { "https://fzlxobdhqhiujpzxzsdw.supabase.co" }
val supabaseAnonKey = providers.gradleProperty("MIZAKI_SUPABASE_ANON_KEY")
    .orElse(providers.environmentVariable("MIZAKI_SUPABASE_ANON_KEY"))
    .orElse("")
    .get()

android {
    namespace = "com.mizaki.mobile"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mizaki.mobile"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0-alpha01"
        buildConfigField("String", "SUPABASE_URL", "\"" + supabaseUrl + "\"")
        buildConfigField("String", "SUPABASE_ANON_KEY", "\"" + supabaseAnonKey + "\"")
        buildConfigField("String", "MIZAKI_WEB_URL", "\"https://mizaki.mizaki.workers.dev\"")
    }

    buildFeatures {
        compose = true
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

    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
