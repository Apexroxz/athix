import nlp from 'compromise';
import { resolveMovementName, normalizeExerciseKey } from './exerciseCatalog.js';
import { parseTimeToSeconds } from './modalities.js';
import { classifyLineRole, classifyModalityML } from './gymClassifier.js';

function normalizeConversationalLine(rawLine) {
  let text = String(rawLine || '').trim();
  if (!text) return '';
  // Normalize common Hinglish / gym typos and unit synonyms before parsing
  text = text
    .replace(/\b(?:kilo|kilos)\b/gi, 'kg')
    .replace(/\bdumble\b/gi, 'dumbbell')
    .replace(/\bdumbell\b/gi, 'dumbbell')
    .replace(/\bsqaut\b/gi, 'squat')
    .replace(/\bbenc\b/gi, 'bench')
    .replace(/\bdeadlft\b/gi, 'deadlift')
    .replace(/\bpulldwn\b/gi, 'pulldown')
    .replace(/\bpushdwn\b/gi, 'pushdown')
    .replace(/\bextenson\b/gi, 'extension')
    .replace(/\bbarbel\b/gi, 'barbell')
    .replace(/\boverhead pres\b/gi, 'overhead press');

  // Only run conversational normalization if line looks like natural prose or Hinglish
  if (/\b(did|sets?|reps?|ran|for|today|yesterday|felt|one|two|three|four|five|six|eight|ten|aaj|kal|subah|shaam|kiya|maara|mara|lagaya|kara)\b/i.test(text)) {
    try {
      text = nlp(text).numbers().toNumber().all().text();
    } catch {
      // keep raw text if nlp fails
    }
    text = text
      .replace(/^(?:i\s+)?(?:did|completed|logged|finished)\s+/i, '')
      .replace(/\b(?:today|yesterday|this morning|tonight|aaj|kal|subah|shaam|kiya|maara|mara|lagaya|kara|felt\s+(?:heavy|easy|good|great|light|tough))\b/gi, ' ')
      .replace(/(\d+)\s+sets?\s+(?:of\s+)?([a-zA-Z0-9\s-]+?)\s+(?:at|@)?\s*(\d+(?:\.\d+)?)\s*(kg|kgs|lb|lbs)?\s+(?:for\s+)?(\d+)\s+reps?/i, '$2 $1x$5 @ $3$4')
      .replace(/(\d+)\s+sets?\s+(?:for|of)\s+(\d+)\s+reps?/i, '$1x$2')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  return text;
}

const MODALITY_PATTERNS = [
  {
    id: 'boxing',
    regex: /\b(heavy\s*bag|shadow\s*box(?:ing)?|sparring|pad\s*work|mitt\s*work|boxing|kickboxing|muay\s*thai|mma|\d+\s*x\s*\d+\s*min\s*rounds?|\d+\s*rounds?\s*(?:x|of)\s*\d+\s*min)\b/i,
    weight: 4,
  },
  {
    id: 'crossfit',
    regex: /\b(amrap|emom|for\s*time|rounds\s*for\s*time|rft|21-15-9|chipper|wod|rx|thrusters?|wall\s*balls?|fran|cindy|murph|grace|helen)\b/i,
    weight: 4,
  },
  {
    id: 'running',
    regex: /\b(run(?:ning)?|jog|tempo\s*run|easy\s*run|long\s*run|fartlek|strides|intervals?|5k|10k|half\s*marathon|\d+\s*x\s*\d+\s*m\b|\/km|\/mi)\b/i,
    weight: 3.5,
  },
  {
    id: 'hiit',
    regex: /\b(hiit|tabata|circuit|\d+\s*s(?:ec)?\s*on\s*[/\\-]\s*\d+\s*s(?:ec)?\s*off|work\s*[/\\:]\s*rest)\b/i,
    weight: 3.5,
  },
  {
    id: 'cardio',
    regex: /\b(rowing|rower|concept2|row\s+\d+\s*(?:m|km|min|cal)|assault\s*bike|air\s*bike|skierg|cycling|spin|swim(?:ming)?|elliptical|jump\s*rope|skipping|zone\s*2|erg|treadmill|incline\s*walk|stairmaster|stair\s*climber|stationary\s*bike|cross\s*trainer|arc\s*trainer|brisk\s*walk)\b/i,
    weight: 3.2,
  },
  {
    id: 'mobility',
    regex: /\b(mobility|stretch(?:ing)?|yoga|vinyasa|hatha|ashtanga|yin|pranayama|sun\s*salutation|pilates|foam\s*roll|thoracic|hip\s*opener|recovery\s*flow|breathwork)\b/i,
    weight: 3,
  },
  {
    id: 'calisthenics',
    regex: /\b(pull-?ups?|chin-?ups?|push-?ups?|dips|muscle-?ups?|handstand|l-sit|pistol\s*squat|plank|bodyweight|\bbw\b)\b/i,
    weight: 2.2,
  },
  {
    id: 'hypertrophy',
    regex: /\b(superset|drop\s*set|tempo\s*\d-\d-\d|myo-?reps|hypertrophy|1[2-5]\s*-\s*20\s*reps|db\s+fly|cable|lateral\s*raise)\b/i,
    weight: 2.2,
  },
  {
    id: 'weightlifting',
    regex: /\b(\d+\s*x\s*(?:\d+|max|amrap|failure)|\d+\s*[x×]\b|\d+(?:\s*\/\s*\d+){1,6}|\d+\s*sets?\s*x\s*\d+|kg|lbs?|%|rpe|1rm|squat|bench|deadlift|rdl|ohp|press|barbell|dumbbell|curl|row|pulldown|pull\s*down|shrugs|pec\s*dec|leg\s*extension|leg\s*curl|calf)\b/i,
    weight: 1.5,
  },
];

export function detectModalityFromText(text, userModalityMemory = {}) {
  const norm = normalizeExerciseKey(text);
  if (norm && userModalityMemory[norm]) {
    return userModalityMemory[norm];
  }
  for (const [phrase, mod] of Object.entries(userModalityMemory || {})) {
    if (phrase.length >= 4 && norm.includes(phrase)) {
      return mod;
    }
  }

  const scores = {};
  for (const rule of MODALITY_PATTERNS) {
    const matches = text.match(new RegExp(rule.regex.source, 'gi'));
    if (matches && matches.length > 0) {
      scores[rule.id] = (scores[rule.id] || 0) + matches.length * rule.weight;
    }
  }

  // If pure bodyweight without CrossFit/boxing/HIIT or external weights / gym lifts, prefer calisthenics
  if (
    scores.calisthenics &&
    !scores.crossfit &&
    !scores.boxing &&
    !scores.hiit &&
    !/\b(kg|lbs?|barbell|dumbbell|curl|row|pulldown|pull\s*down|shrugs|press|extension|rdl|deadlift|squat|pec\s*dec|calf)\b/i.test(text)
  ) {
    scores.calisthenics += 2.5;
  }

  // Blend in the tiny offline ML classifier so unseen/slang gym lines classify accurately
  const mlPred = classifyModalityML(text, userModalityMemory);
  if (mlPred?.label && mlPred.confidence >= 0.45) {
    scores[mlPred.label] = (scores[mlPred.label] || 0) + mlPred.confidence * 3.0;
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const top = ranked.length > 0 ? ranked[0][0] : mlPred?.label || 'weightlifting';
  // Unify gym lifting under 'weightlifting' so plans don't split arbitrarily into Weightlifting vs Hypertrophy
  return top === 'hypertrophy' ? 'weightlifting' : top;
}

function isDayHeader(line) {
  const s = String(line || '').trim();
  if (!s || s.length > 60) return false;
  // Recognize weekday + AM/PM session headers (e.g. "Monday AM - Run", "Tuesday PM: Lifting")
  if (/^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\s+(?:am|pm|morning|evening|afternoon)\b/i.test(s)) {
    return true;
  }
  // Recognize short split/block headers without sets/load/distance numbers
  if (
    !/\d/.test(s) &&
    /^(?:(?:heavy|light|max|dynamic|speed|volume|strength|hypertrophy|skills?|fight|running|cardio|boxing|crossfit|full\s*body|upper|lower|push|pull|legs?|arms?|core|conditioning)\s*(?:&|\/|-|\+|\s)*\s*)+(?:day|week|camp|session|block|lower|upper|push|pull|legs?|run|lifting|boxing|cardio)?$/i.test(s) &&
    !/\b(plank|squat|bench|deadlift|press|curl|row|pulldown|pull-?up|push-?up|dip|fly|lunge|run|jog|sprint|walk|skipping|shadowboxing|sparring|heavy\s*bag|pad\s*work|mitts|muscle\s*up|front\s*lever|l-sit)\b/i.test(s)
  ) {
    return true;
  }
  return classifyLineRole(line).label === 'header';
}

let _ssSeq = 0;
function expandCommaSeparatedExercises(line) {
  // Never split CrossFit WOD lines ("AMRAP 12: 10 thrusters, 15 wall balls")
  if (/\b(amrap|emom|for\s*time|rft|tabata|chipper|wod)\b/i.test(line)) {
    return [line];
  }
  const ssMatch = line.match(/^(.+?)\s+superset(?:\s+with)?\s+(.+)$/i);
  if (ssMatch) {
    const ssTag = `SS${(++_ssSeq % 26) + 1}`;
    return [`${ssMatch[1].trim()} [ss:${ssTag}]`, `${ssMatch[2].trim()} [ss:${ssTag}]`];
  }
  const parts = line.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return [line];
  const exerciseLikeCount = parts.filter(
    (p) => /\d+\s*(?:sets?\s*)?[x×]\s*(?:\d+|max|amrap)/i.test(p) || /\d+\s*sets?\s*of\s*\d+/i.test(p)
  ).length;
  return exerciseLikeCount >= 2 ? parts : [line];
}

function cleanLinePrefix(line) {
  return line
    .trim()
    .replace(/^\*{1,2}|\*{1,2}$/g, '')
    .replace(/^_{1,2}|_{1,2}$/g, '')
    .replace(/^[-*•]\s*/, '')
    .replace(/^\d+(?:\)\s*|\.\s+)/, '')
    .replace(/\*{2}/g, '')
    .trim();
}

function isPureSetSpecLine(line) {
  const s = String(line || '').trim();
  if (!s) return false;
  const stripped = s
    .replace(/\bsets?\s*\d+\s*[:\-–]?\s*/gi, '')
    .replace(/(?:@|at)?\s*\d+(?:\.\d+)?\s*(?:kg|kgs|lbs?|pounds?)\b/gi, '')
    .replace(/@\s*\d+(?:\.\d+)?\b/g, '')
    .replace(/\b\d+(?:\s*-\s*\d+)?\s*sets?\s*(?:of|x|×)\s*\d+(?:\s*-\s*\d+)?(?:\s*reps?)?\b/gi, '')
    .replace(/\b\d+\s*[x×]\s*(?:\d+(?:\s*-\s*\d+)?|max|amrap)\b(?:\s*reps?)?/gi, '')
    .replace(/\b\d+\s*(?:sets?|reps?)\b/gi, '')
    .replace(/[\s,.\-:@x×/]+/g, '');
  return stripped.length === 0;
}

function isLikelyGibberish(line, resolved) {
  const s = String(line || '').trim();
  if (!s) return true;
  if (resolved?.matchedFromDb) return false;
  if (/\d/.test(s)) return false;
  const words = s.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  // Single word with no numbers, not in Exercise DB, and no vowels or obvious keyboard mash
  if (words.length === 1) {
    const w = words[0].replace(/[^a-z]/g, '');
    if (w.length < 3 || !/[aeiouy]/.test(w) || /(asdf|qwer|zxcv|hjkl|jkl|test|lol|ok|na|none|nothing|gibberish)/i.test(w)) {
      return true;
    }
  }
  return false;
}

function parseSetRepWeight(rawInput, defaultUnit = 'kg') {
  const ssTagMatch = String(rawInput || '').match(/\s*\[ss:([^\]]+)\]\s*/i);
  const supersetGroup = ssTagMatch ? ssTagMatch[1] : null;
  const line = String(rawInput || '').replace(/\s*\[ss:[^\]]+\]\s*/gi, ' ').trim();

  const ambiguous = [];
  let targetSets = 3;
  let targetReps = 10;
  let targetRepsMax = null;
  let targetRepScheme = null;
  let targetHoldSec = null;
  let targetPercent = null;
  let targetWeightKg = null;
  let isAddedWeight = false;
  let isAssisted = false;
  let detectedUnit = defaultUnit;
  let isPerSide = /\b(each(?:\s*(?:arm|hand|side|leg))?|per\s*hand|per\s*side|per\s*leg|each\s*arm|each\s*leg|single[\s-]*(?:arm|leg)|one[\s-]*(?:arm|leg)|unilateral|bulgarian\s*split|split\s*squat)\b/i.test(line);

  // Match "5x10s" holds, "5/3/1", "4x8 @ 80kg", "3x10-12", "3 sets of 8", "4xmax", "3xAMRAP"
  const holdMatch = line.match(/(\d+)\s*[x×]\s*(\d+)\s*(?:s|sec|secs|seconds?)\b/i);
  const slashSchemeMatch = line.match(/\b(\d+(?:\s*\/\s*\d+){1,6})\b/);
  const sxrMatch = line.match(/(\d+)\s*(?:sets?)?\s*[x×]\s*(\d+(?:\s*-\s*\d+)?)/i);
  const setsOfMatch = line.match(/(\d+)(?:\s*-\s*\d+)?\s*sets?\s*of\s*(\d+(?:\s*-\s*\d+)?)/i);
  const setsMaxMatch = line.match(/(\d+)\s*(?:sets?\s*)?[x×]\s*(max|amrap|failure)\b/i);
  const setsTrailingXMatch = line.match(/(\d+)\s*[x×]\b/i);

  if (holdMatch) {
    targetSets = Number(holdMatch[1]);
    targetHoldSec = Number(holdMatch[2]);
    targetReps = targetHoldSec;
  } else if (slashSchemeMatch) {
    targetRepScheme = slashSchemeMatch[1].split('/').map((p) => Number(p.trim()));
    targetSets = targetRepScheme.length;
    targetReps = targetRepScheme[0];
  } else if (setsMaxMatch) {
    targetSets = Number(setsMaxMatch[1]);
    targetReps = /amrap/i.test(setsMaxMatch[2]) ? 'AMRAP' : 'max';
  } else if (sxrMatch) {
    targetSets = Number(sxrMatch[1]);
    const parts = sxrMatch[2].split('-').map((p) => Number(p.trim()));
    targetReps = parts[0];
    if (parts[1] && parts[1] > parts[0]) targetRepsMax = parts[1];
  } else if (setsOfMatch) {
    targetSets = Number(setsOfMatch[1]);
    const parts = setsOfMatch[2].split('-').map((p) => Number(p.trim()));
    targetReps = parts[0];
    if (parts[1] && parts[1] > parts[0]) targetRepsMax = parts[1];
  } else if (setsTrailingXMatch) {
    targetSets = Number(setsTrailingXMatch[1]);
    targetReps = 10;
  } else {
    const setsOnly = line.match(/(\d+)\s*sets?/i);
    const repsOnly = line.match(/(\d+)\s*reps?/i);
    if (setsOnly) targetSets = Number(setsOnly[1]);
    if (repsOnly) targetReps = Number(repsOnly[1]);
  }

  const pctMatch = line.match(/(?:@|at)?\s*(\d+(?:\.\d+)?)\s*%/i);
  const addedWeightMatch = line.match(/\+\s*(\d+(?:\.\d+)?)\s*(kg|kgs|lbs?|pounds?)\b/i);
  const weightMatch = line.match(/(?:@|at)?\s*(\d+(?:\.\d+)?)\s*(kg|kgs|lbs?|pounds?)\b/i);
  const assistedMatch = line.match(/-\s*(\d+(?:\.\d+)?)\s*(kg|kgs|lbs?|pounds?)\b/i);
  if (pctMatch) {
    targetPercent = Number(pctMatch[1]);
    targetWeightKg = null;
  } else if (addedWeightMatch) {
    const val = Number(addedWeightMatch[1]);
    detectedUnit = /lb|pound/i.test(addedWeightMatch[2]) ? 'lbs' : 'kg';
    targetWeightKg = detectedUnit === 'lbs' ? Number((val / 2.20462).toFixed(1)) : val;
    isAddedWeight = true;
  } else if (assistedMatch) {
    const val = Number(assistedMatch[1]);
    detectedUnit = /lb|pound/i.test(assistedMatch[2]) ? 'lbs' : 'kg';
    targetWeightKg = detectedUnit === 'lbs' ? Number((-val / 2.20462).toFixed(1)) : -val;
    isAddedWeight = true;
    isAssisted = true;
  } else if (weightMatch) {
    const val = Number(weightMatch[1]);
    detectedUnit = /lb|pound/i.test(weightMatch[2]) ? 'lbs' : 'kg';
    targetWeightKg = detectedUnit === 'lbs' ? Number((val / 2.20462).toFixed(1)) : val;
  } else {
    // Check if there is a trailing standalone number after @ or after sets x reps like "Bench 3x8 @ 60" or "ohp 3x10 30"
    const bareAt = line.match(/@\s*(\d+(?:\.\d+)?)\b/);
    const bareTrailing = line.match(/(?:\d+\s*(?:sets?\s*)?[x×]\s*\d+(?:\s*-\s*\d+)?|\d+\s*sets?\s*of\s*\d+(?:\s*-\s*\d+)?)\s+(\d+(?:\.\d+)?)(?:\s*(?:each|per\s*side|per\s*hand))?\s*$/i);
    const matchedBare = bareAt || bareTrailing;
    if (matchedBare) {
      const val = Number(matchedBare[1]);
      targetWeightKg = defaultUnit === 'lbs' ? Number((val / 2.20462).toFixed(1)) : val;
      ambiguous.push(`Assumed "${matchedBare[1]}" means ${defaultUnit} (unit not specified)`);
    }
  }

  if (targetRepScheme && targetWeightKg != null) {
    const dispW = detectedUnit === 'lbs' ? weightMatch?.[1] || targetWeightKg : targetWeightKg;
    ambiguous.unshift(`Is ${dispW}${detectedUnit} the working weight or training max?`);
  }

  // Strip metrics and trailing notes to isolate movement name
  const namePart = line
    .replace(/(?:@|at)?\s*\d+(?:\.\d+)?\s*%/gi, '')
    .replace(/\+\s*\d+(?:\.\d+)?\s*(?:kg|kgs|lbs?|pounds?)\b/gi, '')
    .replace(/(?:@|at)?\s*\d+(?:\.\d+)?\s*(?:kg|kgs|lbs?|pounds?)\b/gi, '')
    .replace(/@\s*\d+(?:\.\d+)?\b/g, '')
    .replace(/\b\d+(?:\s*\/\s*\d+){1,6}\b/g, '')
    .replace(/\b\d+\s*[x×]\s*\d+\s*(?:s|sec|secs|seconds?)\b/gi, '')
    .replace(/(\d+\s*(?:sets?\s*)?[x×]\s*\d+(?:\s*-\s*\d+)?|\d+\s*sets?\s*of\s*\d+(?:\s*-\s*\d+)?)\s+\d+(?:\.\d+)?(?=\s*(?:each|per\s*side|per\s*hand)?\s*$)/gi, '$1')
    .replace(/\b\d+(?:\s*-\s*\d+)?\s*sets?\s*of\s*\d+(?:\s*-\s*\d+)?(?:\s*reps?)?\b/gi, '')
    .replace(/\b\d+\s*(?:sets?)?\s*[x×]\s*(?:\d+(?:\s*-\s*\d+)?|max(?:\s*weight)?|amrap|failure)?(?:\s*reps?)?/gi, '')
    .replace(/\b(each(?:\s*(?:arm|hand|side|leg))?|per\s*(?:side|hand|arm|leg))\b/gi, '')
    .replace(/\b\d+\s*sets?(?:\s+max)?\b/gi, '')
    .replace(/\b\d+\s*reps?\b/gi, '')
    .replace(/\b(?:max\s*weight|weight\s*increase\b.*|update\s*progression\b.*)\b/gi, '')
    .replace(/\s*[-–—]\s*(?:max|amrap|failure)\b/gi, '')
    .replace(/\bdrop\s*sets?\b/gi, '')
    .replace(/@?\s*\brpe\s*\d+(?:\.\d+)?\b/gi, '')
    .replace(/\btempo\s*[\d-]+\b/gi, '')
    .replace(/[:\-–—|]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const rpeMatch = line.match(/@?\s*\brpe\s*(\d+(?:\.\d+)?)\b/i);
  const targetRpe = rpeMatch ? Number(rpeMatch[1]) : null;
  const isDropSet = /\bdrop\s*sets?\b/i.test(line);
  const tierMatch = line.match(/\b(adv(?:anced)?\s*tuck|tuck|single\s*leg|one\s*leg|straddle|full)\b/i);
  const progressionTier = tierMatch
    ? tierMatch[1].toLowerCase().startsWith('adv')
      ? 'Adv Tuck'
      : tierMatch[1].replace(/\b\w/g, (c) => c.toUpperCase())
    : null;

  const resolved = resolveMovementName(namePart || line);
  const isBodyweight =
    resolved.equipment === 'body only' ||
    /\b(pull-?ups?|chin-?ups?|push-?ups?|dips|plank|burpees|bodyweight)\b/i.test(namePart);

  const isTimedHold =
    Boolean(holdMatch) ||
    /\b(plank|wall\s*sit|l-sit|handstand\s*hold|hollow\s*(?:body\s*)?hold|dead\s*hang|front\s*lever|back\s*lever|isometric|hold)\b/i.test(line);
  const isWarmup = /\b(warm-?up|warmup|\bwu\b)\b/i.test(line);

  return {
    name: resolved.canonicalName,
    rawLine: line,
    canonicalId: resolved.canonicalId,
    targetSets,
    targetReps,
    targetRepsMax,
    targetRepScheme,
    targetHoldSec,
    targetPercent,
    targetRpe,
    targetWeightKg,
    ...(isDropSet ? { setType: 'drop' } : {}),
    ...(progressionTier ? { progressionTier } : {}),
    isAddedWeight,
    isAssisted,
    supersetGroup,
    isBodyweight,
    isTimedHold,
    isPerSide,
    isWarmup,
    confidence: ambiguous.length ? 0.65 : resolved.confidence,
    ambiguousReason: ambiguous[0] || (!resolved.matchedFromDb ? 'Custom movement — not in Exercise DB' : null),
  };
}

function parseBoxingLine(line) {
  const roundMatch = line.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?|m\b)/i) ||
    line.match(/(\d+)\s*rounds?/i);
  const explicitMinMatch = line.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minutes?)\b/i);
  const restSecMatch = line.match(/(\d+)\s*(?:s|sec|secs|seconds?)\s*rest|rest\s*(\d+)\s*(?:s|sec|secs|seconds?)/i);
  const restMinMatch = line.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes?)\s*rest|rest\s*(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes?)/i);
  const rounds = roundMatch ? Number(roundMatch[1]) : 6;
  const roundMin =
    roundMatch && roundMatch[2]
      ? Number(roundMatch[2])
      : explicitMinMatch
      ? Number(explicitMinMatch[1])
      : 3;
  const restSec = restSecMatch
    ? Number(restSecMatch[1] || restSecMatch[2])
    : restMinMatch
    ? Math.round(Number(restMinMatch[1] || restMinMatch[2]) * 60)
    : 60;

  const cleanName = line
    .replace(/\d+\s*[x×]\s*\d+(?:\.\d+)?\s*(?:min|mins|minutes?|m\b)/gi, '')
    .replace(/\d+\s*rounds?/gi, '')
    .replace(/\d+(?:\.\d+)?\s*(?:m|min|mins|minutes?|s|sec|secs|seconds?)\s*rest|rest\s*\d+(?:\.\d+)?\s*(?:m|min|mins|minutes?|s|sec|secs|seconds?)/gi, '')
    .replace(/\d+(?:\.\d+)?\s*(?:min|mins|minutes?)\b/gi, '')
    .replace(/[:\-–,]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const resolved = resolveMovementName(cleanName || 'Boxing Rounds');
  return {
    name: resolved.canonicalName,
    rawLine: line,
    canonicalId: resolved.canonicalId,
    rounds,
    roundMin,
    restSec,
    confidence: 0.92,
    ambiguousReason: null,
  };
}

function parseCrossFitLine(line) {
  let wodFormat = 'For Time';
  if (/\bamrap\b/i.test(line)) wodFormat = 'AMRAP';
  else if (/\bemom\b/i.test(line)) wodFormat = 'EMOM';
  else if (/\btabata\b/i.test(line)) wodFormat = 'Tabata';

  const capMatch =
    line.match(/\b(?:amrap|emom|tabata|for\s*time)\s+(\d+)\s*(?:min|m\b)?(?=\s*:)/i) ||
    line.match(/(\d+)\s*(?:min|m\b)/i);
  const timeCapMin = capMatch ? Number(capMatch[1]) : null;

  const cleanTitle = line.split(':')[0].trim() || line;
  const resolved = resolveMovementName(cleanTitle);
  return {
    name: cleanTitle.length > 3 ? cleanTitle : resolved.canonicalName,
    rawLine: line,
    canonicalId: resolved.canonicalId,
    wodFormat,
    timeCapMin,
    movementsText: line.includes(':') ? line.split(':').slice(1).join(':').trim() : line,
    confidence: 0.9,
    ambiguousReason: null,
  };
}

function parseRunningOrCardioLine(line, modality) {
  let targetDistanceKm = null;
  let targetDurationMin = null;
  let targetPace = null;

  const distMatch = line.match(/(\d+(?:\.\d+)?)\s*(km\b|k\b|mi\b|miles?\b|m\b)/i);
  if (distMatch) {
    const val = Number(distMatch[1]);
    const unit = distMatch[2].toLowerCase();
    if (unit === 'mi' || unit.startsWith('mile')) {
      targetDistanceKm = Number((val * 1.60934).toFixed(2));
    } else if (unit === 'm') {
      targetDistanceKm = Number((val / 1000).toFixed(2));
    } else {
      targetDistanceKm = val;
    }
  }

  // Handle interval format like "6 x 400m"
  const intervalMatch = line.match(/(\d+)\s*[x×]\s*(\d+)\s*m\b/i);
  if (intervalMatch) {
    targetDistanceKm = Number(((Number(intervalMatch[1]) * Number(intervalMatch[2])) / 1000).toFixed(2));
  }

  const durMatch = line.match(/(\d+)\s*(?:min|mins|minutes)\b/i);
  const paceWithUnitMatch = line.match(/(\d{1,2}:\d{2})\s*\/\s*(?:km|mi)\b/i);
  const bareClockMatch = line.match(/\b(\d{1,2}:\d{2})\b/);
  let targetDurationInput = null;
  let targetDurationSec = null;
  if (durMatch) {
    targetDurationMin = Number(durMatch[1]);
    targetDurationSec = targetDurationMin * 60;
  }
  if (paceWithUnitMatch) {
    targetPace = paceWithUnitMatch[1];
  } else if (bareClockMatch) {
    const secs = parseTimeToSeconds(bareClockMatch[1]);
    if (secs !== null) {
      targetDurationMin = Number((secs / 60).toFixed(2));
      targetDurationSec = secs;
      targetDurationInput = bareClockMatch[1];
    }
  }

  const cleanName = line
    .replace(/\s+/g, ' ')
    .trim();
  const resolved = resolveMovementName(
    modality === 'running' && distMatch && !/tempo|interval|easy/i.test(line)
      ? `${distMatch[1]}${distMatch[2]} Run`
      : cleanName
  );

  return {
    name: resolved.canonicalName.length < 40 ? resolved.canonicalName : cleanName.slice(0, 48),
    rawLine: line,
    canonicalId: resolved.canonicalId,
    targetDistanceKm,
    targetDurationMin,
    targetDurationSec,
    targetDurationInput,
    targetPace,
    confidence: distMatch || durMatch || bareClockMatch ? 0.92 : 0.7,
    ambiguousReason: !distMatch && !durMatch && !bareClockMatch ? 'Distance or target minutes not specified' : null,
  };
}

function parseHiitOrMobilityLine(line) {
  const durMatch = line.match(/(\d+)\s*(?:min|mins)\b/i);
  const roundsMatch = line.match(/(\d+)\s*rounds?/i);
  const workRest = line.match(/(\d+)\s*s(?:ec)?\s*on\s*[/\\-]\s*(\d+)\s*s(?:ec)?\s*off/i);
  const resolved = resolveMovementName(line.replace(/[:\-–]+$/, '').trim());

  return {
    name: line.length < 48 ? line : resolved.canonicalName,
    rawLine: line,
    canonicalId: resolved.canonicalId,
    rounds: roundsMatch ? Number(roundsMatch[1]) : 4,
    workSec: workRest ? Number(workRest[1]) : 40,
    restSec: workRest ? Number(workRest[2]) : 20,
    targetDurationMin: durMatch ? Number(durMatch[1]) : 15,
    confidence: 0.85,
    ambiguousReason: null,
  };
}

export function reparseLineAsModality(rawLine, modality, defaultUnit = 'kg') {
  return {
    ...parseItemByModality(rawLine, modality, defaultUnit),
    itemModality: modality,
  };
}

function parseItemByModality(line, modality, defaultUnit) {
  if (modality === 'boxing') return parseBoxingLine(line);
  if (modality === 'crossfit') return parseCrossFitLine(line);
  if (modality === 'running' || modality === 'cardio') return parseRunningOrCardioLine(line, modality);
  if (modality === 'hiit' || modality === 'mobility') return parseHiitOrMobilityLine(line);
  return parseSetRepWeight(line, defaultUnit);
}

/**
 * Parses an entire raw workout plan (text, PDF, or Word extract)
 * into structured Program Days, auto-detects modality per day,
 * normalizes names via free-exercise-db, and produces optimizer insights.
 */
export function parseWorkoutPlan(rawText, options = {}) {
  const defaultUnit = options.defaultUnit || 'kg';
  const userModalityMemory = options.userMemory?.modalities || {};
  const restoredLinesSet = new Set(
    (options.restoredLines || []).map((l) => String(l || '').trim().toLowerCase())
  );
  const lines = String(rawText || '').split(/\r?\n/);

  const rawBlocks = [];
  let current = { title: '', lines: [] };
  const skippedLines = [];
  const blankGroups = [];
  let currentBlankGroup = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentBlankGroup.length > 0) {
        blankGroups.push(currentBlankGroup);
        currentBlankGroup = [];
      }
      continue;
    }

    const cleaned = normalizeConversationalLine(cleanLinePrefix(trimmed));
    if (isPureSetSpecLine(cleaned) && current.lines.length > 0) {
      current.lines[current.lines.length - 1] = `${current.lines[current.lines.length - 1]} ${cleaned}`;
      if (currentBlankGroup.length > 0) {
        currentBlankGroup[currentBlankGroup.length - 1] = `${currentBlankGroup[currentBlankGroup.length - 1]} ${cleaned}`;
      }
      continue;
    }
    if (!/[a-zA-Z]/.test(cleaned)) {
      skippedLines.push(trimmed);
      continue;
    }
    const role = classifyLineRole(cleaned);

    if (role.label === 'noise' && !restoredLinesSet.has(trimmed.toLowerCase()) && !restoredLinesSet.has(cleaned.toLowerCase())) {
      skippedLines.push(trimmed);
      continue;
    }

    const isExplicitHeader =
      /^#{1,4}\s+/.test(cleaned) ||
      /^(?:day|week|session|workout|d)\s*(?:\d+|one|two|three|four|five|six|seven|[abcde])\b/i.test(cleaned) ||
      /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b/i.test(cleaned) ||
      /^(?:chest|back|shoulders?|arms?|biceps?|triceps?|legs?|quads?|hamstrings?|glutes?|core|abs|push|pull|upper|lower|full\s*body|conditioning|cardio|boxing|crossfit|wod|hiit|mobility|yoga|recovery|strength)\b/i.test(cleaned);

    if (
      !isExplicitHeader &&
      !restoredLinesSet.has(trimmed.toLowerCase()) &&
      !restoredLinesSet.has(cleaned.toLowerCase()) &&
      isLikelyGibberish(cleaned, resolveMovementName(cleaned))
    ) {
      skippedLines.push(trimmed);
      continue;
    }

    if ((isDayHeader(cleaned) || role.label === 'header') && !restoredLinesSet.has(trimmed.toLowerCase()) && !restoredLinesSet.has(cleaned.toLowerCase())) {
      if (current.lines.length > 0 || current.title) {
        rawBlocks.push(current);
      }
      current = {
        title: cleaned.replace(/^#{1,3}\s+/, '').replace(/:$/, '').replace(/\s+/g, ' ').trim(),
        lines: [],
      };
      continue;
    }

    for (const piece of expandCommaSeparatedExercises(cleaned)) {
      if (
        !restoredLinesSet.has(trimmed.toLowerCase()) &&
        !restoredLinesSet.has(piece.toLowerCase()) &&
        isLikelyGibberish(piece, resolveMovementName(piece))
      ) {
        skippedLines.push(trimmed);
        continue;
      }
      current.lines.push(piece);
      currentBlankGroup.push(piece);
    }
  }
  if (currentBlankGroup.length > 0) {
    blankGroups.push(currentBlankGroup);
  }
  if (current.lines.length > 0 || current.title) {
    rawBlocks.push(current);
  }
  // If user pasted 3+ blank-line-separated workout blocks without Day headers, split them into Day 1..N automatically
  if (
    rawBlocks.length === 1 &&
    !rawBlocks[0].title &&
    blankGroups.length >= 3 &&
    blankGroups.every((g) => g.length >= 2)
  ) {
    rawBlocks.splice(
      0,
      rawBlocks.length,
      ...blankGroups.map((g, i) => ({ title: `Day ${i + 1}`, lines: g }))
    );
  }

  const days = rawBlocks
    .filter((b) => b.lines.length > 0)
    .map((block, idx) => {
      const fullText = `${block.title}\n${block.lines.join('\n')}`;
      const headerModality = detectModalityFromText(fullText, userModalityMemory);

      // For CrossFit WODs written across multiple movement lines under an AMRAP/For Time header,
      // group into a primary WOD block if appropriate, or parse line-by-line if each line is its own drill.
      let items;
      let modality = headerModality;
      if (modality === 'crossfit' && block.lines.length > 1 && /\b(amrap|emom|for\s*time|21-15-9)\b/i.test(block.title + ' ' + block.lines[0])) {
        const combined = `${block.title ? block.title + ': ' : ''}${block.lines.join(', ')}`;
        items = [parseCrossFitLine(combined)];
      } else {
        items = block.lines.map((line) => {
          // Allow line-level modality detection on hybrid days (e.g. a 5K run, treadmill walk, or jump rope inside a lifting/boxing day),
          // while keeping barbell/dumbbell set-x-rep lines (like "Barbell Row 4x8 @ 60kg") as lifting.
          const lineModality = detectModalityFromText(line, userModalityMemory);
          const isSetRepLift =
            (/\d+\s*(?:sets?\s*)?[x×]\s*(?:\d+|max|amrap|failure)|\d+\s*sets?\s*of\s*\d+|\d+(?:\s*\/\s*\d+){1,6}/i.test(line) &&
              !/(?:\d|\b)(?:min|mins|rounds?|s\s*on|m\b|km\b|mi\b)/i.test(line) &&
              !/\b(?:amrap|emom|for\s*time|wod)\b/i.test(line));
          const effectiveModality = isSetRepLift
            ? (['weightlifting', 'hypertrophy', 'calisthenics'].includes(lineModality) ? lineModality : 'weightlifting')
            : lineModality !== 'weightlifting' &&
              lineModality !== headerModality &&
              /\b(run|km|bag|amrap|emom|rowing|rower|jump\s*rope|skipping|bike|treadmill|stairmaster|incline\s*walk|elliptical|mobility|yoga|stretch(?:ing)?|vinyasa|pilates)\b/i.test(line)
            ? lineModality
            : headerModality;
          return {
            ...parseItemByModality(line, effectiveModality, defaultUnit),
            itemModality: effectiveModality,
          };
        });
        // Pick dominant day modality by item vote (grouping strength/hypertrophy/calisthenics)
        // so a single cardio finisher doesn't override a lifting day.
        const counts = {};
        let liftCount = 0;
        for (const it of items) {
          counts[it.itemModality] = (counts[it.itemModality] || 0) + 1;
          if (['weightlifting', 'hypertrophy', 'calisthenics'].includes(it.itemModality)) {
            liftCount += 1;
          }
        }
        const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
        if (dominant && dominant[1] > items.length / 2) {
          modality = dominant[0];
        } else if (liftCount > items.length / 2 && !['weightlifting', 'hypertrophy', 'calisthenics'].includes(modality)) {
          modality = counts.weightlifting >= (counts.hypertrophy || 0) ? 'weightlifting' : 'hypertrophy';
        }
      }

      return {
        id: `day-${idx + 1}`,
        title: block.title || `Session ${idx + 1}`,
        modality,
        items: items.map((item, itemIdx) => ({
          id: `day-${idx + 1}-item-${itemIdx + 1}`,
          itemModality: item.itemModality || modality,
          ...item,
        })),
      };
    });

  // Program Optimizer insights
  const optimizerNotes = [];
  if (skippedLines.length > 0) {
    optimizerNotes.push({
      level: 'info',
      text: `Skipped ${skippedLines.length} note/rest line${skippedLines.length > 1 ? 's' : ''} automatically.`,
    });
  }
  const allItems = days.flatMap((d) => d.items);
  const ambiguousCount = allItems.filter((i) => i.ambiguousReason).length;
  if (ambiguousCount > 0) {
    optimizerNotes.push({
      level: 'warn',
      text: `${ambiguousCount} line${ambiguousCount > 1 ? 's' : ''} flagged in amber—review weights or units before saving.`,
    });
  }

  const missingWeights = allItems.filter(
    (i) => (i.itemModality === 'weightlifting' || i.itemModality === 'hypertrophy') && !i.isBodyweight && !i.targetWeightKg
  ).length;
  if (missingWeights > 0) {
    optimizerNotes.push({
      level: 'info',
      text: `${missingWeights} lift${missingWeights > 1 ? 's have' : ' has'} no starting weight—you will enter weight & reps live during your first workout.`,
    });
  }

  const modalitiesUsed = [...new Set(days.map((d) => d.modality))];
  if (modalitiesUsed.length > 1) {
    optimizerNotes.push({
      level: 'good',
      text: `Hybrid program detected (${modalitiesUsed.join(', ')}) — each session will use its own tailored table & comparison rule.`,
    });
  }

  if (days.length >= 4 && !modalitiesUsed.includes('mobility')) {
    optimizerNotes.push({
      level: 'tip',
      text: 'Tip: Consider adding a short Mobility / Recovery block or rest day between heavy sessions.',
    });
  }

  return { days, optimizerNotes, skippedLines };
}

/**
 * Parses quick raw gym-floor inputs like:
 * - "60x8, 65x6, 65x6"
 * - "60 8 8 7"
 * - "12, 10, 9" (for bodyweight)
 */
export function parseRawSetsInput(raw, defaultUnit = 'kg', fallbackWeightKg = 0, isBodyweight = false) {
  const text = String(raw || '').trim();
  if (!text) return [];

  // Pattern 1: "60x8, 65x6, 65x6" or "60x8 65x6"
  const pairMatches = [...text.matchAll(/(\d+(?:\.\d+)?)\s*(?:kg|lbs?)?\s*[x×]\s*(\d+)/gi)];
  if (pairMatches.length > 0) {
    return pairMatches.map((m) => {
      const w = Number(m[1]);
      const kg = defaultUnit === 'lbs' ? Number((w / 2.20462).toFixed(1)) : w;
      return { weightKg: isBodyweight ? 0 : kg, reps: Number(m[2]) };
    });
  }

  // Pattern 2: bodyweight rep list "12, 10, 9" or single weight + rep list "60: 8, 8, 7"
  const colonSplit = text.split(':');
  if (colonSplit.length === 2) {
    const w = Number(colonSplit[0].replace(/[^\d.]/g, ''));
    const kg = defaultUnit === 'lbs' ? Number((w / 2.20462).toFixed(1)) : w;
    const repsList = colonSplit[1].match(/\d+/g) || [];
    return repsList.map((r) => ({ weightKg: isBodyweight ? 0 : kg, reps: Number(r) }));
  }

  const nums = (text.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  if (nums.length > 0) {
    // Space-only shorthand on phone keyboards: "70 6 6 5" or "12.5 10 10 10" -> weight + rep list
    const maxRest = nums.length > 1 ? Math.max(...nums.slice(1)) : 0;
    const looksLikeWeightPlusReps =
      nums.length >= 2 &&
      (nums[0] > 20 || String(nums[0]).includes('.') || nums[0] > maxRest * 1.4);

    if (looksLikeWeightPlusReps) {
      const kg = defaultUnit === 'lbs' ? Number((nums[0] / 2.20462).toFixed(1)) : nums[0];
      return nums.slice(1).map((r) => ({ weightKg: kg, reps: Math.round(r) }));
    }

    // For bodyweight exercises, weight stays 0; added weight is set via the keypad UI.
    const weightKg = isBodyweight ? 0 : fallbackWeightKg;
    return nums.map((r) => ({
      weightKg,
      reps: Math.round(r),
    }));
  }

  return [];
}

/**
 * Parses quick CrossFit score like "7:42" or "6+12" (rounds + reps)
 */
export function parseCrossFitScore(raw, wodFormat = 'For Time') {
  const text = String(raw || '').trim();
  if (!text) return null;

  const amrapMatch = text.match(/^(\d+)\s*\+\s*(\d+)$/);
  if (amrapMatch) {
    const rounds = Number(amrapMatch[1]);
    const extraReps = Number(amrapMatch[2]);
    return {
      display: `${rounds}+${extraReps}`,
      numericScore: Number((rounds + extraReps / 1000).toFixed(3)),
      direction: 'higher_is_better',
    };
  }

  const secs = parseTimeToSeconds(text);
  if (secs !== null) {
    return {
      display: text,
      numericScore: secs,
      direction: wodFormat === 'AMRAP' ? 'higher_is_better' : 'lower_is_better',
    };
  }

  const plainNum = Number(text);
  if (Number.isFinite(plainNum) && plainNum > 0) {
    return {
      display: `${plainNum} rounds`,
      numericScore: plainNum * 100,
      direction: 'higher_is_better',
    };
  }
  return null;
}
