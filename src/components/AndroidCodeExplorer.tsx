import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileText,
  FolderOpen,
  Search,
} from 'lucide-react';
import {
  ANDROID_PROJECT_FILES,
  AndroidProjectFile,
  FileCategory,
  downloadAndroidProjectZip,
} from '../androidProject';

const CATEGORY_GROUPS: { id: FileCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Files' },
  { id: 'gradle', label: 'Gradle' },
  { id: 'manifest', label: 'Manifest & XML' },
  { id: 'service', label: 'Capture Service' },
  { id: 'server', label: 'Ktor & WebRTC' },
  { id: 'ui', label: 'Compose UI' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'util', label: 'Utilities' },
];

export function AndroidCodeExplorer() {
  const [selectedPath, setSelectedPath] = useState<string>(
    'app/src/main/java/com/padcast/pro/service/ScreenCaptureService.kt'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FileCategory | 'all'>('all');
  const [copied, setCopied] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ANDROID_PROJECT_FILES.filter((file) => {
      const matchesCat = activeCategory === 'all' || file.category === activeCategory;
      const matchesQuery =
        !q ||
        file.path.toLowerCase().includes(q) ||
        file.name.toLowerCase().includes(q) ||
        file.summary.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [searchQuery, activeCategory]);

  const activeFile: AndroidProjectFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) ?? ANDROID_PROJECT_FILES[0];

  const lines = useMemo(() => activeFile.content.split('\n'), [activeFile.content]);

  const handleCopy = () => {
    navigator.clipboard?.writeText(activeFile.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadSingle = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      await downloadAndroidProjectZip();
    } finally {
      setDownloadingZip(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & Quick Export Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {CATEGORY_GROUPS.map((group) => (
            <button
              key={group.id}
              type="button"
              onClick={() => setActiveCategory(group.id)}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                activeCategory === group.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {group.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span>{ANDROID_PROJECT_FILES.length} source files</span>
          <span aria-hidden="true">·</span>
          <span>compileSdk 35 / minSdk 29</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={downloadingZip}
            className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            {downloadingZip ? 'Packaging ZIP...' : 'Export Full Project (.zip)'}
          </button>
        </div>
      </div>

      {/* Main Split IDE Container */}
      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-slate-200 bg-white lg:grid-cols-[280px_1fr]">
        {/* Left Project Tree Sidebar */}
        <aside className="flex flex-col border-b border-slate-200 bg-slate-50/70 lg:border-b-0 lg:border-r">
          <div className="border-b border-slate-200 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter Kotlin / Gradle files..."
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="code-scroll max-h-[300px] overflow-y-auto p-2 lg:max-h-[680px]">
            <div className="mb-2 flex items-center gap-1.5 px-2 py-1 text-[11px] font-semibold text-slate-500">
              <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
              PadCastPro/
            </div>

            {filteredFiles.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-500">
                No files match &ldquo;{searchQuery}&rdquo;.
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory('all');
                  }}
                  className="mt-2 block w-full font-medium text-blue-600 hover:underline"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <ul className="space-y-0.5">
                {filteredFiles.map((file) => {
                  const isActive = file.path === activeFile.path;
                  return (
                    <li key={file.path}>
                      <button
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          isActive
                            ? 'bg-blue-50 text-blue-900'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {file.language === 'markdown' ? (
                          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        ) : (
                          <FileCode2
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              isActive ? 'text-blue-600' : 'text-slate-400'
                            }`}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium">{file.name}</div>
                          <div className="truncate font-mono text-[10px] text-slate-500">
                            {file.path}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Right Code Editor & Metadata Panel */}
        <div className="flex min-w-0 flex-col bg-white">
          {/* File Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <div className="min-w-0 space-y-1">
              <div className="font-mono text-xs font-semibold text-slate-900 break-all">
                {activeFile.path}
              </div>
              <p className="text-xs leading-relaxed text-slate-600 max-w-3xl">
                {activeFile.summary}
              </p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-[11px] text-slate-500">
                {activeFile.highlights.map((item, idx) => (
                  <span key={item} className="inline-flex items-center gap-2">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{item}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? 'Copied' : 'Copy Code'}
              </button>
              <button
                type="button"
                onClick={handleDownloadSingle}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Save File
              </button>
            </div>
          </div>

          {/* Monospace Line-Numbered Source Viewer */}
          <div className="code-scroll max-h-[620px] overflow-auto bg-[#0F172A] text-slate-100">
            <table className="w-full border-collapse font-mono text-[12.5px] leading-6">
              <tbody>
                {lines.map((line, index) => (
                  <tr key={index} className="hover:bg-white/[0.03]">
                    <td className="w-12 select-none border-r border-slate-800 px-3 text-right align-top text-[11px] tabular-nums text-slate-500">
                      {index + 1}
                    </td>
                    <td className="whitespace-pre px-4 align-top text-slate-100">
                      <HighlightedLine line={line} language={activeFile.language} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function HighlightedLine({
  line,
  language,
}: {
  line: string;
  language: AndroidProjectFile['language'];
}) {
  const trimmed = line.trim();
  if (!trimmed) return <span>&nbsp;</span>;

  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/*') ||
    trimmed.startsWith('*') ||
    trimmed.startsWith('#') ||
    trimmed.startsWith('<!--')
  ) {
    return <span className="text-slate-400">{line}</span>;
  }

  if (language === 'kotlin') {
    if (trimmed.startsWith('package ') || trimmed.startsWith('import ')) {
      return <span className="text-sky-300">{line}</span>;
    }
    if (trimmed.startsWith('@')) {
      return <span className="text-amber-300">{line}</span>;
    }
    if (
      /^(class|object|data class|enum class|private class|private data class|fun|private fun|override fun|suspend fun|private suspend fun)\b/.test(
        trimmed
      )
    ) {
      return <span className="text-blue-200 font-medium">{line}</span>;
    }
  }

  if (language === 'xml' && trimmed.startsWith('<')) {
    return <span className="text-sky-200">{line}</span>;
  }

  if (language === 'toml' && trimmed.startsWith('[')) {
    return <span className="text-amber-300 font-medium">{line}</span>;
  }

  return <span>{line}</span>;
}
