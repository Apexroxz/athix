import { isLiftingItem } from './sessionModel.js';

function hasReps(set) {
  return (Number(set?.reps) || 0) > 0 || (Number(set?.holdSec) || 0) > 0;
}

/**
 * Picks what was really trained. An exercise that was only added to the list,
 * or whose sets were never ticked or typed in, is not part of the workout.
 * When someone typed numbers but forgot to tick, those typed sets count.
 */
export function selectLoggedItems(items, fallbackModality, { editing = false } = {}) {
  const logged = [];
  for (const item of items || []) {
    if (!item) continue;
    if (item.skipped) {
      logged.push(item);
      continue;
    }
    if (isLiftingItem(item, fallbackModality)) {
      const sets = Array.isArray(item.sets) ? item.sets : [];
      const ticked = sets.filter((s) => s.done);
      const typed = ticked.length ? [] : sets.filter((s) => s.edited && hasReps(s));
      if (ticked.length) logged.push({ ...item, sets: ticked });
      else if (typed.length) logged.push({ ...item, sets: typed.map((s) => ({ ...s, done: true })) });
      // Imported history can hold an exercise with no set detail; editing must not drop it.
      else if (editing && sets.length === 0 && item.completed) logged.push(item);
      continue;
    }
    if (item.completed || item.touched) logged.push(item);
  }
  return logged;
}

/** True when a saved draft holds work the athlete would be upset to lose. */
export function draftHasWork(draft) {
  const data = draft?.data;
  if (!data) return false;
  return (
    Boolean(data.hasEdits) ||
    (data.items || []).some((it) => it?.touched || it?.completed || it?.skipped || (it?.sets || []).some((s) => s?.done))
  );
}
