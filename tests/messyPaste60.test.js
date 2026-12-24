import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkoutPlan } from '../src/lib/workoutParser.js';

const CASES = [
  // Slang & abbreviations
  { line: 'bp 4x8 60kg', name: 'Barbell Bench Press - Medium Grip', sets: 4, reps: 8, kg: 60 },
  { line: 'ohp 3x10 30', name: 'Standing Military Press', sets: 3, reps: 10, kg: 30, uncertain: true },
  { line: 'rdl 3 x 8-10 @ 80', name: 'Romanian Deadlift', sets: 3, reps: 8, repsMax: 10, kg: 80, uncertain: true },
  { line: 'incline db press 3x12 22.5kg each', name: 'Incline Dumbbell Press', sets: 3, reps: 12, kg: 22.5, perSide: true },
  { line: 'dl 3x5 @ 140kg', name: 'Barbell Deadlift', sets: 3, reps: 5, kg: 140 },
  { line: 'lat pd 4x10 55kg', name: 'Wide-Grip Lat Pulldown', sets: 4, reps: 10, kg: 55 },
  { line: 'tri pd 3x12 25kg', name: 'Triceps Pushdown', sets: 3, reps: 12, kg: 25 },
  { line: 'db curl 3x12 12.5kg', name: 'Dumbbell Bicep Curl', sets: 3, reps: 12, kg: 12.5 },
  { line: 'ez curl 3x10 30kg', name: 'EZ-Bar Curl', sets: 3, reps: 10, kg: 30 },
  { line: 'cgbp 3x8 65kg', name: 'Close-Grip Barbell Bench Press', sets: 3, reps: 8, kg: 65 },
  { line: 'bb row 4x8 70kg', name: 'Bent Over Barbell Row', sets: 4, reps: 8, kg: 70 },
  { line: 'leg ext 3x15 45kg', name: 'Leg Extensions', sets: 3, reps: 15, kg: 45 },
  { line: 'leg curl 3x12 40kg', name: 'Lying Leg Curls', sets: 3, reps: 12, kg: 40 },
  { line: 'face pull 4x15 20kg', name: 'Face Pull', sets: 4, reps: 15, kg: 20 },
  { line: 'pec deck 3x12 50kg', name: 'Butterfly', sets: 3, reps: 12, kg: 50 },
  { line: 'hip thrust 4x10 100kg', name: 'Barbell Hip Thrust', sets: 4, reps: 10, kg: 100 },
  { line: 'calf raise 4x15 60kg', name: 'Standing Calf Raises', sets: 4, reps: 15, kg: 60 },
  { line: 'front squat 3x6 80kg', name: 'Front Barbell Squat', sets: 3, reps: 6, kg: 80 },
  { line: 'lat raise 4x15 10kg', name: 'Side Lateral Raise', sets: 4, reps: 15, kg: 10 },
  { line: 'hammer curl 3x12 15kg', name: 'Hammer Curls', sets: 3, reps: 12, kg: 15 },

  // Hinglish & conversational gym phrasing
  { line: 'aaj bench press 4x8 70kg', name: 'Barbell Bench Press - Medium Grip', sets: 4, reps: 8, kg: 70 },
  { line: 'squat maara 3x5 @ 100kg', name: 'Barbell Squat', sets: 3, reps: 5, kg: 100 },
  { line: 'dumble curl 3x12 12.5kg each', name: 'Dumbbell Bicep Curl', sets: 3, reps: 12, kg: 12.5, perSide: true },
  { line: 'deadlift 3x5 120 kilo', name: 'Barbell Deadlift', sets: 3, reps: 5, kg: 120 },
  { line: '3 set bench press 80kg 8 rep', name: 'Barbell Bench Press - Medium Grip', sets: 3, reps: 8, kg: 80 },
  { line: 'kal 5k run kiya 27:15', modality: 'running', distKm: 5, durSec: 27 * 60 + 15 },
  { line: 'subah 3km jog 18 min', modality: 'running', distKm: 3, durMin: 18 },
  { line: 'chest press 4 sets of 8-10 @ 65kg', name: 'Cable Chest Press', sets: 4, reps: 8, repsMax: 10, kg: 65 },
  { line: 'shoulder press 3x10 20kg each hand', name: 'Standing Military Press', sets: 3, reps: 10, kg: 20, perSide: true },
  { line: 'pullups 4x8', name: 'Pullups', sets: 4, reps: 8 },

  // kg / lbs / rep ranges
  { line: 'bench press 4x6 @ 135 lbs', name: 'Barbell Bench Press - Medium Grip', sets: 4, reps: 6, kg: 61.2 },
  { line: 'squat 5x5 225lb', name: 'Barbell Squat', sets: 5, reps: 5, kg: 102.1 },
  { line: 'deadlift 1x5 315 pounds', name: 'Barbell Deadlift', sets: 1, reps: 5, kg: 142.9 },
  { line: 'incline db 3x8-12 50 lbs each', name: 'Incline Dumbbell Press', sets: 3, reps: 8, repsMax: 12, kg: 22.7, perSide: true },
  { line: 'lat pulldown 3 x 10-15 @ 110 lbs', name: 'Wide-Grip Lat Pulldown', sets: 3, reps: 10, repsMax: 15, kg: 49.9 },
  { line: 'barbell row 4x6-8 75kg', name: 'Bent Over Barbell Row', sets: 4, reps: 6, repsMax: 8, kg: 75 },
  { line: 'leg press 3x12-15 160kg', name: 'Leg Press', sets: 3, reps: 12, repsMax: 15, kg: 160 },
  { line: 'ohp 4x5-8 50kg', name: 'Standing Military Press', sets: 4, reps: 5, repsMax: 8, kg: 50 },
  { line: 'dips 3x max', name: 'Dips - Chest Version', sets: 3, reps: 'max' },
  { line: 'pushups 3x20', name: 'Pushups', sets: 3, reps: 20 },

  // Running & cardio times/distances/paces
  { line: '5k run 28:30', modality: 'running', distKm: 5, durSec: 28 * 60 + 30, durInput: '28:30' },
  { line: '10k tempo run 48:10', modality: 'running', distKm: 10, durSec: 48 * 60 + 10, durInput: '48:10' },
  { line: '3.2km easy run 18 min', modality: 'running', distKm: 3.2, durMin: 18 },
  { line: '5 mi run 42:00', modality: 'running', distKm: 8.05, durSec: 42 * 60, durInput: '42:00' },
  { line: '4x400m intervals', modality: 'running', distKm: 1.6 },
  { line: '6x800m track', modality: 'running', distKm: 4.8 },
  { line: '1.5 mile run 11:30', modality: 'running', distKm: 2.41, durSec: 11 * 60 + 30, durInput: '11:30' },
  { line: '30min zone 2 run', modality: 'running', durMin: 30 },
  { line: 'tempo run 5km @ 4:45/km', modality: 'running', distKm: 5, pace: '4:45' },
  { line: 'easy jog 4k 24:00', modality: 'running', distKm: 4, durSec: 24 * 60, durInput: '24:00' },

  // Typos
  { line: 'benc press 3x8 60kg', name: 'Barbell Bench Press - Medium Grip', sets: 3, reps: 8, kg: 60 },
  { line: 'sqaut 4x6 100kg', name: 'Barbell Squat', sets: 4, reps: 6, kg: 100 },
  { line: 'deadlft 3x5 120kg', name: 'Barbell Deadlift', sets: 3, reps: 5, kg: 120 },
  { line: 'incline dumbell press 3x10 20kg each', name: 'Incline Dumbbell Press', sets: 3, reps: 10, kg: 20, perSide: true },
  { line: 'lat pulldwn 3x12 55kg', name: 'Wide-Grip Lat Pulldown', sets: 3, reps: 12, kg: 55 },
  { line: 'overhead pres 3x8 45kg', name: 'Standing Military Press', sets: 3, reps: 8, kg: 45 },
  { line: 'romanian deadlft 3x10 70kg', name: 'Romanian Deadlift', sets: 3, reps: 10, kg: 70 },
  { line: 'barbel row 4x8 65kg', name: 'Bent Over Barbell Row', sets: 4, reps: 8, kg: 65 },
  { line: 'tricep pushdwn 3x12 25kg', name: 'Triceps Pushdown', sets: 3, reps: 12, kg: 25 },
  { line: 'leg extenson 3x15 40kg', name: 'Leg Extensions', sets: 3, reps: 15, kg: 40 },

  // Uncertain lines flagged for user review
  { line: 'morning run', modality: 'running', uncertain: true },
  { line: 'mystery machine 3x10', sets: 3, reps: 10, uncertain: true },
];

test(`parses ${CASES.length} messy lifting and running lines accurately`, () => {
  assert.ok(CASES.length >= 60);
  for (const tc of CASES) {
    const parsed = parseWorkoutPlan(tc.line, { defaultUnit: 'kg' });
    assert.equal(parsed.days.length, 1, `Expected 1 day for "${tc.line}"`);
    const item = parsed.days[0].items[0];
    assert.ok(item, `Expected item for "${tc.line}"`);

    if (tc.name) assert.equal(item.name, tc.name, `Name mismatch for "${tc.line}"`);
    if (tc.modality) assert.equal(item.itemModality, tc.modality, `Modality mismatch for "${tc.line}"`);
    if (tc.sets != null) assert.equal(item.targetSets, tc.sets, `Sets mismatch for "${tc.line}"`);
    if (tc.reps != null) assert.equal(item.targetReps, tc.reps, `Reps mismatch for "${tc.line}"`);
    if (tc.repsMax != null) assert.equal(item.targetRepsMax, tc.repsMax, `RepsMax mismatch for "${tc.line}"`);
    if (tc.kg != null) assert.ok(Math.abs((item.targetWeightKg || 0) - tc.kg) <= 0.15, `Weight mismatch for "${tc.line}": got ${item.targetWeightKg}`);
    if (tc.perSide) assert.equal(item.isPerSide, true, `PerSide mismatch for "${tc.line}"`);
    if (tc.distKm != null) assert.ok(Math.abs((item.targetDistanceKm || 0) - tc.distKm) <= 0.05, `Dist mismatch for "${tc.line}": got ${item.targetDistanceKm}`);
    if (tc.durSec != null) assert.equal(item.targetDurationSec, tc.durSec, `DurSec mismatch for "${tc.line}"`);
    if (tc.durMin != null) assert.equal(item.targetDurationMin, tc.durMin, `DurMin mismatch for "${tc.line}"`);
    if (tc.durInput != null) assert.equal(item.targetDurationInput, tc.durInput, `DurInput mismatch for "${tc.line}"`);
    if (tc.pace != null) assert.equal(item.targetPace, tc.pace, `Pace mismatch for "${tc.line}"`);
    if (tc.uncertain) assert.ok(item.ambiguousReason, `Expected ambiguousReason for "${tc.line}"`);
  }
});

test('parses 5-day split with markdown bold, split set lines, and ChatGPT gibberish into 5 separate days', () => {
  const fiveDay = `Here is your 5-day split:
**Day 1: Chest & Triceps**
Bench Press
4x8 @ 80kg
Cable Fly 3x12 15kg
Rest 90s between sets

Mon - Back & Biceps
Lat Pulldown 4x10 55kg
Seated Cable Row 3x12 50kg
Focus on progressive overload

**Day 3: Legs**
Barbell Squat 4x6 100kg
Hack Squat 3x10 120kg

Thu: Shoulders & Arms
Overhead Press 4x8 45kg
Cable Lateral Raise 4x15 10kg

**Day 5: Conditioning**
5k run 28:30`;
  const parsed = parseWorkoutPlan(fiveDay, { defaultUnit: 'kg' });
  assert.equal(parsed.days.length, 5);
  assert.equal(parsed.days[0].items[0].name, 'Barbell Bench Press - Medium Grip');
  assert.equal(parsed.days[0].items[0].targetSets, 4);
  assert.equal(parsed.days[0].items[0].targetReps, 8);
  assert.equal(parsed.days[0].items[0].targetWeightKg, 80);
  assert.equal(parsed.days[1].items[1].name, 'Seated Cable Row');
  assert.equal(parsed.days[2].items[1].name, 'Hack Squat');
  assert.equal(parsed.days[3].items[1].name, 'Cable Lateral Raise');
  assert.equal(parsed.days[4].items[0].targetDurationSec, 1710);
});

test('recognizes Pec Dec Fly in Exercise DB, unifies lifting modality, filters gibberish, and splits blank-line 5-day plans', () => {
  const plan = `Bench Press 3x10
Incline DB Press 3x10
Pec Dec Fly 3x10
asdfghjkl

Pullups 3x10
Seated Row 3x10

Squat 4x6
Leg Press 3x12

OHP 4x8
Lateral Raise 4x15

Deadlift 3x5
Hammer Curl 3x12`;
  const parsed = parseWorkoutPlan(plan, { defaultUnit: 'kg' });
  assert.equal(parsed.days.length, 5);
  const pecDec = parsed.days[0].items.find((it) => it.name === 'Pec Deck Fly');
  assert.ok(pecDec, 'Pec Dec Fly should resolve to Pec Deck Fly in DB');
  assert.equal(pecDec.ambiguousReason, null);
  assert.equal(pecDec.itemModality, 'weightlifting');
  assert.ok(!parsed.days[0].items.some((it) => /asdf/i.test(it.name)), 'Gibberish should be ignored');
});

test('never turns standalone exercises like Close grip or Bicep curl into fake Day headers, and supports multi-sport plans', () => {
  const plan = `Day 1: Arms & Chest
Bench Press
4x8 @ 70kg
Close grip
3x10
Bicep curl
3x12

Day 2: Boxing & Running
Shadowboxing 4 rounds 3 min
Heavy bag 6 rounds 3 min
Tempo run 30 min`;
  const parsed = parseWorkoutPlan(plan, { defaultUnit: 'kg' });
  assert.equal(parsed.days.length, 2, 'Should have exactly 2 days, not turn Close grip into a day');
  assert.equal(parsed.days[0].items.length, 3);
  assert.equal(parsed.days[0].items[1].name, 'Close-Grip Barbell Bench Press');
  assert.equal(parsed.days[0].items[1].ambiguousReason, null);
  assert.equal(parsed.days[0].items[2].name, 'Dumbbell Bicep Curl');
  assert.equal(parsed.days[0].items[2].ambiguousReason, null);
  assert.equal(parsed.days[1].items.length, 3);
  assert.equal(parsed.days[1].items[0].itemModality, 'boxing');
  assert.equal(parsed.days[1].items[2].itemModality, 'running');
});

test('parses real 5-day weekday/slash plan with Rest/Off day, shorthand sets (2x, 3x), RDL, Pec dec, and Hinglish notes', () => {
  const realPlan = `Monday / Pull
• Pull up - 1 set max
• Biceps curl - 2x max weight
• Preacher curl - 2x
• Hammer curl - 2x
• Wide grip row - 3x
• Front pull down - 3x
• Close grip - 3x
• Shrugs - 3x
• Crunches - weight increase kriyega
Tuesday / Leg Day
• Air bike - 10 min
• Squat / leg press - 3x
• Leg curl - 2x
• Leg extension - 3x
• RDL - 3x
• Calf raise - 3x
Wednesday / PUSH DAY
• Push ups - 1 set
• Flat bench - 3x
• SHOULDER press - 2x
• Incline bench press - 2x
• Lateral raise - 3x
• Pec dec - 3x
• Overhead Extension - 3x
• Triceps - 2x
• Leg raises - update Progression
THURSDAY / Off
Friday / Posterior Day
• Pull ups - 1x
• Wide grip - 3x
• Front pull down - 2x
• Close grip row - 2x
• Biceps curl - 2x
• Preacher - 2x
• Forearm - 2x
• RDL - 3 sets
• Leg curl - 3 sets
• Calf - 2x
Saturday / Anterior Day
• Shoulder press - 3x
• Incline bench - 2x
• Lateral raise - 3x
• Pec dec - 2x
• Vertical chest press - 2x
• Triceps push down - 2x
• Overhead - 2x
• Leg extension - 3x
• Leg press - 3x`;
  const parsed = parseWorkoutPlan(realPlan, { defaultUnit: 'kg' });
  assert.equal(parsed.days.length, 5);
  assert.equal(parsed.days[0].title, 'Monday / Pull');
  assert.equal(parsed.days[0].modality, 'weightlifting');
  assert.equal(parsed.days[0].items.length, 9);
  assert.equal(parsed.days[1].title, 'Tuesday / Leg Day');
  assert.equal(parsed.days[1].items[0].itemModality, 'cardio');
  assert.equal(parsed.days[1].items[4].name, 'Romanian Deadlift');
  assert.equal(parsed.days[1].items[4].targetSets, 3);
  assert.equal(parsed.days[2].title, 'Wednesday / PUSH DAY');
  assert.equal(parsed.days[2].items[5].name, 'Pec Deck Fly');
  assert.equal(parsed.days[3].title, 'Friday / Posterior Day');
  assert.equal(parsed.days[4].title, 'Saturday / Anterior Day');
  assert.equal(parsed.skippedLines.length, 0);
});
