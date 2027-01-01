import gymModel from '../data/gymModel.js';
import { normalizeExerciseKey, resolveMovementName } from './exerciseCatalog.js';

/**
 * Tiny offline gym-specific classifier using the pre-trained
 * word + character n-gram Naive Bayes weights in src/data/gymModel.js,
 * combined with user-learned local overrides (adaptive memory).
 */
export function tokenizeGymText(text) {
  const clean = String(text || '')
    .toLowerCase()
    .replace(/[^\w\s:x×@/\-&+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const feats = [];
  const words = clean.split(' ').filter(Boolean);

  for (const w of words) {
    feats.push(`w:${w}`);
    if (w.length >= 4) {
      for (let i = 0; i <= w.length - 3; i++) {
        feats.push(`c:${w.slice(i, i + 3)}`);
      }
    }
  }
  for (let i = 0; i < words.length - 1; i++) {
    feats.push(`b:${words[i]}_${words[i + 1]}`);
  }
  if (/\d+\s*[x×]\s*\d+/.test(clean)) feats.push('s:sxr');
  if (/\d+\s*sets?\s*of\s*\d+/.test(clean)) feats.push('s:sets_of');
  if (/\d+(?:\.\d+)?\s*(?:kg|kgs|lbs?|pounds?)\b/.test(clean)) feats.push('s:weight_unit');
  if (/\d+(?:\.\d+)?\s*(?:km|k|mi|miles?|m)\b/.test(clean)) feats.push('s:dist_unit');
  if (/\d+\s*(?:min|mins|minutes?)\b/.test(clean)) feats.push('s:min_unit');
  if (/\d+\s*(?:s|sec|seconds?)\b/.test(clean)) feats.push('s:sec_unit');
  if (/:$/.test(String(text || '').trim())) feats.push('s:ends_colon');
  if (/^[A-Z0-9\s\-/&():+]+$/.test(String(text || '').trim()) && String(text || '').trim().length >= 3) {
    feats.push('s:all_caps');
  }
  return feats;
}

function predictNaiveBayes(nbModel, text) {
  const tokens = tokenizeGymText(text);
  const scores = {};
  let maxLog = -Infinity;

  for (const cls of nbModel.classes) {
    let score = nbModel.priors[cls] || 0;
    const { d, w } = nbModel.logProbs[cls];
    for (const tok of tokens) {
      score += Object.prototype.hasOwnProperty.call(w, tok) ? w[tok] : d;
    }
    scores[cls] = score;
    if (score > maxLog) maxLog = score;
  }

  // Softmax normalization for calibrated confidence [0..1]
  let sumExp = 0;
  const probs = {};
  for (const cls of nbModel.classes) {
    const e = Math.exp(scores[cls] - maxLog);
    probs[cls] = e;
    sumExp += e;
  }
  let bestLabel = nbModel.classes[0];
  let bestProb = 0;
  for (const cls of nbModel.classes) {
    probs[cls] = probs[cls] / (sumExp || 1);
    if (probs[cls] > bestProb) {
      bestProb = probs[cls];
      bestLabel = cls;
    }
  }

  return { label: bestLabel, confidence: Number(bestProb.toFixed(3)), probs };
}

/**
 * Classifies a pasted line into: 'header' | 'exercise' | 'noise'.
 */
export function classifyLineRole(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return { label: 'noise', confidence: 1 };

  // Hard deterministic guardrails for unmistakable notes/headers/exercises
  if (/^[-=_*]{3,}$/.test(trimmed)) return { label: 'noise', confidence: 0.99 };
  if (/^(notes?|tips?|instructions?|reminder|goal|frequency|equipment|rest\s*days?|generated\s+by|here\s+is\s+your|repeat\s+\d|focus\s+on|drink\s+|hydrate|progressive\s+overload|superset\s+with)\b/i.test(trimmed)) {
    return { label: 'noise', confidence: 0.98 };
  }
  if (/^(rest|take)\s+\d+/i.test(trimmed) && !/[x×]/i.test(trimmed)) {
    return { label: 'noise', confidence: 0.97 };
  }
  if (/^(?:warm[\s-]*up|cool[\s-]*down)\b/i.test(trimmed) && !/[x×]|kg|lbs?/i.test(trimmed)) {
    return { label: 'noise', confidence: 0.96 };
  }
  if (trimmed.length > 75 && !/\b\d+\s*[x×]\s*\d+/i.test(trimmed)) {
    return { label: 'noise', confidence: 0.92 };
  }
  if (/^#{1,4}\s+/.test(trimmed)) return { label: 'header', confidence: 0.99 };
  if (
    /^(?:day|week|session|workout|d)\s*(?:\d+|one|two|three|four|five|six|seven|[abcde])\b/i.test(trimmed) &&
    !/\d+\s*(?:[x×]\s*\d+|kg|lbs?|km\b|mi\b)/i.test(trimmed)
  ) {
    return { label: 'header', confidence: 0.97 };
  }
  if (
    /^(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b(?:\s*[:\-–|/]|$|\s+(?:push|pull|legs?|upper|lower|chest|back|arms?|shoulders?|full|cardio|rest|off|boxing|posterior|anterior))/i.test(trimmed) &&
    !/\d+\s*(?:[x×]\s*\d+|kg|lbs?)/i.test(trimmed)
  ) {
    return { label: 'header', confidence: 0.98 };
  }
  // If line has explicit sets x reps, trailing "2x"/"3x", "sets of", weight, distance, duration, or rounds, it's an exercise
  if (
    /\b\d+\s*(?:sets?\s*)?[x×]\s*(?:\d+\s*(?:s|sec|secs|seconds?)?|max|amrap|failure)\b/i.test(trimmed) ||
    /\b\d+(?:\s*\/\s*\d+){1,6}\b/.test(trimmed) ||
    /\b\d+\s*sets?\b/i.test(trimmed) ||
    /\b(?:emom|amrap)\s+\d+/i.test(trimmed) ||
    /\b\d+\s*sets?\s*of\s*\d+/i.test(trimmed) ||
    /\b\d+(?:\.\d+)?\s*(?:kg|kgs|lbs?|pounds?|km|k|mi|miles?|min|mins|minutes?|rounds?|sec)\b/i.test(trimmed) ||
    /\b\d{1,2}:\d{2}\b/.test(trimmed) ||
    /^\d+(?:\.\d+)?k\b/i.test(trimmed) ||
    (/\b(run|jog|walk|swim|rowing|squat|bench|deadlift|curl|crunches|press|pull-?ups?|push-?ups?|dips|plank|shrugs|forearm|calf)\b/i.test(trimmed) &&
      !/\b(day|week|session|workout|split)\b/i.test(trimmed))
  ) {
    return { label: 'exercise', confidence: 0.96 };
  }
  // Explicit standalone split headers like "Chest & Triceps", "Back and Bis", "Posterior Day", "Anterior Day", "Full Body", "Arms Day"
  if (
    trimmed.length <= 48 &&
    !/\d+\s*(?:min|mins|km|mi|sec|rounds?|reps?)\b/i.test(trimmed) &&
    /^(?:chest|back|shoulders?|arms?|biceps?|triceps?|tris?|bis?|legs?|quads?|hamstrings?|glutes?|core|abs|push|pull|upper|lower|posterior|anterior|full\s*body|posterior\s*chain|conditioning|cardio|boxing|crossfit|wod|metcon|hiit|mobility|yoga|recovery|active\s*recovery|strength|rest|off)(?:\s*(?:,|&|and|\+|\/|-|:)\s*(?:chest|back|shoulders?|arms?|biceps?|triceps?|tris?|bis?|legs?|quads?|hamstrings?|glutes?|core|abs|push|pull|upper|lower|posterior|anterior|conditioning|cardio|mobility|day|body|heavy|volume|a|b|c|1|2)){0,3}(?:\s+day|\s+session|\s+flow|\s+workout|\s+block)?\s*(?:\([^)]+\))?\s*:?$/i.test(
      trimmed
    )
  ) {
    return { label: 'header', confidence: 0.94 };
  }

  // Known exercises from the Exercise DB are never day headers
  const dbHit = resolveMovementName(trimmed);
  if (dbHit.matchedFromDb && dbHit.confidence >= 0.85) {
    return { label: 'exercise', confidence: dbHit.confidence };
  }

  const pred = predictNaiveBayes(gymModel.role, trimmed);
  // Never let the statistical fallback invent a fake day header out of an exercise name (e.g. "Close grip")
  if (pred.label === 'header') {
    return { label: 'exercise', confidence: 0.7 };
  }
  return pred;
}

/**
 * Predicts workout modality using learned user overrides first, then the tiny offline ML classifier.
 */
export function classifyModalityML(text, userModalityMemory = {}) {
  const norm = normalizeExerciseKey(text);
  if (norm && userModalityMemory[norm]) {
    return { label: userModalityMemory[norm], confidence: 0.99, learned: true };
  }
  // Check substring phrase matches from user memory (e.g. learned "stairmaster" -> "cardio")
  for (const [phrase, mod] of Object.entries(userModalityMemory || {})) {
    if (phrase.length >= 4 && norm.includes(phrase)) {
      return { label: mod, confidence: 0.95, learned: true };
    }
  }
  return predictNaiveBayes(gymModel.modality, text);
}

/**
 * Computes a concise, deterministic progressive-overload suggestion
 * for a lifting exercise based on its previous completed working sets.
 */
export function computeOverloadSuggestion(prevMatch, item, weightUnit = 'kg') {
  if (!prevMatch || !Array.isArray(prevMatch.sets)) return null;
  const working = prevMatch.sets.filter((s) => !s.isWarmup && (s.reps || 0) > 0);
  if (working.length < 2) return null;

  const targetRepsMin = Number(item?.targetReps) || working[0].reps || 8;
  const targetRepsMax = Number(item?.targetRepsMax) || null;
  const goalReps = targetRepsMax && targetRepsMax > targetRepsMin ? targetRepsMax : targetRepsMin;
  const minRepsHit = Math.min(...working.map((s) => Number(s.reps) || 0));
  const topKg = Math.max(...working.map((s) => Number(s.weightKg) || 0));
  const allAtTop = working.every((s) => Math.abs((Number(s.weightKg) || 0) - topKg) < 0.25);
  const allHitGoal = working.every((s) => (Number(s.reps) || 0) >= goalReps);

  if (item?.isBodyweight || topKg <= 0) {
    if (allHitGoal) {
      return `Try ${minRepsHit + 1} reps`;
    }
    return `Aim ${goalReps} reps`;
  }

  const dispTop = weightUnit === 'lbs' ? Number((topKg * 2.20462).toFixed(1)) : Number(topKg.toFixed(1));
  // A standard jump is over 10% on a light lift, so build reps first and then take a small step.
  const isLight = topKg < 20;
  const bump = weightUnit === 'lbs' ? (isLight ? 2.5 : 5) : isLight ? 1 : 2.5;
  if (allAtTop && allHitGoal) {
    if (isLight && !(targetRepsMax > targetRepsMin) && minRepsHit < goalReps + 2) {
      return `Try ${minRepsHit + 1} reps at ${dispTop} ${weightUnit}`;
    }
    const nextW = Number((dispTop + bump).toFixed(1));
    return targetRepsMax && targetRepsMax > targetRepsMin
      ? `Try ${nextW} ${weightUnit} × ${targetRepsMin}`
      : `Try ${nextW} ${weightUnit} (+${bump})`;
  }
  if (targetRepsMax && targetRepsMax > targetRepsMin) {
    return `Aim ${Math.min(targetRepsMax, minRepsHit + 1)} reps at ${dispTop} ${weightUnit}`;
  }
  return `Try +1 rep at ${dispTop} ${weightUnit}`;
}
