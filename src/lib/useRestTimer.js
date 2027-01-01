import { useCallback, useEffect, useState } from 'react';
import { cancelRestNotification, scheduleRestNotification } from './notifications.js';
import { getSharedAudioContext, playRestCompleteChime } from './restAudio.js';
import { triggerHaptic } from './gymUtilities.js';

/**
 * Timestamp-based rest timer (persisted across tab switches).
 * Extracted verbatim from LogWorkout.
 */
export function useRestTimer({ setClockMode, restSoundEnabledRef, audioCtxRef }) {
  const [hasCustomRestPreset, setHasCustomRestPreset] = useState(() => {
    try {
      return localStorage.getItem('athix_rest_preset_custom') === 'true';
    } catch {
      return false;
    }
  });
  const [restPresetSec, setRestPresetSecState] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('athix_rest_preset_sec'));
      return Number.isFinite(saved) && saved > 0 ? saved : 90;
    } catch {
      return 90;
    }
  });
  const setRestPresetSec = useCallback((nextVal) => {
    setRestPresetSecState((prev) => {
      const resolved = typeof nextVal === 'function' ? nextVal(prev) : nextVal;
      // null goes back to automatic: longer after big lifts, shorter after small ones.
      if (resolved === null) {
        try {
          localStorage.removeItem('athix_rest_preset_custom');
        } catch {
          // ignore
        }
        setHasCustomRestPreset(false);
        return prev;
      }
      const num = Number(resolved);
      if (Number.isFinite(num) && num > 0) {
        try {
          localStorage.setItem('athix_rest_preset_sec', String(num));
          localStorage.setItem('athix_rest_preset_custom', 'true');
        } catch {
          // ignore
        }
        setHasCustomRestPreset(true);
        return num;
      }
      return prev;
    });
  }, []);
  const [restEndsAt, setRestEndsAt] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('athix_rest_ends_at'));
      return Number.isFinite(saved) && saved > Date.now() ? saved : null;
    } catch {
      return null;
    }
  });
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);

  const startRestTimer = useCallback(
    (seconds, nextInfo = null) => {
      if (!seconds || seconds <= 0) {
        setRestEndsAt(null);
        setRestSecondsLeft(0);
        try {
          localStorage.removeItem('athix_rest_ends_at');
        } catch {
          // ignore
        }
        cancelRestNotification();
        return;
      }
      setClockMode(null);
      if (restSoundEnabledRef.current) {
        try {
          getSharedAudioContext(audioCtxRef);
        } catch {
          // ignore audio unlock error
        }
        scheduleRestNotification(seconds, nextInfo?.exerciseName || '', nextInfo?.setNumber || 1);
      }
      const endsAt = Date.now() + seconds * 1000;
      try {
        localStorage.setItem('athix_rest_ends_at', String(endsAt));
      } catch {
        // ignore
      }
      setRestEndsAt(endsAt);
      setRestSecondsLeft(seconds);
    },
    [setClockMode, restSoundEnabledRef, audioCtxRef]
  );

  useEffect(() => {
    try {
      if (Number.isFinite(Number(restPresetSec)) && Number(restPresetSec) > 0) {
        localStorage.setItem('athix_rest_preset_sec', String(restPresetSec));
      }
    } catch {
      // ignore
    }
  }, [restPresetSec]);

  useEffect(() => {
    if (!restEndsAt) {
      setRestSecondsLeft(0);
      return;
    }
    const syncTimer = () => {
      const remaining = Math.ceil((restEndsAt - Date.now()) / 1000);
      if (remaining <= 0) {
        setRestEndsAt(null);
        setRestSecondsLeft(0);
        cancelRestNotification();
        triggerHaptic('restOver');
        if (restSoundEnabledRef.current) {
          playRestCompleteChime(audioCtxRef);
        }
      } else {
        setRestSecondsLeft(remaining);
      }
    };
    syncTimer();
    const id = setInterval(syncTimer, 250);
    document.addEventListener('visibilitychange', syncTimer);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', syncTimer);
    };
  }, [restEndsAt, audioCtxRef, restSoundEnabledRef]);

  return { restPresetSec, setRestPresetSec, hasCustomRestPreset, restEndsAt, restSecondsLeft, startRestTimer };
}
