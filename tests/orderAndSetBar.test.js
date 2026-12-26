import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionComparison } from '../src/lib/analytics.js';
import { resolveActiveSetIndex } from '../src/lib/gymUtilities.js';

test('1a. exercise done 2+ positions later with lower performance is not declined and excluded from counts/pct', () => {
  const prev = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      { name: 'Barbell Squat', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 1000, est1RMKg: 120, topWeightKg: 100, totalReps: 10, sets: [{ weightKg: 100, reps: 5, done: true }, { weightKg: 100, reps: 5, done: true }] },
      { name: 'Barbell Bench Press', itemModality: 'weightlifting', orderIndex: 1, volumeKg: 800, est1RMKg: 100, topWeightKg: 80, totalReps: 10, sets: [{ weightKg: 80, reps: 5, done: true }, { weightKg: 80, reps: 5, done: true }] },
      { name: 'Barbell Row', itemModality: 'weightlifting', orderIndex: 2, volumeKg: 600, est1RMKg: 80, topWeightKg: 60, totalReps: 10, sets: [{ weightKg: 60, reps: 5, done: true }, { weightKg: 60, reps: 5, done: true }] },
    ],
  };
  const latest = {
    id: 2,
    status: 'completed',
    localDate: '2026-12-26',
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      // Bench moved earlier and improved (+10% e1RM-ish)
      { name: 'Barbell Bench Press', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 880, est1RMKg: 110, topWeightKg: 88, totalReps: 10, sets: [{ weightKg: 88, reps: 5, done: true }, { weightKg: 88, reps: 5, done: true }] },
      { name: 'Barbell Row', itemModality: 'weightlifting', orderIndex: 1, volumeKg: 600, est1RMKg: 80, topWeightKg: 60, totalReps: 10, sets: [{ weightKg: 60, reps: 5, done: true }, { weightKg: 60, reps: 5, done: true }] },
      // Squat done 2 positions later (0 -> 2) and lower
      { name: 'Barbell Squat', itemModality: 'weightlifting', orderIndex: 2, volumeKg: 850, est1RMKg: 102, topWeightKg: 85, totalReps: 10, sets: [{ weightKg: 85, reps: 5, done: true }, { weightKg: 85, reps: 5, done: true }] },
    ],
  };
  const cmp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  const squat = cmp.rows.find((r) => r.rawName === 'Barbell Squat');
  assert.equal(squat.isDeclined, false);
  assert.equal(squat.isImproved, false);
  assert.equal(squat.pctDelta, null);
  assert.equal(squat.deltaText, 'Not compared: done later');
  assert.equal(cmp.overallProgress.declinedCount, 0);
  assert.equal(cmp.overallProgress.improvedCount, 1);
  assert.equal(cmp.overallProgress.totalCompared, 2); // Bench + Row only
  assert.equal(cmp.overallProgress.avgPct, 5); // (+10% + 0%) / 2
});

test('1b. exercise done 2+ positions later with higher performance still counts', () => {
  const prev = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      { name: 'Barbell Squat', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 1000, est1RMKg: 120, topWeightKg: 100, totalReps: 10, sets: [{ weightKg: 100, reps: 5, done: true }, { weightKg: 100, reps: 5, done: true }] },
      { name: 'Barbell Bench Press', itemModality: 'weightlifting', orderIndex: 1, volumeKg: 800, est1RMKg: 100, topWeightKg: 80, totalReps: 10, sets: [{ weightKg: 80, reps: 5, done: true }, { weightKg: 80, reps: 5, done: true }] },
      { name: 'Barbell Row', itemModality: 'weightlifting', orderIndex: 2, volumeKg: 600, est1RMKg: 80, topWeightKg: 60, totalReps: 10, sets: [{ weightKg: 60, reps: 5, done: true }, { weightKg: 60, reps: 5, done: true }] },
    ],
  };
  const latest = {
    id: 2,
    status: 'completed',
    localDate: '2026-12-26',
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      { name: 'Barbell Bench Press', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 800, est1RMKg: 100, topWeightKg: 80, totalReps: 10, sets: [{ weightKg: 80, reps: 5, done: true }, { weightKg: 80, reps: 5, done: true }] },
      { name: 'Barbell Row', itemModality: 'weightlifting', orderIndex: 1, volumeKg: 600, est1RMKg: 80, topWeightKg: 60, totalReps: 10, sets: [{ weightKg: 60, reps: 5, done: true }, { weightKg: 60, reps: 5, done: true }] },
      // Squat done 2 positions later (0 -> 2) AND higher
      { name: 'Barbell Squat', itemModality: 'weightlifting', orderIndex: 2, volumeKg: 1100, est1RMKg: 132, topWeightKg: 110, totalReps: 10, sets: [{ weightKg: 110, reps: 5, done: true }, { weightKg: 110, reps: 5, done: true }] },
    ],
  };
  const cmp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  const squat = cmp.rows.find((r) => r.rawName === 'Barbell Squat');
  assert.equal(squat.isImproved, true);
  assert.equal(squat.isDeclined, false);
  assert.ok(squat.pctDelta > 0);
  assert.equal(cmp.overallProgress.improvedCount, 1);
  assert.equal(cmp.overallProgress.totalCompared, 3);
});

test('2. resolveActiveSetIndex follows exercise id and sets across reorder, swap, remove set, and draft restore', () => {
  const exA = { id: 'ex-a', name: 'Squat', sets: [{ done: true }, { done: true }, { done: false }] };
  const exB = { id: 'ex-b', name: 'Bench', sets: [{ done: false }, { done: false }] };

  // Reorder: was tracking ex-a at set 2; ex-b moves into focused slot -> should jump to ex-b's first unfinished (0)
  const afterReorder = resolveActiveSetIndex(exB, { itemKey: 'ex-a', setIndex: 2 });
  assert.equal(afterReorder.setIndex, 0);
  assert.equal(afterReorder.itemKey, 'ex-b');

  // Reorder staying on same exercise id: keep ex-a's set 2
  const stayedOnA = resolveActiveSetIndex(exA, { itemKey: 'ex-a', setIndex: 2 });
  assert.equal(stayedOnA.setIndex, 2);
  assert.equal(stayedOnA.itemKey, 'ex-a');

  // Swap: new exercise id/name replaces old -> jumps to first unfinished set (0)
  const swapped = { id: 'ex-c', name: 'Hack Squat', sets: [{ done: false }, { done: false }, { done: false }] };
  const afterSwap = resolveActiveSetIndex(swapped, { itemKey: 'ex-a', setIndex: 2 });
  assert.equal(afterSwap.setIndex, 0);
  assert.equal(afterSwap.itemKey, 'ex-c');

  // Remove set: same exercise, current set 2 removed (only 2 sets left) -> clamp to 1
  const exAShort = { id: 'ex-a', name: 'Squat', sets: [{ done: true }, { done: false }] };
  const afterRemove = resolveActiveSetIndex(exAShort, { itemKey: 'ex-a', setIndex: 2 });
  assert.equal(afterRemove.setIndex, 1);

  // Draft restore: no previous tracking state -> jump to first unfinished set (2 for exA)
  const afterRestore = resolveActiveSetIndex(exA, null);
  assert.equal(afterRestore.setIndex, 2);
  assert.equal(afterRestore.itemKey, 'ex-a');
});
