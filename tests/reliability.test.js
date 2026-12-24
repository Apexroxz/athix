import test from 'node:test';
import assert from 'node:assert/strict';
import { getMovementTimeline } from '../src/lib/analytics.js';
import { validateBackupPayload } from '../src/lib/db.js';

test('getMovementTimeline excludes partial, deload, and warmup logs', () => {
  const sessions = [
    {
      id: 1,
      localDate: '2026-12-01',
      timestamp: 1000,
      dayTitle: 'Upper',
      status: 'completed',
      items: [{ name: 'Barbell Squat', itemModality: 'weightlifting', topWeightKg: 80, volumeKg: 1200 }],
    },
    {
      id: 2,
      localDate: '2026-12-05',
      timestamp: 2000,
      dayTitle: 'Upper',
      status: 'partial',
      items: [{ name: 'Barbell Squat', itemModality: 'weightlifting', topWeightKg: 40, volumeKg: 200 }],
    },
    {
      id: 3,
      localDate: '2026-12-08',
      timestamp: 3000,
      dayTitle: 'Upper',
      status: 'completed',
      items: [{ name: 'Barbell Squat', itemModality: 'weightlifting', isWarmup: true, topWeightKg: 30, volumeKg: 300 }],
    },
    {
      id: 4,
      localDate: '2026-12-12',
      timestamp: 4000,
      dayTitle: 'Upper',
      status: 'completed',
      items: [{ name: 'Barbell Squat', itemModality: 'weightlifting', topWeightKg: 90, volumeKg: 1350 }],
    },
    {
      id: 5,
      localDate: '2026-12-16',
      timestamp: 5000,
      dayTitle: 'Upper',
      status: 'completed',
      items: [{ name: 'Barbell Squat', itemModality: 'weightlifting', skipped: true, topWeightKg: 0, volumeKg: 0 }],
    },
  ];

  const points = getMovementTimeline('Barbell Squat', sessions, 'kg', 'km');
  assert.equal(points.length, 2);
  assert.deepEqual(
    points.map((p) => p.value),
    [80, 90]
  );
});

test('validateBackupPayload accepts valid Athix backups and rejects malformed data', () => {
  assert.equal(
    validateBackupPayload({
      app: 'Athix',
      programs: [{ name: 'Push', days: [] }],
      sessions: [{ localDate: '2026-12-16', items: [] }],
    }),
    true
  );

  assert.throws(() => validateBackupPayload(null), /valid JSON object/);
  assert.throws(() => validateBackupPayload({ programs: [] }), /missing programs or sessions/);
  assert.throws(
    () => validateBackupPayload({ programs: [{ name: 123 }], sessions: [] }),
    /malformed program entry/
  );
  assert.throws(
    () => validateBackupPayload({ programs: [], sessions: [{ localDate: 'bad-date', items: [] }] }),
    /malformed session entry/
  );
});
