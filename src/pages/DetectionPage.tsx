import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  ScanSearch,
  Search,
  Upload,
} from 'lucide-react';
import type {
  CameraFeed,
  DetectionObservation,
  ExtractedFrame,
  ObjectLineage,
} from '../types/tracker';
import { BoundingBoxCanvas } from '../components/BoundingBoxCanvas';
import { detectUnattendedObjects } from '../services/unattendedDetector';

interface DetectionPageProps {
  cameras: CameraFeed[];
  frames: ExtractedFrame[];
  detections: DetectionObservation[];
  lineages: ObjectLineage[];
  initialCameraFeedId?: string | null;
  initialFrameId?: string | null;
  onNavigateUpload: () => void;
  onSearchSimilar: (observationId: string) => void;
  onCreateLineage: (obs: DetectionObservation, title: string) => Promise<void>;
  onAddToLineage: (lineageId: string, observationId: string) => Promise<void>;
}

export const DetectionPage: React.FC<DetectionPageProps> = ({
  cameras,
  frames,
  detections,
  lineages,
  initialCameraFeedId,
  initialFrameId,
  onNavigateUpload,
  onSearchSimilar,
  onCreateLineage,
  onAddToLineage,
}) => {
  const [selectedCameraId, setSelectedCameraId] = useState<string>(
    initialCameraFeedId || cameras[0]?.id || ''
  );
  const [selectedFrameId, setSelectedFrameId] = useState<string>(initialFrameId || '');
  const [selectedDetId, setSelectedDetId] = useState<string | null>(null);
  const [minConfidence, setMinConfidence] = useState<number>(0.3);
  const [labelFilter, setLabelFilter] = useState<string>('all');
  const [newLineageTitle, setNewLineageTitle] = useState<string>('');
  const [targetLineageId, setTargetLineageId] = useState<string>(lineages[0]?.id || '');

  useEffect(() => {
    if (initialCameraFeedId && cameras.some((c) => c.id === initialCameraFeedId)) {
      setSelectedCameraId(initialCameraFeedId);
    } else if (!selectedCameraId && cameras[0]) {
      setSelectedCameraId(cameras[0].id);
    }
  }, [initialCameraFeedId, cameras, selectedCameraId]);

  const cameraFrames = useMemo(
    () =>
      frames
        .filter((f) => f.cameraFeedId === selectedCameraId)
        .sort((a, b) => a.frameIndex - b.frameIndex),
    [frames, selectedCameraId]
  );

  useEffect(() => {
    if (initialFrameId && cameraFrames.some((f) => f.id === initialFrameId)) {
      setSelectedFrameId(initialFrameId);
      return;
    }
    if (cameraFrames.length > 0 && !cameraFrames.some((f) => f.id === selectedFrameId)) {
      setSelectedFrameId(cameraFrames[0].id);
    }
  }, [cameraFrames, initialFrameId, selectedFrameId]);

  const activeFrame =
    cameraFrames.find((f) => f.id === selectedFrameId) || cameraFrames[0] || null;
  const activeFrameIdx = activeFrame
    ? cameraFrames.findIndex((f) => f.id === activeFrame.id)
    : -1;

  const frameDetections = useMemo(() => {
    if (!activeFrame) return [];
    return detections.filter((d) => d.frameId === activeFrame.id);
  }, [detections, activeFrame]);

  const visibleDetections = useMemo(() => {
    return frameDetections.filter((d) => {
      if (d.confidence < minConfidence) return false;
      if (labelFilter !== 'all' && d.label.toLowerCase() !== labelFilter.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [frameDetections, minConfidence, labelFilter]);

  const availableLabels = useMemo(() => {
    const set = new Set(
      detections.filter((d) => d.cameraFeedId === selectedCameraId).map((d) => d.label)
    );
    return Array.from(set).sort();
  }, [detections, selectedCameraId]);

  const cameraUnattendedAlerts = useMemo(
    () =>
      detectUnattendedObjects(
        detections.filter((d) => d.cameraFeedId === selectedCameraId),
        6
      ),
    [detections, selectedCameraId]
  );

  const selectedDetection =
    visibleDetections.find((d) => d.id === selectedDetId) || visibleDetections[0] || null;

  useEffect(() => {
    if (selectedDetection) {
      setNewLineageTitle(
        `${selectedDetection.colorProfile.dominantName} ${selectedDetection.label}`
      );
    }
  }, [selectedDetection?.id]);

  if (cameras.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <ScanSearch className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No extracted frames available
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
          Upload CCTV footage first to extract frames and inspect real YOLO bounding boxes and
          confidence scores.
        </p>
        <button
          type="button"
          onClick={onNavigateUpload}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Go to CCTV Upload</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Camera Feed
            </label>
            <select
              value={selectedCameraId}
              onChange={(e) => {
                setSelectedCameraId(e.target.value);
                setSelectedDetId(null);
                setLabelFilter('all');
              }}
              className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.cameraId} — {cam.location} ({cam.detectionCount} detections)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              Object Class
            </label>
            <select
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Classes</option>
              {availableLabels.map((lbl) => (
                <option key={lbl} value={lbl}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-[160px]">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1">
              <span>Min Confidence</span>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(minConfidence * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.2}
              max={0.9}
              step={0.05}
              value={minConfidence}
              onChange={(e) => setMinConfidence(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={activeFrameIdx <= 0}
            onClick={() => {
              if (activeFrameIdx > 0) setSelectedFrameId(cameraFrames[activeFrameIdx - 1].id);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Prev</span>
          </button>
          <span className="px-2 text-xs font-mono tabular-nums text-slate-700">
            Frame {activeFrameIdx + 1} / {cameraFrames.length}
          </span>
          <button
            type="button"
            disabled={activeFrameIdx < 0 || activeFrameIdx >= cameraFrames.length - 1}
            onClick={() => {
              if (activeFrameIdx < cameraFrames.length - 1) {
                setSelectedFrameId(cameraFrames[activeFrameIdx + 1].id);
              }
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {cameraUnattendedAlerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              <strong>NEEDS HUMAN REVIEW:</strong> {cameraUnattendedAlerts.length} stationary{' '}
              {cameraUnattendedAlerts.map((a) => `${a.label} (${a.dwellDurationSec}s)`).join(', ')}{' '}
              detected in this camera feed.
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const first = cameraUnattendedAlerts[0];
              setSelectedFrameId(first.latestObservation.frameId);
              setSelectedDetId(first.latestObservation.id);
            }}
            className="font-medium text-amber-900 underline hover:text-amber-700 whitespace-nowrap"
          >
            Jump to stationary object
          </button>
        </div>
      )}

      {/* Main Viewport Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {activeFrame ? (
            <>
              <BoundingBoxCanvas
                frame={activeFrame}
                detections={frameDetections}
                selectedDetectionId={selectedDetection?.id || null}
                onSelectDetection={(det) => setSelectedDetId(det.id)}
                minConfidence={minConfidence}
                highlightLabel={labelFilter}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
                <div className="font-mono tabular-nums">
                  {activeFrame.cameraId} · t+{activeFrame.timestampSec}s ·{' '}
                  {new Date(activeFrame.timestampIso).toLocaleTimeString()}
                </div>
                <div className="font-mono tabular-nums">
                  {visibleDetections.length} object(s) shown · {activeFrame.width}×
                  {activeFrame.height}px
                </div>
              </div>

              {/* Frame Filmstrip */}
              {cameraFrames.length > 1 && (
                <div className="bg-white border border-slate-200 rounded-xl p-3">
                  <div className="text-xs font-medium text-slate-700 mb-2">
                    Extracted Frame Sequence
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {cameraFrames.map((fr) => {
                      const count = detections.filter(
                        (d) => d.frameId === fr.id && d.confidence >= minConfidence
                      ).length;
                      const isCurrent = fr.id === activeFrame.id;
                      return (
                        <button
                          key={fr.id}
                          type="button"
                          onClick={() => {
                            setSelectedFrameId(fr.id);
                            setSelectedDetId(null);
                          }}
                          className={`shrink-0 w-28 text-left rounded-lg border overflow-hidden transition-colors ${
                            isCurrent
                              ? 'border-blue-600 ring-1 ring-blue-600'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="aspect-video bg-slate-900">
                            <img
                              src={fr.imageDataUrl}
                              alt={`Frame ${fr.frameIndex + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="px-2 py-1 text-[11px] font-mono tabular-nums text-slate-700 flex justify-between">
                            <span>{fr.timestampSec}s</span>
                            <span className="text-slate-500">{count}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              No extracted frames for this camera feed.
            </div>
          )}
        </div>

        {/* Right: Detections & Inspector */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Frame Detections ({visibleDetections.length})
              </h2>
            </div>

            {visibleDetections.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 text-center">
                No detections in this frame match the active filters.
              </div>
            ) : (
              <div className="divide-y divide-slate-200 max-h-72 overflow-y-auto">
                {visibleDetections.map((det) => {
                  const active = selectedDetection?.id === det.id;
                  return (
                    <button
                      key={det.id}
                      type="button"
                      onClick={() => setSelectedDetId(det.id)}
                      className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors ${
                        active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <img
                        src={det.cropDataUrl}
                        alt={det.label}
                        referrerPolicy="no-referrer"
                        className="h-11 w-11 rounded-md object-cover border border-slate-200 shrink-0 bg-slate-100"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 capitalize truncate">
                            {det.label}
                          </span>
                          <span className="text-xs font-mono tabular-nums font-semibold text-blue-700">
                            {Math.round(det.confidence * 100)}%
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                          {det.observationCode} · {det.colorProfile.dominantName}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedDetection && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <div className="flex items-start gap-3">
                <img
                  src={selectedDetection.cropDataUrl}
                  alt={selectedDetection.label}
                  referrerPolicy="no-referrer"
                  className="h-20 w-20 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                />
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-semibold text-slate-900 capitalize">
                    {selectedDetection.label}
                  </div>
                  <div className="text-xs font-mono text-slate-500">
                    {selectedDetection.observationCode}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-700 pt-0.5">
                    <span
                      className="inline-block h-3 w-3 rounded-xs border border-slate-300"
                      style={{ backgroundColor: selectedDetection.colorProfile.dominantHex }}
                    />
                    <span>{selectedDetection.colorProfile.dominantName}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(selectedDetection.confidence * 100)}% conf
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs py-2.5 border-y border-slate-200 font-mono tabular-nums">
                <div>
                  <span className="text-slate-500 block font-sans">Bounding Box</span>
                  <span className="text-slate-800">
                    [{selectedDetection.bbox.xmin}, {selectedDetection.bbox.ymin},{' '}
                    {selectedDetection.bbox.xmax}, {selectedDetection.bbox.ymax}]
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Aspect Ratio</span>
                  <span className="text-slate-800">{selectedDetection.aspectRatio}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSearchSimilar(selectedDetection.id)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Search className="h-3.5 w-3.5" />
                <span>Find Possible Matches Across Cameras</span>
              </button>

              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <GitBranch className="h-3.5 w-3.5 text-slate-500" />
                  <span>Trace in Journey Timeline</span>
                </div>

                {lineages.length > 0 && (
                  <div className="flex gap-2">
                    <select
                      value={targetLineageId || lineages[0]?.id || ''}
                      onChange={(e) => setTargetLineageId(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {lineages.map((lin) => (
                        <option key={lin.id} value={lin.id}>
                          {lin.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const lid = targetLineageId || lineages[0]?.id;
                        if (lid) onAddToLineage(lid, selectedDetection.id);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                    >
                      Add
                    </button>
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newLineageTitle}
                    onChange={(e) => setNewLineageTitle(e.target.value)}
                    placeholder="New lineage label..."
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (newLineageTitle.trim()) {
                        onCreateLineage(selectedDetection, newLineageTitle.trim());
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    New Lineage
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
