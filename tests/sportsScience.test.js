import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMesocyclePlan,
  classifyEnergySystem,
  computeMafTargetHr,
  computeRestSuggestionSec,
  computeRollingLoadTrend,
  computeSessionRpeLoad,
  detectPriorDayRunInterference,
  detectSameDayInterference,
  getFocusDefaults,
  getOrderShiftNotice,
  getSetVolumeWeight,
  summarizeReadiness,
} from '../src/lib/sportsScience.js';
import { detectPlateaus } from '../src/lib/analytics.js';

test('computeSessionRpeLoad calculates RPE * duration and returns null on missing values', () => {
  assert.equal(computeSessionRpeLoad(7, 60), 420);
  assert.equal(computeSessionRpeLoad(8, 45.5), 364);
  assert.equal(computeSessionRpeLoad(null, 60), null);
  assert.equal(computeSessionRpeLoad(7, 0), null);
  assert.equal(computeSessionRpeLoad(11, 60), null);
  assert.equal(computeSessionRpeLoad(0, 60), null);
});

test('getSetVolumeWeight respects warm-ups, straight sets, supersets, drop sets, and myoreps', () => {
  assert.equal(getSetVolumeWeight({ isWarmup: true }), 0);
  assert.equal(getSetVolumeWeight({ setType: 'warmup' }), 0);
  assert.equal(getSetVolumeWeight({ setType: 'straight' }), 1);
  assert.equal(getSetVolumeWeight({ setType: 'superset' }), 1);
  assert.equal(getSetVolumeWeight({ setType: 'drop' }), 0.5);
  assert.equal(getSetVolumeWeight({ setType: 'myorep' }), 0.5);
  assert.equal(getSetVolumeWeight({}), 1);
});

test('getOrderShiftNotice flags meaningful intra-session order shifts', () => {
  assert.equal(getOrderShiftNotice(0, 0), null);
  assert.equal(getOrderShiftNotice(1, 0), null);
  const later = getOrderShiftNotice(3, 0);
  assert.ok(later && later.shifted && later.direction === 'later');
  assert.match(later.label, /Order #4 \(was #1\)/);
  const earlier = getOrderShiftNotice(0, 3);
  assert.ok(earlier && earlier.shifted && earlier.direction === 'earlier');
});

test('classifyEnergySystem tags AL, LA, O2, and mixed sessions', () => {
  assert.equal(
    classifyEnergySystem([{ itemModality: 'weightlifting', sets: [{ done: true, reps: 3 }, { done: true, reps: 5 }] }]),
    'AL'
  );
  assert.equal(
    classifyEnergySystem([{ itemModality: 'hypertrophy', sets: [{ done: true, reps: 10 }, { done: true, reps: 12 }] }]),
    'LA'
  );
  assert.equal(classifyEnergySystem([{ itemModality: 'running' }]), 'O2');
  assert.equal(classifyEnergySystem([{ itemModality: 'running' }, { itemModality: 'boxing' }]), 'mixed');
});

test('computeMafTargetHr applies Maffetone 180 formula accurately', () => {
  assert.deepEqual(computeMafTargetHr(30, 'c'), { target: 150, zoneLow: 140, zoneHigh: 150 });
  assert.deepEqual(computeMafTargetHr(30, 'b'), { target: 145, zoneLow: 135, zoneHigh: 145 });
  assert.deepEqual(computeMafTargetHr(30, 'a'), { target: 140, zoneLow: 130, zoneHigh: 140 });
  assert.deepEqual(computeMafTargetHr(30, 'd'), { target: 155, zoneLow: 145, zoneHigh: 155 });
  assert.deepEqual(computeMafTargetHr(15, 'c'), { target: 165, zoneLow: 155, zoneHigh: 165 });
  assert.equal(computeMafTargetHr(null, 'c'), null);
});

test('computeRestSuggestionSec scales rest by modality and rep range', () => {
  assert.equal(computeRestSuggestionSec({ modality: 'boxing' }), 60);
  assert.equal(computeRestSuggestionSec({ modality: 'weightlifting', isCompound: true }), 180);
  assert.equal(computeRestSuggestionSec({ modality: 'weightlifting', targetReps: 3 }), 180);
  assert.equal(computeRestSuggestionSec({ modality: 'hypertrophy', targetReps: 15 }), 75);
  assert.equal(computeRestSuggestionSec({ modality: 'hypertrophy', targetReps: 10 }), 90);
});

test('computeRollingLoadTrend computes descriptive 7d vs 4-wk average without injury alarms', () => {
  const sessions = [
    { status: 'completed', localDate: '2026-12-25', sRpeLoad: 400 },
    { status: 'completed', localDate: '2026-12-22', sRpeLoad: 300 },
    { status: 'completed', localDate: '2026-12-15', sRpeLoad: 500 },
    { status: 'completed', localDate: '2026-12-08', sRpeLoad: 500 },
    { status: 'completed', localDate: '2026-12-01', sRpeLoad: 500 },
  ];
  const trend = computeRollingLoadTrend(sessions, '2026-12-26');
  assert.equal(trend.hasData, true);
  assert.equal(trend.acute7d, 700);
  assert.equal(trend.chronic28d, 2200);
  assert.equal(trend.chronicWeeklyAvg, 550);
  assert.ok(typeof trend.deltaPct === 'number' && trend.deltaPct > 20);
  assert.doesNotMatch(trend.note, /injury risk|danger/i);

  const empty = computeRollingLoadTrend([], '2026-12-26');
  assert.equal(empty.hasData, false);
});

test('summarizeReadiness averages optional check-in items cleanly', () => {
  assert.equal(summarizeReadiness(null), null);
  assert.equal(summarizeReadiness({ sleep: 5, energy: 4, soreness: 4, stress: 4 }).status, 'Ready');
  assert.equal(summarizeReadiness({ sleep: 2, energy: 2 }).status, 'Take it easy');
  assert.equal(summarizeReadiness({ sleep: 3, energy: 3 }).status, 'Moderate');
});

test('detectPriorDayRunInterference flags >=5km run the day before lower-body lifts', () => {
  const sessions = [
    {
      id: 1,
      status: 'completed',
      localDate: '2026-12-25',
      modality: 'running',
      items: [{ name: 'Easy Run', itemModality: 'running', distanceKm: 8 }],
    },
    {
      id: 2,
      status: 'completed',
      localDate: '2026-12-26',
      modality: 'weightlifting',
      items: [{ name: 'Barbell Squat', itemModality: 'weightlifting' }],
    },
  ];
  const note = detectPriorDayRunInterference(sessions[1], sessions);
  assert.ok(note && /8 km running/i.test(note));

  const upperOnly = {
    id: 3,
    status: 'completed',
    localDate: '2026-12-26',
    modality: 'weightlifting',
    items: [{ name: 'Bench Press', itemModality: 'weightlifting' }],
  };
  assert.equal(detectPriorDayRunInterference(upperOnly, sessions), null);
});

test('detectPlateaus skips deload and low-readiness sessions', () => {
  const sessions = [
    {
      id: 1,
      status: 'completed',
      localDate: '2026-12-01',
      items: [{ name: 'Bench Press', canonicalId: 'bench', est1RMKg: 100 }],
    },
    {
      id: 2,
      status: 'completed',
      localDate: '2026-12-08',
      phaseTag: 'deload',
      items: [{ name: 'Bench Press', canonicalId: 'bench', est1RMKg: 80 }],
    },
    {
      id: 3,
      status: 'completed',
      localDate: '2026-12-15',
      readiness: { sleep: 1, energy: 2, soreness: 2, stress: 2 },
      items: [{ name: 'Bench Press', canonicalId: 'bench', est1RMKg: 90 }],
    },
  ];
  assert.deepEqual(detectPlateaus(sessions, 'kg'), []);
});

test('detectSameDayInterference flags second workout on the same day', () => {
  const am = { id: 1, status: 'completed', localDate: '2026-12-26', timestamp: 1000, dayTitle: 'Morning Run' };
  const pm = { id: 2, status: 'completed', localDate: '2026-12-26', timestamp: 5000, dayTitle: 'Evening Lift' };
  const note = detectSameDayInterference(pm, [am, pm]);
  assert.ok(note && /2nd session today \(after Morning Run\)/.test(note));
  assert.equal(detectSameDayInterference(am, [am, pm]), null);
});

test('buildMesocyclePlan ramps volume cleanly and finishes with a ~60% deload week', () => {
  const plan = buildMesocyclePlan({ weeks: 5, baseSets: 10, peakSets: 16 });
  assert.equal(plan.length, 5);
  assert.equal(plan[0].phase, 'Build');
  assert.equal(plan[0].setsPerMuscle, 10);
  assert.equal(plan[3].phase, 'Peak');
  assert.equal(plan[3].setsPerMuscle, 16);
  assert.equal(plan[4].phase, 'Deload');
  assert.equal(plan[4].setsPerMuscle, 6);
});

test('getFocusDefaults tailors rest, effort scale, and wrap hero by athlete focus', () => {
  const boxing = getFocusDefaults(['Boxing / Combat']);
  assert.equal(boxing.defaultRestSec, 60);
  assert.equal(boxing.wrapHeroMetric, 'rounds');
  assert.equal(getFocusDefaults('Running').wrapHeroMetric, 'distance');
  assert.equal(getFocusDefaults('Strength').defaultRestSec, 180);
  assert.equal(getFocusDefaults('Strength').defaultEffortScale, 'rpe');
  assert.equal(getFocusDefaults('Hybrid').defaultEffortScale, 'rir');
});
