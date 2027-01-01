import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDurationInput } from '../src/lib/modalities.js';
import { draftHasWork, selectLoggedItems } from '../src/lib/sessionSave.js';
import { computeItemMetrics } from '../src/lib/analytics.js';

const set = (weightKg, reps, extra = {}) => ({ weightKg, reps, done: false, ...extra });
const lift = (name, sets, extra = {}) => ({ name, itemModality: 'weightlifting', sets, ...extra });

test('an exercise that was added but never done is not saved', () => {
  const out = selectLoggedItems([
    lift('Bench', [set(70, 8, { done: true }), set(70, 8)]),
    lift('Squat', [set(100, 5), set(100, 5)], { touched: true }),
  ], 'weightlifting');
  assert.deepEqual(out.map((i) => i.name), ['Bench']);
  assert.equal(out[0].sets.length, 1);
});

test('typed but unticked sets count as done; skipped and edited history stay', () => {
  const out = selectLoggedItems([
    lift('Row', [set(60, 10, { edited: true }), set(60, 10)]),
    lift('Curl', [set(10, 12)], { skipped: true }),
  ], 'weightlifting');
  assert.equal(out.length, 2);
  assert.deepEqual(out[0].sets, [{ weightKg: 60, reps: 10, edited: true, done: true }]);
  assert.equal(selectLoggedItems([lift('Old import', [], { completed: true })], 'weightlifting', { editing: true }).length, 1);
});

test('runs need to be ticked or typed in', () => {
  const run = { name: '5K', itemModality: 'running', distanceKm: 5 };
  assert.equal(selectLoggedItems([run], 'running').length, 0);
  assert.equal(selectLoggedItems([{ ...run, completed: true }], 'running').length, 1);
});

test('run times accept the ways people type them', () => {
  const cases = { 25: 1500, '25:30': 1530, '25.30': 1530, '25.5': 1530, '25,5': 1530, '25 min': 1500, '125:30': 7530, '1:02:03': 3723 };
  for (const [typed, secs] of Object.entries(cases)) assert.equal(parseDurationInput(typed), secs, typed);
  for (const bad of ['', '0', 'abc', '25:', null]) assert.equal(parseDurationInput(bad), null, String(bad));
  assert.equal(computeItemMetrics({ itemModality: 'running', distanceKm: 5, durationInput: '25' }).paceSecPerKm, 300);
});

test('only drafts with real work are protected', () => {
  assert.equal(draftHasWork({ data: { items: [lift('Bench', [set(70, 8)])] } }), false);
  assert.equal(draftHasWork({ data: { items: [lift('Bench', [set(70, 8, { done: true })])] } }), true);
  assert.equal(draftHasWork(null), false);
});

test('the version in Settings matches the Android version', async () => {
  const { readFileSync } = await import('node:fs');
  const { APP_VERSION } = await import('../src/lib/version.js');
  const gradle = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  assert.ok(gradle.includes(`: "${APP_VERSION}"`));
  const live = JSON.parse(readFileSync(new URL('../public/version.json', import.meta.url), 'utf8'));
  assert.equal(live.version, APP_VERSION);
});
