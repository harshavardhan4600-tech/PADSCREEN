import { useState } from 'react';
import { CheckCircle2, Circle, Download, Terminal, Wifi, Smartphone, Cast } from 'lucide-react';
import { downloadAndroidProjectZip } from '../androidProject';

interface ChecklistStep {
  id: string;
  title: string;
  detail: string;
  command?: string;
}

const BUILD_STEPS: ChecklistStep[] = [
  {
    id: 'b1',
    title: 'Download & Unzip PadCastPro-Android.zip',
    detail:
      'Click "Download Android ZIP" in the top bar and extract the PadCastPro-Android folder to your workspace.',
  },
  {
    id: 'b2',
    title: 'Open in Android Studio Ladybug (2024.2) or Newer',
    detail:
      'Select File → Open → PadCastPro-Android. Ensure Gradle JDK is set to JDK 17 (Settings → Build Tools → Gradle). Wait for Gradle Sync to resolve Ktor CIO, Stream WebRTC, Compose BOM, and ZXing.',
  },
  {
    id: 'b3',
    title: 'Enable USB Debugging & Install via USB on Redmi Pad Pro 5G',
    detail:
      'On your tablet: Settings → About tablet → tap OS version 7 times. Then Settings → Additional settings → Developer options → enable USB debugging AND "Install via USB" (HyperOS requires both).',
  },
  {
    id: 'b4',
    title: 'Build Debug or Release APK',
    detail:
      'Connect your Redmi Pad Pro 5G via USB-C and click Run, or generate an installable APK directly from the terminal:',
    command: './gradlew assembleDebug && adb install -r app/build/outputs/apk/debug/app-debug.apk',
  },
];

const HYPEROS_STEPS: ChecklistStep[] = [
  {
    id: 'h1',
    title: 'Set Battery Saver to "No restrictions"',
    detail:
      'Open PadCast Pro → tap "HyperOS Guard" → tap "Battery: No Restrictions" to stop HyperOS PowerKeeper from throttling WebRTC after 10 minutes.',
  },
  {
    id: 'h2',
    title: 'Enable Background Autostart',
    detail:
      'Inside the same HyperOS Guard dialog, tap "Autostart" and toggle PadCast Pro ON so the MediaProjection ForegroundService stays protected.',
  },
  {
    id: 'h3',
    title: 'Grant "Display over other apps" (Floating Pill)',
    detail:
      'Tap "Enable Floating Pill" in the top bar to grant SYSTEM_ALERT_WINDOW so the Freeze Screen & Laser Pointer bubble floats over PowerPoint, PDFs, or Chrome.',
  },
  {
    id: 'h4',
    title: 'Lock PadCast Pro in Recent Apps (Recommended)',
    detail:
      'Swipe up to open HyperOS Recents, long-press the PadCast Pro card, and tap the padlock icon so accidental Clear-All never stops your presentation.',
  },
];

export function BuildConnectGuide() {
  const [completed, setCompleted] = useState<Record<string, boolean>>({});
  const [connectionTab, setConnectionTab] = useState<'router' | 'hotspot' | 'miracast'>('hotspot');
  const [exporting, setExporting] = useState(false);

  const toggleStep = (id: string) => {
    setCompleted((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadAndroidProjectZip();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Fast Path Banner: Getting an Installable APK */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <h2 className="text-base font-bold text-slate-900">
              How to Get Your Installable <span className="font-mono">app-debug.apk</span>
            </h2>
            <p className="text-xs leading-relaxed text-slate-600">
              This browser workspace does not include the Android SDK compiler, so the APK cannot be
              compiled directly in the browser. Choose either the{' '}
              <strong className="text-slate-900">Cloud Build (No Android Studio needed)</strong> using
              the included <code className="font-mono">.github/workflows/build-apk.yml</code>{' '}
              workflow, or build locally in Android Studio below.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Creating ZIP...' : 'Download Android ZIP'}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-blue-700">
              Option A · Build APK in the Cloud (No PC / Android Studio Required)
            </div>
            <ol className="space-y-1 text-xs text-slate-600 list-decimal list-inside">
              <li>Click <strong>Download Android ZIP</strong> and unzip <code className="font-mono">PadCastPro-Android.zip</code>.</li>
              <li>Create a new GitHub repository and upload the unzipped files (including <code className="font-mono">.github/workflows/build-apk.yml</code>).</li>
              <li>Open the repo&apos;s <strong>Actions</strong> tab — GitHub automatically builds and attaches <strong>PadCastPro-debug-apk</strong> (~3 min).</li>
              <li>Download the APK directly on your Redmi Pad Pro 5G and tap to install.</li>
            </ol>
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-semibold text-slate-900">
              Option B · Build Locally in Android Studio
            </div>
            <ol className="space-y-1 text-xs text-slate-600 list-decimal list-inside">
              <li>Open the unzipped folder in <strong>Android Studio Ladybug (2024.2+)</strong> with JDK 17.</li>
              <li>Click <strong>Build → Build Bundle(s) / APK(s) → Build APK(s)</strong>.</li>
              <li>Copy <code className="font-mono">app/build/outputs/apk/debug/app-debug.apk</code> to your tablet or run directly over USB-C.</li>
            </ol>
          </div>
        </div>
      </section>

      {/* Section 1: Build APK in Android Studio */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-slate-900">
                01. Local Android Studio Build Steps
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Targets compileSdk 35 and minSdk 29 (Android 10 through Android 15 / HyperOS 2).
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {BUILD_STEPS.map((step, index) => {
              const isDone = !!completed[step.id];
              return (
                <div key={step.id} className="p-4">
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    className="flex w-full items-start gap-3 text-left"
                  >
                    {isDone ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-sm font-semibold ${
                          isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                        }`}
                      >
                        {index + 1}. {step.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                    </div>
                  </button>
                  {step.command && (
                    <div className="mt-3 ml-7 flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 font-mono text-xs text-slate-100 overflow-x-auto">
                      <Terminal className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                      <code className="whitespace-nowrap">{step.command}</code>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* HyperOS Checklist */}
        <div className="lg:col-span-5 space-y-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              02. HyperOS One-Time Guard Checklist
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Complete once on your Redmi Pad Pro 5G to prevent mid-presentation disconnects.
            </p>
          </div>

          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {HYPEROS_STEPS.map((step) => {
              const isDone = !!completed[step.id];
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleStep(step.id)}
                  className="flex w-full items-start gap-3 p-4 text-left hover:bg-slate-50/70 transition-colors"
                >
                  {isDone ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-300" />
                  )}
                  <div>
                    <div
                      className={`text-sm font-semibold ${
                        isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                      }`}
                    >
                      {step.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.detail}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3: Connecting to Any Projector */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              03. Connecting to a Projector (Zero Internet Required)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose the connection workflow that matches your lecture hall, office, or home
              projector setup.
            </p>
          </div>

          <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setConnectionTab('hotspot')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                connectionTab === 'hotspot'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Tablet Mobile Hotspot
            </button>
            <button
              type="button"
              onClick={() => setConnectionTab('router')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                connectionTab === 'router'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              Local Wi-Fi Router
            </button>
            <button
              type="button"
              onClick={() => setConnectionTab('miracast')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                connectionTab === 'miracast'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cast className="h-3.5 w-3.5" />
              Native Miracast / Cast
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          {connectionTab === 'hotspot' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 1</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Enable 5 GHz Portable Hotspot on Tablet
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  On Redmi Pad Pro 5G, open Settings → Portable hotspot → Set AP band to{' '}
                  <strong>5.0 GHz band</strong> and toggle Portable hotspot ON. Mobile data does not
                  need to be enabled — this creates a private 100% offline LAN.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 2</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Join Hotspot from Projector / Laptop / Fire TV
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Connect your smart projector (or a Fire TV Stick / Android TV box / classroom
                  laptop wired to a standard HDMI projector) to the tablet&apos;s hotspot Wi-Fi.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 3</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Start Mirroring &amp; Open 192.168.43.1:8080
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Tap <strong>Start Mirroring</strong> in PadCast Pro, scan the QR code or type{' '}
                  <code className="font-mono text-slate-800">http://192.168.43.1:8080</code> into
                  the projector browser. Video &amp; internal audio begin automatically; tap
                  Fullscreen once.
                </p>
              </div>
            </div>
          )}

          {connectionTab === 'router' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 1</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Join the Same Local Wi-Fi Subnet
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Connect both the Redmi Pad Pro 5G and your projector (or connected laptop/TV stick)
                  to the same 5 GHz Wi-Fi router. Ensure router AP/Client Isolation is disabled so
                  devices can reach each other on LAN.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 2</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Start Local Ktor + WebRTC Server
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Open PadCast Pro and select <strong>1080p (Crisp Text/Slides)</strong> at 6 Mbps.
                  Tap <strong>Start Mirroring</strong> and approve the Android 14+ MediaProjection
                  consent prompt.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 3</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pair via QR Code or Local IP URL
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Enter the displayed LAN URL (for example{' '}
                  <code className="font-mono text-slate-800">http://192.168.1.45:8080</code>) in
                  the receiver browser. Zero external cloud servers or internet access are used.
                </p>
              </div>
            </div>
          )}

          {connectionTab === 'miracast' && (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 1</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Switch Projector to Screen Mirroring / Miracast
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Set your Epson, BenQ, XGIMI, or Samsung projector input to Wireless Display /
                  Miracast / Screen Mirroring mode so it advertises a Wi-Fi Direct P2P beacon.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 2</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Tap Mode B — Wireless Display in PadCast Pro
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  PadCast Pro triggers <code className="font-mono text-slate-800">WifiP2pManager</code>{' '}
                  peer discovery and launches <code className="font-mono text-slate-800">ACTION_CAST_SETTINGS</code>{' '}
                  directly in HyperOS.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-mono text-xs font-semibold text-blue-600">Step 3</div>
                <h3 className="text-sm font-bold text-slate-900">
                  Select Projector Sink
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Tap your projector&apos;s name in the system Cast list to establish a hardware
                  Wi-Fi Direct display session with zero browser required.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
