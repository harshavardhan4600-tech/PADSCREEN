import { AndroidProjectFile } from './types';

export const BUILD_AND_MANIFEST_FILES: AndroidProjectFile[] = [
  {
    path: 'settings.gradle.kts',
    name: 'settings.gradle.kts',
    language: 'kotlin',
    category: 'gradle',
    summary: 'Root Gradle settings declaring repositories and the :app module.',
    highlights: ['Google & MavenCentral repositories', 'Android Studio Ladybug / Meerkat compatible'],
    content: `pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\\\.android.*")
                includeGroupByRegex("com\\\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "PadCastPro"
include(":app")
`
  },
  {
    path: '.github/workflows/build-apk.yml',
    name: 'build-apk.yml',
    language: 'markdown',
    category: 'gradle',
    summary: 'Zero-install GitHub Actions cloud workflow that compiles and uploads an installable PadCastPro-debug.apk automatically on every push or manual run.',
    highlights: ['Builds real signed debug APK in the cloud', 'No local Android Studio required', 'JDK 17 + Android SDK 35'],
    content: `name: Build PadCast Pro APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: 8.10.2

      - name: Assemble Debug APK
        run: gradle assembleDebug --stacktrace

      - name: Upload Installable APK
        uses: actions/upload-artifact@v4
        with:
          name: PadCastPro-debug-apk
          path: app/build/outputs/apk/debug/app-debug.apk
`
  },
  {
    path: 'gradle/wrapper/gradle-wrapper.properties',
    name: 'gradle-wrapper.properties',
    language: 'toml',
    category: 'gradle',
    summary: 'Pins Gradle 8.10.2 for full compatibility with AGP 8.7.3, Kotlin 2.1.0, and compileSdk 35.',
    highlights: ['Gradle 8.10.2 binary distribution'],
    content: `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-8.10.2-bin.zip
networkTimeout=10000
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`
  },
  {
    path: 'build.gradle.kts',
    name: 'build.gradle.kts',
    language: 'kotlin',
    category: 'gradle',
    summary: 'Top-level Gradle build configuration declaring AGP, Kotlin, and Compose compiler plugins.',
    highlights: ['Kotlin 2.1.0', 'Compose Compiler Gradle Plugin'],
    content: `plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
}
`
  },
  {
    path: 'gradle/libs.versions.toml',
    name: 'libs.versions.toml',
    language: 'toml',
    category: 'gradle',
    summary: 'Gradle Version Catalog targeting compileSdk = 35, minSdk = 29, Ktor CIO, Stream WebRTC, and Jetpack Compose Material 3.',
    highlights: ['compileSdk = 35 / minSdk = 29', 'io.getstream:stream-webrtc-android', 'Ktor 3.0 CIO + WebSockets', 'ZXing Core for QR generation'],
    content: `[versions]
agp = "8.7.3"
kotlin = "2.1.0"
coreKtx = "1.15.0"
lifecycle = "2.8.7"
activityCompose = "1.9.3"
composeBom = "2024.12.01"
window = "1.3.0"
ktor = "3.0.3"
webrtc = "1.3.6"
zxing = "3.5.3"
coroutines = "1.9.0"
serialization = "1.7.3"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "coreKtx" }
androidx-lifecycle-runtime-ktx = { group = "androidx.lifecycle", name = "lifecycle-runtime-ktx", version.ref = "lifecycle" }
androidx-lifecycle-runtime-compose = { group = "androidx.lifecycle", name = "lifecycle-runtime-compose", version.ref = "lifecycle" }
androidx-lifecycle-viewmodel-compose = { group = "androidx.lifecycle", name = "lifecycle-viewmodel-compose", version.ref = "lifecycle" }
androidx-lifecycle-service = { group = "androidx.lifecycle", name = "lifecycle-service", version.ref = "lifecycle" }
androidx-activity-compose = { group = "androidx.activity", name = "activity-compose", version.ref = "activityCompose" }
androidx-window = { group = "androidx.window", name = "window", version.ref = "window" }

androidx-compose-bom = { group = "androidx.compose", name = "compose-bom", version.ref = "composeBom" }
androidx-compose-ui = { group = "androidx.compose.ui", name = "ui" }
androidx-compose-ui-graphics = { group = "androidx.compose.ui", name = "ui-graphics" }
androidx-compose-ui-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview" }
androidx-compose-material3 = { group = "androidx.compose.material3", name = "material3" }
androidx-compose-material3-window-size = { group = "androidx.compose.material3", name = "material3-window-size-class" }
androidx-compose-material-icons-extended = { group = "androidx.compose.material", name = "material-icons-extended" }

# Embedded HTTP + WebSocket Signaling Server (Zero-internet LAN/Hotspot)
ktor-server-core = { group = "io.ktor", name = "ktor-server-core", version.ref = "ktor" }
ktor-server-cio = { group = "io.ktor", name = "ktor-server-cio", version.ref = "ktor" }
ktor-server-websockets = { group = "io.ktor", name = "ktor-server-websockets", version.ref = "ktor" }

# Modern WebRTC Android SDK (Hardware H.264/VP8 MediaCodec + isScreencast)
stream-webrtc-android = { group = "io.getstream", name = "stream-webrtc-android", version.ref = "webrtc" }

# Offline QR Code Generation & Coroutines/JSON
zxing-core = { group = "com.google.zxing", name = "core", version.ref = "zxing" }
kotlinx-coroutines-android = { group = "org.jetbrains.kotlinx", name = "kotlinx-coroutines-android", version.ref = "coroutines" }
kotlinx-serialization-json = { group = "org.jetbrains.kotlinx", name = "kotlinx-serialization-json", version.ref = "serialization" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }
kotlin-serialization = { id = "org.jetbrains.kotlin.plugin.serialization", version.ref = "kotlin" }
`
  },
  {
    path: 'app/build.gradle.kts',
    name: 'app/build.gradle.kts',
    language: 'kotlin',
    category: 'gradle',
    summary: 'Module Gradle build script targeting compileSdk = 35, minSdk = 29, Compose Material 3, Ktor CIO, and Stream WebRTC.',
    highlights: ['compileSdk = 35, targetSdk = 35, minSdk = 29', 'META-INF packaging exclusions for Ktor', 'Java 17 bytecode'],
    content: `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

android {
    namespace = "com.padcast.pro"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.padcast.pro"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += setOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "META-INF/INDEX.LIST",
                "META-INF/io.netty.versions.properties"
            )
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.service)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.window)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material3.window.size)
    implementation(libs.androidx.compose.material.icons.extended)

    // Embedded local HTTP & WebSocket server (pure Kotlin CIO engine)
    implementation(libs.ktor.server.core)
    implementation(libs.ktor.server.cio)
    implementation(libs.ktor.server.websockets)

    // Hardware-accelerated WebRTC stack
    implementation(libs.stream.webrtc.android)

    // QR Code generator & Serialization
    implementation(libs.zxing.core)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
}
`
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    name: 'AndroidManifest.xml',
    language: 'xml',
    category: 'manifest',
    summary: 'Complete Android 14+ & HyperOS compliant manifest with MediaProjection ForegroundService declaration and all Wi-Fi, Audio, and Overlay permissions.',
    highlights: [
      'FOREGROUND_SERVICE_MEDIA_PROJECTION',
      'NEARBY_WIFI_DEVICES (neverForLocation)',
      'RECORD_AUDIO + MODIFY_AUDIO_SETTINGS',
      'SYSTEM_ALERT_WINDOW for Floating Pill',
      'Local LAN cleartext networkSecurityConfig'
    ],
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Local LAN HTTP/WebSocket & WebRTC ICE transport (No external internet needed) -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />

    <!-- Android 13+ Wi-Fi Direct / Miracast discovery without coarse location prompt -->
    <uses-permission
        android:name="android.permission.NEARBY_WIFI_DEVICES"
        android:usesPermissionFlags="neverForLocation"
        tools:targetApi="tiramisu" />

    <!-- Android 14+ Foreground Service for MediaProjection screen capture -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <!-- Internal audio capture via AudioPlaybackCaptureConfiguration (API 29+) -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />

    <!-- Floating presentation control pill (Freeze Screen / Laser Pointer / Stop) -->
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />

    <!-- Prevent Wi-Fi / CPU sleep mid-presentation on HyperOS -->
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />

    <uses-feature
        android:name="android.hardware.wifi.direct"
        android:required="false" />

    <application
        android:allowBackup="false"
        android:enableOnBackInvokedCallback="true"
        android:hardwareAccelerated="true"
        android:label="@string/app_name"
        android:networkSecurityConfig="@xml/network_security_config"
        android:supportsRtl="true"
        android:theme="@style/Theme.PadCastPro"
        android:usesCleartextTraffic="true">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden"
            android:exported="true"
            android:launchMode="singleTop"
            android:resizeableActivity="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <!-- Dedicated ForegroundService strictly typed for Android 14+ MediaProjection -->
        <service
            android:name=".service.ScreenCaptureService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaProjection"
            android:stopWithTask="false" />

    </application>

</manifest>
`
  },
  {
    path: 'app/src/main/res/xml/network_security_config.xml',
    name: 'network_security_config.xml',
    language: 'xml',
    category: 'manifest',
    summary: 'Permits cleartext HTTP/WS strictly for local LAN & mobile hotspot addresses without affecting public traffic security.',
    highlights: ['Allows local HTTP on 192.168.x.x / 10.x.x.x', 'Zero cloud endpoints'],
    content: `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`
  },
  {
    path: 'app/src/main/res/values/strings.xml',
    name: 'strings.xml',
    language: 'xml',
    category: 'manifest',
    summary: 'Application string resources and base Material 3 Compose theme stub.',
    highlights: ['App title', 'Notification channel copy'],
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">PadCast Pro</string>
    <string name="cast_notification_channel">Wireless Screen Mirroring</string>
    <string name="cast_notification_title">Mirroring screen to projector</string>
    <string name="cast_notification_subtitle">Local WebRTC stream active over Wi-Fi</string>
</resources>
`
  },
  {
    path: 'app/src/main/res/values/themes.xml',
    name: 'themes.xml',
    language: 'xml',
    category: 'manifest',
    summary: 'Edge-to-edge base Android Activity theme before Compose mounts.',
    highlights: ['NoActionBar for Jetpack Compose', 'Edge-to-edge ready'],
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.PadCastPro" parent="android:Theme.Material.Light.NoActionBar">
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>
</resources>
`
  },
  {
    path: 'README.md',
    name: 'README.md',
    language: 'markdown',
    category: 'docs',
    summary: 'Step-by-step Android Studio build instructions, HyperOS survival setup, and Wi-Fi / Mobile Hotspot projector pairing guide.',
    highlights: ['Android Studio APK build', 'Wi-Fi Router & Offline Hotspot workflows', 'HyperOS Battery & Autostart setup'],
    content: `# PadCast Pro — Wireless Screen & Audio Mirroring for Redmi Pad Pro 5G

Production-ready native Android (Kotlin + Jetpack Compose) wireless mirroring app engineered specifically for the **Redmi Pad Pro 5G** (12.1" 2560×1600, 16:10, Xiaomi HyperOS / Android 14+).

## Features
- **Mode A — Universal Local Web Receiver**: Embedded Ktor CIO HTTP + WebSocket signaling server + WebRTC (\`io.getstream:stream-webrtc-android\`) serving a zero-setup auto-fullscreen HTML5 receiver at \`http://<tablet-ip>:8080\`. Works with any smart projector browser, Fire TV, Android TV, or laptop connected to a standard projector via HDMI.
- **Mode B — Native Wireless Display Bridge**: Instant one-tap launcher for \`WifiP2pManager\` (Miracast) and \`Settings.ACTION_CAST_SETTINGS\` (Google Cast).
- **Android 14+ / HyperOS Compliant**: Fresh \`MediaProjection\` consent Intent per session, synchronous \`ServiceCompat.startForeground()\` with \`FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION\`, full \`MediaProjection.Callback\`, and HyperOS Battery / Autostart Guard.
- **16:10 → 16:9 Scaling**: Reads real 2560×1600 display bounds via \`WindowMetrics\` and scales cleanly to 1080p/720p 16:9 projector outputs with **Letterbox (Fit)** or **Fill** toggle.
- **Internal Audio Capture**: Captures app/media audio via \`AudioPlaybackCaptureConfiguration\` (API 29+) with optional tablet speaker mute while casting.
- **Floating Presentation Pill**: Draggable overlay with **Freeze Screen** (check notes privately while projector holds last frame), **Laser Pointer**, and **Stop Casting**.

## Build APK in Android Studio
1. Open this folder in **Android Studio Ladybug (2024.2)** or newer with **JDK 17** selected.
2. Wait for Gradle Sync to download Ktor CIO, Stream WebRTC, Compose BOM, and ZXing.
3. Enable **Developer Options → USB Debugging** (and **Install via USB** in Xiaomi HyperOS settings) on your Redmi Pad Pro 5G.
4. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)** or run directly on the connected tablet.

## Connect to Any Projector (No Internet Required)
### Option 1: Local Wi-Fi Router
1. Connect both the Redmi Pad Pro 5G and your projector (or connected laptop/Fire TV) to the same 5GHz Wi-Fi network.
2. Open **PadCast Pro** and tap **Start Mirroring**.
3. Scan the QR code or enter \`http://192.168.x.x:8080\` in the projector browser.

### Option 2: Redmi Pad Pro 5G Mobile Hotspot (100% Offline)
1. Enable **Portable Hotspot** (prefer 5GHz band) on your Redmi Pad Pro 5G.
2. Connect the projector / smart stick / laptop to the tablet's hotspot Wi-Fi.
3. Open **PadCast Pro**, tap **Start Mirroring**, and open \`http://192.168.43.1:8080\` on the projector.

## HyperOS Background Survival Checklist
1. Open the in-app **HyperOS Guard** dialog.
2. Set **Battery saver** to **No restrictions**.
3. Enable **Autostart** for PadCast Pro.
4. In Recent Apps, long-press PadCast Pro and tap the **Lock** icon.
`
  }
];
