import {
  computeAllTimePRs,
  computeMuscleSetLandmarks,
  detectPlateaus,
} from './analytics.js';
import { parseLocalDate, toLocalDateString } from './db.js';
import { getShortExerciseName } from './exerciseCatalog.js';
import { convertWeightFromKg, getModalityMeta } from './modalities.js';
import { hasPainOrSoreness } from './compareEngine.js';

/**
 * Neutral, zero-guilt Plan vs. Reality analysis across a list of sessions.
 * Skips legacy sessions lacking plannedTargets/plannedItemCount rather than guessing.
 */
export function computeBehavioralGaps(sessions = []) {
  const completed = (sessions || []).filter((s) => s && s.status === 'completed');

  let plannedSessionsCount = 0;
  let plannedSetSessionsCount = 0;
  let plannedSetsTotal = 0;
  let completedSetsTotal = 0;
  const swapCounts = new Map();
  const orderShiftCounts = new Map();
  const skippedCounts = new Map();

  for (const s of completed) {
    const items = Array.isArray(s.items) ? s.items : [];
    const hasPlannedMeta =
      (Number.isFinite(Number(s.plannedItemCount)) && Number(s.plannedItemCount) > 0) ||
      items.some((it) => it?.plannedTargets && typeof it.plannedTargets === 'object');
    if (hasPlannedMeta) plannedSessionsCount += 1;
    let sessionHasPlannedSets = false;

    for (const it of items) {
      if (!it) continue;
      const nm = getShortExerciseName(it.name || '');

      if (it.swappedFrom?.name) {
        const fromName = getShortExerciseName(it.swappedFrom.name);
        const key = `${fromName} → ${nm}`;
        const prev = swapCounts.get(key) || { from: fromName, to: nm, count: 0, justToday: 0, updatedPlan: 0 };
        prev.count += 1;
        if (it.editOrigin === 'updatedPlan') prev.updatedPlan += 1;
        else prev.justToday += 1;
        swapCounts.set(key, prev);
      }

      if (it.skipped && nm) {
        skippedCounts.set(nm, (skippedCounts.get(nm) || 0) + 1);
      }

      const pt = it.plannedTargets;
      if (pt && Number.isFinite(Number(pt.targetSets)) && Number(pt.targetSets) > 0 && !it.skipped) {
        sessionHasPlannedSets = true;
        plannedSetsTotal += Number(pt.targetSets);
        const doneSets = (it.sets || []).filter((st) => st?.done && !st?.isWarmup && st?.setType !== 'warmup').length;
        completedSetsTotal += doneSets;
      }

      if (
        pt &&
        Number.isFinite(Number(pt.orderIndex)) &&
        Number.isFinite(Number(it.orderIndex)) &&
        !it.skipped
      ) {
        const diff = Number(it.orderIndex) - Number(pt.orderIndex);
        if (Math.abs(diff) >= 2 && nm) {
          const prev = orderShiftCounts.get(nm) || { name: nm, later: 0, earlier: 0 };
          if (diff >= 2) prev.later += 1;
          else prev.earlier += 1;
          orderShiftCounts.set(nm, prev);
        }
      }
    }
    if (sessionHasPlannedSets) plannedSetSessionsCount += 1;
  }

  const topSwaps = [...swapCounts.values()].sort((a, b) => b.count - a.count);
  const topShifts = [...orderShiftCounts.values()].sort((a, b) => b.later + b.earlier - (a.later + a.earlier));
  const topSkipped = [...skippedCounts.entries()].sort((a, b) => b[1] - a[1]);

  const setCompletionPct =
    plannedSetsTotal > 0 ? Math.round((completedSetsTotal / plannedSetsTotal) * 100) : null;

  const insights = [];
  if (setCompletionPct !== null) {
    const scopeNote =
      plannedSetSessionsCount > 0
        ? ` across ${plannedSetSessionsCount} planned ${plannedSetSessionsCount === 1 ? 'session' : 'sessions'}`
        : '';
    insights.push(
      `Completed ${completedSetsTotal} of ${plannedSetsTotal} planned working sets (${setCompletionPct}%)${scopeNote}.`
    );
  }
  if (topSwaps.length > 0) {
    const sw = topSwaps[0];
    const modeNote =
      sw.updatedPlan > 0 && sw.justToday === 0
        ? 'plan updated'
        : sw.justToday > 0 && sw.updatedPlan === 0
        ? 'just today'
        : `${sw.justToday} today · ${sw.updatedPlan} plan`;
    insights.push(`Most frequent swap: ${sw.from} → ${sw.to} (${sw.count}×, ${modeNote}).`);
  }
  if (topShifts.length > 0) {
    const sh = topShifts[0];
    const dir = sh.later >= sh.earlier ? 'later' : 'earlier';
    const cnt = Math.max(sh.later, sh.earlier);
    insights.push(`${sh.name} was often moved ${dir} than planned (${cnt}×).`);
  }
  if (topSkipped.length > 0) {
    const [skName, skCount] = topSkipped[0];
    insights.push(`Skipped most often: ${skName} (${skCount}×) — adjust the plan if it no longer fits.`);
  }

  const hasData = insights.length > 0;
  return {
    hasData,
    plannedSessionsCount,
    plannedSetsTotal,
    completedSetsTotal,
    setCompletionPct,
    topSwaps: topSwaps.slice(0, 3),
    topShifts: topShifts.slice(0, 3),
    topSkipped: topSkipped.slice(0, 3).map(([name, count]) => ({ name, count })),
    insights: insights.slice(0, 4),
    emptyNote:
      'Log a few planned sessions with swaps or sets to see neutral Plan vs. Reality patterns here.',
  };
}

import { detectReturnToBaseline } from './sportsScience.js';
export { detectReturnToBaseline };

/**
 * Generates a clean, 1-page offline Coach / Physio summary in Markdown.
 * Clearly distinguishes tracked signals from missing fields (zero invented data).
 */
export function buildAthleticResume({
  allSessions = [],
  allPrograms = [],
  athleteProfile = null,
  weightUnit = 'kg',
  distUnit = 'km',
  now = new Date(),
} = {}) {
  const completed = [...(allSessions || [])]
    .filter((s) => s && s.status === 'completed' && s.localDate)
    .sort((a, b) => a.localDate.localeCompare(b.localDate) || (a.timestamp || 0) - (b.timestamp || 0));

  const todayStr = toLocalDateString(now);
  const firstDate = completed[0]?.localDate || null;
  const lastDate = completed[completed.length - 1]?.localDate || null;

  // Sport distribution
  const sportCounts = new Map();
  for (const s of completed) {
    const mods = new Set((s.items || []).map((it) => it?.itemModality || s.modality).filter(Boolean));
    if (mods.size === 0 && s.modality) mods.add(s.modality);
    for (const m of mods) {
      sportCounts.set(m, (sportCounts.get(m) || 0) + 1);
    }
  }
  const sportLines = [...sportCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([mod, count]) => `- ${getModalityMeta(mod).label}: ${count} ${count === 1 ? 'session' : 'sessions'}`);

  // All-time PRs
  const prs = computeAllTimePRs(completed, weightUnit, distUnit).slice(0, 12);

  // Recent 28-day muscle-set landmarks
  const refDt = parseLocalDate(lastDate || todayStr);
  const cutoffDt = new Date(refDt.getTime() - 27 * 86400000);
  const cutoffStr = toLocalDateString(cutoffDt);
  const recent28d = completed.filter((s) => s.localDate >= cutoffStr);
  const landmarks = computeMuscleSetLandmarks(recent28d) || [];
  const activeLandmarks = landmarks.filter((g) => (g?.sets || 0) > 0);

  // Plateaus
  const plateaus = detectPlateaus(completed, weightUnit);

  // Sore / Pain tags
  const painEvents = [];
  for (const s of [...completed].reverse()) {
    for (const it of s.items || []) {
      if (hasPainOrSoreness(it)) {
        const tag = it.setTag || 'Sore / Pain';
        painEvents.push(`- ${s.localDate}: ${getShortExerciseName(it.name || 'Movement')} (${tag})`);
      }
    }
    if (painEvents.length >= 10) break;
  }

  // Tracked vs. missing transparency checklist
  const checks = [
    ['Bodyweight', Boolean(athleteProfile?.bodyweightKg > 0)],
    ['Session effort (sRPE)', completed.some((s) => Number(s.sRpeLoad) > 0)],
    ['Readiness check-ins', completed.some((s) => s.readiness && typeof s.readiness === 'object')],
    ['Per-set rest timestamps', completed.some((s) => (s.items || []).some((it) => (it.sets || []).some((st) => st?.completedAt)))],
    ['Swap provenance', completed.some((s) => (s.items || []).some((it) => it?.swappedFrom))],
    ['Sore / Pain tags', painEvents.length > 0],
    ['Break reasons', completed.some((s) => Boolean(s.breakReason))],
  ];
  const trackedFields = checks.filter(([, ok]) => ok).map(([label]) => label);
  const missingFields = checks.filter(([, ok]) => !ok).map(([label]) => label);

  const lines = [
    '# Athletic Resume (Athix Summary)',
    `Generated: ${todayStr}`,
  ];
  if (athleteProfile?.name) lines.push(`Athlete: ${athleteProfile.name}`);
  if (athleteProfile?.bodyweightKg > 0) {
    lines.push(`Bodyweight: ${convertWeightFromKg(athleteProfile.bodyweightKg, weightUnit)} ${weightUnit}`);
  }
  const activeProg = (allPrograms || []).find((p) => p?.isActive === 1);
  if (activeProg?.name) lines.push(`Current Plan: ${activeProg.name} (v${activeProg.version || 1})`);

  lines.push('', '## Training Overview');
  if (completed.length === 0) {
    lines.push('No completed sessions logged yet.');
  } else {
    lines.push(`- Span: ${firstDate} → ${lastDate}`);
    lines.push(`- Completed Sessions: ${completed.length}`);
    if (sportLines.length > 0) {
      lines.push(...sportLines);
    }
  }

  lines.push('', '## All-Time Bests');
  if (prs.length === 0) {
    lines.push('None recorded yet.');
  } else {
    for (const pr of prs) {
      lines.push(`- ${getShortExerciseName(pr.name)}: ${pr.valueText} (${pr.subText} · ${pr.date})`);
    }
  }

  lines.push('', '## Recent 4-Week Working-Set Volume');
  if (activeLandmarks.length === 0) {
    lines.push('No working-set volume recorded in the last 4 weeks.');
  } else {
    for (const g of activeLandmarks) {
      lines.push(`- ${g.label}: ${Number((g.sets / 4).toFixed(1))} sets/wk (${g.sets} total)`);
    }
  }

  lines.push('', '## Active Plateaus');
  if (plateaus.length === 0) {
    lines.push('None detected across recent logs.');
  } else {
    for (const p of plateaus.slice(0, 5)) lines.push(`- ${p}`);
  }

  lines.push('', '## Logged Sore / Pain Flags');
  if (painEvents.length === 0) {
    lines.push('None tagged.');
  } else {
    lines.push(...painEvents);
  }

  lines.push('', '## Data Coverage');
  lines.push(`- Tracked: ${trackedFields.length ? trackedFields.join(', ') : 'Core session logs only'}`);
  lines.push(`- Not logged yet: ${missingFields.length ? missingFields.join(', ') : 'All key signals present'}`);

  return {
    text: lines.join('\n'),
    filename: `athix-athletic-resume-${todayStr}.md`,
    trackedFields,
    missingFields,
    sessionCount: completed.length,
  };
}
