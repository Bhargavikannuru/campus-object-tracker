import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ImagePlus,
  Search,
  Upload,
  X,
} from 'lucide-react';
import type {
  CameraFeed,
  ColorProfile,
  DetectionObservation,
  ObjectLineage,
  VisualMatchCandidate,
} from '../types/tracker';
import { extractColorProfileFromImageFile } from '../services/colorFeatures';
import {
  rankVisualMatchesForImageQuery,
  rankVisualMatchesForObservation,
} from '../services/visualMatcher';
import {
  executeSmartSearch,
  parseSmartSearchQuery,
} from '../services/smartQueryParser';

interface SearchPageProps {
  cameras: CameraFeed[];
  detections: DetectionObservation[];
  lineages: ObjectLineage[];
  initialQueryObservationId?: string | null;
  onNavigateUpload: () => void;
  onInspectFrame: (cameraFeedId: string, frameId: string) => void;
  onCreateLineageFromPair: (
    primaryObs: DetectionObservation,
    matchedObs: DetectionObservation,
    title: string
  ) => Promise<void>;
  onAddToLineage: (lineageId: string, observationId: string) => Promise<void>;
  onDismissObservation: (observationId: string) => Promise<void>;
}

export const SearchPage: React.FC<SearchPageProps> = ({
  cameras,
  detections,
  lineages,
  initialQueryObservationId,
  onNavigateUpload,
  onInspectFrame,
  onCreateLineageFromPair,
  onAddToLineage,
  onDismissObservation,
}) => {
  const queryFileRef = useRef<HTMLInputElement | null>(null);
  const [searchMode, setSearchMode] = useState<'smart' | 'attribute' | 'visual'>(
    initialQueryObservationId ? 'visual' : 'smart'
  );
  const [smartQueryText, setSmartQueryText] = useState('');
  const [textQuery, setTextQuery] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [cameraFilter, setCameraFilter] = useState('all');
  const [minConfidence, setMinConfidence] = useState(0.3);

  const [queryObsId, setQueryObsId] = useState<string>(initialQueryObservationId || '');
  const [uploadedQuery, setUploadedQuery] = useState<{
    previewDataUrl: string;
    colorProfile: ColorProfile;
    aspectRatio: number;
    filename: string;
  } | null>(null);
  const [minSimilarity, setMinSimilarity] = useState(0.5);
  const [visualClassScope, setVisualClassScope] = useState('all');

  useEffect(() => {
    if (initialQueryObservationId) {
      setSearchMode('visual');
      setQueryObsId(initialQueryObservationId);
      setUploadedQuery(null);
    }
  }, [initialQueryObservationId]);

  const distinctClasses = useMemo(() => {
    const s = new Set(detections.map((d) => d.label));
    return Array.from(s).sort();
  }, [detections]);

  const distinctCameraIds = useMemo(() => {
    const s = new Set(cameras.map((c) => c.cameraId));
    return Array.from(s).sort();
  }, [cameras]);

  const parsedSmartQuery = useMemo(
    () => parseSmartSearchQuery(smartQueryText, distinctClasses, distinctCameraIds),
    [smartQueryText, distinctClasses, distinctCameraIds]
  );

  const smartResults = useMemo(
    () => executeSmartSearch(detections, parsedSmartQuery),
    [detections, parsedSmartQuery]
  );

  const attributeResults = useMemo(() => {
    const q = textQuery.trim().toLowerCase();
    return detections.filter((d) => {
      if (d.verifiedStatus === 'dismissed') return false;
      if (d.confidence < minConfidence) return false;
      if (classFilter !== 'all' && d.label.toLowerCase() !== classFilter.toLowerCase()) {
        return false;
      }
      if (cameraFilter !== 'all' && d.cameraId !== cameraFilter) return false;
      if (!q) return true;
      return (
        d.observationCode.toLowerCase().includes(q) ||
        d.label.toLowerCase().includes(q) ||
        d.cameraId.toLowerCase().includes(q) ||
        d.location.toLowerCase().includes(q) ||
        d.colorProfile.dominantName.toLowerCase().includes(q)
      );
    });
  }, [detections, textQuery, classFilter, cameraFilter, minConfidence]);

  const selectedQueryObservation = useMemo(
    () => detections.find((d) => d.id === queryObsId) || null,
    [detections, queryObsId]
  );

  const visualMatches: VisualMatchCandidate[] = useMemo(() => {
    if (uploadedQuery) {
      return rankVisualMatchesForImageQuery(
        uploadedQuery.colorProfile,
        uploadedQuery.aspectRatio,
        visualClassScope,
        detections,
        minSimilarity
      );
    }
    if (selectedQueryObservation) {
      return rankVisualMatchesForObservation(
        selectedQueryObservation,
        detections,
        minSimilarity
      );
    }
    return [];
  }, [
    uploadedQuery,
    selectedQueryObservation,
    detections,
    minSimilarity,
    visualClassScope,
  ]);

  const handleUploadQueryImage = async (file: File) => {
    const res = await extractColorProfileFromImageFile(file);
    setUploadedQuery({
      ...res,
      filename: file.name,
    });
    setQueryObsId('');
    setSearchMode('visual');
  };

  if (detections.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Search className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-base font-semibold text-slate-900">
          No object observations to search
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
          Process CCTV footage on the Upload page to build a searchable index of detected objects
          and visual appearance crops.
        </p>
        <button
          type="button"
          onClick={onNavigateUpload}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Upload CCTV Videos</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Mode Switch & Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSearchMode('smart')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                searchMode === 'smart'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Smart Search
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('attribute')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                searchMode === 'attribute'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Filter &amp; Attribute Search
            </button>
            <button
              type="button"
              onClick={() => setSearchMode('visual')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                searchMode === 'visual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Visual Similarity Search
            </button>
          </div>

          <div className="flex items-center gap-3">
            <input
              ref={queryFileRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUploadQueryImage(file);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => queryFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Upload Query Image</span>
            </button>
          </div>
        </div>

        {searchMode === 'smart' ? (
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={smartQueryText}
                  onChange={(e) => setSmartQueryText(e.target.value)}
                  placeholder='Ask in plain language, e.g. "Find backpacks near the library" or "Blue bags above 60%"'
                  className="w-full pl-10 pr-8 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {smartQueryText && (
                  <button
                    type="button"
                    onClick={() => setSmartQueryText('')}
                    aria-label="Clear query"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500">Examples:</span>
              {[
                'Find backpacks near the library',
                'Bags at main gate',
                'Laptops above 60%',
                'All backpacks today',
              ].map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setSmartQueryText(example)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                >
                  {example}
                </button>
              ))}
            </div>

            {smartQueryText.trim() && (
              <div className="text-xs text-slate-600 font-mono">
                {parsedSmartQuery.explanationParts.length > 0
                  ? `Parsed filters: ${parsedSmartQuery.explanationParts.join(' · ')}`
                  : 'Matching against observation IDs, class labels, locations, and colors.'}
              </div>
            )}
          </div>
        ) : searchMode === 'attribute' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={textQuery}
                onChange={(e) => setTextQuery(e.target.value)}
                placeholder="Search ID, class, color, location..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Classes ({detections.length})</option>
              {distinctClasses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Cameras ({cameras.length})</option>
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.cameraId}>
                  {cam.cameraId} — {cam.location}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-3 px-2">
              <span className="text-xs text-slate-600 whitespace-nowrap">
                Min Conf: <span className="font-mono tabular-nums">{Math.round(minConfidence * 100)}%</span>
              </span>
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
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-200 items-center">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Reference Observation
              </label>
              <select
                value={queryObsId}
                onChange={(e) => {
                  setQueryObsId(e.target.value);
                  setUploadedQuery(null);
                }}
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              >
                <option value="">Select a detected observation...</option>
                {detections.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.observationCode} · {d.label} · {d.colorProfile.dominantName} ({d.cameraId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Class Filter (for uploaded query)
              </label>
              <select
                value={visualClassScope}
                onChange={(e) => setVisualClassScope(e.target.value)}
                disabled={!uploadedQuery}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg disabled:bg-slate-50 disabled:text-slate-400"
              >
                <option value="all">All Classes</option>
                {distinctClasses.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 mb-1">
                <span>Minimum Similarity</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {Math.round(minSimilarity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.3}
                max={0.95}
                step={0.05}
                value={minSimilarity}
                onChange={(e) => setMinSimilarity(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>
          </div>
        )}
      </div>

      {/* Results Area */}
      {searchMode === 'smart' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {smartQueryText.trim()
                ? `Matching Evidence (${smartResults.length})`
                : 'Smart Object Search'}
            </h2>
          </div>

          {!smartQueryText.trim() ? (
            <div className="p-8 text-center text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
              Enter a natural-language query above to search stored YOLO observations by object
              class, color, camera ID, location, confidence, or timestamp. Only real stored
              observations are returned.
            </div>
          ) : smartResults.length === 0 ? (
            <div className="p-8 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900">
                No matching evidence exists
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                No stored observations matched &ldquo;{smartQueryText.trim()}&rdquo;
                {parsedSmartQuery.explanationParts.length > 0
                  ? ` (${parsedSmartQuery.explanationParts.join(', ')})`
                  : ''}
                . Try broadening your location, color, or confidence terms.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
              {smartResults.map((det) => (
                <div
                  key={det.id}
                  className="border border-slate-200 rounded-lg overflow-hidden bg-white flex flex-col"
                >
                  <div className="flex gap-3 p-3.5">
                    <img
                      src={det.cropDataUrl}
                      alt={det.label}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 rounded-md object-cover border border-slate-200 bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 capitalize truncate">
                          {det.label}
                        </span>
                        <span className="text-xs font-mono tabular-nums font-medium text-blue-700">
                          {Math.round(det.confidence * 100)}%
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-500 truncate">
                        {det.observationCode}
                      </div>
                      <div className="text-xs text-slate-600 truncate">
                        {det.cameraId} · {det.location}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {new Date(det.timestampIso).toLocaleString()} ·{' '}
                        {det.colorProfile.dominantName}
                      </div>
                    </div>
                  </div>
                  <div className="mt-auto px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQueryObsId(det.id);
                        setUploadedQuery(null);
                        setSearchMode('visual');
                      }}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      Find similar
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectFrame(det.cameraFeedId, det.frameId)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Inspect frame
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : searchMode === 'attribute' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Matching Observations ({attributeResults.length})
            </h2>
          </div>

          {attributeResults.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No detected objects match your search criteria.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
              {attributeResults.map((det) => (
                <div
                  key={det.id}
                  className="border border-slate-200 rounded-lg overflow-hidden bg-white flex flex-col"
                >
                  <div className="flex gap-3 p-3.5">
                    <img
                      src={det.cropDataUrl}
                      alt={det.label}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 rounded-md object-cover border border-slate-200 bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 capitalize truncate">
                          {det.label}
                        </span>
                        <span className="text-xs font-mono tabular-nums font-medium text-blue-700">
                          {Math.round(det.confidence * 100)}%
                        </span>
                      </div>
                      <div className="text-xs font-mono text-slate-500 truncate">
                        {det.observationCode}
                      </div>
                      <div className="text-xs text-slate-600 truncate">
                        {det.cameraId} · {det.location}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {new Date(det.timestampIso).toLocaleTimeString()} ·{' '}
                        {det.colorProfile.dominantName}
                      </div>
                    </div>
                  </div>
                  <div className="mt-auto px-3.5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setQueryObsId(det.id);
                        setUploadedQuery(null);
                        setSearchMode('visual');
                      }}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      Find similar
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectFrame(det.cameraFeedId, det.frameId)}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Inspect frame
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Active Query Banner */}
          {(selectedQueryObservation || uploadedQuery) && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <img
                  src={
                    uploadedQuery
                      ? uploadedQuery.previewDataUrl
                      : selectedQueryObservation?.cropDataUrl
                  }
                  alt="Visual search query"
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-lg object-cover border border-slate-200 bg-slate-100"
                />
                <div>
                  <div className="text-xs font-medium text-slate-500">Active Visual Query</div>
                  <div className="text-sm font-semibold text-slate-900 capitalize">
                    {uploadedQuery
                      ? uploadedQuery.filename
                      : `${selectedQueryObservation?.label} (${selectedQueryObservation?.observationCode})`}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                    {uploadedQuery
                      ? `Dominant color: ${uploadedQuery.colorProfile.dominantName} · Aspect ${uploadedQuery.aspectRatio}`
                      : `${selectedQueryObservation?.cameraId} · ${selectedQueryObservation?.colorProfile.dominantName} · ${new Date(
                          selectedQueryObservation!.timestampIso
                        ).toLocaleTimeString()}`}
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 max-w-md text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Cross-camera results are ranked by HSV color and shape similarity and marked as{' '}
                  <strong>Possible match</strong> until manually verified by an operator.
                </span>
              </div>
            </div>
          )}

          {/* Visual Match Candidates */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Candidate Visual Matches ({visualMatches.length})
              </h2>
            </div>

            {!selectedQueryObservation && !uploadedQuery ? (
              <div className="p-8 text-center text-xs text-slate-500">
                Select a detected observation above or upload a reference image to compare visual
                similarity across cameras.
              </div>
            ) : visualMatches.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No observations exceeded {Math.round(minSimilarity * 100)}% visual similarity. Try
                lowering the similarity threshold.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {visualMatches.map((match) => {
                  const obs = match.observation;
                  const existingLineage = obs.lineageId
                    ? lineages.find((l) => l.id === obs.lineageId)
                    : undefined;
                  return (
                    <div
                      key={obs.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <img
                          src={obs.cropDataUrl}
                          alt={obs.label}
                          referrerPolicy="no-referrer"
                          className="h-20 w-20 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-900 capitalize">
                              {obs.label}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-slate-600">{obs.observationCode}</span>
                            <span className="text-slate-400">·</span>
                            {match.matchStatus === 'confirmed-lineage' ? (
                              <span className="font-medium text-emerald-700">
                                Confirmed in lineage ({existingLineage?.title || 'Verified'})
                              </span>
                            ) : match.crossCamera ? (
                              <span className="font-medium text-amber-700">
                                Possible cross-camera match · Unverified
                              </span>
                            ) : (
                              <span className="font-medium text-slate-600">
                                Possible same-camera match · Unverified
                              </span>
                            )}
                          </div>

                          <div className="text-xs text-slate-600">
                            {obs.cameraId} ({obs.location}) ·{' '}
                            <span className="font-mono tabular-nums">
                              {new Date(obs.timestampIso).toLocaleString()}
                            </span>
                          </div>

                          <div className="text-xs font-mono tabular-nums text-slate-500">
                            Visual similarity {Math.round(match.similarityScore * 100)}% · Color{' '}
                            {Math.round(match.colorSimilarity * 100)}% ({obs.colorProfile.dominantName})
                            · Shape {Math.round(match.shapeSimilarity * 100)}%
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspectFrame(obs.cameraFeedId, obs.frameId)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
                        >
                          View Frame
                        </button>

                        {selectedQueryObservation && match.matchStatus !== 'confirmed-lineage' && (
                          <button
                            type="button"
                            onClick={() => {
                              if (selectedQueryObservation.lineageId) {
                                onAddToLineage(selectedQueryObservation.lineageId, obs.id);
                              } else {
                                onCreateLineageFromPair(
                                  selectedQueryObservation,
                                  obs,
                                  `${selectedQueryObservation.colorProfile.dominantName} ${selectedQueryObservation.label}`
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Confirm Match</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onDismissObservation(obs.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Dismiss</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
