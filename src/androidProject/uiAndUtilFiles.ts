import { AndroidProjectFile } from './types';

export const UI_AND_UTIL_FILES: AndroidProjectFile[] = [
  {
    path: 'app/src/main/java/com/padcast/pro/MainActivity.kt',
    name: 'MainActivity.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Single-Activity entry point handling fresh MediaProjection ActivityResultContracts per session, runtime permissions (Android 13/14+), and tablet WindowSizeClass.',
    highlights: [
      'Fresh MediaProjection consent Intent per session (Android 14+ compliant)',
      'POST_NOTIFICATIONS, RECORD_AUDIO, NEARBY_WIFI_DEVICES permission flow',
      'SYSTEM_ALERT_WINDOW overlay permission helper',
      'Material3WindowSizeClass for 12.1" Redmi Pad Pro 5G landscape two-pane layout'
    ],
    content: `package com.padcast.pro

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.core.content.ContextCompat
import com.padcast.pro.service.ScreenCaptureService
import com.padcast.pro.ui.MainScreen
import com.padcast.pro.ui.MainViewModel
import com.padcast.pro.ui.theme.PadCastProTheme

class MainActivity : ComponentActivity() {

    private val viewModel: MainViewModel by viewModels()

    // Android 14+ Rule: Request a brand-new MediaProjection consent Intent for EVERY session.
    // Never cache or reuse the Intent across mirroring restarts.
    private val mediaProjectionLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val serviceIntent = Intent(this, ScreenCaptureService::class.java).apply {
                action = ScreenCaptureService.ACTION_START
                putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, result.data)
                putExtra(ScreenCaptureService.EXTRA_PORT, viewModel.uiState.value.network.port)
            }
            ContextCompat.startForegroundService(this, serviceIntent)
        }
    }

    private val runtimePermissionsLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        launchFreshMediaProjectionConsent()
    }

    @OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            val windowSizeClass = calculateWindowSizeClass(this)
            PadCastProTheme {
                MainScreen(
                    viewModel = viewModel,
                    windowWidthSizeClass = windowSizeClass.widthSizeClass,
                    onRequestStartCast = { requestPermissionsAndStartCast() },
                    onRequestStopCast = { stopCastService() },
                    onRequestOverlayPermission = { openOverlaySettings() },
                    onOpenMiracastSettings = { viewModel.launchSystemCastSettings(this) }
                )
            }
        }
    }

    private fun requestPermissionsAndStartCast() {
        val needed = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                add(Manifest.permission.POST_NOTIFICATIONS)
                add(Manifest.permission.NEARBY_WIFI_DEVICES)
            }
            if (viewModel.uiState.value.session.config.captureInternalAudio) {
                add(Manifest.permission.RECORD_AUDIO)
            }
        }
        if (needed.isNotEmpty()) {
            runtimePermissionsLauncher.launch(needed.toTypedArray())
        } else {
            launchFreshMediaProjectionConsent()
        }
    }

    private fun launchFreshMediaProjectionConsent() {
        val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val consentIntent = manager.createScreenCaptureIntent()
        mediaProjectionLauncher.launch(consentIntent)
    }

    private fun stopCastService() {
        val stopIntent = Intent(this, ScreenCaptureService::class.java).apply {
            action = ScreenCaptureService.ACTION_STOP
        }
        startService(stopIntent)
    }

    private fun openOverlaySettings() {
        if (!Settings.canDrawOverlays(this)) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:\$packageName")
            )
            startActivity(intent)
        }
    }
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/ui/MainViewModel.kt',
    name: 'MainViewModel.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Unidirectional StateFlow ViewModel managing live LAN/Hotspot IP detection, ZXing QR bitmap generation, stream config sync, and Mode B Miracast/Cast intent bridging.',
    highlights: [
      'Combines ScreenCaptureService telemetry + live NetworkUtils polling',
      'Regenerates crisp ZXing QR ImageBitmap whenever IP changes',
      'Mode B bridge: WifiP2pManager discovery + Settings.ACTION_CAST_SETTINGS'
    ],
    content: `package com.padcast.pro.ui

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
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/ui/MainScreen.kt',
    name: 'MainScreen.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Tablet-first Material 3 Jetpack Compose UI with adaptive Landscape Two-Pane layout for 12.1" Redmi Pad Pro 5G, QR pairing card, quality controls, and HyperOS Battery Guard dialog.',
    highlights: [
      'Two-pane Row layout in Landscape (WindowWidthSizeClass.Expanded) & stacked Portrait',
      'Connection Status Card with SSID/Hotspot IP, client count, latency (ms), & bitrate',
      '1080p/720p/Auto, 30/60 FPS, 2–12 Mbps slider, 16:10→16:9 Fit/Fill, & Audio routing',
      'One-tap HyperOS Battery ("No restrictions") & Autostart helper dialog'
    ],
    content: `package com.padcast.pro.ui

import android.provider.Settings
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.BatteryAlert
import androidx.compose.material.icons.rounded.Cast
import androidx.compose.material.icons.rounded.CastConnected
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Layers
import androidx.compose.material.icons.rounded.PauseCircle
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.VolumeOff
import androidx.compose.material.icons.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Wifi
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.padcast.pro.model.FrameRateOption
import com.padcast.pro.model.ResolutionPreset
import com.padcast.pro.model.ScalingMode
import com.padcast.pro.util.HyperOsHelper
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScreen(
    viewModel: MainViewModel,
    windowWidthSizeClass: WindowWidthSizeClass,
    onRequestStartCast: () -> Unit,
    onRequestStopCast: () -> Unit,
    onRequestOverlayPermission: () -> Unit,
    onOpenMiracastSettings: () -> Unit
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val snackbarHostState = remember { SnackbarHostState() }
    val isTabletLandscape = windowWidthSizeClass == WindowWidthSizeClass.Expanded

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("PadCast Pro", fontWeight = FontWeight.Bold)
                        Text(
                            "Redmi Pad Pro 5G · Local Zero-Internet Mirroring",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                },
                actions = {
                    TextButton(onClick = { viewModel.setHyperOsDialogVisible(true) }) {
                        Icon(Icons.Rounded.BatteryAlert, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("HyperOS Guard")
                    }
                    if (!Settings.canDrawOverlays(context)) {
                        TextButton(onClick = onRequestOverlayPermission) {
                            Icon(Icons.Rounded.Layers, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Enable Floating Pill")
                        }
                    }
                }
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) }
    ) { padding ->
        val scrollState = rememberScrollState()
        if (isTabletLandscape) {
            // 12.1-inch Landscape Two-Pane Layout
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(24.dp),
                horizontalArrangement = Arrangement.spacedBy(24.dp)
            ) {
                Column(
                    modifier = Modifier
                        .weight(1.05f)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(20.dp)
                ) {
                    ConnectionStatusCard(state)
                    PrimaryMirrorActionCard(
                        state = state,
                        onStart = onRequestStartCast,
                        onStop = onRequestStopCast,
                        onToggleFreeze = { viewModel.toggleFreeze() }
                    )
                    MiracastBridgeCard(
                        status = state.miracastStatus,
                        onLaunchMiracast = onOpenMiracastSettings
                    )
                }
                Column(
                    modifier = Modifier
                        .weight(1.15f)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(20.dp)
                ) {
                    QrPairingCard(
                        state = state,
                        onCopyUrl = {
                            clipboard.setText(AnnotatedString(state.network.receiverUrl))
                        }
                    )
                    StreamQualityControlsCard(state, viewModel)
                }
            }
        } else {
            // Portrait Stacked Layout
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .verticalScroll(scrollState)
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)
            ) {
                ConnectionStatusCard(state)
                PrimaryMirrorActionCard(
                    state = state,
                    onStart = onRequestStartCast,
                    onStop = onRequestStopCast,
                    onToggleFreeze = { viewModel.toggleFreeze() }
                )
                QrPairingCard(
                    state = state,
                    onCopyUrl = { clipboard.setText(AnnotatedString(state.network.receiverUrl)) }
                )
                StreamQualityControlsCard(state, viewModel)
                MiracastBridgeCard(
                    status = state.miracastStatus,
                    onLaunchMiracast = onOpenMiracastSettings
                )
            }
        }
    }

    if (state.showHyperOsDialog) {
        HyperOsGuardDialog(
            onDismiss = { viewModel.setHyperOsDialogVisible(false) },
            onOpenBatterySettings = { HyperOsHelper.openBatteryNoRestrictions(context) },
            onOpenAutostart = { HyperOsHelper.openHyperOsAutostart(context) }
        )
    }
}

@Composable
private fun ConnectionStatusCard(state: MainUiState) {
    ElevatedCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(
                    imageVector = Icons.Rounded.Wifi,
                    contentDescription = null,
                    tint = if (state.network.isConnected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
                )
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (state.network.isHotspotActive) "Mobile Hotspot Active" else state.network.ssid,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = state.network.receiverUrl,
                        fontFamily = FontFamily.Monospace,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
            }
            HorizontalDivider()
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                MetricItem("Projectors", "\${state.session.telemetry.connectedClients}")
                MetricItem("Latency", if (state.session.isCasting) "\${state.session.telemetry.latencyMs} ms" else "—")
                MetricItem(
                    "Bitrate",
                    if (state.session.isCasting) String.format("%.1f Mbps", state.session.telemetry.actualBitrateMbps) else "—"
                )
                MetricItem(
                    "Output",
                    "\${state.session.telemetry.outputWidth}×\${state.session.telemetry.outputHeight}"
                )
            }
        }
    }
}

@Composable
private fun MetricItem(label: String, value: String) {
    Column {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.titleMedium, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun PrimaryMirrorActionCard(
    state: MainUiState,
    onStart: () -> Unit,
    onStop: () -> Unit,
    onToggleFreeze: () -> Unit
) {
    val isCasting = state.session.isCasting
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Button(
            onClick = if (isCasting) onStop else onStart,
            modifier = Modifier
                .weight(1f)
                .height(64.dp),
            shape = RoundedCornerShape(18.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = if (isCasting) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
            )
        ) {
            Icon(if (isCasting) Icons.Rounded.Stop else Icons.Rounded.PlayArrow, contentDescription = null)
            Spacer(Modifier.width(10.dp))
            Text(
                text = if (isCasting) "Stop Mirroring" else "Start Mirroring",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )
        }
        if (isCasting) {
            FilledTonalButton(
                onClick = onToggleFreeze,
                modifier = Modifier.height(64.dp),
                shape = RoundedCornerShape(18.dp)
            ) {
                Icon(Icons.Rounded.PauseCircle, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text(if (state.session.isFrozen) "Unfreeze" else "Freeze")
            }
        }
    }
}

@Composable
private fun QrPairingCard(state: MainUiState, onCopyUrl: () -> Unit) {
    ElevatedCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.padding(20.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(20.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(132.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color.White)
                    .padding(8.dp),
                contentAlignment = Alignment.Center
            ) {
                state.qrBitmap?.let { bmp ->
                    Image(bitmap = bmp, contentDescription = "Projector pairing QR code", modifier = Modifier.fillMaxSize())
                } ?: Text("No LAN", color = Color.DarkGray, style = MaterialTheme.typography.labelMedium)
            }
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Mode A · Universal Web Receiver", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text(
                    "Open this address in any projector browser, Fire TV, Android TV, or connected laptop. Auto-connects over local Wi-Fi with zero cloud or app install.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                OutlinedButton(onClick = onCopyUrl, shape = RoundedCornerShape(12.dp)) {
                    Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(state.network.receiverUrl, fontFamily = FontFamily.Monospace)
                }
            }
        }
    }
}

@Composable
private fun StreamQualityControlsCard(state: MainUiState, viewModel: MainViewModel) {
    val config = state.session.config
    ElevatedCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text("Stream Quality & 16:10 → 16:9 Scaling", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)

            // Resolution presets
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                ResolutionPreset.entries.forEach { preset ->
                    FilterChip(
                        selected = config.resolution == preset,
                        onClick = { viewModel.updateResolution(preset) },
                        label = { Text("\${preset.label} · \${preset.description}") }
                    )
                }
            }

            // Frame rate & aspect scaling
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                FrameRateOption.entries.forEach { fps ->
                    FilterChip(
                        selected = config.frameRate == fps,
                        onClick = { viewModel.updateFrameRate(fps) },
                        label = { Text(fps.label) }
                    )
                }
                Spacer(Modifier.weight(1f))
                ScalingMode.entries.forEach { mode ->
                    FilterChip(
                        selected = config.scalingMode == mode,
                        onClick = { viewModel.updateScalingMode(mode) },
                        label = { Text(if (mode == ScalingMode.LETTERBOX_FIT) "Fit (Letterbox)" else "Fill (Crop)") }
                    )
                }
            }

            // Bitrate slider (2 to 12 Mbps, hardware H.264/VP8 isScreencast=true)
            Column {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text("Hardware H.264 / VP8 Bitrate", style = MaterialTheme.typography.bodyMedium)
                    Text(
                        "\${config.bitrateMbps.roundToInt()} Mbps",
                        fontFamily = FontFamily.Monospace,
                        fontWeight = FontWeight.Bold
                    )
                }
                Slider(
                    value = config.bitrateMbps,
                    onValueChange = { viewModel.updateBitrate(it) },
                    valueRange = 2f..12f,
                    steps = 9
                )
            }

            HorizontalDivider()

            // Internal Audio Capture & Speaker Mute
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Rounded.VolumeUp, contentDescription = null)
                    Column {
                        Text("Internal Audio Capture (API 29+)", fontWeight = FontWeight.Medium)
                        Text("Stream app & presentation audio to projector", style = MaterialTheme.typography.bodySmall)
                    }
                }
                Switch(checked = config.captureInternalAudio, onCheckedChange = { viewModel.toggleInternalAudio(it) })
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Rounded.VolumeOff, contentDescription = null)
                    Column {
                        Text("Mute Tablet Speakers While Casting", fontWeight = FontWeight.Medium)
                        Text("Prevent echo between tablet and room projector", style = MaterialTheme.typography.bodySmall)
                    }
                }
                Switch(checked = config.muteTabletSpeakers, onCheckedChange = { viewModel.toggleMuteTabletSpeakers(it) })
            }
        }
    }
}

@Composable
private fun MiracastBridgeCard(status: String, onLaunchMiracast: () -> Unit) {
    OutlinedCard(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.padding(18.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Icon(Icons.Rounded.CastConnected, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Column(modifier = Modifier.weight(1f)) {
                Text("Mode B · Miracast & Google Cast Bridge", fontWeight = FontWeight.SemiBold)
                Text(status, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            FilledTonalButton(onClick = onLaunchMiracast) {
                Icon(Icons.Rounded.Cast, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text("Wireless Display")
            }
        }
    }
}

@Composable
private fun HyperOsGuardDialog(
    onDismiss: () -> Unit,
    onOpenBatterySettings: () -> Unit,
    onOpenAutostart: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("HyperOS Background & Battery Guard") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Xiaomi HyperOS aggressively suspends background services during long presentations. Configure these two settings once:")
                Text("1. Set Battery Saver to \"No restrictions\" for PadCast Pro.", fontWeight = FontWeight.Medium)
                Text("2. Enable \"Autostart\" so the MediaProjection foreground service stays protected.", fontWeight = FontWeight.Medium)
                Text("3. Optional: Lock PadCast Pro in Recent Apps.", style = MaterialTheme.typography.bodySmall)
            }
        },
        confirmButton = {
            Button(onClick = onOpenBatterySettings) { Text("Battery: No Restrictions") }
        },
        dismissButton = {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onOpenAutostart) { Text("Autostart") }
                TextButton(onClick = onDismiss) { Text("Done") }
            }
        }
    )
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/overlay/FloatingControlOverlay.kt',
    name: 'FloatingControlOverlay.kt',
    language: 'kotlin',
    category: 'overlay',
    summary: 'Draggable SYSTEM_ALERT_WINDOW floating presentation bubble providing one-tap Screen Freeze (private tablet notes), Laser Pointer touch overlay, and Stop Casting.',
    highlights: [
      'Draggable TYPE_APPLICATION_OVERLAY control bar',
      'Freeze Screen holds last frame on projector',
      'Full-screen transparent touch layer emits normalized (x,y) Laser Pointer coordinates',
      'Clean WindowManager attach/detach lifecycle'
    ],
    content: `package com.padcast.pro.overlay

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout

/**
 * Minimal, draggable floating presentation control pill drawn over other apps (Slides, PDF,
 * Browser) using TYPE_APPLICATION_OVERLAY so presenters can Freeze Screen, toggle the Laser
 * Pointer, or Stop Casting without leaving their presentation.
 */
class FloatingControlOverlay(
    private val context: Context,
    private val onToggleFreeze: () -> Unit,
    private val onToggleLaser: () -> Unit,
    private val onLaserMove: (normX: Float, normY: Float, visible: Boolean) -> Unit,
    private val onStopCast: () -> Unit
) {
    private val windowManager = context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var pillContainer: LinearLayout? = null
    private var freezeButton: Button? = null
    private var laserButton: Button? = null
    private var laserTouchLayer: View? = null

    private var isShown = false
    private var isLaserLayerActive = false

    @SuppressLint("ClickableViewAccessibility")
    fun showIfPermitted() {
        if (isShown || !Settings.canDrawOverlays(context)) return

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 48
            y = 140
        }

        val container = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(18, 12, 18, 12)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#E6111827"))
                cornerRadius = 64f
                setStroke(2, Color.parseColor("#33FFFFFF"))
            }
        }

        val dragHandle = createActionButton("⋮⋮", "#334155") {}
        val freezeBtn = createActionButton("Freeze", "#1E293B") { onToggleFreeze() }
        val laserBtn = createActionButton("Laser", "#1E293B") { onToggleLaser() }
        val stopBtn = createActionButton("Stop", "#DC2626") { onStopCast() }

        freezeButton = freezeBtn
        laserButton = laserBtn

        // Draggable positioning on the handle
        var initialX = 0
        var initialY = 0
        var touchStartX = 0f
        var touchStartY = 0f
        dragHandle.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    initialX = params.x
                    initialY = params.y
                    touchStartX = event.rawX
                    touchStartY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    params.x = initialX + (event.rawX - touchStartX).toInt()
                    params.y = initialY + (event.rawY - touchStartY).toInt()
                    windowManager.updateViewLayout(container, params)
                    true
                }
                else -> false
            }
        }

        container.addView(dragHandle)
        container.addView(freezeBtn)
        container.addView(laserBtn)
        container.addView(stopBtn)

        pillContainer = container
        windowManager.addView(container, params)
        isShown = true
    }

    fun updateState(isFrozen: Boolean, isLaserActive: Boolean) {
        freezeButton?.apply {
            text = if (isFrozen) "Resume" else "Freeze"
            background = roundedBg(if (isFrozen) "#D97706" else "#1E293B")
        }
        laserButton?.apply {
            text = if (isLaserActive) "Laser ON" else "Laser"
            background = roundedBg(if (isLaserActive) "#2563EB" else "#1E293B")
        }
        if (isLaserActive && !isLaserLayerActive) {
            attachLaserTouchLayer()
        } else if (!isLaserActive && isLaserLayerActive) {
            detachLaserTouchLayer()
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun attachLaserTouchLayer() {
        if (isLaserLayerActive || !Settings.canDrawOverlays(context)) return
        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val fullParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        )

        val touchView = View(context).apply {
            setBackgroundColor(Color.TRANSPARENT)
            setOnTouchListener { v, event ->
                val normX = (event.x / v.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                val normY = (event.y / v.height.coerceAtLeast(1)).coerceIn(0f, 1f)
                when (event.action) {
                    MotionEvent.ACTION_DOWN, MotionEvent.ACTION_MOVE -> {
                        onLaserMove(normX, normY, true)
                        true
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        onLaserMove(normX, normY, false)
                        true
                    }
                    else -> false
                }
            }
        }
        laserTouchLayer = touchView
        windowManager.addView(touchView, fullParams)
        isLaserLayerActive = true

        // Re-raise control pill above laser touch layer so buttons remain clickable
        pillContainer?.let { pill ->
            val lp = pill.layoutParams
            windowManager.removeView(pill)
            windowManager.addView(pill, lp)
        }
    }

    private fun detachLaserTouchLayer() {
        laserTouchLayer?.let {
            runCatching { windowManager.removeView(it) }
        }
        laserTouchLayer = null
        isLaserLayerActive = false
    }

    fun dismiss() {
        detachLaserTouchLayer()
        pillContainer?.let {
            runCatching { windowManager.removeView(it) }
        }
        pillContainer = null
        isShown = false
    }

    private fun createActionButton(label: String, hexColor: String, onClick: () -> Unit): Button {
        return Button(context).apply {
            text = label
            setTextColor(Color.WHITE)
            textSize = 12f
            isAllCaps = false
            minWidth = 0
            minimumWidth = 0
            setPadding(24, 10, 24, 10)
            background = roundedBg(hexColor)
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { marginEnd = 10 }
            setOnClickListener { onClick() }
        }
    }

    private fun roundedBg(hexColor: String) = GradientDrawable().apply {
        setColor(Color.parseColor(hexColor))
        cornerRadius = 40f
    }
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/util/NetworkUtils.kt',
    name: 'NetworkUtils.kt',
    language: 'kotlin',
    category: 'util',
    summary: 'Detects active local Wi-Fi IPv4 or Redmi Pad Pro 5G Mobile Hotspot interface (ap0 / wlan1 / swlan0) without requiring internet connectivity.',
    highlights: ['Handles Xiaomi ap0 / swlan0 hotspot interfaces', 'Prefers 192.168.x.x / 10.x.x.x LAN IPv4'],
    content: `package com.padcast.pro.util

import android.content.Context
import android.net.wifi.WifiManager
import com.padcast.pro.model.NetworkInfoState
import java.net.Inet4Address
import java.net.NetworkInterface

object NetworkUtils {

    fun inspectLocalNetwork(context: Context, port: Int = 8080): NetworkInfoState {
        var hotspotIp: String? = null
        var wifiIp: String? = null

        runCatching {
            val interfaces = NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
            for (iface in interfaces) {
                if (!iface.isUp || iface.isLoopback) continue
                val name = iface.name.lowercase()
                val ipv4 = iface.inetAddresses.toList()
                    .filterIsInstance<Inet4Address>()
                    .firstOrNull { !it.isLoopbackAddress && it.isSiteLocalAddress }
                    ?.hostAddress ?: continue

                when {
                    name.startsWith("ap") || name.startsWith("swlan") || name.contains("wlan1") || ipv4.startsWith("192.168.43.") -> {
                        hotspotIp = ipv4
                    }
                    name.startsWith("wlan") || name.startsWith("eth") -> {
                        wifiIp = ipv4
                    }
                }
            }
        }

        val activeIp = hotspotIp ?: wifiIp ?: "0.0.0.0"
        val isHotspot = hotspotIp != null
        val ssid = if (isHotspot) {
            "Redmi Pad Pro Hotspot"
        } else {
            val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            @Suppress("DEPRECATION")
            val rawSsid = wm?.connectionInfo?.ssid?.removeSurrounding("\"")
            if (rawSsid.isNullOrBlank() || rawSsid == "<unknown ssid>") "Local Wi-Fi LAN" else rawSsid
        }

        return NetworkInfoState(
            ipAddress = activeIp,
            port = port,
            ssid = ssid,
            isHotspotActive = isHotspot,
            isConnected = activeIp != "0.0.0.0"
        )
    }
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/util/HyperOsHelper.kt',
    name: 'HyperOsHelper.kt',
    language: 'kotlin',
    category: 'util',
    summary: 'Deep-link intent helpers for Xiaomi HyperOS / MIUI Battery "No restrictions" and Autostart settings with graceful AOSP fallback.',
    highlights: ['Direct com.miui.securitycenter Autostart intent', 'Direct PowerHideModeActivity intent', 'Standard ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS fallback'],
    content: `package com.padcast.pro.util

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings

object HyperOsHelper {

    fun isXiaomiHyperOs(): Boolean {
        val manufacturer = Build.MANUFACTURER.lowercase()
        val brand = Build.BRAND.lowercase()
        return manufacturer.contains("xiaomi") || brand.contains("redmi") || brand.contains("poco")
    }

    fun openHyperOsAutostart(context: Context) {
        val intents = listOf(
            Intent().setComponent(
                ComponentName(
                    "com.miui.securitycenter",
                    "com.miui.permcenter.autostart.AutoStartManagementActivity"
                )
            ),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).setData(
                Uri.parse("package:\${context.packageName}")
            )
        )
        launchFirstAvailable(context, intents)
    }

    fun openBatteryNoRestrictions(context: Context) {
        val intents = listOf(
            Intent().apply {
                component = ComponentName(
                    "com.miui.powerkeeper",
                    "com.miui.powerkeeper.ui.HiddenAppsConfigActivity"
                )
                putExtra("package_name", context.packageName)
                putExtra("package_label", "PadCast Pro")
            },
            Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).setData(
                Uri.parse("package:\${context.packageName}")
            ),
            Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        )
        launchFirstAvailable(context, intents)
    }

    private fun launchFirstAvailable(context: Context, intents: List<Intent>) {
        for (intent in intents) {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val resolved = context.packageManager.resolveActivity(intent, 0)
            if (resolved != null) {
                runCatching {
                    context.startActivity(intent)
                    return
                }
            }
        }
    }
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/util/QrCodeGenerator.kt',
    name: 'QrCodeGenerator.kt',
    language: 'kotlin',
    category: 'util',
    summary: 'Offline ZXing QR code encoder returning crisp high-contrast ImageBitmaps for Jetpack Compose.',
    highlights: ['Zero network calls', 'Error-correction Level M for fast projector/phone scanning'],
    content: `package com.padcast.pro.util

import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

object QrCodeGenerator {
    fun generate(content: String, sizePx: Int = 512): ImageBitmap {
        val hints = mapOf(
            EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
            EncodeHintType.MARGIN to 1
        )
        val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx, hints)
        val pixels = IntArray(sizePx * sizePx)
        for (y in 0 until sizePx) {
            val offset = y * sizePx
            for (x in 0 until sizePx) {
                pixels[offset + x] = if (matrix[x, y]) Color.BLACK else Color.WHITE
            }
        }
        val bitmap = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        bitmap.setPixels(pixels, 0, sizePx, 0, 0, sizePx, sizePx)
        return bitmap.asImageBitmap()
    }
}
`
  },
  {
    path: 'app/src/main/java/com/padcast/pro/ui/theme/Theme.kt',
    name: 'Theme.kt',
    language: 'kotlin',
    category: 'ui',
    summary: 'Material 3 Dynamic Color & high-contrast fallback theme tuned for 12.1-inch HyperOS tablet displays.',
    highlights: ['Android 12+ dynamicColorScheme', 'Clean slate & cobalt dark/light fallback'],
    content: `package com.padcast.pro.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext

private val LightColors = lightColorScheme(
    primary = Color(0xFF2563EB),
    onPrimary = Color.White,
    secondary = Color(0xFF334155),
    surface = Color(0xFFF8FAFC),
    onSurface = Color(0xFF0F172A),
    error = Color(0xFFDC2626)
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF60A5FA),
    onPrimary = Color(0xFF0F172A),
    secondary = Color(0xFF94A3B8),
    surface = Color(0xFF0F172A),
    onSurface = Color(0xFFF1F5F9),
    error = Color(0xFFF87171)
)

@Composable
fun PadCastProTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit
) {
    val context = LocalContext.current
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }
        darkTheme -> DarkColors
        else -> LightColors
    }

    MaterialTheme(
        colorScheme = colorScheme,
        content = content
    )
}
`
  }
];
