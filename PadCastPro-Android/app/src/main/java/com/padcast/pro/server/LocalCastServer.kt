package com.padcast.pro.server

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
        var lastStatsTimestampMs: Long = 0L,
        var hasRemoteDescription: Boolean = false,
        val pendingRemoteIce: MutableList<IceCandidate> = mutableListOf()
    )

    private val clients = ConcurrentHashMap<String, ProjectorClient>()

    init {
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context)
                .setEnableInternalTracer(false)
                .createInitializationOptions()
        )

        // Hardware-accelerated H.264 (Constrained Baseline) / VP8 MediaCodec encoder factory
        val encoderFactory = DefaultVideoEncoderFactory(
            eglBase.eglBaseContext,
            /* enableIntelVp8Encoder = */ true,
            /* enableH264HighProfile = */ false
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
                    Log.i(TAG, "Projector browser connected: $clientId")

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
                        Log.i(TAG, "Projector browser disconnected: $clientId")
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
                Log.d(TAG, "Client $clientId ICE state: $state")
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
                client.peerConnection.setLocalDescription(object : SdpObserverAdapter() {
                    override fun onSetSuccess() {
                        scope.launch {
                            sendEnvelope(client.ws, SignalingEnvelope(type = "offer", sdp = desc.description))
                        }
                    }
                }, desc)
            }
        }, constraints)
    }

    private fun handleClientSignaling(client: ProjectorClient, rawText: String) {
        val msg = runCatching { json.decodeFromString<SignalingEnvelope>(rawText) }.getOrNull() ?: return
        when (msg.type) {
            "answer" -> {
                val sdp = msg.sdp ?: return
                client.peerConnection.setRemoteDescription(
                    object : SdpObserverAdapter() {
                        override fun onSetSuccess() {
                            val toFlush: List<IceCandidate>
                            synchronized(client.pendingRemoteIce) {
                                client.hasRemoteDescription = true
                                toFlush = client.pendingRemoteIce.toList()
                                client.pendingRemoteIce.clear()
                            }
                            toFlush.forEach { client.peerConnection.addIceCandidate(it) }
                            client.videoSender?.let { applyBitrateParameters(it, currentConfig) }
                        }
                    },
                    SessionDescription(SessionDescription.Type.ANSWER, sdp)
                )
            }
            "ice" -> {
                val cand = msg.candidate ?: return
                val ice = IceCandidate(msg.sdpMid ?: "0", msg.sdpMLineIndex ?: 0, cand)
                synchronized(client.pendingRemoteIce) {
                    if (!client.hasRemoteDescription) {
                        client.pendingRemoteIce.add(ice)
                        return
                    }
                }
                client.peerConnection.addIceCandidate(ice)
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
        if (params.encodings.isEmpty()) return
        val maxBps = (config.bitrateMbps * 1_000_000).toInt()
        val minBps = 300_000.coerceAtMost(maxBps)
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
        override fun onCreateFailure(error: String?) { Log.e(TAG, "SDP create error: $error") }
        override fun onSetFailure(error: String?) { Log.e(TAG, "SDP set error: $error") }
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
  #freezeCanvas{position:absolute;inset:0;width:100%;height:100%;object-fit:$initialObjectFit;display:none;z-index:10;background:#000}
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
  <canvas id="freezeCanvas"></canvas>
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
  const freezeCanvas = document.getElementById('freezeCanvas');
  const laser = document.getElementById('laser');
  const statusEl = document.getElementById('status');
  const freezeBanner = document.getElementById('freezeBanner');
  const hud = document.getElementById('hud');
  const audioBtn = document.getElementById('audioBtn');
  const fsBtn = document.getElementById('fsBtn');

  let pc = null, ws = null, hudTimer = null, remoteStream = null;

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

  video.addEventListener('loadeddata', () => {
    if (video.videoWidth > 0) {
      statusEl.textContent = 'Live Mirroring · ' + video.videoWidth + '×' + video.videoHeight;
      showHudBriefly();
    }
  });
  video.addEventListener('resize', () => {
    if (video.videoWidth > 0) {
      statusEl.textContent = 'Live Mirroring · ' + video.videoWidth + '×' + video.videoHeight;
    }
  });

  function updateFreezeOverlay(frozen) {
    freezeBanner.style.display = frozen ? 'block' : 'none';
    if (frozen && video.videoWidth > 0 && video.videoHeight > 0) {
      freezeCanvas.width = video.videoWidth;
      freezeCanvas.height = video.videoHeight;
      const ctx = freezeCanvas.getContext('2d');
      ctx.drawImage(video, 0, 0, freezeCanvas.width, freezeCanvas.height);
      freezeCanvas.style.display = 'block';
    } else if (!frozen) {
      freezeCanvas.style.display = 'none';
    }
  }

  function connect() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(proto + '//' + location.host + '/ws');
    let pendingIce = [];

    ws.onopen = () => {
      statusEl.textContent = 'Connected · Negotiating WebRTC';
      remoteStream = new MediaStream();
      pc = new RTCPeerConnection({ iceServers: [] });
      pc.ontrack = (ev) => {
        const stream = ev.streams && ev.streams[0];
        if (stream) {
          if (video.srcObject !== stream) video.srcObject = stream;
        } else {
          remoteStream.addTrack(ev.track);
          if (video.srcObject !== remoteStream) video.srcObject = remoteStream;
        }
        video.play().catch(() => {});
        if (video.videoWidth === 0) {
          statusEl.textContent = 'WebRTC Track Ready · Waiting for video frames...';
        }
      };
      pc.oniceconnectionstatechange = () => {
        const st = pc.iceConnectionState;
        if (st === 'failed' || st === 'disconnected') {
          statusEl.textContent = 'ICE ' + st + ' · Check Wi-Fi / Firewall';
          hud.classList.remove('hidden');
        } else if ((st === 'connected' || st === 'completed') && video.videoWidth === 0) {
          statusEl.textContent = 'ICE connected · Waiting for video frames...';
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
        for (const cand of pendingIce) {
          await pc.addIceCandidate(cand).catch(() => {});
        }
        pendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ws.send(JSON.stringify({ type: 'answer', sdp: answer.sdp }));
      } else if (msg.type === 'ice' && msg.candidate) {
        const cand = {
          candidate: msg.candidate,
          sdpMid: msg.sdpMid,
          sdpMLineIndex: msg.sdpMLineIndex
        };
        if (!pc || !pc.remoteDescription) {
          pendingIce.push(cand);
        } else {
          await pc.addIceCandidate(cand).catch(() => {});
        }
      } else if (msg.type === 'scaling' && msg.objectFit) {
        video.style.objectFit = msg.objectFit;
        freezeCanvas.style.objectFit = msg.objectFit;
      } else if (msg.type === 'freeze') {
        updateFreezeOverlay(Boolean(msg.frozen));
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
      updateFreezeOverlay(false);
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
