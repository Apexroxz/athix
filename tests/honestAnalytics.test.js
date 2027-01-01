import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionComparison, computeItemMetrics } from '../src/lib/analytics.js';
import { parseCrossFitScore } from '../src/lib/workoutParser.js';

test('lifting comparison uses Est. 1RM so fewer heavy sets show strength improvement + PR + set note', () => {
  const prev = {
    id: 1,
    localDate: '2026-12-10',
    timestamp: 1000,
    dayTitle: 'Push',
    modality: 'weightlifting',
    status: 'completed',
    items: [
      computeItemMetrics({
        name: 'Barbell Bench Press - Medium Grip',
        canonicalId: 'bp',
        itemModality: 'weightlifting',
        orderIndex: 0,
        sets: [
          { weightKg: 60, reps: 8, isWarmup: false },
          { weightKg: 60, reps: 8, isWarmup: false },
          { weightKg: 60, reps: 8, isWarmup: false },
          { weightKg: 60, reps: 8, isWarmup: false },
        ],
      }),
    ],
  };
  const latest = {
    id: 2,
    localDate: '2026-12-22',
    timestamp: 2000,
    dayTitle: 'Push',
    modality: 'weightlifting',
    status: 'completed',
    items: [
      computeItemMetrics({
        name: 'Barbell Bench Press - Medium Grip',
        canonicalId: 'bp',
        itemModality: 'weightlifting',
        orderIndex: 2,
        sets: [
          { weightKg: 80, reps: 5, isWarmup: false },
          { weightKg: 80, reps: 5, isWarmup: false },
        ],
      }),
    ],
  };

  const cmp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  const row = cmp.rows[0];
  assert.equal(row.isImproved, true, '80x5 (e1RM 93.3) beats 60x8 (e1RM 76) even with lower total volume');
  assert.equal(row.isPr, true);
  assert.match(row.contextNote, /2 sets vs 4 last time/);
  assert.doesNotMatch(row.contextNote, /Order #3 \(was #1\)/);
});

test('running pace skips misleading % delta across very different distances', () => {
  const prev = {
    id: 1,
    localDate: '2026-12-10',
    timestamp: 1000,
    dayTitle: 'Run',
    modality: 'running',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Run', canonicalId: 'run', itemModality: 'running', distanceKm: 10, durationSec: 3600 })],
  };
  const latest = {
    id: 2,
    localDate: '2026-12-22',
    timestamp: 2000,
    dayTitle: 'Run',
    modality: 'running',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Run', canonicalId: 'run', itemModality: 'running', distanceKm: 3, durationSec: 855 })],
  };
  const cmp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  assert.equal(cmp.rows[0].pctDelta, null);
  assert.match(cmp.rows[0].deltaText, /Shorter/);
});

test('boxing is judged by rounds and time, effort is only shown, and timed holds format as MM:SS', () => {
  const bPrev = {
    id: 1,
    localDate: '2026-12-10',
    timestamp: 1000,
    dayTitle: 'Boxing',
    modality: 'boxing',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Heavy Bag', canonicalId: 'bag', itemModality: 'boxing', roundsCompleted: 6, durationMin: 18, rpe: 6 })],
  };
  const bLatest = {
    id: 2,
    localDate: '2026-12-22',
    timestamp: 2000,
    dayTitle: 'Boxing',
    modality: 'boxing',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Heavy Bag', canonicalId: 'bag', itemModality: 'boxing', roundsCompleted: 6, durationMin: 18, rpe: 8 })],
  };
  const bCmp = buildSessionComparison(bLatest, [bPrev, bLatest], 'kg', 'km');
  assert.equal(bCmp.rows[0].verdict, 'held', 'the same rounds feeling harder is not progress');
  assert.match(bCmp.rows[0].contextNote, /Effort 6 → 8/);

  const hold = computeItemMetrics({
    name: 'Plank',
    canonicalId: 'plank',
    itemModality: 'calisthenics',
    isBodyweight: true,
    isTimedHold: true,
    sets: [{ weightKg: 0, reps: 60 }, { weightKg: 0, reps: 60 }, { weightKg: 0, reps: 60 }],
  });
  const hCmp = buildSessionComparison({ id: 3, localDate: '2026-12-22', timestamp: 3000, dayTitle: 'Core', modality: 'calisthenics', status: 'completed', items: [hold] }, [], 'kg', 'km');
  assert.equal(hCmp.rows[0].latestText, '1:00 hold', 'shows the best single hold');

  const amrap = parseCrossFitScore('6+120', 'AMRAP');
  assert.equal(amrap.numericScore, 6.12);
});
