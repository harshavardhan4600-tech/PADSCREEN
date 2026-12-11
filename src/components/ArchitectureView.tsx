import { ArrowRight, Cpu, Layers, Radio, ShieldCheck, Volume2, Wifi } from 'lucide-react';

const PIPELINE_STAGES = [
  {
    step: '01',
    title: 'Android 14+ MediaProjection Consent',
    detail:
      'MainActivity requests a fresh ActivityResultContracts consent Intent per session, then starts ScreenCaptureService which calls ServiceCompat.startForeground() synchronously with FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION.',
    api: 'MediaProjectionManager · ServiceCompat',
  },
  {
    step: '02',
    title: 'WindowMetrics 16:10 → 16:9 Scaling',
    detail:
      'Reads exact Redmi Pad Pro 5G display bounds (2560 × 1600) via WindowMetrics and computes 16-pixel macroblock-aligned 1080p/720p target dimensions for Letterbox (Fit) or Fill (Crop) modes.',
    api: 'WindowMetrics · VirtualDisplay',
  },
  {
    step: '03',
    title: 'Freeze-Frame Interceptor & Hardware Codec',
    detail:
      'SurfaceTextureHelper feeds WebRTC VideoSource (isScreencast = true) through hardware DefaultVideoEncoderFactory (H.264 High / VP8). Freezing retains and re-emits the last VideoFrame at 5 fps while you view private notes.',
    api: 'SurfaceTextureHelper · MediaCodec',
  },
  {
    step: '04',
    title: 'Embedded Ktor CIO + Local LAN WebRTC',
    detail:
      'Ktor CIO serves a zero-setup single-page HTML5 receiver at http://<tablet-ip>:8080 and negotiates local host-only ICE WebRTC peers (empty iceServers — zero STUN, zero cloud, zero internet).',
    api: 'Ktor CIO · stream-webrtc-android',
  },
];

const BANDWIDTH_MATRIX = [
  {
    preset: '720p · Ultra-Low Latency',
    source: '2560 × 1600 (16:10)',
    outputFit: '1152 × 720',
    fps: '60 FPS',
    bitrate: '4.0 – 6.0 Mbps',
    expectedRtt: '14 – 22 ms',
    bestFor: 'Videos, scrolling web apps, live annotations',
  },
  {
    preset: '1080p · Crisp Text / Slides',
    source: '2560 × 1600 (16:10)',
    outputFit: '1728 × 1080',
    fps: '30 FPS',
    bitrate: '6.0 – 9.0 Mbps',
    expectedRtt: '20 – 28 ms',
    bestFor: 'Keynote/PowerPoint, spreadsheets, source code',
  },
  {
    preset: '1080p · High Motion',
    source: '2560 × 1600 (16:10)',
    outputFit: '1728 × 1080',
    fps: '60 FPS',
    bitrate: '9.0 – 12.0 Mbps',
    expectedRtt: '22 – 32 ms',
    bestFor: '5 GHz router or 5 GHz tablet hotspot, high-motion demos',
  },
  {
    preset: 'Auto · Adaptive LAN',
    source: '2560 × 1600 (16:10)',
    outputFit: '1440 × 900',
    fps: '30 FPS',
    bitrate: '4.5 Mbps',
    expectedRtt: '18 – 26 ms',
    bestFor: 'Crowded 2.4 GHz conference Wi-Fi environments',
  },
];

export function ArchitectureView() {
  return (
    <div className="space-y-8">
      {/* Dual-Mode Connection Comparison */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            01. Dual-Mode Wireless Casting Architecture
          </h2>
          <p className="mt-1 text-sm text-slate-600 max-w-3xl">
            Engineered so a Redmi Pad Pro 5G can present on both modern smart projectors and legacy
            HDMI-only conference room projectors without external dongles or internet access.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Wifi className="h-5 w-5 text-blue-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Mode A — Universal Local Web Receiver
                </h3>
              </div>
              <span className="text-xs font-medium text-blue-700">Primary Engine</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600">
              Runs an embedded Ktor CIO HTTP + WebSocket signaling server on port{' '}
              <span className="font-mono text-slate-800">8080</span> directly inside the Android
              app. Any smart projector browser, Fire TV, Android TV, or HDMI-connected laptop opens{' '}
              <span className="font-mono text-slate-800">http://192.168.x.x:8080</span> and
              auto-connects in fullscreen via local-LAN WebRTC.
            </p>
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
              Works on 100% of projectors with a browser or HDMI laptop · Supports Freeze Screen &amp; Laser Pointer · Zero app installation on receiver
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Radio className="h-5 w-5 text-slate-700" />
                <h3 className="text-base font-bold text-slate-900">
                  Mode B — Miracast &amp; Google Cast Bridge
                </h3>
              </div>
              <span className="text-xs font-medium text-slate-500">Native Shortcut</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600">
              Invokes Android&apos;s <span className="font-mono text-slate-800">WifiP2pManager.discoverPeers()</span>{' '}
              (with Android 13+ <span className="font-mono text-slate-800">NEARBY_WIFI_DEVICES</span>{' '}
              neverForLocation flag) and launches <span className="font-mono text-slate-800">Settings.ACTION_CAST_SETTINGS</span>{' '}
              for Epson, BenQ, Sony, or Chromecast projectors that already expose native wireless
              display sinks.
            </p>
            <div className="border-t border-slate-100 pt-3 text-xs text-slate-500">
              Instant handoff to HyperOS system cast · Wi-Fi Direct peer-to-peer · Zero configuration on Miracast projectors
            </div>
          </div>
        </div>
      </section>

      {/* Capture & Streaming Pipeline */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            02. End-to-End Capture &amp; Hardware Encoding Pipeline
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Zero-copy GPU texture flow from HyperOS display compositor to projector browser via
            Snapdragon 7s Gen 2 hardware MediaCodec.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
          {PIPELINE_STAGES.map((stage, idx) => (
            <div
              key={stage.step}
              className="relative flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-blue-600">
                    Stage {stage.step}
                  </span>
                  {idx < PIPELINE_STAGES.length - 1 && (
                    <ArrowRight className="hidden h-4 w-4 text-slate-300 lg:block" />
                  )}
                </div>
                <h3 className="mt-2 text-sm font-bold text-slate-900">{stage.title}</h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{stage.detail}</p>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 font-mono text-[11px] text-slate-500">
                {stage.api}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Performance & Bitrate Reference Table */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            03. Redmi Pad Pro 5G (16:10) → Projector (16:9) Preset Matrix
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            All dimensions are aligned to 16-pixel macroblock boundaries for Snapdragon hardware
            H.264 High Profile encoding with <code className="font-mono text-xs">isScreencast = true</code>.
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-semibold">Preset</th>
                <th className="px-4 py-3 font-semibold">Tablet Source</th>
                <th className="px-4 py-3 font-semibold">16:9 Fit Output</th>
                <th className="px-4 py-3 font-semibold">Frame Rate</th>
                <th className="px-4 py-3 font-semibold">Bitrate Budget</th>
                <th className="px-4 py-3 font-semibold">Typical LAN RTT</th>
                <th className="px-4 py-3 font-semibold">Recommended Scenario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {BANDWIDTH_MATRIX.map((row) => (
                <tr key={row.preset} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                    {row.preset}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                    {row.source}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                    {row.outputFit}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {row.fps}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-blue-700 whitespace-nowrap">
                    {row.bitrate}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                    {row.expectedRtt}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{row.bestFor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Android 14+ & HyperOS Engineering Safeguards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900">Android 14+ FGS Safety</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Calls <span className="font-mono">ServiceCompat.startForeground()</span> synchronously
            inside <span className="font-mono">onStartCommand()</span> before invoking{' '}
            <span className="font-mono">getMediaProjection()</span>, preventing Android 14
            SecurityException and ANR timeouts.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <Volume2 className="h-5 w-5 text-blue-600" />
          <h3 className="text-sm font-bold text-slate-900">Internal Audio Isolation</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Uses <span className="font-mono">AudioPlaybackCaptureConfiguration</span> (API 29+) at
            48 kHz stereo to stream media audio directly to the projector without capturing room
            microphone echo, paired with one-tap tablet speaker mute.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-5 w-5 text-amber-600" />
            <Layers className="h-4 w-4 text-slate-400" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">HyperOS Process Survival</h3>
          <p className="text-xs leading-relaxed text-slate-600">
            Combines <span className="font-mono">WIFI_MODE_FULL_LOW_LATENCY</span> WifiLock,
            partial WakeLock, and deep-linked HyperOS &ldquo;No restrictions&rdquo; battery and
            Autostart intents so 2+ hour lectures never drop.
          </p>
        </div>
      </section>
    </div>
  );
}
