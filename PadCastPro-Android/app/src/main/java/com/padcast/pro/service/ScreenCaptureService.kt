package com.padcast.pro.service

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
            Log.d(TAG, "Captured content resized: ${width}x$height")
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
            Log.d(TAG, "Captured content visibility changed: $isVisible")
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
