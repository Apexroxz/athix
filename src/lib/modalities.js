export const MODALITIES = {
  weightlifting: {
    id: 'weightlifting',
    label: 'Weightlifting',
    shortLabel: 'Lifting',
    color: '#2F5BFF',
    bg: 'rgba(47, 91, 255, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Volume & Top Set',
  },
  hypertrophy: {
    id: 'hypertrophy',
    label: 'Hypertrophy',
    shortLabel: 'Hypertrophy',
    color: '#818cf8',
    bg: 'rgba(129, 140, 248, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Working Volume',
  },
  crossfit: {
    id: 'crossfit',
    label: 'CrossFit / WOD',
    shortLabel: 'CrossFit',
    color: '#F5C518',
    bg: 'rgba(245, 197, 24, 0.18)',
    direction: 'mixed',
    primaryMetricLabel: 'Score / Time',
  },
  boxing: {
    id: 'boxing',
    label: 'Boxing / Combat',
    shortLabel: 'Boxing',
    color: '#C9252D',
    bg: 'rgba(201, 37, 45, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Rounds & Active Min',
  },
  running: {
    id: 'running',
    label: 'Running / Track',
    shortLabel: 'Running',
    color: '#157A4B',
    bg: 'rgba(21, 122, 75, 0.14)',
    direction: 'lower_is_better',
    primaryMetricLabel: 'Pace & Distance',
  },
  cardio: {
    id: 'cardio',
    label: 'Cardio / Erg',
    shortLabel: 'Cardio',
    color: '#2dd4bf',
    bg: 'rgba(45, 212, 191, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Duration & Output',
  },
  calisthenics: {
    id: 'calisthenics',
    label: 'Calisthenics',
    shortLabel: 'Bodyweight',
    color: '#a78bfa',
    bg: 'rgba(167, 139, 250, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Total Reps / Hold',
  },
  hiit: {
    id: 'hiit',
    label: 'HIIT / Circuit',
    shortLabel: 'HIIT',
    color: '#facc15',
    bg: 'rgba(250, 204, 21, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Rounds & Work Min',
  },
  mobility: {
    id: 'mobility',
    label: 'Mobility / Recovery',
    shortLabel: 'Mobility',
    color: '#94a3b8',
    bg: 'rgba(148, 163, 184, 0.14)',
    direction: 'higher_is_better',
    primaryMetricLabel: 'Duration',
  },
};

export const MODALITY_LIST = Object.values(MODALITIES);

export function getModalityMeta(id) {
  return MODALITIES[id] || MODALITIES.weightlifting;
}

/**
 * Parse mm:ss or hh:mm:ss string into total seconds. Returns null if invalid.
 */
export function parseTimeToSeconds(str) {
  if (typeof str === 'number' && Number.isFinite(str)) return str;
  if (!str || typeof str !== 'string') return null;
  const cleaned = str.trim();
  const match = cleaned.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  if (match[3] !== undefined) {
    return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Reads the time a person types for a run or erg. Bare numbers are minutes:
 * "25" is 25:00, "25.30" is 25:30, "25.5" is 25 and a half minutes.
 */
export function parseDurationInput(str) {
  const clock = parseTimeToSeconds(str);
  if (clock !== null) return clock;
  const cleaned = String(str ?? '').trim().toLowerCase().replace(/\s*(minutes?|mins?|m)$/, '');
  const longClock = cleaned.match(/^(\d{3}):([0-5]\d)$/);
  if (longClock) return Number(longClock[1]) * 60 + Number(longClock[2]);
  const dotted = cleaned.match(/^(\d{1,3})\.([0-5]\d)$/);
  if (dotted) return Number(dotted[1]) * 60 + Number(dotted[2]);
  if (/^\d{1,3}([.,]\d)?$/.test(cleaned)) {
    const secs = Math.round(Number(cleaned.replace(',', '.')) * 60);
    return secs > 0 ? secs : null;
  }
  return null;
}

export function formatSecondsToTime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '—';
  const rounded = Math.round(totalSeconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function convertWeightFromKg(kg, unit) {
  if (!Number.isFinite(kg)) return 0;
  return unit === 'lbs' ? Number((kg * 2.20462).toFixed(1)) : Number(kg.toFixed(1));
}

export function convertWeightToKg(value, unit) {
  if (!Number.isFinite(value)) return 0;
  return unit === 'lbs' ? value / 2.20462 : value;
}

export function convertDistanceFromKm(km, distUnit) {
  if (!Number.isFinite(km)) return 0;
  return distUnit === 'mi' ? Number((km * 0.621371).toFixed(2)) : Number(km.toFixed(2));
}

export function convertDistanceToKm(value, distUnit) {
  if (!Number.isFinite(value)) return 0;
  return distUnit === 'mi' ? value / 0.621371 : value;
}

/** "Day 1: Push day" or "Monday - Push day" read as "Push day". A bare "Day 1" stays. */
export function plainDayTitle(title) {
  const full = String(title || '').trim();
  const short = full
    .replace(/^(mon|tues|wednes|thurs|fri|satur|sun)day\s*[-–—:·/|]\s*/i, '')
    .replace(/^day\s*\d+\s*[-–—:·/|]\s*/i, '')
    .trim();
  return short || full || 'Workout';
}
