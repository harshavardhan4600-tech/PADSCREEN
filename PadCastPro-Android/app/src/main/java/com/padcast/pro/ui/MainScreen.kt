package com.padcast.pro.ui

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
                MetricItem("Projectors", "${state.session.telemetry.connectedClients}")
                MetricItem("Latency", if (state.session.isCasting) "${state.session.telemetry.latencyMs} ms" else "—")
                MetricItem(
                    "Bitrate",
                    if (state.session.isCasting) String.format("%.1f Mbps", state.session.telemetry.actualBitrateMbps) else "—"
                )
                MetricItem(
                    "Output",
                    "${state.session.telemetry.outputWidth}×${state.session.telemetry.outputHeight}"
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
                        label = { Text("${preset.label} · ${preset.description}") }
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
                        "${config.bitrateMbps.roundToInt()} Mbps",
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
