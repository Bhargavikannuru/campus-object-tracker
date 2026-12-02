import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileVideo,
  Play,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BackendConfig,
  CameraFeed,
  DetectionObservation,
  ExtractedFrame,
} from '../types/tracker';
import { processMediaInBrowser, type ProgressUpdate } from '../services/yoloBrowserEngine';
import { processMediaWithPythonBackend } from '../services/apiClient';

interface QueuedMediaItem {
  localId: string;
  file: File;
  cameraId: string;
  location: string;
  recordedStartIso: string;
  status: 'queued' | 'processing' | 'done' | 'error';
  message?: string;
}

interface UploadPageProps {
  config: BackendConfig;
  onUpdateConfig: (next: BackendConfig) => void;
  pythonConnected: boolean;
  onOpenBackendModal: () => void;
  onFeedProcessed: (payload: {
    camera: CameraFeed;
    frames: ExtractedFrame[];
    detections: DetectionObservation[];
  }) => Promise<void>;
  onGoToDetection: (cameraFeedId: string) => void;
}

const CAMPUS_BAG_CLASSES = [
  'backpack',
  'handbag',
  'suitcase',
  'laptop',
  'cell phone',
  'bottle',
  'umbrella',
  'book',
  'person',
];

function toDatetimeLocalValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const UploadPage: React.FC<UploadPageProps> = ({
  config,
  onUpdateConfig,
  pythonConnected,
  onOpenBackendModal,
  onFeedProcessed,
  onGoToDetection,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [queue, setQueue] = useState<QueuedMediaItem[]>([]);
  const [classPreset, setClassPreset] = useState<'all' | 'campus'>(
    config.targetClasses.length > 0 ? 'campus' : 'all'
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<ProgressUpdate | null>(null);
  const [lastProcessedFeedId, setLastProcessedFeedId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const addFiles = (files: FileList | File[]) => {
    const valid = Array.from(files).filter(
      (f) => f.type.startsWith('video/') || f.type.startsWith('image/')
    );
    if (valid.length === 0) return;

    setQueue((prev) => {
      const startIndex = prev.length + 1;
      const now = new Date();
      const additions: QueuedMediaItem[] = valid.map((file, idx) => {
        const num = String(startIndex + idx).padStart(2, '0');
        return {
          localId: `q_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          file,
          cameraId: `CAM-CAMPUS-${num}`,
          location: idx === 0 ? 'Main Gate North' : `Zone ${num}`,
          recordedStartIso: toDatetimeLocalValue(now),
          status: 'queued',
        };
      });
      return [...prev, ...additions];
    });
  };

  const updateQueueItem = (
    localId: string,
    patch: Partial<Pick<QueuedMediaItem, 'cameraId' | 'location' | 'recordedStartIso'>>
  ) => {
    setQueue((prev) => prev.map((q) => (q.localId === localId ? { ...q, ...patch } : q)));
  };

  const removeQueueItem = (localId: string) => {
    setQueue((prev) => prev.filter((q) => q.localId !== localId));
  };

  const handleClassPresetChange = (preset: 'all' | 'campus') => {
    setClassPreset(preset);
    onUpdateConfig({
      ...config,
      targetClasses: preset === 'campus' ? CAMPUS_BAG_CLASSES : [],
    });
  };

  const handleProcessQueue = async () => {
    const pending = queue.filter((q) => q.status === 'queued' || q.status === 'error');
    if (pending.length === 0 || isProcessing) return;

    if (config.mode === 'python-backend' && !pythonConnected) {
      onOpenBackendModal();
      return;
    }

    setIsProcessing(true);
    setLastProcessedFeedId(null);

    for (const item of pending) {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: 'processing', message: 'Starting analysis...' }
            : q
        )
      );

      try {
        const recordedIso = new Date(item.recordedStartIso).toISOString();
        const result =
          config.mode === 'python-backend'
            ? await processMediaWithPythonBackend({
                pythonUrl: config.pythonUrl,
                file: item.file,
                cameraId: item.cameraId.trim() || 'CAM-01',
                location: item.location.trim() || 'Campus',
                recordedStartIso: recordedIso,
                frameIntervalSec: config.frameIntervalSec,
                maxFrames: config.maxFramesPerVideo,
                confidenceThreshold: config.confidenceThreshold,
                targetClasses: config.targetClasses,
              })
            : await processMediaInBrowser({
                file: item.file,
                cameraId: item.cameraId.trim() || 'CAM-01',
                location: item.location.trim() || 'Campus',
                recordedStartIso: recordedIso,
                frameIntervalSec: config.frameIntervalSec,
                maxFrames: config.maxFramesPerVideo,
                confidenceThreshold: config.confidenceThreshold,
                modelId: config.browserModel,
                targetClasses: config.targetClasses,
                onProgress: (upd) => {
                  setProgress(upd);
                  setQueue((prev) =>
                    prev.map((q) =>
                      q.localId === item.localId ? { ...q, message: upd.message } : q
                    )
                  );
                },
              });

        await onFeedProcessed(result);
        setLastProcessedFeedId(result.camera.id);

        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: 'done',
                  message: `${result.frames.length} frames · ${result.detections.length} detections saved`,
                }
              : q
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Processing failed';
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId ? { ...q, status: 'error', message: msg } : q
          )
        );
      }
    }

    setIsProcessing(false);
    setProgress(null);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Upload Dropzone & Queue */}
        <div className="lg:col-span-2 space-y-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (e.dataTransfer.files) addFiles(e.dataTransfer.files);
            }}
            className={`bg-white border rounded-xl p-8 text-center transition-colors ${
              dragOver ? 'border-blue-600 bg-blue-50/40' : 'border-dashed border-slate-300'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="video/*,image/*"
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Upload className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Drop CCTV videos or frames here
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Supports multiple MP4, WebM, MOV video files or JPG/PNG CCTV snapshots
            </p>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
              >
                Select Media Files
              </button>
            </div>
          </div>

          {/* Queue List */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Camera Assignment Queue</h3>
                <p className="text-xs text-slate-500">
                  Assign a unique Camera ID and location before running frame extraction
                </p>
              </div>
              {queue.some((q) => q.status === 'queued' || q.status === 'error') && (
                <button
                  type="button"
                  onClick={handleProcessQueue}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{isProcessing ? 'Processing...' : 'Run YOLO Detection'}</span>
                </button>
              )}
            </div>

            {progress && (
              <div className="px-6 py-3 bg-blue-50/60 border-b border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{progress.message}</span>
                  <span className="font-mono tabular-nums text-blue-700">
                    {progress.progressPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-150"
                    style={{ width: `${progress.progressPct}%` }}
                  />
                </div>
              </div>
            )}

            {queue.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500">
                No files queued yet. Select one or more CCTV videos above to begin.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {queue.map((item) => (
                  <div key={item.localId} className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileVideo className="h-4 w-4 text-slate-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">
                            {item.file.name}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {(item.file.size / (1024 * 1024)).toFixed(2)} MB ·{' '}
                            {item.file.type || 'media'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Completed</span>
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                            <AlertCircle className="h-3.5 w-3.5" />
                            <span>Failed</span>
                          </span>
                        )}
                        {item.status !== 'processing' && (
                          <button
                            type="button"
                            onClick={() => removeQueueItem(item.localId)}
                            aria-label="Remove from queue"
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Camera ID
                        </label>
                        <input
                          type="text"
                          value={item.cameraId}
                          disabled={item.status === 'processing' || item.status === 'done'}
                          onChange={(e) =>
                            updateQueueItem(item.localId, { cameraId: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Campus Location
                        </label>
                        <input
                          type="text"
                          value={item.location}
                          disabled={item.status === 'processing' || item.status === 'done'}
                          onChange={(e) =>
                            updateQueueItem(item.localId, { location: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Recording Start Time
                        </label>
                        <input
                          type="datetime-local"
                          value={item.recordedStartIso}
                          disabled={item.status === 'processing' || item.status === 'done'}
                          onChange={(e) =>
                            updateQueueItem(item.localId, { recordedStartIso: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    {item.message && (
                      <div
                        className={`text-xs ${
                          item.status === 'error' ? 'text-red-600' : 'text-slate-600'
                        }`}
                      >
                        {item.message}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {lastProcessedFeedId && (
              <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <span className="text-xs text-slate-700">
                  Extraction and YOLO detection finished and saved.
                </span>
                <button
                  type="button"
                  onClick={() => onGoToDetection(lastProcessedFeedId)}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  View Bounding Boxes →
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Detection Configuration */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 h-fit">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Extraction &amp; Model Settings</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure frame sampling and pre-trained YOLO parameters
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">Detection Engine</label>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onUpdateConfig({ ...config, mode: 'browser-yolo' })}
                className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                  config.mode === 'browser-yolo'
                    ? 'border-blue-600 bg-blue-50/50 text-slate-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">Browser YOLO (ONNX)</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Runs {config.browserModel} in-browser
                </div>
              </button>

              <button
                type="button"
                onClick={() => onUpdateConfig({ ...config, mode: 'python-backend' })}
                className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs transition-colors ${
                  config.mode === 'python-backend'
                    ? 'border-blue-600 bg-blue-50/50 text-slate-900'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold">Python OpenCV + YOLOv8</span>
                  <span
                    className={`text-[11px] ${
                      pythonConnected ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {pythonConnected ? 'Connected' : 'Offline'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono truncate">
                  {config.pythonUrl}
                </div>
              </button>
            </div>
            <button
              type="button"
              onClick={onOpenBackendModal}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 pt-1"
            >
              <Server className="h-3.5 w-3.5" />
              <span>Configure Python OpenCV backend</span>
            </button>
          </div>

          {config.mode === 'browser-yolo' && (
            <div className="space-y-1.5 pt-3 border-t border-slate-200">
              <label className="block text-xs font-medium text-slate-700">
                Pre-trained YOLO Variant
              </label>
              <select
                value={config.browserModel}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    browserModel: e.target.value as 'Xenova/yolos-tiny' | 'Xenova/yolos-small',
                  })
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Xenova/yolos-tiny">Xenova/yolos-tiny (Fast, ~26MB)</option>
                <option value="Xenova/yolos-small">Xenova/yolos-small (Higher accuracy)</option>
              </select>
            </div>
          )}

          <div className="space-y-1.5 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between text-xs">
              <label className="font-medium text-slate-700">Confidence Threshold</label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(config.confidenceThreshold * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.25}
              max={0.85}
              step={0.05}
              value={config.confidenceThreshold}
              onChange={(e) =>
                onUpdateConfig({ ...config, confidenceThreshold: Number(e.target.value) })
              }
              className="w-full accent-blue-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Frame Interval
              </label>
              <select
                value={config.frameIntervalSec}
                onChange={(e) =>
                  onUpdateConfig({ ...config, frameIntervalSec: Number(e.target.value) })
                }
                className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              >
                <option value={1}>Every 1s</option>
                <option value={2}>Every 2s</option>
                <option value={3}>Every 3s</option>
                <option value={5}>Every 5s</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max Frames
              </label>
              <select
                value={config.maxFramesPerVideo}
                onChange={(e) =>
                  onUpdateConfig({ ...config, maxFramesPerVideo: Number(e.target.value) })
                }
                className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              >
                <option value={8}>8 frames</option>
                <option value={15}>15 frames</option>
                <option value={30}>30 frames</option>
                <option value={50}>50 frames</option>
              </select>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-700">Target Object Scope</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => handleClassPresetChange('all')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  classPreset === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All COCO
              </button>
              <button
                type="button"
                onClick={() => handleClassPresetChange('campus')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  classPreset === 'campus'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bags &amp; Items
              </button>
            </div>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              {classPreset === 'campus'
                ? 'Focused on backpack, handbag, suitcase, laptop, cell phone, bottle, umbrella, book, and person.'
                : 'Retains all 80 COCO object categories detected by the YOLO model.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
