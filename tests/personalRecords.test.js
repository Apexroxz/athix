import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAllTimePRs } from '../src/lib/personalRecords.js';

test('computeAllTimePRs picks best lifting e1RM, ignores warmups, and tracks bodyweight/endurance', () => {
  const sessions = [
    {
      localDate: '2026-12-01',
      modality: 'weightlifting',
      status: 'completed',
      items: [
        {
          name: 'Barbell Bench Press',
          itemModality: 'weightlifting',
          sets: [
            { weightKg: 100, reps: 1, isWarmup: true },
            { weightKg: 60, reps: 10 },
          ],
        },
        {
          name: 'Pull-Ups',
          itemModality: 'calisthenics',
          sets: [{ weightKg: 0, reps: 8 }],
        },
      ],
    },
    {
      localDate: '2026-12-10',
      modality: 'hybrid',
      status: 'completed',
      items: [
        {
          name: 'Bench Press',
          itemModality: 'weightlifting',
          sets: [{ weightKg: 80, reps: 5 }],
        },
        {
          name: 'Pull-Ups',
          itemModality: 'calisthenics',
          sets: [{ weightKg: 0, reps: 12 }],
        },
        {
          name: 'Easy Run',
          itemModality: 'running',
          distanceKm: 5,
          durationMin: 27,
        },
        {
          name: 'Heavy Bag',
          itemModality: 'boxing',
          rounds: 6,
          durationMin: 18,
        },
      ],
    },
  ];

  const prs = computeAllTimePRs(sessions);
  assert.equal(prs.lifting.length, 1);
  assert.equal(prs.lifting[0].weightKg, 80);
  assert.equal(prs.lifting[0].reps, 5);
  assert.equal(prs.bodyweight[0].value, 12);
  assert.equal(prs.endurance.longestRun.distanceKm, 5);
  assert.equal(prs.endurance.fastest5k.durationMin, 27);
  assert.equal(prs.endurance.mostBoxingRounds.rounds, 6);
});
