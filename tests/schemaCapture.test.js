import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPlannedTargetsSnapshot,
  createInitialItemsForDay,
  findLastDoneSetTimestamp,
  stampSetDoneState,
} from '../src/lib/sessionModel.js';

test('stampSetDoneState records completedAt and omits actualRestSec on first done set', () => {
  const stamped = stampSetDoneState({ weightKg: 80, reps: 5, done: false }, true, {
    now: 1700000000000,
    prevCompletedAt: null,
  });
  assert.equal(stamped.done, true);
  assert.equal(stamped.completedAt, 1700000000000);
  assert.equal('actualRestSec' in stamped, false);
});

test('stampSetDoneState derives actualRestSec from prior done set timestamp and preserves isFailure', () => {
  const prevTs = 1700000000000;
  const nowTs = prevTs + 95000;
  const stamped = stampSetDoneState(
    { weightKg: 80, reps: 5, done: false, isFailure: true },
    true,
    { now: nowTs, prevCompletedAt: prevTs }
  );
  assert.equal(stamped.done, true);
  assert.equal(stamped.completedAt, nowTs);
  assert.equal(stamped.actualRestSec, 95);
  assert.equal(stamped.isFailure, true);
});

test('stampSetDoneState clears completedAt and actualRestSec when toggled undone', () => {
  const undone = stampSetDoneState(
    { weightKg: 80, reps: 5, done: true, completedAt: 1700000095000, actualRestSec: 95 },
    false
  );
  assert.equal(undone.done, false);
  assert.equal('completedAt' in undone, false);
  assert.equal('actualRestSec' in undone, false);
});

test('findLastDoneSetTimestamp finds latest done timestamp across items and excludes target set', () => {
  const items = [
    { sets: [{ done: true, completedAt: 1000 }, { done: true, completedAt: 90000 }] },
    { sets: [{ done: true, completedAt: 200000 }, { done: false, completedAt: 999999 }] },
  ];
  assert.equal(findLastDoneSetTimestamp(items, 1, 0), 90000);
  assert.equal(findLastDoneSetTimestamp(items, 0, 1), 200000);
  assert.equal(findLastDoneSetTimestamp([{ sets: [{ done: false }] }], 0, 0), null);
});

test('createInitialItemsForDay snapshots plannedTargets with original orderIndex', () => {
  const day = {
    id: 'day-1',
    title: 'Upper A',
    modality: 'weightlifting',
    items: [
      { id: 'a', name: 'Bench Press', targetSets: 3, targetReps: 8, targetWeightKg: 60 },
      { id: 'b', name: 'Barbell Row', targetSets: 4, targetReps: 10 },
    ],
  };
  const items = createInitialItemsForDay(day, []);
  assert.deepEqual(items[0].plannedTargets, {
    targetSets: 3,
    targetReps: 8,
    targetWeightKg: 60,
    orderIndex: 0,
  });
  assert.deepEqual(items[1].plannedTargets, buildPlannedTargetsSnapshot(day.items[1], 1));
  assert.equal(items[1].plannedTargets.targetWeightKg, null);
  assert.equal(items[1].plannedTargets.orderIndex, 1);
});
