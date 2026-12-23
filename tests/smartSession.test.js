import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMilestones, computeSessionEffortScore, getSuggestedNextDay } from '../src/lib/analytics.js';
import { getExerciseSubstitutes } from '../src/lib/exerciseCatalog.js';
import { parseWorkoutPlan } from '../src/lib/workoutParser.js';

test('getSuggestedNextDay rotates through program days and wraps around', () => {
  const program = {
    id: 1,
    name: 'PPL',
    days: [
      { id: 'd1', title: 'Push', items: [] },
      { id: 'd2', title: 'Pull', items: [] },
      { id: 'd3', title: 'Legs', items: [] },
    ],
  };

  assert.equal(getSuggestedNextDay(program, []).day.id, 'd1');
  assert.equal(
    getSuggestedNextDay(program, [
      { programId: 1, dayId: 'd1', dayTitle: 'Push', status: 'completed', localDate: '2026-12-20', timestamp: 1 },
    ]).day.id,
    'd2'
  );
  assert.equal(
    getSuggestedNextDay(program, [
      { programId: 1, dayId: 'd3', dayTitle: 'Legs', status: 'completed', localDate: '2026-12-22', timestamp: 2 },
    ]).day.id,
    'd1'
  );
});

test('getExerciseSubstitutes returns biomechanically similar alternatives without repeating source', () => {
  const subs = getExerciseSubstitutes('Barbell Bench Press - Medium Grip', 5);
  assert.ok(subs.length > 0);
  assert.ok(subs.every((s) => s.name !== 'Barbell Bench Press - Medium Grip'));
  assert.ok(subs.some((s) => /bench|chest|press|push|dip|fly/i.test(s.name)));
});

test('parseWorkoutPlan parses conversational sentences with word numbers via compromise NLP', () => {
  const parsed = parseWorkoutPlan('did three sets of bench press at 80kg for eight reps today');
  assert.equal(parsed.days.length, 1);
  const item = parsed.days[0].items[0];
  assert.equal(item.name, 'Barbell Bench Press - Medium Grip');
  assert.equal(item.targetSets, 3);
  assert.equal(item.targetReps, 8);
  assert.equal(item.targetWeightKg, 80);
});

test('computeSessionEffortScore scales across lifting, cardio, deloads, and clamps 5-100', () => {
  const lift = computeSessionEffortScore({
    modality: 'weightlifting',
    status: 'completed',
    items: [
      { itemModality: 'weightlifting', rpe: 8, sets: [{ reps: 8, done: true }, { reps: 8, done: true }, { reps: 8, done: true }] },
    ],
  });
  const deload = computeSessionEffortScore({
    modality: 'weightlifting',
    status: 'deload',
    items: [
      { itemModality: 'weightlifting', rpe: 8, sets: [{ reps: 8, done: true }, { reps: 8, done: true }, { reps: 8, done: true }] },
    ],
  });
  const run = computeSessionEffortScore({
    modality: 'running',
    status: 'completed',
    items: [{ itemModality: 'running', distanceKm: 10, durationMin: 50, rpe: 9 }],
  });
  assert.ok(lift >= 5 && lift <= 100);
  assert.ok(deload < lift);
  assert.equal(run, 100);
});

test('computeMilestones unlocks offline badges and bodyweight-relative lifts when profile is set', () => {
  const sessions = [
    {
      status: 'completed',
      localDate: '2026-12-22',
      metrics: { totalVolumeKg: 52000, totalDistanceKm: 26 },
      items: [
        { name: 'Barbell Bench Press', itemModality: 'weightlifting', topWeightKg: 85 },
        { name: 'Easy Run', itemModality: 'running' },
        { name: 'Heavy Bag', itemModality: 'boxing' },
      ],
    },
  ];
  const badges = computeMilestones(sessions, { bodyweightKg: 80 });
  const byId = Object.fromEntries(badges.map((b) => [b.id, b]));
  assert.equal(byId.first.earned, true);
  assert.equal(byId.vol50k.earned, true);
  assert.equal(byId.run25.earned, true);
  assert.equal(byId.hybrid.earned, true);
  assert.equal(byId['bw-bench'].earned, true);
  assert.equal(byId['bw-squat'].earned, false);
});
