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
    chronicWeeklyAvg > 0 && sessionsWithLoad28d >= 4
      ? Math.round(((acute7d - chronicWeeklyAvg) / chronicWeeklyAvg) * 100)
      : null;

  let note = 'Building your 4-week baseline.';
  if (deltaPct !== null) {
    if (deltaPct > 20) note = 'Higher than your 4-week average — check sleep & recovery.';
    else if (deltaPct < -20) note = 'Lighter week than your 4-week average.';
    else note = 'Steady with your 4-week average.';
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
  const titles = earlierToday.map((s) => s.dayTitle || 'earlier workout').join(', ');
  return `2nd session today (after ${titles}) — earlier fatigue may lower output.`;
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
