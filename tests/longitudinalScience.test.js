import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeConcurrentInterference,
  computeRollingLoadTrend,
  detectFatigueDrift,
} from '../src/lib/sportsScience.js';

const BASE = 1700000000000;

test('computeRollingLoadTrend keeps ewma null below 70% tagging or <6 tagged sessions, and computes it above gate', () => {
  const sparse = [
    { status: 'completed', localDate: '2026-12-20', sRpeLoad: 300 },
    { status: 'completed', localDate: '2026-12-22', sRpeLoad: 350 },
    { status: 'completed', localDate: '2026-12-24' }, // untagged
  ];
  const sparseOut = computeRollingLoadTrend(sparse, '2026-12-26');
  assert.equal(sparseOut.ewma, null);

  const dense = [
    { status: 'completed', localDate: '2026-11-20', sRpeLoad: 300 },
    { status: 'completed', localDate: '2026-11-25', sRpeLoad: 350 },
    { status: 'completed', localDate: '2026-12-01', sRpeLoad: 400 },
    { status: 'completed', localDate: '2026-12-08', sRpeLoad: 420 },
    { status: 'completed', localDate: '2026-12-15', sRpeLoad: 450 },
    { status: 'completed', localDate: '2026-12-22', sRpeLoad: 500 },
  ];
  const denseOut = computeRollingLoadTrend(dense, '2026-12-26');
  assert.ok(denseOut.ewma !== null);
  assert.equal(denseOut.ewma.taggedSessions, 6);
  assert.equal(denseOut.ewma.taggedPct, 100);
  assert.equal(typeof denseOut.ewma.ctl, 'number');
  assert.equal(typeof denseOut.ewma.atl, 'number');
  assert.equal(denseOut.ewma.balance, denseOut.ewma.ctl - denseOut.ewma.atl);
});

test('detectFatigueDrift stays quiet below 4 sessions and surfaces non-medical readiness, pain, and rest-compression signals', () => {
  const few = [
    { status: 'completed', localDate: '2026-12-24', readiness: { sleep: 1, soreness: 2, energy: 2, stress: 2 } },
  ];
  assert.equal(detectFatigueDrift(few, '2026-12-26').hasWarning, false);

  const makeCompressedItem = () => ({
    name: 'Bench Press',
    sets: [
      { done: true, weightKg: 80, reps: 8, completedAt: BASE },
      { done: true, weightKg: 80, reps: 8, completedAt: BASE + 120000 },
      { done: true, weightKg: 80, reps: 8, completedAt: BASE + 180000 }, // -60s drift
    ],
  });
  const sessions = [
    { status: 'completed', localDate: '2026-12-10', readiness: { sleep: 2, soreness: 2, energy: 2, stress: 2 }, items: [makeCompressedItem()] },
    { status: 'completed', localDate: '2026-12-14', readiness: { sleep: 2, soreness: 2, energy: 2, stress: 2 }, items: [{ ...makeCompressedItem(), setTag: 'Sore / Pain' }] },
    { status: 'completed', localDate: '2026-12-18', items: [{ ...makeCompressedItem(), setTag: 'Sore / Pain' }] },
    { status: 'completed', localDate: '2026-12-22', items: [makeCompressedItem()] },
  ];

  const out = detectFatigueDrift(sessions, '2026-12-26');
  assert.equal(out.hasWarning, true);
  assert.ok(out.signals.some((s) => s.type === 'readiness'));
  assert.ok(out.signals.some((s) => s.type === 'sore_pain'));
  assert.ok(out.signals.some((s) => s.type === 'rest_compression'));
});

test('computeConcurrentInterference stays gated under 8 weeks / 10 paired observations and detects >=4% lag when ready', () => {
  const short = [
    { status: 'completed', localDate: '2026-12-20', modality: 'running', items: [{ itemModality: 'running', distanceKm: 6 }] },
    { status: 'completed', localDate: '2026-12-21', modality: 'weightlifting', items: [{ canonicalId: 'squat', name: 'Squat', itemModality: 'weightlifting', est1RMKg: 100 }] },
  ];
  assert.equal(computeConcurrentInterference(short).ready, false);

  const sessions = [];
  const makeDate = (dayOffset) => {
    const d = new Date(2026, 8, 1 + dayOffset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  // 4 fatigued pairs (run day before -> squat e1RM 90) and 4 fresh pairs (squat e1RM 100) across >60 days
  for (let k = 0; k < 4; k += 1) {
    const baseDay = k * 18;
    sessions.push({
      status: 'completed',
      localDate: makeDate(baseDay),
      modality: 'boxing',
      items: [{ itemModality: 'boxing', roundsCompleted: 6 }],
    });
    sessions.push({
      status: 'completed',
      localDate: makeDate(baseDay + 1),
      modality: 'weightlifting',
      items: [{ canonicalId: 'squat', name: 'Squat', itemModality: 'weightlifting', est1RMKg: 90 }],
    });
    sessions.push({
      status: 'completed',
      localDate: makeDate(baseDay + 8),
      modality: 'weightlifting',
      items: [{ canonicalId: 'squat', name: 'Squat', itemModality: 'weightlifting', est1RMKg: 100 }],
    });
  }
  // Push span >= 56 days and add 1 more fresh observation (total lifting pairs >= 10)
  sessions.push({
    status: 'completed',
    localDate: makeDate(70),
    modality: 'weightlifting',
    items: [{ canonicalId: 'squat', name: 'Squat', itemModality: 'weightlifting', est1RMKg: 100 }],
  });
  sessions.push({
    status: 'completed',
    localDate: makeDate(74),
    modality: 'weightlifting',
    items: [{ canonicalId: 'squat', name: 'Squat', itemModality: 'weightlifting', est1RMKg: 100 }],
  });

  const out = computeConcurrentInterference(sessions);
  assert.equal(out.ready, true);
  assert.equal(out.findings.length, 1);
  assert.equal(out.findings[0].name, 'Squat');
  assert.equal(out.findings[0].deltaPct, -10);

  // Single-sport lifter with 0 conditioning sessions must remain ready: false
  const liftOnly = Array.from({ length: 14 }, (_, i) => ({
    status: 'completed',
    localDate: makeDate(i * 6),
    modality: 'weightlifting',
    items: [{ canonicalId: 'bench', name: 'Bench', itemModality: 'weightlifting', est1RMKg: 80 }],
  }));
  assert.equal(computeConcurrentInterference(liftOnly).ready, false);
});
