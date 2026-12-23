import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyLineRole,
  classifyModalityML,
  computeOverloadSuggestion,
} from '../src/lib/gymClassifier.js';
import { parseWorkoutPlan } from '../src/lib/workoutParser.js';
import { setUserAliases, resolveMovementName } from '../src/lib/exerciseCatalog.js';
import { buildSessionComparison } from '../src/lib/analytics.js';

test('offline gym ML classifier distinguishes headers, exercises, and noise', () => {
  assert.equal(classifyLineRole('Chest & Triceps').label, 'header');
  assert.equal(classifyLineRole('Workout A').label, 'header');
  assert.equal(classifyLineRole('Full Body').label, 'header');
  assert.equal(classifyLineRole('Rest 90s between sets').label, 'noise');
  assert.equal(classifyLineRole('Note: focus on slow eccentric').label, 'noise');
  assert.equal(classifyLineRole('Bench Press 4x6 @ 80kg').label, 'exercise');
  assert.equal(classifyLineRole('Overhead Press 3 sets of 8').label, 'exercise');
});

test('offline gym ML classifier recognizes everyday cardio and respects user overrides', () => {
  assert.equal(classifyModalityML('Stairmaster 20 min').label, 'cardio');
  assert.equal(classifyModalityML('Incline treadmill walk 25 min').label, 'cardio');
  assert.equal(classifyModalityML('Heavy bag 6x3min').label, 'boxing');
  assert.equal(classifyModalityML('Vinyasa yoga 30 min').label, 'mobility');

  const learned = classifyModalityML('My Custom Jump Sled', { 'my custom jump sled': 'hiit' });
  assert.equal(learned.label, 'hiit');
  assert.equal(learned.learned, true);
});

test('parseWorkoutPlan keeps blank-line separated lifts in one day, parses natural phrasing, skips noise, and expands slang', () => {
  const messyNote = `
Chest & Triceps
Note: focus on slow eccentric
Inc db bp 3 sets of 8-10 @ 30kg
Rest 90s between sets

Lat pd 3x12
DB Goblet Squat 3x12
DB Row 3x10 each arm

Workout B
Bench 3x8, Squat 3x5, Rows 3x10
Stairmaster 15 min
`;

  const parsed = parseWorkoutPlan(messyNote, { defaultUnit: 'kg' });
  assert.equal(parsed.days.length, 2, 'Blank lines inside a workout must not split into fake extra days');
  assert.equal(parsed.days[0].title, 'Chest & Triceps');
  assert.equal(parsed.days[1].title, 'Workout B');

  const day1Items = parsed.days[0].items;
  assert.equal(day1Items[0].name, 'Incline Dumbbell Press');
  assert.equal(day1Items[0].targetSets, 3);
  assert.equal(day1Items[0].targetReps, 8);
  assert.equal(day1Items[0].isPerSide, false, 'Bilateral DB press should not be marked per side');

  assert.equal(day1Items[1].name, 'Wide-Grip Lat Pulldown');
  assert.equal(day1Items[2].isPerSide, false, 'DB Goblet Squat is bilateral');
  assert.equal(day1Items[3].isPerSide, true, 'DB Row each arm is unilateral');

  assert.equal(parsed.days[1].items.length, 4, 'Comma-separated lifts should expand into 3 lifts + cardio');
  assert.equal(parsed.days[1].modality, 'weightlifting', 'Single cardio finisher must not override a lifting day');
  assert.equal(parsed.days[1].items[3].itemModality, 'cardio');
  assert.ok(parsed.optimizerNotes.some((n) => n.text.includes('Skipped')));
});

test('user adaptive alias memory resolves custom slang consistently', () => {
  setUserAliases({
    'my magic chest machine': {
      canonicalName: 'Machine Bench Press',
      canonicalId: 'Machine_Bench_Press',
      category: 'strength',
      equipment: 'machine',
    },
  });
  const res = resolveMovementName('my magic chest machine');
  assert.equal(res.canonicalName, 'Machine Bench Press');
  assert.equal(res.learned, true);
  setUserAliases({});
});

test('computeOverloadSuggestion recommends realistic bump when target reps are hit', () => {
  const prev = {
    sets: [
      { weightKg: 60, reps: 8, isWarmup: false },
      { weightKg: 60, reps: 8, isWarmup: false },
      { weightKg: 60, reps: 8, isWarmup: false },
    ],
  };
  const hintKg = computeOverloadSuggestion(prev, { targetReps: 8, isBodyweight: false }, 'kg');
  assert.equal(hintKg, 'Try 62.5 kg (+2.5)');

  const bwPrev = {
    sets: [
      { weightKg: 0, reps: 10, isWarmup: false },
      { weightKg: 0, reps: 10, isWarmup: false },
    ],
  };
  assert.equal(computeOverloadSuggestion(bwPrev, { targetReps: 10, isBodyweight: true }, 'kg'), 'Try 11 reps');
});

test('buildSessionComparison clarifies partial matches on freestyle/random days', () => {
  const sessions = [
    {
      id: 1,
      localDate: '2026-12-10',
      timestamp: 1000,
      dayId: 'day-1',
      dayTitle: 'Push',
      modality: 'weightlifting',
      status: 'completed',
      items: [
        { name: 'Barbell Bench Press - Medium Grip', canonicalId: 'bp', itemModality: 'weightlifting', topWeightKg: 60, volumeKg: 1440 },
      ],
    },
    {
      id: 2,
      localDate: '2026-12-22',
      timestamp: 2000,
      dayId: 'freestyle',
      dayTitle: 'Freestyle Session',
      modality: 'weightlifting',
      status: 'completed',
      items: [
        { name: 'Barbell Bench Press - Medium Grip', canonicalId: 'bp', itemModality: 'weightlifting', topWeightKg: 62.5, volumeKg: 1500 },
        { name: 'Hammer Curls', canonicalId: 'hc', itemModality: 'hypertrophy', topWeightKg: 12, volumeKg: 288 },
      ],
    },
  ];
  const cmp = buildSessionComparison(sessions[1], sessions, 'kg', 'km');
  assert.match(cmp.overallProgress.headline, /1 compared, 1 new/);
});
