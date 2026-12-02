import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  DetectionObservation,
  ObjectLineage,
  VisualMatchCandidate,
} from '../types/tracker';
import { rankVisualMatchesForObservation } from '../services/visualMatcher';
import {
  buildLineagePdfReportInput,
  generateEvidencePdfReport,
} from '../services/pdfReportGenerator';

interface TimelinePageProps {
  detections: DetectionObservation[];
  lineages: ObjectLineage[];
  onInspectFrame: (cameraFeedId: string, frameId: string) => void;
  onAddToLineage: (lineageId: string, observationId: string) => Promise<void>;
  onRemoveFromLineage: (lineageId: string, observationId: string) => Promise<void>;
  onDeleteLineage: (lineageId: string) => Promise<void>;
  onGoToSearch: () => void;
}

function formatDelta(prevIso: string | null, currIso: string): string {
  if (!prevIso) return 'First sighting';
  const diffSec = Math.round(
    (new Date(currIso).getTime() - new Date(prevIso).getTime()) / 1000
  );
  if (diffSec < 60) return `+${diffSec}s later`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `+${mins}m ${secs}s later`;
}

export const TimelinePage: React.FC<TimelinePageProps> = ({
  detections,
  lineages,
  onInspectFrame,
  onAddToLineage,
  onRemoveFromLineage,
  onDeleteLineage,
  onGoToSearch,
}) => {
  const [selectedLineageId, setSelectedLineageId] = useState<string>(lineages[0]?.id || '');
  const [showPossibleCandidates, setShowPossibleCandidates] = useState<boolean>(true);

  const activeLineage =
    lineages.find((l) => l.id === selectedLineageId) || lineages[0] || null;

  const timelineObservations = useMemo(() => {
    if (!activeLineage) return [];
    const idSet = new Set(activeLineage.observationIds);
    return detections
      .filter((d) => idSet.has(d.id))
      .sort(
        (a, b) =>
          new Date(a.timestampIso).getTime() - new Date(b.timestampIso).getTime()
      );
  }, [activeLineage, detections]);

  const possibleCrossCameraMatches: VisualMatchCandidate[] = useMemo(() => {
    if (!activeLineage || timelineObservations.length === 0) return [];
    const anchor = timelineObservations[0];
    const inLineage = new Set(activeLineage.observationIds);
    return rankVisualMatchesForObservation(anchor, detections, 0.55).filter(
      (m) => !inLineage.has(m.observation.id)
    );
  }, [activeLineage, timelineObservations, detections]);

  const handleExportJson = () => {
    if (!activeLineage) return;
    const payload = {
      lineage: activeLineage,
      exportedAt: new Date().toISOString(),
      observations: timelineObservations.map((o) => ({
        observationCode: o.observationCode,
        cameraId: o.cameraId,
        location: o.location,
        timestampIso: o.timestampIso,
        timestampSec: o.timestampSec,
        label: o.label,
        confidence: o.confidence,
        dominantColor: o.colorProfile.dominantName,
        bbox: o.bbox,
        verifiedStatus: o.verifiedStatus,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeLineage.title.toLowerCase().replace(/\s+/g, '-')}-timeline.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (!activeLineage) return;
    const headers = [
      'ObservationCode',
      'CameraID',
      'Location',
      'TimestampISO',
      'VideoTimeSec',
      'ObjectClass',
      'Confidence',
      'DominantColor',
      'Status',
    ];
    const rows = timelineObservations.map((o) => [
      o.observationCode,
      o.cameraId,
      `"${o.location.replace(/"/g, '""')}"`,
      o.timestampIso,
      o.timestampSec,
      o.label,
      o.confidence,
      o.colorProfile.dominantName,
      o.verifiedStatus,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeLineage.title.toLowerCase().replace(/\s+/g, '-')}-timeline.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!activeLineage) return;
    const reportInput = buildLineagePdfReportInput(
      activeLineage,
      timelineObservations,
      possibleCrossCameraMatches
    );
    generateEvidencePdfReport(reportInput);
  };

  if (lineages.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Clock className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No object lineages traced yet
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
          Select any detected backpack or object in Object Detection or Object Search and link its
          verified sightings to build an evidence-backed chronological timeline.
        </p>
        <button
          type="button"
          onClick={onGoToSearch}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          <span>Search Detected Objects</span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
      {/* Left Sidebar: Tracked Lineages */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden h-fit">
        <div className="px-4 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Tracked Lineages</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lineages.length} evidence timeline(s)
          </p>
        </div>

        <div className="divide-y divide-slate-200">
          {lineages.map((lin) => {
            const active = activeLineage?.id === lin.id;
            return (
              <div
                key={lin.id}
                className={`flex items-center justify-between px-4 py-3 transition-colors ${
                  active ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedLineageId(lin.id)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="text-xs font-semibold text-slate-900 truncate">
                    {lin.title}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                    {lin.primaryClass} · {lin.observationIds.length} sighting(s)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteLineage(lin.id)}
                  aria-label={`Delete ${lin.title}`}
                  className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Chronological Timeline */}
      <div className="lg:col-span-3 space-y-6">
        {activeLineage && (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeLineage.title}
                </h2>
                <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                  {timelineObservations.length} verified observation(s) ·{' '}
                  {new Set(timelineObservations.map((o) => o.cameraId)).size} camera(s)
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Download PDF Report</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export JSON</span>
                </button>
              </div>
            </div>

            {/* Chronological Observations */}
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-sm font-semibold text-slate-900 mb-5">
                Chronological Path Observations
              </h3>

              {timelineObservations.length === 0 ? (
                <p className="text-xs text-slate-500">No observations in this lineage.</p>
              ) : (
                <div className="relative pl-6 border-l border-slate-200 space-y-6">
                  {timelineObservations.map((obs, idx) => {
                    const prevIso = idx > 0 ? timelineObservations[idx - 1].timestampIso : null;
                    return (
                      <div key={obs.id} className="relative">
                        <div className="absolute -left-[29px] top-2 h-2.5 w-2.5 rounded-full bg-blue-600 ring-4 ring-white" />

                        <div className="border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row gap-4 justify-between">
                          <div className="flex items-start gap-4">
                            <img
                              src={obs.cropDataUrl}
                              alt={`${obs.label} evidence crop`}
                              referrerPolicy="no-referrer"
                              className="h-20 w-20 rounded-md object-cover border border-slate-200 bg-slate-100 shrink-0"
                            />
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-slate-900">
                                  {obs.cameraId}
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="text-slate-700">{obs.location}</span>
                                <span className="text-slate-400">·</span>
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Verified evidence</span>
                                </span>
                              </div>

                              <div className="text-xs font-mono tabular-nums text-slate-600">
                                {new Date(obs.timestampIso).toLocaleString()} (t+{obs.timestampSec}s) ·{' '}
                                <span className="text-blue-700">
                                  {formatDelta(prevIso, obs.timestampIso)}
                                </span>
                              </div>

                              <div className="text-xs text-slate-600 capitalize">
                                {obs.label} · {obs.colorProfile.dominantName} ·{' '}
                                <span className="font-mono tabular-nums">
                                  {Math.round(obs.confidence * 100)}% conf · {obs.observationCode}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onInspectFrame(obs.cameraFeedId, obs.frameId)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                            >
                              <span>Inspect Frame</span>
                              <ExternalLink className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveFromLineage(activeLineage.id, obs.id)}
                              className="text-xs text-slate-500 hover:text-red-600 whitespace-nowrap"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Possible Unverified Cross-Camera Matches */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Possible Unverified Matches ({possibleCrossCameraMatches.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Visually similar sightings not yet confirmed as the same object
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPossibleCandidates((v) => !v)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  {showPossibleCandidates ? 'Hide' : 'Show'}
                </button>
              </div>

              {showPossibleCandidates && (
                <div className="divide-y divide-slate-200">
                  {possibleCrossCameraMatches.length === 0 ? (
                    <div className="p-6 text-xs text-slate-500 text-center">
                      No additional unverified visual candidates above 55% similarity.
                    </div>
                  ) : (
                    possibleCrossCameraMatches.slice(0, 6).map((cand) => {
                      const obs = cand.observation;
                      return (
                        <div
                          key={obs.id}
                          className="p-4 flex flex-wrap items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3">
                            <img
                              src={obs.cropDataUrl}
                              alt={obs.label}
                              referrerPolicy="no-referrer"
                              className="h-14 w-14 rounded-md object-cover border border-slate-200 bg-slate-100"
                            />
                            <div>
                              <div className="text-xs font-semibold text-slate-900">
                                {obs.cameraId} · {obs.location} ·{' '}
                                <span className="text-amber-700 font-medium">
                                  Possible match ({Math.round(cand.similarityScore * 100)}% similarity)
                                </span>
                              </div>
                              <div className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
                                {new Date(obs.timestampIso).toLocaleString()} · {obs.label} ·{' '}
                                {obs.colorProfile.dominantName}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectFrame(obs.cameraFeedId, obs.frameId)}
                              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddToLineage(activeLineage.id, obs.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Verify &amp; Link</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
