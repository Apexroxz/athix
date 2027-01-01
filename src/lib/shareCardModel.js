import { getShortExerciseName } from './exerciseCatalog.js';
import { convertDistanceFromKm, convertWeightFromKg, formatSecondsToTime, plainDayTitle } from './modalities.js';
import { toLocalDateString } from './db.js';
import { formatBestSet, isHoldItem, workingSets } from './progress.js';

export const SPORT_COLORS = {
  lifting: '#2F5BFF',
  powerlifting: '#2F5BFF',
  bodybuilding: '#2F5BFF',
  weightlifting: '#2F5BFF',
  calisthenics: '#2F5BFF',
  hypertrophy: '#2F5BFF',
  boxing: '#C9252D',
  hiit: '#C9252D',
  running: '#157A4B',
  cardio: '#157A4B',
  crossfit: '#F5C518',
  mobility: '#545B6E',
  default: '#2F5BFF',
};

export function getSportColor(modality = '') {
  const key = String(modality || '').toLowerCase().trim();
  return SPORT_COLORS[key] || SPORT_COLORS.default;
}

function getEffectiveModality(item, sessionModality) {
  return String(item?.itemModality || sessionModality || 'lifting').toLowerCase().trim();
}

function formatPace(distanceKm, durationSec, distUnit = 'km') {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || !Number.isFinite(durationSec) || durationSec <= 0) {
    return null;
  }
  const dist = convertDistanceFromKm(distanceKm, distUnit);
  if (!dist || dist <= 0) return null;
  const secPerUnit = Math.round(durationSec / dist);
  if (!Number.isFinite(secPerUnit) || secPerUnit <= 0 || secPerUnit > 3600) return null;
  const mins = Math.floor(secPerUnit / 60);
  const secs = String(secPerUnit % 60).padStart(2, '0');
  return `${mins}:${secs}/${distUnit}`;
}

function formatDurationShort(totalMin) {
  const m = Math.round(Number(totalMin) || 0);
  if (m <= 0) return null;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

/**
 * Builds the proportional session trace bars from real `completedAt` timestamps.
 * Returns `[]` (hidden) if fewer than 2 logged working sets have distinct valid timestamps.
 */
export function buildSessionTrace(session) {
  if (!session || !Array.isArray(session.items)) return [];
  const entries = [];
  for (const item of session.items) {
    if (!item || item.skipped) continue;
    const mod = getEffectiveModality(item, session.modality);
    const color = getSportColor(mod);
    const sets = Array.isArray(item.sets) ? item.sets : [];
    for (const s of sets) {
      if (!s || !s.done || s.isWarmup || s.setType === 'warmup') continue;
      const ts = Number(s.completedAt);
      if (!Number.isFinite(ts) || ts <= 0) continue;
      entries.push({
        ts,
        color,
        modality: mod,
        weightKg: Number(s.weightKg) || 0,
        reps: Number(s.reps) || 0,
      });
    }
  }
  if (entries.length < 2) return [];
  entries.sort((a, b) => a.ts - b.ts);
  const minTs = entries[0].ts;
  const maxTs = entries[entries.length - 1].ts;
  const span = maxTs - minTs;
  // Batch-logged sets with identical timestamps cannot form an honest trace
  if (span <= 0) return [];
  const maxW = Math.max(0, ...entries.map((e) => e.weightKg));
  return entries.map((e, i) => ({
    index: i,
    pos: (e.ts - minTs) / span, // 0..1 along timeline (gaps reflect real rest)
    color: e.color,
    heightRatio: maxW > 0 && e.weightKg > 0 ? Math.max(0.42, e.weightKg / maxW) : 0.72,
  }));
}

function summarizeSessionBySport(session) {
  let liftingSets = 0;
  let liftingVolumeKg = 0;
  let runDistKm = 0;
  let runDurSec = 0;
  let boxingRounds = 0;
  let caliReps = 0;
  let caliHoldSec = 0;
  let wodScore = null;
  const mods = new Set();

  for (const item of session?.items || []) {
    if (!item || item.skipped) continue;
    const mod = getEffectiveModality(item, session.modality);
    const sets = workingSets(item);
    const rounds = Number(item.roundsCompleted ?? item.rounds) || 0;
    const hasRound = rounds > 0;
    const hasRun = Number(item.distanceKm) > 0 || Number(item.durationSec) > 0;

    if (mod === 'running' || mod === 'cardio') {
      if (hasRun) {
        mods.add('running');
        runDistKm += Number(item.distanceKm) || 0;
        runDurSec += Number(item.durationSec) || 0;
      }
      continue;
    }

    if (mod === 'crossfit' && item.scoreDisplay) {
      mods.add('crossfit');
      if (!wodScore) wodScore = item.scoreDisplay;
      continue;
    }

    if (mod === 'boxing' || mod === 'hiit') {
      const r = hasRound ? rounds : sets.length;
      if (r > 0) {
        mods.add('boxing');
        boxingRounds += r;
      }
      continue;
    }

    const bodyweightOnly = sets.length > 0 && (isHoldItem(item) || item.isBodyweight) && sets.every((s) => !Number(s.weightKg));
    if (mod === 'calisthenics' || bodyweightOnly) {
      let itemReps = 0;
      let itemHold = 0;
      const hold = isHoldItem(item);
      for (const s of sets) {
        if (hold) {
          itemHold += Number(s.holdSec) > 0 ? Number(s.holdSec) : Number(s.reps) || 0;
          continue;
        }
        itemReps += Number(s.reps) > 0 ? Number(s.reps) : 0;
        itemHold += Number(s.holdSec) > 0 ? Number(s.holdSec) : 0;
      }
      if (itemReps > 0 || itemHold > 0) {
        mods.add('calisthenics');
        caliReps += itemReps;
        caliHoldSec += itemHold;
      }
      continue;
    }

    if (sets.length > 0) {
      mods.add(mod === 'crossfit' ? 'crossfit' : 'lifting');
      liftingSets += sets.length;
      for (const s of sets) {
        const w = Number(s.weightKg) || 0;
        const r = Number(s.reps) || 0;
        if (w > 0 && r > 0) liftingVolumeKg += w * r;
      }
    } else if (hasRound) {
      mods.add('crossfit');
      boxingRounds += rounds;
    }
  }

  return {
    liftingSets,
    liftingVolumeKg,
    runDistKm,
    runDurSec,
    boxingRounds,
    caliReps,
    caliHoldSec,
    wodScore,
    mods: [...mods],
  };
}

function buildHeroLine(stats, distUnit = 'km') {
  const parts = [];
  if (stats.wodScore) parts.push(`Score ${stats.wodScore}`);
  if (stats.liftingSets > 0) {
    parts.push(`${stats.liftingSets} ${stats.liftingSets === 1 ? 'set' : 'sets'}`);
  }
  if (stats.boxingRounds > 0) {
    parts.push(`${stats.boxingRounds} ${stats.boxingRounds === 1 ? 'round' : 'rounds'}`);
  }
  if (stats.runDistKm > 0) {
    const dist = convertDistanceFromKm(stats.runDistKm, distUnit);
    if (dist > 0) {
      const distStr = `${Number(dist.toFixed(1))} ${distUnit}`;
      const pace = stats.mods.length === 1 ? formatPace(stats.runDistKm, stats.runDurSec, distUnit) : null;
      parts.push(pace ? `${distStr} · ${pace}` : distStr);
    }
  } else if (stats.runDurSec > 0 && stats.mods.length === 1) {
    parts.push(formatSecondsToTime(stats.runDurSec));
  }
  if (stats.caliHoldSec > 0 && stats.caliReps === 0) {
    parts.push(`${formatSecondsToTime(stats.caliHoldSec)} hold`);
  } else if (stats.caliReps > 0) {
    parts.push(`${stats.caliReps} ${stats.caliReps === 1 ? 'rep' : 'reps'}`);
  }

  if (parts.length === 0) return 'Showed up.';
  if (parts.length === 1 && stats.mods.length === 1 && stats.mods[0] === 'running') {
    return parts[0];
  }
  if (stats.wodScore && parts.length === 1) return parts[0];
  if (parts.length === 1) return `${parts[0]}. Showed up.`;
  return `${parts.slice(0, 2).join(' · ')}.`;
}

function getBestSetLabel(item, sessionModality, weightUnit = 'kg', distUnit = 'km') {
  const mod = getEffectiveModality(item, sessionModality);
  if (mod === 'running' || mod === 'cardio') {
    const d = Number(item.distanceKm) || 0;
    const t = Number(item.durationSec) || 0;
    const bits = [];
    if (d > 0) bits.push(`${Number(convertDistanceFromKm(d, distUnit).toFixed(1))} ${distUnit}`);
    if (t > 0) bits.push(formatSecondsToTime(t));
    return bits.join(' · ') || null;
  }
  if (mod === 'crossfit' && item.scoreDisplay) {
    return `${item.scoreDisplay}${item.scaling === 'Scaled' ? ' scaled' : ''}`;
  }
  if (mod === 'boxing' || mod === 'hiit') {
    const r = Number(item.roundsCompleted ?? item.rounds) || workingSets(item).length;
    if (r <= 0) return null;
    const roundSec = Number(item.roundDurationSec) || (Number(item.roundMin) || 0) * 60;
    return `${r} ${r === 1 ? 'rd' : 'rds'}${roundSec > 0 ? ` · ${formatSecondsToTime(roundSec)}` : ''}`;
  }
  if (mod === 'mobility') return Number(item.durationMin) > 0 ? `${item.durationMin} min` : null;
  return formatBestSet(item, weightUnit);
}

/** The one big number on the card, with its unit. */
function buildHero(stats, distUnit) {
  const n = (v) => Number(v.toFixed(2));
  if (stats.wodScore) return { value: String(stats.wodScore), unit: 'score' };
  const only = stats.mods.length === 1 ? stats.mods[0] : null;
  if (stats.runDistKm > 0 && (only === 'running' || stats.liftingSets === 0)) {
    const pace = formatPace(stats.runDistKm, stats.runDurSec, distUnit);
    return { value: `${n(convertDistanceFromKm(stats.runDistKm, distUnit))}`, unit: pace && only ? `${distUnit} at ${pace}` : distUnit };
  }
  if (stats.boxingRounds > 0 && stats.liftingSets === 0) {
    return { value: String(stats.boxingRounds), unit: stats.boxingRounds === 1 ? 'round' : 'rounds' };
  }
  if (stats.liftingSets > 0) return { value: String(stats.liftingSets), unit: stats.liftingSets === 1 ? 'working set' : 'working sets' };
  if (stats.caliReps > 0) return { value: String(stats.caliReps), unit: 'reps' };
  if (stats.caliHoldSec > 0) return { value: formatSecondsToTime(stats.caliHoldSec), unit: 'held' };
  if (stats.runDurSec > 0) return { value: formatSecondsToTime(stats.runDurSec), unit: 'moving' };
  return { value: 'Done', unit: 'showed up' };
}

export function buildWeekDays(allSessions = [], referenceDate = null) {
  const ref = referenceDate ? new Date(`${referenceDate}T12:00:00`) : new Date();
  const dayOfWeek = ref.getDay(); // 0=Sun..6=Sat
  const diffToMon = (dayOfWeek + 6) % 7;
  const mon = new Date(ref);
  mon.setDate(ref.getDate() - diffToMon);

  const byDate = new Map();
  for (const s of allSessions || []) {
    if (!s || s.status !== 'completed' || !s.localDate) continue;
    const prev = byDate.get(s.localDate);
    if (!prev) byDate.set(s.localDate, s.modality || 'lifting');
  }

  const labels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(mon);
    d.setDate(mon.getDate() + i);
    const key = toLocalDateString(d);
    const mod = byDate.get(key) || null;
    days.push({
      label: labels[i],
      date: key,
      active: Boolean(mod),
      color: mod ? getSportColor(mod) : null,
    });
  }
  return days;
}

/**
 * Pure data builder for Athix's redesigned share cards:
 * - `today` ("Today's Work")
 * - `pr` ("New Best" — ONLY when a real PR exists)
 * - `week` ("My Week" — 7 day squares)
 */
export function buildShareCardData({
  session,
  rows = [],
  allSessions = [],
  weekStreak = 0,
  weightUnit = 'kg',
  distUnit = 'km',
}) {
  const stats = summarizeSessionBySport(session);
  const prRow = (rows || []).find((r) => r && (r.isPr || r.isPR) && !r.skipped && r.name) || null;
  const hasRealPR = Boolean(prRow);

  const prNames = new Set((rows || []).filter((r) => r && (r.isPr || r.isPR)).map((r) => String(r.name || '').toLowerCase()));
  const allExercises = [];
  for (const item of session?.items || []) {
    if (!item || item.skipped) continue;
    const bestLabel = getBestSetLabel(item, session?.modality, weightUnit, distUnit);
    if (!bestLabel) continue;
    const shortName = getShortExerciseName(item.name || '');
    if (!shortName) continue;
    allExercises.push({
      name: shortName,
      bestLabel,
      isPR: prNames.has(String(item.name || '').toLowerCase()),
      color: getSportColor(getEffectiveModality(item, session?.modality)),
    });
  }

  // Records first, then workout order.
  const ranked = [...allExercises].sort((a, b) => Number(b.isPR) - Number(a.isPR));
  const topExercises = ranked.slice(0, 3);

  const trace = buildSessionTrace(session);
  const rawDurMin = Number(session?.durationMin) > 0 ? Number(session.durationMin) : Number(session?.metrics?.totalDurationMin) || 0;
  const durationLabel = formatDurationShort(rawDurMin);
  const heroLine = buildHeroLine(stats, distUnit);
  const weekDays = buildWeekDays(allSessions, session?.localDate || null);
  const weekActiveCount = weekDays.filter((d) => d.active).length;

  const availableTypes = ['today'];
  if (hasRealPR) availableTypes.push('pr');
  availableTypes.push('week');

  // Strict zero/negative/baseline/effort suppression
  const safeVolume =
    stats.liftingVolumeKg > 0 ? Math.round(convertWeightFromKg(stats.liftingVolumeKg, weightUnit)) : null;

  return {
    availableTypes,
    defaultType: 'today',
    hasRealPR,
    prRow,
    title: plainDayTitle(session?.dayTitle),
    dateLabel: session?.localDate
      ? new Date(`${session.localDate}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
      : '',
    heroLine,
    hero: buildHero(stats, distUnit),
    exercises: ranked.slice(0, 6),
    moreCount: Math.max(0, allExercises.length - 6),
    durationLabel,
    volumeLabel: safeVolume && safeVolume > 0 ? `${safeVolume.toLocaleString()} ${weightUnit}` : null,
    trace,
    topExercises,
    weekDays,
    weekActiveCount,
    weekStreak: Number(weekStreak) > 0 ? Number(weekStreak) : null,
    accentColor: stats.mods.length === 1 ? getSportColor(stats.mods[0]) : SPORT_COLORS.lifting,
    sportCount: stats.mods.length,
    signature: 'Same work. Better you.',
  };
}
