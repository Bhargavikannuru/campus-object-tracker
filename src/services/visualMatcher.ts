import type {
  ColorProfile,
  DetectionObservation,
  VisualMatchCandidate,
} from '../types/tracker';

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export function computeShapeSimilarity(ratioA: number, ratioB: number): number {
  if (ratioA <= 0 || ratioB <= 0) return 0;
  const minR = Math.min(ratioA, ratioB);
  const maxR = Math.max(ratioA, ratioB);
  return minR / maxR;
}

export function rankVisualMatchesForObservation(
  query: DetectionObservation,
  pool: DetectionObservation[],
  minSimilarity = 0.45
): VisualMatchCandidate[] {
  const queryTime = new Date(query.timestampIso).getTime();

  return pool
    .filter((candidate) => candidate.id !== query.id && candidate.verifiedStatus !== 'dismissed')
    .map((candidate) => {
      const colorSim = cosineSimilarity(
        query.colorProfile.histogram,
        candidate.colorProfile.histogram
      );
      const shapeSim = computeShapeSimilarity(query.aspectRatio, candidate.aspectRatio);
      const sameClass = query.label.toLowerCase() === candidate.label.toLowerCase();
      const classBonus = sameClass ? 0.15 : 0;
      const rawScore = colorSim * 0.65 + shapeSim * 0.2 + classBonus;
      const similarityScore = Math.max(0, Math.min(0.99, Number(rawScore.toFixed(3))));
      const crossCamera = candidate.cameraId !== query.cameraId;
      const timeDeltaSec = Math.round(
        (new Date(candidate.timestampIso).getTime() - queryTime) / 1000
      );

      const inSameConfirmedLineage =
        Boolean(query.lineageId) &&
        query.lineageId === candidate.lineageId &&
        candidate.verifiedStatus === 'confirmed';

      const matchStatus: VisualMatchCandidate['matchStatus'] = inSameConfirmedLineage
        ? 'confirmed-lineage'
        : crossCamera
          ? 'cross-camera-possible'
          : 'same-camera-possible';

      return {
        observation: candidate,
        similarityScore,
        colorSimilarity: Number(colorSim.toFixed(3)),
        shapeSimilarity: Number(shapeSim.toFixed(3)),
        sameClass,
        crossCamera,
        timeDeltaSec,
        matchStatus,
      };
    })
    .filter((m) => m.similarityScore >= minSimilarity)
    .sort((a, b) => b.similarityScore - a.similarityScore);
}

export function rankVisualMatchesForImageQuery(
  queryColor: ColorProfile,
  queryAspectRatio: number,
  targetClassFilter: string,
  pool: DetectionObservation[],
  minSimilarity = 0.4
): VisualMatchCandidate[] {
  return pool
    .filter((candidate) => {
      if (candidate.verifiedStatus === 'dismissed') return false;
      if (
        targetClassFilter !== 'all' &&
        candidate.label.toLowerCase() !== targetClassFilter.toLowerCase()
      ) {
        return false;
      }
      return true;
    })
    .map((candidate) => {
      const colorSim = cosineSimilarity(queryColor.histogram, candidate.colorProfile.histogram);
      const shapeSim = computeShapeSimilarity(queryAspectRatio, candidate.aspectRatio);
      const similarityScore = Math.max(
        0,
        Math.min(0.99, Number((colorSim * 0.78 + shapeSim * 0.22).toFixed(3)))
      );
      return {
        observation: candidate,
        similarityScore,
        colorSimilarity: Number(colorSim.toFixed(3)),
        shapeSimilarity: Number(shapeSim.toFixed(3)),
        sameClass: true,
        crossCamera: true,
        timeDeltaSec: 0,
        matchStatus:
          candidate.verifiedStatus === 'confirmed' && candidate.lineageId
            ? ('confirmed-lineage' as const)
            : ('cross-camera-possible' as const),
      };
    })
    .filter((m) => m.similarityScore >= minSimilarity)
    .sort((a, b) => b.similarityScore - a.similarityScore);
}
