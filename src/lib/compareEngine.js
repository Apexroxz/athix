/**
 * Pure, deterministic Offline Compare Intelligence Engine.
 * Handles real-life athlete exceptions with zero cloud calls and zero invented multipliers.
 */

const MAX_EPLEY_REPS = 12;

/**
 * Epley 1RM capped at 12 reps to prevent optimistic inflation on high-rep sets (15-25+).
 */
export function computeSafeEst1RMKg(weightKg, reps) {
  const w = Number(weightKg) || 0;
  const r = Number(reps) || 0;
  if (w <= 0 || r <= 0) return 0;
  if (r === 1) return w;
  const effectiveReps = Math.min(r, MAX_EPLEY_REPS);
  return w * (1 + effectiveReps / 30);
}

/**
 * Detects whether an athlete flagged soreness, pain, or injury on an exercise.
 */
export function hasPainOrSoreness(item) {
  if (!item) return false;
  if (item.injuryFlag === true) return true;
  const tag = String(item.setTag || '').toLowerCase();
  return /\b(sore|pain|injury|hurt|tweaked)\b/.test(tag);
}

/**
 * Returns true when working sets are predominantly high-rep (15+ reps),
 * where total volume/reps is more meaningful than estimated 1RM.
 */
export function isHighRepWork(item) {
  const working = (item?.sets || []).filter((s) => !s?.isWarmup && (Number(s?.reps) || 0) > 0);
  if (working.length === 0) return false;
  const avgReps = working.reduce((sum, s) => sum + Number(s.reps), 0) / working.length;
  return avgReps >= 15;
}

/**
 * Summarizes how many rows were protected from false declines in plain English.
 */
export function summarizeCompareExceptions(rows = []) {
  let laterCount = 0;
  let musclesWorkedCount = 0;
  let sameDayCount = 0;
  let painCount = 0;
  let deloadCount = 0;
  let comebackCount = 0;

  for (const r of rows || []) {
    const dt = String(r?.deltaText || '').toLowerCase();
    if (dt === 'not compared: done later') laterCount += 1;
    else if (dt === 'not compared: muscles already worked') musclesWorkedCount += 1;
    else if (dt === 'not compared: later session today') sameDayCount += 1;
    else if (dt === 'not compared: sore/pain') painCount += 1;
    else if (dt === 'not compared: return from break') comebackCount += 1;
    else if (dt === 'deload') deloadCount += 1;
  }

  const total = laterCount + musclesWorkedCount + sameDayCount + painCount + comebackCount;
  if (total === 0) return deloadCount > 0 ? 'Recovery day, so nothing counts as a drop.' : null;

  const parts = [];
  if (painCount > 0) parts.push(`${painCount} sore/pain`);
  if (comebackCount > 0) parts.push(`${comebackCount} return from break`);
  if (musclesWorkedCount > 0) parts.push(`${musclesWorkedCount} muscles worked`);
  if (laterCount > 0) parts.push(`${laterCount} done later`);
  if (sameDayCount > 0) parts.push(`${sameDayCount} later session today`);
  return `${total} protected from false ${total === 1 ? 'decline' : 'declines'} (${parts.join(' · ')}).`;
}

/**
 * Builds one honest, sport-aware Next Target without ever pushing load on
 * pain, deload, declined, or two-a-day fatigued sessions.
 */
export function buildSmartNextTarget({
  rows = [],
  latestSession = null,
  sameDayNote = null,
  comebackNote = null,
  weightUnit = 'kg',
  shortNameFn = (n) => n,
} = {}) {
  if (!latestSession) return null;
  if (latestSession.status === 'deload') {
    return 'Recovery day. Keep it light until your next hard one.';
  }

  const soreRow = rows.find(
    (r) => Boolean(r?.hasPain) || String(r?.deltaText || '').toLowerCase() === 'not compared: sore/pain'
  );
  if (soreRow) {
    return `Pause load jumps on ${shortNameFn(soreRow.rawName || soreRow.name)} until soreness/pain clears.`;
  }

  if (comebackNote) {
    return comebackNote;
  }

  if (sameDayNote) {
    return null;
  }

  const improvedLift = rows.find(
    (r) =>
      !r.skipped &&
      r.isImproved &&
      !r.isPr &&
      ['weightlifting', 'hypertrophy'].includes(r.modality)
  );
  if (improvedLift) {
    const nm = shortNameFn(improvedLift.rawName || improvedLift.name);
    if (improvedLift.isHighRep) {
      return `Add 1–2 reps per set on ${nm} before bumping load.`;
    }
    const light = (improvedLift.bestSet?.weightKg || 0) < 20;
    const step = weightUnit === 'lbs' ? (light ? '+2.5 lbs' : '+5 lbs') : light ? '+1 kg' : '+2.5 kg';
    return `Keep the same clean form on ${nm}, or try ${step} once all sets hit the top of your rep range.`;
  }

  const prLift = rows.find(
    (r) => !r.skipped && r.isPr && ['weightlifting', 'hypertrophy'].includes(r.modality)
  );
  if (prLift) {
    return `New best on ${shortNameFn(prLift.rawName || prLift.name)}. Repeat it next time before you add more.`;
  }

  const calLevelUp = rows.find(
    (r) => !r.skipped && r.isImproved && r.modality === 'calisthenics'
  );
  if (calLevelUp) {
    return `Build clean hold time on ${shortNameFn(calLevelUp.rawName || calLevelUp.name)} before moving up a tier.`;
  }

  const improvedRun = rows.find((r) => !r.skipped && r.isImproved && r.modality === 'running');
  if (improvedRun) {
    return 'You got faster. Keep most runs easy so you recover.';
  }

  const improvedBox = rows.find((r) => !r.skipped && r.isImproved && r.modality === 'boxing');
  if (improvedBox) {
    return 'Strong rounds. Keep the same rest next time.';
  }

  return null;
}
