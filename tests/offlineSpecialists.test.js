import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGpxOrTcx } from '../src/lib/gpxImporter.js';
import { computeSkillTreeProgress } from '../src/lib/calisthenicsTree.js';
import { BENCHMARK_WODS } from '../src/data/benchmarkWods.js';

test('parseGpxOrTcx parses GPX trackpoints, elevation gain, and per-km splits', () => {
  const gpx = `<?xml version="1.0"?>
  <gpx><trk><trkseg>
    <trkpt lat="37.7749" lon="-122.4194"><ele>10</ele><time>2026-12-26T06:00:00Z</time></trkpt>
    <trkpt lat="37.7839" lon="-122.4194"><ele>25</ele><time>2026-12-26T06:05:00Z</time></trkpt>
    <trkpt lat="37.7929" lon="-122.4194"><ele>35</ele><time>2026-12-26T06:10:00Z</time></trkpt>
  </trkseg></trk></gpx>`;

  const out = parseGpxOrTcx(gpx);
  assert.ok(out !== null);
  assert.ok(out.distanceKm >= 1.9 && out.distanceKm <= 2.1);
  assert.equal(out.durationSec, 600);
  assert.equal(out.durationInput, '10:00');
  assert.equal(out.elevationGainM, 25);
  assert.equal(out.splits.length, 2);
  assert.equal(out.splits[0].km, 1);
  assert.equal(out.splits[0].paceText, '5:00');
});

test('parseGpxOrTcx parses TCX DistanceMeters and rejects invalid input', () => {
  assert.equal(parseGpxOrTcx(''), null);
  assert.equal(parseGpxOrTcx('<xml></xml>'), null);
  const tcx = `<TrainingCenterDatabase><Track>
    <Trackpoint><Time>2026-12-26T07:00:00Z</Time><DistanceMeters>0</DistanceMeters></Trackpoint>
    <Trackpoint><Time>2026-12-26T07:04:30Z</Time><DistanceMeters>1000</DistanceMeters></Trackpoint>
    <Trackpoint><Time>2026-12-26T07:09:00Z</Time><DistanceMeters>2000</DistanceMeters></Trackpoint>
  </Track></TrainingCenterDatabase>`;
  const out = parseGpxOrTcx(tcx);
  assert.equal(out.distanceKm, 2);
  assert.equal(out.durationSec, 540);
  assert.equal(out.durationInput, '9:00');
  assert.equal(out.splits.length, 2);
});

test('computeSkillTreeProgress derives unlocks strictly from completed sessions', () => {
  const empty = computeSkillTreeProgress([]);
  assert.equal(empty.every((t) => t.unlockedCount === 0), true);

  const sessions = [
    {
      status: 'completed',
      items: [
        {
          name: 'Front Lever Hold',
          progressionTier: 'Adv Tuck',
          sets: [{ done: true, holdSec: 12, progressionTier: 'Adv Tuck' }],
        },
        {
          name: 'Bar Muscle-Up',
          sets: [{ done: true, reps: 5 }],
        },
      ],
    },
  ];
  const progress = computeSkillTreeProgress(sessions);
  const fl = progress.find((t) => t.id === 'front-lever');
  assert.equal(fl.unlockedCount, 2); // Tuck + Adv Tuck
  assert.equal(fl.nodes[1].bestText, '12s');
  assert.equal(fl.nodes[2].logged, false);

  const pull = progress.find((t) => t.id === 'pull');
  const bmu = pull.nodes.find((n) => n.id === 'pull-bmu');
  assert.equal(bmu.logged, true);
  assert.equal(bmu.bestText, '5 reps');
});

test('BENCHMARK_WODS provides 25+ valid offline CrossFit benchmarks', () => {
  assert.ok(BENCHMARK_WODS.length >= 25);
  for (const w of BENCHMARK_WODS) {
    assert.ok(w.name && w.wodFormat && w.movementsText);
  }
});
