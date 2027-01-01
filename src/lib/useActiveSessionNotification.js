import { useEffect } from 'react';
import { showActiveSessionNotification } from './notifications.js';
import { getShortExerciseName } from './exerciseCatalog.js';
import { isItemCompleted } from './sessionModel.js';

/**
 * Mirrors live workout progress into the OS/browser "active session" notification.
 * Extracted verbatim from LogWorkout.
 */
export function useActiveSessionNotification({
  editingSession,
  sessionStarted,
  freestyleMode,
  items,
  selectedDayTitle,
  displayModality,
  sessionStartedAt,
}) {
  useEffect(() => {
    if (editingSession || !(sessionStarted || freestyleMode) || items.length === 0) return;
    const doneCnt = items.filter((it) => isItemCompleted(it, displayModality)).length;
    const nextIt = items.find((it) => !isItemCompleted(it, displayModality));
    const title = freestyleMode ? 'Quick Workout' : (selectedDayTitle || 'Workout');
    const body = nextIt
      ? `${doneCnt}/${items.length} done · Next: ${getShortExerciseName(nextIt.name)}`
      : `${doneCnt}/${items.length} done · Ready to save`;
    showActiveSessionNotification({ title, body, startedAt: sessionStartedAt || Date.now() });
  }, [editingSession, sessionStarted, freestyleMode, items, selectedDayTitle, displayModality, sessionStartedAt]);
}
