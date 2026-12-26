/**
 * Pure gym-utility helpers: Barbell Plate Calculator, Smart Warm-Up Generator & Haptics.
 */

export function getNextUnfinishedSetIndex(sets = [], afterIndex = -1) {
  if (!Array.isArray(sets) || sets.length === 0) return -1;
  if (afterIndex >= 0) {
    const after = sets.findIndex((s, i) => i > afterIndex && !s.done);
    if (after >= 0) return after;
  }
  return sets.findIndex((s) => !s.done);
}

export function getItemTrackingKey(item) {
  if (!item) return null;
  return item.id != null ? String(item.id) : String(item.name || '');
}

export function resolveActiveSetIndex(item, prevState = null) {
  const sets = Array.isArray(item?.sets) ? item.sets : [];
  const itemKey = getItemTrackingKey(item);
  if (!itemKey || sets.length === 0) {
    return { itemKey, setIndex: 0 };
  }
  const maxIdx = sets.length - 1;
  if (prevState && prevState.itemKey === itemKey && Number.isFinite(prevState.setIndex)) {
    return {
      itemKey,
      setIndex: Math.min(Math.max(0, prevState.setIndex), maxIdx),
    };
  }
  const firstUnfinished = getNextUnfinishedSetIndex(sets);
  return {
    itemKey,
    setIndex: firstUnfinished >= 0 ? firstUnfinished : 0,
  };
}

const SOUND_STORAGE_KEY = 'athix_sound_enabled';
const HAPTICS_STORAGE_KEY = 'athix_haptics_enabled';

export function getSoundEnabled() {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setSoundEnabled(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors
  }
}

export function getHapticsEnabled() {
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem(HAPTICS_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HAPTICS_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // ignore storage errors
  }
}

export function triggerHaptic(kind = 'setDone') {
  if (!getHapticsEnabled()) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    if (kind === 'pr' || kind === 'strong' || kind === 'success') {
      navigator.vibrate([45, 40, 65]);
    } else if (kind === 'restOver' || kind === 'double') {
      navigator.vibrate([22, 65, 22]);
    } else if (kind === 'warning') {
      navigator.vibrate([35, 30, 35]);
    } else {
      navigator.vibrate(15);
    }
  } catch {
    // ignore unsupported vibration errors
  }
}

export function calcPlatesPerSide(targetWeight, unit = 'kg', customBarWeight = null) {
  const barWeight = customBarWeight != null ? Number(customBarWeight) : unit === 'lbs' ? 45 : 20;
  const available = unit === 'lbs'
    ? [45, 35, 25, 10, 5, 2.5]
    : [25, 20, 15, 10, 5, 2.5, 1.25];

  const target = Number(targetWeight) || 0;
  if (target <= barWeight) {
    return { barWeight, plates: [], perSide: 0, remainder: 0 };
  }

  let remaining = (target - barWeight) / 2;
  const perSide = remaining;
  const plates = [];

  for (const plate of available) {
    while (remaining + 0.001 >= plate) {
      plates.push(plate);
      remaining = Number((remaining - plate).toFixed(3));
    }
  }

  return {
    barWeight,
    perSide: Number(perSide.toFixed(2)),
    plates,
    remainder: Number((remaining * 2).toFixed(2)),
  };
}

function roundToIncrement(val, inc) {
  return Math.max(inc, Math.round(val / inc) * inc);
}

/**
 * Generates progressive warm-up ramp sets (tagged isWarmup: true so excluded from volume & PRs).
 */
export function generateWarmupSets(workingWeightKg, weightUnit = 'kg') {
  const targetKg = Number(workingWeightKg) || 0;
  if (targetKg <= 22.5) {
    return [{ weightKg: 20, reps: 8, isWarmup: true, done: false }];
  }

  const barKg = weightUnit === 'lbs' ? 45 / 2.20462 : 20;
  const incKg = weightUnit === 'lbs' ? 5 / 2.20462 : 2.5;
  const sets = [{ weightKg: Number(barKg.toFixed(2)), reps: 10, isWarmup: true, done: false }];

  const half = roundToIncrement(targetKg * 0.5, incKg);
  if (half > barKg + 1 && half < targetKg - incKg) {
    sets.push({ weightKg: Number(half.toFixed(2)), reps: 5, isWarmup: true, done: false });
  }

  const threeQuarter = roundToIncrement(targetKg * 0.75, incKg);
  if (threeQuarter > half + 1 && threeQuarter < targetKg - 0.5) {
    sets.push({ weightKg: Number(threeQuarter.toFixed(2)), reps: 3, isWarmup: true, done: false });
  }

  return sets;
}
