/**
 * One place that decides what "better" means for each kind of training.
 * Weights are judged by load and reps, bodyweight work by reps, holds by
 * seconds, runs by pace at a similar distance, and rounds by rounds.
 */
import { computeSafeEst1RMKg } from './compareEngine.js';
import { getShortExerciseName, resolveMovementName } from './exerciseCatalog.js';
import { convertDistanceFromKm, convertWeightFromKg, formatSecondsToTime } from './modalities.js';

const LIFT_MODS = new Set(['weightlifting', 'hypertrophy', 'calisthenics', 'lifting', 'powerlifting', 'bodybuilding']);
const HOLD_NAME = /\b(planks?|wall\s*sits?|l-sits?|handstand\s*holds?|hollow\s*(?:body\s*)?holds?|dead\s*hangs?)\b/i;
/** Above this many reps an estimated max is guesswork, so reps decide. */
const MAX_ESTIMATE_REPS = 12;
const NOMINAL_BODYWEIGHT_KG = 75;

export function isLiftModality(mod) {
  return LIFT_MODS.has(String(mod || 'weightlifting').toLowerCase());
}

export function isHoldItem(item) {
  if (!item) return false;
  if (item.isTimedHold || HOLD_NAME.test(item.name || '')) return true;
  const sets = workingSets(item);
  return sets.length > 0 && sets.every((s) => Number(s.holdSec) > 0);
}

export function workingSets(item) {
  if (!item || item.isWarmup) return [];
  return (item.sets || []).filter((s) => s && !s.isWarmup && s.setType !== 'warmup' && s.done !== false);
}

function holdSeconds(set) {
  return Number(set.holdSec) > 0 ? Number(set.holdSec) : Number(set.reps) || 0;
}

/**
 * Describes the work in one lifting item: how it is measured and its best set.
 * kind: 'load' | 'reps' | 'hold' | 'added' (bodyweight plus or minus weight)
 */
export function measureLift(item) {
  const sets = workingSets(item);
  if (!item || item.skipped) return null;
  if (sets.length === 0) {
    // Old imports sometimes kept only the top weight.
    const top = Number(item.topWeightKg) || 0;
    if (top <= 0 || item.isWarmup || item.isBodyweight || (item.sets || []).length > 0) return null;
    const only = { weightKg: top, reps: 0 };
    return { kind: 'load', setCount: 0, sets: [only], heaviest: only, total: 0, volume: 0 };
  }

  if (isHoldItem(item)) {
    const secs = sets.map(holdSeconds);
    return { kind: 'hold', setCount: sets.length, best: Math.max(...secs), total: secs.reduce((a, b) => a + b, 0) };
  }

  const list = sets.map((s) => ({ weightKg: Number(s.weightKg) || 0, reps: Number(s.reps) || 0 }));
  const totalReps = list.reduce((sum, s) => sum + s.reps, 0);
  const hasWeight = list.some((s) => s.weightKg !== 0);
  if (!hasWeight) {
    return { kind: 'reps', setCount: list.length, best: Math.max(...list.map((s) => s.reps)), total: totalReps };
  }

  const heaviest = list.reduce((a, b) =>
    b.weightKg > a.weightKg || (b.weightKg === a.weightKg && b.reps > a.reps) ? b : a
  );
  return {
    kind: item.isBodyweight ? 'added' : 'load',
    setCount: list.length,
    sets: list,
    heaviest,
    total: totalReps,
    volume: list.reduce((sum, s) => sum + s.weightKg * s.reps, 0),
  };
}

function bestBy(sets, score) {
  return sets.reduce((a, b) => (score(b) > score(a) ? b : a));
}

/** Strength estimate that keeps rising past 12 reps, used only to rank sets. */
function setScore(set, baseKg = 0) {
  const load = Math.max(0, baseKg + set.weightKg);
  if (load <= 0 || set.reps <= 0) return 0;
  return set.reps === 1 ? load : load * (1 + Math.min(set.reps, 40) / 30);
}

const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;
const plural = (n, word) => `${signed(n)} ${word}${Math.abs(n) === 1 ? '' : 's'}`;
const pct = (now, before) => (before > 0 ? Number((((now - before) / before) * 100).toFixed(1)) : null);

function weightDelta(nowKg, beforeKg, unit) {
  return Number((convertWeightFromKg(nowKg, unit) - convertWeightFromKg(beforeKg, unit)).toFixed(1));
}

const up = (deltaText, pctDelta = null, note = null) => ({ verdict: 'up', deltaText, pctDelta, note });
const down = (deltaText, pctDelta = null, note = null) => ({ verdict: 'down', deltaText, pctDelta, note });
const held = (note = null, deltaText = 'Held') => ({ verdict: 'held', deltaText, pctDelta: 0, note });
const notCompared = (reason, note = null) => ({ verdict: 'none', deltaText: `Not compared: ${reason}`, pctDelta: null, note });

/** Compares two measured lifts. Returns verdict, plain delta text, pct and a note. */
export function compareLift(now, before, { weightUnit = 'kg', bodyweightKg = 0 } = {}) {
  if (!now || !before) return { verdict: 'new', deltaText: 'First time', pctDelta: null, note: null };
  const kinds = new Set([now.kind, before.kind]);
  if (kinds.size > 1) {
    return notCompared(kinds.has('hold') ? 'holds and reps' : 'weighted and bodyweight');
  }

  if (now.kind === 'reps' || now.kind === 'hold') {
    const fmt = (n) => (now.kind === 'hold' ? `${signed(n)}s` : plural(n, 'rep'));
    if (now.best > before.best) return up(fmt(now.best - before.best), pct(now.best, before.best));
    const totalDelta = now.total - before.total;
    if (now.best === before.best) {
      if (totalDelta > 0) return up(`${fmt(totalDelta)} total`, pct(now.total, before.total));
      if (totalDelta < 0 && now.setCount >= before.setCount) return down(`${fmt(totalDelta)} total`, pct(now.total, before.total));
      return held();
    }
    if (totalDelta > 0) return up(`${fmt(totalDelta)} total`, pct(now.total, before.total));
    return down(fmt(now.best - before.best), pct(now.best, before.best));
  }

  // The same bodyweight is used on both days, so gaining or losing weight is never "progress".
  const base = now.kind === 'added' ? bodyweightKg || NOMINAL_BODYWEIGHT_KG : 0;
  const a = bestBy(now.sets, (s) => setScore(s, base));
  const b = bestBy(before.sets, (s) => setScore(s, base));
  const scorePct = pct(setScore(a, base), setScore(b, base));
  const dW = weightDelta(a.weightKg, b.weightKg, weightUnit);
  const dR = a.reps - b.reps;
  const kg = `${signed(dW)} ${weightUnit}`;

  if (dW === 0 && dR === 0) {
    const moreReps = now.total - before.total;
    if (now.setCount > before.setCount && moreReps > 0) {
      return up(plural(now.setCount - before.setCount, 'set'), pct(now.total, before.total));
    }
    if (moreReps > 0) return up(`${plural(moreReps, 'rep')} total`, pct(now.total, before.total));
    return held();
  }
  if (dW === 0) return dR > 0 ? up(plural(dR, 'rep'), scorePct) : down(plural(dR, 'rep'), scorePct);
  if (dR === 0) return dW > 0 ? up(kg, scorePct) : down(kg, scorePct);
  if (dW > 0 && dR > 0) return up(`${kg}, ${plural(dR, 'rep')}`, scorePct);
  if (dW < 0 && dR < 0) return down(`${kg}, ${plural(dR, 'rep')}`, scorePct);

  // Weight and reps moved in opposite directions.
  const mixed = `${kg}, ${plural(dR, 'rep')}`;
  if (scorePct !== null && scorePct > 0.5) return up(mixed, scorePct);
  if (scorePct !== null && scorePct >= -1.5) return held(null, mixed);
  if (Math.abs(dR) >= 3) return notCompared('different rep range', dW > 0 ? 'Heavier weight for fewer reps.' : 'Lighter weight for more reps.');
  return down(mixed, scorePct);
}

/** "70 kg × 8", "12 reps", "1:30 hold", "+10 kg × 5". */
export function formatBestSet(item, weightUnit = 'kg') {
  const m = measureLift(item);
  if (!m) return null;
  if (m.kind === 'hold') return m.best > 0 ? `${formatSecondsToTime(m.best)} hold` : null;
  if (m.kind === 'reps') return m.best > 0 ? `${m.best} ${m.best === 1 ? 'rep' : 'reps'}` : null;
  const best = m.kind === 'load' ? m.heaviest : bestBy(m.sets, (s) => setScore(s, NOMINAL_BODYWEIGHT_KG));
  const w = convertWeightFromKg(best.weightKg, weightUnit);
  if (m.kind === 'load') return best.reps > 0 ? `${w} ${weightUnit} × ${best.reps}` : `${w} ${weightUnit}`;
  if (w === 0) return `${best.reps} reps`;
  return `${w > 0 ? '+' : '−'}${Math.abs(w)} ${weightUnit} × ${best.reps}`;
}

/* ------------------------------------------------------------------ records */

const RUN_DISTANCES = [
  { km: 1, label: '1 km' },
  { km: 1.609, label: '1 mile' },
  { km: 3, label: '3 km' },
  { km: 5, label: '5 km' },
  { km: 10, label: '10 km' },
  { km: 15, label: '15 km' },
  { km: 21.0975, label: 'Half marathon' },
  { km: 42.195, label: 'Marathon' },
];

export function runDistanceBucket(distanceKm) {
  const d = Number(distanceKm) || 0;
  return RUN_DISTANCES.find((b) => Math.abs(d - b.km) / b.km <= 0.06) || null;
}

export function movementKey(item) {
  return String(item?.canonicalId || resolveMovementName(item?.name || '')?.canonicalId || item?.name || '').toLowerCase();
}

/** AMRAP "14+6" becomes rounds and reps; null for anything else. */
export function splitRoundsAndReps(item) {
  const m = String(item?.scoreDisplay || '').match(/^(\d+)\s*(?:\+\s*(\d+)|rounds?)$/i);
  return m ? { rounds: Number(m[1]), reps: Number(m[2]) || 0 } : null;
}

/**
 * Every record an item could set. A higher score is always better.
 */
function recordCandidates(item, sessionModality, sessionBodyweightKg = 0) {
  if (!item || item.skipped || item.isWarmup) return [];
  const mod = String(item.itemModality || sessionModality || 'weightlifting').toLowerCase();
  const key = movementKey(item);
  const name = item.name || 'Exercise';
  const out = [];

  if (mod === 'running') {
    const dist = Number(item.distanceKm) || 0;
    const sec = Number(item.durationSec) || (Number(item.durationMin) || 0) * 60;
    const bucket = runDistanceBucket(dist);
    if (bucket && sec > 0) {
      const pace = sec / dist;
      out.push({ slot: `run:${bucket.km}`, group: 'run', kind: 'pace', name: `Fastest ${bucket.label}`, score: -pace, paceSecPerKm: pace, distanceKm: dist, durationSec: sec });
    }
    if (dist > 0) out.push({ slot: 'run:longest', group: 'run', kind: 'distance', name: 'Longest run', score: dist, distanceKm: dist, durationSec: sec });
    return out;
  }
  if (mod === 'boxing' || mod === 'hiit') {
    const rounds = Number(item.roundsCompleted ?? item.rounds) || 0;
    if (rounds > 0) out.push({ slot: `rounds:${mod}`, group: 'rounds', kind: 'rounds', name: mod === 'hiit' ? 'Most HIIT rounds' : 'Most boxing rounds', score: rounds });
    return out;
  }
  if (mod === 'crossfit') {
    const score = Number(item.numericScore);
    if (!Number.isFinite(score) || score <= 0) return out;
    const split = splitRoundsAndReps(item);
    const lower = item.scoreDirection === 'lower_is_better';
    const value = split ? split.rounds + split.reps / 1000 : lower ? -score : score;
    out.push({ slot: `wod:${key}:${item.scaling || 'Rx'}:${lower ? 'time' : 'score'}`, group: 'wod', kind: 'wod', name, score: value, display: item.scoreDisplay });
    return out;
  }
  if (!isLiftModality(mod)) return out;

  const m = measureLift(item);
  if (!m) return out;
  if (m.kind === 'hold' || m.kind === 'reps') {
    if (m.best > 0) out.push({ slot: `${m.kind}:${key}`, group: key, kind: m.kind, name, score: m.best });
    return out;
  }
  if (m.kind === 'added') {
    const base = Number(item.bodyweightKg) || Number(sessionBodyweightKg) || NOMINAL_BODYWEIGHT_KG;
    const best = bestBy(m.sets, (s) => setScore(s, base));
    // Scored on a fixed bodyweight so a heavier body alone never sets a record.
    if (best.reps > 0) out.push({ slot: `added:${key}`, group: key, kind: 'added', name, score: setScore(best, NOMINAL_BODYWEIGHT_KG), weightKg: best.weightKg, reps: best.reps });
    return out;
  }
  if (m.heaviest.weightKg > 0 && (m.heaviest.reps > 0 || m.setCount === 0)) {
    out.push({ slot: `weight:${key}`, group: key, kind: 'weight', name, score: m.heaviest.weightKg, weightKg: m.heaviest.weightKg, reps: m.heaviest.reps });
  }
  const estimable = m.sets.filter((s) => s.reps > 0 && s.reps <= MAX_ESTIMATE_REPS && s.weightKg > 0);
  if (estimable.length) {
    const best = bestBy(estimable, (s) => computeSafeEst1RMKg(s.weightKg, s.reps));
    out.push({ slot: `max:${key}`, group: key, kind: 'max', name, score: computeSafeEst1RMKg(best.weightKg, best.reps), weightKg: best.weightKg, reps: best.reps });
  }
  // High-rep work: most reps at that exact weight.
  for (const s of m.sets) {
    if (s.reps > MAX_ESTIMATE_REPS && s.weightKg > 0) {
      out.push({ slot: `repsAt:${key}:${s.weightKg.toFixed(1)}`, group: key, kind: 'repsAt', name, score: s.reps, weightKg: s.weightKg, reps: s.reps });
    }
  }
  return out;
}

/**
 * Walks completed sessions in order. Returns the current best for every
 * record slot and each time a previous best was actually beaten.
 */
export function collectRecords(sessions = []) {
  const ordered = (sessions || [])
    .filter((s) => s && s.status === 'completed')
    .sort((a, b) => String(a.localDate).localeCompare(String(b.localDate)) || (a.timestamp || 0) - (b.timestamp || 0));
  const best = new Map();
  const broken = [];
  for (const s of ordered) {
    const today = new Map();
    for (const item of s.items || []) {
      for (const c of recordCandidates(item, s.modality, s.bodyweightKg)) {
        const cur = today.get(c.slot);
        if (!cur || c.score > cur.score) today.set(c.slot, { ...c, date: s.localDate, sessionId: s.id });
      }
    }
    for (const [slot, c] of today) {
      const prev = best.get(slot);
      if (prev && c.score > prev.score + 1e-6) broken.push({ ...c, previous: prev });
      if (!prev || c.score > prev.score + 1e-6) best.set(slot, c);
    }
  }
  return { best, broken };
}

/** "75 kg × 5", "4:44/km", "12 reps". */
export function formatRecordValue(rec, weightUnit = 'kg', distUnit = 'km') {
  const w = () => convertWeightFromKg(rec.weightKg || 0, weightUnit);
  const num = (n) => Number(n.toFixed(2));
  switch (rec.kind) {
    case 'hold':
      return `${formatSecondsToTime(rec.score)} hold`;
    case 'reps':
      return `${rec.score} ${rec.score === 1 ? 'rep' : 'reps'}`;
    case 'added':
      return w() === 0 ? `${rec.reps} reps` : `${w() > 0 ? '+' : '−'}${Math.abs(w())} ${weightUnit} × ${rec.reps}`;
    case 'pace':
      return `${formatSecondsToTime(rec.durationSec)} · ${formatSecondsToTime(Math.round(rec.paceSecPerKm * (distUnit === 'mi' ? 1.60934 : 1)))}/${distUnit}`;
    case 'distance':
      return `${num(convertDistanceFromKm(rec.distanceKm, distUnit))} ${distUnit}`;
    case 'rounds':
      return `${rec.score} rounds`;
    case 'wod':
      return rec.display || String(Math.abs(rec.score));
    default:
      return rec.reps > 0 ? `${w()} ${weightUnit} × ${rec.reps}` : `${w()} ${weightUnit}`;
  }
}

const RECORD_RANK = { weight: 3, max: 2, repsAt: 1 };

/** One line per movement: the most meaningful record beaten, newest first. */
export function summarizeBrokenRecords(broken, weightUnit = 'kg', distUnit = 'km') {
  const byGroup = new Map();
  for (const r of broken) {
    const groupKey = r.group === 'run' || r.group === 'rounds' || r.group === 'wod' ? r.slot : r.group;
    const cur = byGroup.get(groupKey);
    const newer = !cur || r.date > cur.date;
    const sameDayBetter = cur && r.date === cur.date && (RECORD_RANK[r.kind] || 0) >= (RECORD_RANK[cur.kind] || 0);
    if (newer || sameDayBetter) byGroup.set(groupKey, r);
  }
  const why = { weight: 'heaviest yet', max: 'strongest set yet', repsAt: 'most reps at this weight', pace: '', distance: '', rounds: '', wod: 'best score' };
  return [...byGroup.values()]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => ({
      name: getShortExerciseName(r.name),
      value: formatRecordValue(r, weightUnit, distUnit),
      previous: r.previous ? formatRecordValue(r.previous, weightUnit, distUnit) : null,
      why: why[r.kind] ?? 'personal best',
      date: r.date,
      kind: r.kind,
      sessionId: r.sessionId,
    }));
}

/** Record kinds this item beat on its own day, given the earlier bests. */
export function recordsBeatenBy(item, sessionModality, best, bodyweightKg = 0) {
  return recordCandidates(item, sessionModality, bodyweightKg)
    .filter((c) => c.slot !== 'run:longest' && best.has(c.slot) && c.score > best.get(c.slot).score + 1e-6)
    .map((c) => c.kind);
}

/* ------------------------------------------------------------------ plateaus */

/**
 * A lift is stuck when its last 3 sessions show no gain in weight, reps or
 * sets. A planned light day is not a plateau.
 */
export function findPlateaus(sessionsInOrder, weightUnit = 'kg') {
  const byMovement = new Map();
  for (const s of sessionsInOrder) {
    for (const item of s.items || []) {
      const mod = item?.itemModality || s.modality;
      if (!isLiftModality(mod)) continue;
      const m = measureLift(item);
      if (!m) continue;
      const k = movementKey(item);
      if (!byMovement.has(k)) byMovement.set(k, []);
      byMovement.get(k).push({ m, item });
    }
  }
  const alerts = [];
  for (const list of byMovement.values()) {
    if (list.length < 3) continue;
    const [a, b, c] = list.slice(-3);
    const opts = { weightUnit, bodyweightKg: NOMINAL_BODYWEIGHT_KG };
    const steps = [compareLift(b.m, a.m, opts), compareLift(c.m, b.m, opts), compareLift(c.m, a.m, opts)];
    if (steps.some((r) => r.verdict === 'up' || r.verdict === 'none' || r.verdict === 'new')) continue;
    if (steps.some((r) => r.pctDelta !== null && r.pctDelta < -8)) continue;
    alerts.push({ name: getShortExerciseName(c.item.name), best: formatBestSet(c.item, weightUnit) });
  }
  return alerts;
}

/** Weight actually moved in a session. Bodyweight itself is never counted as lifted. */
export function liftedVolumeKg(session) {
  let sum = 0;
  let sawSets = false;
  for (const item of session?.items || []) {
    if (!item || item.skipped || !isLiftModality(item.itemModality || session.modality)) continue;
    for (const s of workingSets(item)) {
      sawSets = true;
      if (isHoldItem(item)) continue;
      sum += Math.max(0, Number(s.weightKg) || 0) * (Number(s.reps) || 0);
      for (const sub of s.subSets || []) sum += Math.max(0, Number(sub.weightKg) || 0) * (Number(sub.reps) || 0);
    }
  }
  return sawSets ? sum : Number(session?.metrics?.totalVolumeKg) || 0;
}
