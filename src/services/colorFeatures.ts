import type { ColorProfile } from '../types/tracker';

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return [h, s, v];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function classifyColorName(r: number, g: number, b: number): string {
  const [h, s, v] = rgbToHsv(r, g, b);
  if (v < 0.18) return 'Black';
  if (s < 0.16) {
    if (v > 0.78) return 'White';
    if (v > 0.5) return 'Light Grey';
    return 'Charcoal Grey';
  }
  if (h < 18 || h >= 342) return v < 0.45 ? 'Maroon' : 'Red';
  if (h < 42) return v < 0.55 ? 'Brown' : 'Orange';
  if (h < 68) return s < 0.45 ? 'Khaki' : 'Yellow';
  if (h < 160) return v < 0.42 ? 'Olive Green' : 'Green';
  if (h < 200) return 'Teal';
  if (h < 252) return v < 0.45 ? 'Navy Blue' : 'Blue';
  if (h < 292) return 'Purple';
  return 'Pink';
}

/**
 * Extracts a 24-bin normalized HSV histogram + dominant average color
 * from the center-weighted pixels of a crop canvas.
 * Bins:
 * - 0..17: 18 hue bins (20 deg each) for chromatic pixels (s >= 0.18 && v >= 0.15)
 * - 18..23: 6 value bins for achromatic pixels (black, dark grey, mid grey, light grey, off-white, white)
 */
export function extractColorProfileFromCanvas(canvas: HTMLCanvasElement): ColorProfile {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width === 0 || canvas.height === 0) {
    return {
      dominantHex: '#64748b',
      dominantName: 'Grey',
      histogram: new Array(24).fill(0),
    };
  }

  // Downsample to 48x48 for consistent, fast pixel analysis
  const sampleSize = 48;
  const offscreen = document.createElement('canvas');
  offscreen.width = sampleSize;
  offscreen.height = sampleSize;
  const octx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!octx) {
    return {
      dominantHex: '#64748b',
      dominantName: 'Grey',
      histogram: new Array(24).fill(0),
    };
  }
  octx.drawImage(canvas, 0, 0, sampleSize, sampleSize);
  const { data } = octx.getImageData(0, 0, sampleSize, sampleSize);

  const hist = new Array<number>(24).fill(0);
  let totalWeight = 0;
  let weightedR = 0;
  let weightedG = 0;
  let weightedB = 0;
  let chromaticWeight = 0;
  let chromR = 0;
  let chromG = 0;
  let chromB = 0;

  for (let y = 0; y < sampleSize; y++) {
    for (let x = 0; x < sampleSize; x++) {
      const idx = (y * sampleSize + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      // Center weighting reduces background edge contamination in bounding boxes
      const dx = (x / sampleSize) - 0.5;
      const dy = (y / sampleSize) - 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const weight = dist < 0.35 ? 1.5 : 0.7;

      const [h, s, v] = rgbToHsv(r, g, b);
      if (s >= 0.18 && v >= 0.15) {
        const bin = Math.min(17, Math.floor(h / 20));
        hist[bin] += weight;
        chromaticWeight += weight;
        chromR += r * weight;
        chromG += g * weight;
        chromB += b * weight;
      } else {
        const vBin = Math.min(5, Math.floor(v * 6));
        hist[18 + vBin] += weight;
      }

      totalWeight += weight;
      weightedR += r * weight;
      weightedG += g * weight;
      weightedB += b * weight;
    }
  }

  const norm = Math.sqrt(hist.reduce((sum, val) => sum + val * val, 0)) || 1;
  const normalizedHist = hist.map((v) => Number((v / norm).toFixed(5)));

  const useChromatic = chromaticWeight > totalWeight * 0.28;
  const domR = useChromatic ? chromR / chromaticWeight : weightedR / (totalWeight || 1);
  const domG = useChromatic ? chromG / chromaticWeight : weightedG / (totalWeight || 1);
  const domB = useChromatic ? chromB / chromaticWeight : weightedB / (totalWeight || 1);

  return {
    dominantHex: rgbToHex(domR, domG, domB),
    dominantName: classifyColorName(domR, domG, domB),
    histogram: normalizedHist,
  };
}

export async function extractColorProfileFromImageFile(file: File): Promise<{
  colorProfile: ColorProfile;
  aspectRatio: number;
  previewDataUrl: string;
}> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load query image'));
      el.src = url;
    });

    const maxDim = 320;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return {
      colorProfile: extractColorProfileFromCanvas(canvas),
      aspectRatio: Number((img.width / Math.max(1, img.height)).toFixed(3)),
      previewDataUrl: canvas.toDataURL('image/jpeg', 0.85),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
