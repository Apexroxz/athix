import { computeSafeEst1RMKg } from './compareEngine.js';
import { getShortExerciseName, normalizeExerciseKey, resolveMovementName } from './exerciseCatalog.js';

/**
 * Computes lifetime personal records across all saved sessions.
 * Skips warm-up sets, skipped items, and non-positive values.
 */
export function computeAllTimePRs(sessions = []) {
  const liftMap = new Map();
  const caliMap = new Map();
  let bestRunDist = null;
  let bestRunPace5k = null;
  let bestBoxingRounds = null;

  for (const session of sessions || []) {
    if (!session || session.status === 'skipped') continue;
    const date = session.localDate || '';

    for (const item of session.items || []) {
      if (!item || item.skipped) continue;
      const mod = String(item.itemModality || session.modality || '').toLowerCase();
      const key = item.canonicalId || resolveMovementName(item.name || '').canonicalId || normalizeExerciseKey(item.name || '');
      const label = getShortExerciseName(item.name || 'Exercise');

      if (mod === 'running' || mod === 'cardio') {
        const distKm = Number(item.distanceKm) || 0;
        const durMin = Number(item.durationMin) || 0;
        if (distKm > 0 && (!bestRunDist || distKm > bestRunDist.distanceKm)) {
          bestRunDist = { label, distanceKm: distKm, durationMin: durMin, date };
        }
        if (distKm >= 4.5 && distKm <= 5.5 && durMin > 0) {
          const paceMinPerKm = durMin / distKm;
          if (!bestRunPace5k || paceMinPerKm < bestRunPace5k.paceMinPerKm) {
            bestRunPace5k = { label, distanceKm: distKm, durationMin: durMin, paceMinPerKm, date };
          }
        }
        continue;
      }

      if (mod === 'boxing' || mod === 'hiit') {
        const rounds = Number(item.rounds) || 0;
        if (rounds > 0 && (!bestBoxingRounds || rounds > bestBoxingRounds.rounds)) {
          bestBoxingRounds = { label, rounds, durationMin: Number(item.durationMin) || 0, date };
        }
        continue;
      }

      const sets = Array.isArray(item.sets) ? item.sets : [];
      for (const s of sets) {
        if (!s || s.isWarmup || s.setType === 'warmup') continue;
        const wKg = Number(s.weightKg) || 0;
        const reps = Number(s.reps) || 0;
        const holdSec = Number(s.holdSec) || 0;

        if (wKg > 0 && reps > 0) {
          const est1RMKg = computeSafeEst1RMKg(wKg, reps);
          const prev = liftMap.get(key);
          if (!prev || est1RMKg > prev.est1RMKg || (est1RMKg === prev.est1RMKg && wKg > prev.weightKg)) {
            liftMap.set(key, {
              key,
              label,
              weightKg: wKg,
              reps,
              est1RMKg,
              date,
            });
          }
        } else if (holdSec > 0 || reps > 0) {
          const prev = caliMap.get(key);
          const score = holdSec > 0 ? holdSec : reps;
          const isHold = holdSec > 0;
          if (!prev || (prev.isHold === isHold && score > prev.value)) {
            caliMap.set(key, {
              key,
              label,
              isHold,
              value: score,
              date,
            });
          }
        }
      }
    }
  }

  return {
    lifting: Array.from(liftMap.values()).sort((a, b) => b.est1RMKg - a.est1RMKg),
    bodyweight: Array.from(caliMap.values()).sort((a, b) => b.value - a.value),
    endurance: {
      longestRun: bestRunDist,
      fastest5k: bestRunPace5k,
      mostBoxingRounds: bestBoxingRounds,
    },
  };
}
