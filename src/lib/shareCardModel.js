import { getShortExerciseName } from './exerciseCatalog.js';
import { convertDistanceFromKm, convertWeightFromKg, formatSecondsToTime } from './modalities.js';
import { toLocalDateString } from './db.js';

export const SPORT_COLORS = {
  lifting: '#3b6bff',
  powerlifting: '#3b6bff',
  bodybuilding: '#3b6bff',
  weightlifting: '#3b6bff',
  calisthenics: '#9b72ff',
  boxing: '#ef4444',
  running: '#22c55e',
  cardio: '#22c55e',
  crossfit: '#f59e0b',
  mobility: '#14b8a6',
  default: '#3b6bff',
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
  const mods = new Set();

  for (const item of session?.items || []) {
    if (!item || item.skipped) continue;
    const mod = getEffectiveModality(item, session.modality);
    const sets = (item.sets || []).filter((s) => s && s.done && !s.isWarmup && s.setType !== 'warmup');
    const hasRound = Number(item.rounds) > 0;
    const hasRun = Number(item.distanceKm) > 0 || Number(item.durationSec) > 0;

    if (mod === 'running' || mod === 'cardio') {
      if (hasRun) {
        mods.add('running');
        runDistKm += Number(item.distanceKm) || 0;
        runDurSec += Number(item.durationSec) || 0;
      }
      continue;
    }

    if (mod === 'boxing') {
      const r = hasRound ? Number(item.rounds) : sets.length;
      if (r > 0) {
        mods.add('boxing');
        boxingRounds += r;
      }
      continue;
    }

    if (mod === 'calisthenics') {
      let itemReps = 0;
      let itemHold = 0;
      for (const s of sets) {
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
      boxingRounds += Number(item.rounds);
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
    mods: [...mods],
  };
}

function buildHeroLine(stats, distUnit = 'km') {
  const parts = [];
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
  if (mod === 'boxing') {
    const r = Number(item.rounds) || (item.sets || []).filter((s) => s?.done).length;
    if (r <= 0) return null;
    const dur = Number(item.roundDurationSec) > 0 ? ` · ${formatSecondsToTime(item.roundDurationSec)}` : '';
    return `${r} ${r === 1 ? 'rd' : 'rds'}${dur}`;
  }

  const sets = (item.sets || []).filter((s) => s && s.done && !s.isWarmup && s.setType !== 'warmup');
  if (!sets.length) return null;

  if (mod === 'calisthenics') {
    let bestHold = 0;
    let bestReps = 0;
    let bestW = 0;
    for (const s of sets) {
      if ((Number(s.holdSec) || 0) > bestHold) bestHold = Number(s.holdSec);
      if ((Number(s.reps) || 0) > bestReps) {
        bestReps = Number(s.reps);
        bestW = Number(s.weightKg) || 0;
      }
    }
    if (bestHold > 0) return `${formatSecondsToTime(bestHold)} hold`;
    if (bestReps > 0) {
      if (bestW > 0) return `+${convertWeightFromKg(bestW, weightUnit)} ${weightUnit} × ${bestReps}`;
      return `${bestReps} reps`;
    }
    return null;
  }

  let best = null;
  let bestScore = -1;
  for (const s of sets) {
    const w = Number(s.weightKg) || 0;
    const r = Number(s.reps) || 0;
    if (w <= 0 && r <= 0) continue;
    const score = w > 0 ? w * (1 + Math.min(r, 12) / 30) : r;
    if (score > bestScore) {
      bestScore = score;
      best = { w, r };
    }
  }
  if (!best) return null;
  if (best.w > 0 && best.r > 0) return `${convertWeightFromKg(best.w, weightUnit)} ${weightUnit} × ${best.r}`;
  if (best.w > 0) return `${convertWeightFromKg(best.w, weightUnit)} ${weightUnit}`;
  if (best.r > 0) return `${best.r} reps`;
  return null;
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
  const topExercises = [];
  for (const item of session?.items || []) {
    if (!item || item.skipped) continue;
    const bestLabel = getBestSetLabel(item, session?.modality, weightUnit, distUnit);
    if (!bestLabel) continue;
    const shortName = getShortExerciseName(item.name || '');
    if (!shortName) continue;
    topExercises.push({
      name: shortName,
      bestLabel,
      isPR: prNames.has(String(item.name || '').toLowerCase()),
      color: getSportColor(getEffectiveModality(item, session?.modality)),
    });
    if (topExercises.length >= 3) break;
  }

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
    title: String(session?.dayTitle || 'Workout').trim() || 'Workout',
    dateLabel: session?.localDate || '',
    heroLine,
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
