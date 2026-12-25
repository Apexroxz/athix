import assert from 'node:assert/strict';
import test from 'node:test';
import { computeSessionSummary } from '../src/lib/analytics.js';
import {
  formatDurationLabel,
  IDLE_FINISH_THRESHOLD_MS,
  resolveSessionTiming,
  shouldPromptIdleFinish,
} from '../src/lib/sessionDuration.js';

test('1. Does not start duration on opening (startedAt stays null until first set/timer)', () => {
  const timing = resolveSessionTiming({ sessionStartedAt: null, lastActivityAt: null, now: 1_000_000 });
  assert.equal(timing.startedAt, null);
  assert.equal(timing.finishedAt, null);
  assert.equal(timing.manualDurationMin, null);
});

test('2. Prompts when idle 45+ minutes and can end at last set', () => {
  const t0 = Date.UTC(2026, 11, 25, 18, 0, 0);
  const lastSet = t0 + 35 * 60000;
  const justUnder = lastSet + IDLE_FINISH_THRESHOLD_MS - 1000;
  const over = lastSet + IDLE_FINISH_THRESHOLD_MS;

  assert.equal(shouldPromptIdleFinish(lastSet, justUnder), false);
  assert.equal(shouldPromptIdleFinish(lastSet, over), true);

  const endedAtLast = resolveSessionTiming({
    sessionStartedAt: t0,
    lastActivityAt: lastSet,
    now: over,
    useLastActivityAsEnd: true,
  });
  const summary = computeSessionSummary(
    [{ name: 'Bench Press', itemModality: 'weightlifting', sets: [{ weightKg: 60, reps: 8 }] }],
    endedAtLast
  );
  assert.equal(summary.metrics.totalDurationMin, 35);
  assert.equal(summary.metrics.durationEstimated, false);
});

test('3. Survives app close, lock, restart, and midnight via epoch timestamps', () => {
  const startBeforeMidnight = Date.UTC(2026, 11, 25, 23, 40, 0);
  const endAfterMidnight = Date.UTC(2026, 11, 26, 0, 25, 0);
  const timing = resolveSessionTiming({
    sessionStartedAt: startBeforeMidnight,
    lastActivityAt: endAfterMidnight,
    now: endAfterMidnight,
  });
  const summary = computeSessionSummary(
    [{ name: 'Squat', itemModality: 'weightlifting', sets: [{ weightKg: 80, reps: 5 }] }],
    timing
  );
  assert.equal(summary.metrics.totalDurationMin, 45);
  assert.equal(summary.metrics.durationEstimated, false);
});

test('4. Editing a saved workout keeps duration and allows manual override', () => {
  const existing = { startedAt: 1_000_000, finishedAt: 1_000_000 + 40 * 60000 };
  const kept = resolveSessionTiming({ editingSession: existing, now: 9_999_999 });
  assert.equal(kept.startedAt, existing.startedAt);
  assert.equal(kept.finishedAt, existing.finishedAt);

  const overridden = resolveSessionTiming({ editingSession: existing, manualDurationMin: 55, now: 9_999_999 });
  const summary = computeSessionSummary(
    [{ name: 'Deadlift', itemModality: 'weightlifting', sets: [{ weightKg: 100, reps: 5 }] }],
    overridden
  );
  assert.equal(summary.metrics.totalDurationMin, 55);
  assert.equal(summary.metrics.durationEstimated, false);
});

test('5. Keeps session duration separate from run time and boxing round time', () => {
  const start = 1_000_000;
  const finish = start + 50 * 60000;
  const summary = computeSessionSummary(
    [
      { name: '5K Run', itemModality: 'running', distanceKm: 5, durationSec: 25 * 60 },
      { name: 'Heavy Bag', itemModality: 'boxing', roundsCompleted: 4, roundMin: 3 },
    ],
    { startedAt: start, finishedAt: finish }
  );
  assert.equal(summary.metrics.totalDurationMin, 50);
  assert.equal(summary.items[0].durationSec, 1500);
  assert.equal(summary.items[1].roundsCompleted, 4);
  assert.equal(summary.metrics.durationEstimated, false);
});

test('6. Never invents duration: unknown shows empty label or marks est.', () => {
  assert.equal(formatDurationLabel(0, false), '');
  assert.equal(formatDurationLabel(0, true), '');
  assert.equal(formatDurationLabel(32, false), '32 m');
  assert.equal(formatDurationLabel(32, true), '32 m est.');

  const noTiming = computeSessionSummary([
    { name: 'Bench Press', itemModality: 'weightlifting', sets: [{ weightKg: 60, reps: 8 }] },
  ]);
  assert.equal(noTiming.metrics.durationEstimated, true);
});
