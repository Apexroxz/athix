import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareCalisthenicsProgression,
  computeBoxingWorkRestRatio,
  computeCrossFitMetrics,
  computeIntervalPaceSecPerKm,
  computeRunningPolarizedMix,
  computeTotalHoldTimeSec,
  detectSameDayInterference,
} from '../src/lib/sportsScience.js';

test('calisthenics progression tier level-up is never treated as a decline even with shorter hold time', () => {
  const prev = { sets: [{ holdSec: 15, progressionTier: 'Adv Tuck' }, { holdSec: 15, progressionTier: 'Adv Tuck' }] };
  const curr = { sets: [{ holdSec: 6, progressionTier: 'Straddle' }, { holdSec: 6, progressionTier: 'Straddle' }] };
  const cmp = compareCalisthenicsProgression(curr, prev);
  assert.equal(cmp.status, 'level_up');
  assert.equal(cmp.isImproved, true);
  assert.equal(cmp.isDeclined, false);
  assert.match(cmp.label, /Adv Tuck → Straddle/);
  assert.equal(computeTotalHoldTimeSec(curr.sets), 12);
});

test('calisthenics same-tier hold progression computes seconds delta accurately', () => {
  const prev = { sets: [{ holdSec: 10, progressionTier: 'Adv Tuck' }] };
  const curr = { sets: [{ holdSec: 14, progressionTier: 'Adv Tuck' }] };
  const cmp = compareCalisthenicsProgression(curr, prev);
  assert.equal(cmp.status, 'up');
  assert.equal(cmp.diffSec, 4);
  assert.equal(cmp.isImproved, true);
});

test('boxing work-to-rest ratio computes 3:1 standard round and 1:3.3 Kamandulis micro-interval', () => {
  const std = computeBoxingWorkRestRatio(3, 60);
  assert.equal(std.ratioText, '3:1');
  assert.equal(std.factor, 0.75);

  const micro = computeBoxingWorkRestRatio(0.05, 10);
  assert.equal(micro.ratioText, '1:3.3');
  assert.ok(micro.factor < std.factor);
});

test('CrossFit metrics compute AMRAP RPM, work density, and EMOM consistency', () => {
  const amrap = computeCrossFitMetrics({
    wodFormat: 'AMRAP',
    scoreDisplay: '14+6',
    timeCapMin: 20,
    repsPerRound: 30, // Cindy: 5+10+15
    totalVolumeKg: 2400,
  });
  assert.equal(amrap.rpm, 21.3);
  assert.equal(amrap.workDensityKgPerMin, 120);

  const emom = computeCrossFitMetrics({
    wodFormat: 'EMOM',
    emomHits: [true, true, true, false, true],
  });
  assert.equal(emom.emomConsistencyPct, 80);
  assert.equal(emom.emomText, '4/5 min');
});

test('running polarized 80/20 mix separates easy, grey zone, and interval minutes accurately', () => {
  const mix = computeRunningPolarizedMix([
    {
      status: 'completed',
      modality: 'running',
      items: [
        { name: 'Easy / Zone 2 Run', itemModality: 'running', durationMin: 40 },
        { name: 'Long Run', itemModality: 'running', durationMin: 40 },
        { name: 'Track Intervals', itemModality: 'running', durationMin: 20 },
      ],
    },
  ]);
  assert.equal(mix.totalMin, 100);
  assert.equal(mix.zone1Pct, 80);
  assert.equal(mix.zone2Pct, 0);
  assert.equal(mix.zone3Pct, 20);
  assert.equal(mix.isPolarized, true);
});

test('running interval pace computes exact sec/km for 5 x 1000m in 20:00', () => {
  const pace = computeIntervalPaceSecPerKm({ repeats: 5, distancePerRepM: 1000, totalWorkSec: 1200 });
  assert.equal(pace, 240); // 4:00 / km
});

test('detectSameDayInterference uses accurate ordinal count for 3rd and 4th sessions', () => {
  const msg = detectSameDayInterference(
    { id: 4, status: 'completed', localDate: '2026-12-26', timestamp: 4000 },
    [
      { id: 1, status: 'completed', localDate: '2026-12-26', dayTitle: 'AM Run', timestamp: 1000 },
      { id: 2, status: 'completed', localDate: '2026-12-26', dayTitle: 'Push', timestamp: 2000 },
      { id: 3, status: 'completed', localDate: '2026-12-26', dayTitle: 'Boxing', timestamp: 3000 },
    ]
  );
  assert.match(msg, /^4th session today/);
});
