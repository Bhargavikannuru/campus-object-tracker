import { useCallback, useEffect, useState } from 'react';
import { Layout, type NavPage } from './components/Layout';
import { BackendGuideModal } from './components/BackendGuideModal';
import { DashboardPage } from './pages/DashboardPage';
import { UploadPage } from './pages/UploadPage';
import { DetectionPage } from './pages/DetectionPage';
import { SearchPage } from './pages/SearchPage';
import { TimelinePage } from './pages/TimelinePage';
import {
  checkPythonBackendHealth,
  createObjectLineage,
  deleteCameraFeed,
  deleteObjectLineage,
  fetchStoreState,
  ingestCameraResult,
  resetAllData,
  updateDetectionObservation,
  updateObjectLineage,
} from './services/apiClient';
import type {
  BackendConfig,
  CameraFeed,
  DetectionObservation,
  ExtractedFrame,
  TrackerStoreState,
} from './types/tracker';

const CONFIG_STORAGE_KEY = 'campus_object_tracker_config_v1';

const DEFAULT_CONFIG: BackendConfig = {
  mode: 'browser-yolo',
  browserModel: 'Xenova/yolos-tiny',
  pythonUrl: 'http://localhost:8000',
  confidenceThreshold: 0.45,
  frameIntervalSec: 2,
  maxFramesPerVideo: 15,
  targetClasses: [],
};

function loadSavedConfig(): BackendConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<BackendConfig>) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [store, setStore] = useState<TrackerStoreState>({
    cameras: [],
    frames: [],
    detections: [],
    lineages: [],
  });
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [config, setConfig] = useState<BackendConfig>(loadSavedConfig);
  const [backendModalOpen, setBackendModalOpen] = useState(false);
  const [pythonStatus, setPythonStatus] = useState<{
    reachable: boolean;
    model?: string;
    opencvVersion?: string;
    error?: string;
  }>({ reachable: false });

  const [inspectTarget, setInspectTarget] = useState<{
    cameraFeedId?: string | null;
    frameId?: string | null;
  }>({});
  const [searchQueryObsId, setSearchQueryObsId] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const reloadStore = useCallback(async () => {
    try {
      const next = await fetchStoreState();
      setStore(next);
      setBannerError(null);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load stored data');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshPythonStatus = useCallback(async (url: string) => {
    const status = await checkPythonBackendHealth(url);
    setPythonStatus(status);
  }, []);

  useEffect(() => {
    void reloadStore();
  }, [reloadStore]);

  useEffect(() => {
    if (config.mode === 'python-backend') {
      void refreshPythonStatus(config.pythonUrl);
    }
  }, [config.mode, config.pythonUrl, refreshPythonStatus]);

  const handleUpdateConfig = (next: BackendConfig) => {
    setConfig(next);
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleFeedProcessed = async (payload: {
    camera: CameraFeed;
    frames: ExtractedFrame[];
    detections: DetectionObservation[];
  }) => {
    await ingestCameraResult(payload);
    await reloadStore();
  };

  const handleDeleteCamera = async (cameraFeedId: string) => {
    await deleteCameraFeed(cameraFeedId);
    await reloadStore();
  };

  const handleInspectCamera = (cameraFeedId: string, frameId?: string) => {
    setInspectTarget({ cameraFeedId, frameId: frameId || null });
    setActivePage('detection');
  };

  const handleSearchObservation = (observationId: string) => {
    setSearchQueryObsId(observationId);
    setActivePage('search');
  };

  const handleCreateLineage = async (obs: DetectionObservation, title: string) => {
    await createObjectLineage({
      title,
      primaryClass: obs.label,
      observationIds: [obs.id],
    });
    await reloadStore();
    setActivePage('timeline');
  };

  const handleCreateLineageFromPair = async (
    primaryObs: DetectionObservation,
    matchedObs: DetectionObservation,
    title: string
  ) => {
    await createObjectLineage({
      title,
      primaryClass: primaryObs.label,
      observationIds: [primaryObs.id, matchedObs.id],
    });
    await reloadStore();
    setActivePage('timeline');
  };

  const handleAddToLineage = async (lineageId: string, observationId: string) => {
    await updateObjectLineage(lineageId, { addObservationId: observationId });
    await reloadStore();
  };

  const handleRemoveFromLineage = async (lineageId: string, observationId: string) => {
    await updateObjectLineage(lineageId, { removeObservationId: observationId });
    await reloadStore();
  };

  const handleDeleteLineage = async (lineageId: string) => {
    await deleteObjectLineage(lineageId);
    await reloadStore();
  };

  const handleDismissObservation = async (observationId: string) => {
    await updateDetectionObservation(observationId, { verifiedStatus: 'dismissed' });
    await reloadStore();
  };

  const handleResetAll = async () => {
    if (!confirmResetOpen) {
      setConfirmResetOpen(true);
      return;
    }
    await resetAllData();
    setConfirmResetOpen(false);
    await reloadStore();
  };

  return (
    <Layout
      activePage={activePage}
      onNavigate={(page) => {
        setConfirmResetOpen(false);
        setActivePage(page);
      }}
      engineMode={config.mode}
      pythonConnected={pythonStatus.reachable}
      onOpenBackendModal={() => {
        void refreshPythonStatus(config.pythonUrl);
        setBackendModalOpen(true);
      }}
      counts={{
        cameras: store.cameras.length,
        detections: store.detections.length,
        lineages: store.lineages.length,
      }}
    >
      {bannerError && (
        <div className="mb-5 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {confirmResetOpen && (
        <div className="mb-5 px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
          <span>
            Clear all uploaded camera feeds, extracted frames, detections, and timelines?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="px-3 py-1.5 rounded-md bg-white border border-slate-200 text-slate-700 font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              className="px-3 py-1.5 rounded-md bg-red-600 text-white font-medium hover:bg-red-700"
            >
              Confirm Clear All
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {activePage === 'dashboard' && (
            <DashboardPage
              cameras={store.cameras}
              frames={store.frames}
              detections={store.detections}
              lineages={store.lineages}
              engineMode={config.mode}
              pythonConnected={pythonStatus.reachable}
              onNavigate={setActivePage}
              onInspectCamera={(id) => handleInspectCamera(id)}
              onInspectFrame={(camId, frameId) => handleInspectCamera(camId, frameId)}
              onDeleteCamera={handleDeleteCamera}
              onSearchObservation={handleSearchObservation}
              onOpenBackendModal={() => {
                void refreshPythonStatus(config.pythonUrl);
                setBackendModalOpen(true);
              }}
              onResetAll={handleResetAll}
            />
          )}

          {activePage === 'upload' && (
            <UploadPage
              config={config}
              onUpdateConfig={handleUpdateConfig}
              pythonConnected={pythonStatus.reachable}
              onOpenBackendModal={() => {
                void refreshPythonStatus(config.pythonUrl);
                setBackendModalOpen(true);
              }}
              onFeedProcessed={handleFeedProcessed}
              onGoToDetection={(id) => handleInspectCamera(id)}
            />
          )}

          {activePage === 'detection' && (
            <DetectionPage
              cameras={store.cameras}
              frames={store.frames}
              detections={store.detections}
              lineages={store.lineages}
              initialCameraFeedId={inspectTarget.cameraFeedId}
              initialFrameId={inspectTarget.frameId}
              onNavigateUpload={() => setActivePage('upload')}
              onSearchSimilar={handleSearchObservation}
              onCreateLineage={handleCreateLineage}
              onAddToLineage={handleAddToLineage}
            />
          )}

          {activePage === 'search' && (
            <SearchPage
              cameras={store.cameras}
              detections={store.detections}
              lineages={store.lineages}
              initialQueryObservationId={searchQueryObsId}
              onNavigateUpload={() => setActivePage('upload')}
              onInspectFrame={(camId, frameId) => handleInspectCamera(camId, frameId)}
              onCreateLineageFromPair={handleCreateLineageFromPair}
              onAddToLineage={handleAddToLineage}
              onDismissObservation={handleDismissObservation}
            />
          )}

          {activePage === 'timeline' && (
            <TimelinePage
              detections={store.detections}
              lineages={store.lineages}
              onInspectFrame={(camId, frameId) => handleInspectCamera(camId, frameId)}
              onAddToLineage={handleAddToLineage}
              onRemoveFromLineage={handleRemoveFromLineage}
              onDeleteLineage={handleDeleteLineage}
              onGoToSearch={() => setActivePage('search')}
            />
          )}
        </>
      )}

      <BackendGuideModal
        open={backendModalOpen}
        onClose={() => setBackendModalOpen(false)}
        config={config}
        onUpdateConfig={handleUpdateConfig}
        pythonStatus={pythonStatus}
        onRefreshStatus={refreshPythonStatus}
      />
    </Layout>
  );
}
