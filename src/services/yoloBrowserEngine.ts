import { env, pipeline } from '@huggingface/transformers';
import type {
  BoundingBox,
  CameraFeed,
  DetectionObservation,
  ExtractedFrame,
} from '../types/tracker';
import { extractColorProfileFromCanvas } from './colorFeatures';

env.allowLocalModels = false;

interface RawYoloPrediction {
  score: number;
  label: string;
  box: {
    xmin: number;
    ymin: number;
    xmax: number;
    ymax: number;
  };
}

type DetectorFn = (
  input: string,
  options?: { threshold?: number; percentage?: boolean }
) => Promise<RawYoloPrediction[]>;

let cachedModelId: string | null = null;
let cachedDetectorPromise: Promise<DetectorFn> | null = null;

export interface ProgressUpdate {
  stage: 'loading-model' | 'extracting-frames' | 'running-yolo' | 'complete';
  message: string;
  progressPct: number;
}

export async function getYoloDetector(
  modelId: 'Xenova/yolos-tiny' | 'Xenova/yolos-small' = 'Xenova/yolos-tiny',
  onProgress?: (update: ProgressUpdate) => void
): Promise<DetectorFn> {
  if (cachedDetectorPromise && cachedModelId === modelId) {
    return cachedDetectorPromise;
  }

  cachedModelId = modelId;
  cachedDetectorPromise = (async () => {
    onProgress?.({
      stage: 'loading-model',
      message: `Loading pre-trained ${modelId} weights...`,
      progressPct: 10,
    });

    const pipe = await pipeline('object-detection', modelId, {
      progress_callback: (info: { status?: string; progress?: number; file?: string }) => {
        if (typeof info.progress === 'number') {
          onProgress?.({
            stage: 'loading-model',
            message: `Downloading ${modelId} (${Math.round(info.progress)}%)`,
            progressPct: Math.min(35, Math.round(info.progress * 0.35)),
          });
        }
      },
    });

    return pipe as unknown as DetectorFn;
  })();

  try {
    return await cachedDetectorPromise;
  } catch (err) {
    cachedDetectorPromise = null;
    cachedModelId = null;
    throw err;
  }
}

function makeCropDataUrl(
  sourceCanvas: HTMLCanvasElement,
  xmin: number,
  ymin: number,
  xmax: number,
  ymax: number
): { cropDataUrl: string; aspectRatio: number; colorCanvas: HTMLCanvasElement } {
  const pad = 4;
  const sx = Math.max(0, Math.floor(xmin) - pad);
  const sy = Math.max(0, Math.floor(ymin) - pad);
  const sw = Math.max(12, Math.min(sourceCanvas.width - sx, Math.ceil(xmax - xmin) + pad * 2));
  const sh = Math.max(12, Math.min(sourceCanvas.height - sy, Math.ceil(ymax - ymin) + pad * 2));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = sw;
  cropCanvas.height = sh;
  const cctx = cropCanvas.getContext('2d');
  if (cctx) {
    cctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  return {
    cropDataUrl: cropCanvas.toDataURL('image/jpeg', 0.85),
    aspectRatio: Number((sw / Math.max(1, sh)).toFixed(3)),
    colorCanvas: cropCanvas,
  };
}

function buildObservationCode(cameraId: string, index: number): string {
  const cleanCam = cameraId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'CAM';
  return `OBS-${cleanCam}-${String(index + 1).padStart(4, '0')}`;
}

function createBoundingBox(
  xmin: number,
  ymin: number,
  xmax: number,
  ymax: number,
  imgW: number,
  imgH: number
): BoundingBox {
  const cx1 = Math.max(0, Math.min(imgW, xmin));
  const cy1 = Math.max(0, Math.min(imgH, ymin));
  const cx2 = Math.max(cx1 + 1, Math.min(imgW, xmax));
  const cy2 = Math.max(cy1 + 1, Math.min(imgH, ymax));
  return {
    xmin: Math.round(cx1),
    ymin: Math.round(cy1),
    xmax: Math.round(cx2),
    ymax: Math.round(cy2),
    normX: Number((cx1 / imgW).toFixed(4)),
    normY: Number((cy1 / imgH).toFixed(4)),
    normW: Number(((cx2 - cx1) / imgW).toFixed(4)),
    normH: Number(((cy2 - cy1) / imgH).toFixed(4)),
  };
}

export async function processMediaInBrowser(params: {
  file: File;
  cameraId: string;
  location: string;
  recordedStartIso: string;
  frameIntervalSec: number;
  maxFrames: number;
  confidenceThreshold: number;
  modelId: 'Xenova/yolos-tiny' | 'Xenova/yolos-small';
  targetClasses: string[];
  onProgress?: (update: ProgressUpdate) => void;
}): Promise<{
  camera: CameraFeed;
  frames: ExtractedFrame[];
  detections: DetectionObservation[];
}> {
  const {
    file,
    cameraId,
    location,
    recordedStartIso,
    frameIntervalSec,
    maxFrames,
    confidenceThreshold,
    modelId,
    targetClasses,
    onProgress,
  } = params;

  const detector = await getYoloDetector(modelId, onProgress);

  const feedId = `feed_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const startMs = new Date(recordedStartIso).getTime() || Date.now();
  const isImage = file.type.startsWith('image/');

  const frames: ExtractedFrame[] = [];
  const detections: DetectionObservation[] = [];
  const classSet =
    targetClasses.length > 0 ? new Set(targetClasses.map((c) => c.toLowerCase())) : null;

  const objectUrl = URL.createObjectURL(file);
  let width = 640;
  let height = 360;
  let durationSec = 0;

  try {
    if (isImage) {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error(`Unable to decode image ${file.name}`));
        el.src = objectUrl;
      });

      const scale = Math.min(1, 960 / Math.max(img.width, img.height));
      width = Math.max(1, Math.round(img.width * scale));
      height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      ctx.drawImage(img, 0, 0, width, height);

      const frameId = `${feedId}_f0`;
      const frameDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const timestampIso = new Date(startMs).toISOString();

      frames.push({
        id: frameId,
        cameraFeedId: feedId,
        cameraId,
        frameIndex: 0,
        timestampSec: 0,
        timestampIso,
        imageDataUrl: frameDataUrl,
        width,
        height,
      });

      onProgress?.({
        stage: 'running-yolo',
        message: `Running ${modelId} on image ${file.name}...`,
        progressPct: 70,
      });

      const preds = await detector(frameDataUrl, {
        threshold: confidenceThreshold,
        percentage: false,
      });

      preds.forEach((pred) => {
        const label = pred.label.toLowerCase();
        if (classSet && !classSet.has(label)) return;
        const bbox = createBoundingBox(
          pred.box.xmin,
          pred.box.ymin,
          pred.box.xmax,
          pred.box.ymax,
          width,
          height
        );
        const { cropDataUrl, aspectRatio, colorCanvas } = makeCropDataUrl(
          canvas,
          bbox.xmin,
          bbox.ymin,
          bbox.xmax,
          bbox.ymax
        );
        const colorProfile = extractColorProfileFromCanvas(colorCanvas);

        detections.push({
          id: `obs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${detections.length}`,
          observationCode: buildObservationCode(cameraId, detections.length),
          frameId,
          cameraFeedId: feedId,
          cameraId,
          location,
          timestampSec: 0,
          timestampIso,
          label,
          confidence: Number(pred.score.toFixed(3)),
          bbox,
          cropDataUrl,
          colorProfile,
          aspectRatio,
          verifiedStatus: 'unverified',
        });
      });
    } else {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = objectUrl;

      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => {
          reject(new Error(`Timed out loading video metadata for ${file.name}`));
        }, 15000);
        video.onloadeddata = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error(`Unsupported video format or corrupted file: ${file.name}`));
        };
      });

      durationSec = Number((video.duration || 0).toFixed(2));
      const scale = Math.min(1, 880 / Math.max(video.videoWidth || 640, video.videoHeight || 360));
      width = Math.max(1, Math.round((video.videoWidth || 640) * scale));
      height = Math.max(1, Math.round((video.videoHeight || 360) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      const sampleTimes: number[] = [];
      const step = Math.max(0.5, frameIntervalSec);
      const effectiveDur = Math.max(0.1, durationSec);
      for (let t = 0; t <= effectiveDur && sampleTimes.length < maxFrames; t += step) {
        sampleTimes.push(Number(Math.min(t, Math.max(0, effectiveDur - 0.05)).toFixed(2)));
      }
      if (sampleTimes.length === 0) sampleTimes.push(0);

      for (let i = 0; i < sampleTimes.length; i++) {
        const t = sampleTimes[i];
        onProgress?.({
          stage: 'extracting-frames',
          message: `Extracting & analyzing frame ${i + 1} of ${sampleTimes.length} (${t}s)...`,
          progressPct: 35 + Math.round(((i + 1) / sampleTimes.length) * 60),
        });

        if (Math.abs(video.currentTime - t) > 0.02) {
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(() => resolve(), 2500);
            const onSeeked = () => {
              window.clearTimeout(timeout);
              video.removeEventListener('seeked', onSeeked);
              resolve();
            };
            video.addEventListener('seeked', onSeeked);
            video.currentTime = t;
          });
        }

        ctx.drawImage(video, 0, 0, width, height);
        const frameDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const frameId = `${feedId}_f${i}`;
        const timestampIso = new Date(startMs + Math.round(t * 1000)).toISOString();

        frames.push({
          id: frameId,
          cameraFeedId: feedId,
          cameraId,
          frameIndex: i,
          timestampSec: t,
          timestampIso,
          imageDataUrl: frameDataUrl,
          width,
          height,
        });

        const preds = await detector(frameDataUrl, {
          threshold: confidenceThreshold,
          percentage: false,
        });

        preds.forEach((pred) => {
          const label = pred.label.toLowerCase();
          if (classSet && !classSet.has(label)) return;
          const bbox = createBoundingBox(
            pred.box.xmin,
            pred.box.ymin,
            pred.box.xmax,
            pred.box.ymax,
            width,
            height
          );
          const { cropDataUrl, aspectRatio, colorCanvas } = makeCropDataUrl(
            canvas,
            bbox.xmin,
            bbox.ymin,
            bbox.xmax,
            bbox.ymax
          );
          const colorProfile = extractColorProfileFromCanvas(colorCanvas);

          detections.push({
            id: `obs_${Date.now()}_${i}_${detections.length}_${Math.random().toString(36).slice(2, 6)}`,
            observationCode: buildObservationCode(cameraId, detections.length),
            frameId,
            cameraFeedId: feedId,
            cameraId,
            location,
            timestampSec: t,
            timestampIso,
            label,
            confidence: Number(pred.score.toFixed(3)),
            bbox,
            cropDataUrl,
            colorProfile,
            aspectRatio,
            verifiedStatus: 'unverified',
          });
        });
      }
    }

    onProgress?.({
      stage: 'complete',
      message: `Processed ${frames.length} frame(s), found ${detections.length} detection(s).`,
      progressPct: 100,
    });

    const camera: CameraFeed = {
      id: feedId,
      cameraId,
      location,
      filename: file.name,
      mediaType: isImage ? 'image' : 'video',
      durationSec,
      width,
      height,
      frameIntervalSec,
      uploadedAt: new Date().toISOString(),
      recordedStartIso: new Date(startMs).toISOString(),
      engineUsed: `Browser ${modelId}`,
      status: 'completed',
      frameCount: frames.length,
      detectionCount: detections.length,
    };

    return { camera, frames, detections };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
