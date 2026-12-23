import test from 'node:test';
import assert from 'node:assert/strict';
import { computeOverloadSuggestion } from '../src/lib/gymClassifier.js';
import {
  buildSessionComparison,
  computeItemMetrics,
  computeMuscleBalance,
  detectPlateaus,
} from '../src/lib/analytics.js';
import { parseWorkoutPlan } from '../src/lib/workoutParser.js';

test('double progression suggests reps within range then bumps weight at top of range', () => {
  const parsed = parseWorkoutPlan('Push\nIncline DB Press 3x8-12 @ 30kg', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.equal(item.targetReps, 8);
  assert.equal(item.targetRepsMax, 12);

  const midPrev = {
    sets: [
      { weightKg: 30, reps: 10, isWarmup: false },
      { weightKg: 30, reps: 10, isWarmup: false },
      { weightKg: 30, reps: 9, isWarmup: false },
    ],
  };
  assert.equal(computeOverloadSuggestion(midPrev, item, 'kg'), 'Aim 10 reps at 30 kg');

  const topPrev = {
    sets: [
      { weightKg: 30, reps: 12, isWarmup: false },
      { weightKg: 30, reps: 12, isWarmup: false },
      { weightKg: 30, reps: 12, isWarmup: false },
    ],
  };
  assert.equal(computeOverloadSuggestion(topPrev, item, 'kg'), 'Try 32.5 kg × 8');
});

test('boxing drill mismatch avoids misleading % delta', () => {
  const s1 = {
    id: 1,
    localDate: '2026-12-10',
    timestamp: 1000,
    dayTitle: 'Boxing',
    modality: 'boxing',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Boxing', canonicalId: 'box', itemModality: 'boxing', roundsCompleted: 6, durationMin: 18, rpe: 6, drillType: 'Shadow' })],
  };
  const s2 = {
    id: 2,
    localDate: '2026-12-22',
    timestamp: 2000,
    dayTitle: 'Boxing',
    modality: 'boxing',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Boxing', canonicalId: 'box', itemModality: 'boxing', roundsCompleted: 4, durationMin: 12, rpe: 9, drillType: 'Sparring' })],
  };
  const cmp = buildSessionComparison(s2, [s1, s2], 'kg', 'km');
  assert.equal(cmp.rows[0].pctDelta, null);
  assert.equal(cmp.rows[0].deltaText, 'Shadow → Sparring');
});

test('detects easier RPE effort win, surfaces note + setTag, and identifies 3-session plateaus', () => {
  const baseSet = [{ weightKg: 80, reps: 5, isWarmup: false }];
  const s1 = {
    id: 1,
    localDate: '2026-12-01',
    timestamp: 1000,
    dayTitle: 'Push',
    modality: 'weightlifting',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Bench Press', canonicalId: 'bp', itemModality: 'weightlifting', rpe: 9, sets: baseSet })],
  };
  const s2 = {
    id: 2,
    localDate: '2026-12-08',
    timestamp: 2000,
    dayTitle: 'Push',
    modality: 'weightlifting',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Bench Press', canonicalId: 'bp', itemModality: 'weightlifting', rpe: 8, setTag: 'A1', note: 'belt on', sets: baseSet })],
  };
  const s3 = {
    id: 3,
    localDate: '2026-12-15',
    timestamp: 3000,
    dayTitle: 'Push',
    modality: 'weightlifting',
    status: 'completed',
    items: [computeItemMetrics({ name: 'Bench Press', canonicalId: 'bp', itemModality: 'weightlifting', rpe: 8, sets: baseSet })],
  };

  const cmp = buildSessionComparison(s2, [s1, s2], 'kg', 'km');
  assert.equal(cmp.rows[0].isImproved, true);
  assert.match(cmp.rows[0].deltaText, /Easier \(RPE 9 → 8\)/);
  assert.match(cmp.rows[0].contextNote, /A1/);
  assert.match(cmp.rows[0].contextNote, /belt on/);

  const plateaus = detectPlateaus([s1, s2, s3], 'kg');
  assert.equal(plateaus.length, 1);
  assert.match(plateaus[0], /Bench Press/);

  const balance = computeMuscleBalance([
    {
      modality: 'weightlifting',
      items: [
        { name: 'Bench Press', itemModality: 'weightlifting', sets: [{ reps: 5 }, { reps: 5 }] },
        { name: 'Lat Pulldown', itemModality: 'hypertrophy', sets: [{ reps: 10 }, { reps: 10 }, { reps: 10 }] },
      ],
    },
  ]);
  assert.deepEqual(balance, [
    { label: 'Push', count: 2 },
    { label: 'Pull', count: 3 },
  ]);
});
