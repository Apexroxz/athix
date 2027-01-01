/**
 * Pure sports-science helpers grounded in /docs/sports-science/.
 * All values are optional and never invented — null is returned when inputs are missing.
 */

export const DEFAULT_MUSCLE_LANDMARKS = {
  chest: { label: 'Chest', mev: 8, mav: 14, mrv: 20 },
  back: { label: 'Back', mev: 10, mav: 16, mrv: 22 },
  shoulders: { label: 'Shoulders', mev: 8, mav: 14, mrv: 20 },
  quads: { label: 'Quads', mev: 8, mav: 14, mrv: 20 },
  hamstrings: { label: 'Hamstrings', mev: 6, mav: 10, mrv: 16 },
  glutes: { label: 'Glutes', mev: 4, mav: 10, mrv: 16 },
  biceps: { label: 'Biceps', mev: 6, mav: 12, mrv: 18 },
  triceps: { label: 'Triceps', mev: 6, mav: 10, mrv: 16 },
  calves: { label: 'Calves', mev: 6, mav: 12, mrv: 18 },
  core: { label: 'Core', mev: 4, mav: 10, mrv: 16 },
};

export const SET_TYPES = [
  { id: 'straight', label: 'Straight' },
  { id: 'warmup', label: 'Warm-up' },
  { id: 'superset', label: 'Superset' },
  { id: 'drop', label: 'Drop set' },
  { id: 'myorep', label: 'Myorep' },
];

export const PHASE_TAGS = [
  { id: 'accumulation', label: 'Build' },
  { id: 'deload', label: 'Deload' },
  { id: 'peak', label: 'Peak' },
  { id: 'maintenance', label: 'Maintain' },
];

/**
 * Foster Session-RPE internal load (arbitrary units).
 * Returns null if either sessionRpe (1..10) or durationMin (>0) is missing.
 */
export function computeSessionRpeLoad(sessionRpe, durationMin) {
  const rpe = Number(sessionRpe);
  const dur = Number(durationMin);
  if (!Number.isFinite(rpe) || rpe < 1 || rpe > 10) return null;
  if (!Number.isFinite(dur) || dur <= 0) return null;
  return Math.round(rpe * dur);
}

/**
 * Effective working-set weight factor for RP volume counting.
 * Warm-ups count 0; straight/superset count 1; drop sets and myoreps count 0.5
 * so mini-sets aren't blindly equated to full straight working sets.
 */
export function getSetVolumeWeight(set) {
  if (!set || set.isWarmup || set.setType === 'warmup') return 0;
  if (set.setType === 'drop' || set.setType === 'myorep') return 0.5;
  return 1;
}

/**
 * Descriptive 7-day acute vs. 28-day chronic rolling sRPE load trend.
 * Per NSCA's Essentials of Sport Science (Ch. 2, pp. 22-23), we do NOT emit
 * an ACWR injury-risk alarm due to mathematical coupling & poor predictive validity.
 */
export function computeRollingLoadTrend(allSessions = [], refDateStr = null) {
  const completed = (allSessions || []).filter((s) => s && s.status === 'completed');
  const parseLocal = (str) => {
    const [y, m, d] = String(str || '').split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  };
  const ref = refDateStr ? parseLocal(refDateStr) : new Date();
  if (!ref) return null;
  ref.setHours(12, 0, 0, 0);

  let acute7d = 0;
  let chronic28d = 0;
  let sessionsWithLoad7d = 0;
  let sessionsWithLoad28d = 0;
  let oldestLoadDays = 0;

  for (const s of completed) {
    const d = parseLocal(s.localDate);
    if (!d) continue;
    const diffDays = Math.round((ref.getTime() - d.getTime()) / 86400000);
    if (diffDays < 0 || diffDays >= 28) continue;

    const load =
      Number.isFinite(Number(s.sRpeLoad)) && Number(s.sRpeLoad) > 0
        ? Number(s.sRpeLoad)
        : computeSessionRpeLoad(s.sessionRpe, s.manualDurationMin ?? s.summary?.durationMin ?? s.durationMin);

    if (load === null) continue;
    chronic28d += load;
    oldestLoadDays = Math.max(oldestLoadDays, diffDays);
    sessionsWithLoad28d += 1;
    if (diffDays < 7) {
      acute7d += load;
      sessionsWithLoad7d += 1;
    }
  }

  if (sessionsWithLoad28d === 0) {
    return {
      hasData: false,
      acute7d: 0,
      chronicWeeklyAvg: 0,
      chronic28d: 0,
      sessionsWithLoad7d: 0,
      sessionsWithLoad28d: 0,
      deltaPct: null,
      note: 'Log session effort (1–10) after workouts to see your load trend.',
    };
  }

  const chronicWeeklyAvg = Math.round(chronic28d / 4);
  const deltaPct =
    chronicWeeklyAvg > 0 && sessionsWithLoad28d >= 4 && oldestLoadDays >= 20
      ? Math.round(((acute7d - chronicWeeklyAvg) / chronicWeeklyAvg) * 100)
      : null;

  let note = 'Building your 4-week baseline.';
  if (deltaPct !== null) {
    if (deltaPct > 20) note = 'Higher than your 4-week average — check sleep & recovery.';
    else if (deltaPct < -20) note = 'Lighter week than your 4-week average.';
    else note = 'Steady with your 4-week average.';
  }

  // Descriptive uncoupled EWMA (42-day CTL / 7-day ATL) gated behind >=70% sRPE tagging.
  // Intentionally NOT a calibrated Banister PR predictor or ACWR injury alarm.
  let ewma = null;
  let completed42d = 0;
  let tagged42d = 0;
  const loadByDayOffset = new Map();
  for (const s of completed) {
    const d = parseLocal(s.localDate);
    if (!d) continue;
    const diffDays = Math.round((ref.getTime() - d.getTime()) / 86400000);
    if (diffDays < 0 || diffDays >= 42) continue;
    completed42d += 1;
    const load =
      Number.isFinite(Number(s.sRpeLoad)) && Number(s.sRpeLoad) > 0
        ? Number(s.sRpeLoad)
        : computeSessionRpeLoad(s.sessionRpe, s.manualDurationMin ?? s.summary?.durationMin ?? s.durationMin);
    if (load !== null) {
      tagged42d += 1;
      loadByDayOffset.set(diffDays, (loadByDayOffset.get(diffDays) || 0) + load);
    }
  }
  const taggedPct42d = completed42d > 0 ? Math.round((tagged42d / completed42d) * 100) : 0;
  if (tagged42d >= 6 && taggedPct42d >= 70) {
    const alphaCtl = 2 / (42 + 1);
    const alphaAtl = 2 / (7 + 1);
    let ctl = 0;
    let atl = 0;
    for (let offset = 41; offset >= 0; offset -= 1) {
      const dayLoad = loadByDayOffset.get(offset) || 0;
      ctl = ctl + alphaCtl * (dayLoad - ctl);
      atl = atl + alphaAtl * (dayLoad - atl);
    }
    ewma = {
      ctl: Math.round(ctl),
      atl: Math.round(atl),
      balance: Math.round(ctl - atl),
      taggedSessions: tagged42d,
      taggedPct: taggedPct42d,
    };
  }

  return {
    hasData: true,
    acute7d: Math.round(acute7d),
    chronicWeeklyAvg,
    chronic28d: Math.round(chronic28d),
    sessionsWithLoad7d,
    sessionsWithLoad28d,
    deltaPct,
    note,
    ewma,
  };
}

/**
 * Bompa energy-system classification (AL / LA / O2 / mixed).
 */
export function classifyEnergySystem(items = [], fallbackModality = 'weightlifting') {
  const tags = new Set();
  for (const it of items || []) {
    if (it?.skipped) continue;
    const mod = it?.itemModality || fallbackModality;
    if (mod === 'running' || mod === 'cardio') {
      tags.add('O2');
    } else if (mod === 'boxing' || mod === 'hiit' || mod === 'crossfit') {
      tags.add('LA');
    } else if (mod === 'weightlifting' || mod === 'hypertrophy' || mod === 'calisthenics') {
      const doneSets = (it?.sets || []).filter((s) => s.done && !s.isWarmup && s.reps);
      const avgReps = doneSets.length
        ? doneSets.reduce((sum, s) => sum + Number(s.reps || 0), 0) / doneSets.length
        : 0;
      tags.add(avgReps > 0 && avgReps <= 5 ? 'AL' : 'LA');
    }
  }
  if (tags.size === 0) return 'mixed';
  if (tags.size === 1) return Array.from(tags)[0];
  return 'mixed';
}

/**
 * Maffetone 180 Formula for maximum aerobic training HR (bpm).
 * category: 'a' (-10 major illness/meds), 'b' (-5 injury/inconsistent), 'c' (0), 'd' (+5 >2yr consistent).
 */
export function computeMafTargetHr(age, category = 'c') {
  const a = Number(age);
  if (!Number.isFinite(a) || a < 10 || a > 100) return null;
  if (a <= 16) return { target: 165, zoneLow: 155, zoneHigh: 165 };
  const adjMap = { a: -10, b: -5, c: 0, d: 5 };
  const adj = adjMap[category] ?? 0;
  const target = Math.round(180 - a + adj);
  return { target, zoneLow: target - 10, zoneHigh: target };
}

/**
 * Bompa-inspired rest-interval suggestion (seconds) by modality & rep range.
 */
export function computeRestSuggestionSec({ modality = 'weightlifting', targetReps = null, isCompound = false } = {}) {
  if (modality === 'boxing' || modality === 'hiit') return 60;
  if (modality === 'running' || modality === 'cardio') return 90;
  const reps = Number(targetReps);
  if (isCompound || (Number.isFinite(reps) && reps > 0 && reps <= 5)) return 180;
  if (Number.isFinite(reps) && reps >= 12) return 75;
  return 90;
}

/**
 * Check if an exercise's intra-session order shifted noticeably vs. previous session.
 * Returns { shifted, prevOrder, curOrder, label } or null.
 */
export function getOrderShiftNotice(curOrderIndex, prevOrderIndex) {
  if (!Number.isFinite(curOrderIndex) || !Number.isFinite(prevOrderIndex)) return null;
  const diff = curOrderIndex - prevOrderIndex;
  if (diff >= 2) {
    return {
      shifted: true,
      direction: 'later',
      prevOrder: prevOrderIndex + 1,
      curOrder: curOrderIndex + 1,
      label: `Order #${curOrderIndex + 1} (was #${prevOrderIndex + 1}) — fatigue may lower load`,
    };
  }
  if (diff <= -2) {
    return {
      shifted: true,
      direction: 'earlier',
      prevOrder: prevOrderIndex + 1,
      curOrder: curOrderIndex + 1,
      label: `Order #${curOrderIndex + 1} (was #${prevOrderIndex + 1}) — fresher order`,
    };
  }
  return null;
}

/**
 * Summarize optional 4-item readiness check-in (each 1..5: sleep, soreness, energy, stress).
 * Note: soreness and stress are stored as higher = feeling BETTER (1 low, 5 great) for simple UI tapping.
 */
export function summarizeReadiness(readiness) {
  if (!readiness || typeof readiness !== 'object') return null;
  const vals = [readiness.sleep, readiness.soreness, readiness.energy, readiness.stress]
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  if (vals.length === 0) return null;
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  let status = 'Ready';
  if (avg < 2.6) status = 'Take it easy';
  else if (avg < 3.6) status = 'Moderate';
  return { avg: Math.round(avg * 10) / 10, status, count: vals.length };
}

/**
 * Checks whether the athlete logged a significant run (>=5 km) the day before
 * a session that contains heavy lower-body lifts (squat, deadlift, RDL, leg press).
 */
export function detectPriorDayRunInterference(latestSession, allSessions = []) {
  if (!latestSession?.localDate) return null;
  const hasLowerLift = (latestSession.items || []).some((it) => {
    if (it?.skipped || it?.isWarmup) return false;
    return /\b(squat|deadlift|rdl|leg press|lunge|split squat|hack)\b/i.test(String(it?.name || ''));
  });
  if (!hasLowerLift) return null;

  const parseDate = (str) => {
    const [y, m, d] = String(str || '').split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d, 12, 0, 0, 0) : null;
  };
  const latestDt = parseDate(latestSession.localDate);
  if (!latestDt) return null;

  for (const s of allSessions || []) {
    if (!s || s.id === latestSession.id || s.status !== 'completed') continue;
    const sDt = parseDate(s.localDate);
    if (!sDt) continue;
    const diffDays = Math.round((latestDt.getTime() - sDt.getTime()) / 86400000);
    if (diffDays !== 1) continue;
    const runKm = (s.items || []).reduce((sum, it) => {
      if (it?.skipped) return sum;
      const mod = it?.itemModality || s.modality;
      return mod === 'running' ? sum + (Number(it.distanceKm) || 0) : sum;
    }, 0);
    if (runKm >= 5) {
      return `Logged ${Number(runKm.toFixed(1))} km running the day before — lower-body fatigue may affect output.`;
    }
  }
  return null;
}

/**
 * Flags earlier completed session(s) logged on the same day (two-a-days)
 * so PM sessions account for AM systemic/local fatigue.
 */
export function detectSameDayInterference(latestSession, allSessions = []) {
  if (!latestSession?.localDate) return null;
  const latestTs = Number(latestSession.timestamp || latestSession.finishedAt || 0);
  const earlierToday = (allSessions || []).filter((s) => {
    if (!s || s.id === latestSession.id || s.status !== 'completed') return false;
    if (s.localDate !== latestSession.localDate) return false;
    const sTs = Number(s.timestamp || s.finishedAt || 0);
    return latestTs > 0 && sTs > 0 && sTs < latestTs;
  });
  if (earlierToday.length === 0) return null;
  const n = earlierToday.length + 1;
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  const titles = earlierToday.map((s) => s.dayTitle || 'earlier workout').join(', ');
  return `${n}${suffix} session today (after ${titles}) — earlier fatigue may lower output.`;
}

/**
 * Generates an offline RP/Bompa-inspired 4-to-6 week mesocycle volume ramp
 * (MEV -> MAV -> Peak -> Deload at ~55-60% volume per Zatsiorsky rule of 60%).
 */
export function buildMesocyclePlan({ weeks = 5, baseSets = 10, peakSets = 16 } = {}) {
  const w = Math.min(6, Math.max(4, Math.round(Number(weeks) || 5)));
  const start = Math.max(4, Math.round(Number(baseSets) || 10));
  const peak = Math.max(start, Math.round(Number(peakSets) || 16));
  const buildWeeks = w - 1;
  const plan = [];

  for (let i = 0; i < w; i += 1) {
    if (i === w - 1) {
      plan.push({
        week: i + 1,
        phase: 'Deload',
        setsPerMuscle: Math.max(4, Math.round(start * 0.6)),
        targetRir: '3–4',
      });
    } else {
      const ratio = buildWeeks > 1 ? i / (buildWeeks - 1) : 1;
      const sets = Math.round(start + (peak - start) * ratio);
      const isPeak = i === buildWeeks - 1;
      plan.push({
        week: i + 1,
        phase: isPeak ? 'Peak' : 'Build',
        setsPerMuscle: sets,
        targetRir: isPeak ? '0–1' : i === 0 ? '2–3' : '1–2',
      });
    }
  }
  return plan;
}

/**
 * Returns sport-specific UX defaults based on the user's primary training focus.
 */
export function getFocusDefaults(focusInput) {
  const first = Array.isArray(focusInput) ? focusInput[0] : focusInput;
  const f = String(first || 'Strength').toLowerCase();

  if (f.includes('box') || f.includes('combat')) {
    return {
      key: 'boxing',
      defaultRestSec: 60,
      defaultEffortScale: 'rpe',
      wrapHeroMetric: 'rounds',
      mesocycleNote: 'Fight-camp ramp: build volume, sharpen speed, taper before sparring/bouts.',
    };
  }
  if (f.includes('run')) {
    return {
      key: 'running',
      defaultRestSec: 90,
      defaultEffortScale: 'rpe',
      wrapHeroMetric: 'distance',
      mesocycleNote: 'Aerobic base ramp: keep easy runs in your MAF 180 zone, step down every 4th week.',
    };
  }
  if (f.includes('crossfit')) {
    return {
      key: 'crossfit',
      defaultRestSec: 90,
      defaultEffortScale: 'rpe',
      wrapHeroMetric: 'sessions',
      mesocycleNote: 'Mixed-modal ramp: alternate high-intensity metcons with strength & recovery days.',
    };
  }
  if (f.includes('hybrid')) {
    return {
      key: 'hybrid',
      defaultRestSec: 90,
      defaultEffortScale: 'rir',
      wrapHeroMetric: 'volume',
      mesocycleNote: 'Balanced build: separate heavy lower-body lifts from hard running/sparring days.',
    };
  }
  return {
    key: 'strength',
    defaultRestSec: 180,
    defaultEffortScale: 'rpe',
    wrapHeroMetric: 'volume',
    mesocycleNote: 'Build → Peak → ~60% Deload. Keep lifts stable across the block.',
  };
}

/**
 * Calisthenics isometric progression tier ranking (Overcoming Gravity framework).
 */
export const PROGRESSION_TIER_RANK = {
  tuck: 1,
  'adv tuck': 2,
  'advanced tuck': 2,
  'single leg': 3,
  'one leg': 3,
  straddle: 4,
  full: 5,
};

export function getProgressionTierRank(tier) {
  const key = String(tier || '').trim().toLowerCase();
  return PROGRESSION_TIER_RANK[key] || 0;
}

export function computeTotalHoldTimeSec(sets = []) {
  return (sets || [])
    .filter((s) => !s?.isWarmup)
    .reduce((sum, s) => sum + (Number(s?.holdSec) || 0), 0);
}

export function getBestProgressionTier(sets = []) {
  let best = '';
  let bestRank = 0;
  for (const s of sets || []) {
    if (s?.isWarmup || !s?.progressionTier) continue;
    const rank = getProgressionTierRank(s.progressionTier);
    if (rank > bestRank) {
      bestRank = rank;
      best = s.progressionTier;
    }
  }
  return best;
}

export function compareCalisthenicsProgression(currItem, prevItem) {
  const currTier = getBestProgressionTier(currItem?.sets) || currItem?.progressionTier || '';
  const prevTier = getBestProgressionTier(prevItem?.sets) || prevItem?.progressionTier || '';
  const currRank = getProgressionTierRank(currTier);
  const prevRank = getProgressionTierRank(prevTier);
  const currHoldSec = computeTotalHoldTimeSec(currItem?.sets);
  const prevHoldSec = computeTotalHoldTimeSec(prevItem?.sets);

  if (currRank > 0 && prevRank > 0 && currRank > prevRank) {
    return {
      status: 'level_up',
      isImproved: true,
      isDeclined: false,
      currTier,
      prevTier,
      currHoldSec,
      prevHoldSec,
      label: `Level up: ${prevTier} → ${currTier}`,
    };
  }
  if (currRank > 0 && prevRank > 0 && currRank < prevRank) {
    return {
      status: 'tier_down',
      isImproved: false,
      isDeclined: false,
      currTier,
      prevTier,
      currHoldSec,
      prevHoldSec,
      label: `${prevTier} → ${currTier} (easier leverage)`,
    };
  }
  if (currHoldSec > 0 && prevHoldSec > 0) {
    const diff = currHoldSec - prevHoldSec;
    return {
      status: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      isImproved: diff > 0,
      isDeclined: diff < 0,
      currTier,
      prevTier,
      currHoldSec,
      prevHoldSec,
      diffSec: diff,
      label: `${diff >= 0 ? '+' : ''}${diff}s hold${currTier ? ` (${currTier})` : ''}`,
    };
  }
  return null;
}

/**
 * Boxing work-to-rest ratio and round fade detection.
 * Based on combat sports monitoring research (sRPE + Kamandulis et al. W:R protocols).
 */
export function computeBoxingWorkRestRatio(roundMin = 3, roundRestSec = 60) {
  const workSec = Math.max(1, Math.round((Number(roundMin) || 3) * 60));
  const restSec = Math.max(0, Math.round(Number(roundRestSec ?? 60)));
  if (restSec === 0) {
    return { ratioText: 'No rest', workSec, restSec: 0, factor: 1.5 };
  }
  const ratio = workSec / restSec;
  const ratioText =
    ratio >= 1
      ? `${Number(ratio.toFixed(1)).toString().replace(/\.0$/, '')}:1`
      : `1:${Number((1 / ratio).toFixed(1)).toString().replace(/\.0$/, '')}`;
  const factor = Number((workSec / (workSec + restSec)).toFixed(2));
  return { ratioText, workSec, restSec, factor };
}

/**
 * CrossFit RPM, work density, and EMOM consistency helpers.
 */
export function parseAmrapScore(scoreStr = '') {
  const m = String(scoreStr || '').trim().match(/^(\d+)(?:\s*\+\s*(\d+))?$/);
  if (!m) return null;
  return {
    rounds: Number(m[1]) || 0,
    extraReps: Number(m[2]) || 0,
  };
}

export function computeCrossFitMetrics({
  wodFormat = '',
  scoreDisplay = '',
  timeCapMin = null,
  repsPerRound = null,
  emomHits = null,
  totalVolumeKg = 0,
  durationMin = 0,
} = {}) {
  const fmt = String(wodFormat || '').toUpperCase();
  const out = {
    rpm: null,
    workDensityKgPerMin: null,
    emomConsistencyPct: null,
    emomText: null,
  };

  const activeMin = Number(durationMin) > 0 ? Number(durationMin) : Number(timeCapMin) > 0 ? Number(timeCapMin) : 0;
  if (fmt === 'AMRAP' && activeMin > 0 && Number(repsPerRound) > 0) {
    const parsed = parseAmrapScore(scoreDisplay);
    if (parsed) {
      const totalReps = parsed.rounds * Number(repsPerRound) + parsed.extraReps;
      out.rpm = Number((totalReps / activeMin).toFixed(1));
    }
  }
  if (activeMin > 0 && Number(totalVolumeKg) > 0) {
    out.workDensityKgPerMin = Math.round(Number(totalVolumeKg) / activeMin);
  }
  if (Array.isArray(emomHits) && emomHits.length > 0) {
    const hits = emomHits.filter(Boolean).length;
    out.emomConsistencyPct = Math.round((hits / emomHits.length) * 100);
    out.emomText = `${hits}/${emomHits.length} min`;
  }
  return out;
}

/**
 * Polarized 80/20 running intensity distribution (Seiler 3-zone physiological model).
 * Zone 1 = Easy/LIT (below VT1), Zone 2 = Moderate/Grey Zone (VT1-VT2), Zone 3 = Hard/HIT (above VT2).
 */
export function inferRunZone(item = {}) {
  const explicit = Number(item?.runZone);
  if (explicit === 1 || explicit === 2 || explicit === 3) return explicit;
  const text = `${item?.runType || ''} ${item?.name || ''}`.toLowerCase();
  if (/\b(interval|sprint|hill|vo2|track|repeat|fartlek|race|hard)\b/.test(text)) return 3;
  if (/\b(tempo|threshold|steady|moderate|progression)\b/.test(text)) return 2;
  return 1;
}

/** True when the runner chose an effort, or the run's name says it. */
export function hasRunEffort(item = {}) {
  if ([1, 2, 3].includes(Number(item?.runZone)) || String(item?.runType || '').trim()) return true;
  return inferRunZone(item) !== 1 || /\b(easy|recovery|long|jog)\b/i.test(item?.name || '');
}

/** Share of running time at each effort. Runs with no effort chosen are left out of the split. */
export function computeRunningPolarizedMix(sessions = []) {
  const minutes = { 1: 0, 2: 0, 3: 0 };
  let untaggedMin = 0;
  for (const s of sessions || []) {
    if (s?.status === 'skipped') continue;
    for (const item of s?.items || []) {
      if (item?.skipped) continue;
      const mod = item?.itemModality || s?.modality;
      if (mod !== 'running' && mod !== 'cardio') continue;
      const dur = Number(item?.durationMin) || (Number(item?.durationSec) > 0 ? Number(item.durationSec) / 60 : 0);
      if (dur <= 0) continue;
      if (hasRunEffort(item)) minutes[inferRunZone(item)] += dur;
      else untaggedMin += dur;
    }
  }
  const round = (n) => Number(n.toFixed(1));
  const totalMin = round(minutes[1] + minutes[2] + minutes[3]);
  const pct = (n) => (totalMin > 0 ? Math.round((n / totalMin) * 100) : 0);
  const zone1Pct = pct(minutes[1]);
  const zone3Pct = pct(minutes[3]);
  const zone2Pct = totalMin > 0 ? Math.max(0, 100 - zone1Pct - zone3Pct) : 0;
  return {
    zone1Min: round(minutes[1]),
    zone2Min: round(minutes[2]),
    zone3Min: round(minutes[3]),
    zone1Pct,
    zone2Pct,
    zone3Pct,
    totalMin,
    untaggedMin: round(untaggedMin),
    isPolarized: totalMin > 0 && zone1Pct >= 70 && zone2Pct <= 20,
  };
}

export function computeIntervalPaceSecPerKm({ repeats, distancePerRepM, totalWorkSec }) {
  const totalKm = (Number(repeats) * Number(distancePerRepM)) / 1000;
  const sec = Number(totalWorkSec);
  if (!(totalKm > 0) || !(sec > 0)) return null;
  return Math.round(sec / totalKm);
}

/**
 * Computes objective intra-session work density and same-exercise rest drift
 * from per-set `completedAt` epoch ms timestamps.
 * Returns null for batch-logged sets (identical timestamps), <2 done sets,
 * or missing timestamp data — zero invented values.
 */
export function computeIntraSessionDensity(item, { bodyweightKg = 0, maxRestSec = 600 } = {}) {
  if (!item || item.skipped || item.isWarmup || !Array.isArray(item.sets)) return null;

  const capSec = Number.isFinite(Number(maxRestSec)) && Number(maxRestSec) > 0 ? Number(maxRestSec) : 600;
  const validSets = item.sets
    .filter((s) => {
      if (!s || !s.done || s.isWarmup || s.setType === 'warmup') return false;
      const ts = Number(s.completedAt);
      return Number.isFinite(ts) && ts > 0;
    })
    .map((s) => ({ ...s, _ts: Math.round(Number(s.completedAt)) }))
    .sort((a, b) => a._ts - b._ts);

  const uniqueTs = new Set(validSets.map((s) => s._ts));
  if (uniqueTs.size < 2) return null;

  const validRestIntervals = [];
  let excludedOutlierCount = 0;
  for (let i = 1; i < validSets.length; i += 1) {
    const deltaSec = (validSets[i]._ts - validSets[i - 1]._ts) / 1000;
    if (deltaSec <= 0) continue; // ignore simultaneous batch stamps
    if (deltaSec > capSec) {
      excludedOutlierCount += 1;
      continue;
    }
    validRestIntervals.push(Math.round(deltaSec));
  }

  const activeSpanSec = validRestIntervals.reduce((sum, sec) => sum + sec, 0);
  const bw = Number(bodyweightKg) || Number(item.bodyweightKg) || 0;
  const getSetLoad = (s) => {
    const rawW = Number(s?.weightKg) || 0;
    if (item.isBodyweight) return Math.max(0, bw + rawW);
    return Math.max(0, rawW);
  };

  let totalReps = 0;
  let totalVolumeKg = 0;
  for (const s of validSets) {
    const reps = Number(s.reps) || 0;
    const subReps = Array.isArray(s.subSets) ? s.subSets.reduce((a, sub) => a + (Number(sub?.reps) || 0), 0) : 0;
    const subVol = Array.isArray(s.subSets)
      ? s.subSets.reduce((a, sub) => a + getSetLoad(sub) * (Number(sub?.reps) || 0), 0)
      : 0;
    totalReps += reps + subReps;
    totalVolumeKg += getSetLoad(s) * reps + subVol;
  }

  const activeMin = activeSpanSec / 60;
  const kgPerMin = activeMin > 0 && totalVolumeKg > 0 ? Number((totalVolumeKg / activeMin).toFixed(1)) : null;
  const repsPerMin = activeMin > 0 && totalReps > 0 ? Number((totalReps / activeMin).toFixed(1)) : null;

  const avgRestSec =
    validRestIntervals.length > 0
      ? Math.round(validRestIntervals.reduce((sum, sec) => sum + sec, 0) / validRestIntervals.length)
      : null;

  let restDriftSec = null;
  if (validRestIntervals.length >= 2) {
    const half = Math.floor(validRestIntervals.length / 2);
    const firstHalf = validRestIntervals.slice(0, half);
    const secondHalf = validRestIntervals.slice(validRestIntervals.length - half);
    const mean = (arr) => arr.reduce((sum, sec) => sum + sec, 0) / arr.length;
    restDriftSec = Math.round(mean(secondHalf) - mean(firstHalf));
  }

  return {
    activeSpanSec,
    kgPerMin,
    repsPerMin,
    avgRestSec,
    restDriftSec,
    setCountWithTimestamps: validSets.length,
    excludedOutlierCount,
  };
}

/**
 * Detects a return from a break (>= gapThresholdDays since previous completed session).
 * Returns null if no gap qualifies. Never invents a personalized rebound rate
 * unless the user has >= 2 prior recorded breaks.
 */
export function detectReturnToBaseline(latestSession, allSessions = [], { gapThresholdDays = 10 } = {}) {
  if (!latestSession?.localDate) return null;
  const parseDate = (str) => {
    const [y, m, d] = String(str || '').split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d, 12, 0, 0, 0) : null;
  };
  const latestDt = parseDate(latestSession.localDate);
  if (!latestDt || Number.isNaN(latestDt.getTime())) return null;

  // Include deload sessions so a planned recovery week is never mistaken for a break/layoff.
  const sortedAll = (allSessions || [])
    .filter((s) => s && (s.status === 'completed' || s.status === 'deload') && s.localDate)
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  const latestTs = Number(latestSession.timestamp || latestSession.finishedAt || 0);
  const prior = sortedAll.filter((s) => {
    if (s.id && latestSession.id && s.id === latestSession.id) return false;
    if (s.localDate < latestSession.localDate) return true;
    if (s.localDate === latestSession.localDate) {
      return latestTs > 0 && Number(s.timestamp || s.finishedAt || 0) < latestTs;
    }
    return false;
  });

  if (prior.length === 0) return null;
  const prevSession = prior[prior.length - 1];
  const prevDt = parseDate(prevSession.localDate);
  if (!prevDt || Number.isNaN(prevDt.getTime())) return null;

  const gapDays = Math.round((latestDt.getTime() - prevDt.getTime()) / 86400000);
  if (gapDays < gapThresholdDays) return null;

  let priorBreakCount = 0;
  for (let i = 1; i < prior.length; i += 1) {
    const a = parseDate(prior[i - 1].localDate);
    const b = parseDate(prior[i].localDate);
    if (a && b && Math.round((b.getTime() - a.getTime()) / 86400000) >= gapThresholdDays) {
      priorBreakCount += 1;
    }
  }

  let rampNote;
  if (gapDays >= 42) {
    rampNote = `First session back after ${gapDays} days — start around 65–70% load and ~60% sets this week.`;
  } else if (gapDays >= 21) {
    rampNote = `First session back after ${gapDays} days — ease in around 75–80% load and ~70% sets this week.`;
  } else {
    rampNote = `First session back after ${gapDays} days — ease in around 85–90% load and ~80% sets this week.`;
  }

  const breakReason = latestSession.breakReason ? String(latestSession.breakReason).trim() : null;
  const reasonSuffix = breakReason ? ` (${breakReason})` : '';
  const isPersonalized = priorBreakCount >= 2;
  const headline = `Return after ${gapDays}-day break${reasonSuffix} — lower numbers excluded from declines.`;

  return {
    isComeback: true,
    gapDays,
    previousDate: prevSession.localDate,
    breakReason,
    priorBreakCount,
    isPersonalized,
    rampNote,
    headline,
  };
}

/**
 * Early-warning fatigue drift check combining non-medical signals:
 * readiness dips, Sore/Pain tags, and (once >=4 sessions carry timestamps/warm-up RPE)
 * intra-session rest compression & creeping warm-up RPE.
 */
export function detectFatigueDrift(allSessions = [], refDateStr = null) {
  const parseDate = (str) => {
    const [y, m, d] = String(str || '').split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d, 12, 0, 0, 0) : null;
  };
  const ref = refDateStr ? parseDate(refDateStr) : new Date();
  if (!ref || Number.isNaN(ref.getTime())) {
    return { hasWarning: false, signalCount: 0, signals: [], gating: { sessions28d: 0, timestampedSessions: 0, warmupRpeSessions: 0 } };
  }
  ref.setHours(12, 0, 0, 0);

  const recent = (allSessions || [])
    .filter((s) => s && s.status === 'completed' && s.phaseTag !== 'deload' && s.localDate)
    .filter((s) => {
      const d = parseDate(s.localDate);
      if (!d) return false;
      const diff = Math.round((ref.getTime() - d.getTime()) / 86400000);
      return diff >= 0 && diff < 28;
    })
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  let timestampedSessions = 0;
  let warmupRpeSessions = 0;
  let lowReadinessCount = 0;
  let painTagCount = 0;
  const restDrifts = [];
  const warmupRpes = [];

  for (const s of recent) {
    const rSum = summarizeReadiness(s.readiness);
    if (rSum && rSum.avg < 2.6) lowReadinessCount += 1;

    let sessionHasTimestamps = false;
    let sessionHasWarmupRpe = false;
    for (const it of s.items || []) {
      if (!it || it.skipped) continue;
      if (it.injuryFlag === true || /\b(sore|pain|injury|hurt|tweaked)\b/i.test(String(it.setTag || ''))) {
        painTagCount += 1;
      }
      const density = computeIntraSessionDensity(it);
      if (density && density.restDriftSec !== null) {
        sessionHasTimestamps = true;
        restDrifts.push(density.restDriftSec);
      }
      for (const st of it.sets || []) {
        if ((st?.isWarmup || st?.setType === 'warmup') && Number.isFinite(Number(st?.rpe)) && Number(st.rpe) > 0) {
          sessionHasWarmupRpe = true;
          warmupRpes.push(Number(st.rpe));
        }
      }
    }
    if (sessionHasTimestamps) timestampedSessions += 1;
    if (sessionHasWarmupRpe) warmupRpeSessions += 1;
  }

  const gating = {
    sessions28d: recent.length,
    timestampedSessions,
    warmupRpeSessions,
  };

  if (recent.length < 4) {
    return { hasWarning: false, signalCount: 0, signals: [], gating };
  }

  const signals = [];
  if (lowReadinessCount >= 2) {
    signals.push({
      type: 'readiness',
      text: `${lowReadinessCount} recent sessions logged low readiness — consider an extra easy day.`,
    });
  }
  if (painTagCount >= 2) {
    signals.push({
      type: 'sore_pain',
      text: `${painTagCount} Sore / Pain tags in the last 4 weeks — keep load jumps paused on those lifts.`,
    });
  }
  if (timestampedSessions >= 4 && restDrifts.length >= 4) {
    const recentDrifts = restDrifts.slice(-4);
    const avgDrift = Math.round(recentDrifts.reduce((a, b) => a + b, 0) / recentDrifts.length);
    if (avgDrift <= -25) {
      signals.push({
        type: 'rest_compression',
        text: `Rest between sets has shortened (~${Math.abs(avgDrift)}s faster late in exercises) — watch pacing and recovery.`,
      });
    } else if (avgDrift >= 45) {
      signals.push({
        type: 'rest_expansion',
        text: `Late-set rest has crept up (~+${avgDrift}s) — may reflect accumulated fatigue.`,
      });
    }
  }
  if (warmupRpeSessions >= 4 && warmupRpes.length >= 6) {
    const half = Math.floor(warmupRpes.length / 2);
    const earlyMean = warmupRpes.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const lateMean = warmupRpes.slice(warmupRpes.length - half).reduce((a, b) => a + b, 0) / half;
    if (lateMean - earlyMean >= 1.0) {
      signals.push({
        type: 'warmup_rpe_drift',
        text: `Warm-up RPE has crept up (+${(lateMean - earlyMean).toFixed(1)} points) — a lighter week may help restore freshness.`,
      });
    }
  }

  return {
    hasWarning: signals.length > 0,
    signalCount: signals.length,
    signals,
    gating,
  };
}

/**
 * Lagged 24–72h concurrent-training interference analysis (boxing/running/CrossFit/HIIT -> lifting e1RM).
 * Uses finishedAt -> startedAt elapsed hours when available, otherwise localDate diff.
 * Strictly gated behind >= 56 days span and >= 10 paired observations (with >=3 fatigued & >=3 fresh).
 */
export function computeConcurrentInterference(allSessions = [], { minSpanDays = 56, minPairs = 10 } = {}) {
  const parseDate = (str) => {
    const [y, m, d] = String(str || '').split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d, 12, 0, 0, 0) : null;
  };
  const completed = (allSessions || [])
    .filter((s) => s && s.status === 'completed' && s.phaseTag !== 'deload' && s.localDate)
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  if (completed.length < 2) {
    return { ready: false, pairedCount: 0, spanDays: 0, findings: [], note: 'Needs 8+ weeks of mixed-sport logs.' };
  }

  const firstDt = parseDate(completed[0].localDate);
  const lastDt = parseDate(completed[completed.length - 1].localDate);
  const spanDays = firstDt && lastDt ? Math.round((lastDt.getTime() - firstDt.getTime()) / 86400000) : 0;

  const COND_MODS = new Set(['boxing', 'running', 'crossfit', 'hiit']);
  const LIFT_MODS = new Set(['weightlifting', 'hypertrophy']);

  const isConditioningSession = (s) =>
    COND_MODS.has(s.modality) || (s.items || []).some((it) => !it?.skipped && COND_MODS.has(it?.itemModality));

  const hoursBetween = (prior, curr) => {
    const endMs = Number(prior?.finishedAt || prior?.timestamp || 0);
    const startMs = Number(curr?.startedAt || curr?.timestamp || 0);
    if (endMs > 0 && startMs > 0 && startMs >= endMs) {
      return (startMs - endMs) / 3600000;
    }
    const a = parseDate(prior?.localDate);
    const b = parseDate(curr?.localDate);
    if (!a || !b) return null;
    return Math.round((b.getTime() - a.getTime()) / 86400000) * 24;
  };

  // Group clean lifting observations by canonical movement
  const byLift = new Map();
  let pairedCount = 0;

  for (let i = 0; i < completed.length; i += 1) {
    const s = completed[i];
    let hasPriorCond24to72 = false;
    for (let j = i - 1; j >= 0; j -= 1) {
      const p = completed[j];
      if (!isConditioningSession(p)) continue;
      const hrs = hoursBetween(p, s);
      if (hrs === null) continue;
      if (hrs > 72) break;
      if (hrs >= 0 && hrs <= 72) {
        hasPriorCond24to72 = true;
        break;
      }
    }

    for (const it of s.items || []) {
      if (!it || it.skipped || it.isWarmup) continue;
      if (!LIFT_MODS.has(it.itemModality || s.modality)) continue;
      if (!(Number(it.est1RMKg) > 0)) continue;
      if (it.injuryFlag === true || /\b(sore|pain|injury|hurt|tweaked)\b/i.test(String(it.setTag || ''))) continue;
      // Exclude items pushed 2+ spots later than planned
      if (
        Number.isFinite(Number(it.plannedTargets?.orderIndex)) &&
        Number.isFinite(Number(it.orderIndex)) &&
        Number(it.orderIndex) - Number(it.plannedTargets.orderIndex) >= 2
      ) {
        continue;
      }

      const key = it.canonicalId || String(it.name || '').toLowerCase();
      if (!key) continue;
      if (!byLift.has(key)) byLift.set(key, { name: it.name, fatigued: [], fresh: [] });
      const bucket = byLift.get(key);
      if (hasPriorCond24to72) bucket.fatigued.push(Number(it.est1RMKg));
      else bucket.fresh.push(Number(it.est1RMKg));
      pairedCount += 1;
    }
  }

  let comparableMovements = 0;
  for (const { fatigued, fresh } of byLift.values()) {
    if (fatigued.length >= 3 && fresh.length >= 3) comparableMovements += 1;
  }

  if (spanDays < minSpanDays || pairedCount < minPairs || comparableMovements === 0) {
    return {
      ready: false,
      pairedCount,
      spanDays,
      findings: [],
      note: 'Building baseline — needs 8+ weeks and both fresh and post-conditioning lifting logs.',
    };
  }

  const mean = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const findings = [];
  for (const { name, fatigued, fresh } of byLift.values()) {
    if (fatigued.length < 3 || fresh.length < 3) continue;
    const fMean = mean(fatigued);
    const rMean = mean(fresh);
    if (rMean <= 0) continue;
    const deltaPct = Math.round(((fMean - rMean) / rMean) * 100);
    if (deltaPct <= -4) {
      findings.push({
        name,
        deltaPct,
        fatiguedCount: fatigued.length,
        freshCount: fresh.length,
        note: `${name} averages ${deltaPct}% lower e1RM within 72h of conditioning (${fatigued.length} vs ${fresh.length} logs).`,
      });
    }
  }

  return {
    ready: true,
    pairedCount,
    spanDays,
    findings: findings.sort((a, b) => a.deltaPct - b.deltaPct),
    note:
      findings.length > 0
        ? 'Concurrent-training lag detected across clean logs.'
        : 'No consistent 24–72h conditioning drag detected yet.',
  };
}
