import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAthleticResume,
  computeBehavioralGaps,
  detectReturnToBaseline,
} from '../src/lib/trainingInsights.js';
import { buildSessionComparison } from '../src/lib/analytics.js';
import { summarizeCompareExceptions } from '../src/lib/compareEngine.js';

test('computeBehavioralGaps returns calm empty state for empty or legacy sessions', () => {
  assert.equal(computeBehavioralGaps([]).hasData, false);
  const legacy = [
    {
      status: 'completed',
      localDate: '2026-12-01',
      items: [{ name: 'Bench Press', sets: [{ done: true, weightKg: 60, reps: 8 }] }],
    },
  ];
  const out = computeBehavioralGaps(legacy);
  assert.equal(out.hasData, false);
  assert.equal(out.plannedSessionsCount, 0);
  assert.equal(out.setCompletionPct, null);
});

test('computeBehavioralGaps summarizes planned sets, swaps, order shifts, and skips neutrally', () => {
  const sessions = [
    {
      status: 'completed',
      localDate: '2026-12-20',
      plannedItemCount: 3,
      items: [
        {
          name: 'Dumbbell Bench Press',
          orderIndex: 2,
          swappedFrom: { canonicalId: 'barbell-bench', name: 'Bench Press' },
          editOrigin: 'justToday',
          plannedTargets: { targetSets: 3, targetReps: 8, targetWeightKg: 60, orderIndex: 0 },
          sets: [
            { done: true, weightKg: 25, reps: 8 },
            { done: true, weightKg: 25, reps: 8 },
            { done: true, weightKg: 25, reps: 8 },
          ],
        },
        {
          name: 'Lateral Raise',
          orderIndex: 1,
          skipped: true,
          plannedTargets: { targetSets: 3, targetReps: 12, targetWeightKg: 10, orderIndex: 1 },
          sets: [],
        },
      ],
    },
  ];
  const out = computeBehavioralGaps(sessions);
  assert.equal(out.hasData, true);
  assert.equal(out.plannedSessionsCount, 1);
  assert.equal(out.plannedSetsTotal, 3);
  assert.equal(out.completedSetsTotal, 3);
  assert.equal(out.setCompletionPct, 100);
  assert.equal(out.topSwaps[0].count, 1);
  assert.equal(out.topShifts[0].later, 1);
  assert.equal(out.topSkipped[0].name, 'Lateral Raise');
  // Zero-guilt wording check
  const joined = out.insights.join(' ').toLowerCase();
  assert.equal(/\b(failed|missed)\b/.test(joined), false);
});

test('detectReturnToBaseline detects gaps >=10d, scales ramp note, and gates personalization at >=2 prior breaks', () => {
  const s1 = { id: 1, status: 'completed', localDate: '2026-10-01', timestamp: 1 };
  const s2 = { id: 2, status: 'completed', localDate: '2026-10-15', timestamp: 2 }; // 14d gap (break 1)
  const s3 = { id: 3, status: 'completed', localDate: '2026-10-30', timestamp: 3 }; // 15d gap (break 2)
  const s4 = { id: 4, status: 'completed', localDate: '2026-11-04', timestamp: 4 }; // 5d gap (not a break)
  const s5 = { id: 5, status: 'completed', localDate: '2026-12-20', timestamp: 5, breakReason: 'travel' }; // 46d gap

  assert.equal(detectReturnToBaseline(s4, [s1, s2, s3, s4]), null);

  const firstBreak = detectReturnToBaseline(s2, [s1, s2]);
  assert.equal(firstBreak.isComeback, true);
  assert.equal(firstBreak.gapDays, 14);
  assert.equal(firstBreak.isPersonalized, false);
  assert.match(firstBreak.rampNote, /85–90%/);

  const thirdBreak = detectReturnToBaseline(s5, [s1, s2, s3, s4, s5]);
  assert.equal(thirdBreak.isComeback, true);
  assert.equal(thirdBreak.gapDays, 46);
  assert.equal(thirdBreak.breakReason, 'travel');
  assert.equal(thirdBreak.isPersonalized, true);
  assert.match(thirdBreak.rampNote, /65–70%/);

  // Planned deload sessions count as training days and must not trigger a false break
  const withDeload = [
    { id: 1, status: 'completed', localDate: '2026-12-01', timestamp: 1 },
    { id: 2, status: 'deload', localDate: '2026-12-06', timestamp: 2 },
    { id: 3, status: 'completed', localDate: '2026-12-12', timestamp: 3 },
  ];
  assert.equal(detectReturnToBaseline(withDeload[2], withDeload), null);
});

test('buildSessionComparison protects lower numbers after a >=10d break from false declines', () => {
  const prev = {
    id: 1,
    localDate: '2026-11-01',
    timestamp: 1000,
    dayId: 'day-1',
    dayTitle: 'Upper A',
    modality: 'weightlifting',
    status: 'completed',
    items: [
      {
        canonicalId: 'bench',
        name: 'Bench Press',
        itemModality: 'weightlifting',
        sets: [{ done: true, weightKg: 100, reps: 5 }],
        est1RMKg: 116.7,
        topWeightKg: 100,
        volumeKg: 500,
        totalReps: 5,
      },
    ],
  };
  const comeback = {
    id: 2,
    localDate: '2026-11-20',
    timestamp: 2000,
    dayId: 'day-1',
    dayTitle: 'Upper A',
    modality: 'weightlifting',
    status: 'completed',
    items: [
      {
        canonicalId: 'bench',
        name: 'Bench Press',
        itemModality: 'weightlifting',
        sets: [{ done: true, weightKg: 85, reps: 5 }],
        est1RMKg: 99.2,
        topWeightKg: 85,
        volumeKg: 425,
        totalReps: 5,
      },
    ],
  };

  const cmp = buildSessionComparison(comeback, [prev, comeback], 'kg', 'km');
  assert.equal(cmp.rows[0].isDeclined, false);
  assert.equal(cmp.rows[0].pctDelta, null);
  assert.equal(cmp.rows[0].deltaText, 'Not compared: return from break');
  assert.match(cmp.overallProgress.smartNextTarget, /after 19 days/i);
  assert.match(summarizeCompareExceptions(cmp.rows), /return from break/i);
});

test('buildAthleticResume outputs clean Markdown and distinguishes tracked vs missing fields', () => {
  const sessions = [
    {
      id: 1,
      status: 'completed',
      localDate: '2026-12-20',
      modality: 'weightlifting',
      sRpeLoad: 420,
      items: [
        {
          canonicalId: 'squat',
          name: 'Barbell Squat',
          itemModality: 'weightlifting',
          sets: [{ done: true, weightKg: 100, reps: 5 }],
          topWeightKg: 100,
          est1RMKg: 116.7,
          volumeKg: 500,
          setTag: 'Sore / Pain',
        },
      ],
    },
  ];
  const out = buildAthleticResume({
    allSessions: sessions,
    allPrograms: [{ name: 'Hybrid 4-Day', version: 2, isActive: 1 }],
    athleteProfile: { name: 'Alex', bodyweightKg: 75 },
    weightUnit: 'kg',
    distUnit: 'km',
    now: new Date(2026, 11, 26),
  });
  assert.equal(out.sessionCount, 1);
  assert.match(out.filename, /^athix-athletic-resume-2026-12-26\.md$/);
  assert.match(out.text, /# Athletic Resume/);
  assert.match(out.text, /Athlete: Alex/);
  assert.match(out.text, /Hybrid 4-Day \(v2\)/);
  assert.match(out.text, /Sore \/ Pain/);
  assert.equal(out.trackedFields.includes('Session effort (sRPE)'), true);
  assert.equal(out.missingFields.includes('Per-set rest timestamps'), true);
});
