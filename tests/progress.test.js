import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionComparison, computeAllTimePRs, computeItemMetrics, computeMilestones, computeMuscleBalance, computePeriodRecap, detectPlateaus } from '../src/lib/analytics.js';
import { buildShareCardData } from '../src/lib/shareCardModel.js';
import { computeRollingLoadTrend, computeRunningPolarizedMix } from '../src/lib/sportsScience.js';
import { computeOverloadSuggestion } from '../src/lib/gymClassifier.js';
import { liftedVolumeKg } from '../src/lib/progress.js';

const sets = (...list) => list.map(([weightKg, reps]) => ({ weightKg, reps, done: true }));
const lift = (name, list, extra = {}) => ({ name, itemModality: 'weightlifting', sets: list, ...extra });
const day = (id, localDate, items, extra = {}) => ({
  id, localDate, timestamp: id * 1000, dayId: 'd1', dayTitle: 'Day', modality: items[0].itemModality, status: 'completed',
  items: items.map((i) => computeItemMetrics(i, extra.bodyweightKg || 0)), ...extra,
});
const compare = (before, after, bwBefore = 0, bwAfter = bwBefore) => {
  const a = day(1, '2026-12-10', [before], { bodyweightKg: bwBefore });
  const b = day(2, '2026-12-17', [after], { bodyweightKg: bwAfter });
  return buildSessionComparison(b, [a, b], 'kg', 'km').rows[0];
};

test('strength: weight, reps and extra sets each count, in words people use', () => {
  const squat = (...l) => lift('Barbell Squat', sets(...l));
  let r = compare(squat([80, 5], [80, 5], [80, 5]), squat([82.5, 5], [82.5, 5], [82.5, 5]));
  assert.deepEqual([r.verdict, r.deltaText], ['up', '+2.5 kg']);
  r = compare(squat([80, 5]), squat([80, 6]));
  assert.deepEqual([r.verdict, r.deltaText], ['up', '+1 rep']);
  r = compare(squat([80, 5], [80, 5], [80, 5]), squat([80, 5], [80, 5], [80, 5], [80, 5], [80, 5]));
  assert.deepEqual([r.verdict, r.deltaText], ['up', '+2 sets']);
  r = compare(squat([60, 12]), squat([60, 15]));
  assert.deepEqual([r.verdict, r.deltaText], ['up', '+3 reps']);
});

test('strength: a new heaviest double is a record, not a decline', () => {
  const r = compare(lift('Deadlift', sets([140, 5])), lift('Deadlift', sets([150, 2])));
  assert.notEqual(r.verdict, 'down');
  assert.equal(r.isPr, true);
  assert.ok(r.prKinds.includes('weight'));
});

test('strength: switching rep range is not called a decline', () => {
  const r = compare(lift('Barbell Squat', sets([120, 4])), lift('Barbell Squat', sets([90, 12])));
  assert.equal(r.verdict, 'none');
  assert.match(r.deltaText, /different rep range/);
});

test('calisthenics: gaining body weight is never progress', () => {
  const pull = (n) => lift('Pull-Ups', sets([0, n]), { itemModality: 'calisthenics', isBodyweight: true });
  const same = compare(pull(10), pull(10), 77, 80);
  assert.deepEqual([same.verdict, same.isPr], ['held', false]);
  const more = compare(pull(10), pull(11), 80, 80);
  assert.deepEqual([more.verdict, more.deltaText, more.latestText, more.isPr], ['up', '+1 rep', '11 reps', true]);
});

test('calisthenics: added weight is judged at the same body weight', () => {
  const dip = (kg, n) => lift('Dips', sets([kg, n]), { itemModality: 'calisthenics', isBodyweight: true });
  assert.equal(compare(dip(10, 5), dip(15, 5), 80).verdict, 'up');
  assert.equal(compare(dip(10, 5), dip(10, 5), 75, 82).verdict, 'held');
});

test('planks are judged in seconds', () => {
  const plank = (s) => lift('Plank', sets([0, s]), { itemModality: 'calisthenics', isBodyweight: true });
  const r = compare(plank(60), plank(90));
  assert.deepEqual([r.verdict, r.deltaText, r.pctDelta, r.latestText], ['up', '+30s', 50, '1:30 hold']);
});

test('boxing: effort going up or down is not progress or decline', () => {
  const bag = (rounds, rpe) => ({ name: 'Heavy Bag', itemModality: 'boxing', roundsCompleted: rounds, roundMin: 3, rpe });
  assert.equal(compare(bag(6, 6), bag(6, 9)).verdict, 'held');
  assert.equal(compare(bag(6, 9), bag(6, 6)).verdict, 'held');
  const r = compare(bag(6, 8), bag(8, 8));
  assert.deepEqual([r.verdict, r.deltaText], ['up', '+2 rounds']);
});

test('CrossFit: extra reps past a round count', () => {
  const wod = (score, n) => ({ name: 'Cindy', itemModality: 'crossfit', scoreDisplay: score, numericScore: n, scoreDirection: 'higher_is_better' });
  const r = compare(wod('14+6', 14.006), wod('14+20', 14.02));
  assert.deepEqual([r.verdict, r.deltaText], ['up', '+14 reps']);
});

test('records: a fast 1 km does not replace the 10 km record', () => {
  const run = (km, sec) => ({ name: 'Run', itemModality: 'running', distanceKm: km, durationSec: sec });
  const all = [day(1, '2026-12-01', [run(10, 3000)]), day(2, '2026-12-05', [run(1, 220)])];
  const names = computeAllTimePRs(all).map((p) => p.name);
  assert.ok(names.includes('Fastest 10 km') && names.includes('Fastest 1 km'));
});

test('wrap: leg work is never reported as untouched, and records need a beaten best', () => {
  for (const name of ['Leg Extensions', 'Barbell Squat', 'Squats', 'Leg Press', 'Lunges']) {
    assert.equal(computeMuscleBalance([day(1, '2026-12-10', [lift(name, sets([50, 10]))])])[0]?.label, 'Legs', name);
  }
  const today = new Date();
  const iso = (off) => { const d = new Date(today); d.setDate(d.getDate() + off); return d.toLocaleDateString('en-CA'); };
  const pull = (n) => lift('Pull-Ups', sets([0, n]), { itemModality: 'calisthenics', isBodyweight: true });
  const recap = computePeriodRecap('month', 0, [
    day(1, iso(-60), [pull(12)], { bodyweightKg: 75 }),
    day(2, iso(0), [pull(8)], { bodyweightKg: 85 }),
  ], []);
  assert.equal(recap.records.length, 0);
});

test('a single light day is not a plateau, three equal sessions are', () => {
  const bench = (id, d, kg, n = 5) => day(id, d, [lift('Bench Press', sets([kg, n]))]);
  assert.equal(detectPlateaus([bench(1, '2026-12-01', 80), bench(2, '2026-12-05', 82.5), bench(3, '2026-12-09', 65)]).length, 0);
  assert.equal(detectPlateaus([bench(1, '2026-12-01', 60, 12), bench(2, '2026-12-05', 60, 13), bench(3, '2026-12-09', 60, 15)]).length, 0);
  assert.equal(detectPlateaus([bench(1, '2026-12-01', 80), bench(2, '2026-12-05', 80), bench(3, '2026-12-09', 80)]).length, 1);
});

test('load trend stays quiet until there are about 3 weeks of history', () => {
  const load = (localDate) => ({ status: 'completed', localDate, sRpeLoad: 400 });
  const fresh = computeRollingLoadTrend(['2026-12-20', '2026-12-22', '2026-12-24', '2026-12-26'].map(load), '2026-12-26');
  assert.equal(fresh.deltaPct, null);
});

test('runs with no effort chosen are not called easy', () => {
  const run = (extra) => ({ status: 'completed', modality: 'running', items: [{ name: 'Run', itemModality: 'running', durationMin: 30, ...extra }] });
  assert.equal(computeRunningPolarizedMix([run({})]).totalMin, 0);
  assert.equal(computeRunningPolarizedMix([run({ runZone: 1 })]).zone1Pct, 100);
});

test('body weight is not counted as weight lifted, and machines do not earn barbell trophies', () => {
  const s = day(1, '2026-12-10', [lift('Pull-Ups', sets([0, 20]), { isBodyweight: true })], { bodyweightKg: 80 });
  assert.equal(liftedVolumeKg(s), 0);
  const hack = day(2, '2026-12-11', [lift('Hack Squat', sets([160, 8]))], { bodyweightKg: 80 });
  assert.equal(computeMilestones([hack], { bodyweightKg: 80 }).some((b) => b.id === 'bw-squat'), false);
});

test('small lifts get small steps', () => {
  const prev = { sets: sets([10, 12], [10, 12]) };
  assert.equal(computeOverloadSuggestion(prev, { targetReps: 10 }), 'Try 11 kg (+1)');
  assert.equal(computeOverloadSuggestion({ sets: sets([10, 10], [10, 10]) }, { targetReps: 10 }), 'Try 11 reps at 10 kg');
});

test('share cards show what was actually done in every sport', () => {
  const card = (item) => buildShareCardData({ session: { id: 1, localDate: '2026-12-31', dayTitle: 'X', modality: item.itemModality, items: [item] } });
  assert.deepEqual(card({ name: 'Heavy Bag', itemModality: 'boxing', rounds: 6, roundsCompleted: 10 }).hero, { value: '10', unit: 'rounds' });
  const wod = card({ name: 'Cindy', itemModality: 'crossfit', scoreDisplay: '14+20' });
  assert.deepEqual([wod.hero.value, wod.heroLine, wod.topExercises[0].bestLabel], ['14+20', 'Score 14+20', '14+20']);
  const plank = card({ name: 'Plank', itemModality: 'weightlifting', isBodyweight: true, sets: sets([0, 90]) });
  assert.deepEqual([plank.hero.value, plank.topExercises[0].bestLabel], ['1:30', '1:30 hold']);
});

test('day titles read like a person would say them', async () => {
  const { plainDayTitle } = await import('../src/lib/modalities.js');
  assert.equal(plainDayTitle('Day 1: Push day'), 'Push day');
  assert.equal(plainDayTitle('Monday - Day 2: Pull'), 'Pull');
  assert.equal(plainDayTitle('Monday / Pull'), 'Pull');
  assert.equal(plainDayTitle('Day 2 / Legs / Abs'), 'Legs / Abs');
  assert.equal(plainDayTitle('Monday'), 'Monday');
  assert.equal(plainDayTitle('Day 3'), 'Day 3');
  assert.equal(plainDayTitle(''), 'Workout');
});
