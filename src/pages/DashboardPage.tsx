import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Clock,
  FileDown,
  ScanSearch,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  CameraFeed,
  DetectionObservation,
  EngineMode,
  ExtractedFrame,
  ObjectLineage,
} from '../types/tracker';
import type { NavPage } from '../components/Layout';
import { detectUnattendedObjects } from '../services/unattendedDetector';
import { generateEvidencePdfReport } from '../services/pdfReportGenerator';

interface DashboardPageProps {
  cameras: CameraFeed[];
  frames: ExtractedFrame[];
  detections: DetectionObservation[];
  lineages: ObjectLineage[];
  engineMode: EngineMode;
  pythonConnected: boolean;
  onNavigate: (page: NavPage) => void;
  onInspectCamera: (cameraFeedId: string) => void;
  onInspectFrame?: (cameraFeedId: string, frameId: string) => void;
  onDeleteCamera: (cameraFeedId: string) => Promise<void>;
  onSearchObservation: (obsId: string) => void;
  onOpenBackendModal: () => void;
  onResetAll: () => Promise<void>;
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  cameras,
  frames,
  detections,
  lineages,
  engineMode,
  pythonConnected,
  onNavigate,
  onInspectCamera,
  onInspectFrame,
  onDeleteCamera,
  onSearchObservation,
  onOpenBackendModal,
  onResetAll,
}) => {
  const [unattendedThresholdSec, setUnattendedThresholdSec] = useState<number>(6);
  const [includeAllPortable, setIncludeAllPortable] = useState<boolean>(false);

  const bagDetections = detections.filter(
    (d) => d.label === 'backpack' || d.label === 'handbag' || d.label === 'suitcase'
  );

  const unattendedAlerts = useMemo(
    () => detectUnattendedObjects(detections, unattendedThresholdSec, includeAllPortable),
    [detections, unattendedThresholdSec, includeAllPortable]
  );

  const handleDownloadWorkspacePdf = () => {
    const active = detections.filter((d) => d.verifiedStatus !== 'dismissed');
    const verified = active.filter((d) => d.verifiedStatus === 'confirmed');
    const unverified = active
      .filter((d) => d.verifiedStatus !== 'confirmed')
      .map((o) => ({ observation: o }));

    generateEvidencePdfReport({
      reportTitle: 'Campus Workspace Summary',
      lineage: null,
      verifiedObservations: verified,
      unverifiedItems: unverified,
    });
  };

  const classCounts = detections.reduce<Record<string, number>>((acc, det) => {
    acc[det.label] = (acc[det.label] || 0) + 1;
    return acc;
  }, {});
  const topClasses = Object.entries(classCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Camera Feeds</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {cameras.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {frames.length} extracted frames
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Detections</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {detections.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {bagDetections.length} backpacks &amp; bags
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Object Lineages</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {lineages.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {detections.filter((d) => d.verifiedStatus === 'confirmed').length} confirmed sightings
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Inference Engine</div>
          <div className="mt-2 text-sm font-semibold text-slate-900 truncate">
            {engineMode === 'python-backend'
              ? pythonConnected
                ? 'Python OpenCV + YOLO'
                : 'Python Backend Offline'
              : 'Browser YOLO (ONNX)'}
          </div>
          <button
            type="button"
            onClick={onOpenBackendModal}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            <Server className="h-3 w-3" />
            <span>Configure backend</span>
          </button>
        </div>
      </div>

      {/* Empty State or Populated Workspace */}
      {cameras.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
            <Camera className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-900">
            No CCTV footage uploaded yet
          </h2>
          <p className="mt-2 max-w-lg mx-auto text-sm text-slate-600 leading-relaxed">
            Upload one or more campus CCTV video clips or still frames to extract frames, run
            pre-trained YOLO object detection, and trace backpacks or belongings across cameras.
            No synthetic detections are generated.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('upload')}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Upload className="h-4 w-4" />
              <span>Upload CCTV Videos</span>
            </button>
            <button
              type="button"
              onClick={onOpenBackendModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <Server className="h-4 w-4" />
              <span>Python Backend Setup</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Camera Feeds Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Uploaded Camera Feeds</h2>
                <p className="text-xs text-slate-500">
                  Processed CCTV videos and frames stored in workspace
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('upload')}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  + Add camera footage
                </button>
                <button
                  type="button"
                  onClick={onResetAll}
                  className="text-xs font-medium text-slate-500 hover:text-red-600 whitespace-nowrap"
                >
                  Clear all data
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6">Camera ID</th>
                    <th className="py-2.5 px-4">Location</th>
                    <th className="py-2.5 px-4">Source File</th>
                    <th className="py-2.5 px-4">Engine</th>
                    <th className="py-2.5 px-4 text-right">Frames</th>
                    <th className="py-2.5 px-4 text-right">Detections</th>
                    <th className="py-2.5 px-4">Recorded</th>
                    <th className="py-2.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {cameras.map((cam) => (
                    <tr key={cam.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-6 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {cam.cameraId}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {cam.location || 'Unspecified'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-[180px] truncate">
                        {cam.filename}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                        {cam.engineUsed}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-700">
                        {cam.frameCount}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-right font-medium text-slate-900">
                        {cam.detectionCount}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {formatShortDate(cam.recordedStartIso)}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => onInspectCamera(cam.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                          >
                            <ScanSearch className="h-3.5 w-3.5" />
                            <span>Inspect</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteCamera(cam.id)}
                            aria-label={`Delete ${cam.cameraId}`}
                            className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Unattended Object Alerts */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Possible Unattended Object Alerts ({unattendedAlerts.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Objects remaining in approximately the same bounding-box location across multiple
                    frames. Always marked NEEDS HUMAN REVIEW.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAllPortable}
                    onChange={(e) => setIncludeAllPortable(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span>Include all non-person classes</span>
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Time threshold</span>
                  <select
                    value={unattendedThresholdSec}
                    onChange={(e) => setUnattendedThresholdSec(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  >
                    <option value={2}>&gt;= 2s</option>
                    <option value={4}>&gt;= 4s</option>
                    <option value={6}>&gt;= 6s</option>
                    <option value={10}>&gt;= 10s</option>
                    <option value={15}>&gt;= 15s</option>
                    <option value={30}>&gt;= 30s</option>
                    <option value={60}>&gt;= 60s</option>
                  </select>
                </div>
              </div>
            </div>

            {unattendedAlerts.length === 0 ? (
              <div className="px-6 py-6 text-xs text-slate-500">
                No stationary objects remained in the same location for at least{' '}
                <span className="font-mono">{unattendedThresholdSec}s</span> across multiple frames.
                {frames.length < 2 &&
                  ' Upload multi-frame video footage (at least 2 extracted frames) to evaluate stationary object duration.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {unattendedAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="flex items-center gap-1.5 shrink-0">
                        <img
                          src={alert.firstObservation.cropDataUrl}
                          alt={`First sighting of ${alert.label}`}
                          referrerPolicy="no-referrer"
                          className="h-16 w-16 rounded-md object-cover border border-slate-200 bg-slate-100"
                        />
                        <img
                          src={alert.latestObservation.cropDataUrl}
                          alt={`Latest sighting of ${alert.label}`}
                          referrerPolicy="no-referrer"
                          className="h-16 w-16 rounded-md object-cover border border-slate-200 bg-slate-100"
                        />
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-semibold text-amber-800">
                            {alert.statusLabel}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-900 capitalize">
                            {alert.label}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-700">{alert.cameraId}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{alert.location}</span>
                        </div>

                        <div className="text-xs font-mono tabular-nums text-slate-600">
                          First detected: {new Date(alert.firstDetectedIso).toLocaleTimeString()} (t+
                          {alert.firstVideoSec}s) · Last detected:{' '}
                          {new Date(alert.lastDetectedIso).toLocaleTimeString()} (t+
                          {alert.lastVideoSec}s) · Duration: {alert.dwellDurationSec}s
                        </div>

                        <div className="text-xs text-slate-600">
                          {alert.contextNote} Avg confidence{' '}
                          <span className="font-mono tabular-nums">
                            {Math.round(alert.avgConfidence * 100)}%
                          </span>
                          .
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onInspectFrame
                            ? onInspectFrame(alert.cameraFeedId, alert.latestObservation.frameId)
                            : onInspectCamera(alert.cameraFeedId)
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                      >
                        <ScanSearch className="h-3.5 w-3.5" />
                        <span>Inspect Evidence</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Class Summary & Recent Evidence Crops */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-slate-900">Detected Object Classes</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribution across all processed frames
              </p>

              {topClasses.length === 0 ? (
                <p className="mt-6 text-xs text-slate-500">
                  No objects exceeded the confidence threshold in the uploaded frames.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {topClasses.map(([label, count]) => {
                    const pct = Math.round((count / Math.max(1, detections.length)) * 100);
                    return (
                      <div key={label} className="py-2.5 flex items-center justify-between gap-4">
                        <span className="text-xs font-medium text-slate-800 capitalize">
                          {label}
                        </span>
                        <div className="flex items-center gap-3">
                          <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-700">
                            {count}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onNavigate('timeline')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Open Journey Timeline</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Recent Evidence Observations
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select any crop to run cross-camera visual similarity search
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {detections.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDownloadWorkspacePdf}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>Export PDF</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('search')}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                  >
                    Search all
                  </button>
                </div>
              </div>

              {detections.length === 0 ? (
                <div className="mt-6 py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  No detections recorded yet for the uploaded feeds. Try lowering the confidence
                  threshold during upload or checking camera framing.
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {detections.slice(0, 8).map((det) => (
                    <button
                      key={det.id}
                      type="button"
                      onClick={() => onSearchObservation(det.id)}
                      className="text-left group border border-slate-200 rounded-lg overflow-hidden bg-white hover:border-blue-600 transition-colors"
                    >
                      <div className="aspect-square bg-slate-100 overflow-hidden">
                        <img
                          src={det.cropDataUrl}
                          alt={`${det.label} crop from ${det.cameraId}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="p-2.5">
                        <div className="text-xs font-semibold text-slate-900 capitalize truncate">
                          {det.label}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums truncate">
                          {det.cameraId} · {Math.round(det.confidence * 100)}%
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500 truncate">
                          {det.colorProfile.dominantName}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
