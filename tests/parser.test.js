import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectModalityFromText,
  parseWorkoutPlan,
  parseRawSetsInput,
  parseCrossFitScore,
} from '../src/lib/workoutParser.js';
import { buildSessionComparison, computePeriodRecap, computeSessionSummary } from '../src/lib/analytics.js';

test('auto-detects modalities purely from workout text structure', () => {
  assert.equal(detectModalityFromText('Bench Press 4x6 @ 70kg\nBarbell Squat 3x5 @ 100kg'), 'weightlifting');
  assert.equal(detectModalityFromText('Heavy Bag Rounds 8x3min 1min rest\nShadowboxing 3x3min'), 'boxing');
  assert.equal(detectModalityFromText('Cindy AMRAP 20min: 5 pull-ups, 10 push-ups, 15 squats'), 'crossfit');
  assert.equal(detectModalityFromText('Tempo Run 5km @ 4:45/km'), 'running');
  assert.equal(detectModalityFromText('Concept2 Rowing 2000m Zone 2'), 'cardio');
  assert.equal(detectModalityFromText('Pullups 3x10\nPushups 3x20\nPlank 3x60s'), 'calisthenics');
  assert.equal(detectModalityFromText('Tabata 40s on / 20s off 6 rounds'), 'hiit');
  assert.equal(detectModalityFromText('Full Body Mobility Flow 15min foam roll'), 'mobility');
});

test('parses multi-discipline program and normalizes exercise aliases via free-exercise-db', () => {
  const plan = `Day 1: Upper
bp 4x6 @ 65kg
Bent Over Barbell Row 4x8 @ 60kg
rdl 3x8 @ 80kg

Day 2: Boxing
Heavy Bag Rounds 6x3min 1min rest
Shadowboxing 3x3min 45s rest

Day 3: Run
5km Easy Run`;

  const result = parseWorkoutPlan(plan, { defaultUnit: 'kg' });
  assert.equal(result.days.length, 3);
  assert.equal(result.days[0].modality, 'weightlifting');
  assert.equal(result.days[0].items[0].name, 'Barbell Bench Press - Medium Grip');
  assert.equal(result.days[0].items[1].itemModality, 'weightlifting');
  assert.equal(result.days[0].items[1].name, 'Bent Over Barbell Row');
  assert.equal(result.days[0].items[2].name, 'Romanian Deadlift');
  assert.equal(result.days[1].modality, 'boxing');
  assert.equal(result.days[1].items[0].rounds, 6);
  assert.equal(result.days[1].items[1].itemModality, 'boxing');
  assert.equal(result.days[1].items[1].rounds, 3);
  assert.equal(result.days[2].modality, 'running');
  assert.equal(result.days[2].items[0].targetDistanceKm, 5);

  const cardioPlan = parseWorkoutPlan('Day 1: Conditioning\nJump Rope 10min', { defaultUnit: 'kg' });
  assert.equal(cardioPlan.days[0].items[0].targetDurationMin, 10);
  assert.equal(cardioPlan.days[0].items[0].targetDistanceKm, null);

  const mixedYogaPlan = parseWorkoutPlan(`Day 1: Hybrid Strength & Yoga
Barbell Squat 3x5 @ 90kg
Yoga Flow 20min

Yoga
Vinyasa Flow 30min`, { defaultUnit: 'kg' });
  assert.equal(mixedYogaPlan.days.length, 2);
  assert.equal(mixedYogaPlan.days[0].items[0].itemModality, 'weightlifting');
  assert.equal(mixedYogaPlan.days[0].items[1].itemModality, 'mobility');
  assert.equal(mixedYogaPlan.days[0].items[1].targetDurationMin, 20);
  assert.equal(mixedYogaPlan.days[1].modality, 'mobility');
  assert.equal(mixedYogaPlan.days[1].items[0].targetDurationMin, 30);
});

test('parses raw gym-floor set strings and CrossFit scores', () => {
  const sets = parseRawSetsInput('60x8, 65x6, 65x6', 'kg');
  assert.deepEqual(sets, [
    { weightKg: 60, reps: 8 },
    { weightKg: 65, reps: 6 },
    { weightKg: 65, reps: 6 },
  ]);

  const spaceShorthand = parseRawSetsInput('70 6 6 5', 'kg');
  assert.deepEqual(spaceShorthand, [
    { weightKg: 70, reps: 6 },
    { weightKg: 70, reps: 6 },
    { weightKg: 70, reps: 5 },
  ]);

  const amrap = parseCrossFitScore('14+6', 'AMRAP');
  assert.equal(amrap.numericScore, 14.006);
  assert.equal(amrap.direction, 'higher_is_better');

  const forTime = parseCrossFitScore('7:42', 'For Time');
  assert.equal(forTime.numericScore, 462);
  assert.equal(forTime.direction, 'lower_is_better');
});

test('treats faster running pace as improved (lower_is_better) and matches across programs', () => {
  const s1Summary = computeSessionSummary([
    { name: '5K Run', canonicalId: 'run-5k', itemModality: 'running', distanceKm: 5, durationSec: 26 * 60 + 40 },
  ]);
  const s2Summary = computeSessionSummary([
    { name: '5K Run', canonicalId: 'run-5k', itemModality: 'running', distanceKm: 5, durationSec: 25 * 60 + 25 },
  ]);

  const prev = {
    id: 1,
    localDate: '2026-12-01',
    timestamp: 1000,
    programId: 1,
    dayTitle: 'Program A Run',
    modality: 'running',
    status: 'completed',
    ...s1Summary,
  };
  const latest = {
    id: 2,
    localDate: '2026-12-10',
    timestamp: 2000,
    programId: 2,
    dayTitle: 'Program B Roadwork',
    modality: 'running',
    status: 'completed',
    ...s2Summary,
  };

  const cmp = buildSessionComparison(latest, [prev, latest], 'kg', 'km');
  assert.equal(cmp.rows.length, 1);
  assert.equal(cmp.rows[0].isImproved, true);
  assert.equal(cmp.rows[0].isDeclined, false);
  assert.ok(cmp.rows[0].pctDelta > 0);
  assert.equal(cmp.overallProgress.direction, 'up');
  assert.ok(cmp.overallProgress.avgPct > 0);
});

test('excludes warm-up sets from volume and guards CrossFit Rx vs Scaled comparisons', () => {
  const summary = computeSessionSummary([
    {
      name: 'Barbell Squat',
      itemModality: 'weightlifting',
      sets: [
        { weightKg: 40, reps: 10, isWarmup: true },
        { weightKg: 90, reps: 5 },
        { weightKg: 90, reps: 5 },
      ],
    },
  ]);
  assert.equal(summary.items[0].volumeKg, 900);
  assert.equal(summary.items[0].totalReps, 10);

  const rxPrev = {
    id: 10,
    localDate: '2026-12-01',
    timestamp: 1000,
    dayTitle: 'Cindy',
    modality: 'crossfit',
    status: 'completed',
    items: [{ name: 'Cindy', itemModality: 'crossfit', scoreDisplay: '13+0', numericScore: 13.0, scaling: 'Rx' }],
  };
  const scaledLatest = {
    id: 11,
    localDate: '2026-12-08',
    timestamp: 2000,
    dayTitle: 'Cindy',
    modality: 'crossfit',
    status: 'completed',
    items: [{ name: 'Cindy', itemModality: 'crossfit', scoreDisplay: '16+0', numericScore: 16.0, scaling: 'Scaled' }],
  };
  const cfCmp = buildSessionComparison(scaledLatest, [rxPrev, scaledLatest], 'kg', 'km');
  assert.equal(cfCmp.rows[0].deltaText, 'Rx → Scaled');
  assert.equal(cfCmp.rows[0].pctDelta, null);
});

test('P1 parser edge cases: bare weights, each qualifier, boxing rounds/min, run clock, rep range, no invented CrossFit cap', () => {
  const ohp = parseWorkoutPlan('ohp 3x10 30', { defaultUnit: 'kg' });
  assert.equal(ohp.days[0].items[0].name, 'Standing Military Press');
  assert.equal(ohp.days[0].items[0].targetSets, 3);
  assert.equal(ohp.days[0].items[0].targetReps, 10);
  assert.equal(ohp.days[0].items[0].targetWeightKg, 30);

  const inc = parseWorkoutPlan('incline db press 3x12 22.5kg each', { defaultUnit: 'kg' });
  assert.equal(inc.days[0].items[0].name, 'Incline Dumbbell Press');
  assert.equal(inc.days[0].items[0].targetWeightKg, 22.5);
  assert.equal(inc.days[0].items[0].isPerSide, true);

  const box = parseWorkoutPlan('heavy bag 6 rounds 3 min', { defaultUnit: 'kg' });
  assert.equal(box.days[0].items[0].name, 'Heavy Bag Rounds');
  assert.equal(box.days[0].items[0].rounds, 6);
  assert.equal(box.days[0].items[0].roundMin, 3);

  const run = parseWorkoutPlan('5k run 28:30', { defaultUnit: 'kg' });
  assert.equal(run.days[0].items[0].targetDistanceKm, 5);
  assert.equal(run.days[0].items[0].targetDurationMin, 28.5);
  assert.equal(run.days[0].items[0].targetDurationSec, 1710);
  assert.equal(run.days[0].items[0].targetDurationInput, '28:30');
  const runSummary = computeSessionSummary([
    { name: run.days[0].items[0].name, itemModality: 'running', distanceKm: 5, durationSec: run.days[0].items[0].targetDurationSec },
  ]);
  assert.equal(runSummary.items[0].durationSec, 1710);
  assert.equal(runSummary.items[0].paceSecPerKm, 342);

  const rdl = parseWorkoutPlan('rdl 3 x 8-10 @ 80', { defaultUnit: 'kg' });
  assert.equal(rdl.days[0].items[0].name, 'Romanian Deadlift');
  assert.equal(rdl.days[0].items[0].targetSets, 3);
  assert.equal(rdl.days[0].items[0].targetReps, 8);
  assert.equal(rdl.days[0].items[0].targetRepsMax, 10);
  assert.equal(rdl.days[0].items[0].targetWeightKg, 80);

  const fran = parseWorkoutPlan('Fran 21-15-9 thrusters pullups', { defaultUnit: 'kg' });
  assert.equal(fran.days[0].items[0].timeCapMin, null);

  const bp = parseWorkoutPlan('bp 4x8 60kg\nrest day tomorrow', { defaultUnit: 'kg' });
  assert.equal(bp.days[0].items.length, 1);
  assert.equal(bp.days[0].items[0].name, 'Barbell Bench Press - Medium Grip');
  assert.equal(bp.days[0].items[0].targetSets, 4);
  assert.equal(bp.days[0].items[0].targetReps, 8);
  assert.equal(bp.days[0].items[0].targetWeightKg, 60);
});

test('computePeriodRecap shows First week instead of +100% when no prior week exists', () => {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  const localDate = `${y}-${m}-${d}`;
  const recap = computePeriodRecap(
    'week',
    0,
    [
      {
        id: 1,
        localDate,
        status: 'completed',
        modality: 'weightlifting',
        metrics: { totalVolumeKg: 1000, totalDistanceKm: 0, totalDurationMin: 40, totalRounds: 0 },
        items: [{ name: 'Bench Press', itemModality: 'weightlifting', sets: [{ weightKg: 50, reps: 10, done: true }] }],
      },
    ],
    [],
    'kg',
    'km'
  );
  assert.equal(recap.deltas.sessions, 'First week');
  assert.equal(recap.deltas.volume, 'First week');
});
