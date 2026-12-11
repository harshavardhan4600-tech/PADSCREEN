package com.padcast.pro.model

import kotlinx.serialization.Serializable

enum class ResolutionPreset(
    val label: String,
    val description: String,
    val targetWidth: Int,
    val targetHeight: Int
) {
    FHD_1080P("1080p", "Crisp Text / Slides", 1920, 1080),
    HD_720P("720p", "Ultra-Low Latency", 1280, 720),
    AUTO("Auto", "Adaptive LAN Quality", 1600, 900)
}

enum class FrameRateOption(val fps: Int, val label: String) {
    FPS_30(30, "30 FPS"),
    FPS_60(60, "60 FPS")
}

enum class ScalingMode(val label: String, val cssObjectFit: String) {
    LETTERBOX_FIT("16:9 Letterbox (Fit)", "contain"),
    FILL_CROP("16:9 Fill (Crop)", "cover")
}

data class StreamConfig(
    val resolution: ResolutionPreset = ResolutionPreset.FHD_1080P,
    val frameRate: FrameRateOption = FrameRateOption.FPS_30,
    val bitrateMbps: Float = 6.0f,
    val scalingMode: ScalingMode = ScalingMode.LETTERBOX_FIT,
    val captureInternalAudio: Boolean = true,
    val muteTabletSpeakers: Boolean = false
)

data class NetworkInfoState(
    val ipAddress: String = "0.0.0.0",
    val port: Int = 8080,
    val ssid: String = "Checking Wi-Fi...",
    val isHotspotActive: Boolean = false,
    val isConnected: Boolean = false
) {
    val receiverUrl: String
        get() = if (ipAddress != "0.0.0.0") "http://$ipAddress:$port" else "Not connected"
}

data class TelemetryStats(
    val connectedClients: Int = 0,
    val latencyMs: Int = 0,
    val actualBitrateMbps: Float = 0f,
    val encodedFps: Int = 0,
    val captureWidth: Int = 2560,
    val captureHeight: Int = 1600,
    val outputWidth: Int = 1920,
    val outputHeight: Int = 1080
)

data class CastSessionState(
    val isCasting: Boolean = false,
    val isFrozen: Boolean = false,
    val isLaserActive: Boolean = false,
    val isContentVisible: Boolean = true,
    val config: StreamConfig = StreamConfig(),
    val telemetry: TelemetryStats = TelemetryStats(),
    val errorMessage: String? = null
)

@Serializable
data class SignalingEnvelope(
    val type: String,
    val sdp: String? = null,
    val candidate: String? = null,
    val sdpMid: String? = null,
    val sdpMLineIndex: Int? = null,
    val x: Float? = null,
    val y: Float? = null,
    val visible: Boolean? = null,
    val frozen: Boolean? = null,
    val objectFit: String? = null
)
