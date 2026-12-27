import test from 'node:test';
import assert from 'node:assert/strict';
import { PRIOR_MUSCLE_SETS_THRESHOLD, buildSessionComparison } from '../src/lib/analytics.js';

function makeLiftItem({ name, orderIndex, weightKg, reps = 5, setsCount = 3, isWarmup = false, skipped = false, setType = 'straight' }) {
  const sets = Array.from({ length: setsCount }, () => ({
    weightKg,
    reps,
    done: true,
    isWarmup,
    setType,
  }));
  const vol = isWarmup || skipped ? 0 : weightKg * reps * setsCount;
  const e1rm = isWarmup || skipped ? 0 : Number((weightKg * (1 + Math.min(reps, 12) / 30)).toFixed(1));
  return {
    canonicalId: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    itemModality: 'weightlifting',
    orderIndex,
    isWarmup,
    skipped,
    sets,
    topWeightKg: isWarmup || skipped ? 0 : weightKg,
    volumeKg: vol,
    est1RMKg: e1rm,
    totalReps: isWarmup || skipped ? 0 : reps * setsCount,
  };
}

function makeSession(id, date, items, dayId = 'leg-day', dayTitle = 'Leg Day') {
  return {
    id,
    localDate: date,
    timestamp: id * 1000,
    dayId,
    dayTitle,
    modality: 'weightlifting',
    status: 'completed',
    items,
  };
}

test('PRIOR_MUSCLE_SETS_THRESHOLD constant is 3', () => {
  assert.equal(PRIOR_MUSCLE_SETS_THRESHOLD, 3);
});

test('1. Leg Press first, Squat second and lower -> Squat is Not compared: muscles already worked', () => {
  const prev = makeSession(1, '2026-12-20', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 100, setsCount: 3 }),
    makeLiftItem({ name: 'Leg Press', orderIndex: 1, weightKg: 160, setsCount: 3 }),
  ]);
  const curr = makeSession(2, '2026-12-27', [
    makeLiftItem({ name: 'Leg Press', orderIndex: 0, weightKg: 160, setsCount: 3 }),
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 1, weightKg: 90, setsCount: 3 }),
  ]);

  const cmp = buildSessionComparison(curr, [prev, curr], 'kg', 'km');
  const squat = cmp.rows.find((r) => /squat/i.test(r.name));
  assert.equal(squat.deltaText, 'Not compared: muscles already worked');
  assert.equal(squat.isDeclined, false);
  assert.equal(squat.pctDelta, null);
  assert.equal(cmp.overallProgress.declinedCount, 0);
  assert.equal(
    cmp.overallProgress.consistencyMessage,
    "Some lifts aren't compared today. A similar order next time gives a clearer view."
  );
  // Existing fatigue note must not repeat the consistency message
  assert.equal(cmp.contextAlerts.length, 0);
});

test('2. Curls and lateral raises before Squat, Squat lower -> counts as lower', () => {
  const prev = makeSession(1, '2026-12-20', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 100, setsCount: 3 }),
    makeLiftItem({ name: 'Dumbbell Bicep Curl', orderIndex: 1, weightKg: 14, setsCount: 3 }),
    makeLiftItem({ name: 'Side Lateral Raise', orderIndex: 2, weightKg: 10, setsCount: 3 }),
  ]);
  const curr = makeSession(2, '2026-12-27', [
    makeLiftItem({ name: 'Dumbbell Bicep Curl', orderIndex: 0, weightKg: 14, setsCount: 3 }),
    makeLiftItem({ name: 'Side Lateral Raise', orderIndex: 1, weightKg: 10, setsCount: 3 }),
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 2, weightKg: 90, setsCount: 3 }),
  ]);

  const cmp = buildSessionComparison(curr, [prev, curr], 'kg', 'km');
  const squat = cmp.rows.find((r) => /squat/i.test(r.name));
  assert.equal(squat.isDeclined, true);
  assert.notEqual(squat.deltaText, 'Not compared: muscles already worked');
  assert.notEqual(squat.deltaText, 'Not compared: done later');
  assert.equal(cmp.overallProgress.declinedCount, 1);
  assert.equal(cmp.overallProgress.consistencyMessage, null);
});

test('3. Squat moved earlier after fewer leg sets and higher -> Up with Fresher than last time note', () => {
  const prev = makeSession(1, '2026-12-20', [
    makeLiftItem({ name: 'Leg Press', orderIndex: 0, weightKg: 160, setsCount: 3 }),
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 1, weightKg: 95, setsCount: 3 }),
  ]);
  const curr = makeSession(2, '2026-12-27', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 105, setsCount: 3 }),
    makeLiftItem({ name: 'Leg Press', orderIndex: 1, weightKg: 160, setsCount: 3 }),
  ]);

  const cmp = buildSessionComparison(curr, [prev, curr], 'kg', 'km');
  const squat = cmp.rows.find((r) => /squat/i.test(r.name));
  assert.equal(squat.isImproved, true);
  assert.match(squat.contextNote || '', /Fresher than last time/);
});

test('4. Same order with 4+ similar sessions -> normal comparison + consistency encouragement', () => {
  const s1 = makeSession(1, '2026-12-01', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 95 }),
    makeLiftItem({ name: 'Leg Press', orderIndex: 1, weightKg: 150 }),
  ]);
  const s2 = makeSession(2, '2026-12-08', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 97.5 }),
    makeLiftItem({ name: 'Leg Press', orderIndex: 1, weightKg: 155 }),
  ]);
  const s3 = makeSession(3, '2026-12-15', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 100 }),
    makeLiftItem({ name: 'Leg Press', orderIndex: 1, weightKg: 160 }),
  ]);
  const s4 = makeSession(4, '2026-12-22', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 102.5 }),
    makeLiftItem({ name: 'Leg Press', orderIndex: 1, weightKg: 165 }),
  ]);

  const cmp = buildSessionComparison(s4, [s1, s2, s3, s4], 'kg', 'km');
  const squat = cmp.rows.find((r) => /squat/i.test(r.name));
  assert.equal(squat.isImproved, true);
  assert.equal(cmp.overallProgress.consistencyMessage, '4 similar sessions. Your trend is getting clearer.');
});

test('5. Warm-ups and skipped sets before Squat do not count toward prior muscle sets', () => {
  const prev = makeSession(1, '2026-12-20', [
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 0, weightKg: 100, setsCount: 3 }),
  ]);
  const curr = makeSession(2, '2026-12-27', [
    makeLiftItem({ name: 'Leg Press', orderIndex: 0, weightKg: 100, setsCount: 4, setType: 'warmup' }),
    makeLiftItem({ name: 'Leg Extensions', orderIndex: 1, weightKg: 50, setsCount: 4, skipped: true }),
    makeLiftItem({ name: 'Barbell Squat', orderIndex: 2, weightKg: 90, setsCount: 3 }),
  ]);

  const cmp = buildSessionComparison(curr, [prev, curr], 'kg', 'km');
  const squat = cmp.rows.find((r) => /squat/i.test(r.name));
  assert.equal(squat.isDeclined, true);
  assert.notEqual(squat.deltaText, 'Not compared: muscles already worked');
});
