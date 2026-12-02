export type EngineMode = 'browser-yolo' | 'python-backend';

export type VerificationStatus = 'unverified' | 'confirmed' | 'dismissed';

export interface BoundingBox {
  xmin: number; // pixel x1
  ymin: number; // pixel y1
  xmax: number; // pixel x2
  ymax: number; // pixel y2
  normX: number; // 0..1 left
  normY: number; // 0..1 top
  normW: number; // 0..1 width
  normH: number; // 0..1 height
}

export interface ColorProfile {
  dominantHex: string;
  dominantName: string;
  histogram: number[]; // 24-bin normalized HSV histogram
}

export interface CameraFeed {
  id: string;
  cameraId: string;
  location: string;
  filename: string;
  mediaType: 'video' | 'image';
  durationSec: number;
  width: number;
  height: number;
  frameIntervalSec: number;
  uploadedAt: string;
  recordedStartIso: string;
  engineUsed: string;
  status: 'completed' | 'error';
  frameCount: number;
  detectionCount: number;
  error?: string;
}

export interface ExtractedFrame {
  id: string;
  cameraFeedId: string;
  cameraId: string;
  frameIndex: number;
  timestampSec: number;
  timestampIso: string;
  imageDataUrl: string;
  width: number;
  height: number;
}

export interface DetectionObservation {
  id: string;
  observationCode: string;
  frameId: string;
  cameraFeedId: string;
  cameraId: string;
  location: string;
  timestampSec: number;
  timestampIso: string;
  label: string;
  confidence: number;
  bbox: BoundingBox;
  cropDataUrl: string;
  colorProfile: ColorProfile;
  aspectRatio: number;
  verifiedStatus: VerificationStatus;
  lineageId?: string;
  notes?: string;
}

export interface ObjectLineage {
  id: string;
  title: string;
  primaryClass: string;
  observationIds: string[];
  createdAt: string;
  notes?: string;
}

export interface VisualMatchCandidate {
  observation: DetectionObservation;
  similarityScore: number; // 0..1
  colorSimilarity: number; // 0..1
  shapeSimilarity: number; // 0..1
  sameClass: boolean;
  crossCamera: boolean;
  timeDeltaSec: number;
  matchStatus: 'confirmed-lineage' | 'same-camera-possible' | 'cross-camera-possible';
}

export interface TrackerStoreState {
  cameras: CameraFeed[];
  frames: ExtractedFrame[];
  detections: DetectionObservation[];
  lineages: ObjectLineage[];
}

export interface BackendConfig {
  mode: EngineMode;
  browserModel: 'Xenova/yolos-tiny' | 'Xenova/yolos-small';
  pythonUrl: string;
  confidenceThreshold: number;
  frameIntervalSec: number;
  maxFramesPerVideo: number;
  targetClasses: string[];
}
