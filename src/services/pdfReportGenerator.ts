import { jsPDF } from 'jspdf';
import type {
  DetectionObservation,
  ObjectLineage,
  VisualMatchCandidate,
} from '../types/tracker';

export interface PdfReportInput {
  reportTitle: string;
  lineage: ObjectLineage | null;
  verifiedObservations: DetectionObservation[];
  unverifiedItems: Array<{
    observation: DetectionObservation;
    similarityScore?: number;
    note?: string;
  }>;
}

function safeImageFormat(dataUrl: string): 'JPEG' | 'PNG' | null {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  return 'JPEG';
}

function formatIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || 'Unavailable';
  return `${d.toLocaleString()} (${iso})`;
}

export function generateEvidencePdfReport(input: PdfReportInput): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('Campus Object Tracker — Evidence Report', margin, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Scope: ${input.reportTitle}   |   Generated: ${new Date().toLocaleString()}`,
    margin,
    y
  );
  y += 5;

  if (input.lineage) {
    doc.text(
      `Lineage ID: ${input.lineage.id}   |   Primary Class: ${input.lineage.primaryClass}`,
      margin,
      y
    );
    y += 5;
  }

  // Integrity Notice Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(margin, y, contentWidth, 14, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Verification & Evidence Policy:', margin + 3, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(51, 65, 85);
  doc.text(
    'Confirmed observations are operator-verified evidence. Unverified entries are automated detections or possible matches',
    margin + 3,
    y + 9.5
  );
  doc.text(
    'requiring human review. Missing metadata fields are left explicit rather than inferred.',
    margin + 3,
    y + 13
  );
  y += 20;

  // Summary Counts
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `Verified Observations: ${input.verifiedObservations.length}     |     Unverified / Possible Matches: ${input.unverifiedItems.length}`,
    margin,
    y
  );
  y += 8;

  const renderObservationCard = (
    obs: DetectionObservation,
    statusBadge: string,
    isConfirmed: boolean,
    similarityPct?: number
  ) => {
    const cardHeight = 36;
    ensureSpace(cardHeight + 4);

    doc.setDrawColor(isConfirmed ? 187 : 253, isConfirmed ? 247 : 230, isConfirmed ? 208 : 138);
    doc.setFillColor(255, 255, 255);
    doc.rect(margin, y, contentWidth, cardHeight, 'D');

    // Evidence Crop Thumbnail
    const imgX = margin + 3;
    const imgY = y + 3;
    const imgSize = 30;
    const fmt = safeImageFormat(obs.cropDataUrl);
    if (fmt) {
      try {
        doc.addImage(obs.cropDataUrl, fmt, imgX, imgY, imgSize, imgSize);
      } catch {
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Image unavailable', imgX + 2, imgY + 15);
      }
    } else {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('No image', imgX + 5, imgY + 15);
    }

    const tx = margin + 37;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(isConfirmed ? 21 : 180, isConfirmed ? 128 : 83, isConfirmed ? 61 : 9);
    const simSuffix =
      typeof similarityPct === 'number' ? ` (${similarityPct}% visual similarity)` : '';
    doc.text(`${statusBadge}${simSuffix}`, tx, y + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Object Class: ${obs.label}   |   Observation ID: ${obs.observationCode}`,
      tx,
      y + 12.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Camera ID: ${obs.cameraId}   |   Location: ${obs.location || 'Unspecified'}`,
      tx,
      y + 18
    );
    doc.text(
      `Timestamp: ${formatIso(obs.timestampIso)}   (Video t+${obs.timestampSec}s)`,
      tx,
      y + 23.5
    );
    doc.text(
      `Confidence: ${Math.round(obs.confidence * 100)}%   |   Lineage ID: ${
        obs.lineageId || 'None assigned'
      }   |   Color: ${obs.colorProfile.dominantName}`,
      tx,
      y + 29
    );

    y += cardHeight + 3.5;
  };

  // Section 1: Verified Observations
  ensureSpace(14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Verified Observations (Confirmed Evidence)', margin, y);
  y += 5;

  if (input.verifiedObservations.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No verified observations recorded in this scope.', margin, y + 2);
    y += 10;
  } else {
    for (const obs of input.verifiedObservations) {
      renderObservationCard(obs, 'CONFIRMED EVIDENCE', true);
    }
  }

  y += 4;

  // Section 2: Unverified / Possible Matches
  ensureSpace(14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Unverified Observations & Possible Matches (Needs Human Review)', margin, y);
  y += 5;

  if (input.unverifiedItems.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('No unverified observations or possible candidate matches in this scope.', margin, y + 2);
    y += 10;
  } else {
    for (const item of input.unverifiedItems) {
      const simPct =
        typeof item.similarityScore === 'number'
          ? Math.round(item.similarityScore * 100)
          : undefined;
      renderObservationCard(
        item.observation,
        simPct !== undefined
          ? 'POSSIBLE MATCH — UNVERIFIED'
          : 'UNVERIFIED OBSERVATION',
        false,
        simPct
      );
    }
  }

  const slug = input.reportTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  doc.save(`${slug || 'campus-object-tracker'}-evidence-report.pdf`);
}

export function buildLineagePdfReportInput(
  lineage: ObjectLineage,
  timelineObservations: DetectionObservation[],
  possibleMatches: VisualMatchCandidate[]
): PdfReportInput {
  const verified = timelineObservations.filter((o) => o.verifiedStatus === 'confirmed');
  const unverifiedInLineage = timelineObservations
    .filter((o) => o.verifiedStatus !== 'confirmed')
    .map((o) => ({ observation: o }));

  const candidateItems = possibleMatches.map((m) => ({
    observation: m.observation,
    similarityScore: m.similarityScore,
  }));

  return {
    reportTitle: lineage.title,
    lineage,
    verifiedObservations: verified,
    unverifiedItems: [...unverifiedInLineage, ...candidateItems],
  };
}
