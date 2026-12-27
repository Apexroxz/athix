import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelRoundNotifications, hideActiveSessionNotification, scheduleRoundNotifications } from './notifications.js';
import { playBoxingBell, playTenSecClapper } from './restAudio.js';

/**
 * Session elapsed clock + interval ("WOD" / rounds) timer.
 * Starts only on the first logged set or started exercise timer (never on opening).
 */
const CLOCK_MODE_STORAGE_KEY = 'athix_clock_mode';

function loadPersistedClockMode() {
  try {
    const raw = localStorage.getItem(CLOCK_MODE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.type === 'wod' && Number.isFinite(Number(parsed.startedAt))) {
      return {
        ...parsed,
        elapsedSec: Math.max(0, Math.floor((Date.now() - Number(parsed.startedAt)) / 1000)),
      };
    }
    if (parsed.type === 'rounds' && Number.isFinite(Number(parsed.phaseEndsAt))) {
      const rem = Math.ceil((Number(parsed.phaseEndsAt) - Date.now()) / 1000);
      if (rem > -15) {
        return { ...parsed, secLeft: Math.max(0, rem) };
      }
    }
    localStorage.removeItem(CLOCK_MODE_STORAGE_KEY);
    return null;
  } catch {
    return null;
  }
}

export function useSessionClock({ editingSession, sessionStarted, freestyleMode, restSoundEnabledRef, audioCtxRef, onNotify }) {
  const [sessionStartedAt, setSessionStartedAt] = useState(() => editingSession?.startedAt || null);
  const [lastActivityAt, setLastActivityAt] = useState(() => editingSession?.finishedAt || editingSession?.startedAt || null);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [clockMode, setClockMode] = useState(() => (editingSession ? null : loadPersistedClockMode())); // null | { type: 'rounds', ... } | { type: 'wod', startedAt, elapsedSec }
  const warnedRoundRef = useRef('');

  useEffect(() => {
    try {
      if (clockMode && !editingSession) {
        localStorage.setItem(CLOCK_MODE_STORAGE_KEY, JSON.stringify(clockMode));
      } else {
        localStorage.removeItem(CLOCK_MODE_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [clockMode, editingSession]);

  useEffect(() => {
    if (editingSession) return undefined;
    if (clockMode?.type === 'rounds') {
      scheduleRoundNotifications({
        totalRounds: clockMode.totalRounds,
        workSec: clockMode.workSec,
        restSec: clockMode.restSec,
        startedAt: clockMode.startedAt || Date.now(),
      });
    } else {
      cancelRoundNotifications();
    }
    return undefined;
  }, [clockMode?.type, clockMode?.startedAt, clockMode?.totalRounds, clockMode?.workSec, clockMode?.restSec, editingSession]);

  const markActivity = useCallback((ts = Date.now()) => {
    setSessionStartedAt((prev) => (prev && Number.isFinite(Number(prev)) ? prev : ts));
    setLastActivityAt(ts);
  }, []);

  useEffect(() => {
    if (editingSession || !(sessionStarted || freestyleMode) || !sessionStartedAt) {
      setSessionElapsedSec(0);
      if (editingSession || !(sessionStarted || freestyleMode)) {
        hideActiveSessionNotification();
      }
      return undefined;
    }
    const updateElapsed = () => {
      setSessionElapsedSec(Math.max(0, Math.floor((Date.now() - Number(sessionStartedAt)) / 1000)));
    };
    updateElapsed();
    const id = setInterval(updateElapsed, 1000);
    return () => clearInterval(id);
  }, [editingSession, sessionStarted, freestyleMode, sessionStartedAt]);

  useEffect(() => {
    if (clockMode && !editingSession) {
      markActivity(clockMode.startedAt || Date.now());
    }
  }, [clockMode, editingSession, markActivity]);

  useEffect(() => {
    if (!clockMode) return undefined;
    const tickClock = () => {
      setClockMode((prev) => {
        if (!prev) return null;
        if (prev.type === 'wod') {
          return { ...prev, elapsedSec: Math.max(0, Math.floor((Date.now() - prev.startedAt) / 1000)) };
        }
        const rem = Math.max(0, Math.ceil((prev.phaseEndsAt - Date.now()) / 1000));
        if (rem > 0) {
          if (
            prev.phase === 'work' &&
            rem === 10 &&
            prev.workSec >= 30 &&
            restSoundEnabledRef.current
          ) {
            const key = `${prev.startedAt}-${prev.round}`;
            if (warnedRoundRef.current !== key) {
              warnedRoundRef.current = key;
              playTenSecClapper(audioCtxRef);
            }
          }
          return { ...prev, secLeft: rem };
        }
        if (restSoundEnabledRef.current) playBoxingBell(audioCtxRef);
        if (prev.phase === 'work') {
          return {
            ...prev,
            phase: 'rest',
            phaseEndsAt: Date.now() + prev.restSec * 1000,
            secLeft: prev.restSec,
          };
        }
        if (prev.round >= prev.totalRounds) {
          onNotify('All rounds done.');
          return null;
        }
        return {
          ...prev,
          round: prev.round + 1,
          phase: 'work',
          phaseEndsAt: Date.now() + prev.workSec * 1000,
          secLeft: prev.workSec,
        };
      });
    };
    const id = setInterval(tickClock, 500);
    return () => clearInterval(id);
  }, [clockMode?.type, audioCtxRef, onNotify, restSoundEnabledRef]);

  return {
    sessionStartedAt,
    setSessionStartedAt,
    lastActivityAt,
    setLastActivityAt,
    markActivity,
    sessionElapsedSec,
    clockMode,
    setClockMode,
  };
}
