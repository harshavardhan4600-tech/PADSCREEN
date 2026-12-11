import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryWarning,
  Cast,
  Check,
  Copy,
  Crosshair,
  GripVertical,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Plus,
  Minus,
  ShieldAlert,
  Smartphone,
  Square,
  Tablet,
  Volume2,
  VolumeX,
  Wifi,
  X,
  ChevronLeft,
  ChevronRight,
  FileText,
  Presentation,
  Sliders,
} from 'lucide-react';
import { QrCodeCanvas } from './QrCodeCanvas';

type ResolutionId = '1080p' | '720p' | 'auto';
type FpsOption = 30 | 60;
type ScalingOption = 'fit' | 'fill';
type NetworkMode = 'wifi' | 'hotspot';
type TabletOrientation = 'landscape' | 'portrait';
type TabletContentView = 'dashboard' | 'slides' | 'notes';

interface SlideItem {
  id: number;
  title: string;
  kicker: string;
  metrics: { label: string; value: string }[];
  bullets: string[];
  notes: string;
}

const DEMO_SLIDES: SlideItem[] = [
  {
    id: 1,
    title: 'Q4 Systems Architecture Review',
    kicker: 'Engineering All-Hands · Slide 01 / 03',
    metrics: [
      { label: 'LAN Latency', value: '24 ms' },
      { label: 'Codec Profile', value: 'H.264 High' },
      { label: 'Aspect Map', value: '16:10 → 16:9' },
    ],
    bullets: [
      'Zero-internet WebRTC transport over local 5 GHz Wi-Fi or tablet hotspot',
      'Hardware MediaCodec screencast mode preserves 10pt code and diagram legibility',
      'Single-page HTML5 receiver runs on any smart projector, Fire TV, or laptop browser',
    ],
    notes:
      'Remind attendees that the projector is connected directly to the Redmi Pad Pro 5G hotspot with no conference room Wi-Fi dependency. Point out the letterbox fit ratio on the 16:9 screen.',
  },
  {
    id: 2,
    title: 'Android 14+ Capture & Audio Pipeline',
    kicker: 'HyperOS Compliance · Slide 02 / 03',
    metrics: [
      { label: 'Capture Bounds', value: '2560 × 1600' },
      { label: 'Audio Rate', value: '48 kHz Stereo' },
      { label: 'Service Type', value: 'mediaProjection' },
    ],
    bullets: [
      'Synchronous ServiceCompat.startForeground() prevents ForegroundServiceDidNotStartInTimeException',
      'Fresh ActivityResultContracts consent Intent requested cleanly per session',
      'AudioPlaybackCaptureConfiguration streams internal media while muting local tablet speakers',
    ],
    notes:
      'PRIVATE NOTE: Before moving to Slide 3, freeze the projector screen using the floating pill so you can verify budget numbers in your private notes without showing them to the room.',
  },
  {
    id: 3,
    title: 'Field Deployment & Offline Hotspot Tests',
    kicker: 'Benchmarks · Slide 03 / 03',
    metrics: [
      { label: '1080p 30fps', value: '6.0 Mbps' },
      { label: '720p 60fps', value: '4.5 Mbps' },
      { label: 'Session Uptime', value: '4h 00m' },
    ],
    bullets: [
      'HyperOS Battery Guard disables background throttling across 4-hour workshops',
      'WifiLock (WIFI_MODE_FULL_LOW_LATENCY) stabilizes jitter under 8 ms on 5 GHz',
      'Mode B fallback launches native Miracast / Google Cast settings in one tap',
    ],
    notes:
      'Wrap up with live Q&A. Toggle the laser pointer from the floating pill to highlight the 1080p 30fps crisp-text preset.',
  },
];

export function TabletSimulator() {
  const [orientation, setOrientation] = useState<TabletOrientation>('landscape');
  const [networkMode, setNetworkMode] = useState<NetworkMode>('wifi');
  const [tabletView, setTabletView] = useState<TabletContentView>('dashboard');

  // Stream & Cast Session state
  const [isCasting, setIsCasting] = useState(false);
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [showHyperOsModal, setShowHyperOsModal] = useState(false);
  const [showMiracastModal, setShowMiracastModal] = useState(false);

  const [resolution, setResolution] = useState<ResolutionId>('1080p');
  const [fps, setFps] = useState<FpsOption>(30);
  const [bitrateMbps, setBitrateMbps] = useState<number>(6);
  const [scalingMode, setScalingMode] = useState<ScalingOption>('fit');
  const [captureAudio, setCaptureAudio] = useState<boolean>(true);
  const [muteTablet, setMuteTablet] = useState<boolean>(true);

  // Connected projector receivers & telemetry
  const [clientCount, setClientCount] = useState<number>(1);
  const [latencyMs, setLatencyMs] = useState<number>(22);
  const [actualBitrate, setActualBitrate] = useState<number>(5.8);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [miracastTarget, setMiracastTarget] = useState<string | null>(null);

  // Floating overlay presentation controls
  const [isFrozen, setIsFrozen] = useState(false);
  const [isLaserActive, setIsLaserActive] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0.5,
    y: 0.5,
    visible: false,
  });

  // Slide deck state & frozen snapshot for Projector
  const [slideIndex, setSlideIndex] = useState(0);
  const [frozenSnapshot, setFrozenSnapshot] = useState<{
    view: TabletContentView;
    slideIndex: number;
  }>({ view: 'slides', slideIndex: 0 });

  // Draggable floating pill position within tablet frame
  const tabletContainerRef = useRef<HTMLDivElement | null>(null);
  const [pillPos, setPillPos] = useState({ x: 20, y: 18 });
  const dragStateRef = useRef<{
    dragging: boolean;
    offsetX: number;
    offsetY: number;
  }>({ dragging: false, offsetX: 0, offsetY: 0 });

  const ipAddress = networkMode === 'wifi' ? '192.168.1.45' : '192.168.43.1';
  const ssid = networkMode === 'wifi' ? 'ConferenceRoom_5G' : 'Redmi Pad Pro Hotspot (5 GHz)';
  const receiverUrl = `http://${ipAddress}:8080`;

  const outputResolutionLabel =
    resolution === '1080p'
      ? scalingMode === 'fit'
        ? '1728 × 1080'
        : '1920 × 1080'
      : resolution === '720p'
        ? scalingMode === 'fit'
          ? '1152 × 720'
          : '1280 × 720'
        : '1440 × 900';

  // Live realistic telemetry jitter while casting with connected clients
  useEffect(() => {
    if (!isCasting || clientCount === 0) return;
    const baseLatency =
      (resolution === '720p' ? 16 : resolution === '1080p' ? 24 : 20) +
      (networkMode === 'hotspot' ? -3 : 2) +
      (fps === 60 ? -2 : 2);

    const interval = setInterval(() => {
      const jitter = Math.floor(Math.random() * 5) - 2;
      setLatencyMs(Math.max(11, baseLatency + jitter));
      const rateDelta = (Math.random() * 0.4 - 0.2);
      const effectiveRate = isFrozen
        ? Math.max(0.6, Number((bitrateMbps * 0.18 + rateDelta * 0.2).toFixed(1)))
        : Math.max(1.2, Number((bitrateMbps * 0.94 + rateDelta).toFixed(1)));
      setActualBitrate(effectiveRate);
    }, 1000);

    return () => clearInterval(interval);
  }, [isCasting, clientCount, resolution, fps, bitrateMbps, networkMode, isFrozen]);

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(receiverUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  const handleStartRequest = () => {
    setShowConsentModal(true);
  };

  const handleApproveConsent = () => {
    setShowConsentModal(false);
    setIsCasting(true);
    setIsFrozen(false);
    setIsLaserActive(false);
    if (clientCount === 0) setClientCount(1);
  };

  const handleStopCasting = () => {
    setIsCasting(false);
    setIsFrozen(false);
    setIsLaserActive(false);
    setLaserPos((p) => ({ ...p, visible: false }));
  };

  const handleToggleFreeze = () => {
    if (!isFrozen) {
      setFrozenSnapshot({ view: tabletView, slideIndex });
      setIsFrozen(true);
    } else {
      setIsFrozen(false);
    }
  };

  const handlePillPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    const rect = tabletContainerRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragStateRef.current = {
      dragging: true,
      offsetX: e.clientX - rect.left - pillPos.x,
      offsetY: e.clientY - rect.top - pillPos.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePillPointerMove = (e: React.PointerEvent) => {
    if (!dragStateRef.current.dragging) return;
    const rect = tabletContainerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nextX = Math.max(8, Math.min(rect.width - 250, e.clientX - rect.left - dragStateRef.current.offsetX));
    const nextY = Math.max(8, Math.min(rect.height - 56, e.clientY - rect.top - dragStateRef.current.offsetY));
    setPillPos({ x: nextX, y: nextY });
  };

  const handlePillPointerUp = () => {
    dragStateRef.current.dragging = false;
  };

  const handleTabletPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isCasting || !isLaserActive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    setLaserPos({ x: normX, y: normY, visible: true });
  };

  const handleTabletPointerLeave = () => {
    if (isLaserActive) {
      setLaserPos((p) => ({ ...p, visible: false }));
    }
  };

  // Determine what the projector is currently displaying
  const projectedView = isFrozen ? frozenSnapshot.view : tabletView;
  const projectedSlide = DEMO_SLIDES[isFrozen ? frozenSnapshot.slideIndex : slideIndex];
  const currentSlide = DEMO_SLIDES[slideIndex];

  return (
    <div className="space-y-6">
      {/* Workspace Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          {/* Orientation switch */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                orientation === 'landscape'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Tablet className="h-3.5 w-3.5 rotate-90" />
              Landscape (Two-Pane)
            </button>
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                orientation === 'portrait'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Portrait
            </button>
          </div>

          {/* Network Mode switch */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setNetworkMode('wifi')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                networkMode === 'wifi'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Wi-Fi Router LAN
            </button>
            <button
              type="button"
              onClick={() => setNetworkMode('hotspot')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                networkMode === 'hotspot'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mobile Hotspot (Offline)
            </button>
          </div>

          {/* Active Tablet App switcher to test Freeze Screen */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTabletView('dashboard')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tabletView === 'dashboard'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              PadCast App
            </button>
            <button
              type="button"
              onClick={() => setTabletView('slides')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tabletView === 'slides'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Presentation className="h-3.5 w-3.5" />
              Slides Deck
            </button>
            <button
              type="button"
              onClick={() => setTabletView('notes')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                tabletView === 'notes'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Private Notes
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHyperOsModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors"
          >
            <BatteryWarning className="h-3.5 w-3.5 text-amber-600" />
            HyperOS Guard
          </button>
          <button
            type="button"
            onClick={() => setShowMiracastModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors"
          >
            <Cast className="h-3.5 w-3.5 text-blue-600" />
            Mode B: Miracast
          </button>
        </div>
      </div>

      {/* Main Split Stage: Redmi Pad Pro 5G (16:10) + Projector Receiver (16:9) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* LEFT: Redmi Pad Pro 5G Hardware Simulator */}
        <div className={orientation === 'landscape' ? 'xl:col-span-7' : 'xl:col-span-5'}>
          <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-slate-800">
              Redmi Pad Pro 5G · 12.1&quot; (2560 × 1600 · 16:10)
            </span>
            <span>HyperOS / Android 14+ · Material 3</span>
          </div>

          {/* Tablet Bezel */}
          <div
            ref={tabletContainerRef}
            onPointerMove={handleTabletPointerMove}
            onPointerLeave={handleTabletPointerLeave}
            className={`relative mx-auto overflow-hidden rounded-[26px] border-[10px] border-slate-900 bg-[#10141C] text-slate-100 shadow-lg select-none ${
              orientation === 'landscape' ? 'w-full' : 'max-w-[430px]'
            } ${isCasting && isLaserActive ? 'cursor-crosshair' : ''}`}
          >
            {/* HyperOS Tablet Status Bar */}
            <div className="flex items-center justify-between border-b border-white/8 bg-[#0B0E14] px-5 py-2 text-[11px] font-mono tabular-nums text-slate-400">
              <div className="flex items-center gap-3">
                <span>10:42</span>
                <span>{ssid}</span>
              </div>
              <div className="flex items-center gap-3">
                {isCasting && (
                  <span className={isFrozen ? 'text-amber-400 font-medium' : 'text-emerald-400 font-medium'}>
                    {isFrozen ? 'Cast Frozen' : 'Casting Live'}
                  </span>
                )}
                <span>5G</span>
                <span>92%</span>
              </div>
            </div>

            {/* Tablet App Viewport */}
            <div className="relative min-h-[540px] p-4 sm:p-5">
              {tabletView === 'dashboard' && (
                <div className="space-y-4">
                  {/* Material 3 Top App Bar */}
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div>
                      <h2 className="text-base font-bold tracking-tight text-white">PadCast Pro</h2>
                      <p className="text-xs text-slate-400">
                        Zero-Internet Local Mirroring · Port 8080
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowHyperOsModal(true)}
                        className="rounded-lg bg-white/6 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-white/10 transition-colors"
                      >
                        HyperOS Guard
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowMiracastModal(true)}
                        className="rounded-lg bg-white/6 px-2.5 py-1.5 text-xs font-medium text-blue-300 hover:bg-white/10 transition-colors"
                      >
                        Miracast
                      </button>
                    </div>
                  </div>

                  {/* Two-Pane in Landscape, Single-Column in Portrait */}
                  <div
                    className={
                      orientation === 'landscape'
                        ? 'grid grid-cols-1 gap-4 md:grid-cols-12'
                        : 'space-y-4'
                    }
                  >
                    {/* Pane 1: Status, Start/Stop CTA, Audio */}
                    <div className={orientation === 'landscape' ? 'md:col-span-6 space-y-4' : 'space-y-4'}>
                      {/* Connection Status Card */}
                      <div className="rounded-2xl border border-white/10 bg-[#171C26] p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <Wifi className="h-4 w-4 text-blue-400 shrink-0" />
                            <div>
                              <div className="text-xs font-semibold text-white">{ssid}</div>
                              <div className="font-mono text-xs text-blue-400">{receiverUrl}</div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400">
                            {isCasting ? (isFrozen ? 'Frozen' : 'Streaming') : 'Standby'}
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-2 border-t border-white/8 pt-3 text-left">
                          <div>
                            <div className="text-[11px] text-slate-400">Projectors</div>
                            <div className="font-mono text-sm font-semibold tabular-nums text-white">
                              {isCasting ? clientCount : 0}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Latency</div>
                            <div className="font-mono text-sm font-semibold tabular-nums text-white">
                              {isCasting && clientCount > 0 ? `${latencyMs} ms` : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Bitrate</div>
                            <div className="font-mono text-sm font-semibold tabular-nums text-white">
                              {isCasting && clientCount > 0 ? `${actualBitrate.toFixed(1)} Mbps` : '—'}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Large Start / Stop Primary Action */}
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={isCasting ? handleStopCasting : handleStartRequest}
                          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-colors ${
                            isCasting
                              ? 'bg-red-600 text-white hover:bg-red-700'
                              : 'bg-blue-600 text-white hover:bg-blue-500'
                          }`}
                        >
                          {isCasting ? (
                            <>
                              <Square className="h-4 w-4 fill-current" />
                              Stop Mirroring
                            </>
                          ) : (
                            <>
                              <Play className="h-4 w-4 fill-current" />
                              Start Mirroring
                            </>
                          )}
                        </button>
                        {isCasting && (
                          <button
                            type="button"
                            onClick={handleToggleFreeze}
                            className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-colors ${
                              isFrozen
                                ? 'bg-amber-600 text-white hover:bg-amber-500'
                                : 'bg-white/10 text-slate-100 hover:bg-white/15'
                            }`}
                          >
                            <Pause className="h-4 w-4" />
                            {isFrozen ? 'Resume' : 'Freeze'}
                          </button>
                        )}
                      </div>

                      {/* Audio Routing Card */}
                      <div className="rounded-2xl border border-white/10 bg-[#171C26] p-4 space-y-3">
                        <div className="text-xs font-semibold text-slate-200">
                          Internal Audio Routing (API 29+)
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <Volume2 className="h-4 w-4 text-slate-400" />
                            Capture Internal Audio
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={captureAudio}
                            onClick={() => setCaptureAudio(!captureAudio)}
                            className={`relative h-5 w-9 rounded-full transition-colors ${
                              captureAudio ? 'bg-blue-600' : 'bg-slate-600'
                            }`}
                          >
                            <span
                              className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                                captureAudio ? 'translate-x-4.5' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs text-slate-300">
                            <VolumeX className="h-4 w-4 text-slate-400" />
                            Mute Tablet Speakers
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={muteTablet}
                            onClick={() => setMuteTablet(!muteTablet)}
                            className={`relative h-5 w-9 rounded-full transition-colors ${
                              muteTablet ? 'bg-blue-600' : 'bg-slate-600'
                            }`}
                          >
                            <span
                              className={`block h-4 w-4 rounded-full bg-white transition-transform ${
                                muteTablet ? 'translate-x-4.5' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Pane 2: QR Code Pairing & Stream Quality Controls */}
                    <div className={orientation === 'landscape' ? 'md:col-span-6 space-y-4' : 'space-y-4'}>
                      {/* QR Code + Copyable URL */}
                      <div className="rounded-2xl border border-white/10 bg-[#171C26] p-4 flex items-center gap-4">
                        <div className="rounded-xl bg-white p-1.5 shrink-0">
                          <QrCodeCanvas value={receiverUrl} size={86} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="text-xs font-semibold text-white">
                            Mode A · Universal Web Receiver
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-400">
                            Open on any projector browser, Fire TV, or laptop. Auto-connects over local LAN.
                          </p>
                          <button
                            type="button"
                            onClick={handleCopyUrl}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] text-blue-300 hover:bg-white/10 transition-colors"
                          >
                            {copiedUrl ? (
                              <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <Copy className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="truncate">{copiedUrl ? 'Copied Local URL' : receiverUrl}</span>
                          </button>
                        </div>
                      </div>

                      {/* Stream Quality & 16:10 -> 16:9 Scaling Controls */}
                      <div className="rounded-2xl border border-white/10 bg-[#171C26] p-4 space-y-3.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">Stream Quality</span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {outputResolutionLabel} · H.264
                          </span>
                        </div>

                        {/* Resolution Presets */}
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: '1080p', label: '1080p', sub: 'Crisp Text' },
                              { id: '720p', label: '720p', sub: 'Low Latency' },
                              { id: 'auto', label: 'Auto', sub: 'Adaptive' },
                            ] as const
                          ).map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => setResolution(preset.id)}
                              className={`rounded-xl border px-2 py-2 text-left transition-colors ${
                                resolution === preset.id
                                  ? 'border-blue-500 bg-blue-600/20 text-white'
                                  : 'border-white/10 bg-white/3 text-slate-300 hover:bg-white/8'
                              }`}
                            >
                              <div className="text-xs font-semibold">{preset.label}</div>
                              <div className="text-[10px] text-slate-400">{preset.sub}</div>
                            </button>
                          ))}
                        </div>

                        {/* FPS & 16:10 -> 16:9 Scaling */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="inline-flex rounded-lg bg-black/30 p-0.5">
                            {([30, 60] as const).map((rate) => (
                              <button
                                key={rate}
                                type="button"
                                onClick={() => setFps(rate)}
                                className={`flex-1 rounded-md py-1.5 text-[11px] font-medium transition-colors ${
                                  fps === rate ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                                }`}
                              >
                                {rate} FPS
                              </button>
                            ))}
                          </div>
                          <div className="inline-flex rounded-lg bg-black/30 p-0.5">
                            <button
                              type="button"
                              onClick={() => setScalingMode('fit')}
                              className={`flex-1 rounded-md py-1.5 text-[11px] font-medium transition-colors ${
                                scalingMode === 'fit' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              16:9 Fit
                            </button>
                            <button
                              type="button"
                              onClick={() => setScalingMode('fill')}
                              className={`flex-1 rounded-md py-1.5 text-[11px] font-medium transition-colors ${
                                scalingMode === 'fill' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                              }`}
                            >
                              16:9 Fill
                            </button>
                          </div>
                        </div>

                        {/* Bitrate Slider (2-12 Mbps) */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">Bitrate (isScreencast = true)</span>
                            <span className="font-mono font-semibold tabular-nums text-blue-400">
                              {bitrateMbps} Mbps
                            </span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={12}
                            step={1}
                            value={bitrateMbps}
                            onChange={(e) => setBitrateMbps(Number(e.target.value))}
                            aria-label="Bitrate in Mbps"
                            className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-blue-500"
                          />
                          <div className="flex justify-between font-mono text-[10px] text-slate-500">
                            <span>2 Mbps</span>
                            <span>6 Mbps</span>
                            <span>12 Mbps</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Simulated Slide Presentation View on Tablet */}
              {tabletView === 'slides' && (
                <div className="flex h-[500px] flex-col justify-between rounded-2xl border border-white/10 bg-[#141923] p-6">
                  <div>
                    <div className="text-xs font-medium text-blue-400">{currentSlide.kicker}</div>
                    <h3 className="mt-2 text-2xl font-bold tracking-tight text-white">
                      {currentSlide.title}
                    </h3>
                    <div className="mt-5 grid grid-cols-3 gap-3 border-y border-white/10 py-4">
                      {currentSlide.metrics.map((m) => (
                        <div key={m.label}>
                          <div className="text-[11px] text-slate-400">{m.label}</div>
                          <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-white">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                    <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                      {currentSlide.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5">
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-blue-400 shrink-0" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/10 pt-4">
                    <span className="text-xs text-slate-400">
                      {isCasting && isLaserActive
                        ? 'Laser pointer active — move cursor over slide to point on projector'
                        : 'Switch to Private Notes after tapping Freeze in the floating pill'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
                        disabled={slideIndex === 0}
                        className="rounded-lg bg-white/8 p-2 text-white hover:bg-white/15 disabled:opacity-35"
                        aria-label="Previous slide"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlideIndex((i) => Math.min(DEMO_SLIDES.length - 1, i + 1))}
                        disabled={slideIndex === DEMO_SLIDES.length - 1}
                        className="rounded-lg bg-white/8 p-2 text-white hover:bg-white/15 disabled:opacity-35"
                        aria-label="Next slide"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Private Speaker Notes View (Demonstrates Freeze Screen Privacy!) */}
              {tabletView === 'notes' && (
                <div className="flex h-[500px] flex-col justify-between rounded-2xl border border-amber-500/30 bg-[#1A1A22] p-6">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-amber-300">
                        Private Presenter Notes · Slide 0{currentSlide.id}
                      </span>
                      <span className="text-xs text-slate-400">
                        {isFrozen ? 'Hidden from projector (Screen Frozen)' : 'Visible on projector unless Frozen'}
                      </span>
                    </div>
                    <h3 className="text-xl font-bold text-white">{currentSlide.title}</h3>
                    <div className="rounded-xl border border-white/10 bg-black/25 p-4 text-sm leading-relaxed text-slate-200">
                      {currentSlide.notes}
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/4 p-4 text-xs text-slate-300 space-y-1.5">
                      <div className="font-semibold text-white">Confidential Timing Cues</div>
                      <p>00:00 – 05:00 · Local WebRTC architecture & hotspot pairing demo</p>
                      <p>05:00 – 12:00 · Live Q&A — unfreeze screen before switching to Slide 03</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => setTabletView('slides')}
                      className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/15"
                    >
                      Back to Slide Deck
                    </button>
                    {isCasting && (
                      <button
                        type="button"
                        onClick={handleToggleFreeze}
                        className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                          isFrozen
                            ? 'bg-amber-600 text-white hover:bg-amber-500'
                            : 'bg-blue-600 text-white hover:bg-blue-500'
                        }`}
                      >
                        {isFrozen ? 'Unfreeze Projector' : 'Freeze Projector Now'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Laser dot preview on tablet surface */}
              {isCasting && isLaserActive && laserPos.visible && (
                <div
                  className="pointer-events-none absolute z-20 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500/90 shadow-[0_0_16px_5px_rgba(239,68,68,0.8)] ring-2 ring-white/80"
                  style={{ left: `${laserPos.x * 100}%`, top: `${laserPos.y * 100}%` }}
                />
              )}
            </div>

            {/* Draggable FloatingControlOverlay Pill (Visible while casting) */}
            {isCasting && (
              <div
                style={{ transform: `translate3d(${pillPos.x}px, ${pillPos.y}px, 0)` }}
                className="absolute left-0 top-10 z-30 flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/92 px-2.5 py-1.5 shadow-xl backdrop-blur-md"
              >
                <button
                  type="button"
                  onPointerDown={handlePillPointerDown}
                  onPointerMove={handlePillPointerMove}
                  onPointerUp={handlePillPointerUp}
                  title="Drag floating overlay"
                  className="cursor-grab rounded-full p-1 text-slate-400 hover:text-white active:cursor-grabbing"
                >
                  <GripVertical className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleFreeze}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    isFrozen
                      ? 'bg-amber-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Pause className="h-3 w-3" />
                  {isFrozen ? 'Resume' : 'Freeze'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsLaserActive((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    isLaserActive
                      ? 'bg-blue-600 text-white'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  {isLaserActive ? 'Laser ON' : 'Laser'}
                </button>
                <button
                  type="button"
                  onClick={handleStopCasting}
                  className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500 whitespace-nowrap transition-colors"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  Stop
                </button>
              </div>
            )}

            {/* Android 14+ Single-Use MediaProjection Consent Dialog */}
            {showConsentModal && (
              <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/70 p-6 backdrop-blur-xs">
                <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#1D222D] p-5 text-slate-100 shadow-2xl space-y-4">
                  <div className="flex items-center gap-2.5">
                    <Monitor className="h-5 w-5 text-blue-400" />
                    <h4 className="text-sm font-bold text-white">
                      Share your screen with PadCast Pro?
                    </h4>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-300">
                    Android 14+ requires a fresh MediaProjection consent token for each session.
                    PadCast Pro will mirror your 2560 × 1600 display and internal audio strictly
                    over your local network.
                  </p>
                  <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-slate-300">
                    Capture target: <span className="font-semibold text-white">Entire screen (16:10)</span>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowConsentModal(false)}
                      className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleApproveConsent}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                    >
                      Start Now
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Live 16:9 Projector HTML5 Web Receiver Preview */}
        <div className={orientation === 'landscape' ? 'xl:col-span-5' : 'xl:col-span-7'}>
          <div className="mb-2.5 flex items-center justify-between text-xs text-slate-500">
            <span className="font-medium text-slate-800">
              Projector Output · 16:9 Browser Receiver ({receiverUrl})
            </span>
            <div className="flex items-center gap-2">
              <span>Clients: {clientCount}</span>
              <button
                type="button"
                onClick={() => setClientCount((c) => Math.max(0, c - 1))}
                className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50"
                aria-label="Remove projector browser client"
              >
                <Minus className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => setClientCount((c) => Math.min(3, c + 1))}
                className="rounded border border-slate-200 bg-white p-1 text-slate-600 hover:bg-slate-50"
                aria-label="Add projector browser client"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* 16:9 Projector Screen Frame */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-black shadow-sm">
            <div className="relative aspect-video w-full overflow-hidden bg-black">
              {!isCasting || clientCount === 0 ? (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                  <Monitor className="h-9 w-9 text-slate-600" />
                  <div className="mt-3 text-sm font-semibold text-slate-200">
                    {clientCount === 0
                      ? 'No Projector Browser Connected'
                      : 'Waiting for Redmi Pad Pro 5G Stream'}
                  </div>
                  <p className="mt-1 max-w-xs text-xs text-slate-400">
                    {clientCount === 0
                      ? 'Click + above to connect a projector browser client.'
                      : `Tap Start Mirroring on the tablet to push live WebRTC video to ${receiverUrl}.`}
                  </p>
                </div>
              ) : (
                /* 16:10 -> 16:9 Letterbox Fit vs Fill Crop simulation */
                <div
                  className={`relative mx-auto flex h-full items-center justify-center transition-all duration-200 ${
                    scalingMode === 'fit' ? 'w-[89.5%] bg-[#0F141E]' : 'w-full scale-[1.06] bg-[#0F141E]'
                  }`}
                >
                  {projectedView === 'slides' ? (
                    <div className="flex h-full w-full flex-col justify-center p-6 text-slate-100">
                      <div className="text-[11px] font-medium text-blue-400">
                        {projectedSlide.kicker}
                      </div>
                      <h4 className="mt-1 text-lg font-bold tracking-tight text-white">
                        {projectedSlide.title}
                      </h4>
                      <div className="mt-3 grid grid-cols-3 gap-2 border-y border-white/10 py-2.5">
                        {projectedSlide.metrics.map((m) => (
                          <div key={m.label}>
                            <div className="text-[10px] text-slate-400">{m.label}</div>
                            <div className="font-mono text-xs font-bold tabular-nums text-white">
                              {m.value}
                            </div>
                          </div>
                        ))}
                      </div>
                      <ul className="mt-3 space-y-1.5 text-[11px] text-slate-200">
                        {projectedSlide.bullets.map((b) => (
                          <li key={b} className="truncate">
                            · {b}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : projectedView === 'notes' ? (
                    <div className="flex h-full w-full flex-col justify-center p-6 text-slate-200">
                      <div className="text-[11px] font-semibold text-amber-400">
                        Mirroring Tablet Screen (Unfrozen)
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-300">
                        {projectedSlide.notes}
                      </p>
                    </div>
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center text-slate-200">
                      <div className="text-xs font-semibold text-blue-400">
                        Mirroring PadCast Pro Dashboard
                      </div>
                      <p className="mt-1.5 max-w-xs text-[11px] text-slate-400">
                        Switch the tablet toolbar to &ldquo;Slides Deck&rdquo; to preview a presentation,
                        then tap &ldquo;Freeze&rdquo; on the floating pill and open &ldquo;Private Notes&rdquo;.
                      </p>
                    </div>
                  )}

                  {/* Projected Red Laser Pointer from Tablet Overlay */}
                  {isLaserActive && laserPos.visible && (
                    <div
                      className="pointer-events-none absolute z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_18px_6px_rgba(255,35,35,0.85)] ring-2 ring-white"
                      style={{ left: `${laserPos.x * 100}%`, top: `${laserPos.y * 100}%` }}
                    />
                  )}
                </div>
              )}

              {/* Subtle Letterbox Indicator Label */}
              {isCasting && clientCount > 0 && scalingMode === 'fit' && (
                <div className="pointer-events-none absolute bottom-2 left-2.5 text-[10px] font-mono text-slate-400">
                  16:10 Fit (Zero Crop)
                </div>
              )}

              {/* Freeze Screen Banner on Projector */}
              {isCasting && clientCount > 0 && isFrozen && (
                <div className="absolute right-3 top-3 rounded-md bg-amber-600/95 px-2.5 py-1 text-[11px] font-semibold text-white">
                  Frame Held on Projector
                </div>
              )}

              {/* Minimal Auto-Fullscreen Receiver HUD */}
              {isCasting && clientCount > 0 && (
                <div className="absolute bottom-2.5 right-3 flex items-center gap-2 rounded-md bg-slate-950/80 px-2.5 py-1 font-mono text-[10px] tabular-nums text-slate-200">
                  <span>{outputResolutionLabel}</span>
                  <span>·</span>
                  <span>{fps} fps</span>
                  <span>·</span>
                  <span>{latencyMs} ms</span>
                  <Maximize2 className="h-3 w-3 text-slate-400" />
                </div>
              )}
            </div>

            {/* Projector Diagnostic Strip */}
            <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 bg-white text-xs">
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Aspect Mapping</div>
                <div className="mt-0.5 font-medium text-slate-900">
                  {scalingMode === 'fit' ? '16:10 Letterbox (No Crop)' : '16:9 Fill (Full Bleed)'}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Audio Pipeline</div>
                <div className="mt-0.5 font-medium text-slate-900">
                  {!captureAudio
                    ? 'Video Only'
                    : muteTablet
                      ? 'Projector Audio (Tablet Muted)'
                      : 'Dual Output (Room + Tablet)'}
                </div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-slate-500">Transport</div>
                <div className="mt-0.5 font-medium text-slate-900">
                  {networkMode === 'hotspot' ? 'Hotspot Local WebRTC' : 'LAN Local WebRTC'}
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Try-It Guide */}
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900">
              Try the Presentation Workflow
            </div>
            <ol className="space-y-1.5 text-xs text-slate-600 list-decimal list-inside">
              <li>
                Tap <span className="font-medium text-slate-900">Start Mirroring</span> on the tablet and approve the Android 14+ MediaProjection prompt.
              </li>
              <li>
                Switch the toolbar to <span className="font-medium text-slate-900">Slides Deck</span> and drag the floating overlay pill anywhere on screen.
              </li>
              <li>
                Tap <span className="font-medium text-slate-900">Freeze</span> on the floating pill, then switch to <span className="font-medium text-slate-900">Private Notes</span> — the projector continues holding the slide undisturbed.
              </li>
              <li>
                Toggle <span className="font-medium text-slate-900">Laser</span> and move your pointer over the tablet slide to project the red laser beam onto the projector.
              </li>
            </ol>
          </div>
        </div>
      </div>

      {/* HyperOS Battery & Background Guard Dialog */}
      {showHyperOsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-5 w-5 text-amber-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    HyperOS Battery &amp; Background Guard
                  </h3>
                  <p className="text-xs text-slate-500">
                    Xiaomi Redmi Pad Pro 5G · Prevents mid-presentation service termination
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowHyperOsModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-600">
              <p>
                Xiaomi HyperOS applies aggressive memory and battery reclamation to long-running
                foreground services. PadCast Pro provides direct one-tap intents in{' '}
                <code className="font-mono text-xs text-slate-800">HyperOsHelper.kt</code> for:
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between gap-4 p-3.5">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      1. Battery Saver → No restrictions
                    </div>
                    <div className="text-xs text-slate-500">
                      Opens <span className="font-mono">HiddenAppsConfigActivity</span> directly
                    </div>
                  </div>
                  <span className="text-xs font-medium text-emerald-700">Intent wired</span>
                </div>
                <div className="flex items-center justify-between gap-4 p-3.5">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      2. Enable Background Autostart
                    </div>
                    <div className="text-xs text-slate-500">
                      Opens <span className="font-mono">AutoStartManagementActivity</span>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-emerald-700">Intent wired</span>
                </div>
                <div className="flex items-center justify-between gap-4 p-3.5">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      3. Lock App in HyperOS Recents
                    </div>
                    <div className="text-xs text-slate-500">
                      Long-press PadCast Pro card in Recent Apps → tap Lock icon
                    </div>
                  </div>
                  <span className="text-xs font-medium text-slate-500">Recommended</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowHyperOsModal(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mode B — Miracast / Google Cast Bridge Modal */}
      {showMiracastModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Mode B · System Wireless Display Bridge
                </h3>
                <p className="text-xs text-slate-500">
                  Triggers WifiP2pManager (Miracast) &amp; Settings.ACTION_CAST_SETTINGS
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMiracastModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Close Miracast modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              {[
                { name: 'Epson EB-FH52 Wireless', protocol: 'Wi-Fi Direct · Miracast' },
                { name: 'BenQ Conference Room A', protocol: 'Google Cast · 5 GHz' },
                { name: 'Microsoft Wireless Display Adapter', protocol: 'Miracast P2P' },
              ].map((device) => (
                <button
                  key={device.name}
                  type="button"
                  onClick={() => setMiracastTarget(device.name)}
                  className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-left transition-colors ${
                    miracastTarget === device.name
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-900">{device.name}</div>
                    <div className="text-[11px] text-slate-500">{device.protocol}</div>
                  </div>
                  <span className="text-xs font-medium text-blue-600">
                    {miracastTarget === device.name ? 'Selected' : 'Connect'}
                  </span>
                </button>
              ))}
            </div>

            <p className="text-xs text-slate-500">
              On physical hardware, tapping &ldquo;Wireless Display&rdquo; starts Wi-Fi Direct peer discovery
              and opens HyperOS Cast Settings immediately.
            </p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowMiracastModal(false)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
