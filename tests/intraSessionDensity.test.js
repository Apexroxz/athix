import test from 'node:test';
import assert from 'node:assert/strict';
import { computeIntraSessionDensity } from '../src/lib/sportsScience.js';

const BASE = 1700000000000;

test('computeIntraSessionDensity returns null for legacy, skipped, warmup, <2 sets, or batch-logged sets', () => {
  assert.equal(computeIntraSessionDensity(null), null);
  assert.equal(computeIntraSessionDensity({ skipped: true, sets: [{ done: true, completedAt: BASE }, { done: true, completedAt: BASE + 60000 }] }), null);
  assert.equal(computeIntraSessionDensity({ isWarmup: true, sets: [{ done: true, completedAt: BASE }, { done: true, completedAt: BASE + 60000 }] }), null);
  assert.equal(computeIntraSessionDensity({ sets: [{ done: true, reps: 8, weightKg: 60 }] }), null);
  assert.equal(computeIntraSessionDensity({ sets: [{ done: true, reps: 8, weightKg: 60, completedAt: BASE }] }), null);
  // Batch-logged sets (Match last / applyQuickRaw) share one completedAt timestamp
  assert.equal(
    computeIntraSessionDensity({
      sets: [
        { done: true, reps: 8, weightKg: 60, completedAt: BASE },
        { done: true, reps: 8, weightKg: 60, completedAt: BASE },
        { done: true, reps: 8, weightKg: 60, completedAt: BASE },
      ],
    }),
    null
  );
});

test('computeIntraSessionDensity computes activeSpanSec, kgPerMin, repsPerMin, avgRestSec, and positive rest drift', () => {
  // Intervals: 60s, 90s, 120s, 150s -> first half avg 75s, second half avg 135s -> drift +60s
  const item = {
    sets: [
      { done: true, isWarmup: true, reps: 10, weightKg: 20, completedAt: BASE - 120000 },
      { done: true, reps: 8, weightKg: 100, completedAt: BASE },
      { done: true, reps: 8, weightKg: 100, completedAt: BASE + 60000 },
      { done: true, reps: 8, weightKg: 100, completedAt: BASE + 150000 },
      { done: true, reps: 8, weightKg: 100, completedAt: BASE + 270000 },
      { done: true, reps: 8, weightKg: 100, completedAt: BASE + 420000 },
    ],
  };

  const out = computeIntraSessionDensity(item);
  assert.equal(out.setCountWithTimestamps, 5);
  assert.equal(out.activeSpanSec, 420); // 7 minutes
  assert.equal(out.excludedOutlierCount, 0);
  assert.equal(out.avgRestSec, 105);
  assert.equal(out.restDriftSec, 60);
  assert.equal(out.kgPerMin, Number(((40 * 100) / 7).toFixed(1)));
  assert.equal(out.repsPerMin, Number((40 / 7).toFixed(1)));
});

test('computeIntraSessionDensity detects negative rest drift (rest compression) and excludes outlier gaps', () => {
  // Intervals: 120s, 900s (outlier > 600s), 60s -> excluded=1, valid=[120, 60], drift=-60s
  const item = {
    sets: [
      { done: true, reps: 10, weightKg: 50, completedAt: BASE },
      { done: true, reps: 10, weightKg: 50, completedAt: BASE + 120000 },
      { done: true, reps: 10, weightKg: 50, completedAt: BASE + 1020000 },
      { done: true, reps: 10, weightKg: 50, completedAt: BASE + 1080000 },
    ],
  };

  const out = computeIntraSessionDensity(item, { maxRestSec: 600 });
  assert.equal(out.setCountWithTimestamps, 4);
  assert.equal(out.excludedOutlierCount, 1);
  assert.equal(out.activeSpanSec, 180); // 3 minutes
  assert.equal(out.avgRestSec, 90);
  assert.equal(out.restDriftSec, -60);
  assert.equal(out.kgPerMin, Number(((40 * 50) / 3).toFixed(1)));
  assert.equal(out.repsPerMin, Number((40 / 3).toFixed(1)));
});

test('computeIntraSessionDensity handles bodyweight + added load without inventing bodyweight', () => {
  const item = {
    isBodyweight: true,
    sets: [
      { done: true, reps: 10, weightKg: 10, completedAt: BASE },
      { done: true, reps: 10, weightKg: 10, completedAt: BASE + 60000 },
    ],
  };

  const withBw = computeIntraSessionDensity(item, { bodyweightKg: 70 });
  assert.equal(withBw.activeSpanSec, 60);
  assert.equal(withBw.kgPerMin, 1600); // 20 reps * (70 + 10) kg / 1 min
  assert.equal(withBw.repsPerMin, 20);
  assert.equal(withBw.restDriftSec, null); // only 1 interval

  const withoutBw = computeIntraSessionDensity(item, { bodyweightKg: 0 });
  assert.equal(withoutBw.kgPerMin, 200); // only logged added load (10 kg), no invented BW
});
