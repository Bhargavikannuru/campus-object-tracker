import type { BoundingBox, DetectionObservation } from '../types/tracker';
import { cosineSimilarity } from './visualMatcher';

export interface UnattendedObjectAlert {
  id: string;
  cameraFeedId: string;
  cameraId: string;
  location: string;
  label: string;
  statusLabel: 'NEEDS HUMAN REVIEW';
  firstDetectedIso: string;
  lastDetectedIso: string;
  firstVideoSec: number;
  lastVideoSec: number;
  dwellDurationSec: number;
  frameCount: number;
  avgConfidence: number;
  firstObservation: DetectionObservation;
  latestObservation: DetectionObservation;
  observationIds: string[];
  personNearbyFrames: number;
  contextNote: string;
}

const EXCLUDED_UNATTENDED_CLASSES = new Set([
  'person',
  'car',
  'bus',
  'truck',
  'motorcycle',
  'traffic light',
  'stop sign',
  'bench',
  'chair',
  'dining table',
  'tv',
  'couch',
  'bed',
  'potted plant',
]);

function computeNormalizedIoU(a: BoundingBox, b: BoundingBox): number {
  const ax2 = a.normX + a.normW;
  const ay2 = a.normY + a.normH;
  const bx2 = b.normX + b.normW;
  const by2 = b.normY + b.normH;

  const ix1 = Math.max(a.normX, b.normX);
  const iy1 = Math.max(a.normY, b.normY);
  const ix2 = Math.min(ax2, bx2);
  const iy2 = Math.min(ay2, by2);

  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const inter = iw * ih;
  const union = a.normW * a.normH + b.normW * b.normH - inter;
  if (union <= 0) return 0;
  return inter / union;
}

function centerDistance(a: BoundingBox, b: BoundingBox): number {
  const acx = a.normX + a.normW / 2;
  const acy = a.normY + a.normH / 2;
  const bcx = b.normX + b.normW / 2;
  const bcy = b.normY + b.normH / 2;
  return Math.hypot(acx - bcx, acy - bcy);
}

function isNearPerson(obj: DetectionObservation, framePeople: DetectionObservation[]): boolean {
  const objCx = obj.bbox.normX + obj.bbox.normW / 2;
  const objCy = obj.bbox.normY + obj.bbox.normH / 2;
  return framePeople.some((p) => {
    const iou = computeNormalizedIoU(obj.bbox, p.bbox);
    if (iou > 0.02) return true;
    const pCx = p.bbox.normX + p.bbox.normW / 2;
    const pCy = p.bbox.normY + p.bbox.normH / 2;
    const dist = Math.hypot(objCx - pCx, objCy - pCy);
    return dist <= Math.max(0.22, p.bbox.normW * 1.3);
  });
}

/**
 * Identifies stationary objects remaining in approximately the same bounding-box
 * location across multiple frames for at least `minDwellSeconds`.
 * Never labels objects as abandoned or dangerous; always marks NEEDS HUMAN REVIEW.
 */
export function detectUnattendedObjects(
  detections: DetectionObservation[],
  minDwellSeconds: number,
  includeAllPortableClasses = false
): UnattendedObjectAlert[] {
  const active = detections.filter((d) => d.verifiedStatus !== 'dismissed');
  if (active.length === 0) return [];

  // Index person detections by frameId for factual proximity context
  const peopleByFrame = new Map<string, DetectionObservation[]>();
  for (const d of active) {
    if (d.label.toLowerCase() === 'person') {
      const list = peopleByFrame.get(d.frameId) || [];
      list.push(d);
      peopleByFrame.set(d.frameId, list);
    }
  }

  // Group candidate detections by cameraFeedId + label
  const groups = new Map<string, DetectionObservation[]>();
  for (const d of active) {
    const lbl = d.label.toLowerCase();
    if (lbl === 'person') continue;
    if (!includeAllPortableClasses && EXCLUDED_UNATTENDED_CLASSES.has(lbl)) continue;
    const key = `${d.cameraFeedId}::${lbl}`;
    const list = groups.get(key) || [];
    list.push(d);
    groups.set(key, list);
  }

  const alerts: UnattendedObjectAlert[] = [];

  for (const [, obsList] of groups.entries()) {
    const sorted = [...obsList].sort((a, b) => a.timestampSec - b.timestampSec);
    const clusters: DetectionObservation[][] = [];

    for (const obs of sorted) {
      let matchedCluster: DetectionObservation[] | null = null;
      for (const cluster of clusters) {
        const last = cluster[cluster.length - 1];
        // Avoid merging two detections in the exact same frame
        if (last.frameId === obs.frameId) continue;

        const iou = computeNormalizedIoU(last.bbox, obs.bbox);
        const dist = centerDistance(last.bbox, obs.bbox);
        const colorSim = cosineSimilarity(
          last.colorProfile.histogram,
          obs.colorProfile.histogram
        );

        if (iou >= 0.3 || (dist <= 0.08 && colorSim >= 0.65)) {
          matchedCluster = cluster;
          break;
        }
      }

      if (matchedCluster) {
        matchedCluster.push(obs);
      } else {
        clusters.push([obs]);
      }
    }

    for (let idx = 0; idx < clusters.length; idx++) {
      const cluster = clusters[idx];
      const distinctFrames = new Set(cluster.map((c) => c.frameId));
      if (distinctFrames.size < 2) continue;

      const first = cluster[0];
      const latest = cluster[cluster.length - 1];
      const dwellDurationSec = Number(
        Math.max(0, latest.timestampSec - first.timestampSec).toFixed(2)
      );

      if (dwellDurationSec < minDwellSeconds) continue;

      let personNearbyFrames = 0;
      for (const obs of cluster) {
        const framePeople = peopleByFrame.get(obs.frameId) || [];
        if (isNearPerson(obs, framePeople)) {
          personNearbyFrames += 1;
        }
      }

      const avgConfidence = Number(
        (cluster.reduce((acc, c) => acc + c.confidence, 0) / cluster.length).toFixed(3)
      );

      const contextNote =
        personNearbyFrames === 0
          ? `Stationary across ${distinctFrames.size} frames with no person detected nearby.`
          : `Stationary across ${distinctFrames.size} frames (person detected nearby in ${personNearbyFrames} of ${distinctFrames.size} frames).`;

      alerts.push({
        id: `alert_${first.cameraFeedId}_${first.label}_${idx}_${first.frameId}`,
        cameraFeedId: first.cameraFeedId,
        cameraId: first.cameraId,
        location: first.location,
        label: first.label,
        statusLabel: 'NEEDS HUMAN REVIEW',
        firstDetectedIso: first.timestampIso,
        lastDetectedIso: latest.timestampIso,
        firstVideoSec: first.timestampSec,
        lastVideoSec: latest.timestampSec,
        dwellDurationSec,
        frameCount: distinctFrames.size,
        avgConfidence,
        firstObservation: first,
        latestObservation: latest,
        observationIds: cluster.map((c) => c.id),
        personNearbyFrames,
        contextNote,
      });
    }
  }

  return alerts.sort((a, b) => b.dwellDurationSec - a.dwellDurationSec);
}
