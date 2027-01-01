import Fuse from 'fuse.js';
import rawExercises from '../data/exercises.js';

/**
 * Common gym, CrossFit, boxing, running, and cardio aliases
 * mapped to canonical names so history never fragments across programs.
 */
const ALIAS_MAP = {
  bp: 'Barbell Bench Press - Medium Grip',
  bench: 'Barbell Bench Press - Medium Grip',
  'bench press': 'Barbell Bench Press - Medium Grip',
  'bb bench': 'Barbell Bench Press - Medium Grip',
  'flat bench': 'Barbell Bench Press - Medium Grip',
  'incline bench': 'Barbell Incline Bench Press - Medium Grip',
  'incline bench press': 'Barbell Incline Bench Press - Medium Grip',
  'vertical chest press': 'Machine Chest Press',
  'incline db': 'Incline Dumbbell Press',
  'incline db press': 'Incline Dumbbell Press',
  'inc db bp': 'Incline Dumbbell Press',
  'incline db bp': 'Incline Dumbbell Press',
  'incline bp': 'Incline Dumbbell Press',
  'cgbp': 'Close-Grip Barbell Bench Press',
  'close grip bench press': 'Close-Grip Barbell Bench Press',
  'close-grip bench press': 'Close-Grip Barbell Bench Press',
  'close grip bench': 'Close-Grip Barbell Bench Press',
  'close grip': 'Close-Grip Barbell Bench Press',
  squat: 'Barbell Squat',
  'back squat': 'Barbell Squat',
  'front squat': 'Front Barbell Squat',
  dl: 'Barbell Deadlift',
  deadlift: 'Barbell Deadlift',
  rdl: 'Romanian Deadlift',
  sldl: 'Stiff-Legged Barbell Deadlift',
  'romanian deadlift': 'Romanian Deadlift',
  ohp: 'Standing Military Press',
  'overhead press': 'Standing Military Press',
  'shoulder press': 'Standing Military Press',
  row: 'Bent Over Barbell Row',
  'barbell row': 'Bent Over Barbell Row',
  'bb row': 'Bent Over Barbell Row',
  'lat pulldown': 'Wide-Grip Lat Pulldown',
  'lat pulldowns': 'Wide-Grip Lat Pulldown',
  'lat pd': 'Wide-Grip Lat Pulldown',
  'front pull down': 'Wide-Grip Lat Pulldown',
  'front pulldown': 'Wide-Grip Lat Pulldown',
  'wide grip': 'Wide-Grip Lat Pulldown',
  'wide grip row': 'Seated Cable Row',
  'close grip row': 'Seated Cable Row',
  pulldown: 'Wide-Grip Lat Pulldown',
  'tri pd': 'Triceps Pushdown',
  'tricep pd': 'Triceps Pushdown',
  'tricep pushdown': 'Triceps Pushdown',
  'triceps pushdown': 'Triceps Pushdown',
  'triceps push down': 'Triceps Pushdown',
  triceps: 'Triceps Pushdown',
  'overhead extension': 'Dumbbell One-Arm Triceps Extension',
  overhead: 'Dumbbell One-Arm Triceps Extension',
  'pull up': 'Pullups',
  pullup: 'Pullups',
  pullups: 'Pullups',
  'pull-up': 'Pullups',
  'pull-ups': 'Pullups',
  chinup: 'Chin-Up',
  chinups: 'Chin-Up',
  chins: 'Chin-Up',
  pushup: 'Pushups',
  pushups: 'Pushups',
  'push-up': 'Pushups',
  'push-ups': 'Pushups',
  dip: 'Dips - Chest Version',
  dips: 'Dips - Chest Version',
  'weighted dips': 'Weighted Dips',
  'weighted dip': 'Weighted Dips',
  'front lever': 'Front Lever Hold',
  'front lever hold': 'Front Lever Hold',
  'db curl': 'Dumbbell Bicep Curl',
  'dumbbell curl': 'Dumbbell Bicep Curl',
  'bicep curl': 'Dumbbell Bicep Curl',
  'bicep curls': 'Dumbbell Bicep Curl',
  'biceps curl': 'Dumbbell Bicep Curl',
  'biceps curls': 'Dumbbell Bicep Curl',
  'barbell bicep curl': 'Barbell Curl',
  'hammer curl': 'Hammer Curls',
  'hammer curls': 'Hammer Curls',
  'ez curl': 'EZ-Bar Curl',
  'ez bar curl': 'EZ-Bar Curl',
  'lateral raise': 'Side Lateral Raise',
  'lateral raises': 'Side Lateral Raise',
  'lat raise': 'Side Lateral Raise',
  'lat raises': 'Side Lateral Raise',
  'face pull': 'Face Pull',
  'face pulls': 'Face Pull',
  'leg press': 'Leg Press',
  'leg ext': 'Leg Extensions',
  'leg extension': 'Leg Extensions',
  'leg curl': 'Lying Leg Curls',
  'calf raise': 'Standing Calf Raises',
  'calf raises': 'Standing Calf Raises',
  calf: 'Standing Calf Raises',
  forearm: 'Palms-Down Wrist Curl Over A Bench',
  forearms: 'Palms-Down Wrist Curl Over A Bench',
  preacher: 'Preacher Curl',
  'leg raises': 'Hanging Leg Raise',
  'squat leg press': 'Barbell Squat',
  'pec deck': 'Butterfly',
  'pec deck fly': 'Pec Deck Fly',
  'pec dec': 'Pec Deck Fly',
  'pec dec fly': 'Pec Deck Fly',
  'pec fly': 'Pec Deck Fly',
  'machine fly': 'Pec Deck Fly',
  'chest fly': 'Dumbbell Flyes',
  'db fly': 'Dumbbell Flyes',
  'dumbbell fly': 'Dumbbell Flyes',
  'incline db fly': 'Incline Dumbbell Flyes',
  'cable fly': 'Cable Chest Fly',
  'cable chest fly': 'Cable Chest Fly',
  'cable crossover': 'Cable Chest Fly',
  'machine chest press': 'Machine Chest Press',
  'seated chest press': 'Machine Chest Press',
  'arnold press': 'Arnold Dumbbell Press',
  'front raise': 'Front Dumbbell Raise',
  'front raises': 'Front Dumbbell Raise',
  'db row': 'One-Arm Dumbbell Row',
  'dumbbell row': 'One-Arm Dumbbell Row',
  'single arm db row': 'One-Arm Dumbbell Row',
  'single arm dumbbell row': 'One-Arm Dumbbell Row',
  'seated row': 'Seated Cable Row',
  'seated cable row': 'Seated Cable Row',
  'cable row': 'Seated Cable Row',
  'close grip lat pulldown': 'Close-Grip Front Lat Pulldown',
  'straight arm pulldown': 'Straight-Arm Pulldown',
  'chest supported row': 'Chest Supported Row',
  't bar row': 'T-Bar Row',
  't-bar row': 'T-Bar Row',
  'rope pushdown': 'Tricep Rope Pushdown',
  'tricep rope pushdown': 'Tricep Rope Pushdown',
  'triceps rope pushdown': 'Tricep Rope Pushdown',
  'overhead tricep extension': 'Dumbbell One-Arm Triceps Extension',
  'tricep extension': 'Dumbbell One-Arm Triceps Extension',
  'barbell curl': 'Barbell Curl',
  'bb curl': 'Barbell Curl',
  'incline db curl': 'Incline Dumbbell Curl',
  'incline dumbbell curl': 'Incline Dumbbell Curl',
  'concentration curl': 'Concentration Curls',
  'cable curl': 'Cable Hammer Curls - Rope Attachment',
  'seated leg curl': 'Seated Leg Curl',
  'lying leg curl': 'Lying Leg Curls',
  'hamstring curl': 'Lying Leg Curls',
  'standing calf raise': 'Standing Calf Raises',
  'seated calf raise': 'Seated Calf Raise',
  'shrugs': 'Dumbbell Shrugs',
  'db shrugs': 'Dumbbell Shrugs',
  'barbell shrugs': 'Barbell Shrug',
  'hack squat': 'Hack Squat',
  'bulgarian split squat': 'Bulgarian Split Squat',
  'bss': 'Bulgarian Split Squat',
  'goblet squat': 'Goblet Squat',
  'walking lunges': 'Dumbbell Lunges',
  'lunges': 'Dumbbell Lunges',
  'skullcrusher': 'Skullcrusher',
  'skullcrushers': 'Skullcrusher',
  'skull crusher': 'Skullcrusher',
  'preacher curl': 'Preacher Curl',
  'cable lateral raise': 'Cable Lateral Raise',
  'cable crunch': 'Cable Crunch',
  'hanging leg raise': 'Hanging Leg Raise',
  'leg raise': 'Hanging Leg Raise',
  'ab crunch': 'Crunches',
  'crunch': 'Crunches',
  'crunches': 'Crunches',
  'russian twist': 'Russian Twist',
  'machine shoulder press': 'Machine Shoulder Press',
  'smith squat': 'Smith Machine Squat',
  'smith bench': 'Smith Machine Bench Press',
  'reverse pec deck': 'Reverse Pec Deck',
  'reverse pec dec': 'Reverse Pec Deck',
  'rear delt fly': 'Reverse Pec Deck',
  'hip thrust': 'Barbell Hip Thrust',
  'kettlebell swing': 'Kettlebell Swings',
  'kb swing': 'Kettlebell Swings',
  'box jump': 'Box Jumps',
  'wall ball': 'Wall Balls',
  'burpee': 'Burpees',
  fran: 'Fran (21-15-9 Thrusters & Pull-ups)',
  cindy: 'Cindy (20m AMRAP)',
  murph: 'Murph',
  thruster: 'Thrusters',
  thrusters: 'Thrusters',
  'double under': 'Double Unders',
  'double unders': 'Double Unders',
  'toes to bar': 'Toes to Bar',
  'power clean': 'Power Clean',
  'clean and jerk': 'Clean and Jerk',
  sparring: 'Technical Sparring',
  'speed bag': 'Speed Bag',
  'jump rope': 'Jump Rope / Skipping',
  skipping: 'Jump Rope / Skipping',
  'hill sprints': 'Hill Sprints',
  'tempo run': 'Tempo Run',
  'easy run': 'Easy / Zone 2 Run',
  'long run': 'Long Run',
  plank: 'Plank',
  'treadmill walk': 'Treadmill Walk / Incline Walk',
  'incline walk': 'Treadmill Walk / Incline Walk',
  'incline treadmill walk': 'Treadmill Walk / Incline Walk',
  'stairmaster': 'Stairmaster',
  'stair climber': 'Stairmaster',
  'stationary bike': 'Stationary Bike',
  'elliptical': 'Elliptical',
  'heavy bag': 'Heavy Bag Rounds',
  'heavy bag rounds': 'Heavy Bag Rounds',
  'bag work': 'Heavy Bag Rounds',
  shadowboxing: 'Shadowboxing',
  'shadow boxing': 'Shadowboxing',
  'pad work': 'Pad Work / Mitt Drills',
  'mitt work': 'Pad Work / Mitt Drills',
  'focus mitts': 'Focus Mitts',
  mitts: 'Focus Mitts',
  'double-end bag': 'Double-End Bag',
  'double end bag': 'Double-End Bag',
  'partner drills': 'Partner Drills',
  footwork: 'Footwork Drills',
  'footwork drills': 'Footwork Drills',
  defence: 'Defence Drills',
  defense: 'Defence Drills',
  'defence drills': 'Defence Drills',
  'defense drills': 'Defence Drills',
  'boxing conditioning': 'Boxing Conditioning',
  conditioning: 'Boxing Conditioning',
  'pause squat': 'Pause Squat',
  'spoto press': 'Spoto Press',
  'deficit deadlift': 'Deficit Deadlift',
  'pendlay row': 'Pendlay Row',
  'l-sit': 'L-Sit Hold',
  'lsit': 'L-Sit Hold',
  'pistol squat': 'Pistol Squat',
  'bar muscle-up': 'Bar Muscle-Up',
  'row erg': 'Concept2 Rowing',
};

const userAliases = new Map();

export function setUserAliases(aliasMap = {}) {
  userAliases.clear();
  for (const [k, v] of Object.entries(aliasMap || {})) {
    const key = normalizeExerciseKey(k);
    if (key && v?.canonicalName) {
      userAliases.set(key, v);
    }
  }
}

const EXTRA_MOVEMENTS = [
  { id: 'cf-fran', name: 'Fran (21-15-9 Thrusters & Pull-ups)', category: 'crossfit', equipment: 'barbell' },
  { id: 'cf-cindy', name: 'Cindy (20m AMRAP)', category: 'crossfit', equipment: 'body only' },
  { id: 'cf-murph', name: 'Murph', category: 'crossfit', equipment: 'body only' },
  { id: 'cf-thruster', name: 'Thrusters', category: 'crossfit', equipment: 'barbell' },
  { id: 'cf-wallball', name: 'Wall Balls', category: 'crossfit', equipment: 'medicine ball' },
  { id: 'cf-boxjump', name: 'Box Jumps', category: 'crossfit', equipment: 'other' },
  { id: 'cf-burpee', name: 'Burpees', category: 'crossfit', equipment: 'body only' },
  { id: 'cf-kbswing', name: 'Kettlebell Swings', category: 'crossfit', equipment: 'kettlebells' },
  { id: 'box-heavybag', name: 'Heavy Bag Rounds', category: 'boxing', equipment: 'heavy bag' },
  { id: 'box-shadow', name: 'Shadowboxing', category: 'boxing', equipment: 'body only' },
  { id: 'box-pads', name: 'Pad Work / Mitt Drills', category: 'boxing', equipment: 'pads' },
  { id: 'box-sparring', name: 'Technical Sparring', category: 'boxing', equipment: 'gloves' },
  { id: 'box-speedbag', name: 'Speed Bag', category: 'boxing', equipment: 'speed bag' },
  { id: 'box-doubleend', name: 'Double-End Bag', category: 'boxing', equipment: 'double-end bag' },
  { id: 'box-focusmitts', name: 'Focus Mitts', category: 'boxing', equipment: 'focus mitts' },
  { id: 'box-partner', name: 'Partner Drills', category: 'boxing', equipment: 'gloves' },
  { id: 'box-footwork', name: 'Footwork Drills', category: 'boxing', equipment: 'body only' },
  { id: 'box-defence', name: 'Defence Drills', category: 'boxing', equipment: 'body only' },
  { id: 'box-conditioning', name: 'Boxing Conditioning', category: 'boxing', equipment: 'body only' },
  { id: 'box-jumprope', name: 'Jump Rope / Skipping', category: 'boxing', equipment: 'jump rope' },
  { id: 'pl-pause-squat', name: 'Pause Squat', category: 'powerlifting', equipment: 'barbell', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes', 'hamstrings'], force: 'push', mechanic: 'compound' },
  { id: 'pl-spoto-press', name: 'Spoto Press', category: 'powerlifting', equipment: 'barbell', primaryMuscles: ['chest'], secondaryMuscles: ['shoulders', 'triceps'], force: 'push', mechanic: 'compound' },
  { id: 'pl-deficit-dl', name: 'Deficit Deadlift', category: 'powerlifting', equipment: 'barbell', primaryMuscles: ['hamstrings'], secondaryMuscles: ['glutes', 'lower back'], force: 'pull', mechanic: 'compound' },
  { id: 'pl-pendlay-row', name: 'Pendlay Row', category: 'powerlifting', equipment: 'barbell', primaryMuscles: ['middle back'], secondaryMuscles: ['lats', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-lsit', name: 'L-Sit Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['abdominals'], force: 'static', mechanic: 'compound' },
  { id: 'cal-pistol', name: 'Pistol Squat', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes'], force: 'push', mechanic: 'compound', unilateral: true },
  { id: 'cal-bmu', name: 'Bar Muscle-Up', category: 'calisthenics', equipment: 'pull-up bar', primaryMuscles: ['lats'], secondaryMuscles: ['chest', 'triceps', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'cf-sledpush', name: 'Sled Push', category: 'crossfit', equipment: 'sled' },
  { id: 'cf-du', name: 'Double Unders', category: 'crossfit', equipment: 'jump rope' },
  { id: 'cf-t2b', name: 'Toes to Bar', category: 'crossfit', equipment: 'body only' },
  { id: 'run-5k', name: '5K Run', category: 'running', equipment: null },
  { id: 'run-easy', name: 'Easy / Zone 2 Run', category: 'running', equipment: null },
  { id: 'run-tempo', name: 'Tempo Run', category: 'running', equipment: null },
  { id: 'run-long', name: 'Long Run', category: 'running', equipment: null },
  { id: 'run-hills', name: 'Hill Sprints', category: 'running', equipment: null },
  { id: 'run-intervals', name: 'Track Intervals', category: 'running', equipment: null },
  { id: 'erg-row', name: 'Concept2 Rowing', category: 'cardio', equipment: 'rower' },
  { id: 'erg-bike', name: 'Assault / Air Bike', category: 'cardio', equipment: 'bike' },
  { id: 'erg-ski', name: 'SkiErg', category: 'cardio', equipment: 'skierg' },
  { id: 'cardio-swim', name: 'Swimming', category: 'cardio', equipment: null },
  { id: 'cardio-treadmill', name: 'Treadmill Walk / Incline Walk', category: 'cardio', equipment: 'treadmill' },
  { id: 'cardio-stairmaster', name: 'Stairmaster', category: 'cardio', equipment: 'machine' },
  { id: 'gym-pecdeck', name: 'Pec Deck Fly', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['chest'], force: 'push', mechanic: 'isolation' },
  { id: 'gym-chestpress', name: 'Machine Chest Press', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['chest'], secondaryMuscles: ['shoulders', 'triceps'], force: 'push', mechanic: 'compound' },
  { id: 'gym-ropepushdown', name: 'Tricep Rope Pushdown', category: 'weightlifting', equipment: 'cable', primaryMuscles: ['triceps'], force: 'push', mechanic: 'isolation' },
  { id: 'gym-straightarmpd', name: 'Straight-Arm Pulldown', category: 'weightlifting', equipment: 'cable', primaryMuscles: ['lats'], force: 'pull', mechanic: 'isolation' },
  { id: 'gym-cablefly', name: 'Cable Chest Fly', category: 'weightlifting', equipment: 'cable', primaryMuscles: ['chest'], force: 'push', mechanic: 'isolation' },
  { id: 'gym-cablerow', name: 'Seated Cable Row', category: 'weightlifting', equipment: 'cable', primaryMuscles: ['middle back'], secondaryMuscles: ['lats', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'gym-csrow', name: 'Chest Supported Row', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['middle back'], secondaryMuscles: ['lats', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'gym-tbarrow', name: 'T-Bar Row', category: 'weightlifting', equipment: 'barbell', primaryMuscles: ['middle back'], secondaryMuscles: ['lats', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'gym-hacksquat', name: 'Hack Squat', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes', 'hamstrings'], force: 'push', mechanic: 'compound' },
  { id: 'gym-bss', name: 'Bulgarian Split Squat', category: 'weightlifting', equipment: 'dumbbell', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes', 'hamstrings'], force: 'push', mechanic: 'compound', unilateral: true },
  { id: 'gym-skullcrusher', name: 'Skullcrusher', category: 'weightlifting', equipment: 'ez bar', primaryMuscles: ['triceps'], force: 'push', mechanic: 'isolation' },
  { id: 'gym-preachercurl', name: 'Preacher Curl', category: 'weightlifting', equipment: 'ez bar', primaryMuscles: ['biceps'], force: 'pull', mechanic: 'isolation' },
  { id: 'gym-cablelatraise', name: 'Cable Lateral Raise', category: 'weightlifting', equipment: 'cable', primaryMuscles: ['shoulders'], force: 'push', mechanic: 'isolation', unilateral: true },
  { id: 'gym-cablecrunch', name: 'Cable Crunch', category: 'weightlifting', equipment: 'cable', primaryMuscles: ['abdominals'], force: 'pull', mechanic: 'isolation' },
  { id: 'gym-hlr', name: 'Hanging Leg Raise', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['abdominals'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-weighted-dips', name: 'Weighted Dips', category: 'calisthenics', equipment: 'other', primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders'], force: 'push', mechanic: 'compound' },
  { id: 'cal-front-lever', name: 'Front Lever Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['lats'], secondaryMuscles: ['abdominals', 'middle back'], force: 'static', mechanic: 'compound' },
  { id: 'cal-back-lever', name: 'Back Lever Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['chest', 'biceps', 'abdominals'], force: 'static', mechanic: 'compound' },
  { id: 'cal-planche', name: 'Planche Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['chest', 'triceps', 'abdominals'], force: 'static', mechanic: 'compound' },
  { id: 'cal-planche-lean', name: 'Planche Lean', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['chest', 'abdominals'], force: 'static', mechanic: 'compound' },
  { id: 'cal-hspu', name: 'Handstand Push-Up', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['triceps', 'traps'], force: 'push', mechanic: 'compound' },
  { id: 'cal-handstand-hold', name: 'Handstand Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['abdominals', 'triceps'], force: 'static', mechanic: 'compound' },
  { id: 'cal-ring-dip', name: 'Ring Dip', category: 'calisthenics', equipment: 'rings', primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders'], force: 'push', mechanic: 'compound' },
  { id: 'cal-ring-row', name: 'Ring Row', category: 'calisthenics', equipment: 'rings', primaryMuscles: ['middle back'], secondaryMuscles: ['lats', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-ring-mu', name: 'Ring Muscle-Up', category: 'calisthenics', equipment: 'rings', primaryMuscles: ['lats'], secondaryMuscles: ['chest', 'triceps', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-weighted-pullup', name: 'Weighted Pull-Up', category: 'calisthenics', equipment: 'pull-up bar', primaryMuscles: ['lats'], secondaryMuscles: ['biceps', 'middle back'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-lsit-pullup', name: 'L-Sit Pull-Up', category: 'calisthenics', equipment: 'pull-up bar', primaryMuscles: ['lats'], secondaryMuscles: ['abdominals', 'biceps'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-archer-pushup', name: 'Archer Push-Up', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['chest'], secondaryMuscles: ['triceps', 'shoulders'], force: 'push', mechanic: 'compound', unilateral: true },
  { id: 'cal-pseudo-planche-pushup', name: 'Pseudo Planche Push-Up', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['chest', 'triceps'], force: 'push', mechanic: 'compound' },
  { id: 'cal-pike-pushup', name: 'Pike Push-Up', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['shoulders'], secondaryMuscles: ['triceps'], force: 'push', mechanic: 'compound' },
  { id: 'cal-dragon-flag', name: 'Dragon Flag', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['abdominals'], secondaryMuscles: ['lats'], force: 'static', mechanic: 'compound' },
  { id: 'cal-toes-to-bar', name: 'Toes to Bar', category: 'calisthenics', equipment: 'pull-up bar', primaryMuscles: ['abdominals'], secondaryMuscles: ['lats'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-skin-the-cat', name: 'Skin the Cat', category: 'calisthenics', equipment: 'rings', primaryMuscles: ['lats'], secondaryMuscles: ['shoulders', 'abdominals'], force: 'pull', mechanic: 'compound' },
  { id: 'cal-human-flag', name: 'Human Flag Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['abdominals'], secondaryMuscles: ['lats', 'shoulders'], force: 'static', mechanic: 'compound' },
  { id: 'cal-hollow-hold', name: 'Hollow Body Hold', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['abdominals'], force: 'static', mechanic: 'compound' },
  { id: 'cal-dead-hang', name: 'Dead Hang', category: 'calisthenics', equipment: 'pull-up bar', primaryMuscles: ['forearms'], secondaryMuscles: ['lats'], force: 'static', mechanic: 'compound' },
  { id: 'cal-nordic-curl', name: 'Nordic Hamstring Curl', category: 'calisthenics', equipment: 'body only', primaryMuscles: ['hamstrings'], secondaryMuscles: ['glutes'], force: 'pull', mechanic: 'compound' },
  { id: 'gym-machshoulder', name: 'Machine Shoulder Press', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['shoulders'], secondaryMuscles: ['triceps'], force: 'push', mechanic: 'compound' },
  { id: 'gym-smithsquat', name: 'Smith Machine Squat', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['quadriceps'], secondaryMuscles: ['glutes', 'hamstrings'], force: 'push', mechanic: 'compound' },
  { id: 'gym-smithbench', name: 'Smith Machine Bench Press', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['chest'], secondaryMuscles: ['shoulders', 'triceps'], force: 'push', mechanic: 'compound' },
  { id: 'gym-reversepecdeck', name: 'Reverse Pec Deck', category: 'weightlifting', equipment: 'machine', primaryMuscles: ['shoulders'], secondaryMuscles: ['middle back'], force: 'pull', mechanic: 'isolation' },
  { id: 'gym-shrugs', name: 'Dumbbell Shrugs', category: 'weightlifting', equipment: 'dumbbell', primaryMuscles: ['traps'], force: 'pull', mechanic: 'isolation' },
  { id: 'gym-farmerswalk', name: "Farmer's Walk", category: 'weightlifting', equipment: 'dumbbell' },
  { id: 'gym-sledpush', name: 'Sled Push', category: 'cardio', equipment: 'sled' },
  { id: 'cardio-bike', name: 'Stationary Bike', category: 'cardio', equipment: 'bike' },
  { id: 'cardio-elliptical', name: 'Elliptical', category: 'cardio', equipment: 'machine' },
  { id: 'mob-flow', name: 'Full Body Mobility Flow', category: 'mobility', equipment: 'body only' },
];

// Deduplicate by lowercase name giving EXTRA_MOVEMENTS priority so curated tags (e.g. Hanging Leg Raise) win cleanly.
const dedupedMap = new Map();
for (const ex of [...rawExercises, ...EXTRA_MOVEMENTS]) {
  dedupedMap.set(ex.name.toLowerCase(), ex);
}
export const ALL_EXERCISES = Array.from(dedupedMap.values());

const byLowerName = dedupedMap;

const fuse = new Fuse(ALL_EXERCISES, {
  keys: [
    { name: 'name', weight: 0.8 },
    { name: 'primaryMuscles', weight: 0.2 },
  ],
  threshold: 0.42,
  includeScore: true,
});

let customExercisesList = [];
let customByLowerName = new Map();
let customFuse = null;

export function setCustomExercises(list = []) {
  const seen = new Set();
  customExercisesList = (list || [])
    .filter((ex) => ex?.name && !byLowerName.has(ex.name.toLowerCase()))
    .filter((ex) => {
      const k = ex.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  customByLowerName = new Map(customExercisesList.map((ex) => [ex.name.toLowerCase(), ex]));
  customFuse = customExercisesList.length
    ? new Fuse(customExercisesList, {
        keys: ['name'],
        threshold: 0.38,
        includeScore: true,
      })
    : null;
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

const KNOWN_ALIAS_KEYS = Object.keys(ALIAS_MAP);

export function normalizeExerciseKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\b\d{1,2}\s*(?:°|deg(?:rees?)?)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function resolveMovementName(rawName) {
  const cleaned = String(rawName || '').trim();
  if (!cleaned) {
    return { canonicalName: 'Unnamed Movement', canonicalId: 'unnamed', matchedFromDb: false, confidence: 0.4 };
  }

  const lower = cleaned.toLowerCase();
  const normKey = normalizeExerciseKey(cleaned);

  // Check learned user alias mappings first so Athix adapts to the user's vocabulary
  if (userAliases.has(normKey)) {
    const learned = userAliases.get(normKey);
    const dbMatch = byLowerName.get(learned.canonicalName.toLowerCase());
    return {
      canonicalName: dbMatch?.name || learned.canonicalName,
      canonicalId: dbMatch?.id || learned.canonicalId || `custom-${normKey.replace(/\s+/g, '-')}`,
      category: dbMatch?.category || learned.category || null,
      equipment: dbMatch?.equipment || learned.equipment || null,
      matchedFromDb: Boolean(dbMatch),
      confidence: 0.99,
      learned: true,
    };
  }

  const aliasTarget = ALIAS_MAP[lower] || ALIAS_MAP[normKey];
  if (aliasTarget && byLowerName.has(aliasTarget.toLowerCase())) {
    const entry = byLowerName.get(aliasTarget.toLowerCase());
    return {
      canonicalName: entry.name,
      canonicalId: entry.id,
      category: entry.category,
      equipment: entry.equipment,
      matchedFromDb: true,
      confidence: 0.98,
    };
  }

  if (byLowerName.has(lower)) {
    const entry = byLowerName.get(lower);
    return {
      canonicalName: entry.name,
      canonicalId: entry.id,
      category: entry.category,
      equipment: entry.equipment,
      matchedFromDb: true,
      confidence: 1,
    };
  }

  if (customByLowerName.has(lower)) {
    const entry = customByLowerName.get(lower);
    return {
      canonicalName: entry.name,
      canonicalId: entry.id,
      category: entry.category,
      equipment: entry.equipment,
      matchedFromDb: false,
      isCustomSaved: true,
      confidence: 1,
    };
  }

  // Transposed short-name typo recovery (e.g. "bnech press" -> "bench press", "lat puldwn" -> "lat pulldown")
  if (normKey.length >= 5) {
    let bestKey = null;
    let bestDist = Infinity;
    for (const k of KNOWN_ALIAS_KEYS) {
      if (Math.abs(k.length - normKey.length) > 2) continue;
      const d = damerauLevenshtein(normKey, k);
      const maxAllowed = k.length <= 7 ? 1 : 2;
      if (d <= maxAllowed && d < bestDist) {
        bestDist = d;
        bestKey = k;
      }
    }
    if (bestKey) {
      const entry = byLowerName.get(ALIAS_MAP[bestKey].toLowerCase());
      if (entry) {
        return {
          canonicalName: entry.name,
          canonicalId: entry.id,
          category: entry.category,
          equipment: entry.equipment,
          matchedFromDb: true,
          confidence: Number((0.94 - bestDist * 0.06).toFixed(2)),
        };
      }
    }
  }

  const hits = fuse.search(cleaned, { limit: 1 });
  if (hits.length > 0 && hits[0].score <= 0.36) {
    const entry = hits[0].item;
    return {
      canonicalName: entry.name,
      canonicalId: entry.id,
      category: entry.category,
      equipment: entry.equipment,
      matchedFromDb: true,
      confidence: Number((1 - hits[0].score).toFixed(2)),
    };
  }

  const titleCased = cleaned.replace(/\b\w/g, (ch) => ch.toUpperCase());
  return {
    canonicalName: titleCased,
    canonicalId: `custom-${normalizeExerciseKey(cleaned).replace(/\s+/g, '-')}`,
    category: null,
    equipment: null,
    matchedFromDb: false,
    confidence: 0.72,
  };
}

export function getShortExerciseName(name) {
  const s = String(name || '').trim();
  if (!s) return '';
  const map = {
    'Barbell Bench Press - Medium Grip': 'Bench Press',
    'Standing Military Press': 'Overhead Press',
    'Bent Over Barbell Row': 'Barbell Row',
    'Wide-Grip Lat Pulldown': 'Lat Pulldown',
    'Dips - Chest Version': 'Chest Dips',
    'Close-Grip Barbell Bench Press': 'Close-Grip Bench',
    'Side Lateral Raise': 'Lateral Raise',
    'Lying Leg Curls': 'Leg Curl',
    'Standing Calf Raises': 'Calf Raise',
  };
  if (map[s]) return map[s];
  return s
    .replace(/\s*-\s*Medium Grip$/i, '')
    .replace(/^Barbell\s+(Squat|Deadlift|Hip Thrust)$/i, '$1')
    .replace(/^Dumbbell\s+/i, 'DB ');
}

export function getFocusStarterLifts(focuses = []) {
  const f = Array.isArray(focuses) ? focuses : [focuses];
  const picks = [];
  if (f.includes('Boxing / Combat')) {
    picks.push('Heavy Bag Rounds', 'Shadowboxing', 'Pad Work / Mitt Drills', 'Jump Rope / Skipping');
  }
  if (f.includes('Running')) {
    picks.push('5K Run', 'Easy / Zone 2 Run', 'Tempo Run', 'Track Intervals');
  }
  if (f.includes('CrossFit')) {
    picks.push('Thrusters', 'Wall Balls', 'Box Jumps', 'Burpees', 'Kettlebell Swings');
  }
  picks.push(
    'Barbell Bench Press - Medium Grip',
    'Barbell Squat',
    'Barbell Deadlift',
    'Standing Military Press',
    'Bent Over Barbell Row',
    'Pullups',
    'Incline Dumbbell Press',
    'Romanian Deadlift'
  );
  const seen = new Set();
  const out = [];
  for (const name of picks) {
    if (seen.has(name)) continue;
    seen.add(name);
    const resolved = resolveMovementName(name);
    out.push({
      id: resolved.canonicalId,
      name: resolved.canonicalName,
      category: resolved.category,
      equipment: resolved.equipment,
    });
    if (out.length >= 8) break;
  }
  return out;
}

export function getExerciseMeta(name) {
  const lower = String(name || '').trim().toLowerCase();
  if (!lower) return null;
  return byLowerName.get(lower) || customByLowerName.get(lower) || null;
}

export function searchExerciseCatalog(query, limit = 25) {
  if (!query || !query.trim()) {
    return [...customExercisesList, ...ALL_EXERCISES].slice(0, limit);
  }
  const q = query.trim();
  const qLower = q.toLowerCase();
  const wantsMobility = /\b(stretch|stretching|smr|mobility|foam|roll|warmup|warm-up)\b/.test(qLower);
  const aliasMatch = ALIAS_MAP[qLower];
  const aliasItem = aliasMatch ? byLowerName.get(aliasMatch.toLowerCase()) : null;
  const customHits = customFuse ? customFuse.search(q, { limit }).map((r) => r.item) : [];
  const baseHits = fuse.search(q, { limit: limit * 3 }).map((r) => r.item);
  // Prioritize alias canonical match, custom exercises, and exact word matches
  const wordRegex = new RegExp(`\\b${qLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const exactWordHits = ALL_EXERCISES.filter((ex) => wordRegex.test(ex.name)).slice(0, limit);
  const seen = new Set();
  const primary = [];
  const mobility = [];
  for (const item of [...(aliasItem ? [aliasItem] : []), ...customHits, ...exactWordHits, ...baseHits]) {
    const key = item.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const isStretch = !wantsMobility && (item.category === 'stretching' || /\bsmr\b|\bstretch\b/i.test(item.name));
    if (isStretch) mobility.push(item);
    else primary.push(item);
    if (primary.length >= limit) break;
  }
  return [...primary, ...mobility].slice(0, limit);
}

export function getMovementPattern(name = '', category = '') {
  const n = String(name || '').toLowerCase();
  const c = String(category || '').toLowerCase();
  if (c === 'running' || c === 'cardio' || /\b(run|jog|sprint|row|bike|cycling|stair|elliptical|swim|treadmill|walk)\b/.test(n)) {
    return 'cardio';
  }
  if (c === 'boxing' || /\b(box|bag|shadowbox|sparring|pad|mitt|jump rope)\b/.test(n)) return 'boxing';
  if (/\b(incline|bench|chest|fly|pec|push-?up|dip)\b/.test(n)) return 'horizontal_push';
  if (/\b(overhead|military|shoulder|lateral raise|arnold|upright row|front raise)\b/.test(n)) return 'vertical_push';
  if (/\b(pull-?up|chin-?up|pulldown|lat\b)\b/.test(n)) return 'vertical_pull';
  if (/\b(row|face pull|rear delt|shrug)\b/.test(n)) return 'horizontal_pull';
  if (/\b(squat|leg press|leg ext|hack|lunge|split squat|step-?up)\b/.test(n)) return 'squat';
  if (/\b(deadlift|rdl|romanian|hip thrust|glute|leg curl|good morning|kettlebell swing)\b/.test(n)) return 'hinge';
  if (/\b(bicep|curl|hammer|preacher)\b/.test(n)) return 'biceps';
  if (/\b(tricep|skullcrusher|pushdown|overhead ext|close-?grip)\b/.test(n)) return 'triceps';
  if (/\b(plank|crunch|ab|core|sit-?up|leg raise|twist|hollow)\b/.test(n)) return 'core';
  if (/\b(calf|calves)\b/.test(n)) return 'calves';
  return c || 'general';
}

export function getExerciseSubstitutes(exerciseName, limit = 5) {
  const lower = String(exerciseName || '').trim().toLowerCase();
  const sourceEx = byLowerName.get(lower) || customByLowerName.get(lower);
  const targetPattern = getMovementPattern(exerciseName, sourceEx?.category || '');
  const targetMuscles = Array.isArray(sourceEx?.primaryMuscles) ? sourceEx.primaryMuscles : [];
  const familyWords = ['press', 'row', 'squat', 'deadlift', 'curl', 'fly', 'raise', 'pulldown', 'pushdown', 'extension', 'dip', 'lunge'];
  const sourceFamily = familyWords.find((w) => lower.includes(w)) || '';

  const pool = [...customExercisesList, ...ALL_EXERCISES].filter((ex) => {
    if (ex.name.toLowerCase() === lower) return false;
    if (getMovementPattern(ex.name, ex.category) !== targetPattern) return false;
    if (targetMuscles.length > 0 && Array.isArray(ex.primaryMuscles) && ex.primaryMuscles.length > 0) {
      const hasOverlap = ex.primaryMuscles.some((m) => targetMuscles.includes(m));
      if (!hasOverlap) return false;
    }
    return true;
  });

  const scoreCandidate = (ex) => {
    const n = ex.name.toLowerCase();
    let score = 0;
    if (targetMuscles.length > 0 && ex.primaryMuscles?.[0] === targetMuscles[0]) score += 30;
    if (sourceFamily && n.includes(sourceFamily)) score += 25;
    if (/\b(dumbbell|incline|machine|smith|cable|barbell|ez-bar)\b/.test(n)) score += 15;
    if (/\b(band|chains?|board|floor|pin|neck|isometric|reverse-band)\b/.test(n)) score -= 20;
    score += Math.max(0, 10 - ex.name.length / 4);
    return score;
  };

  pool.sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
  return pool.slice(0, limit);
}
