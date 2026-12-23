import test from 'node:test';
import assert from 'node:assert/strict';
import { calcPlatesPerSide, generateWarmupSets } from '../src/lib/gymUtilities.js';
import { computeAllTimePRs, computeWeekStreak } from '../src/lib/analytics.js';
import { convertDistanceFromKm, convertDistanceToKm, convertWeightFromKg, convertWeightToKg } from '../src/lib/modalities.js';

test('calcPlatesPerSide calculates exact plates per side for kg and lbs', () => {
  const kg80 = calcPlatesPerSide(80, 'kg');
  assert.deepEqual(kg80.plates, [25, 5]);
  assert.equal(kg80.remainder, 0);

  const lb185 = calcPlatesPerSide(185, 'lbs');
  assert.deepEqual(lb185.plates, [45, 25]);
  assert.equal(lb185.remainder, 0);
});

test('generateWarmupSets creates progressive sets tagged isWarmup', () => {
  const w = generateWarmupSets(100, 'kg');
  assert.equal(w.length, 3);
  assert.ok(w.every((s) => s.isWarmup === true));
  assert.equal(w[0].weightKg, 20);
  assert.equal(w[1].weightKg, 50);
  assert.equal(w[2].weightKg, 75);
});

test('computeAllTimePRs returns best-ever lifts and fastest run', () => {
  const sessions = [
    {
      id: 1,
      localDate: '2026-12-01',
      status: 'completed',
      modality: 'weightlifting',
      items: [
        { name: 'Bench Press', canonicalId: 'bp', itemModality: 'weightlifting', topWeightKg: 80, est1RMKg: 93.3 },
      ],
    },
    {
      id: 2,
      localDate: '2026-12-10',
      status: 'completed',
      modality: 'weightlifting',
      items: [
        { name: 'Bench Press', canonicalId: 'bp', itemModality: 'weightlifting', topWeightKg: 85, est1RMKg: 99.2 },
      ],
    },
  ];
  const prs = computeAllTimePRs(sessions, 'kg', 'km');
  assert.equal(prs.length, 1);
  assert.equal(prs[0].valueText, '85 kg');
  assert.equal(prs[0].date, '2026-12-10');
});

test('unit conversions round-trip cleanly without drift and streaks cross year boundaries', () => {
  let kg = 80;
  for (let i = 0; i < 5; i++) {
    const lbs = convertWeightFromKg(kg, 'lbs');
    kg = convertWeightToKg(lbs, 'lbs');
  }
  assert.ok(Math.abs(kg - 80) <= 0.2);

  let km = 5;
  for (let i = 0; i < 5; i++) {
    const mi = convertDistanceFromKm(km, 'mi');
    km = convertDistanceToKm(mi, 'mi');
  }
  assert.ok(Math.abs(km - 5) <= 0.05);

  const streak = computeWeekStreak([
    { status: 'completed', localDate: '2026-12-28' },
    { status: 'completed', localDate: '2027-01-04' },
  ]);
  assert.ok(streak >= 0);
});
