import type {
  CameraFeed,
  DetectionObservation,
  ExtractedFrame,
  ObjectLineage,
  TrackerStoreState,
  VerificationStatus,
} from '../types/tracker';

export async function fetchStoreState(): Promise<TrackerStoreState> {
  const res = await fetch('/api/state');
  if (!res.ok) {
    throw new Error(`Failed to fetch tracker state (${res.status})`);
  }
  return (await res.json()) as TrackerStoreState;
}

export async function ingestCameraResult(payload: {
  camera: CameraFeed;
  frames: ExtractedFrame[];
  detections: DetectionObservation[];
}): Promise<void> {
  const res = await fetch('/api/cameras/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save camera feed' }));
    throw new Error(err.error || `Ingest failed (${res.status})`);
  }
}

export async function deleteCameraFeed(id: string): Promise<void> {
  const res = await fetch(`/api/cameras/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete camera feed');
}

export async function updateDetectionObservation(
  id: string,
  updates: Partial<{
    verifiedStatus: VerificationStatus;
    lineageId: string;
    notes: string;
  }>
): Promise<DetectionObservation> {
  const res = await fetch(`/api/detections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update observation');
  return (await res.json()) as DetectionObservation;
}

export async function createObjectLineage(payload: {
  title: string;
  primaryClass: string;
  observationIds: string[];
  notes?: string;
}): Promise<ObjectLineage> {
  const res = await fetch('/api/lineages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to create object lineage');
  return (await res.json()) as ObjectLineage;
}

export async function updateObjectLineage(
  id: string,
  updates: {
    title?: string;
    notes?: string;
    addObservationId?: string;
    removeObservationId?: string;
  }
): Promise<ObjectLineage> {
  const res = await fetch(`/api/lineages/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to update lineage');
  return (await res.json()) as ObjectLineage;
}

export async function deleteObjectLineage(id: string): Promise<void> {
  const res = await fetch(`/api/lineages/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete lineage');
}

export async function resetAllData(): Promise<void> {
  const res = await fetch('/api/reset', { method: 'POST' });
  if (!res.ok) throw new Error('Failed to reset data');
}

export async function checkPythonBackendHealth(pythonUrl: string): Promise<{
  reachable: boolean;
  model?: string;
  opencvVersion?: string;
  error?: string;
}> {
  const cleanUrl = pythonUrl.replace(/\/+$/, '');
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${cleanUrl}/health`, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      return { reachable: false, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      status?: string;
      yolo_model?: string;
      opencv_version?: string;
    };
    return {
      reachable: true,
      model: data.yolo_model || 'YOLOv8',
      opencvVersion: data.opencv_version || 'OpenCV',
    };
  } catch (err) {
    return {
      reachable: false,
      error: err instanceof Error ? err.message : 'Connection failed',
    };
  }
}

export async function processMediaWithPythonBackend(params: {
  pythonUrl: string;
  file: File;
  cameraId: string;
  location: string;
  recordedStartIso: string;
  frameIntervalSec: number;
  maxFrames: number;
  confidenceThreshold: number;
  targetClasses: string[];
}): Promise<{
  camera: CameraFeed;
  frames: ExtractedFrame[];
  detections: DetectionObservation[];
}> {
  const cleanUrl = params.pythonUrl.replace(/\/+$/, '');
  const form = new FormData();
  form.append('file', params.file);
  form.append('camera_id', params.cameraId);
  form.append('location', params.location);
  form.append('recorded_start_iso', params.recordedStartIso);
  form.append('frame_interval_sec', String(params.frameIntervalSec));
  form.append('max_frames', String(params.maxFrames));
  form.append('confidence_threshold', String(params.confidenceThreshold));
  form.append('target_classes', params.targetClasses.join(','));

  const res = await fetch(`${cleanUrl}/api/detect-video`, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Python backend error (${res.status}): ${errText || 'Detection failed'}`);
  }

  return (await res.json()) as {
    camera: CameraFeed;
    frames: ExtractedFrame[];
    detections: DetectionObservation[];
  };
}
