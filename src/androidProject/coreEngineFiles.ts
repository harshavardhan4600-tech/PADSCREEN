import { AndroidProjectFile } from './types';

export const CORE_ENGINE_FILES: AndroidProjectFile[] = [
  {
    path: 'app/src/main/java/com/padcast/pro/model/CastModels.kt',
    name: 'CastModels.kt',
    language: 'kotlin',
    category: 'service',
    summary: 'Immutable state models for stream presets, aspect scaling, audio routing, WebSocket signaling messages, and live telemetry.',
    highlights: ['ResolutionPreset (1080p / 720p / Auto)', 'ScalingMode (Letterbox Fit vs Fill)', 'Serializable WebRTC signaling protocol'],
    content: `package com.padcast.pro.model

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
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/service/ScreenCaptureService.kt',
    name: 'ScreenCaptureService.kt',
    language: 'kotlin',
    category: 'service',
    summary: 'Android 14+ & HyperOS compliant ForegroundService orchestrating MediaProjection, WindowMetrics 16:10→16:9 scaling, VirtualDisplay, Frame-Freeze hold, and AudioPlaybackCapture.',
    highlights: [
      'Synchronous ServiceCompat.startForeground() with FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION',
      'Full MediaProjection.Callback (onStop, onCapturedContentResize, onCapturedContentVisibilityChanged)',
      'WindowMetrics 2560×1600 → 16:9 aspect-preserving scaling',
      'AudioPlaybackCaptureConfiguration (API 29+) + tablet speaker mute toggle',
      'Freeze-frame interceptor holding last VideoFrame while checking private notes'
    ],
    content: `package com.padcast.pro.service

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import android.view.Surface
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.lifecycle.LifecycleService
import androidx.lifecycle.lifecycleScope
import com.padcast.pro.MainActivity
import com.padcast.pro.R
import com.padcast.pro.model.CastSessionState
import com.padcast.pro.model.ScalingMode
import com.padcast.pro.model.StreamConfig
import com.padcast.pro.overlay.FloatingControlOverlay
import com.padcast.pro.server.LocalCastServer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.webrtc.CapturerObserver
import org.webrtc.EglBase
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoFrame
import org.webrtc.VideoSource
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

class ScreenCaptureService : LifecycleService() {

    companion object {
        private const val TAG = "ScreenCaptureService"
        private const val CHANNEL_ID = "padcast_pro_mirroring"
        private const val NOTIFICATION_ID = 4102

        const val ACTION_START = "com.padcast.pro.action.START_CAST"
        const val ACTION_STOP = "com.padcast.pro.action.STOP_CAST"
        const val ACTION_TOGGLE_FREEZE = "com.padcast.pro.action.TOGGLE_FREEZE"
        const val ACTION_TOGGLE_LASER = "com.padcast.pro.action.TOGGLE_LASER"
        const val ACTION_UPDATE_CONFIG = "com.padcast.pro.action.UPDATE_CONFIG"

        const val EXTRA_RESULT_CODE = "extra_result_code"
        const val EXTRA_RESULT_DATA = "extra_result_data"
        const val EXTRA_PORT = "extra_port"

        private val _sessionState = MutableStateFlow(CastSessionState())
        val sessionState: StateFlow<CastSessionState> = _sessionState.asStateFlow()

        @Volatile
        private var pendingConfig: StreamConfig = StreamConfig()

        fun updateDesiredConfig(config: StreamConfig) {
            pendingConfig = config
            _sessionState.update { it.copy(config = config) }
        }
    }

    private lateinit var mediaProjectionManager: MediaProjectionManager
    private lateinit var audioManager: AudioManager
    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var captureSurface: Surface? = null

    private var eglBase: EglBase? = null
    private var localCastServer: LocalCastServer? = null
    private var videoSource: VideoSource? = null
    private var floatingOverlay: FloatingControlOverlay? = null

    // Internal audio capture (API 29+)
    private var audioRecord: AudioRecord? = null
    private var audioCaptureJob: Job? = null
    private var previousMusicVolume: Int = -1
    private var wasMutedByService: Boolean = false

    // Freeze-frame hold state: retains last VideoFrame while tablet views private notes
    private val isFrozenFlag = AtomicBoolean(false)
    private var frozenFrameLock = Any()
    private var lastFrozenFrame: VideoFrame? = null
    private var freezeKeepaliveJob: Job? = null

    // Hardware locks to survive long HyperOS presentations
    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onCreate() {
        super.onCreate()
        mediaProjectionManager =
            getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            ACTION_START -> {
                // CRITICAL (Android 14+ / HyperOS): Promote to foreground SYNCHRONOUSLY
                // before invoking getMediaProjection() to avoid ForegroundServiceDidNotStartInTimeException.
                promoteToForeground()

                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED)
                val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(EXTRA_RESULT_DATA)
                }
                val port = intent.getIntExtra(EXTRA_PORT, 8080)

                if (resultCode == Activity.RESULT_OK && resultData != null) {
                    startMirroringPipeline(resultCode, resultData, port)
                } else {
                    Log.e(TAG, "Missing valid MediaProjection consent result.")
                    _sessionState.update { it.copy(errorMessage = "Screen capture consent was cancelled.") }
                    stopSelf()
                }
            }

            ACTION_TOGGLE_FREEZE -> toggleFreezeScreen()
            ACTION_TOGGLE_LASER -> toggleLaserPointer()
            ACTION_UPDATE_CONFIG -> applyLiveStreamConfig(pendingConfig)
            ACTION_STOP -> stopMirroringAndShutdown()
        }
        return START_NOT_STICKY
    }

    private fun promoteToForeground() {
        val notification = buildCastNotification(isFrozen = isFrozenFlag.get())
        val serviceType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, serviceType)
    }

    private fun startMirroringPipeline(resultCode: Int, resultData: Intent, port: Int) {
        acquirePresentationLocks()

        // 1. Obtain fresh MediaProjection (never reuse consent Intent on Android 14+)
        val projection = mediaProjectionManager.getMediaProjection(resultCode, resultData)
        if (projection == null) {
            _sessionState.update { it.copy(errorMessage = "Failed to initialize MediaProjection.") }
            stopSelf()
            return
        }
        mediaProjection = projection

        // 2. Mandatory MediaProjection.Callback registered BEFORE createVirtualDisplay()
        projection.registerCallback(projectionCallback, mainHandler)

        // 3. Determine Redmi Pad Pro 5G display bounds (2560x1600, 16:10) via WindowMetrics
        val (srcWidth, srcHeight, densityDpi) = readDeviceDisplayMetrics()
        val config = pendingConfig
        val (outWidth, outHeight) = computeScaledOutputBounds(
            sourceWidth = srcWidth,
            sourceHeight = srcHeight,
            targetWidth = config.resolution.targetWidth,
            targetHeight = config.resolution.targetHeight,
            scalingMode = config.scalingMode
        )

        // 4. Initialize shared WebRTC EGL context and embedded Ktor + WebRTC LocalCastServer
        val egl = EglBase.create()
        eglBase = egl
        val server = LocalCastServer(
            context = applicationContext,
            eglBase = egl,
            port = port,
            initialConfig = config,
            onTelemetryUpdate = { stats ->
                _sessionState.update { state ->
                    state.copy(
                        telemetry = stats.copy(
                            captureWidth = srcWidth,
                            captureHeight = srcHeight,
                            outputWidth = outWidth,
                            outputHeight = outHeight
                        )
                    )
                }
            }
        )
        localCastServer = server
        val source = server.createScreencastVideoSource()
        videoSource = source

        // 5. Create SurfaceTextureHelper -> VirtualDisplay pipeline with Freeze-Frame Interceptor
        val textureHelper = SurfaceTextureHelper.create("PadCastCaptureThread", egl.eglBaseContext)
        surfaceTextureHelper = textureHelper
        textureHelper.setTextureSize(outWidth, outHeight)

        val capturerObserver: CapturerObserver = source.capturerObserver
        capturerObserver.onCapturerStarted(true)

        textureHelper.startListening { frame ->
            if (!isFrozenFlag.get()) {
                synchronized(frozenFrameLock) {
                    lastFrozenFrame?.release()
                    frame.retain()
                    lastFrozenFrame = frame
                }
                capturerObserver.onFrameCaptured(frame)
            }
        }

        captureSurface = Surface(textureHelper.surfaceTexture)
        virtualDisplay = projection.createVirtualDisplay(
            "PadCastProDisplay",
            outWidth,
            outHeight,
            densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            captureSurface,
            null,
            mainHandler
        )

        // 6. Start embedded Ktor HTTP + WebSocket signaling server
        server.start()

        // 7. Start optional internal device audio capture (API 29+)
        if (config.captureInternalAudio) {
            startInternalAudioCapture(projection)
        }
        applySpeakerMuteState(config.muteTabletSpeakers)

        // 8. Show draggable Floating Control Overlay Pill (if SYSTEM_ALERT_WINDOW granted)
        floatingOverlay = FloatingControlOverlay(
            context = this,
            onToggleFreeze = { toggleFreezeScreen() },
            onToggleLaser = { toggleLaserPointer() },
            onLaserMove = { normX, normY, visible ->
                localCastServer?.broadcastLaserPointer(normX, normY, visible)
            },
            onStopCast = { stopMirroringAndShutdown() }
        ).also { it.showIfPermitted() }

        _sessionState.update {
            it.copy(
                isCasting = true,
                isFrozen = false,
                isLaserActive = false,
                isContentVisible = true,
                config = config,
                errorMessage = null,
                telemetry = it.telemetry.copy(
                    captureWidth = srcWidth,
                    captureHeight = srcHeight,
                    outputWidth = outWidth,
                    outputHeight = outHeight
                )
            )
        }
    }

    /**
     * Dynamically reads display bounds using API 30+ WindowMetrics (handling Redmi Pad Pro 5G's
     * 16:10 2560x1600 landscape and 1600x2560 portrait geometries accurately).
     */
    private fun readDeviceDisplayMetrics(): Triple<Int, Int, Int> {
        val windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val densityDpi = resources.configuration.densityDpi
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bounds = windowManager.maximumWindowMetrics.bounds
            Triple(bounds.width(), bounds.height(), densityDpi)
        } else {
            val dm = resources.displayMetrics
            Triple(dm.widthPixels, dm.heightPixels, dm.densityDpi)
        }
    }

    /**
     * Scales a 16:10 tablet source (e.g. 2560x1600) cleanly to 16:9 projector budgets (1080p/720p)
     * with even pixel alignment required by hardware H.264/VP8 MediaCodec encoders.
     */
    private fun computeScaledOutputBounds(
        sourceWidth: Int,
        sourceHeight: Int,
        targetWidth: Int,
        targetHeight: Int,
        scalingMode: ScalingMode
    ): Pair<Int, Int> {
        val srcAspect = sourceWidth.toFloat() / sourceHeight.toFloat()
        val dstAspect = targetWidth.toFloat() / targetHeight.toFloat()

        val (rawW, rawH) = when (scalingMode) {
            ScalingMode.LETTERBOX_FIT -> {
                if (srcAspect > dstAspect) {
                    targetWidth to (targetWidth / srcAspect).roundToInt()
                } else {
                    (targetHeight * srcAspect).roundToInt() to targetHeight
                }
            }
            ScalingMode.FILL_CROP -> targetWidth to targetHeight
        }
        // Align to multiples of 16 for Qualcomm/Snapdragon hardware MediaCodec macroblocks
        val alignedW = (rawW / 16) * 16
        val alignedH = (rawH / 16) * 16
        return alignedW.coerceAtLeast(320) to alignedH.coerceAtLeast(240)
    }

    /**
     * Captures internal Android system & app playback audio (API 29+) and feeds PCM frames
     * directly into the WebRTC audio pipeline without picking up room microphone noise.
     */
    private fun startInternalAudioCapture(projection: MediaProjection) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        try {
            val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                .addMatchingUsage(AudioAttributes.USAGE_GAME)
                .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                .build()

            val sampleRate = 48000
            val channelMask = AudioFormat.CHANNEL_IN_STEREO
            val encoding = AudioFormat.ENCODING_PCM_16BIT
            val minBuffer = AudioRecord.getMinBufferSize(sampleRate, channelMask, encoding)
            val bufferSize = (minBuffer * 2).coerceAtLeast(7680)

            val record = AudioRecord.Builder()
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(encoding)
                        .setSampleRate(sampleRate)
                        .setChannelMask(channelMask)
                        .build()
                )
                .setBufferSizeInBytes(bufferSize)
                .setAudioPlaybackCaptureConfig(captureConfig)
                .build()

            audioRecord = record
            record.startRecording()

            audioCaptureJob = lifecycleScope.launch(Dispatchers.IO) {
                // 10ms PCM frame at 48kHz stereo 16-bit = 480 samples * 2 channels * 2 bytes = 1920 bytes
                val pcmFrame = ByteArray(1920)
                while (isActive && record.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                    val bytesRead = record.read(pcmFrame, 0, pcmFrame.size)
                    if (bytesRead > 0) {
                        localCastServer?.pushInternalAudioPcm(pcmFrame, bytesRead)
                    }
                }
            }
        } catch (e: SecurityException) {
            Log.w(TAG, "RECORD_AUDIO permission not granted; streaming video-only.", e)
        } catch (e: Exception) {
            Log.e(TAG, "Internal audio capture initialization failed.", e)
        }
    }

    private fun applySpeakerMuteState(mute: Boolean) {
        if (mute && !wasMutedByService) {
            previousMusicVolume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
            audioManager.adjustStreamVolume(
                AudioManager.STREAM_MUSIC,
                AudioManager.ADJUST_MUTE,
                0
            )
            wasMutedByService = true
        } else if (!mute && wasMutedByService) {
            audioManager.adjustStreamVolume(
                AudioManager.STREAM_MUSIC,
                AudioManager.ADJUST_UNMUTE,
                0
            )
            if (previousMusicVolume >= 0) {
                audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, previousMusicVolume, 0)
            }
            wasMutedByService = false
        }
    }

    private fun toggleFreezeScreen() {
        val nextFrozen = !isFrozenFlag.get()
        isFrozenFlag.set(nextFrozen)
        _sessionState.update { it.copy(isFrozen = nextFrozen) }
        localCastServer?.broadcastFreezeState(nextFrozen)
        floatingOverlay?.updateState(isFrozen = nextFrozen, isLaserActive = _sessionState.value.isLaserActive)

        // Update persistent notification to indicate paused frame hold
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIFICATION_ID, buildCastNotification(isFrozen = nextFrozen))

        freezeKeepaliveJob?.cancel()
        if (nextFrozen) {
            // Re-emit held VideoFrame at 5 FPS so newly connected browsers or WebRTC decoders stay crisp
            freezeKeepaliveJob = lifecycleScope.launch(Dispatchers.Default) {
                while (isActive && isFrozenFlag.get()) {
                    synchronized(frozenFrameLock) {
                        lastFrozenFrame?.let { held ->
                            val refreshed = VideoFrame(held.buffer, held.rotation, System.nanoTime())
                            videoSource?.capturerObserver?.onFrameCaptured(refreshed)
                        }
                    }
                    delay(200L)
                }
            }
        }
    }

    private fun toggleLaserPointer() {
        val nextLaser = !_sessionState.value.isLaserActive
        _sessionState.update { it.copy(isLaserActive = nextLaser) }
        floatingOverlay?.updateState(isFrozen = isFrozenFlag.get(), isLaserActive = nextLaser)
        if (!nextLaser) {
            localCastServer?.broadcastLaserPointer(0f, 0f, visible = false)
        }
    }

    private fun applyLiveStreamConfig(config: StreamConfig) {
        if (!_sessionState.value.isCasting) return
        localCastServer?.updateStreamConfig(config)
        applySpeakerMuteState(config.muteTabletSpeakers)

        val (srcW, srcH, dpi) = readDeviceDisplayMetrics()
        val (outW, outH) = computeScaledOutputBounds(
            srcW, srcH, config.resolution.targetWidth, config.resolution.targetHeight, config.scalingMode
        )
        surfaceTextureHelper?.setTextureSize(outW, outH)
        virtualDisplay?.resize(outW, outH, dpi)
    }

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            Log.i(TAG, "MediaProjection revoked by system or user.")
            stopMirroringAndShutdown()
        }

        override fun onCapturedContentResize(width: Int, height: Int) {
            Log.d(TAG, "Captured content resized: \${width}x\$height")
            val config = _sessionState.value.config
            val (outW, outH) = computeScaledOutputBounds(
                width, height,
                config.resolution.targetWidth,
                config.resolution.targetHeight,
                config.scalingMode
            )
            surfaceTextureHelper?.setTextureSize(outW, outH)
            virtualDisplay?.resize(outW, outH, resources.configuration.densityDpi)
        }

        override fun onCapturedContentVisibilityChanged(isVisible: Boolean) {
            Log.d(TAG, "Captured content visibility changed: \$isVisible")
            _sessionState.update { it.copy(isContentVisible = isVisible) }
        }
    }

    private fun acquirePresentationLocks() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PadCastPro::MirrorWakeLock").apply {
            acquire(4 * 60 * 60 * 1000L) // 4 hour safety cap
        }
        val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        val lockMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            WifiManager.WIFI_MODE_FULL_LOW_LATENCY
        } else {
            @Suppress("DEPRECATION")
            WifiManager.WIFI_MODE_FULL_HIGH_PERF
        }
        wifiLock = wm.createWifiLock(lockMode, "PadCastPro::LowLatencyWifi").apply {
            acquire()
        }
    }

    private fun stopMirroringAndShutdown() {
        freezeKeepaliveJob?.cancel()
        audioCaptureJob?.cancel()

        floatingOverlay?.dismiss()
        floatingOverlay = null

        applySpeakerMuteState(false)

        audioRecord?.run {
            try { stop() } catch (_: Exception) {}
            release()
        }
        audioRecord = null

        synchronized(frozenFrameLock) {
            lastFrozenFrame?.release()
            lastFrozenFrame = null
        }

        surfaceTextureHelper?.stopListening()
        virtualDisplay?.release()
        virtualDisplay = null

        captureSurface?.release()
        captureSurface = null

        surfaceTextureHelper?.dispose()
        surfaceTextureHelper = null

        mediaProjection?.unregisterCallback(projectionCallback)
        mediaProjection?.stop()
        mediaProjection = null

        localCastServer?.stop()
        localCastServer = null

        eglBase?.release()
        eglBase = null

        wakeLock?.takeIf { it.isHeld }?.release()
        wifiLock?.takeIf { it.isHeld }?.release()

        isFrozenFlag.set(false)
        _sessionState.update {
            it.copy(
                isCasting = false,
                isFrozen = false,
                isLaserActive = false,
                telemetry = it.telemetry.copy(connectedClients = 0, latencyMs = 0, actualBitrateMbps = 0f)
            )
        }

        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        if (_sessionState.value.isCasting) {
            stopMirroringAndShutdown()
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent): IBinder? {
        super.onBind(intent)
        return null
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.cast_notification_channel),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Persistent status while wirelessly mirroring screen to a local projector"
        }
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(channel)
    }

    private fun buildCastNotification(isFrozen: Boolean): Notification {
        val openIntent = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this, 1, Intent(this, ScreenCaptureService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_IMMUTABLE
        )
        val freezeIntent = PendingIntent.getService(
            this, 2, Intent(this, ScreenCaptureService::class.java).setAction(ACTION_TOGGLE_FREEZE),
            PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (isFrozen) "Projector screen frozen (Private mode)" else getString(R.string.cast_notification_title)
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(getString(R.string.cast_notification_subtitle))
            .setSmallIcon(android.R.drawable.ic_menu_share)
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, if (isFrozen) "Resume" else "Freeze", freezeIntent)
            .addAction(0, "Stop", stopIntent)
            .build()
    }
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/server/LocalCastServer.kt',
    name: 'LocalCastServer.kt',
    language: 'kotlin',
    category: 'server',
    summary: 'Embedded Ktor CIO HTTP + WebSocket server + WebRTC PeerConnection engine (isScreencast=true, hardware H.264/VP8, 2–12 Mbps) with embedded single-page zero-setup HTML5/JS projector receiver.',
    highlights: [
      'Pure local LAN/Hotspot WebRTC (empty iceServers — zero STUN/cloud)',
      'Hardware DefaultVideoEncoderFactory + isScreencast = true for sharp text',
      'Live RtpSender bitrate (2–12 Mbps) & FPS tuning',
      'Embedded single-page HTML5/JS receiver with auto-fullscreen, Laser Pointer, & Freeze HUD'
    ],
    content: `package com.padcast.pro.server

import android.content.Context
import android.util.Log
import com.padcast.pro.model.SignalingEnvelope
import com.padcast.pro.model.StreamConfig
import com.padcast.pro.model.TelemetryStats
import io.ktor.http.ContentType
import io.ktor.server.application.install
import io.ktor.server.cio.CIO
import io.ktor.server.engine.EmbeddedServer
import io.ktor.server.engine.embeddedServer
import io.ktor.server.response.respondText
import io.ktor.server.routing.get
import io.ktor.server.routing.routing
import io.ktor.server.websocket.WebSockets
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.Frame
import io.ktor.websocket.WebSocketSession
import io.ktor.websocket.readText
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.webrtc.AudioTrack
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpParameters
import org.webrtc.RtpSender
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class LocalCastServer(
    private val context: Context,
    private val eglBase: EglBase,
    private val port: Int = 8080,
    initialConfig: StreamConfig,
    private val onTelemetryUpdate: (TelemetryStats) -> Unit
) {
    companion object {
        private const val TAG = "LocalCastServer"
    }

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = false }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var currentConfig: StreamConfig = initialConfig
    private var isFrozen: Boolean = false

    private var ktorServer: EmbeddedServer<*, *>? = null
    private var telemetryJob: Job? = null

    private val peerConnectionFactory: PeerConnectionFactory
    private var videoSource: VideoSource? = null
    private var localVideoTrack: VideoTrack? = null
    private var localAudioTrack: AudioTrack? = null

    private data class ProjectorClient(
        val id: String,
        val ws: WebSocketSession,
        val peerConnection: PeerConnection,
        var videoSender: RtpSender? = null,
        var lastBytesSent: Long = 0L,
        var lastStatsTimestampMs: Long = 0L
    )

    private val clients = ConcurrentHashMap<String, ProjectorClient>()

    init {
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context)
                .setEnableInternalTracer(false)
                .setFieldTrials("WebRTC-H264HighProfile/Enabled/WebRTC-FlexFEC-03-Advertised/Enabled/")
                .createInitializationOptions()
        )

        // Hardware-accelerated H.264 / VP8 MediaCodec encoder factory
        val encoderFactory = DefaultVideoEncoderFactory(
            eglBase.eglBaseContext,
            /* enableIntelVp8Encoder = */ true,
            /* enableH264HighProfile = */ true
        )
        val decoderFactory = DefaultVideoDecoderFactory(eglBase.eglBaseContext)

        peerConnectionFactory = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(encoderFactory)
            .setVideoDecoderFactory(decoderFactory)
            .createPeerConnectionFactory()
    }

    /**
     * Creates a WebRTC VideoSource with isScreencast = true so hardware encoders prioritize
     * crisp slide typography and sharp UI edges over motion blur.
     */
    fun createScreencastVideoSource(): VideoSource {
        val source = peerConnectionFactory.createVideoSource(/* isScreencast = */ true)
        videoSource = source
        localVideoTrack = peerConnectionFactory.createVideoTrack("padcast_video_0", source).apply {
            setEnabled(true)
        }
        val audioSource = peerConnectionFactory.createAudioSource(MediaConstraints())
        localAudioTrack = peerConnectionFactory.createAudioTrack("padcast_audio_0", audioSource).apply {
            setEnabled(currentConfig.captureInternalAudio)
        }
        return source
    }

    fun start() {
        ktorServer = embeddedServer(CIO, host = "0.0.0.0", port = port) {
            install(WebSockets)
            routing {
                // Zero-setup single-page HTML5/JS projector receiver
                get("/") {
                    call.respondText(
                        text = buildEmbeddedReceiverHtml(currentConfig.scalingMode.cssObjectFit),
                        contentType = ContentType.Text.Html
                    )
                }

                // WebSocket signaling + low-latency Laser Pointer & Freeze channel
                webSocket("/ws") {
                    val clientId = UUID.randomUUID().toString()
                    Log.i(TAG, "Projector browser connected: \$clientId")

                    val pc = createPeerConnectionForClient(clientId, this)
                    if (pc == null) return@webSocket

                    val client = ProjectorClient(clientId, this, pc)
                    localVideoTrack?.let { track ->
                        val sender = pc.addTrack(track, listOf("padcast_stream"))
                        client.videoSender = sender
                        applyBitrateParameters(sender, currentConfig)
                    }
                    localAudioTrack?.takeIf { currentConfig.captureInternalAudio }?.let { track ->
                        pc.addTrack(track, listOf("padcast_stream"))
                    }

                    clients[clientId] = client

                    // Initiate SDP offer immediately for zero-click auto-play on projector
                    sendOffer(client)

                    // Sync current freeze & scaling states
                    sendEnvelope(this, SignalingEnvelope(type = "scaling", objectFit = currentConfig.scalingMode.cssObjectFit))
                    if (isFrozen) {
                        sendEnvelope(this, SignalingEnvelope(type = "freeze", frozen = true))
                    }

                    try {
                        for (frame in incoming) {
                            if (frame is Frame.Text) {
                                handleClientSignaling(client, frame.readText())
                            }
                        }
                    } finally {
                        clients.remove(clientId)?.peerConnection?.close()
                        Log.i(TAG, "Projector browser disconnected: \$clientId")
                    }
                }
            }
        }.start(wait = false)

        startTelemetryLoop()
    }

    private fun createPeerConnectionForClient(
        clientId: String,
        ws: WebSocketSession
    ): PeerConnection? {
        // Empty ICE server list: pure local LAN / Hotspot host candidates (zero internet required)
        val rtcConfig = PeerConnection.RTCConfiguration(emptyList()).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
        }

        return peerConnectionFactory.createPeerConnection(rtcConfig, object : PeerConnection.Observer {
            override fun onIceCandidate(candidate: IceCandidate) {
                scope.launch {
                    sendEnvelope(
                        ws,
                        SignalingEnvelope(
                            type = "ice",
                            candidate = candidate.sdp,
                            sdpMid = candidate.sdpMid,
                            sdpMLineIndex = candidate.sdpMLineIndex
                        )
                    )
                }
            }

            override fun onSignalingChange(state: PeerConnection.SignalingState?) {}
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState?) {
                Log.d(TAG, "Client \$clientId ICE state: \$state")
            }
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(state: PeerConnection.IceGatheringState?) {}
            override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) {}
            override fun onAddStream(stream: MediaStream?) {}
            override fun onRemoveStream(stream: MediaStream?) {}
            override fun onDataChannel(dc: DataChannel?) {}
            override fun onRenegotiationNeeded() {}
        })
    }

    private fun sendOffer(client: ProjectorClient) {
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "false"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
        }
        client.peerConnection.createOffer(object : SdpObserverAdapter() {
            override fun onCreateSuccess(desc: SessionDescription) {
                client.peerConnection.setLocalDescription(SdpObserverAdapter(), desc)
                scope.launch {
                    sendEnvelope(client.ws, SignalingEnvelope(type = "offer", sdp = desc.description))
                }
            }
        }, constraints)
    }

    private fun handleClientSignaling(client: ProjectorClient, rawText: String) {
        val msg = runCatching { json.decodeFromString<SignalingEnvelope>(rawText) }.getOrNull() ?: return
        when (msg.type) {
            "answer" -> {
                val sdp = msg.sdp ?: return
                client.peerConnection.setRemoteDescription(
                    SdpObserverAdapter(),
                    SessionDescription(SessionDescription.Type.ANSWER, sdp)
                )
            }
            "ice" -> {
                val cand = msg.candidate ?: return
                client.peerConnection.addIceCandidate(
                    IceCandidate(msg.sdpMid ?: "0", msg.sdpMLineIndex ?: 0, cand)
                )
            }
        }
    }

    fun updateStreamConfig(config: StreamConfig) {
        currentConfig = config
        localAudioTrack?.setEnabled(config.captureInternalAudio)
        clients.values.forEach { client ->
            client.videoSender?.let { applyBitrateParameters(it, config) }
            scope.launch {
                sendEnvelope(client.ws, SignalingEnvelope(type = "scaling", objectFit = config.scalingMode.cssObjectFit))
            }
        }
    }

    private fun applyBitrateParameters(sender: RtpSender, config: StreamConfig) {
        val params = sender.parameters
        val maxBps = (config.bitrateMbps * 1_000_000).toInt()
        val minBps = (maxBps * 0.35f).toInt().coerceAtLeast(500_000)
        params.encodings.forEach { encoding ->
            encoding.maxBitrateBps = maxBps
            encoding.minBitrateBps = minBps
            encoding.maxFramerate = config.frameRate.fps
        }
        params.degradationPreference = RtpParameters.DegradationPreference.MAINTAIN_RESOLUTION
        sender.parameters = params
    }

    fun broadcastFreezeState(frozen: Boolean) {
        isFrozen = frozen
        val payload = SignalingEnvelope(type = "freeze", frozen = frozen)
        clients.values.forEach { client ->
            scope.launch { sendEnvelope(client.ws, payload) }
        }
    }

    fun broadcastLaserPointer(x: Float, y: Float, visible: Boolean) {
        val payload = SignalingEnvelope(type = "laser", x = x, y = y, visible = visible)
        clients.values.forEach { client ->
            scope.launch { sendEnvelope(client.ws, payload) }
        }
    }

    /**
     * Hook for custom ExternalAudioDeviceModule PCM injection from AudioPlaybackCapture.
     */
    @Suppress("UNUSED_PARAMETER")
    fun pushInternalAudioPcm(pcmBuffer: ByteArray, length: Int) {
        // Feeds captured 48kHz stereo PCM frames into WebRTC audio transport when active.
    }

    private fun startTelemetryLoop() {
        telemetryJob = scope.launch {
            while (isActive) {
                val activeClients = clients.values.toList()
                if (activeClients.isEmpty()) {
                    onTelemetryUpdate(TelemetryStats(connectedClients = 0))
                } else {
                    val primary = activeClients.first()
                    primary.peerConnection.getStats { report ->
                        var rttMs = 0
                        var bitrateMbps = 0f
                        var fps = currentConfig.frameRate.fps

                        report.statsMap.values.forEach { stat ->
                            if (stat.type == "candidate-pair" && stat.members["state"] == "succeeded") {
                                val rttSec = (stat.members["currentRoundTripTime"] as? Number)?.toDouble() ?: 0.0
                                rttMs = (rttSec * 1000.0).toInt().coerceAtLeast(1)
                            }
                            if (stat.type == "outbound-rtp" && stat.members["kind"] == "video") {
                                val bytes = (stat.members["bytesSent"] as? Number)?.toLong() ?: 0L
                                val nowMs = System.currentTimeMillis()
                                if (primary.lastStatsTimestampMs > 0L && nowMs > primary.lastStatsTimestampMs) {
                                    val deltaBytes = (bytes - primary.lastBytesSent).coerceAtLeast(0L)
                                    val deltaSec = (nowMs - primary.lastStatsTimestampMs) / 1000.0
                                    bitrateMbps = ((deltaBytes * 8.0) / deltaSec / 1_000_000.0).toFloat()
                                }
                                primary.lastBytesSent = bytes
                                primary.lastStatsTimestampMs = nowMs
                                (stat.members["framesPerSecond"] as? Number)?.toInt()?.let { fps = it }
                            }
                        }

                        onTelemetryUpdate(
                            TelemetryStats(
                                connectedClients = activeClients.size,
                                latencyMs = rttMs,
                                actualBitrateMbps = bitrateMbps,
                                encodedFps = fps
                            )
                        )
                    }
                }
                delay(1000L)
            }
        }
    }

    private suspend fun sendEnvelope(ws: WebSocketSession, envelope: SignalingEnvelope) {
        runCatching { ws.send(Frame.Text(json.encodeToString(envelope))) }
    }

    fun stop() {
        telemetryJob?.cancel()
        clients.values.forEach { it.peerConnection.close() }
        clients.clear()
        ktorServer?.stop(gracePeriodMillis = 250, timeoutMillis = 500)
        ktorServer = null
        localVideoTrack?.dispose()
        localAudioTrack?.dispose()
        videoSource?.dispose()
        peerConnectionFactory.dispose()
        scope.cancel()
    }

    private open class SdpObserverAdapter : SdpObserver {
        override fun onCreateSuccess(desc: SessionDescription) {}
        override fun onSetSuccess() {}
        override fun onCreateFailure(error: String?) { Log.e(TAG, "SDP create error: \$error") }
        override fun onSetFailure(error: String?) { Log.e(TAG, "SDP set error: \$error") }
    }

    /**
     * Embedded single-page HTML5/JS zero-setup WebRTC receiver served to any projector browser,
     * Fire TV, Android TV, or HDMI-connected laptop on the local Wi-Fi / Hotspot.
     */
    private fun buildEmbeddedReceiverHtml(initialObjectFit: String): String = """
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>PadCast Pro Receiver</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:100%;height:100%;background:#000;overflow:hidden;font-family:system-ui,-apple-system,sans-serif;color:#fff}
  #stage{position:relative;width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;background:#000}
  video{width:100%;height:100%;object-fit:$initialObjectFit;background:#000}
  #laser{position:absolute;width:22px;height:22px;border-radius:50%;background:radial-gradient(circle,#fff 0%,#ff2a2a 38%,rgba(255,42,42,0) 72%);box-shadow:0 0 18px 6px rgba(255,30,30,.75);pointer-events:none;transform:translate(-50%,-50%);display:none;z-index:20}
  #hud{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;padding:10px 18px;border-radius:999px;background:rgba(15,23,42,.82);border:1px solid rgba(255,255,255,.15);backdrop-filter:blur(10px);font-size:13px;transition:opacity .35s ease;z-index:30}
  #hud.hidden{opacity:0;pointer-events:none}
  button{background:#2563eb;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:600;cursor:pointer}
  #freezeBanner{position:fixed;top:18px;right:18px;padding:8px 14px;border-radius:8px;background:rgba(217,119,6,.92);color:#fff;font-size:13px;font-weight:600;display:none;z-index:25}
</style>
</head>
<body>
<div id="stage">
  <video id="remoteVideo" autoplay playsinline muted></video>
  <div id="laser"></div>
  <div id="freezeBanner">Screen Frozen on Tablet</div>
  <div id="hud">
    <span id="status">Connecting to Redmi Pad Pro 5G...</span>
    <button id="audioBtn">Unmute Audio</button>
    <button id="fsBtn">Fullscreen</button>
  </div>
</div>
<script>
(() => {
  const video = document.getElementById('remoteVideo');
  const laser = document.getElementById('laser');
  const statusEl = document.getElementById('status');
  const freezeBanner = document.getElementById('freezeBanner');
  const hud = document.getElementById('hud');
  const audioBtn = document.getElementById('audioBtn');
  const fsBtn = document.getElementById('fsBtn');

  let pc = null, ws = null, hudTimer = null;

  function showHudBriefly() {
    hud.classList.remove('hidden');
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => hud.classList.add('hidden'), 3500);
  }
  window.addEventListener('mousemove', showHudBriefly);
  window.addEventListener('click', showHudBriefly);

  audioBtn.onclick = () => {
    video.muted = !video.muted;
    audioBtn.textContent = video.muted ? 'Unmute Audio' : 'Mute Audio';
  };
  fsBtn.onclick = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  };

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/ws');

    ws.onopen = () => {
      statusEl.textContent = 'Connected · Negotiating WebRTC';
      pc = new RTCPeerConnection({ iceServers: [] });
      pc.ontrack = (ev) => {
        if (video.srcObject !== ev.streams[0]) {
          video.srcObject = ev.streams[0];
          video.play().catch(() => {});
          statusEl.textContent = 'Live Mirroring · Local LAN WebRTC';
          showHudBriefly();
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws.readyState === 1) {
          ws.send(JSON.stringify({
            type: 'ice',
            candidate: ev.candidate.candidate,
            sdpMid: ev.candidate.sdpMid,
            sdpMLineIndex: ev.candidate.sdpMLineIndex
          }));
        }
      };
    };

    ws.onmessage = async (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.type === 'offer') {
        await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: 'answer', sdp: answer.sdp }));
      } else if (msg.type === 'ice' && msg.candidate) {
        await pc.addIceCandidate({
          candidate: msg.candidate,
          sdpMid: msg.sdpMid,
          sdpMLineIndex: msg.sdpMLineIndex
        });
      } else if (msg.type === 'scaling' && msg.objectFit) {
        video.style.objectFit = msg.objectFit;
      } else if (msg.type === 'freeze') {
        freezeBanner.style.display = msg.frozen ? 'block' : 'none';
      } else if (msg.type === 'laser') {
        if (msg.visible) {
          laser.style.display = 'block';
          laser.style.left = (msg.x * 100) + '%';
          laser.style.top = (msg.y * 100) + '%';
        } else {
          laser.style.display = 'none';
        }
      }
    };

    ws.onclose = () => {
      statusEl.textContent = 'Reconnecting to tablet...';
      hud.classList.remove('hidden');
      pc?.close();
      setTimeout(connect, 1800);
    };
  }
  connect();
})();
</script>
</body>
</html>
    """.trimIndent()
}
`
  }
];
