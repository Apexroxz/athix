import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSessionComparison, computeMuscleSetLandmarks, computeSessionSummary } from '../src/lib/analytics.js';
import { parseHevyOrStrongCsv } from '../src/lib/csvImporter.js';

test('computeMuscleSetLandmarks counts working sets per anatomical muscle group', () => {
  const sessions = [
    {
      status: 'completed',
      modality: 'weightlifting',
      items: [
        { name: 'Barbell Bench Press', itemModality: 'weightlifting', sets: [{ reps: 8 }, { reps: 8 }, { reps: 8 }] },
        { name: 'Barbell Row', itemModality: 'weightlifting', sets: [{ reps: 8 }, { reps: 8 }] },
        { name: 'Barbell Squat', itemModality: 'weightlifting', sets: [{ reps: 5, isWarmup: true }, { reps: 5 }, { reps: 5 }] },
        { name: 'Romanian Deadlift', itemModality: 'weightlifting', sets: [{ reps: 8 }, { reps: 8 }] },
        { name: '5K Run', itemModality: 'running', distanceKm: 5 },
      ],
    },
  ];
  const rawLandmarks = computeMuscleSetLandmarks(sessions);
  const landmarks = Object.fromEntries(rawLandmarks.map((m) => [m.label, m.sets]));
  assert.equal(landmarks.Chest, 3);
  assert.equal(landmarks.Shoulders, 1.5); // Bench helper
  assert.equal(landmarks.Arms, 2.5); // Bench (1.5) + Row (1) helpers
  assert.equal(landmarks.Back, 4); // Row (2) + RDL lower-back helper (1) + Squat lower-back helper (1)
  assert.equal(landmarks.Quads, 2);
  assert.equal(landmarks['Hamstrings & Glutes'], 3); // RDL (2) + Squat helper (1)
  const chestEntry = rawLandmarks.find((m) => m.label === 'Chest');
  assert.ok(chestEntry.exercises.some((e) => e.name.includes('Bench Press') && e.sets === 3));
});

test('computeSessionSummary uses real start/finish times and marks est. only when unknown', () => {
  const items = [{ name: 'Barbell Bench Press', itemModality: 'weightlifting', sets: [{ weightKg: 60, reps: 8 }] }];
  const realSummary = computeSessionSummary(items, { startedAt: 1000_000, finishedAt: 1000_000 + 32 * 60000 });
  assert.equal(realSummary.metrics.totalDurationMin, 32);
  assert.equal(realSummary.metrics.durationEstimated, false);

  const estSummary = computeSessionSummary(items);
  assert.equal(estSummary.metrics.durationEstimated, true);
  assert.ok(estSummary.metrics.totalDurationMin > 0);
});

test('parseHevyOrStrongCsv imports FitNotes CSV with Weight Unit and Time clock', () => {
  const csv = [
    'Date,Exercise,Category,Weight,Weight Unit,Reps,Distance,Distance Unit,Time',
    '2026-12-20,Barbell Bench Press,Chest,80,kgs,5,,,',
    '2026-12-20,Barbell Bench Press,Chest,80,kgs,5,,,',
    '2026-12-20,5K Run,Cardio,,,,5,km,25:00',
  ].join('\n');

  const sessions = parseHevyOrStrongCsv(csv, 'kg');
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].localDate, '2026-12-20');
  assert.equal(sessions[0].items.length, 2);
  assert.equal(sessions[0].items[0].sets.length, 2);
  assert.equal(sessions[0].items[1].distanceKm, 5);
  assert.equal(sessions[0].items[1].durationSec, 1500);
});

test('buildSessionComparison excludes deload sessions from false negative regressions', () => {
  const prior = {
    id: 1,
    localDate: '2026-12-10',
    timestamp: 1000,
    modality: 'weightlifting',
    status: 'completed',
    items: [
      { name: 'Barbell Squat', canonicalId: 'sq', itemModality: 'weightlifting', topWeightKg: 120, est1RMKg: 140, volumeKg: 1800, sets: [{ weightKg: 120, reps: 5 }] },
    ],
  };
  const deload = {
    id: 2,
    localDate: '2026-12-17',
    timestamp: 2000,
    modality: 'weightlifting',
    status: 'deload',
    items: [
      { name: 'Barbell Squat', canonicalId: 'sq', itemModality: 'weightlifting', topWeightKg: 70, est1RMKg: 81.7, volumeKg: 1050, sets: [{ weightKg: 70, reps: 5 }] },
    ],
  };
  const comp = buildSessionComparison(deload, [prior, deload], 'kg', 'km');
  assert.equal(comp.overallProgress.pctText, 'Deload');
  assert.equal(comp.rows[0].isDeclined, false);
  assert.equal(comp.rows[0].deltaText, 'Deload');
});

test('buildSessionComparison pairs duplicate same-name movements by occurrence order', () => {
  const prev = {
    id: 1,
    localDate: '2026-12-10',
    timestamp: 1000,
    modality: 'weightlifting',
    status: 'completed',
    items: [
      { name: 'Barbell Squat', canonicalId: 'sq', itemModality: 'weightlifting', topWeightKg: 120, est1RMKg: 140, volumeKg: 1200, sets: [{ weightKg: 120, reps: 5 }] },
      { name: 'Barbell Squat', canonicalId: 'sq', itemModality: 'weightlifting', topWeightKg: 80, est1RMKg: 100, volumeKg: 800, sets: [{ weightKg: 80, reps: 8 }] },
    ],
  };
  const latest = {
    id: 2,
    localDate: '2026-12-17',
    timestamp: 2000,
    modality: 'weightlifting',
    status: 'completed',
    items: [
      { name: 'Barbell Squat', canonicalId: 'sq', itemModality: 'weightlifting', topWeightKg: 125, est1RMKg: 145, volumeKg: 1250, sets: [{ weightKg: 125, reps: 5 }] },
      { name: 'Barbell Squat', canonicalId: 'sq', itemModality: 'weightlifting', topWeightKg: 85, est1RMKg: 106, volumeKg: 850, sets: [{ weightKg: 85, reps: 8 }] },
    ],
  };
  const comp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  assert.equal(comp.rows[0].isImproved, true);
  assert.equal(comp.rows[1].isImproved, true);
});
