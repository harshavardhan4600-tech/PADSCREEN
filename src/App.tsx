import { useState } from 'react';
import { Download } from 'lucide-react';
import { TabletSimulator } from './components/TabletSimulator';
import { AndroidCodeExplorer } from './components/AndroidCodeExplorer';
import { ArchitectureView } from './components/ArchitectureView';
import { BuildConnectGuide } from './components/BuildConnectGuide';
import { downloadAndroidProjectZip } from './androidProject';

type WorkspaceTab = 'simulator' | 'code' | 'architecture' | 'guide';

const NAV_TABS: { id: WorkspaceTab; label: string }[] = [
  { id: 'simulator', label: 'Tablet Simulator' },
  { id: 'code', label: 'Android Project' },
  { id: 'architecture', label: 'Architecture' },
  { id: 'guide', label: 'Build & Connect' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('simulator');
  const [isZipping, setIsZipping] = useState(false);

  const handleDownloadZip = async () => {
    setIsZipping(true);
    try {
      await downloadAndroidProjectZip();
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            PadCast Pro
          </button>

          {/* Zone 2: 4 Single-line Navigation Links */}
          <nav
            aria-label="Workspace sections"
            className="flex items-center gap-5 overflow-x-auto sm:gap-7"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative py-5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                    isActive
                      ? 'text-slate-950'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleDownloadZip}
              disabled={isZipping}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0 transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              {isZipping ? 'Packaging...' : 'Download Android ZIP'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
        {/* Compact Context Header */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              {activeTab === 'simulator' && 'Redmi Pad Pro 5G Wireless Projector Mirroring'}
              {activeTab === 'code' && 'Complete Native Android Kotlin & Compose Project'}
              {activeTab === 'architecture' && 'Android 14+ & HyperOS MediaProjection Architecture'}
              {activeTab === 'guide' && 'Android Studio APK Build & Offline Projector Pairing'}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Kotlin + Jetpack Compose Material 3</span>
              <span aria-hidden="true">·</span>
              <span>compileSdk 35 / minSdk 29</span>
              <span aria-hidden="true">·</span>
              <span>Ktor CIO + Stream WebRTC</span>
              <span aria-hidden="true">·</span>
              <span>Zero Internet Required</span>
            </div>
          </div>
        </div>

        {activeTab === 'simulator' && <TabletSimulator />}
        {activeTab === 'code' && <AndroidCodeExplorer />}
        {activeTab === 'architecture' && <ArchitectureView />}
        {activeTab === 'guide' && <BuildConnectGuide />}
      </main>
    </div>
  );
}
