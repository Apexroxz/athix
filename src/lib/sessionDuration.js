/**
 * Pure helpers for workout duration rules (kept separate from rest & run/round timers).
 */

export const IDLE_FINISH_THRESHOLD_MS = 45 * 60 * 1000;

/**
 * Returns true when there has been no logged set / timer activity for 45+ minutes.
 */
export function shouldPromptIdleFinish(lastActivityAt, now = Date.now()) {
  if (!lastActivityAt || !Number.isFinite(Number(lastActivityAt))) return false;
  return Number(now) - Number(lastActivityAt) >= IDLE_FINISH_THRESHOLD_MS;
}

/**
 * Resolves the authoritative start/finish timestamps and manual duration override.
 * Never invents a start time when no set or exercise timer was ever started.
 */
export function resolveSessionTiming({
  editingSession = null,
  sessionStartedAt = null,
  lastActivityAt = null,
  now = Date.now(),
  manualDurationMin = null,
  useLastActivityAsEnd = false,
} = {}) {
  const manual = Number(manualDurationMin);
  const hasManual = Number.isFinite(manual) && manual > 0;

  if (editingSession) {
    const startedAt = editingSession.startedAt || null;
    const finishedAt = hasManual && startedAt
      ? startedAt + Math.round(manual) * 60000
      : (editingSession.finishedAt || null);
    return {
      startedAt,
      finishedAt,
      manualDurationMin: hasManual ? Math.round(manual) : (editingSession.manualDurationMin || null),
    };
  }

  const startedAt = sessionStartedAt && Number.isFinite(Number(sessionStartedAt))
    ? Number(sessionStartedAt)
    : null;

  if (!startedAt) {
    return {
      startedAt: null,
      finishedAt: hasManual ? Number(now) : null,
      manualDurationMin: hasManual ? Math.round(manual) : null,
    };
  }

  const candidateEnd = useLastActivityAsEnd && lastActivityAt && Number(lastActivityAt) >= startedAt
    ? Number(lastActivityAt)
    : Number(now);

  const finishedAt = Math.max(startedAt, candidateEnd);
  return {
    startedAt,
    finishedAt,
    manualDurationMin: hasManual ? Math.round(manual) : null,
  };
}

/**
 * Formats duration for display; returns empty string when unknown (never invents a value).
 */
export function formatDurationLabel(durationMin, estimated = false) {
  const mins = Math.round(Number(durationMin) || 0);
  if (mins <= 0) return '';
  const base = mins >= 60 ? `${(mins / 60).toFixed(1)} h` : `${mins} m`;
  return estimated ? `${base} est.` : base;
}
