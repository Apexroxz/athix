import test from 'node:test';
import assert from 'node:assert/strict';
import { computeItemMetrics, computeMuscleSetLandmarks, computePeriodRecap } from '../src/lib/analytics.js';
import { buildSessionsCsv } from '../src/lib/db.js';
import { searchExerciseCatalog } from '../src/lib/exerciseCatalog.js';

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

test('CrossFit computeItemMetrics does not invent duration from timeCapMin', () => {
  const res = computeItemMetrics({
    name: 'Cindy',
    itemModality: 'crossfit',
    wodFormat: 'AMRAP',
    timeCapMin: 20,
    scoreDisplay: '14+6',
  });
  assert.equal(res.durationMin, 0);
  assert.equal(res.timeCapMin, 20);
});

test('searchExerciseCatalog ranks strength lifts ahead of stretching/SMR unless requested', () => {
  const hits = searchExerciseCatalog('hamstrings', 5);
  assert.ok(hits.length > 0);
  assert.notEqual(hits[0].category, 'stretching');
  assert.doesNotMatch(hits[0].name, /\bSMR\b/i);
});

test('buildSessionsCsv exports progressionTier, holdSec, boxing combos, and CrossFit timeCapMin', () => {
  const csv = buildSessionsCsv([
    {
      localDate: '2026-12-26',
      dayTitle: 'Hybrid Day',
      modality: 'calisthenics',
      status: 'completed',
      items: [
        {
          name: 'Front Lever Hold',
          itemModality: 'calisthenics',
          sets: [{ weightKg: 0, reps: 1, holdSec: 12, progressionTier: 'Adv Tuck' }],
        },
        {
          name: 'Heavy Bag Rounds',
          itemModality: 'boxing',
          roundsCompleted: 6,
          combos: ['1-2-3-2', '1-1-2'],
        },
        {
          name: 'Fran',
          itemModality: 'crossfit',
          scoreDisplay: '6:45',
          timeCapMin: 12,
        },
      ],
    },
  ]);
  assert.match(csv, /Adv Tuck 12s/);
  assert.match(csv, /6 rounds \[1-2-3-2, 1-1-2\]/);
  assert.match(csv, /6:45 · Cap 12m/);
});
