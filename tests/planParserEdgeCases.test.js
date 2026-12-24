import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkoutPlan } from '../src/lib/workoutParser.js';

test('1. "squat 5x3 @ 85%" keeps 85% as a percentage, never as kg', () => {
  const parsed = parseWorkoutPlan('squat 5x3 @ 85%', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.equal(item.targetSets, 5);
  assert.equal(item.targetReps, 3);
  assert.equal(item.targetPercent, 85);
  assert.equal(item.targetWeightKg, null);
});

test('2. "bench 5/3/1 100kg" produces sets of 5, 3, and 1 and asks if 100kg is working weight or training max', () => {
  const parsed = parseWorkoutPlan('bench 5/3/1 100kg', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.deepEqual(item.targetRepScheme, [5, 3, 1]);
  assert.equal(item.targetSets, 3);
  assert.equal(item.targetWeightKg, 100);
  assert.ok(
    item.ambiguousReason && /working weight|training max/i.test(item.ambiguousReason),
    `Expected prompt asking working weight vs training max, got: ${item.ambiguousReason}`
  );
  assert.equal(item.rawLine, 'bench 5/3/1 100kg');
});

test('3. "pull ups 4xmax" gives 4 sets with reps = max', () => {
  const parsed = parseWorkoutPlan('pull ups 4xmax', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.equal(item.targetSets, 4);
  assert.equal(item.targetReps, 'max');
});

test('4. "weighted dips 3x8 +20kg" resolves Weighted Dips with added weight 20kg', () => {
  const parsed = parseWorkoutPlan('weighted dips 3x8 +20kg', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.match(item.name, /dips/i);
  assert.equal(item.targetSets, 3);
  assert.equal(item.targetReps, 8);
  assert.equal(item.targetWeightKg, 20);
  assert.equal(item.isAddedWeight, true);
});

test('5. "front lever hold 5x10s" parses 5 holds of 10 seconds', () => {
  const parsed = parseWorkoutPlan('front lever hold 5x10s', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.match(item.name, /front lever/i);
  assert.equal(item.isTimedHold, true);
  assert.equal(item.targetSets, 5);
  assert.equal(item.targetHoldSec, 10);
});

test('6. "skipping 10 min" parses as one block of 10 minutes', () => {
  const parsed = parseWorkoutPlan('skipping 10 min', { defaultUnit: 'kg' });
  assert.equal(parsed.days[0].items.length, 1);
  const item = parsed.days[0].items[0];
  assert.equal(item.targetDurationMin, 10);
  assert.equal(item.rounds ?? null, null);
});

test('7. "cable fly 3x15 superset with pushups 3xAMRAP" parses two linked exercises', () => {
  const parsed = parseWorkoutPlan('cable fly 3x15 superset with pushups 3xAMRAP', { defaultUnit: 'kg' });
  assert.equal(parsed.days[0].items.length, 2);
  const [first, second] = parsed.days[0].items;
  assert.equal(first.targetSets, 3);
  assert.equal(first.targetReps, 15);
  assert.equal(second.targetSets, 3);
  assert.equal(second.targetReps, 'AMRAP');
  assert.ok(first.supersetGroup && first.supersetGroup === second.supersetGroup);
});

test('8. "AMRAP 20 min: 5 pullups 10 pushups 15 squats" keeps every movement and 20 min cap', () => {
  const parsed = parseWorkoutPlan('AMRAP 20 min: 5 pullups 10 pushups 15 squats', { defaultUnit: 'kg' });
  const item = parsed.days[0].items[0];
  assert.equal(item.itemModality, 'crossfit');
  assert.equal(item.wodFormat, 'AMRAP');
  assert.equal(item.timeCapMin, 20);
  assert.match(item.movementsText, /pullups/i);
  assert.match(item.movementsText, /pushups/i);
  assert.match(item.movementsText, /squats/i);
});

test('9. "EMOM 12: 3 power cleans 60kg" is never dropped', () => {
  const parsed = parseWorkoutPlan('EMOM 12: 3 power cleans 60kg', { defaultUnit: 'kg' });
  assert.equal(parsed.days.length, 1);
  assert.equal(parsed.days[0].items.length, 1);
  const item = parsed.days[0].items[0];
  assert.equal(item.itemModality, 'crossfit');
  assert.equal(item.wodFormat, 'EMOM');
  assert.equal(item.timeCapMin, 12);
  assert.match(item.movementsText, /power cleans/i);
  assert.equal(parsed.skippedLines.length, 0);
});
