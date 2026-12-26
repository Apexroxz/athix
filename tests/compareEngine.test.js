import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSmartNextTarget,
  computeSafeEst1RMKg,
  hasPainOrSoreness,
  isHighRepWork,
  summarizeCompareExceptions,
} from '../src/lib/compareEngine.js';
import { buildSessionComparison } from '../src/lib/analytics.js';

test('computeSafeEst1RMKg caps Epley at 12 reps to prevent high-rep inflation', () => {
  assert.equal(computeSafeEst1RMKg(100, 1), 100);
  const at12 = computeSafeEst1RMKg(60, 12);
  const at25 = computeSafeEst1RMKg(60, 25);
  assert.equal(at12, 60 * (1 + 12 / 30));
  assert.equal(at25, at12); // capped at 12 reps
});

test('hasPainOrSoreness detects Sore / Pain tag and injuryFlag', () => {
  assert.equal(hasPainOrSoreness({ setTag: 'Sore / Pain' }), true);
  assert.equal(hasPainOrSoreness({ injuryFlag: true }), true);
  assert.equal(hasPainOrSoreness({ setTag: 'Solid' }), false);
});

test('isHighRepWork identifies 15+ rep sets accurately', () => {
  assert.equal(isHighRepWork({ sets: [{ reps: 20 }, { reps: 18 }] }), true);
  assert.equal(isHighRepWork({ sets: [{ reps: 8 }, { reps: 8 }] }), false);
});

test('buildSessionComparison protects sore/pain lower performance and pauses Next Target', () => {
  const day1 = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    timestamp: 1000,
    dayId: 'push',
    dayTitle: 'Push',
    modality: 'weightlifting',
    items: [
      {
        name: 'Bench Press',
        itemModality: 'weightlifting',
        orderIndex: 0,
        volumeKg: 1000,
        est1RMKg: 120,
        topWeightKg: 100,
        totalReps: 10,
        sets: [{ weightKg: 100, reps: 5, done: true }, { weightKg: 100, reps: 5, done: true }],
      },
    ],
  };
  const day2Sore = {
    id: 2,
    status: 'completed',
    localDate: '2026-12-26',
    timestamp: 2000,
    dayId: 'push',
    dayTitle: 'Push',
    modality: 'weightlifting',
    items: [
      {
        name: 'Bench Press',
        itemModality: 'weightlifting',
        orderIndex: 0,
        setTag: 'Sore / Pain',
        volumeKg: 700,
        est1RMKg: 84,
        topWeightKg: 70,
        totalReps: 10,
        sets: [{ weightKg: 70, reps: 5, done: true }, { weightKg: 70, reps: 5, done: true }],
      },
    ],
  };
  const cmp = buildSessionComparison(day2Sore, [day1, day2Sore], 'kg', 'km');
  const bench = cmp.rows[0];
  assert.equal(bench.isDeclined, false);
  assert.equal(bench.pctDelta, null);
  assert.equal(bench.deltaText, 'Not compared: sore/pain');
  assert.match(cmp.overallProgress.exceptionSummary, /1 sore\/pain/);
  assert.match(cmp.overallProgress.smartNextTarget, /Pause load jumps/);
});

test('summarizeCompareExceptions combines multiple protected reasons cleanly', () => {
  const msg = summarizeCompareExceptions([
    { deltaText: 'Not compared: done later' },
    { deltaText: 'Not compared: sore/pain' },
  ]);
  assert.equal(msg, '2 protected from false declines (1 sore/pain · 1 done later).');
});

test('buildSmartNextTarget never nudges load on deload or later same-day session', () => {
  assert.match(
    buildSmartNextTarget({ latestSession: { status: 'deload' }, rows: [] }),
    /Recovery day/
  );
  assert.match(
    buildSmartNextTarget({ latestSession: { status: 'completed' }, sameDayNote: '2nd session', rows: [] }),
    /residual fatigue/
  );
});

test('buildSessionComparison pauses Next Target even when a PR or improved lift is tagged Sore / Pain', () => {
  const day1 = {
    id: 1,
    status: 'completed',
    localDate: '2026-12-20',
    timestamp: 1000,
    dayId: 'push',
    dayTitle: 'Push',
    modality: 'weightlifting',
    items: [
      {
        name: 'Bench Press',
        itemModality: 'weightlifting',
        orderIndex: 0,
        volumeKg: 1000,
        est1RMKg: 116.7,
        topWeightKg: 100,
        totalReps: 10,
        sets: [{ weightKg: 100, reps: 5, done: true }, { weightKg: 100, reps: 5, done: true }],
      },
    ],
  };
  const day2PrWithPain = {
    id: 2,
    status: 'completed',
    localDate: '2026-12-26',
    timestamp: 2000,
    dayId: 'push',
    dayTitle: 'Push',
    modality: 'weightlifting',
    items: [
      {
        name: 'Bench Press',
        itemModality: 'weightlifting',
        orderIndex: 0,
        setTag: 'Sore / Pain',
        volumeKg: 1050,
        est1RMKg: 122.5,
        topWeightKg: 105,
        totalReps: 10,
        sets: [{ weightKg: 105, reps: 5, done: true }, { weightKg: 105, reps: 5, done: true }],
      },
    ],
  };
  const cmp = buildSessionComparison(day2PrWithPain, [day1, day2PrWithPain], 'kg', 'km');
  assert.equal(cmp.rows[0].hasPain, true);
  assert.match(cmp.overallProgress.smartNextTarget, /Pause load jumps on Bench/i);
});
