import { getShortExerciseName } from './exerciseCatalog.js';
import { convertWeightFromKg, formatSecondsToTime } from './modalities.js';

export const LIFTING_MODS = ['weightlifting', 'hypertrophy', 'calisthenics'];

export function getExerciseTabLabel(name) {
  const short = getShortExerciseName(name);
  const tabMap = {
    'Bench Press': 'Bench',
    'Overhead Press': 'OHP',
    'Incline Dumbbell Press': 'Incline',
    'Barbell Incline Bench Press - Medium Grip': 'Incline',
    'Romanian Deadlift': 'RDL',
    'Barbell Deadlift': 'Deadlift',
    'Barbell Squat': 'Squat',
    'Lat Pulldown': 'Pulldown',
    'Triceps Pushdown': 'Pushdown',
    'Dumbbell Bicep Curl': 'Curl',
  };
  return tabMap[short] || short;
}

export function isLiftingItem(item, fallbackModality) {
  return LIFTING_MODS.includes(item.itemModality || fallbackModality);
}

export function isItemCompleted(item, fallbackModality) {
  if (item?.skipped) return true;
  if (isLiftingItem(item, fallbackModality)) {
    return Array.isArray(item.sets) && item.sets.length > 0 && item.sets.every((s) => s.done);
  }
  return Boolean(item.completed);
}

export function getSortedCompletedSessions(allSessions) {
  return [...allSessions]
    .filter((s) => s.status === 'completed')
    .sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0));
}

export function buildInitialLoggedItem(item, fallbackModality, sortedPrev) {
  const mod = item.itemModality || fallbackModality || 'weightlifting';
  let prevMatch = null;
  for (const ps of sortedPrev) {
    const hit = (ps.items || []).find(
      (p) => (p.canonicalId && p.canonicalId === item.canonicalId) || p.name?.toLowerCase() === item.name?.toLowerCase()
    );
    if (hit) {
      prevMatch = { ...hit, prevDate: ps.localDate };
      break;
    }
  }

  if (LIFTING_MODS.includes(mod)) {
    const defaultWeightKg = item.targetWeightKg ?? prevMatch?.topWeightKg ?? 0;
    const schemeReps = Array.isArray(item.targetRepScheme) ? item.targetRepScheme : [];
    // Only plan targets or last session's set count are used — never an invented set count.
    const setCount = item.targetSets || schemeReps.length || prevMatch?.sets?.length || 1;
    const defaultSets = Array.from({ length: setCount }, (_, idx) => {
      const schemeRep = schemeReps[idx];
      return {
        weightKg: prevMatch?.sets?.[idx]?.weightKg ?? defaultWeightKg,
        // Never guess reps: fall back to plan scheme/plan reps/history, otherwise leave blank.
        reps: prevMatch?.sets?.[idx]?.reps ?? schemeRep ?? item.targetReps ?? null,
        isWarmup: Boolean(item.isWarmup || prevMatch?.sets?.[idx]?.isWarmup),
        done: false,
      };
    });
    return {
      ...item,
      itemModality: mod,
      sets: defaultSets,
      rawQuickInput: '',
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  if (mod === 'boxing' || mod === 'hiit') {
    return {
      ...item,
      itemModality: mod,
      roundsCompleted: prevMatch?.roundsCompleted ?? item.rounds ?? null,
      durationMin: prevMatch?.durationMin ?? ((item.rounds || 0) * (item.roundMin || 0) || null),
      rpe: prevMatch?.rpe ?? null,
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  if (mod === 'running' || mod === 'cardio') {
    return {
      ...item,
      itemModality: mod,
      distanceKm: mod === 'running' ? (item.targetDistanceKm ?? prevMatch?.distanceKm ?? null) : (item.targetDistanceKm ?? null),
      durationInput: prevMatch?.durationSec
        ? formatSecondsToTime(prevMatch.durationSec)
        : item.targetDurationInput || (item.targetDurationSec ? formatSecondsToTime(item.targetDurationSec) : ''),
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  if (mod === 'crossfit') {
    return {
      ...item,
      itemModality: mod,
      scoreInput: prevMatch?.scoreDisplay || '',
      scaling: prevMatch?.scaling || '',
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  return {
    ...item,
    itemModality: mod,
    durationMin: prevMatch?.durationMin ?? item.targetDurationMin ?? null,
    touched: false,
    completed: false,
    prevMatch,
  };
}

export function createInitialItemsForDay(day, allSessions) {
  const sortedPrev = getSortedCompletedSessions(allSessions);
  return (day?.items || []).map((item) => buildInitialLoggedItem(item, day.modality, sortedPrev));
}

export function hydrateItemsFromSession(session, weightUnit) {
  return (session.items || []).map((item) => {
    const sets = (item.sets || []).map((s) => ({ ...s, done: true }));
    const rawQuickInput = sets.length
      ? sets.map((s) => (item.isBodyweight ? `${s.reps}` : `${convertWeightFromKg(s.weightKg || 0, weightUnit)}x${s.reps}`)).join(', ')
      : '';
    return {
      ...item,
      sets,
      rawQuickInput,
      scoreInput: item.scoreDisplay || '',
      durationInput: item.durationSec ? formatSecondsToTime(item.durationSec) : item.durationInput || '',
      touched: true,
      completed: true,
    };
  });
}
