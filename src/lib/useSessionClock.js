import { useCallback, useEffect, useState } from 'react';
import { hideActiveSessionNotification } from './notifications.js';
import { playRestCompleteChime } from './restAudio.js';

/**
 * Session elapsed clock + interval ("WOD" / rounds) timer.
 * Starts only on the first logged set or started exercise timer (never on opening).
 */
export function useSessionClock({ editingSession, sessionStarted, freestyleMode, restSoundEnabledRef, audioCtxRef, onNotify }) {
  const [sessionStartedAt, setSessionStartedAt] = useState(() => editingSession?.startedAt || null);
  const [lastActivityAt, setLastActivityAt] = useState(() => editingSession?.finishedAt || editingSession?.startedAt || null);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [clockMode, setClockMode] = useState(null); // null | { type: 'rounds', ... } | { type: 'wod', startedAt, elapsedSec }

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
        if (rem > 0) return { ...prev, secLeft: rem };
        if (restSoundEnabledRef.current) playRestCompleteChime(audioCtxRef);
        if (prev.phase === 'work') {
          return {
            ...prev,
            phase: 'rest',
            phaseEndsAt: Date.now() + prev.restSec * 1000,
            secLeft: prev.restSec,
          };
        }
        if (prev.round >= prev.totalRounds) {
          onNotify('All rounds complete!');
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
