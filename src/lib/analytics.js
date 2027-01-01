import {
  convertDistanceFromKm,
  convertWeightFromKg,
  formatSecondsToTime,
  getModalityMeta,
  parseTimeToSeconds,
} from './modalities.js';
import { parseLocalDate, toLocalDateString } from './db.js';
import { getExerciseMeta, getShortExerciseName } from './exerciseCatalog.js';

/**
 * Computes effective total load per set (bodyweight + added, or minus assist).
 */
import {
  buildSmartNextTarget,
  computeSafeEst1RMKg,
  hasPainOrSoreness,
  isHighRepWork,
  summarizeCompareExceptions,
} from './compareEngine.js';
import {
  compareCalisthenicsProgression,
  computeBoxingWorkRestRatio,
  computeCrossFitMetrics,
  detectPriorDayRunInterference,
  detectReturnToBaseline,
  detectSameDayInterference,
  getOrderShiftNotice,
  getSetVolumeWeight,
  summarizeReadiness,
} from './sportsScience.js';

export const PRIOR_MUSCLE_SETS_THRESHOLD = 3;

const LIFT_FATIGUE_MODS = new Set(['weightlifting', 'hypertrophy', 'calisthenics']);

function getPrimaryMusclesForItem(item) {
  if (Array.isArray(item?.primaryMuscles) && item.primaryMuscles.length > 0) {
    return item.primaryMuscles.map((m) => String(m || '').toLowerCase().trim()).filter(Boolean);
  }
  const meta = getExerciseMeta(item?.name || '');
  if (Array.isArray(meta?.primaryMuscles) && meta.primaryMuscles.length > 0) {
    return meta.primaryMuscles.map((m) => String(m || '').toLowerCase().trim()).filter(Boolean);
  }
  return [];
}

function countPriorSameMuscleSets(items, targetIdx, targetMuscles) {
  if (!Array.isArray(items) || !targetMuscles.length) return 0;
  const targetSet = new Set(targetMuscles);
  const targetItem = items[targetIdx];
  const targetOrder = typeof targetItem?.orderIndex === 'number' ? targetItem.orderIndex : targetIdx;
  let total = 0;

  for (let i = 0; i < items.length; i += 1) {
    if (i === targetIdx) continue;
    const it = items[i];
    if (!it || it.skipped || it.isWarmup) continue;
    const itOrder = typeof it.orderIndex === 'number' ? it.orderIndex : i;
    if (itOrder >= targetOrder) continue;
    const itMod = it.itemModality || 'weightlifting';
    if (!LIFT_FATIGUE_MODS.has(itMod)) continue;
    const itMuscles = getPrimaryMusclesForItem(it);
    if (!itMuscles.some((m) => targetSet.has(m))) continue;
    const workingSets = (it.sets || []).filter(
      (s) => s && !s.isWarmup && s.setType !== 'warmup' && s.done !== false
    ).length;
    total += workingSets;
  }
  return total;
}

export function getEffectiveSetLoadKg(set, item, bodyweightKg = 0) {
  const rawW = Number(set?.weightKg) || 0;
  if (item?.isBodyweight) {
    const bw = Number(bodyweightKg) || Number(item?.bodyweightKg) || 0;
    if (bw > 0) return Math.max(0, bw + rawW);
  }
  return rawW;
}

/**
 * Formats a bodyweight set label such as "BW", "BW+5 kg", or "BW−10 kg".
 */
export function formatBodyweightSetLabel(rawWeightKg, weightUnit = 'kg') {
  const w = convertWeightFromKg(Number(rawWeightKg) || 0, weightUnit);
  if (w > 0) return `BW+${w} ${weightUnit}`;
  if (w < 0) return `BW−${Math.abs(w)} ${weightUnit}`;
  return 'BW';
}

/**
 * Computes normalized aggregate metrics for one logged item.
 */
export function computeItemMetrics(item, bodyweightKg = 0) {
  if (item.skipped) {
    return {
      ...item,
      skipped: true,
      totalReps: 0,
      volumeKg: 0,
      topWeightKg: 0,
      est1RMKg: 0,
      durationMin: 0,
      distanceKm: 0,
      roundsCompleted: 0,
    };
  }
  const mod = item.itemModality || 'weightlifting';

  if (mod === 'weightlifting' || mod === 'hypertrophy' || mod === 'calisthenics') {
    const allSets = Array.isArray(item.sets) ? item.sets : [];
    const sets = item.isWarmup ? [] : allSets.filter((s) => !s.isWarmup);
    const bw = Number(bodyweightKg) || Number(item.bodyweightKg) || 0;
    const totalReps = sets.reduce((sum, s) => {
      const subReps = Array.isArray(s.subSets) ? s.subSets.reduce((a, sub) => a + (Number(sub.reps) || 0), 0) : 0;
      return sum + (Number(s.reps) || 0) + subReps;
    }, 0);
    const volumeKg = sets.reduce((sum, s) => {
      const subVol = Array.isArray(s.subSets)
        ? s.subSets.reduce((a, sub) => a + getEffectiveSetLoadKg(sub, item, bw) * (Number(sub.reps) || 0), 0)
        : 0;
      return sum + getEffectiveSetLoadKg(s, item, bw) * (Number(s.reps) || 0) + subVol;
    }, 0);
    const topWeightKg = sets.reduce((max, s) => Math.max(max, getEffectiveSetLoadKg(s, item, bw)), 0);
    const topAddedKg = sets.reduce(
      (best, s) => {
        const w = Number(s.weightKg) || 0;
        return best === null || w > best ? w : best;
      },
      null
    );
    const est1RMKg = sets.reduce((max, s) => {
      const w = getEffectiveSetLoadKg(s, item, bw);
      const r = Number(s.reps) || 0;
      const epley = computeSafeEst1RMKg(w, r);
      return Math.max(max, epley);
    }, 0);
    return {
      ...item,
      ...(item.isBodyweight && bw > 0 ? { bodyweightKg: bw, topAddedKg: topAddedKg ?? 0 } : {}),
      totalReps,
      volumeKg: Number(volumeKg.toFixed(1)),
      topWeightKg: Number(topWeightKg.toFixed(1)),
      est1RMKg: Number(est1RMKg.toFixed(1)),
      durationMin: Number(item.durationMin) || Math.max(4, allSets.length * 3),
    };
  }

  if (mod === 'boxing' || mod === 'hiit') {
    const roundsCompleted = Number(item.roundsCompleted) || 0;
    const roundMin = Number(item.roundMin) || 3;
    const durationMin = Number(item.durationMin) || Number((roundsCompleted * roundMin).toFixed(1));
    return {
      ...item,
      roundsCompleted,
      durationMin,
      rpe: Number(item.rpe) > 0 ? Number(item.rpe) : null,
    };
  }

  if (mod === 'running' || mod === 'cardio') {
    const distanceKm = Number(item.distanceKm) || 0;
    const durationSec = item.durationSec ?? parseTimeToSeconds(item.durationInput) ?? (Number(item.durationMin) || 0) * 60;
    const durationMin = durationSec > 0 ? Number((durationSec / 60).toFixed(2)) : Number(item.durationMin) || 0;
    const paceSecPerKm = distanceKm > 0 && durationSec > 0 ? Math.round(durationSec / distanceKm) : null;
    return {
      ...item,
      distanceKm,
      durationSec,
      durationMin,
      paceSecPerKm,
      calories: Number(item.calories) || 0,
    };
  }

  if (mod === 'crossfit') {
    const durationSec = item.durationSec ?? parseTimeToSeconds(item.scoreDisplay);
    const durationMin = durationSec ? Number((durationSec / 60).toFixed(1)) : 0;
    return {
      ...item,
      durationMin,
      ...(item.timeCapMin ? { timeCapMin: Number(item.timeCapMin) } : {}),
    };
  }

  return {
    ...item,
    durationMin: Number(item.durationMin) || Number(item.targetDurationMin) || 20,
  };
}

export function computeSessionSummary(items, timing = null, bodyweightKg = 0) {
  const computed = items.map((item, idx) => ({
    ...computeItemMetrics(item, bodyweightKg),
    orderIndex: idx,
  }));
  const totalVolumeKg = Number(computed.reduce((s, i) => s + (i.volumeKg || 0), 0).toFixed(1));
  const totalDistanceKm = Number(computed.reduce((s, i) => s + (i.distanceKm || 0), 0).toFixed(2));
  const totalRounds = computed.reduce((s, i) => s + (i.roundsCompleted || 0), 0);
  const manualMin = Number(timing?.manualDurationMin);
  const hasManualDuration = Number.isFinite(manualMin) && manualMin > 0;
  const hasRecordedTimes = Boolean(
    timing?.startedAt && timing?.finishedAt && timing.finishedAt > timing.startedAt
  );
  const totalDurationMin = hasManualDuration
    ? Math.round(manualMin)
    : hasRecordedTimes
    ? Math.max(1, Math.round((timing.finishedAt - timing.startedAt) / 60000))
    : Number(computed.reduce((s, i) => s + (i.durationMin || 0), 0).toFixed(1));
  const durationEstimated = !hasManualDuration && !hasRecordedTimes && totalDurationMin > 0;
  return {
    items: computed,
    metrics: { totalVolumeKg, totalDistanceKm, totalRounds, totalDurationMin, durationEstimated },
  };
}

/**
 * Finds the best previous COMPLETED session to compare against.
 * Skips partial/deload baselines, and matches across different program versions
 * either by day title/id OR by overlapping canonical movements!
 */
export function findPreviousMatchingSession(targetSession, allSessions, options = {}) {
  if (!targetSession) return null;
  const targetDate = targetSession.localDate || '9999-99-99';
  const targetTs = targetSession.timestamp || 0;

  const candidates = allSessions
    .filter((s) => s.id !== targetSession.id && s.status === 'completed')
    .filter((s) => s.localDate < targetDate || (s.localDate === targetDate && (s.timestamp || 0) < targetTs))
    .sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0));

  // 1. Exact same dayId (non-freestyle) or dayTitle & modality
  const sameDay = candidates.find(
    (s) =>
      (targetSession.dayId && targetSession.dayId !== 'freestyle' && s.dayId === targetSession.dayId) ||
      (s.dayTitle?.toLowerCase() === targetSession.dayTitle?.toLowerCase() && s.modality === targetSession.modality)
  );
  if (sameDay) return sameDay;
  if (options?.strictSameDay) return null;

  // 2. Cross-program canonical movement overlap (handles switching programs seamlessly!)
  const targetIds = new Set((targetSession.items || []).map((i) => i.canonicalId || i.name?.toLowerCase()));
  let best = null;
  let bestOverlap = 0;
  for (const c of candidates) {
    const overlap = (c.items || []).filter((i) => targetIds.has(i.canonicalId || i.name?.toLowerCase())).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      best = c;
    }
  }
  if (bestOverlap > 0) return best;

  // 3. Fallback: last completed session of same modality
  return candidates.find((s) => s.modality === targetSession.modality) || null;
}

function calcPct(latestVal, prevVal, lowerIsBetter = false) {
  if (prevVal === null || prevVal === undefined || prevVal <= 0 || latestVal === null || latestVal === undefined) {
    return null;
  }
  const raw = lowerIsBetter
    ? ((prevVal - latestVal) / prevVal) * 100
    : ((latestVal - prevVal) / prevVal) * 100;
  return Number(raw.toFixed(1));
}

function formatPctBadge(pct) {
  if (pct === null) return null;
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

/**
 * Builds structured comparison rows (for table & chart) between latest and previous session,
 * matching canonical movements across all past sessions even if programs changed.
 */
export function getDisciplineMeta(modality) {
  switch (modality) {
    case 'running':
    case 'cardio':
      return { key: 'cardio', label: 'Cardio' };
    case 'boxing':
    case 'hiit':
      return { key: 'boxing', label: 'Boxing / HIIT' };
    case 'crossfit':
      return { key: 'crossfit', label: 'CrossFit' };
    case 'mobility':
      return { key: 'mobility', label: 'Mobility' };
    case 'weightlifting':
    case 'hypertrophy':
    case 'calisthenics':
    default:
      return { key: 'lifting', label: 'Lifting' };
  }
}

export function buildSessionComparison(latestSession, allSessions, weightUnit = 'kg', distUnit = 'km', defaultBodyweightKg = 0, options = {}) {
  const compareScope = options?.compareScope || (latestSession?.dayId && latestSession.dayId !== 'freestyle' ? 'same_day' : 'all_days');
  if (!latestSession) return { previousSession: null, rows: [], overallProgress: null };
  const normalizeSessionBw = (sess) => {
    if (!sess) return sess;
    const bw = Number(sess.bodyweightKg) || Number(defaultBodyweightKg) || 0;
    if (bw <= 0) return sess;
    const items = (sess.items || []).map((it) => (it.isBodyweight ? computeItemMetrics(it, bw) : it));
    return { ...sess, bodyweightKg: bw, items };
  };
  const normLatest = normalizeSessionBw(latestSession);
  const normAll = (allSessions || []).map(normalizeSessionBw);
  const previousSession = findPreviousMatchingSession(normLatest, normAll, {
    strictSameDay: compareScope === 'same_day',
  });

  // Also look up per-movement last completed occurrence across ALL sessions so switched programs still compare every lift!
  const latestDate = normLatest.localDate || '9999-99-99';
  const latestTs = normLatest.timestamp || 0;
  const priorCompleted = normAll
    .filter((s) => s.id !== normLatest.id && s.status === 'completed')
    .filter((s) => s.localDate < latestDate || (s.localDate === latestDate && (s.timestamp || 0) < latestTs))
    .sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0));

  const validItems = (normLatest.items || []).filter((item) => !item.isWarmup);
  const prevValidItems = (previousSession?.items || []).filter((item) => !item.isWarmup);
  const occurrenceCounts = new Map();
  const orderShiftByIdx = [];
  const fatigueByIdx = [];
  const rawRows = validItems.map((item, rowIdx) => {
    const mod = item.itemModality || latestSession.modality || 'weightlifting';
    const matchKey = (item.canonicalId || item.name || '').toLowerCase();
    const occIdx = occurrenceCounts.get(matchKey) || 0;
    occurrenceCounts.set(matchKey, occIdx + 1);

    const matchFn = (p) =>
      !p.isWarmup &&
      !p.skipped &&
      ((p.canonicalId && p.canonicalId === item.canonicalId) || p.name?.toLowerCase() === item.name?.toLowerCase());
    const prevMatches = (previousSession?.items || []).filter(matchFn);
    let prevItem = prevMatches[occIdx] || prevMatches[0] || null;
    let prevDate = prevItem ? previousSession?.localDate || null : null;

    if (!prevItem && compareScope === 'all_days') {
      for (const ps of priorCompleted) {
        const hits = (ps.items || []).filter(matchFn);
        if (hits.length > 0) {
          prevItem = hits[occIdx] || hits[0];
          prevDate = ps.localDate;
          break;
        }
      }
    }

    if (item.skipped) {
      return {
        name: item.name,
        modality: mod,
        prevDate,
        prevText: prevItem ? 'Logged' : '—',
        latestText: 'Skipped',
        deltaText: 'Skipped',
        pctDelta: null,
        pctText: null,
        isImproved: false,
        isDeclined: false,
        isPr: false,
        skipped: true,
        contextNote: item.note?.trim() || null,
        prevChartVal: 0,
        latestChartVal: 0,
        chartUnit: '',
      };
    }

    // Best (heaviest) non-warmup set for this item — used for row-level "best set" display.
    const workingSets = (item.sets || []).filter((s) => !s.isWarmup);
    const bestSetRaw = workingSets.length
      ? workingSets.reduce((best, s) => {
          const bw = Number(s.weightKg) || 0;
          const aw = Number(best.weightKg) || 0;
          return bw > aw ? s : best;
        }, workingSets[0])
      : null;
    const bestSet = bestSetRaw ? { weightKg: Number(bestSetRaw.weightKg) || 0, reps: bestSetRaw.reps } : null;

    // Collect all prior completed occurrences for All-Time PR detection
    const allPriorMatches = [];
    for (const ps of priorCompleted) {
      for (const p of ps.items || []) {
        if (!p.skipped && ((p.canonicalId && p.canonicalId === item.canonicalId) || p.name?.toLowerCase() === item.name?.toLowerCase())) {
          allPriorMatches.push(p);
        }
      }
    }

    // Fatigue context: for lifting & calisthenics, compare prior working sets on the same primary muscle.
    // Fall back to the position-only rule only when the primary muscle is unknown or for other sports.
    const currOrder = typeof item.orderIndex === 'number' ? item.orderIndex : rowIdx;
    const prevOrder = prevItem && typeof prevItem.orderIndex === 'number' ? prevItem.orderIndex : null;
    const orderShift = getOrderShiftNotice(currOrder, prevOrder);
    let fatigueInfo = null;
    let orderNote = null;

    if (LIFT_FATIGUE_MODS.has(mod) && prevItem) {
      const targetMuscles = getPrimaryMusclesForItem(item);
      if (targetMuscles.length > 0) {
        const prevItemIdx = prevValidItems.indexOf(prevItem);
        if (prevItemIdx >= 0) {
          const currPrior = countPriorSameMuscleSets(validItems, rowIdx, targetMuscles);
          const prevPrior = countPriorSameMuscleSets(prevValidItems, prevItemIdx, targetMuscles);
          const priorDiff = currPrior - prevPrior;
          if (priorDiff >= PRIOR_MUSCLE_SETS_THRESHOLD) {
            fatigueInfo = { kind: 'muscle', direction: 'later', priorDiff };
          } else if (priorDiff <= -PRIOR_MUSCLE_SETS_THRESHOLD) {
            fatigueInfo = { kind: 'muscle', direction: 'earlier', priorDiff };
          }
        }
      } else {
        fatigueInfo = orderShift ? { kind: 'position', direction: orderShift.direction } : null;
        orderNote = orderShift ? orderShift.label : null;
      }
    } else {
      fatigueInfo = orderShift ? { kind: 'position', direction: orderShift.direction } : null;
      orderNote = orderShift ? orderShift.label : null;
    }
    orderShiftByIdx[rowIdx] = orderShift;
    fatigueByIdx[rowIdx] = fatigueInfo;

    if (mod === 'running' || mod === 'cardio') {
      const latestPace = item.paceSecPerKm;
      const prevPace = prevItem?.paceSecPerKm ?? null;
      const latestDist = convertDistanceFromKm(item.distanceKm || 0, distUnit);
      const prevDist = prevItem ? convertDistanceFromKm(prevItem.distanceKm || 0, distUnit) : null;

      if (latestPace && !prevPace) {
        const paceFactor = distUnit === 'mi' ? 1.60934 : 1;
        const dispLatestPace = Math.round(latestPace * paceFactor);
        return {
          name: item.name,
          modality: mod,
          prevDate: null,
          prevText: 'First log',
          latestText: `${latestDist} ${distUnit} @ ${formatSecondsToTime(dispLatestPace)}/${distUnit}`,
          deltaText: 'Baseline',
          pctDelta: null,
          pctText: null,
          isImproved: false,
          isDeclined: false,
          isPr: false,
          contextNote: orderNote,
          prevChartVal: 0,
          latestChartVal: Number((dispLatestPace / 60).toFixed(2)),
          chartUnit: `min/${distUnit}`,
        };
      }

      if (latestPace && prevPace) {
        const paceFactor = distUnit === 'mi' ? 1.60934 : 1;
        const dispLatestPace = Math.round(latestPace * paceFactor);
        const dispPrevPace = Math.round(prevPace * paceFactor);
        const distDiffRatio =
          Math.abs((item.distanceKm || 0) - (prevItem.distanceKm || 0)) /
          Math.max(item.distanceKm || 0, prevItem.distanceKm || 0, 0.01);
        const similarDistance = distDiffRatio <= 0.15;

        if (!similarDistance) {
          const distDelta = Number((latestDist - prevDist).toFixed(2));
          return {
            name: item.name,
            modality: mod,
            prevDate,
            prevText: `${prevDist} ${distUnit} @ ${formatSecondsToTime(dispPrevPace)}/${distUnit}`,
            latestText: `${latestDist} ${distUnit} @ ${formatSecondsToTime(dispLatestPace)}/${distUnit}`,
            deltaText: `${distDelta > 0 ? 'Longer' : 'Shorter'} (${distDelta > 0 ? '+' : ''}${distDelta} ${distUnit})`,
            pctDelta: null,
            pctText: null,
            isImproved: false,
            isDeclined: false,
            isPr: false,
            contextNote: orderNote || 'Different distance — pace not compared',
            prevChartVal: Number((dispPrevPace / 60).toFixed(2)),
            latestChartVal: Number((dispLatestPace / 60).toFixed(2)),
            chartUnit: `min/${distUnit}`,
          };
        }

        const deltaSec = dispLatestPace - dispPrevPace; // negative = faster = GOOD
        const pctDelta = calcPct(dispLatestPace, dispPrevPace, true);
        const similarPriors = allPriorMatches.filter(
          (p) =>
            p.paceSecPerKm &&
            Math.abs((p.distanceKm || 0) - (item.distanceKm || 0)) /
              Math.max(p.distanceKm || 0, item.distanceKm || 0, 0.01) <=
              0.15
        );
        const isPr =
          similarPriors.length > 0 && similarPriors.every((p) => latestPace < p.paceSecPerKm);
        return {
          name: item.name,
          modality: mod,
          prevDate,
          prevText: `${prevDist} ${distUnit} @ ${formatSecondsToTime(dispPrevPace)}/${distUnit}`,
          latestText: `${latestDist} ${distUnit} @ ${formatSecondsToTime(dispLatestPace)}/${distUnit}`,
          deltaText: deltaSec === 0 ? 'Same pace' : `${deltaSec < 0 ? '' : '+'}${deltaSec}s/${distUnit}`,
          pctDelta,
          pctText: formatPctBadge(pctDelta),
          isImproved: deltaSec < 0,
          isDeclined: deltaSec > 0,
          isPr,
          contextNote: orderNote,
          prevChartVal: Number((dispPrevPace / 60).toFixed(2)),
          latestChartVal: Number((dispLatestPace / 60).toFixed(2)),
          chartUnit: `min/${distUnit}`,
        };
      }
      const deltaMin = prevItem ? Number(((item.durationMin || 0) - (prevItem.durationMin || 0)).toFixed(1)) : null;
      const pctDelta = prevItem ? calcPct(item.durationMin || 0, prevItem.durationMin || 0, false) : null;
      return {
        name: item.name,
        modality: mod,
        prevDate,
        prevText: prevItem ? `${prevItem.durationMin || 0} min` : 'First log',
        latestText: `${item.durationMin || 0} min`,
        deltaText: deltaMin === null ? 'Baseline' : `${deltaMin >= 0 ? '+' : ''}${deltaMin} min`,
        pctDelta,
        pctText: formatPctBadge(pctDelta),
        isImproved: deltaMin !== null && deltaMin > 0,
        isDeclined: deltaMin !== null && deltaMin < 0,
        isPr: false,
        contextNote: orderNote,
        prevChartVal: prevItem?.durationMin || 0,
        latestChartVal: item.durationMin || 0,
        chartUnit: 'min',
      };
    }

    if (mod === 'boxing' || mod === 'hiit') {
      const prevRounds = prevItem?.roundsCompleted ?? null;
      const latestRounds = item.roundsCompleted || 0;
      const prevRpe = prevItem?.rpe ?? null;
      const latestRpe = item.rpe ?? null;
      const prevDrill = prevItem?.drillType || '';
      const latestDrill = item.drillType || '';
      const drillChanged = prevItem && prevDrill && latestDrill && prevDrill !== latestDrill;
      const notes = [];
      if (orderNote) notes.push(orderNote);
      if (item.roundMin || item.roundRestSec != null) {
        const wr = computeBoxingWorkRestRatio(item.roundMin ?? 3, item.roundRestSec ?? 60);
        notes.push(`Work/Rest ${wr.ratioText}`);
      }
      if (Array.isArray(item.combos) && item.combos.length > 0) {
        notes.push(`Combos: ${item.combos.join(', ')}`);
      }
      if (item.roundFade === 'held') notes.push('Output held');
      else if (item.roundFade === 'faded') notes.push('Faded late');
      if (item.note?.trim()) notes.push(item.note.trim());

      if (drillChanged) {
        return {
          name: `${item.name} (${latestDrill})`,
          modality: mod,
          prevDate,
          prevText: `${prevRounds} rds · ${prevDrill}`,
          latestText: `${latestRounds} rds · ${latestDrill}`,
          deltaText: `${prevDrill} → ${latestDrill}`,
          pctDelta: null,
          pctText: null,
          isImproved: false,
          isDeclined: false,
          isPr: false,
          contextNote: notes.length ? notes.join(' · ') : 'Different drill — intensity not compared',
          prevChartVal: prevItem?.durationMin || 0,
          latestChartVal: item.durationMin || 0,
          chartUnit: 'min',
        };
      }

      const prevLoad = prevItem ? (prevItem.durationMin || 0) * (prevRpe || 7) : null;
      const latestLoad = (item.durationMin || 0) * (latestRpe || 7);
      const useDensity = prevRpe !== null && latestRpe !== null && prevLoad > 0;
      const pctDelta = useDensity
        ? calcPct(latestLoad, prevLoad, false)
        : prevRounds !== null
        ? calcPct(latestRounds, prevRounds, false)
        : null;
      const roundDelta = prevRounds !== null ? latestRounds - prevRounds : null;
      return {
        name: latestDrill ? `${item.name} (${latestDrill})` : item.name,
        modality: mod,
        prevDate,
        prevText: prevItem
          ? `${prevRounds} rds (${prevItem.durationMin || 0}m${prevRpe ? ` · RPE ${prevRpe}` : ''})`
          : 'First log',
        latestText: `${latestRounds} rds (${item.durationMin || 0}m${latestRpe ? ` · RPE ${latestRpe}` : ''})`,
        deltaText:
          roundDelta === null
            ? 'Baseline'
            : useDensity && roundDelta === 0 && latestRpe !== prevRpe
            ? `RPE ${prevRpe} → ${latestRpe}`
            : `${roundDelta >= 0 ? '+' : ''}${roundDelta} rds`,
        pctDelta,
        pctText: formatPctBadge(pctDelta),
        isImproved: pctDelta !== null && pctDelta > 0,
        isDeclined: pctDelta !== null && pctDelta < 0,
        isPr: false,
        contextNote: notes.length ? notes.join(' · ') : null,
        prevChartVal: prevItem?.durationMin || 0,
        latestChartVal: item.durationMin || 0,
        chartUnit: 'min',
      };
    }

    if (mod === 'crossfit') {
      const normalizeCf = (val) => (val !== null && val > 200 && item.scoreDirection !== 'lower_is_better' ? val / 100 : val);
      const prevScore = normalizeCf(prevItem?.numericScore ?? null);
      const latestScore = normalizeCf(item.numericScore ?? null);
      const lowerBetter = item.scoreDirection === 'lower_is_better';
      const prevScale = prevItem?.scaling || 'Rx';
      const latestScale = item.scaling || 'Rx';
      const scalingChanged = prevItem && prevScale !== latestScale;
      let deltaText = 'Baseline';
      let isImproved = false;
      let isDeclined = false;
      let pctDelta = null;
      if (scalingChanged) {
        deltaText = `${prevScale} → ${latestScale}`;
      } else if (prevScore !== null && latestScore !== null) {
        const diff = Number((latestScore - prevScore).toFixed(2));
        pctDelta = calcPct(latestScore, prevScore, lowerBetter);
        if (lowerBetter) {
          deltaText = diff === 0 ? 'Matched' : `${diff < 0 ? '' : '+'}${diff}s`;
          isImproved = diff < 0;
          isDeclined = diff > 0;
        } else {
          deltaText = diff === 0 ? 'Matched' : `${diff > 0 ? '+' : ''}${diff.toFixed(1)} rds`;
          isImproved = diff > 0;
          isDeclined = diff < 0;
        }
      }
      const cfMetrics = computeCrossFitMetrics({
        wodFormat: item.wodFormat,
        scoreDisplay: item.scoreDisplay,
        timeCapMin: item.timeCapMin,
        repsPerRound: item.repsPerRound,
        emomHits: item.emomHits,
        totalVolumeKg: item.volumeKg,
        durationMin: item.durationMin,
      });
      const cfNotes = [];
      if (orderNote) cfNotes.push(orderNote);
      if (item.timeCapMin) cfNotes.push(`Cap ${item.timeCapMin}m`);
      if (cfMetrics.emomText) cfNotes.push(`EMOM ${cfMetrics.emomText}`);
      if (cfMetrics.rpm) cfNotes.push(`${cfMetrics.rpm} RPM`);
      if (cfMetrics.workDensityKgPerMin) cfNotes.push(`${cfMetrics.workDensityKgPerMin} kg/min`);
      return {
        name: `${item.name}${latestScale === 'Scaled' ? ' (Scaled)' : ''}`,
        modality: mod,
        prevDate,
        prevText: prevItem ? `${prevItem.scoreDisplay || 'Logged'}${prevScale === 'Scaled' ? ' (Scaled)' : ''}` : 'First log',
        latestText: `${item.scoreDisplay || 'Logged'}${latestScale === 'Scaled' ? ' (Scaled)' : ''}`,
        deltaText,
        pctDelta,
        pctText: formatPctBadge(pctDelta),
        isImproved,
        isDeclined,
        isPr: false,
        contextNote: cfNotes.length ? cfNotes.join(' · ') : null,
        prevChartVal: prevScore || 0,
        latestChartVal: latestScore || 0,
        chartUnit: lowerBetter ? 'sec' : 'score',
      };
    }

    if (item.isBodyweight && (item.volumeKg || 0) === 0) {
      const prevWeightedBw = prevItem && (prevItem.topWeightKg || 0) > 0;
      const isHold =
        Boolean(item.isTimedHold) ||
        /\b(plank|wall\s*sit|l-sit|handstand\s*hold|hollow\s*(?:body\s*)?hold|dead\s*hang)\b/i.test(item.name || '');
      const fmtVal = (v) => (isHold ? `${formatSecondsToTime(v)} hold` : `${v} reps`);
      const latestReps = item.totalReps || 0;

      if (prevWeightedBw) {
        const prevDispW = convertWeightFromKg(prevItem.topWeightKg, weightUnit);
        return {
          name: item.name,
          modality: mod,
          prevDate,
          prevText: `BW+${prevDispW} ${weightUnit} · ${prevItem.totalReps || 0} reps`,
          latestText: `BW · ${fmtVal(latestReps)}`,
          deltaText: `BW+${prevDispW} → BW`,
          pctDelta: null,
          pctText: null,
          isImproved: false,
          isDeclined: false,
          isPr: false,
          contextNote: orderNote || 'Weighted vs. bodyweight — not compared directly',
          prevChartVal: prevItem.totalReps || 0,
          latestChartVal: latestReps,
          volumeKg: item.volumeKg,
          est1RMKg: item.est1RMKg,
          totalReps: item.totalReps,
          bestSet,
          chartUnit: isHold ? 'sec' : 'reps',
        };
      }

      const calCmp = prevItem ? compareCalisthenicsProgression(item, prevItem) : null;
      if (calCmp && (calCmp.status === 'level_up' || calCmp.status === 'tier_down')) {
        return {
          name: item.name,
          modality: mod,
          prevDate,
          prevText: `${calCmp.prevTier}${calCmp.prevHoldSec ? ` · ${calCmp.prevHoldSec}s` : ''}`,
          latestText: `${calCmp.currTier}${calCmp.currHoldSec ? ` · ${calCmp.currHoldSec}s` : ''}`,
          deltaText: calCmp.label,
          pctDelta: null,
          pctText: null,
          isImproved: calCmp.isImproved,
          isDeclined: false,
          isPr: calCmp.status === 'level_up',
          contextNote: orderNote,
          prevChartVal: calCmp.prevHoldSec || 0,
          latestChartVal: calCmp.currHoldSec || 0,
          volumeKg: item.volumeKg,
          est1RMKg: item.est1RMKg,
          totalReps: item.totalReps,
          bestSet,
          chartUnit: 'sec',
        };
      }

      const prevReps = prevItem?.totalReps ?? null;
      const delta = prevReps !== null ? latestReps - prevReps : null;
      const pctDelta = prevReps !== null ? calcPct(latestReps, prevReps, false) : null;
      const pureBwPriors = allPriorMatches.filter((p) => (p.topWeightKg || 0) === 0);
      const isPr =
        pureBwPriors.length > 0 &&
        pureBwPriors.every((p) => latestReps > (p.totalReps || 0));
      return {
        name: item.name,
        modality: mod,
        prevDate,
        prevText: prevItem ? fmtVal(prevReps) : 'First log',
        latestText: fmtVal(latestReps),
        deltaText: delta === null ? 'Baseline' : isHold ? `${delta >= 0 ? '+' : ''}${delta}s` : `${delta >= 0 ? '+' : ''}${delta} reps`,
        pctDelta,
        pctText: formatPctBadge(pctDelta),
        isImproved: delta !== null && delta > 0,
        isDeclined: delta !== null && delta < 0,
        isPr,
        contextNote: orderNote,
        prevChartVal: prevReps || 0,
        latestChartVal: latestReps,
        volumeKg: item.volumeKg,
        est1RMKg: item.est1RMKg,
        totalReps: item.totalReps,
        bestSet,
        chartUnit: isHold ? 'sec' : 'reps',
      };
    }

    if (mod === 'mobility') {
      const delta = prevItem ? (item.durationMin || 0) - (prevItem.durationMin || 0) : null;
      const pctDelta = prevItem ? calcPct(item.durationMin || 0, prevItem.durationMin || 0, false) : null;
      return {
        name: item.name,
        modality: mod,
        prevDate,
        prevText: prevItem ? `${prevItem.durationMin || 0} min` : 'First log',
        latestText: `${item.durationMin || 0} min`,
        deltaText: delta === null ? 'Baseline' : `${delta >= 0 ? '+' : ''}${delta} min`,
        pctDelta,
        pctText: formatPctBadge(pctDelta),
        isImproved: delta !== null && delta > 0,
        isDeclined: delta !== null && delta < 0,
        isPr: false,
        contextNote: orderNote,
        prevChartVal: prevItem?.durationMin || 0,
        latestChartVal: item.durationMin || 0,
        chartUnit: 'min',
      };
    }

    // Weightlifting / Hypertrophy — compare Strength (Est. 1RM) separately from Volume so fewer sets never look weaker!
    const prevVol = prevItem ? convertWeightFromKg(prevItem.volumeKg || 0, weightUnit) : null;
    const latestVol = convertWeightFromKg(item.volumeKg || 0, weightUnit);
    const prevTop = prevItem ? convertWeightFromKg(prevItem.topWeightKg || 0, weightUnit) : null;
    const latestTop = convertWeightFromKg(item.topWeightKg || 0, weightUnit);
    const prevE1rm = prevItem ? convertWeightFromKg(prevItem.est1RMKg || 0, weightUnit) : null;
    const latestE1rm = convertWeightFromKg(item.est1RMKg || 0, weightUnit);
    const e1rmDelta = prevE1rm !== null && prevE1rm > 0 ? Number((latestE1rm - prevE1rm).toFixed(1)) : null;
    const pctDelta =
      prevE1rm !== null && prevE1rm > 0
        ? calcPct(latestE1rm, prevE1rm, false)
        : prevVol !== null
        ? calcPct(latestVol, prevVol, false)
        : null;

    const latestSetCount = (item.sets || []).filter((s) => !s.isWarmup).length;
    const prevSetCount = prevItem ? (prevItem.sets || []).filter((s) => !s.isWarmup).length : 0;
    const notes = [];
    if (item.setTag) notes.push(item.setTag);
    if (prevItem && latestSetCount > 0 && prevSetCount > 0 && latestSetCount !== prevSetCount) {
      notes.push(`${latestSetCount} ${latestSetCount === 1 ? 'set' : 'sets'} vs ${prevSetCount} last time`);
    }
    if (orderNote) notes.push(orderNote);
    if (item.note?.trim()) notes.push(item.note.trim());

    const prevRpeVal = Number(prevItem?.rpe) || null;
    const latestRpeVal = Number(item.rpe) || null;
    const easierEffortWin =
      e1rmDelta === 0 &&
      prevRpeVal !== null &&
      latestRpeVal !== null &&
      latestRpeVal < prevRpeVal;

    const isPr =
      (item.est1RMKg || 0) > 0 &&
      allPriorMatches.length > 0 &&
      allPriorMatches.every((p) => (item.est1RMKg || 0) > (p.est1RMKg || 0));

    const bwPrefix = item.isBodyweight && (item.topWeightKg || 0) > 0 ? 'BW+' : '';

    return {
      name: `${item.name}${item.isPerSide ? ' (per side)' : ''}`,
      modality: mod,
      prevDate,
      prevText: prevItem
        ? `${prevItem.isBodyweight && (prevItem.topWeightKg || 0) > 0 ? 'BW+' : ''}${prevTop} ${weightUnit} · e1RM ${prevE1rm} · ${prevVol} vol${prevRpeVal ? ` · RPE ${prevRpeVal}` : ''}`
        : 'First log',
      latestText: `${bwPrefix}${latestTop} ${weightUnit} · e1RM ${latestE1rm} · ${latestVol} vol${latestRpeVal ? ` · RPE ${latestRpeVal}` : ''}`,
      deltaText:
        e1rmDelta === null
          ? 'Baseline'
          : easierEffortWin
          ? `Easier (RPE ${prevRpeVal} → ${latestRpeVal})`
          : `${e1rmDelta >= 0 ? '+' : ''}${e1rmDelta} ${weightUnit} e1RM`,
      pctDelta,
      pctText: formatPctBadge(pctDelta),
      isImproved: easierEffortWin || (e1rmDelta !== null ? e1rmDelta > 0 : prevVol !== null && latestVol > prevVol),
      isDeclined: !easierEffortWin && (e1rmDelta !== null ? e1rmDelta < 0 : prevVol !== null && latestVol < prevVol),
      isPr,
      contextNote: notes.length ? notes.join(' · ') : null,
      prevChartVal: prevVol || 0,
      latestChartVal: latestVol,
      volumeKg: item.volumeKg,
      est1RMKg: item.est1RMKg,
      totalReps: item.totalReps,
      bestSet,
      chartUnit: weightUnit,
    };
  });

  const isDeload = latestSession.status === 'deload';
  const sameDayNote = detectSameDayInterference(normLatest, allSessions);
  const comebackInfo = detectReturnToBaseline(normLatest, allSessions);
  const rows = rawRows.map((row, idx) => {
    const disc = getDisciplineMeta(row.modality);
    const movementName = validItems[idx]?.name || row.name;
    const last5 = getMovementTimeline(movementName, allSessions, weightUnit, distUnit).slice(-5).map((p) => ({
      date: p.date,
      value: p.value,
    }));
    if (isDeload) {
      return {
        ...row,
        pctDelta: null,
        pctText: null,
        isImproved: false,
        isDeclined: false,
        deltaText: 'Deload',
        rawName: movementName,
        last5,
        disciplineKey: disc.key,
        disciplineLabel: disc.label,
      };
    }
    if (hasPainOrSoreness(validItems[idx]) && (row.isDeclined || (row.pctDelta !== null && row.pctDelta < 0))) {
      return {
        ...row,
        pctDelta: null,
        pctText: null,
        isImproved: false,
        isDeclined: false,
        isHighRep: isHighRepWork(validItems[idx]),
        hasPain: true,
        deltaText: 'Not compared: sore/pain',
        rawName: movementName,
        last5,
        disciplineKey: disc.key,
        disciplineLabel: disc.label,
      };
    }
    if (fatigueByIdx[idx]?.direction === 'later' && (row.isDeclined || (row.pctDelta !== null && row.pctDelta < 0))) {
      const reasonLabel =
        fatigueByIdx[idx].kind === 'muscle'
          ? 'Not compared: muscles already worked'
          : 'Not compared: done later';
      return {
        ...row,
        pctDelta: null,
        pctText: null,
        isImproved: false,
        isDeclined: false,
        isHighRep: isHighRepWork(validItems[idx]),
        hasPain: hasPainOrSoreness(validItems[idx]),
        deltaText: reasonLabel,
        rawName: movementName,
        last5,
        disciplineKey: disc.key,
        disciplineLabel: disc.label,
      };
    }
    if (comebackInfo?.isComeback && (row.isDeclined || (row.pctDelta !== null && row.pctDelta < 0))) {
      return {
        ...row,
        pctDelta: null,
        pctText: null,
        isImproved: false,
        isDeclined: false,
        isHighRep: isHighRepWork(validItems[idx]),
        hasPain: hasPainOrSoreness(validItems[idx]),
        deltaText: 'Not compared: return from break',
        rawName: movementName,
        last5,
        disciplineKey: disc.key,
        disciplineLabel: disc.label,
      };
    }
    if (sameDayNote && (row.isDeclined || (row.pctDelta !== null && row.pctDelta < 0))) {
      return {
        ...row,
        pctDelta: null,
        pctText: null,
        isImproved: false,
        isDeclined: false,
        isHighRep: isHighRepWork(validItems[idx]),
        hasPain: hasPainOrSoreness(validItems[idx]),
        deltaText: 'Not compared: later session today',
        rawName: movementName,
        last5,
        disciplineKey: disc.key,
        disciplineLabel: disc.label,
      };
    }
    const fresherNote =
      fatigueByIdx[idx]?.kind === 'muscle' &&
      fatigueByIdx[idx]?.direction === 'earlier' &&
      (row.isImproved || (row.pctDelta !== null && row.pctDelta > 0))
        ? 'Fresher than last time'
        : null;
    const mergedNote = fresherNote
      ? row.contextNote
        ? `${row.contextNote} · ${fresherNote}`
        : fresherNote
      : row.contextNote;
    return {
      ...row,
      contextNote: mergedNote,
      isHighRep: isHighRepWork(validItems[idx]),
      hasPain: hasPainOrSoreness(validItems[idx]),
      rawName: movementName,
      last5,
      disciplineKey: disc.key,
      disciplineLabel: disc.label,
    };
  });

  // Group into per-discipline rollups so multi-sport hybrid days never average unrelated sports
  const rollupMap = new Map();
  for (const r of rows) {
    if (!rollupMap.has(r.disciplineKey)) {
      rollupMap.set(r.disciplineKey, { key: r.disciplineKey, label: r.disciplineLabel, rows: [] });
    }
    rollupMap.get(r.disciplineKey).rows.push(r);
  }
  const disciplineRollups = Array.from(rollupMap.values()).map((grp) => {
    const grpCompared = grp.rows.filter((r) => r.pctDelta !== null);
    const grpAvg = grpCompared.length
      ? Number((grpCompared.reduce((s, r) => s + r.pctDelta, 0) / grpCompared.length).toFixed(1))
      : null;
    const grpDir = grpAvg === null ? 'baseline' : grpAvg > 0 ? 'up' : grpAvg < 0 ? 'down' : 'flat';
    return {
      key: grp.key,
      label: grp.label,
      count: grp.rows.length,
      comparedCount: grpCompared.length,
      avgPct: grpAvg,
      pctText: grpAvg === null ? 'Baseline' : `${grpAvg > 0 ? '+' : ''}${grpAvg}%`,
      direction: grpDir,
    };
  });
  const isHybrid = disciplineRollups.length > 1;

  const comparedRows = rows.filter((r) => r.pctDelta !== null);
  let overallProgress = {
    direction: 'baseline',
    avgPct: null,
    pctText: isDeload ? 'Deload' : 'Baseline',
    headline: isDeload
      ? 'Deload / Recovery session — excluded from regressions.'
      : isHybrid
      ? `Hybrid session · ${disciplineRollups.length} disciplines (baseline)`
      : 'First workout logged — next time you will see your % progress.',
    improvedCount: 0,
    declinedCount: 0,
    matchedCount: 0,
    totalCompared: 0,
    isHybrid,
    disciplineRollups,
  };

  if (comparedRows.length > 0) {
    const avgPct = Number(
      (comparedRows.reduce((sum, r) => sum + r.pctDelta, 0) / comparedRows.length).toFixed(1)
    );
    const improvedCount = comparedRows.filter((r) => r.pctDelta > 0).length;
    const declinedCount = comparedRows.filter((r) => r.pctDelta < 0).length;
    const matchedCount = comparedRows.filter((r) => r.pctDelta === 0).length;
    const direction = isHybrid ? 'hybrid' : avgPct > 0 ? 'up' : avgPct < 0 ? 'down' : 'flat';
    const pctText = isHybrid ? `${disciplineRollups.length} sports` : `${avgPct > 0 ? '+' : ''}${avgPct}%`;
    const newCount = rows.filter((r) => !r.skipped).length - comparedRows.length;
    const baseHeadline = isHybrid
      ? `Hybrid session · ${disciplineRollups.length} disciplines`
      : direction === 'up'
      ? `Up ${pctText} vs. previous`
      : direction === 'down'
      ? `Down ${pctText} vs. previous`
      : 'Matched previous (0%)';
    const headline =
      newCount > 0 && !isHybrid
        ? `${baseHeadline} · ${comparedRows.length} compared, ${newCount} new`
        : baseHeadline;

    overallProgress = {
      direction,
      avgPct: isHybrid ? null : avgPct,
      pctText,
      headline,
      improvedCount,
      declinedCount,
      matchedCount,
      totalCompared: comparedRows.length,
      isHybrid,
      disciplineRollups,
    };
  }

  overallProgress.exceptionSummary = summarizeCompareExceptions(rows);
  overallProgress.smartNextTarget = buildSmartNextTarget({
    rows,
    latestSession: normLatest,
    sameDayNote,
    comebackNote: comebackInfo?.rampNote || null,
    weightUnit,
    shortNameFn: getShortExerciseName,
  });

  const hasOrderExcluded = rows.some(
    (r) => !r.skipped && /^not compared:\s*(muscles already worked|done later)/i.test(String(r.deltaText || ''))
  );
  let consistencyMessage = null;
  if (hasOrderExcluded) {
    consistencyMessage = "Some lifts aren't compared today. A similar order next time gives a clearer view.";
  } else {
    const mainKeys = new Set(
      validItems
        .filter((it) => !it.skipped && !it.isWarmup)
        .map((it) => String(it.canonicalId || it.name || '').toLowerCase())
        .filter(Boolean)
    );
    if (mainKeys.size > 0) {
      const sameWorkoutSessions = normAll.filter((s) => {
        if (!s || s.status !== 'completed') return false;
        const sameDay =
          normLatest.dayId && normLatest.dayId !== 'freestyle'
            ? s.dayId === normLatest.dayId
            : (s.dayTitle || '').trim().toLowerCase() === (normLatest.dayTitle || '').trim().toLowerCase();
        if (!sameDay) return false;
        const sKeys = new Set(
          (s.items || [])
            .filter((it) => it && !it.skipped && !it.isWarmup)
            .map((it) => String(it.canonicalId || it.name || '').toLowerCase())
            .filter(Boolean)
        );
        let overlap = 0;
        for (const k of mainKeys) if (sKeys.has(k)) overlap += 1;
        return overlap / mainKeys.size >= 0.5;
      });
      if (sameWorkoutSessions.length >= 20) {
        consistencyMessage = `${sameWorkoutSessions.length} similar sessions. Solid baseline.`;
      } else if (sameWorkoutSessions.length >= 4) {
        consistencyMessage = `${sameWorkoutSessions.length} similar sessions. Your trend is getting clearer.`;
      }
    }
  }
  overallProgress.consistencyMessage = consistencyMessage;

  // Detect meaningful rep-range shift (e.g. 4x5 strength -> 3x12 hypertrophy) across matched lifting rows
  const repPairs = [];
  for (const r of rows) {
    if (!r || r.skipped || r.isDeclined === null) continue;
    const mod = String(r.modality || '').toLowerCase();
    if (!['lifting', 'powerlifting', 'bodybuilding', 'weightlifting'].includes(mod)) continue;
    const curReps = Number(String(r.latestText || '').match(/×\s*(\d+)/)?.[1]) || 0;
    const prevReps = Number(String(r.prevText || '').match(/×\s*(\d+)/)?.[1]) || 0;
    if (curReps > 0 && prevReps > 0) repPairs.push([prevReps, curReps]);
  }
  let repRangeNote = null;
  if (repPairs.length > 0) {
    const avgPrev = Math.round(repPairs.reduce((s, p) => s + p[0], 0) / repPairs.length);
    const avgCur = Math.round(repPairs.reduce((s, p) => s + p[1], 0) / repPairs.length);
    if (Math.abs(avgCur - avgPrev) >= 4) {
      repRangeNote = `Rep range shifted (${avgPrev} → ${avgCur} reps) — comparing e1RM, not total kg.`;
    }
  }
  overallProgress.repRangeNote = repRangeNote;

  const hasActualLower = rows.some(
    (r) =>
      !r.skipped &&
      (r.isDeclined ||
        /^not compared:\s*(muscles already worked|done later|later session today|return from break|sore\/pain)/i.test(String(r.deltaText || '')))
  );
  const contextAlerts = [];
  if (hasActualLower && !hasOrderExcluded) {
    const readinessInfo = summarizeReadiness(normLatest.readiness);
    const runInterference = detectPriorDayRunInterference(normLatest, allSessions);
    const orderShiftedCount = rows.filter((r) => !r.skipped && r.contextNote && /fatigue may lower load/i.test(r.contextNote)).length;
    if (comebackInfo?.headline) {
      contextAlerts.push(comebackInfo.headline);
    } else if (sameDayNote) {
      contextAlerts.push(sameDayNote);
    } else if (readinessInfo && readinessInfo.avg < 2.6) {
      contextAlerts.push(`Low readiness (${readinessInfo.avg}/5) logged — likely sleep, stress, or fatigue rather than lost strength.`);
    } else if (runInterference) {
      contextAlerts.push(runInterference);
    } else if (orderShiftedCount > 0) {
      contextAlerts.push(
        `${orderShiftedCount} ${orderShiftedCount === 1 ? 'exercise was' : 'exercises were'} done later than last time — intra-session fatigue may lower load.`
      );
    }
  }

  return { previousSession, rows, overallProgress, disciplineRollups, contextAlerts };
}

/**
 * Returns chronological points for a single canonical movement across all sessions & programs.
 */
export function getMovementTimeline(movementName, allSessions, weightUnit = 'kg', distUnit = 'km', options = {}) {
  const lower = movementName.toLowerCase();
  const points = [];
  const dayFilter = options?.dayFilter || null;
  const sorted = [...allSessions]
    .filter((s) => s.status === 'completed')
    .filter((s) => {
      if (!dayFilter) return true;
      if (dayFilter.dayId && dayFilter.dayId !== 'freestyle' && s.dayId === dayFilter.dayId) return true;
      if (dayFilter.dayTitle && (s.dayTitle || '').trim().toLowerCase() === dayFilter.dayTitle.trim().toLowerCase()) return true;
      return false;
    })
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  for (const s of sorted) {
    const match = (s.items || []).find((i) => !i.isWarmup && !i.skipped && i.name?.toLowerCase() === lower);
    if (!match) continue;
    const mod = match.itemModality || s.modality;
    let value = 0;
    let label = '';
    let unit = weightUnit;
    if (mod === 'running' || mod === 'cardio') {
      const paceFactor = distUnit === 'mi' ? 1.60934 : 1;
      const dispPace = match.paceSecPerKm ? Math.round(match.paceSecPerKm * paceFactor) : null;
      value = dispPace ? Number((dispPace / 60).toFixed(2)) : match.durationMin || 0;
      unit = dispPace ? `min/${distUnit}` : 'min';
      label = dispPace
        ? `${formatSecondsToTime(dispPace)}/${distUnit}`
        : `${match.durationMin || 0} min`;
    } else if (mod === 'boxing' || mod === 'hiit') {
      value = match.roundsCompleted || 0;
      unit = 'rds';
      label = `${value} rounds`;
    } else if (mod === 'crossfit') {
      value = match.numericScore && match.numericScore > 200 && match.scoreDirection !== 'lower_is_better'
        ? Number((match.numericScore / 100).toFixed(2))
        : match.numericScore || 0;
      unit = match.scoreDirection === 'lower_is_better' ? 'sec' : 'pts';
      label = match.scoreDisplay || String(value);
    } else if (match.isBodyweight && !match.volumeKg) {
      value = match.totalReps || 0;
      unit = 'reps';
      label = `${value} reps`;
    } else {
      value = convertWeightFromKg(match.topWeightKg || 0, weightUnit);
      unit = weightUnit;
      label = `${value} ${weightUnit} (Vol ${convertWeightFromKg(match.volumeKg || 0, weightUnit)} ${weightUnit})`;
    }
    points.push({ date: s.localDate, value, label, unit, modality: mod, programName: s.dayTitle });
  }
  return points;
}

export function getPeriodBounds(periodType, offset = 0) {
  const now = new Date();
  if (periodType === 'week') {
    const dayOfWeek = (now.getDay() + 6) % 7; // Monday = 0
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek + offset * 7);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const prevStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7);
    const prevEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const label =
      start.getMonth() === end.getMonth()
        ? `${start.getDate()}–${end.getDate()} ${months[end.getMonth()]}`
        : `${start.getDate()} ${months[start.getMonth()]}–${end.getDate()} ${months[end.getMonth()]}`;
    return {
      startStr: toLocalDateString(start),
      endStr: toLocalDateString(end),
      prevStartStr: toLocalDateString(prevStart),
      prevEndStr: toLocalDateString(prevEnd),
      label,
      daysInPeriod: 7,
    };
  }

  const targetMonth = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const start = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
  const end = new Date(targetMonth.getFullYear(), targetMonth.getMonth() + 1, 0);
  const prevStart = new Date(targetMonth.getFullYear(), targetMonth.getMonth() - 1, 1);
  const prevEnd = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 0);
  const label = start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  return {
    startStr: toLocalDateString(start),
    endStr: toLocalDateString(end),
    prevStartStr: toLocalDateString(prevStart),
    prevEndStr: toLocalDateString(prevEnd),
    label,
    daysInPeriod: end.getDate(),
  };
}

function summarizeList(list) {
  const modalityCounts = {};
  let totalVolumeKg = 0;
  let totalDistanceKm = 0;
  let totalRounds = 0;
  let totalDurationMin = 0;
  let hasEstimatedDuration = false;

  for (const s of list) {
    const sessionMods = new Set(
      (s.items || []).map((it) => it.itemModality || s.modality).filter(Boolean)
    );
    if (sessionMods.size === 0 && s.modality) sessionMods.add(s.modality);
    for (const mod of sessionMods) {
      modalityCounts[mod] = (modalityCounts[mod] || 0) + 1;
    }
    totalVolumeKg += s.metrics?.totalVolumeKg || 0;
    totalDistanceKm += s.metrics?.totalDistanceKm || 0;
    totalRounds += s.metrics?.totalRounds || 0;
    const loggedCardioBoxingMin = (s.items || []).reduce((sum, it) => {
      if (it?.skipped) return sum;
      const m = it?.itemModality || s.modality;
      if (m === 'running' || m === 'cardio' || m === 'boxing' || m === 'hiit') {
        return sum + (Number(it.durationMin) || 0);
      }
      return sum;
    }, 0);
    const dur = Math.max(s.metrics?.totalDurationMin || 0, loggedCardioBoxingMin);
    totalDurationMin += dur;
    if (dur > 0 && (s.metrics?.durationEstimated || !s.startedAt || !s.finishedAt)) {
      hasEstimatedDuration = true;
    }
  }

  return {
    sessionsCount: list.length,
    modalityCounts,
    totalVolumeKg: Number(totalVolumeKg.toFixed(1)),
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
    totalRounds,
    totalDurationMin: Number(totalDurationMin.toFixed(0)),
    hasEstimatedDuration,
  };
}

function pctDelta(curr, prev, firstLabel = 'First week') {
  if (!prev) return curr > 0 ? firstLabel : '—';
  const pct = Math.round(((curr - prev) / prev) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

export function computePeriodRecap(periodType, offset, allSessions, allPrograms, weightUnit = 'kg', distUnit = 'km') {
  const bounds = getPeriodBounds(periodType, offset);
  const currentSessions = allSessions.filter(
    (s) => s.localDate >= bounds.startStr && s.localDate <= bounds.endStr
  );
  const prevSessions = allSessions.filter(
    (s) => s.localDate >= bounds.prevStartStr && s.localDate <= bounds.prevEndStr
  );

  const curr = summarizeList(currentSessions);
  const prev = summarizeList(prevSessions);

  // Detect PRs / best performances inside the current period (chronological, keeping best PR per movement)
  const winsByMovement = new Map();
  const earlierSessions = allSessions
    .filter((s) => s.localDate < bounds.startStr && s.status === 'completed')
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));
  const priorBestTopKg = new Map();
  const priorBestPace = new Map();

  for (const s of earlierSessions) {
    for (const item of s.items || []) {
      const k = item.name?.toLowerCase();
      if (item.topWeightKg) {
        priorBestTopKg.set(k, Math.max(priorBestTopKg.get(k) || 0, item.topWeightKg));
      }
      if (item.paceSecPerKm) {
        const curBest = priorBestPace.get(k);
        priorBestPace.set(k, curBest ? Math.min(curBest, item.paceSecPerKm) : item.paceSecPerKm);
      }
    }
  }

  const chronologicalCurrent = [...currentSessions]
    .filter((x) => x.status === 'completed')
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  for (const s of chronologicalCurrent) {
    for (const item of s.items || []) {
      const k = item.name?.toLowerCase();
      if (item.topWeightKg) {
        const prevBest = priorBestTopKg.get(k);
        if (prevBest && item.topWeightKg > prevBest) {
          const displayW = convertWeightFromKg(item.topWeightKg, weightUnit);
          winsByMovement.set(`w:${k}`, `New PR: ${item.name} at ${displayW} ${weightUnit} (${s.localDate})`);
        }
        priorBestTopKg.set(k, Math.max(prevBest || 0, item.topWeightKg));
      }
      if (item.paceSecPerKm) {
        const prevPace = priorBestPace.get(k);
        if (prevPace && item.paceSecPerKm < prevPace) {
          const dispPace = Math.round(item.paceSecPerKm * (distUnit === 'mi' ? 1.60934 : 1));
          winsByMovement.set(`p:${k}`, `Fastest Pace: ${item.name} @ ${formatSecondsToTime(dispPace)}/${distUnit} (${s.localDate})`);
        }
        priorBestPace.set(k, prevPace ? Math.min(prevPace, item.paceSecPerKm) : item.paceSecPerKm);
      }
    }
  }
  const wins = [...winsByMovement.values()];

  // Program transitions occurring during this period
  const programSwitches = (allPrograms || [])
    .filter((p) => p.localDate >= bounds.startStr && p.localDate <= bounds.endStr)
    .map((p) => `Switched to "${p.name}" v${p.version} on ${p.localDate}`);

  const weeksFactor = bounds.daysInPeriod / 7;
  const periodCompleted = (allSessions || []).filter(
    (s) => s.status === 'completed' && s.localDate >= bounds.startStr && s.localDate <= bounds.endStr
  );
  const muscleBalance = computeMuscleBalance(periodCompleted);
  const muscleSetLandmarks = computeMuscleSetLandmarks(periodCompleted);
  const plateaus = detectPlateaus(allSessions || [], weightUnit);
  const avgEffortScore = periodCompleted.length
    ? Math.round(periodCompleted.reduce((sum, s) => sum + computeSessionEffortScore(s), 0) / periodCompleted.length)
    : 0;

  const firstLabel = periodType === 'month' ? 'First month' : 'First week';
  return {
    bounds,
    curr,
    prev,
    deltas: {
      sessions: pctDelta(curr.sessionsCount, prev.sessionsCount, firstLabel),
      volume: pctDelta(curr.totalVolumeKg, prev.totalVolumeKg, firstLabel),
      distance: pctDelta(curr.totalDistanceKm, prev.totalDistanceKm, firstLabel),
      duration: pctDelta(curr.totalDurationMin, prev.totalDurationMin, firstLabel),
    },
    weeklyAvgSessions: Number((curr.sessionsCount / weeksFactor).toFixed(1)),
    avgEffortScore,
    displayVolume: convertWeightFromKg(curr.totalVolumeKg, weightUnit),
    displayDistance: convertDistanceFromKm(curr.totalDistanceKm, distUnit),
    wins: wins.slice(0, 5),
    plateaus: plateaus.slice(0, 3),
    muscleBalance,
    muscleSetLandmarks,
    programSwitches,
    modalityLabels: Object.entries(curr.modalityCounts).map(([modId, count]) => ({
      modId,
      label: getModalityMeta(modId).label,
      color: getModalityMeta(modId).color,
      count,
    })),
  };
}

/**
 * Classifies logged exercises into Push / Pull / Legs / Core / Conditioning sets
 * so athletes can spot imbalances at a glance without manual muscle tagging.
 */
export function computeMuscleBalance(sessions) {
  const buckets = { Push: 0, Pull: 0, Legs: 0, Core: 0, Conditioning: 0 };
  for (const s of sessions || []) {
    for (const item of s.items || []) {
      if (item.isWarmup || item.skipped) continue;
      const mod = item.itemModality || s.modality;
      const name = String(item.name || '').toLowerCase();
      if (['running', 'cardio', 'boxing', 'hiit', 'crossfit'].includes(mod)) {
        buckets.Conditioning += Math.max(1, Number(item.roundsCompleted) || 1);
        continue;
      }
      if (mod === 'mobility') continue;
      const workingSetsRaw = (item.sets || []).reduce((sum, st) => sum + getSetVolumeWeight(st), 0);
      const workingSets = Math.max(0.5, Number(workingSetsRaw.toFixed(1)) || 1);
      if (/\b(plank|crunch|ab|core|twist|sit-?up|leg raise|hollow|l-sit)\b/.test(name)) {
        buckets.Core += workingSets;
      } else if (/\b(squat|deadlift|rdl|lunge|leg press|leg ext|leg curl|calf|hip thrust|glute|hamstring|quad|hack)\b/.test(name)) {
        buckets.Legs += workingSets;
      } else if (/\b(rows?|pull-?ups?|chin-?ups?|pulldowns?|curls?|face pulls?|rear delts?|shrugs?|lats?|biceps?)\b/.test(name)) {
        buckets.Pull += workingSets;
      } else {
        buckets.Push += workingSets;
      }
    }
  }
  return Object.entries(buckets)
    .filter(([, count]) => count > 0)
    .map(([label, count]) => ({ label, count }));
}

/**
 * Computes weekly/period working-set landmarks by specific muscle group
 * (Chest, Back, Quads, Hamstrings & Glutes, Shoulders, Arms, Core).
 */
export function computeMuscleSetLandmarks(sessions) {
  const makeGroup = () => ({ sets: 0, exercises: new Map() });
  const groups = {
    Chest: makeGroup(),
    Back: makeGroup(),
    Quads: makeGroup(),
    'Hamstrings & Glutes': makeGroup(),
    Shoulders: makeGroup(),
    Arms: makeGroup(),
    Core: makeGroup(),
  };

  const addWork = (groupLabel, setCount, exName, role) => {
    const g = groups[groupLabel];
    if (!g || setCount <= 0) return;
    g.sets += setCount;
    const prev = g.exercises.get(exName);
    g.exercises.set(exName, {
      name: exName,
      sets: Number(((prev?.sets || 0) + setCount).toFixed(1)),
      role: prev?.role === 'primary' ? 'primary' : role,
    });
  };

  const mapCatalogMuscleToGroup = (muscle = '') => {
    const m = String(muscle).toLowerCase();
    if (m === 'chest') return 'Chest';
    if (m === 'lats' || m === 'middle back' || m === 'lower back' || m === 'traps' || m === 'neck') return 'Back';
    if (m === 'quadriceps') return 'Quads';
    if (m === 'hamstrings' || m === 'glutes' || m === 'adductors' || m === 'abductors') return 'Hamstrings & Glutes';
    if (m === 'shoulders') return 'Shoulders';
    if (m === 'biceps' || m === 'triceps' || m === 'forearms') return 'Arms';
    if (m === 'abdominals') return 'Core';
    return null;
  };

  for (const s of sessions || []) {
    for (const item of s.items || []) {
      if (item.isWarmup || item.skipped) continue;
      const mod = item.itemModality || s.modality;
      if (['running', 'cardio', 'boxing', 'hiit', 'crossfit', 'mobility'].includes(mod)) continue;
      const name = String(item.name || '').toLowerCase();
      const shortName = getShortExerciseName(item.name || '');
      const workingSetsRaw = (item.sets || []).reduce((sum, st) => sum + getSetVolumeWeight(st), 0);
      const workingSets = Math.max(0.5, Number(workingSetsRaw.toFixed(1)) || 1);
      const helperSets = Number((workingSets * 0.5).toFixed(1));

      const meta = getExerciseMeta(item.name);
      const primaryGroups = Array.isArray(meta?.primaryMuscles)
        ? [...new Set(meta.primaryMuscles.map(mapCatalogMuscleToGroup).filter(Boolean))]
        : [];
      const secondaryGroups = Array.isArray(meta?.secondaryMuscles)
        ? [...new Set(meta.secondaryMuscles.map(mapCatalogMuscleToGroup).filter(Boolean))].filter(
            (g) => !primaryGroups.includes(g)
          )
        : [];

      if (primaryGroups.length > 0) {
        for (const g of primaryGroups) addWork(g, workingSets, shortName, 'primary');
        for (const g of secondaryGroups) addWork(g, helperSets, shortName, 'helper');
        continue;
      }

      if (/\b(plank|crunch|ab|core|twist|sit-?up|leg raise|hollow|l-sit)\b/.test(name)) {
        addWork('Core', workingSets, shortName, 'primary');
      } else if (/\b(deadlift|rdl|hip thrust|glute)\b/.test(name)) {
        addWork('Hamstrings & Glutes', workingSets, shortName, 'primary');
        addWork('Back', helperSets, shortName, 'helper');
      } else if (/\b(leg curl|hamstring)\b/.test(name)) {
        addWork('Hamstrings & Glutes', workingSets, shortName, 'primary');
      } else if (/\b(squat|lunge|leg press|hack)\b/.test(name)) {
        addWork('Quads', workingSets, shortName, 'primary');
        addWork('Hamstrings & Glutes', helperSets, shortName, 'helper');
      } else if (/\b(leg ext|quad|calf)\b/.test(name)) {
        addWork('Quads', workingSets, shortName, 'primary');
      } else if (/\b(bench|chest press|push-?up|dip)\b/.test(name)) {
        addWork('Chest', workingSets, shortName, 'primary');
        addWork('Shoulders', helperSets, shortName, 'helper');
        addWork('Arms', helperSets, shortName, 'helper');
      } else if (/\b(fly|pec)\b/.test(name)) {
        addWork('Chest', workingSets, shortName, 'primary');
      } else if (/\b(rows?|pull-?ups?|chin-?ups?|pulldowns?|lats?)\b/.test(name)) {
        addWork('Back', workingSets, shortName, 'primary');
        addWork('Arms', helperSets, shortName, 'helper');
      } else if (/\b(shrug|face pull)\b/.test(name)) {
        addWork('Back', workingSets, shortName, 'primary');
        addWork('Shoulders', helperSets, shortName, 'helper');
      } else if (/\b(overhead|military|shoulder press|arnold)\b/.test(name)) {
        addWork('Shoulders', workingSets, shortName, 'primary');
        addWork('Arms', helperSets, shortName, 'helper');
      } else if (/\b(curl|tricep|skullcrusher|pushdown|bicep|hammer)\b/.test(name)) {
        addWork('Arms', workingSets, shortName, 'primary');
      } else if (/\b(shoulder|lateral raise|delt)\b/.test(name)) {
        addWork('Shoulders', workingSets, shortName, 'primary');
      } else {
        addWork('Chest', workingSets, shortName, 'primary');
      }
    }
  }

  return Object.entries(groups)
    .filter(([, g]) => g.sets > 0)
    .map(([label, g]) => ({
      label,
      sets: Number(g.sets.toFixed(1)),
      exercises: Array.from(g.exercises.values()).sort((a, b) => b.sets - a.sets),
    }));
}

/**
 * Builds the All-Time PR Vault across completed sessions (best e1RM, fastest run, best BW reps/hold).
 */
export function computeAllTimePRs(allSessions, weightUnit = 'kg', distUnit = 'km') {
  const bestByKey = new Map();
  const completed = (allSessions || []).filter((s) => s.status === 'completed');

  for (const s of completed) {
    for (const item of s.items || []) {
      if (item.isWarmup || item.skipped) continue;
      const mod = item.itemModality || s.modality;
      const key = item.canonicalId || item.name?.toLowerCase();
      if (!key) continue;

      if (['weightlifting', 'hypertrophy', 'calisthenics'].includes(mod)) {
        if (item.isBodyweight && (item.topWeightKg || 0) === 0 && (item.totalReps || 0) > 0) {
          const prev = bestByKey.get(key);
          if (!prev || item.totalReps > prev.score) {
            const isHold = Boolean(item.isTimedHold);
            bestByKey.set(key, {
              name: item.name,
              valueText: isHold ? `${formatSecondsToTime(item.totalReps)} hold` : `${item.totalReps} reps`,
              subText: 'Best total',
              date: s.localDate,
              score: item.totalReps,
            });
          }
        } else if ((item.est1RMKg || 0) > 0) {
          const prev = bestByKey.get(key);
          if (!prev || item.est1RMKg > prev.score) {
            const topDisp = convertWeightFromKg(item.topWeightKg || 0, weightUnit);
            const e1rmDisp = convertWeightFromKg(item.est1RMKg || 0, weightUnit);
            bestByKey.set(key, {
              name: item.name,
              valueText: `${topDisp} ${weightUnit}`,
              subText: `e1RM ${e1rmDisp} ${weightUnit}`,
              date: s.localDate,
              score: item.est1RMKg,
              topWeightKg: item.topWeightKg || 0,
            });
          }
        }
      } else if (mod === 'running' && (item.paceSecPerKm || 0) > 0) {
        const prev = bestByKey.get(key);
        if (!prev || item.paceSecPerKm < prev.score) {
          const paceFactor = distUnit === 'mi' ? 1.60934 : 1;
          bestByKey.set(key, {
            name: item.name,
            valueText: `${formatSecondsToTime(Math.round(item.paceSecPerKm * paceFactor))}/${distUnit}`,
            subText: `${convertDistanceFromKm(item.distanceKm || 0, distUnit)} ${distUnit}`,
            date: s.localDate,
            score: item.paceSecPerKm,
          });
        }
      }
    }
  }

  return [...bestByKey.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
}

/**
 * Counts consecutive calendar weeks (ending this week or last week) with >= 1 completed session.
 */
export function computeWeekStreak(allSessions) {
  const weekStarts = new Set();
  for (const s of allSessions || []) {
    if (s.status !== 'completed' || !s.localDate) continue;
    const d = parseLocalDate(s.localDate);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const mon = new Date(d);
    mon.setDate(d.getDate() + diff);
    weekStarts.add(toLocalDateString(mon));
  }
  if (weekStarts.size === 0) return 0;

  const now = new Date();
  const day = now.getDay();
  const cursor = new Date(now);
  cursor.setDate(now.getDate() + (day === 0 ? -6 : 1 - day));

  // If user hasn't trained yet this week, check streak ending last week
  if (!weekStarts.has(toLocalDateString(cursor))) {
    cursor.setDate(cursor.getDate() - 7);
    if (!weekStarts.has(toLocalDateString(cursor))) return 0;
  }

  let streak = 0;
  while (weekStarts.has(toLocalDateString(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 7);
  }
  return streak;
}

/**
 * Detects lifts whose Est. 1RM has been flat or declining across the last 3 completed logs.
 */
export function detectPlateaus(allSessions, weightUnit = 'kg') {
  const byMovement = new Map();
  const completed = [...(allSessions || [])]
    .filter((s) => s.status === 'completed')
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  for (const s of completed) {
    if (s.phaseTag === 'deload') continue;
    const rSum = summarizeReadiness(s.readiness);
    if (rSum && rSum.avg < 2.6) continue;
    for (const item of s.items || []) {
      if (item.isWarmup || item.skipped || !(item.est1RMKg > 0)) continue;
      const key = item.canonicalId || item.name?.toLowerCase();
      if (!byMovement.has(key)) byMovement.set(key, { name: item.name, points: [] });
      byMovement.get(key).points.push(item.est1RMKg);
    }
  }

  const alerts = [];
  for (const { name, points } of byMovement.values()) {
    if (points.length < 3) continue;
    const recent = points.slice(-3);
    const [first, , last] = recent;
    if (last <= first) {
      const disp = convertWeightFromKg(last, weightUnit);
      alerts.push(`${name} e1RM flat at ~${disp} ${weightUnit} for 3 sessions — try a deload or rep-range shift.`);
    }
  }
  return alerts;
}

/**
 * Suggests the next workout day in the user's active program rotation
 * based on the most recent completed session for that program.
 */
export function getSuggestedNextDay(activeProgram, allSessions = []) {
  const days = activeProgram?.days || [];
  if (!days.length) return null;
  const programSessions = (allSessions || [])
    .filter((s) => s.status === 'completed' && s.programId === activeProgram.id)
    .sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0));
  const last = programSessions[0];
  if (!last) return { day: days[0], lastDayTitle: null, lastDate: null };
  const lastIdx = days.findIndex((d) => d.id === last.dayId || d.title === last.dayTitle);
  const nextIdx = lastIdx >= 0 ? (lastIdx + 1) % days.length : 0;
  return {
    day: days[nextIdx],
    lastDayTitle: last.dayTitle,
    lastDate: last.localDate,
  };
}

/**
 * Computes a universal 0-100 Athix Effort Score for any workout session
 * across lifting, running/cardio, boxing, and CrossFit.
 */
export function computeSessionEffortScore(session) {
  if (!session) return 0;
  let points = 0;
  for (const item of session.items || []) {
    if (item.isWarmup || item.skipped) continue;
    const mod = item.itemModality || session.modality || 'weightlifting';
    const rpeMult = item.rpe ? 0.65 + Number(item.rpe) * 0.06 : 1;
    if (['running', 'cardio'].includes(mod)) {
      const activeMin = item.durationMin || (item.distanceKm ? item.distanceKm * 6 : 0);
      points += (activeMin * 1.35 + (item.distanceKm || 0) * 1.8) * rpeMult;
    } else if (mod === 'boxing' || mod === 'hiit') {
      const rounds = item.roundsCompleted || 0;
      const activeMin = item.durationMin || rounds * 3;
      points += (activeMin * 1.15 + rounds * 1.2) * rpeMult;
    } else if (mod === 'crossfit') {
      points += ((item.durationMin ? item.durationMin * 1.35 : 28)) * rpeMult;
    } else if (mod === 'mobility') {
      points += (item.durationMin || 10) * 0.5;
    } else {
      const workingSets = (item.sets || []).filter((s) => !s.isWarmup && (s.done || s.reps > 0)).length || 1;
      points += workingSets * 3.8 * rpeMult;
    }
  }
  if (session.status === 'deload') points *= 0.6;
  return Math.max(5, Math.min(100, Math.round(points)));
}

/**
 * Evaluates offline Trophy Case milestones across all completed workouts.
 */
export function computeMilestones(allSessions = [], athleteProfile = null) {
  const completed = (allSessions || []).filter((s) => s.status === 'completed');
  const totalSessions = completed.length;
  const totalVolumeKg = completed.reduce((sum, s) => sum + (s.metrics?.totalVolumeKg || 0), 0);
  const totalDistKm = completed.reduce((sum, s) => sum + (s.metrics?.totalDistanceKm || 0), 0);
  const totalBoxingRounds = completed.reduce(
    (sum, s) =>
      sum +
      (s.items || []).reduce(
        (rs, it) => rs + ((it.itemModality || s.modality) === 'boxing' ? Number(it.roundsCompleted) || 0 : 0),
        0
      ),
    0
  );
  const totalWods = completed.filter((s) =>
    (s.items || []).some((it) => (it.itemModality || s.modality) === 'crossfit')
  ).length;
  const hasSkillTier = completed.some((s) =>
    (s.items || []).some((it) =>
      (it.sets || []).some((st) => st?.progressionTier && !/^tuck$/i.test(String(st.progressionTier).trim()))
    )
  );
  const streak = computeWeekStreak(completed);
  const hasHybrid = completed.some((s) => {
    const mods = new Set((s.items || []).map((it) => it.itemModality || s.modality).filter(Boolean));
    return mods.size >= 3;
  });

  const focusStr = [
    ...(Array.isArray(athleteProfile?.focuses) ? athleteProfile.focuses : []),
    athleteProfile?.focus || '',
  ]
    .join(' ')
    .toLowerCase();

  let bestBenchKg = 0;
  let bestSquatKg = 0;
  for (const s of completed) {
    for (const it of s.items || []) {
      const n = String(it.name || '').toLowerCase();
      if (/bench press/.test(n)) bestBenchKg = Math.max(bestBenchKg, it.topWeightKg || 0);
      if (/squat/.test(n) && !/split/.test(n)) bestSquatKg = Math.max(bestSquatKg, it.topWeightKg || 0);
    }
  }

  const bwKg = athleteProfile?.bodyweightKg || 0;
  const badges = [
    { id: 'first', label: 'First Session', earned: totalSessions >= 1, detail: '1 workout' },
    { id: 'ten', label: '10 Sessions', earned: totalSessions >= 10, detail: `${Math.min(10, totalSessions)}/10` },
    { id: 'streak4', label: '4-Week Streak', earned: streak >= 4, detail: `${Math.min(4, streak)}/4 wks` },
  ];

  const doesLifting = totalVolumeKg > 0 || /\b(lift|strength|power|bodybuild|hypertrophy|hybrid)\b/.test(focusStr);
  const doesRunning = totalDistKm > 0 || /\b(run|cardio|endurance|hybrid)\b/.test(focusStr);
  const doesBoxing = totalBoxingRounds > 0 || /\b(box|combat|mma|hybrid)\b/.test(focusStr);
  const doesCrossFit = totalWods > 0 || /\b(crossfit|wod|functional|hybrid)\b/.test(focusStr);
  const doesCalisthenics = hasSkillTier || /\b(calisthenics|bodyweight|gymnastic|hybrid)\b/.test(focusStr);

  if (doesLifting) {
    badges.push({ id: 'vol50k', label: '50K kg Club', earned: totalVolumeKg >= 50000, detail: `${Math.round(totalVolumeKg / 1000)}k/50k` });
    if (bwKg > 0 && bestBenchKg > 0) {
      badges.push({ id: 'bw-bench', label: '1.0× BW Bench', earned: bestBenchKg >= bwKg, detail: `${(bestBenchKg / bwKg).toFixed(2)}× BW` });
    }
    if (bwKg > 0 && bestSquatKg > 0) {
      badges.push({ id: 'bw-squat', label: '1.5× BW Squat', earned: bestSquatKg >= bwKg * 1.5, detail: `${(bestSquatKg / bwKg).toFixed(2)}× BW` });
    }
  }
  if (doesRunning) {
    badges.push({ id: 'run25', label: '25 km Club', earned: totalDistKm >= 25, detail: `${totalDistKm.toFixed(1)}/25 km` });
  }
  if (doesBoxing) {
    badges.push({ id: 'box50', label: '50 Rounds', earned: totalBoxingRounds >= 50, detail: `${Math.min(50, totalBoxingRounds)}/50 rds` });
  }
  if (doesCrossFit) {
    badges.push({ id: 'wod5', label: '5 WODs', earned: totalWods >= 5, detail: `${Math.min(5, totalWods)}/5` });
  }
  if (doesCalisthenics) {
    badges.push({ id: 'cal-tier', label: 'Skill Level-Up', earned: hasSkillTier, detail: hasSkillTier ? 'Unlocked' : 'Adv Tuck+' });
  }
  if (hasHybrid || /hybrid/.test(focusStr)) {
    badges.push({ id: 'hybrid', label: 'Multi-Sport', earned: hasHybrid, detail: hasHybrid ? '3+ sports' : '3+ in 1 day' });
  }

  return badges;
}
