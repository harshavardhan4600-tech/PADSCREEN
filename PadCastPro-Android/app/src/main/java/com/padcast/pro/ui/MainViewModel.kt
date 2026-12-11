package com.padcast.pro.ui

import android.app.Application
import android.content.Context
import android.content.Intent
import android.net.wifi.p2p.WifiP2pManager
import android.provider.Settings
import androidx.compose.ui.graphics.ImageBitmap
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.padcast.pro.model.CastSessionState
import com.padcast.pro.model.FrameRateOption
import com.padcast.pro.model.NetworkInfoState
import com.padcast.pro.model.ResolutionPreset
import com.padcast.pro.model.ScalingMode
import com.padcast.pro.model.StreamConfig
import com.padcast.pro.service.ScreenCaptureService
import com.padcast.pro.util.HyperOsHelper
import com.padcast.pro.util.NetworkUtils
import com.padcast.pro.util.QrCodeGenerator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class MainUiState(
    val session: CastSessionState = CastSessionState(),
    val network: NetworkInfoState = NetworkInfoState(),
    val qrBitmap: ImageBitmap? = null,
    val showHyperOsDialog: Boolean = false,
    val isXiaomiDevice: Boolean = HyperOsHelper.isXiaomiHyperOs(),
    val miracastStatus: String = "Ready"
)

class MainViewModel(application: Application) : AndroidViewModel(application) {

    private val _networkState = MutableStateFlow(NetworkInfoState())
    private val _qrBitmap = MutableStateFlow<ImageBitmap?>(null)
    private val _showHyperOsDialog = MutableStateFlow(false)
    private val _miracastStatus = MutableStateFlow("Ready")

    val uiState: StateFlow<MainUiState> = combine(
        ScreenCaptureService.sessionState,
        _networkState,
        _qrBitmap,
        _showHyperOsDialog,
        _miracastStatus
    ) { session, network, qr, showDialog, miracast ->
        MainUiState(
            session = session,
            network = network,
            qrBitmap = qr,
            showHyperOsDialog = showDialog,
            miracastStatus = miracast
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = MainUiState()
    )

    init {
        startNetworkWatcher()
    }

    private fun startNetworkWatcher() {
        viewModelScope.launch(Dispatchers.IO) {
            var lastUrl = ""
            while (isActive) {
                val info = NetworkUtils.inspectLocalNetwork(getApplication())
                _networkState.value = info
                if (info.isConnected && info.receiverUrl != lastUrl) {
                    lastUrl = info.receiverUrl
                    _qrBitmap.value = QrCodeGenerator.generate(info.receiverUrl, sizePx = 512)
                }
                delay(3_000L)
            }
        }
    }

    fun updateResolution(preset: ResolutionPreset) = modifyConfig { it.copy(resolution = preset) }
    fun updateFrameRate(fps: FrameRateOption) = modifyConfig { it.copy(frameRate = fps) }
    fun updateBitrate(mbps: Float) = modifyConfig { it.copy(bitrateMbps = mbps) }
    fun updateScalingMode(mode: ScalingMode) = modifyConfig { it.copy(scalingMode = mode) }
    fun toggleInternalAudio(enabled: Boolean) = modifyConfig { it.copy(captureInternalAudio = enabled) }
    fun toggleMuteTabletSpeakers(muted: Boolean) = modifyConfig { it.copy(muteTabletSpeakers = muted) }

    private fun modifyConfig(transform: (StreamConfig) -> StreamConfig) {
        val updated = transform(ScreenCaptureService.sessionState.value.config)
        ScreenCaptureService.updateDesiredConfig(updated)
        if (ScreenCaptureService.sessionState.value.isCasting) {
            val ctx = getApplication<Application>()
            ctx.startService(
                Intent(ctx, ScreenCaptureService::class.java).setAction(ScreenCaptureService.ACTION_UPDATE_CONFIG)
            )
        }
    }

    fun toggleFreeze() {
        val ctx = getApplication<Application>()
        ctx.startService(
            Intent(ctx, ScreenCaptureService::class.java).setAction(ScreenCaptureService.ACTION_TOGGLE_FREEZE)
        )
    }

    fun toggleLaser() {
        val ctx = getApplication<Application>()
        ctx.startService(
            Intent(ctx, ScreenCaptureService::class.java).setAction(ScreenCaptureService.ACTION_TOGGLE_LASER)
        )
    }

    fun setHyperOsDialogVisible(visible: Boolean) {
        _showHyperOsDialog.value = visible
    }

    /**
     * Mode B — Quick-launch bridge triggering Android / HyperOS WifiP2pManager (Miracast)
     * discovery and opening native System Wireless Display / Cast Settings.
     */
    fun launchSystemCastSettings(context: Context) {
        try {
            val p2pManager = context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager
            val channel = p2pManager?.initialize(context, context.mainLooper, null)
            if (p2pManager != null && channel != null) {
                try {
                    p2pManager.discoverPeers(channel, object : WifiP2pManager.ActionListener {
                        override fun onSuccess() {
                            _miracastStatus.value = "Scanning Miracast / Wi-Fi Direct peers..."
                        }
                        override fun onFailure(reason: Int) {
                            _miracastStatus.value = "Opening system cast panel"
                        }
                    })
                } catch (_: SecurityException) {
                    _miracastStatus.value = "Opening system cast panel"
                }
            }
            val castIntent = Intent(Settings.ACTION_CAST_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(castIntent)
        } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_WIFI_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
        }
    }
}
