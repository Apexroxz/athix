import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSessionComparison, computePeriodRecap } from '../src/lib/analytics.js';
import { resolveMovementName, searchExerciseCatalog, setCustomExercises } from '../src/lib/exerciseCatalog.js';
import { toLocalDateString } from '../src/lib/db.js';

test('buildSessionComparison computes per-discipline rollups on a 4-sport hybrid day without blending', () => {
  const prev = {
    id: 1,
    localDate: '2026-04-01',
    timestamp: 1000,
    programId: 1,
    dayId: 'hybrid-day',
    modality: 'weightlifting',
    status: 'completed',
    items: [
      {
        name: 'Barbell Squat',
        canonicalId: 'sq-1',
        itemModality: 'weightlifting',
        topWeightKg: 100,
        est1RMKg: 120,
        volumeKg: 1500,
        sets: [{ weightKg: 100, reps: 5 }],
      },
      {
        name: '5K Run',
        canonicalId: 'run-5k',
        itemModality: 'running',
        distanceKm: 5,
        paceSecPerKm: 300,
        durationMin: 25,
      },
      {
        name: 'Fran',
        canonicalId: 'cf-fran',
        itemModality: 'crossfit',
        numericScore: 240,
        scoreDirection: 'lower_is_better',
        scoreDisplay: '4:00',
        scaling: 'Rx',
      },
      {
        name: 'Heavy Bag Rounds',
        canonicalId: 'box-heavybag',
        itemModality: 'boxing',
        roundsCompleted: 6,
        durationMin: 18,
        rpe: 7,
      },
    ],
  };

  const latest = {
    id: 2,
    localDate: '2026-04-08',
    timestamp: 2000,
    programId: 1,
    dayId: 'hybrid-day',
    modality: 'weightlifting',
    status: 'completed',
    items: [
      {
        name: 'Barbell Squat',
        canonicalId: 'sq-1',
        itemModality: 'weightlifting',
        topWeightKg: 110,
        est1RMKg: 132, // +10%
        volumeKg: 1650,
        sets: [{ weightKg: 110, reps: 5 }],
      },
      {
        name: '5K Run',
        canonicalId: 'run-5k',
        itemModality: 'running',
        distanceKm: 5,
        paceSecPerKm: 285, // 5% faster
        durationMin: 23.75,
      },
      {
        name: 'Fran',
        canonicalId: 'cf-fran',
        itemModality: 'crossfit',
        numericScore: 216, // 10% faster
        scoreDirection: 'lower_is_better',
        scoreDisplay: '3:36',
        scaling: 'Rx',
      },
      {
        name: 'Heavy Bag Rounds',
        canonicalId: 'box-heavybag',
        itemModality: 'boxing',
        roundsCompleted: 8,
        durationMin: 24,
        rpe: 8,
      },
    ],
  };

  const comp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  assert.equal(comp.overallProgress.isHybrid, true);
  assert.equal(comp.overallProgress.avgPct, null);
  assert.equal(comp.disciplineRollups.length, 4);
  assert.deepEqual(
    comp.disciplineRollups.map((r) => r.key),
    ['lifting', 'cardio', 'crossfit', 'boxing']
  );
  assert.equal(comp.disciplineRollups[0].avgPct, 10);
  assert.equal(comp.disciplineRollups[1].avgPct, 5);
  assert.equal(comp.disciplineRollups[2].avgPct, 10);
  assert.ok(comp.disciplineRollups[3].avgPct > 0);
});

test('computePeriodRecap counts every discipline inside hybrid sessions for Discipline Mix', () => {
  const todayStr = toLocalDateString(new Date());
  const hybridSession = {
    id: 10,
    localDate: todayStr,
    timestamp: Date.now(),
    modality: 'weightlifting',
    status: 'completed',
    metrics: { totalVolumeKg: 2000, totalDistanceKm: 5, totalRounds: 6, totalDurationMin: 60 },
    items: [
      { name: 'Bench Press', itemModality: 'weightlifting' },
      { name: '5K Run', itemModality: 'running' },
      { name: 'Fran', itemModality: 'crossfit' },
      { name: 'Heavy Bag Rounds', itemModality: 'boxing' },
    ],
  };

  const recap = computePeriodRecap('week', 0, [hybridSession], [], 'kg', 'km');
  const counts = Object.fromEntries(recap.modalityLabels.map((m) => [m.modId, m.count]));
  assert.equal(counts.weightlifting, 1);
  assert.equal(counts.running, 1);
  assert.equal(counts.crossfit, 1);
  assert.equal(counts.boxing, 1);
});

test('setCustomExercises persists custom movements into resolveMovementName and searchExerciseCatalog', () => {
  setCustomExercises([
    { id: 'custom-pickleball', name: 'Pickleball', category: 'cardio', equipment: null, isCustom: true },
  ]);

  const resolved = resolveMovementName('pickleball');
  assert.equal(resolved.canonicalName, 'Pickleball');
  assert.equal(resolved.isCustomSaved, true);

  const hits = searchExerciseCatalog('Pickle', 5);
  assert.ok(hits.some((h) => h.name === 'Pickleball'));

  setCustomExercises([]);
});
