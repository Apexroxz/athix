import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getNextUnfinishedSetIndex } from '../src/lib/gymUtilities.js';
import { getExerciseSubstitutes, getMovementPattern } from '../src/lib/exerciseCatalog.js';
import { computeSessionEffortScore } from '../src/lib/analytics.js';
import { buildSessionsCsv } from '../src/lib/db.js';

test('1. getNextUnfinishedSetIndex stays on first unfinished set and only finishes when all sets are done', () => {
  const afterAdd = [
    { weightKg: 60, reps: 8, done: true },
    { weightKg: 60, reps: 8, done: false },
    { weightKg: 60, reps: 8, done: false },
  ];
  assert.equal(getNextUnfinishedSetIndex(afterAdd), 1);

  const skippedFirstDoneSecond = [
    { weightKg: 60, reps: 8, done: false },
    { weightKg: 60, reps: 8, done: true },
  ];
  assert.equal(getNextUnfinishedSetIndex(skippedFirstDoneSecond, 1), 0);

  const allDone = [
    { weightKg: 60, reps: 8, done: true },
    { weightKg: 60, reps: 8, done: true },
  ];
  assert.equal(getNextUnfinishedSetIndex(allDone, 1), -1);
});

test('2. getExerciseSubstitutes suggests same movement pattern + main muscle, best match first', () => {
  const subs = getExerciseSubstitutes('Barbell Bench Press - Medium Grip', 5);
  assert.ok(subs.length >= 3);
  for (const s of subs) {
    assert.equal(getMovementPattern(s.name, s.category), 'horizontal_push');
    if (Array.isArray(s.primaryMuscles) && s.primaryMuscles.length > 0) {
      assert.ok(s.primaryMuscles.includes('chest'), `Expected chest primaryMuscle for ${s.name}`);
    }
  }
  const topNames = subs.slice(0, 3).map((s) => s.name.toLowerCase());
  assert.ok(
    topNames.some((n) => /dumbbell|incline|machine/.test(n) && /press|bench/.test(n)),
    `Expected dumbbell/incline/machine press in top 3, got: ${topNames.join(', ')}`
  );
});

test('3. computeSessionEffortScore is comparable across sports and short mixed day does not get 100', () => {
  const shortMixed = {
    status: 'completed',
    modality: 'weightlifting',
    items: [
      { itemModality: 'running', distanceKm: 2, durationMin: 12 },
      { itemModality: 'boxing', roundsCompleted: 3, durationMin: 9 },
      { itemModality: 'weightlifting', sets: [{ done: true, reps: 10 }, { done: true, reps: 10 }, { done: true, reps: 10 }] },
    ],
  };
  const score = computeSessionEffortScore(shortMixed);
  assert.ok(score >= 25 && score <= 65, `Expected short mixed day score 25..65, got ${score}`);

  const solidRun = {
    status: 'completed',
    modality: 'running',
    items: [{ itemModality: 'running', distanceKm: 8, durationMin: 45 }],
  };
  const solidLift = {
    status: 'completed',
    modality: 'weightlifting',
    items: [
      { itemModality: 'weightlifting', sets: Array.from({ length: 18 }, () => ({ done: true, reps: 8 })) },
    ],
  };
  const runScore = computeSessionEffortScore(solidRun);
  const liftScore = computeSessionEffortScore(solidLift);
  assert.ok(Math.abs(runScore - liftScore) <= 15, `Run (${runScore}) and Lift (${liftScore}) should be comparable`);
});

test('5. buildSessionsCsv puts distance and time in Details for runs and omits unrecorded duration', () => {
  const csv = buildSessionsCsv([
    {
      localDate: '2026-12-24',
      dayTitle: 'Run & Lift',
      modality: 'running',
      status: 'completed',
      notes: '',
      items: [
        {
          name: '5K Run',
          itemModality: 'running',
          distanceKm: 5,
          durationMin: 28.5,
          durationInput: '28:30',
        },
        {
          name: 'Barbell Squat',
          itemModality: 'weightlifting',
          sets: [{ weightKg: 80, reps: 5 }],
          volumeKg: 400,
          durationMin: 15,
          durationRecorded: false,
        },
      ],
    },
  ]);
  const lines = csv.split('\n');
  assert.match(lines[1], /"5km @ 28:30"/);
  assert.match(lines[1], /"28\.5"/);
  assert.ok(!lines[2].includes('"15"'), `Unrecorded duration should not be exported: ${lines[2]}`);
});

test('6. AndroidManifest removes RECEIVE_BOOT_COMPLETED while keeping SCHEDULE_EXACT_ALARM', () => {
  const manifest = fs.readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
  assert.match(manifest, /RECEIVE_BOOT_COMPLETED" tools:node="remove"/);
  assert.ok(!/SCHEDULE_EXACT_ALARM" tools:node="remove"/.test(manifest));
});
