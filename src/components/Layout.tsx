import React, { useState } from 'react';
import {
  Camera,
  Clock,
  LayoutDashboard,
  Menu,
  ScanSearch,
  Search,
  Server,
  Upload,
  X,
} from 'lucide-react';
import type { EngineMode } from '../types/tracker';

export type NavPage = 'dashboard' | 'upload' | 'detection' | 'search' | 'timeline';

interface LayoutProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  engineMode: EngineMode;
  pythonConnected: boolean;
  onOpenBackendModal: () => void;
  counts: {
    cameras: number;
    detections: number;
    lineages: number;
  };
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'upload', label: 'CCTV Upload', icon: Upload },
  { id: 'detection', label: 'Object Detection', icon: ScanSearch },
  { id: 'search', label: 'Object Search', icon: Search },
  { id: 'timeline', label: 'Journey Timeline', icon: Clock },
];

const PAGE_TITLES: Record<NavPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Overview of uploaded campus CCTV feeds, YOLO detections, and active object lineages',
  },
  upload: {
    title: 'CCTV Upload',
    subtitle: 'Upload camera footage, assign camera IDs, extract frames, and run object detection',
  },
  detection: {
    title: 'Object Detection',
    subtitle: 'Inspect extracted frames with YOLO bounding boxes, confidence scores, and evidence crops',
  },
  search: {
    title: 'Object Search',
    subtitle: 'Filter observations or compare visual similarity across campus cameras',
  },
  timeline: {
    title: 'Journey Timeline',
    subtitle: 'Chronological evidence-backed observations and verified object movement paths',
  },
};

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  onNavigate,
  engineMode,
  pythonConnected,
  onOpenBackendModal,
  counts,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const pageMeta = PAGE_TITLES[activePage];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-white border-r border-slate-200">
      <div>
        <div className="px-5 py-5 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white shrink-0">
              <Camera className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 tracking-tight truncate">
                Campus Object Tracker
              </div>
              <div className="text-xs text-slate-500 truncate">Campus Vision AI</div>
            </div>
          </div>
        </div>

        <nav className="px-3 py-4 space-y-1" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            const countLabel =
              item.id === 'upload'
                ? counts.cameras
                : item.id === 'detection'
                  ? counts.detections
                  : item.id === 'timeline'
                    ? counts.lineages
                    : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                </span>
                {countLabel !== null && countLabel > 0 && (
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-blue-700' : 'text-slate-400'
                    }`}
                  >
                    {countLabel}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200">
        <button
          type="button"
          onClick={() => {
            onOpenBackendModal();
            setMobileOpen(false);
          }}
          className="w-full text-left px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <Server className="h-3.5 w-3.5 text-slate-500" />
              <span>Detection Engine</span>
            </span>
          </div>
          <div className="mt-1 text-xs text-slate-600 truncate">
            {engineMode === 'python-backend'
              ? pythonConnected
                ? 'Python OpenCV + YOLO'
                : 'Python Backend Offline'
              : 'Browser YOLO (ONNX)'}
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-full h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-3 p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg font-semibold text-slate-900 truncate">
                  {pageMeta.title}
                </h1>
                <p className="hidden sm:block text-xs text-slate-500 truncate">
                  {pageMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {activePage !== 'upload' && (
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload CCTV</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
};
