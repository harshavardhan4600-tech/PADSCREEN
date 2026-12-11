# PadCast Pro — Wireless Screen & Audio Mirroring for Redmi Pad Pro 5G

Production-ready native Android (Kotlin + Jetpack Compose) wireless mirroring app engineered specifically for the **Redmi Pad Pro 5G** (12.1" 2560×1600, 16:10, Xiaomi HyperOS / Android 14+).

## Features
- **Mode A — Universal Local Web Receiver**: Embedded Ktor CIO HTTP + WebSocket signaling server + WebRTC (`io.getstream:stream-webrtc-android`) serving a zero-setup auto-fullscreen HTML5 receiver at `http://<tablet-ip>:8080`. Works with any smart projector browser, Fire TV, Android TV, or laptop connected to a standard projector via HDMI.
- **Mode B — Native Wireless Display Bridge**: Instant one-tap launcher for `WifiP2pManager` (Miracast) and `Settings.ACTION_CAST_SETTINGS` (Google Cast).
- **Android 14+ / HyperOS Compliant**: Fresh `MediaProjection` consent Intent per session, synchronous `ServiceCompat.startForeground()` with `FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION`, full `MediaProjection.Callback`, and HyperOS Battery / Autostart Guard.
- **16:10 → 16:9 Scaling**: Reads real 2560×1600 display bounds via `WindowMetrics` and scales cleanly to 1080p/720p 16:9 projector outputs with **Letterbox (Fit)** or **Fill** toggle.
- **Internal Audio Capture**: Captures app/media audio via `AudioPlaybackCaptureConfiguration` (API 29+) with optional tablet speaker mute while casting.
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
3. Scan the QR code or enter `http://192.168.x.x:8080` in the projector browser.

### Option 2: Redmi Pad Pro 5G Mobile Hotspot (100% Offline)
1. Enable **Portable Hotspot** (prefer 5GHz band) on your Redmi Pad Pro 5G.
2. Connect the projector / smart stick / laptop to the tablet's hotspot Wi-Fi.
3. Open **PadCast Pro**, tap **Start Mirroring**, and open `http://192.168.43.1:8080` on the projector.

## HyperOS Background Survival Checklist
1. Open the in-app **HyperOS Guard** dialog.
2. Set **Battery saver** to **No restrictions**.
3. Enable **Autostart** for PadCast Pro.
4. In Recent Apps, long-press PadCast Pro and tap the **Lock** icon.
