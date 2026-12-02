import type { DetectionObservation } from '../types/tracker';

export interface ParsedSmartQuery {
  rawQuery: string;
  classes: string[];
  colors: string[];
  cameraIds: string[];
  locationTerms: string[];
  minConfidence: number | null;
  timeFilter: {
    label: string;
    afterMs?: number;
    beforeMs?: number;
    exactHourMin?: { hour: number; minute: number };
  } | null;
  freeKeywords: string[];
  explanationParts: string[];
}

const CLASS_SYNONYMS: Record<string, string[]> = {
  backpack: ['backpack'],
  backpacks: ['backpack'],
  rucksack: ['backpack'],
  knapsack: ['backpack'],
  schoolbag: ['backpack'],
  bag: ['backpack', 'handbag', 'suitcase'],
  bags: ['backpack', 'handbag', 'suitcase'],
  handbag: ['handbag'],
  handbags: ['handbag'],
  purse: ['handbag'],
  tote: ['handbag'],
  suitcase: ['suitcase'],
  suitcases: ['suitcase'],
  luggage: ['suitcase'],
  laptop: ['laptop'],
  laptops: ['laptop'],
  notebook: ['laptop'],
  computer: ['laptop'],
  phone: ['cell phone'],
  phones: ['cell phone'],
  cellphone: ['cell phone'],
  smartphone: ['cell phone'],
  mobile: ['cell phone'],
  bottle: ['bottle'],
  bottles: ['bottle'],
  umbrella: ['umbrella'],
  umbrellas: ['umbrella'],
  book: ['book'],
  books: ['book'],
  person: ['person'],
  people: ['person'],
  someone: ['person'],
  pedestrian: ['person'],
  bicycle: ['bicycle'],
  bicycles: ['bicycle'],
  bike: ['bicycle'],
  bikes: ['bicycle'],
  car: ['car'],
  cars: ['car'],
  cup: ['cup'],
  cups: ['cup'],
};

const COLOR_TERMS: Record<string, string[]> = {
  navy: ['navy blue', 'blue'],
  blue: ['blue', 'navy blue'],
  black: ['black'],
  dark: ['black', 'charcoal grey', 'navy blue'],
  grey: ['charcoal grey', 'light grey'],
  gray: ['charcoal grey', 'light grey'],
  white: ['white'],
  red: ['red', 'maroon'],
  maroon: ['maroon', 'red'],
  green: ['green', 'olive green'],
  olive: ['olive green', 'green'],
  brown: ['brown'],
  tan: ['khaki', 'brown'],
  khaki: ['khaki'],
  orange: ['orange'],
  yellow: ['yellow'],
  purple: ['purple'],
  pink: ['pink'],
  teal: ['teal'],
};

const STOP_WORDS = new Set([
  'find',
  'show',
  'search',
  'get',
  'list',
  'all',
  'any',
  'the',
  'a',
  'an',
  'with',
  'that',
  'were',
  'was',
  'are',
  'is',
  'near',
  'at',
  'in',
  'by',
  'around',
  'inside',
  'outside',
  'on',
  'from',
  'detected',
  'spotted',
  'seen',
  'object',
  'objects',
  'item',
  'items',
  'camera',
  'cameras',
  'confidence',
  'above',
  'over',
  'under',
  'greater',
  'than',
  'last',
  'past',
  'today',
  'yesterday',
  'after',
  'before',
  'hour',
  'hours',
  'minute',
  'minutes',
  'min',
  'mins',
]);

export function parseSmartSearchQuery(
  rawQuery: string,
  knownClasses: string[],
  knownCameraIds: string[]
): ParsedSmartQuery {
  const trimmed = rawQuery.trim();
  const lower = trimmed.toLowerCase();

  const classesSet = new Set<string>();
  const colorsSet = new Set<string>();
  const cameraIdsSet = new Set<string>();
  const locationTerms: string[] = [];
  const explanationParts: string[] = [];
  let minConfidence: number | null = null;
  let timeFilter: ParsedSmartQuery['timeFilter'] = null;

  // 1. Multi-word class phrases first (e.g., "cell phone")
  if (lower.includes('cell phone') || lower.includes('cell phones')) {
    classesSet.add('cell phone');
  }
  for (const cls of knownClasses) {
    const cLower = cls.toLowerCase();
    if (cLower.includes(' ') && lower.includes(cLower)) {
      classesSet.add(cLower);
    }
  }

  // 2. Known camera IDs (case-insensitive substring match)
  for (const camId of knownCameraIds) {
    if (camId && lower.includes(camId.toLowerCase())) {
      cameraIdsSet.add(camId);
    }
  }

  // 3. Confidence threshold e.g. "above 70%", "over 0.65", "> 50%"
  const confMatch = lower.match(/(?:above|over|>=|>|at least)\s*(\d+(?:\.\d+)?)\s*(%)?/);
  if (confMatch) {
    const num = Number(confMatch[1]);
    if (!Number.isNaN(num)) {
      minConfidence = confMatch[2] || num > 1 ? Math.min(1, num / 100) : Math.min(1, num);
    }
  }

  // 4. Time expressions
  const now = new Date();
  const relMatch = lower.match(/(?:last|past)\s+(\d+)\s*(minute|minutes|min|mins|hour|hours|hr|hrs)/);
  if (relMatch) {
    const amount = Number(relMatch[1]);
    const unit = relMatch[2];
    const multMs = unit.startsWith('min') ? 60_000 : 3_600_000;
    const afterMs = now.getTime() - amount * multMs;
    timeFilter = {
      label: `Last ${amount} ${unit.startsWith('min') ? 'minute(s)' : 'hour(s)'}`,
      afterMs,
    };
  } else if (lower.includes('today')) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    timeFilter = {
      label: 'Today',
      afterMs: start.getTime(),
      beforeMs: end.getTime(),
    };
  } else if (lower.includes('yesterday')) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
    timeFilter = {
      label: 'Yesterday',
      afterMs: start.getTime(),
      beforeMs: end.getTime(),
    };
  } else {
    const clockMatch = lower.match(/(?:(after|before|around|at)\s+)?(\d{1,2}):(\d{2})(?:\s*(am|pm))?/);
    if (clockMatch) {
      let hr = Number(clockMatch[2]);
      const min = Number(clockMatch[3]);
      const ampm = clockMatch[4];
      if (ampm === 'pm' && hr < 12) hr += 12;
      if (ampm === 'am' && hr === 12) hr = 0;
      if (hr >= 0 && hr <= 23 && min >= 0 && min <= 59) {
        const mode = clockMatch[1] || 'around';
        const todayTarget = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          hr,
          min,
          0,
          0
        ).getTime();
        if (mode === 'after') {
          timeFilter = { label: `After ${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`, afterMs: todayTarget };
        } else if (mode === 'before') {
          timeFilter = { label: `Before ${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`, beforeMs: todayTarget };
        } else {
          timeFilter = {
            label: `Around ${String(hr).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
            exactHourMin: { hour: hr, minute: min },
          };
        }
      }
    }
  }

  // 5. Location phrases after prepositions: "near the library", "at main gate", "in block b"
  const locRegex = /\b(?:near|at|in|by|around|inside|outside)\s+(?:the\s+)?([a-z0-9][a-z0-9\s-]{1,30}?)(?=\s+(?:with|above|over|after|before|today|yesterday|last|past|from|\d{1,2}:\d{2})|$)/gi;
  let locMatch: RegExpExecArray | null;
  while ((locMatch = locRegex.exec(lower)) !== null) {
    const phrase = locMatch[1].trim();
    if (
      phrase &&
      !phrase.match(/^\d/) &&
      !Array.from(cameraIdsSet).some((cid) => cid.toLowerCase() === phrase)
    ) {
      locationTerms.push(phrase);
    }
  }

  // 6. Tokenize words for classes, colors, and fallback keywords
  const tokens = lower.replace(/[^\w\s-]/g, ' ').split(/\s+/).filter(Boolean);
  const freeKeywords: string[] = [];

  for (const tok of tokens) {
    if (CLASS_SYNONYMS[tok]) {
      for (const mapped of CLASS_SYNONYMS[tok]) classesSet.add(mapped);
      continue;
    }
    if (knownClasses.some((c) => c.toLowerCase() === tok)) {
      classesSet.add(tok);
      continue;
    }
    if (COLOR_TERMS[tok]) {
      for (const c of COLOR_TERMS[tok]) colorsSet.add(c);
      continue;
    }
    if (STOP_WORDS.has(tok) || /^\d+(?:\.\d+)?%?$/.test(tok)) {
      continue;
    }
    const isCamToken = Array.from(cameraIdsSet).some((cid) =>
      cid.toLowerCase().includes(tok)
    );
    const isLocToken = locationTerms.some((lt) => lt.includes(tok));
    if (!isCamToken && !isLocToken) {
      freeKeywords.push(tok);
    }
  }

  const classes = Array.from(classesSet);
  const colors = Array.from(colorsSet);
  const cameraIds = Array.from(cameraIdsSet);

  if (classes.length > 0) explanationParts.push(`Class: ${classes.join(' / ')}`);
  if (colors.length > 0) explanationParts.push(`Color: ${colors[0]}`);
  if (cameraIds.length > 0) explanationParts.push(`Camera: ${cameraIds.join(', ')}`);
  if (locationTerms.length > 0) explanationParts.push(`Location: "${locationTerms.join('", "')}"`);
  if (minConfidence !== null) {
    explanationParts.push(`Confidence >= ${Math.round(minConfidence * 100)}%`);
  }
  if (timeFilter) explanationParts.push(`Time: ${timeFilter.label}`);
  if (freeKeywords.length > 0) {
    explanationParts.push(`Keywords: "${freeKeywords.join('", "')}"`);
  }

  return {
    rawQuery: trimmed,
    classes,
    colors,
    cameraIds,
    locationTerms,
    minConfidence,
    timeFilter,
    freeKeywords,
    explanationParts,
  };
}

export function executeSmartSearch(
  detections: DetectionObservation[],
  parsed: ParsedSmartQuery
): DetectionObservation[] {
  if (!parsed.rawQuery) return [];

  return detections
    .filter((det) => {
      if (det.verifiedStatus === 'dismissed') return false;

      if (parsed.classes.length > 0) {
        const lbl = det.label.toLowerCase();
        if (!parsed.classes.includes(lbl)) return false;
      }

      if (parsed.colors.length > 0) {
        const col = det.colorProfile.dominantName.toLowerCase();
        if (!parsed.colors.some((c) => col.includes(c) || c.includes(col))) return false;
      }

      if (parsed.cameraIds.length > 0) {
        if (!parsed.cameraIds.some((cid) => det.cameraId.toLowerCase() === cid.toLowerCase())) {
          return false;
        }
      }

      if (parsed.locationTerms.length > 0) {
        const haystack = `${det.location} ${det.cameraId}`.toLowerCase();
        const matchesLoc = parsed.locationTerms.some((term) => {
          const words = term.split(/\s+/).filter(Boolean);
          return words.every((w) => haystack.includes(w));
        });
        if (!matchesLoc) return false;
      }

      if (parsed.minConfidence !== null && det.confidence < parsed.minConfidence) {
        return false;
      }

      if (parsed.timeFilter) {
        const tsMs = new Date(det.timestampIso).getTime();
        if (parsed.timeFilter.afterMs !== undefined && tsMs < parsed.timeFilter.afterMs) {
          return false;
        }
        if (parsed.timeFilter.beforeMs !== undefined && tsMs > parsed.timeFilter.beforeMs) {
          return false;
        }
        if (parsed.timeFilter.exactHourMin) {
          const d = new Date(det.timestampIso);
          const obsMins = d.getHours() * 60 + d.getMinutes();
          const targetMins =
            parsed.timeFilter.exactHourMin.hour * 60 +
            parsed.timeFilter.exactHourMin.minute;
          if (Math.abs(obsMins - targetMins) > 30) return false;
        }
      }

      if (parsed.freeKeywords.length > 0) {
        const fullText = `${det.observationCode} ${det.label} ${det.cameraId} ${det.location} ${det.colorProfile.dominantName} ${det.notes || ''}`.toLowerCase();
        if (!parsed.freeKeywords.every((kw) => fullText.includes(kw))) {
          return false;
        }
      }

      return true;
    })
    .sort((a, b) => b.confidence - a.confidence);
}
