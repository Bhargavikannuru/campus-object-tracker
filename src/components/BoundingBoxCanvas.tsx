import React from 'react';
import type { DetectionObservation, ExtractedFrame } from '../types/tracker';

interface BoundingBoxCanvasProps {
  frame: ExtractedFrame;
  detections: DetectionObservation[];
  selectedDetectionId?: string | null;
  onSelectDetection?: (det: DetectionObservation) => void;
  minConfidence?: number;
  highlightLabel?: string;
}

export const BoundingBoxCanvas: React.FC<BoundingBoxCanvasProps> = ({
  frame,
  detections,
  selectedDetectionId,
  onSelectDetection,
  minConfidence = 0,
  highlightLabel = 'all',
}) => {
  const visibleDetections = detections.filter((d) => {
    if (d.confidence < minConfidence) return false;
    if (highlightLabel !== 'all' && d.label.toLowerCase() !== highlightLabel.toLowerCase()) {
      return false;
    }
    return true;
  });

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
      <div
        className="relative w-full"
        style={{ aspectRatio: `${frame.width} / ${frame.height}` }}
      >
        <img
          src={frame.imageDataUrl}
          alt={`Frame ${frame.frameIndex + 1} from ${frame.cameraId}`}
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain select-none block"
        />

        <svg
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          className="absolute inset-0 h-full w-full pointer-events-none"
          preserveAspectRatio="xMidYMid meet"
        >
          {visibleDetections.map((det) => {
            const isSelected = det.id === selectedDetectionId;
            const isBag =
              det.label === 'backpack' ||
              det.label === 'handbag' ||
              det.label === 'suitcase';

            const strokeColor = isSelected
              ? '#1d4ed8'
              : isBag
                ? '#2563eb'
                : '#0f172a';
            const fillBadge = isSelected
              ? '#1d4ed8'
              : isBag
                ? '#2563eb'
                : '#334155';

            const x = det.bbox.xmin;
            const y = det.bbox.ymin;
            const w = Math.max(4, det.bbox.xmax - det.bbox.xmin);
            const h = Math.max(4, det.bbox.ymax - det.bbox.ymin);

            const labelText = `${det.label} ${Math.round(det.confidence * 100)}%`;
            const badgeWidth = Math.max(76, labelText.length * 7.2 + 12);
            const badgeY = y > 24 ? y - 22 : y;

            return (
              <g
                key={det.id}
                className="pointer-events-auto cursor-pointer"
                onClick={() => onSelectDetection?.(det)}
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill={isSelected ? 'rgba(37, 99, 235, 0.14)' : 'transparent'}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 3 : 2}
                />
                <rect
                  x={x}
                  y={badgeY}
                  width={badgeWidth}
                  height={20}
                  rx={3}
                  fill={fillBadge}
                />
                <text
                  x={x + 6}
                  y={badgeY + 14}
                  fill="#ffffff"
                  fontSize="12"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="500"
                >
                  {labelText}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
