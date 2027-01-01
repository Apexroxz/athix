import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionTrace, buildShareCardData } from '../src/lib/shareCardModel.js';

const baseTime = Date.UTC(2026, 11, 31, 10, 0, 0);

test('lifting session builds "sets. Showed up." hero, trace bars, top 3 exercises, and no PR tab when no real PR', () => {
  const session = {
    id: 1,
    localDate: '2026-12-31',
    dayTitle: 'Upper A',
    modality: 'lifting',
    durationMin: 48,
    items: [
      {
        name: 'Barbell Bench Press',
        itemModality: 'lifting',
        sets: [
          { weightKg: 80, reps: 6, done: true, completedAt: baseTime },
          { weightKg: 80, reps: 6, done: true, completedAt: baseTime + 180_000 },
          { weightKg: 82.5, reps: 5, done: true, completedAt: baseTime + 360_000 },
        ],
      },
      {
        name: 'Barbell Row',
        itemModality: 'lifting',
        sets: [
          { weightKg: 70, reps: 8, done: true, completedAt: baseTime + 600_000 },
          { weightKg: 70, reps: 8, done: true, completedAt: baseTime + 780_000 },
        ],
      },
      { name: 'Overhead Press', itemModality: 'lifting', sets: [{ weightKg: 45, reps: 8, done: true, completedAt: baseTime + 960_000 }] },
      { name: 'Tricep Pushdown', itemModality: 'lifting', sets: [{ weightKg: 25, reps: 12, done: true, completedAt: baseTime + 1_100_000 }] },
    ],
  };

  const card = buildShareCardData({ session, rows: [{ name: 'Barbell Bench Press', isPr: false }], allSessions: [session], weekStreak: 3 });
  assert.equal(card.heroLine, '7 sets. Showed up.');
  assert.equal(card.durationLabel, '48 min');
  assert.equal(card.topExercises.length, 3);
  assert.equal(card.trace.length, 7);
  assert.equal(card.hasRealPR, false);
  assert.deepEqual(card.availableTypes, ['today', 'week']);
  assert.equal(card.signature, 'Same work. Better you.');
});

test('real PR unlocks New Best card type', () => {
  const session = {
    id: 2,
    localDate: '2026-12-31',
    dayTitle: 'Push',
    modality: 'lifting',
    items: [
      {
        name: 'Bench Press',
        itemModality: 'lifting',
        sets: [{ weightKg: 90, reps: 5, done: true }],
      },
    ],
  };
  const card = buildShareCardData({ session, rows: [{ name: 'Bench Press', isPr: true }], allSessions: [session] });
  assert.equal(card.hasRealPR, true);
  assert.deepEqual(card.availableTypes, ['today', 'pr', 'week']);
  assert.equal(card.topExercises[0].isPR, true);
});

test('running session shows distance & pace, hides trace when no timestamps, and omits 0 values', () => {
  const session = {
    id: 3,
    localDate: '2026-12-31',
    dayTitle: 'Morning Run',
    modality: 'running',
    durationMin: 27,
    items: [{ name: 'Easy Run', itemModality: 'running', distanceKm: 5, durationSec: 1620 }],
  };
  const card = buildShareCardData({ session, rows: [], allSessions: [session] });
  assert.equal(card.heroLine, '5 km · 5:24/km');
  assert.equal(card.trace.length, 0);
  assert.equal(card.volumeLabel, null);
  assert.equal(card.durationLabel, '27 min');
});

test('boxing session shows rounds hero and hides missing duration/volume', () => {
  const session = {
    id: 4,
    localDate: '2026-12-31',
    dayTitle: 'Bag Work',
    modality: 'boxing',
    items: [{ name: 'Heavy Bag', itemModality: 'boxing', rounds: 6, roundDurationSec: 180 }],
  };
  const card = buildShareCardData({ session, rows: [], allSessions: [session] });
  assert.equal(card.heroLine, '6 rounds. Showed up.');
  assert.equal(card.durationLabel, null);
  assert.equal(card.volumeLabel, null);
  assert.equal(card.topExercises[0].bestLabel, '6 rds · 3:00');
});

test('calisthenics session handles hold time and reps heroes', () => {
  const holdSess = {
    id: 5,
    localDate: '2026-12-31',
    dayTitle: 'Skill Day',
    modality: 'calisthenics',
    items: [
      {
        name: 'Tuck Front Lever',
        itemModality: 'calisthenics',
        sets: [
          { holdSec: 20, done: true },
          { holdSec: 18, done: true },
        ],
      },
    ],
  };
  const holdCard = buildShareCardData({ session: holdSess, rows: [], allSessions: [holdSess] });
  assert.equal(holdCard.heroLine, '0:38 hold. Showed up.');

  const repSess = {
    id: 6,
    localDate: '2026-12-31',
    dayTitle: 'Pull Day',
    modality: 'calisthenics',
    items: [
      {
        name: 'Pull-Ups',
        itemModality: 'calisthenics',
        sets: [
          { reps: 10, done: true },
          { reps: 8, done: true },
        ],
      },
    ],
  };
  const repCard = buildShareCardData({ session: repSess, rows: [], allSessions: [repSess] });
  assert.equal(repCard.heroLine, '18 reps. Showed up.');
});

test('mixed session combines sports in hero line and colors trace bars by sport', () => {
  const session = {
    id: 7,
    localDate: '2026-12-31',
    dayTitle: 'Hybrid Day',
    modality: 'lifting',
    durationMin: 60,
    items: [
      {
        name: 'Bench Press',
        itemModality: 'lifting',
        sets: [
          { weightKg: 80, reps: 5, done: true, completedAt: baseTime },
          { weightKg: 80, reps: 5, done: true, completedAt: baseTime + 180_000 },
        ],
      },
      {
        name: 'Heavy Bag',
        itemModality: 'boxing',
        rounds: 3,
        sets: [{ done: true, completedAt: baseTime + 600_000 }],
      },
    ],
  };
  const card = buildShareCardData({ session, rows: [], allSessions: [session] });
  assert.equal(card.heroLine, '2 sets · 3 rounds.');
  assert.equal(card.trace.length, 3);
  assert.notEqual(card.trace[0].color, card.trace[2].color);
});

test('buildSessionTrace returns empty array for batch-logged identical timestamps', () => {
  const session = {
    id: 8,
    modality: 'lifting',
    items: [
      {
        name: 'Squat',
        itemModality: 'lifting',
        sets: [
          { weightKg: 100, reps: 5, done: true, completedAt: baseTime },
          { weightKg: 100, reps: 5, done: true, completedAt: baseTime },
        ],
      },
    ],
  };
  assert.deepEqual(buildSessionTrace(session), []);
});
