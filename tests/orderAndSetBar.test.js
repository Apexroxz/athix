import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionComparison, computeMilestones } from '../src/lib/analytics.js';
import { resolveActiveSetIndex } from '../src/lib/gymUtilities.js';

test('1a. unknown-muscle exercise done 2+ positions later falls back to position rule and excludes decline', () => {
  const prev = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      { name: 'Custom Cable Move XYZ', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 1000, est1RMKg: 120, topWeightKg: 100, totalReps: 10, sets: [{ weightKg: 100, reps: 5, done: true }, { weightKg: 100, reps: 5, done: true }] },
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
      // Unknown muscle done 2 positions later (0 -> 2) and lower -> fallback position rule protects it
      { name: 'Custom Cable Move XYZ', itemModality: 'weightlifting', orderIndex: 2, volumeKg: 850, est1RMKg: 102, topWeightKg: 85, totalReps: 10, sets: [{ weightKg: 85, reps: 5, done: true }, { weightKg: 85, reps: 5, done: true }] },
    ],
  };
  const cmp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  const custom = cmp.rows.find((r) => r.rawName === 'Custom Cable Move XYZ');
  assert.equal(custom.isDeclined, false);
  assert.equal(custom.isImproved, false);
  assert.equal(custom.pctDelta, null);
  assert.equal(custom.deltaText, 'Not compared: done later');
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

test('3. same-day 2nd+ session lower performance is not declined and higher still counts', () => {
  const prevDay = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    timestamp: 1000,
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      { name: 'Barbell Bench Press', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 800, est1RMKg: 100, topWeightKg: 80, totalReps: 10, sets: [{ weightKg: 80, reps: 5, done: true }, { weightKg: 80, reps: 5, done: true }] },
      { name: 'Barbell Row', itemModality: 'weightlifting', orderIndex: 1, volumeKg: 600, est1RMKg: 80, topWeightKg: 60, totalReps: 10, sets: [{ weightKg: 60, reps: 5, done: true }, { weightKg: 60, reps: 5, done: true }] },
    ],
  };
  const morningRun = {
    id: 2,
    status: 'completed',
    localDate: '2026-12-26',
    timestamp: 2000,
    dayTitle: 'Morning Run',
    modality: 'running',
    items: [{ name: '5K Run', itemModality: 'running', distanceKm: 5, durationMin: 25 }],
  };
  const pmUpper = {
    id: 3,
    status: 'completed',
    localDate: '2026-12-26',
    timestamp: 3000,
    dayTitle: 'Upper',
    modality: 'weightlifting',
    items: [
      { name: 'Barbell Bench Press', itemModality: 'weightlifting', orderIndex: 0, volumeKg: 700, est1RMKg: 88, topWeightKg: 70, totalReps: 10, sets: [{ weightKg: 70, reps: 5, done: true }, { weightKg: 70, reps: 5, done: true }] },
      { name: 'Barbell Row', itemModality: 'weightlifting', orderIndex: 1, volumeKg: 700, est1RMKg: 93, topWeightKg: 70, totalReps: 10, sets: [{ weightKg: 70, reps: 5, done: true }, { weightKg: 70, reps: 5, done: true }] },
    ],
  };
  const cmp = buildSessionComparison(pmUpper, [prevDay, morningRun, pmUpper], 'kg', 'km');
  const bench = cmp.rows.find((r) => r.rawName === 'Barbell Bench Press');
  const row = cmp.rows.find((r) => r.rawName === 'Barbell Row');
  assert.equal(bench.isDeclined, false);
  assert.equal(bench.pctDelta, null);
  assert.equal(bench.deltaText, 'Not compared: later session today');
  assert.equal(row.isImproved, true);
  assert.equal(cmp.overallProgress.declinedCount, 0);
  assert.equal(cmp.overallProgress.improvedCount, 1);
});

test('4. computeMilestones personalizes trophies for a boxer without irrelevant lifting/running badges', () => {
  const milestones = computeMilestones(
    [
      {
        id: 1,
        status: 'completed',
        localDate: '2026-12-26',
        modality: 'boxing',
        metrics: { totalVolumeKg: 0, totalDistanceKm: 0 },
        items: [{ name: 'Heavy Bag Rounds', itemModality: 'boxing', roundsCompleted: 12 }],
      },
    ],
    { focus: 'boxing' }
  );
  assert.ok(milestones.some((m) => m.id === 'box50'));
  assert.ok(!milestones.some((m) => m.id === 'vol50k'));
  assert.ok(!milestones.some((m) => m.id === 'run25'));
});

test('5. Day 4 Bicep Curl (7 kg) does not compare against Day 1 Bicep Curl (10 kg) in same_day scope', () => {
  const day1 = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    timestamp: 1000,
    dayId: 'day-1',
    dayTitle: 'Day 1 Arms',
    modality: 'weightlifting',
    items: [
      {
        name: 'Bicep Curl',
        itemModality: 'weightlifting',
        orderIndex: 0,
        volumeKg: 300,
        est1RMKg: 13.3,
        topWeightKg: 10,
        totalReps: 30,
        sets: [{ weightKg: 10, reps: 10, done: true }, { weightKg: 10, reps: 10, done: true }, { weightKg: 10, reps: 10, done: true }],
      },
    ],
  };
  const day4First = {
    id: 2,
    status: 'completed',
    localDate: '2026-12-23',
    timestamp: 2000,
    dayId: 'day-4',
    dayTitle: 'Day 4 Pull',
    modality: 'weightlifting',
    items: [
      {
        name: 'Bicep Curl',
        itemModality: 'weightlifting',
        orderIndex: 4,
        volumeKg: 210,
        est1RMKg: 9.3,
        topWeightKg: 7,
        totalReps: 30,
        sets: [{ weightKg: 7, reps: 10, done: true }, { weightKg: 7, reps: 10, done: true }, { weightKg: 7, reps: 10, done: true }],
      },
    ],
  };
  const cmpSame = buildSessionComparison(day4First, [day1, day4First], 'kg', 'km', 0, { compareScope: 'same_day' });
  assert.equal(cmpSame.rows[0].prevDate, null);
  assert.equal(cmpSame.rows[0].isDeclined, false);
  assert.equal(cmpSame.rows[0].deltaText, 'First time');

  const cmpAll = buildSessionComparison(day4First, [day1, day4First], 'kg', 'km', 0, { compareScope: 'all_days' });
  assert.equal(cmpAll.rows[0].prevDate, '2026-12-20');
});
