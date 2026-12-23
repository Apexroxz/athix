import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionComparison, computeSessionSummary } from '../src/lib/analytics.js';

function makeLiftSession(id, localDate, sets, opts = {}) {
  const items = opts.swapped
    ? [{ name: 'Incline Dumbbell Press', canonicalId: 'inc-db', itemModality: 'weightlifting', sets }]
    : [{ name: 'Barbell Bench Press - Medium Grip', canonicalId: 'bp', itemModality: 'weightlifting', sets }];
  const summary = computeSessionSummary(items);
  return {
    id,
    localDate,
    timestamp: id * 1000,
    programId: 1,
    dayId: 'd1',
    dayTitle: 'Push',
    modality: 'weightlifting',
    status: opts.status || 'completed',
    ...summary,
  };
}

test('STEP 3 multi-session maths: baseline, progress, decline, deload, partial, and swapped exercise', () => {
  // Session 1: Baseline (60 kg x 8 x 3 = 1440 kg vol, e1RM = 76)
  const s1 = makeLiftSession(1, '2026-12-01', [
    { weightKg: 60, reps: 8, done: true },
    { weightKg: 60, reps: 8, done: true },
    { weightKg: 60, reps: 8, done: true },
  ]);
  const c1 = buildSessionComparison(s1, [s1], 'kg', 'km');
  assert.equal(c1.previousSession, null);
  assert.equal(c1.overallProgress.direction, 'baseline');

  // Session 2: Progress (65 kg x 8 x 3 = 1560 kg vol, e1RM = 82.3, +8.3%)
  const s2 = makeLiftSession(2, '2026-12-05', [
    { weightKg: 65, reps: 8, done: true },
    { weightKg: 65, reps: 8, done: true },
    { weightKg: 65, reps: 8, done: true },
  ]);
  const c2 = buildSessionComparison(s2, [s1, s2], 'kg', 'km');
  assert.equal(c2.overallProgress.direction, 'up');
  assert.ok(c2.rows[0].isImproved);
  assert.ok(c2.rows[0].pctDelta > 0);

  // Session 3a: Decline (55 kg x 8 x 3 = 1320 kg vol, e1RM = 69.7, down vs s2)
  const s3Decline = makeLiftSession(3, '2026-12-09', [
    { weightKg: 55, reps: 8, done: true },
    { weightKg: 55, reps: 8, done: true },
    { weightKg: 55, reps: 8, done: true },
  ]);
  const c3Decline = buildSessionComparison(s3Decline, [s1, s2, s3Decline], 'kg', 'km');
  assert.equal(c3Decline.overallProgress.direction, 'down');
  assert.ok(c3Decline.rows[0].isDeclined);
  assert.ok(c3Decline.rows[0].pctDelta < 0);

  // Session 3b: Deload (40 kg x 5 x 2) — excluded from negative regression; Session 4 compares against s2, NOT deload!
  const s3Deload = makeLiftSession(
    4,
    '2026-12-10',
    [
      { weightKg: 40, reps: 5, done: true },
      { weightKg: 40, reps: 5, done: true },
    ],
    { status: 'deload' }
  );
  const cDeload = buildSessionComparison(s3Deload, [s1, s2, s3Deload], 'kg', 'km');
  assert.notEqual(cDeload.overallProgress.direction, 'down');

  const s4AfterDeload = makeLiftSession(5, '2026-12-14', [
    { weightKg: 67.5, reps: 8, done: true },
    { weightKg: 67.5, reps: 8, done: true },
    { weightKg: 67.5, reps: 8, done: true },
  ]);
  const c4 = buildSessionComparison(s4AfterDeload, [s1, s2, s3Deload, s4AfterDeload], 'kg', 'km');
  assert.equal(c4.previousSession.id, s2.id);
  assert.equal(c4.overallProgress.direction, 'up');

  // Session 3c: Partial session (1 heavy set 67.5x8) — e1RM still beats s2 (85.5 vs 82.3), not penalized for fewer sets
  const sPartial = makeLiftSession(6, '2026-12-15', [{ weightKg: 67.5, reps: 8, done: true }], { status: 'partial' });
  const cPartial = buildSessionComparison(sPartial, [s1, s2, sPartial], 'kg', 'km');
  assert.equal(cPartial.rows[0].isImproved, true);

  // Session 3d: Swapped exercise (Incline Dumbbell Press) — no false comparison against Bench Press
  const sSwapped = makeLiftSession(
    7,
    '2026-12-18',
    [
      { weightKg: 25, reps: 10, done: true },
      { weightKg: 25, reps: 10, done: true },
    ],
    { swapped: true }
  );
  const cSwapped = buildSessionComparison(sSwapped, [s1, s2, sSwapped], 'kg', 'km');
  assert.equal(cSwapped.rows[0].prevDate, null);
  assert.equal(cSwapped.rows[0].pctDelta, null);
});

test('STEP 3 running 2nd session maths: 5k 28:30 -> 5k 27:30 improves pace', () => {
  const r1 = {
    id: 10,
    localDate: '2026-12-01',
    timestamp: 1000,
    dayTitle: '5K Run',
    modality: 'running',
    status: 'completed',
    ...computeSessionSummary([{ name: '5K Run', itemModality: 'running', distanceKm: 5, durationSec: 28 * 60 + 30 }]),
  };
  const r2 = {
    id: 11,
    localDate: '2026-12-08',
    timestamp: 2000,
    dayTitle: '5K Run',
    modality: 'running',
    status: 'completed',
    ...computeSessionSummary([{ name: '5K Run', itemModality: 'running', distanceKm: 5, durationSec: 27 * 60 + 30 }]),
  };
  const cmp = buildSessionComparison(r2, [r1, r2], 'kg', 'km');
  assert.equal(cmp.overallProgress.direction, 'up');
  assert.equal(cmp.rows[0].isImproved, true);
  assert.equal(cmp.rows[0].deltaText, '-12s/km');
});
