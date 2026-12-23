import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHevyOrStrongCsv } from '../src/lib/csvImporter.js';

test('parseHevyOrStrongCsv imports Strong/Hevy CSV workouts, skips warmups in volume, and normalizes names', () => {
  const csv = [
    'Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes',
    '2026-12-10 08:00:00,"Push Day","Bench Press (Barbell)",W,40,10,0,0,"warmup"',
    '2026-12-10 08:00:00,"Push Day","Bench Press",1,60,8,0,0,"felt solid"',
    '2026-12-10 08:00:00,"Push Day","Bench Press",2,60,8,0,0,""',
    '2026-12-12 09:00:00,"Pull Day","Lat Pulldown",1,50,12,0,0,""',
  ].join('\n');

  const sessions = parseHevyOrStrongCsv(csv, 'kg');
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0].dayTitle, 'Push Day');
  assert.equal(sessions[0].localDate, '2026-12-10');
  const bench = sessions[0].items[0];
  assert.equal(bench.name, 'Barbell Bench Press - Medium Grip');
  assert.equal(bench.volumeKg, 960, 'Warmup set must be excluded from working volume');
  assert.equal(sessions[1].items[0].name, 'Wide-Grip Lat Pulldown');
});
