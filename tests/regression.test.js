import test from 'node:test';
import assert from 'node:assert/strict';
import { computeItemMetrics, computeMuscleSetLandmarks, computePeriodRecap } from '../src/lib/analytics.js';
import { buildSessionsCsv } from '../src/lib/db.js';

test('computeItemMetrics counts drop-set and myorep sub-row volume and reps accurately', () => {
  const res = computeItemMetrics({
    name: 'Cable Chest Fly',
    itemModality: 'hypertrophy',
    sets: [
      {
        weightKg: 20,
        reps: 12,
        setType: 'drop',
        done: true,
        subSets: [
          { weightKg: 15, reps: 10 },
          { weightKg: 10, reps: 10 },
        ],
      },
    ],
  });
  assert.equal(res.volumeKg, 490);
  assert.equal(res.totalReps, 32);
});

test('computeMuscleSetLandmarks recognizes plural Pullups and Rows', () => {
  const landmarks = computeMuscleSetLandmarks([
    {
      status: 'completed',
      modality: 'calisthenics',
      items: [
        { name: 'Pullups', itemModality: 'calisthenics', sets: [{ reps: 8 }, { reps: 8 }, { reps: 8 }] },
        { name: 'Rows', itemModality: 'weightlifting', sets: [{ reps: 10 }, { reps: 10 }] },
      ],
    },
  ]);
  const back = landmarks.find((m) => m.label === 'Back');
  assert.ok(back && back.sets === 5);
});

test('computePeriodRecap counts logged run and boxing durations even when stopwatch is shorter', () => {
  const today = new Date();
  const dStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const recap = computePeriodRecap('week', 0, [
    {
      id: 1,
      status: 'completed',
      localDate: dStr,
      modality: 'running',
      metrics: { totalDurationMin: 2, totalDistanceKm: 5 },
      items: [
        { name: '5K Run', itemModality: 'running', durationMin: 28.5, distanceKm: 5 },
        { name: 'Heavy Bag Rounds', itemModality: 'boxing', durationMin: 18, roundsCompleted: 6 },
      ],
    },
  ]);
  assert.ok(recap.curr.totalDurationMin >= 46);
});

test('buildSessionsCsv neutralizes formula injection and escapes quotes', () => {
  const csv = buildSessionsCsv([
    {
      localDate: '2026-12-26',
      dayTitle: '=SUM(A1:A2)',
      modality: 'weightlifting',
      status: 'completed',
      notes: 'Felt "strong"',
      items: [{ name: '+cmd|calc', itemModality: 'weightlifting', sets: [] }],
    },
  ]);
  assert.match(csv, /"'=SUM\(A1:A2\)"/);
  assert.match(csv, /"'\+cmd\|calc"/);
  assert.match(csv, /"Felt ""strong"""/);
});
