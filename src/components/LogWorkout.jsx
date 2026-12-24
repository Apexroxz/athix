import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash, Check, SlidersHorizontal, Timer, Calendar, X, SpeakerHigh, SpeakerSlash, DotsThree, Calculator, Flame, Play, Camera } from '@phosphor-icons/react';
import { CalendarDialog, ConsistencyStrip, formatFriendlyDate } from './MinimalCalendar.jsx';
import PlateCalculatorDialog from './PlateCalculator.jsx';
import { generateWarmupSets, getNextUnfinishedSetIndex, getSoundEnabled, triggerHaptic } from '../lib/gymUtilities.js';
import {
  cancelRestNotification,
  cancelUnfinishedWorkoutReminder,
  hideActiveSessionNotification,
  scheduleRestNotification,
  scheduleUnfinishedWorkoutReminder,
  showActiveSessionNotification,
} from '../lib/notifications.js';
import { compressImageFile } from '../lib/photoUtils.js';
import { db, getSetting, rememberAliasMapping, rememberCustomExercises, saveNewProgramVersion, setSetting, toLocalDateString } from '../lib/db.js';
import { computeSessionSummary, getDisciplineMeta, getSuggestedNextDay } from '../lib/analytics.js';
import {
  convertDistanceFromKm,
  convertDistanceToKm,
  convertWeightFromKg,
  convertWeightToKg,
  formatSecondsToTime,
  getModalityMeta,
  parseTimeToSeconds,
} from '../lib/modalities.js';
import { parseCrossFitScore, parseRawSetsInput, parseWorkoutPlan } from '../lib/workoutParser.js';
import { getExerciseSubstitutes, getFocusStarterLifts, getShortExerciseName, searchExerciseCatalog, resolveMovementName } from '../lib/exerciseCatalog.js';
import { computeOverloadSuggestion } from '../lib/gymClassifier.js';

const LIFTING_MODS = ['weightlifting', 'hypertrophy', 'calisthenics'];

function getExerciseTabLabel(name) {
  const short = getShortExerciseName(name);
  const tabMap = {
    'Bench Press': 'Bench',
    'Overhead Press': 'OHP',
    'Incline Dumbbell Press': 'Incline',
    'Barbell Incline Bench Press - Medium Grip': 'Incline',
    'Romanian Deadlift': 'RDL',
    'Barbell Deadlift': 'Deadlift',
    'Barbell Squat': 'Squat',
    'Lat Pulldown': 'Pulldown',
    'Triceps Pushdown': 'Pushdown',
    'Dumbbell Bicep Curl': 'Curl',
  };
  return tabMap[short] || short;
}

function isLiftingItem(item, fallbackModality) {
  return LIFTING_MODS.includes(item.itemModality || fallbackModality);
}

function isItemCompleted(item, fallbackModality) {
  if (item?.skipped) return true;
  if (isLiftingItem(item, fallbackModality)) {
    return Array.isArray(item.sets) && item.sets.length > 0 && item.sets.every((s) => s.done);
  }
  return Boolean(item.completed);
}

function getSortedCompletedSessions(allSessions) {
  return [...allSessions]
    .filter((s) => s.status === 'completed')
    .sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0));
}

function buildInitialLoggedItem(item, fallbackModality, sortedPrev) {
  const mod = item.itemModality || fallbackModality || 'weightlifting';
  let prevMatch = null;
  for (const ps of sortedPrev) {
    const hit = (ps.items || []).find(
      (p) => (p.canonicalId && p.canonicalId === item.canonicalId) || p.name?.toLowerCase() === item.name?.toLowerCase()
    );
    if (hit) {
      prevMatch = { ...hit, prevDate: ps.localDate };
      break;
    }
  }

  if (LIFTING_MODS.includes(mod)) {
    const defaultWeightKg = item.targetWeightKg ?? prevMatch?.topWeightKg ?? 0;
    const defaultSets = Array.from({ length: item.targetSets || 3 }, (_, idx) => {
      const schemeReps = Array.isArray(item.targetRepScheme) ? item.targetRepScheme[idx] : undefined;
      return {
        weightKg: prevMatch?.sets?.[idx]?.weightKg ?? defaultWeightKg,
        reps: prevMatch?.sets?.[idx]?.reps ?? schemeReps ?? item.targetReps ?? 8,
        isWarmup: Boolean(item.isWarmup || prevMatch?.sets?.[idx]?.isWarmup),
        done: false,
      };
    });
    return {
      ...item,
      itemModality: mod,
      sets: defaultSets,
      rawQuickInput: '',
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  if (mod === 'boxing' || mod === 'hiit') {
    return {
      ...item,
      itemModality: mod,
      roundsCompleted: prevMatch?.roundsCompleted ?? item.rounds ?? 6,
      durationMin: prevMatch?.durationMin ?? (item.rounds || 6) * (item.roundMin || 3),
      rpe: prevMatch?.rpe ?? 7,
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  if (mod === 'running' || mod === 'cardio') {
    return {
      ...item,
      itemModality: mod,
      distanceKm: mod === 'running' ? (item.targetDistanceKm ?? prevMatch?.distanceKm ?? 5) : (item.targetDistanceKm ?? null),
      durationInput: prevMatch?.durationSec
        ? formatSecondsToTime(prevMatch.durationSec)
        : item.targetDurationInput || formatSecondsToTime(item.targetDurationSec ?? Math.round((item.targetDurationMin || 25) * 60)),
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  if (mod === 'crossfit') {
    return {
      ...item,
      itemModality: mod,
      scoreInput: prevMatch?.scoreDisplay || '',
      scaling: prevMatch?.scaling || 'Rx',
      touched: false,
      completed: false,
      prevMatch,
    };
  }

  return {
    ...item,
    itemModality: mod,
    durationMin: prevMatch?.durationMin ?? item.targetDurationMin ?? 15,
    touched: false,
    completed: false,
    prevMatch,
  };
}

function createInitialItemsForDay(day, allSessions) {
  const sortedPrev = getSortedCompletedSessions(allSessions);
  return (day?.items || []).map((item) => buildInitialLoggedItem(item, day.modality, sortedPrev));
}

function getSharedAudioContext(ref) {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ref.current) {
    ref.current = new Ctx();
  }
  if (ref.current.state === 'suspended') {
    ref.current.resume().catch(() => {});
  }
  return ref.current;
}

function playRestCompleteChime(audioCtxRef) {
  if (!getSoundEnabled()) return;
  try {
    const ctx = getSharedAudioContext(audioCtxRef);
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [528, 660];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.22);
    });
  } catch {
    // AudioContext blocked or unsupported
  }
}

/**
 * Number input that keeps in-progress text (including empty string) while typing so "0" does not snap back.
 */
function NumericDraftInput({
  value,
  onCommit,
  className,
  id,
  step,
  min,
  max,
  inputMode = 'decimal',
  'aria-label': ariaLabel,
}) {
  const [draft, setDraft] = useState(() => (value === 0 || Number.isFinite(value) ? String(value) : ''));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value === 0 || Number.isFinite(value) ? String(value) : '');
    }
  }, [value]);

  return (
    <input
      id={id}
      type="number"
      inputMode={inputMode}
      step={step}
      min={min}
      max={max}
      className={className}
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        focusedRef.current = true;
        if (draft === '0') {
          e.target.select();
        }
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (next.trim() !== '') {
          const parsed = Number(next);
          if (Number.isFinite(parsed)) {
            onCommit(parsed);
          }
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        const trimmed = draft.trim();
        if (trimmed === '' || !Number.isFinite(Number(trimmed))) {
          setDraft('0');
          onCommit(0);
        } else {
          const normalized = Number(trimmed);
          setDraft(String(normalized));
          onCommit(normalized);
        }
      }}
    />
  );
}

function hydrateItemsFromSession(session, weightUnit) {
  return (session.items || []).map((item) => {
    const sets = (item.sets || []).map((s) => ({ ...s, done: true }));
    const rawQuickInput = sets.length
      ? sets.map((s) => (item.isBodyweight ? `${s.reps}` : `${convertWeightFromKg(s.weightKg || 0, weightUnit)}x${s.reps}`)).join(', ')
      : '';
    return {
      ...item,
      sets,
      rawQuickInput,
      scoreInput: item.scoreDisplay || '',
      durationInput: item.durationSec ? formatSecondsToTime(item.durationSec) : item.durationInput || '',
      touched: true,
      completed: true,
    };
  });
}

export default function LogWorkout({
  activeProgram,
  allSessions,
  editingSession,
  userMemory,
  athleteProfile,
  weightUnit,
  distUnit,
  quickStartNonce = 0,
  onActiveWorkoutChange,
  onEditSession,
  onCancelEdit,
  onSessionSaved,
  onGoToStudio,
  onMemoryChanged,
  onNotify,
}) {
  const days = activeProgram?.days || [];
  const [selectedDayId, setSelectedDayId] = useState(days[0]?.id || '');
  const [freestyleMode, setFreestyleMode] = useState(false);
  const [sessionStarted, setSessionStarted] = useState(false);
  const [localDate, setLocalDate] = useState(() => toLocalDateString(new Date()));
  const [status, setStatus] = useState('completed');
  const [effortZone, setEffortZone] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState([]);
  const [showPhotos, setShowPhotos] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [expandedSetRows, setExpandedSetRows] = useState({});
  const [openNoteRows, setOpenNoteRows] = useState({});
  const [noteSheetIndex, setNoteSheetIndex] = useState(null);
  const [actionSheetIndex, setActionSheetIndex] = useState(null);
  const [partialSavePrompt, setPartialSavePrompt] = useState(null);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [keypadTarget, setKeypadTarget] = useState(null);
  const [plateCalcWeight, setPlateCalcWeight] = useState(null);
  const actionSheetRef = useRef(null);
  const noteSheetRef = useRef(null);
  const sessionMenuRef = useRef(null);
  const keypadDialogRef = useRef(null);
  const partialSaveDialogRef = useRef(null);
  const forTimeDialogRef = useRef(null);
  const [forTimePrompt, setForTimePrompt] = useState(null);
  const todayDeckRef = useRef(null);
  const [todayCardIdx, setTodayCardIdx] = useState(0);
  const [reopenedDoneRows, setReopenedDoneRows] = useState({});
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const [showAllExercises, setShowAllExercises] = useState(false);
  const [hasDraftEdits, setHasDraftEdits] = useState(false);
  const [resumeDraftInfo, setResumeDraftInfo] = useState(null);
  const [selectedWeekDate, setSelectedWeekDate] = useState(null);
  const [items, setItems] = useState([]);
  const [exercisePicker, setExercisePicker] = useState(null); // null | { mode: 'swap', index } | { mode: 'add' }
  const [swapQuery, setSwapQuery] = useState('');
  const [saving, setSaving] = useState(false);

  // Timestamp-based Rest timer (persisted across tab switches) & Screen Wake Lock
  const [restPresetSec, setRestPresetSec] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('athix_rest_preset_sec'));
      return Number.isFinite(saved) && saved > 0 ? saved : 90;
    } catch {
      return 90;
    }
  });
  const [restEndsAt, setRestEndsAt] = useState(() => {
    try {
      const saved = Number(localStorage.getItem('athix_rest_ends_at'));
      return Number.isFinite(saved) && saved > Date.now() ? saved : null;
    } catch {
      return null;
    }
  });
  const [restSecondsLeft, setRestSecondsLeft] = useState(0);
  const [sessionStartedAt, setSessionStartedAt] = useState(() => editingSession?.startedAt || Date.now());
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [clockMode, setClockMode] = useState(null); // null | { type: 'rounds', round, totalRounds, workSec, restSec, phase, phaseEndsAt, secLeft } | { type: 'wod', startedAt, elapsedSec }
  const [showTimerPresets, setShowTimerPresets] = useState(false);
  const [restSoundEnabled, setRestSoundEnabled] = useState(true);
  const restSoundEnabledRef = useRef(true);
  restSoundEnabledRef.current = restSoundEnabled;
  const audioCtxRef = useRef(null);
  const exerciseRefs = useRef([]);

  const swapDialogRef = useRef(null);
  const draftSaveTimerRef = useRef(null);
  const skipDraftSaveRef = useRef(false);
  const draftKey = freestyleMode
    ? `draft-freestyle-${localDate}`
    : activeProgram
    ? `draft-${activeProgram.id}-${selectedDayId}-${localDate}`
    : `draft-none-${localDate}`;

  useEffect(() => {
    getSetting('restSound', true).then((val) => setRestSoundEnabled(val !== false)).catch(() => {});
  }, []);

  useEffect(() => {
    const active = Boolean(editingSession || freestyleMode || sessionStarted);
    onActiveWorkoutChange?.(active);
    return () => {
      onActiveWorkoutChange?.(false);
    };
  }, [editingSession, freestyleMode, sessionStarted]);

  useEffect(() => {
    if (editingSession || !(sessionStarted || freestyleMode)) {
      setSessionElapsedSec(0);
      hideActiveSessionNotification();
      return undefined;
    }
    const updateElapsed = () => {
      setSessionElapsedSec(Math.max(0, Math.floor((Date.now() - (sessionStartedAt || Date.now())) / 1000)));
    };
    updateElapsed();
    const id = setInterval(updateElapsed, 1000);
    return () => clearInterval(id);
  }, [editingSession, sessionStarted, freestyleMode, sessionStartedAt]);

  useEffect(() => {
    if (editingSession || !(sessionStarted || freestyleMode) || items.length === 0) return;
    const doneCnt = items.filter((it) => isItemCompleted(it, displayModality)).length;
    const nextIt = items.find((it) => !isItemCompleted(it, displayModality));
    const title = freestyleMode ? 'Quick Workout' : (selectedDay?.title || 'Workout');
    const body = nextIt
      ? `${doneCnt}/${items.length} done · Next: ${getShortExerciseName(nextIt.name)}`
      : `${doneCnt}/${items.length} done · Ready to save`;
    showActiveSessionNotification({ title, body, startedAt: sessionStartedAt });
  }, [editingSession, sessionStarted, freestyleMode, items, selectedDay?.title, sessionStartedAt]);

  useEffect(() => {
    if (quickStartNonce > 0) {
      setFreestyleMode(true);
      setSessionStartedAt(Date.now());
      setSessionStarted(true);
      setExercisePicker({ mode: 'add' });
      setSwapQuery('');
    }
  }, [quickStartNonce]);

  function startRestTimer(seconds, nextInfo = null) {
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
      localStorage.setItem('athix_rest_preset_sec', String(restPresetSec));
    } catch {
      // ignore
    }
    setRestEndsAt(endsAt);
    setRestSecondsLeft(seconds);
  }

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
  }, [clockMode?.type]);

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
  }, [restEndsAt]);

  useEffect(() => {
    if (editingSession) {
      setLocalDate(editingSession.localDate);
      setStatus(editingSession.status || 'completed');
      setEffortZone(editingSession.effortZone || '');
      setNotes(editingSession.notes || '');
      setPhotos(Array.isArray(editingSession.photos) ? editingSession.photos : []);
      setShowPhotos(false);
      setItems(hydrateItemsFromSession(editingSession, weightUnit));
      setShowOptions(Boolean(editingSession.notes || editingSession.effortZone || editingSession.status !== 'completed'));
      setExpandedSetRows({});
      setReopenedDoneRows({ 0: true });
      setFocusedIndex(0);
      return;
    }
    if (days.length > 0 && !days.some((d) => d.id === selectedDayId)) {
      setSelectedDayId(days[0].id);
    }
  }, [editingSession, days, selectedDayId, weightUnit]);

  const selectedDay = useMemo(
    () => (freestyleMode ? null : days.find((d) => d.id === selectedDayId) || days[0]),
    [freestyleMode, days, selectedDayId]
  );

  useEffect(() => {
    if (editingSession) return;
    let cancelled = false;
    async function loadDraftOrInit() {
      if (freestyleMode) {
        const existingDraft = await db.drafts.get('draft-freestyle');
        if (!cancelled && existingDraft?.data?.items?.length) {
          setItems(existingDraft.data.items);
          setNotes(existingDraft.data.notes || '');
          setPhotos(Array.isArray(existingDraft.data.photos) ? existingDraft.data.photos : []);
          setStatus(existingDraft.data.status || 'completed');
          setEffortZone(existingDraft.data.effortZone || '');
          setSessionStartedAt(existingDraft.data.startedAt || Date.now());
          setFocusedIndex(0);
        } else if (!cancelled) {
          setItems([]);
          setNotes('');
          setPhotos([]);
          setStatus('completed');
          setEffortZone('');
          setSessionStartedAt(Date.now());
          setFocusedIndex(0);
        }
        setExpandedSetRows({});
        setReopenedDoneRows({});
        return;
      }
      if (!selectedDay) {
        setItems([]);
        return;
      }
      const existingDraft = await db.drafts.get(draftKey);
      if (!cancelled && existingDraft?.data?.items?.length) {
        setItems(existingDraft.data.items);
        setNotes(existingDraft.data.notes || '');
        setPhotos(Array.isArray(existingDraft.data.photos) ? existingDraft.data.photos : []);
        setStatus(existingDraft.data.status || 'completed');
        setEffortZone(existingDraft.data.effortZone || '');
        setSessionStartedAt(existingDraft.data.startedAt || Date.now());
        const firstIncomplete = existingDraft.data.items.findIndex(
          (it) => !isItemCompleted(it, selectedDay.modality)
        );
        setFocusedIndex(firstIncomplete === -1 ? 0 : firstIncomplete);
      } else if (!cancelled) {
        setItems(createInitialItemsForDay(selectedDay, allSessions));
        setNotes('');
        setPhotos([]);
        setStatus('completed');
        setEffortZone('');
        setSessionStartedAt(Date.now());
        setFocusedIndex(0);
      }
      setExpandedSetRows({});
      setReopenedDoneRows({});
    }
    loadDraftOrInit();
    return () => {
      cancelled = true;
    };
  }, [draftKey, selectedDay, freestyleMode, editingSession]);

  useEffect(() => {
    const dlg = noteSheetRef.current;
    if (!dlg) return;
    if (noteSheetIndex !== null && !dlg.open) dlg.showModal();
    if (noteSheetIndex === null && dlg.open) dlg.close();
  }, [noteSheetIndex]);

  useEffect(() => {
    let cancelled = false;
    if (editingSession || sessionStarted || freestyleMode) return undefined;
    (async () => {
      const todayStr = toLocalDateString(new Date());
      const keysToCheck = [
        `draft-freestyle-${todayStr}`,
        ...(activeProgram?.days || []).map((d) => `draft-${activeProgram.id}-${d.id}-${todayStr}`),
      ];
      for (const k of keysToCheck) {
        const d = await db.drafts.get(k).catch(() => null);
        const hasTouched =
          Boolean(d?.data?.hasEdits) ||
          d?.data?.items?.some((it) => it.touched || it.completed || it.skipped || (it.sets || []).some((s) => s.done));
        if (!cancelled && hasTouched) {
          const isFreestyle = k.startsWith('draft-freestyle-');
          const matchedDay = !isFreestyle && activeProgram
            ? (activeProgram.days || []).find((day) => `draft-${activeProgram.id}-${day.id}-${todayStr}` === k)
            : null;
          const draftItems = d?.data?.items || [];
          const doneCnt = draftItems.filter((it) => isItemCompleted(it, matchedDay?.modality || 'weightlifting')).length;
          setResumeDraftInfo({
            key: k,
            isFreestyle,
            dayId: matchedDay?.id || null,
            title: isFreestyle ? 'Quick Workout' : (matchedDay?.title || 'Workout'),
            doneCount: doneCnt,
            totalCount: draftItems.length,
          });
          return;
        }
      }
      if (!cancelled) setResumeDraftInfo(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeProgram?.id, sessionStarted, freestyleMode, editingSession]);

  useEffect(() => {
    if (editingSession || (!freestyleMode && !selectedDay) || items.length === 0 || skipDraftSaveRef.current) return;
    const flushDraft = () => {
      if (!skipDraftSaveRef.current) {
        db.drafts.put({
          key: draftKey,
          data: { items, notes, photos, status, effortZone, startedAt: sessionStartedAt, hasEdits: hasDraftEdits },
          updatedAt: Date.now(),
        });
      }
    };
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = setTimeout(flushDraft, 250);
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, [draftKey, items, notes, photos, status, effortZone, hasDraftEdits, selectedDay, freestyleMode, editingSession]);

  useEffect(() => {
    const dlg = swapDialogRef.current;
    if (!dlg) return;
    if (exercisePicker !== null && !dlg.open) dlg.showModal();
    if (exercisePicker === null && dlg.open) {
      dlg.close();
      document.documentElement.classList.remove('keyboard-open');
    }
  }, [exercisePicker]);

  useEffect(() => {
    const dlg = actionSheetRef.current;
    if (!dlg) return;
    if (actionSheetIndex !== null && !dlg.open) dlg.showModal();
    if (actionSheetIndex === null && dlg.open) dlg.close();
  }, [actionSheetIndex]);

  useEffect(() => {
    const dlg = sessionMenuRef.current;
    if (!dlg) return;
    if (sessionMenuOpen && !dlg.open) dlg.showModal();
    if (!sessionMenuOpen && dlg.open) dlg.close();
  }, [sessionMenuOpen]);

  useEffect(() => {
    const dlg = keypadDialogRef.current;
    if (!dlg) return;
    if (keypadTarget !== null && !dlg.open) dlg.showModal();
    if (keypadTarget === null && dlg.open) dlg.close();
  }, [keypadTarget]);

  useEffect(() => {
    const dlg = partialSaveDialogRef.current;
    if (!dlg) return;
    if (partialSavePrompt !== null && !dlg.open) dlg.showModal();
    if (partialSavePrompt === null && dlg.open) dlg.close();
  }, [partialSavePrompt]);

  useEffect(() => {
    const dlg = forTimeDialogRef.current;
    if (!dlg) return;
    if (forTimePrompt !== null && !dlg.open) dlg.showModal();
    if (forTimePrompt === null && dlg.open) dlg.close();
  }, [forTimePrompt]);

  const sortedPrevCompleted = useMemo(() => getSortedCompletedSessions(allSessions), [allSessions]);
  const recentPickerLifts = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const s of sortedPrevCompleted) {
      for (const it of s.items || []) {
        const key = (it.name || '').toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({ id: it.canonicalId || key, name: it.name, category: it.itemModality || s.modality });
        if (out.length >= 4) return out;
      }
    }
    return out;
  }, [sortedPrevCompleted]);

  const swapResults = useMemo(() => {
    if (swapQuery.trim()) return searchExerciseCatalog(swapQuery, 8);
    const focusLifts = getFocusStarterLifts(athleteProfile?.focuses || athleteProfile?.focus);
    const recentNames = new Set(recentPickerLifts.map((r) => r.name.toLowerCase()));
    return [...recentPickerLifts, ...focusLifts.filter((f) => !recentNames.has(f.name.toLowerCase()))].slice(0, 8);
  }, [swapQuery, recentPickerLifts, athleteProfile]);

  const swapSubstitutes = useMemo(() => {
    if (exercisePicker?.mode !== 'swap' || swapQuery.trim()) return [];
    const targetName = items[exercisePicker.index]?.name;
    return targetName ? getExerciseSubstitutes(targetName, 4) : [];
  }, [exercisePicker, swapQuery, items]);
  const suggestedNext = useMemo(() => getSuggestedNextDay(activeProgram, allSessions), [activeProgram, allSessions]);

  function getPickerPrevHint(name, canonicalId) {
    for (const ps of sortedPrevCompleted) {
      const hit = (ps.items || []).find(
        (p) => (canonicalId && p.canonicalId === canonicalId) || p.name?.toLowerCase() === name?.toLowerCase()
      );
      if (hit) {
        if (hit.sets?.length) {
          const w = convertWeightFromKg(hit.topWeightKg || 0, weightUnit);
          const reps = hit.sets[0]?.reps || 0;
          return `Last: ${w > 0 ? `${w} ${weightUnit} × ` : ''}${reps} (${formatFriendlyDate(ps.localDate)})`;
        }
        if (hit.paceSecPerKm) {
          const d = convertDistanceFromKm(hit.distanceKm || 0, distUnit);
          return `Last: ${d} ${distUnit} @ ${formatSecondsToTime(Math.round(hit.paceSecPerKm * (distUnit === 'mi' ? 1.60934 : 1)))}/${distUnit} (${formatFriendlyDate(ps.localDate)})`;
        }
        if (hit.roundsCompleted) return `Last: ${hit.roundsCompleted} rds (${formatFriendlyDate(ps.localDate)})`;
        if (hit.scoreDisplay) return `Last: ${hit.scoreDisplay} (${formatFriendlyDate(ps.localDate)})`;
        if (hit.durationMin) return `Last: ${hit.durationMin} min (${formatFriendlyDate(ps.localDate)})`;
      }
    }
    return null;
  }

  const sameDaySavedSession = useMemo(() => {
    if (editingSession || freestyleMode || !selectedDay) return null;
    return (
      [...allSessions]
        .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
        .find(
          (s) =>
            s.localDate === localDate &&
            (s.dayId === selectedDay.id || s.dayTitle === selectedDay.title)
        ) || null
    );
  }, [editingSession, freestyleMode, selectedDay, allSessions, localDate]);

  useEffect(() => {
    if (!activeProgram && !editingSession && allSessions.length === 0 && items.length === 0 && !exercisePicker) {
      setFreestyleMode(false);
    }
  }, [activeProgram, editingSession, allSessions.length, items.length, exercisePicker]);

  if (!editingSession && !freestyleMode && (!activeProgram || days.length === 0)) {
    return (
      <section>
        <h2 className="sheet-title" style={{ marginBlockEnd: '0.4rem' }}>
          {athleteProfile?.name ? `Start logging, ${athleteProfile.name}` : 'Start logging'}
        </h2>
        <p className="muted" style={{ marginBlockEnd: '1rem' }}>
          No plan required — start a quick workout and pick exercises as you go, or add a workout plan once.
        </p>
        <div className="toolbar">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setFreestyleMode(true);
              setExercisePicker({ mode: 'add' });
              setSwapQuery('');
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Quick Workout (No Plan)
          </button>
          <button type="button" className="btn" onClick={onGoToStudio}>
            Add a Plan
          </button>
        </div>
      </section>
    );
  }

  if (!editingSession && !freestyleMode && !sessionStarted && activeProgram && days.length > 0) {
    const suggestedIdx = Math.max(
      0,
      days.findIndex((d) => d.id === suggestedNext?.day?.id)
    );
    const orderedDays =
      suggestedIdx > 0
        ? [...days.slice(suggestedIdx), ...days.slice(0, suggestedIdx)]
        : days;
    const safeIdx = Math.min(todayCardIdx, orderedDays.length - 1);

    const scrollToCard = (idx) => {
      setTodayCardIdx(idx);
      const deck = todayDeckRef.current;
      if (deck && deck.children[idx]) {
        deck.children[idx].scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' });
      }
    };

    const nextDay = orderedDays[0];
    const otherDays = orderedDays.slice(1);
    const nextDayMods = Array.from(
      new Set((nextDay.items || []).map((it) => getDisciplineMeta(it.itemModality || nextDay.modality).label))
    );
    const now = new Date();
    const dow = (now.getDay() + 6) % 7;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - dow);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const weekStartStr = toLocalDateString(weekStart);
    const weekEndStr = toLocalDateString(weekEnd);
    const lastWorkout = sortedPrevCompleted[0] || null;
    const selectedDaySessions = selectedWeekDate
      ? (allSessions || []).filter((s) => s.localDate === selectedWeekDate)
      : [];
    const showLastPrefix =
      suggestedNext?.lastDayTitle &&
      (orderedDays.length > 1 || suggestedNext.lastDayTitle !== nextDay.title);

    return (
      <section aria-labelledby="start-session-heading" style={{ display: 'grid', gap: '1rem', maxWidth: '100%' }}>
        {resumeDraftInfo && (
          <div className="bento-card" style={{ border: '2px solid var(--signal)', padding: '0.9rem' }} role="status">
            <div className="field-label" style={{ color: 'var(--signal)', marginBlockEnd: '0.2rem' }}>
              In-progress workout
            </div>
            <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{resumeDraftInfo.title}</div>
            <div className="small muted" style={{ marginBlockEnd: '0.65rem' }}>
              {resumeDraftInfo.doneCount} / {resumeDraftInfo.totalCount} movements done
            </div>
            <div className="btn-grid-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (resumeDraftInfo.isFreestyle) {
                    setFreestyleMode(true);
                  } else if (resumeDraftInfo.dayId) {
                    setSelectedDayId(resumeDraftInfo.dayId);
                    setFreestyleMode(false);
                  }
                  setSessionStarted(true);
                }}
              >
                Resume
              </button>
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={async () => {
                  await db.drafts.delete(resumeDraftInfo.key).catch(() => {});
                  cancelUnfinishedWorkoutReminder();
                  setResumeDraftInfo(null);
                  onNotify('Discarded draft.');
                }}
              >
                Discard
              </button>
            </div>
          </div>
        )}

        <div className="bento-card hero-card">
          <div className="small muted" style={{ marginBlockEnd: '0.2rem', display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span>
              {showLastPrefix
                ? `Next up · Last: ${suggestedNext.lastDayTitle}`
                : `Next up · ${activeProgram.name}`}
            </span>
            {nextDayMods.length > 1 && <span>{nextDayMods.join(' · ')}</span>}
          </div>
          <h2 id="start-session-heading" className="sheet-title" style={{ marginBlockEnd: '0.35rem', overflowWrap: 'anywhere' }}>
            {nextDay.title}
          </h2>
          <p className="small muted" style={{ marginBlockEnd: '0.85rem' }}>
            {(nextDay.items || []).slice(0, 4).map((it) => getShortExerciseName(it.name)).join(' · ')}
            {(nextDay.items || []).length > 4 ? ` +${nextDay.items.length - 4} more` : ''}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            onClick={() => {
              setSelectedDayId(nextDay.id);
              setFreestyleMode(false);
              setSessionStartedAt(Date.now());
              setSessionStarted(true);
            }}
          >
            <Play size={15} weight="fill" aria-hidden="true" />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {nextDay.title.length > 26 ? 'Start Workout' : `Start ${nextDay.title}`}
            </span>
          </button>
        </div>

        <div className="bento-card" style={{ padding: '0.85rem' }}>
          {otherDays.length > 0 && (
            <>
              <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>Pick another day</div>
              <div style={{ display: 'grid', gap: '0.45rem', marginBlockEnd: '0.65rem' }}>
                {otherDays.map((day) => (
                  <button
                    key={day.id}
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'space-between', background: 'var(--bg)', gap: '0.5rem' }}
                    onClick={() => {
                      setSelectedDayId(day.id);
                      setFreestyleMode(false);
                      setSessionStartedAt(Date.now());
                      setSessionStarted(true);
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{day.title}</span>
                    <span className="small muted" style={{ flexShrink: 0 }}>
                      {(day.items || []).length} {(day.items || []).length === 1 ? 'exercise' : 'exercises'}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
          <button
            type="button"
            className="btn"
            style={{ width: '100%', background: 'var(--bg)' }}
            onClick={() => {
              setFreestyleMode(true);
              setSessionStartedAt(Date.now());
              setSessionStarted(true);
              setExercisePicker({ mode: 'add' });
              setSwapQuery('');
            }}
          >
            <Plus size={15} aria-hidden="true" />
            Quick Workout
          </button>
        </div>

        <div className="bento-card" style={{ padding: '0.85rem' }}>
          <div className="field-label" style={{ marginBlockEnd: '0.35rem' }}>This week</div>
          <ConsistencyStrip
            startStr={weekStartStr}
            endStr={weekEndStr}
            allSessions={allSessions}
            selectedDate={selectedWeekDate}
            onSelectDate={setSelectedWeekDate}
          />
          {selectedWeekDate && (
            <div style={{ marginBlockStart: '0.65rem', padding: '0.6rem 0.75rem', borderRadius: '14px', background: 'var(--surface-subtle)' }}>
              <div className="small" style={{ fontWeight: 700 }}>{formatFriendlyDate(selectedWeekDate)}</div>
              {selectedDaySessions.length > 0 ? (
                selectedDaySessions.map((s) => (
                  <div key={s.id} className="small muted">
                    {s.dayTitle} · {(s.items || []).slice(0, 3).map((it) => getShortExerciseName(it.name)).join(', ')}
                  </div>
                ))
              ) : (
                <div className="small muted">Rest day — no workout logged.</div>
              )}
            </div>
          )}
          {lastWorkout && (
            <div style={{ marginBlockStart: '0.75rem', paddingBlockStart: '0.65rem', borderBlockStart: '1px solid var(--border)' }}>
              <div className="field-label" style={{ marginBlockEnd: '0.2rem' }}>Last workout</div>
              <div style={{ fontWeight: 700 }}>{lastWorkout.dayTitle} · {formatFriendlyDate(lastWorkout.localDate)}</div>
              <div className="small muted">
                {(lastWorkout.items || []).slice(0, 3).map((it) => getShortExerciseName(it.name)).join(' · ')}
                {lastWorkout.metrics?.totalVolumeKg > 0
                  ? ` · ${convertWeightFromKg(lastWorkout.metrics.totalVolumeKg, weightUnit).toLocaleString()} ${weightUnit}`
                  : ''}
                {lastWorkout.metrics?.totalDistanceKm > 0
                  ? ` · ${convertDistanceFromKm(lastWorkout.metrics.totalDistanceKm, distUnit)} ${distUnit}`
                  : ''}
              </div>
            </div>
          )}
        </div>
      </section>
    );
  }

  const displayTitle = editingSession
    ? `Edit: ${editingSession.dayTitle}`
    : freestyleMode
    ? 'Quick Workout'
    : selectedDay?.title;
  const displayModality = editingSession?.modality || (freestyleMode ? (items[0]?.itemModality || 'weightlifting') : selectedDay?.modality);
  const dayMeta = getModalityMeta(displayModality);

  function advanceFocusIfDone(nextItems, changedIdx) {
    const item = nextItems[changedIdx];
    if (item?.supersetGroup) {
      const partnerIdx =
        nextItems.findIndex((it, idx) => idx > changedIdx && it.supersetGroup === item.supersetGroup && !isItemCompleted(it, displayModality)) !== -1
          ? nextItems.findIndex((it, idx) => idx > changedIdx && it.supersetGroup === item.supersetGroup && !isItemCompleted(it, displayModality))
          : nextItems.findIndex((it, idx) => idx !== changedIdx && it.supersetGroup === item.supersetGroup && !isItemCompleted(it, displayModality));
      if (partnerIdx !== -1) {
        setFocusedIndex(partnerIdx);
        setTimeout(() => exerciseRefs.current[partnerIdx]?.focus(), 30);
        return;
      }
    }
    if (!isItemCompleted(item, displayModality)) return;
    setReopenedDoneRows((prev) => ({ ...prev, [changedIdx]: false }));
    const nextIncomplete = nextItems.findIndex(
      (it, idx) => idx > changedIdx && !isItemCompleted(it, displayModality)
    );
    const targetIdx =
      nextIncomplete !== -1
        ? nextIncomplete
        : nextItems.findIndex((it) => !isItemCompleted(it, displayModality));
    if (targetIdx !== -1) {
      setFocusedIndex(targetIdx);
      setTimeout(() => exerciseRefs.current[targetIdx]?.focus(), 30);
    } else {
      setTimeout(() => exerciseRefs.current[changedIdx]?.focus(), 30);
    }
  }

  function updateItem(idx, patch, shouldAdvance = false) {
    setItems((prev) => {
      const next = prev.map((it, i) => (i === idx ? { ...it, ...patch } : it));
      if (shouldAdvance) {
        setTimeout(() => advanceFocusIfDone(next, idx), 0);
      }
      return next;
    });
  }

  function formatSetsToRaw(setsList, isBodyweight) {
    return (setsList || [])
      .map((s) => (isBodyweight ? `${s.reps}` : `${convertWeightFromKg(s.weightKg || 0, weightUnit)}x${s.reps}`))
      .join(', ');
  }

  function applyQuickRaw(idx, rawValue) {
    const target = items[idx];
    const parsedSets = parseRawSetsInput(
      rawValue,
      weightUnit,
      target.sets?.[0]?.weightKg || target.targetWeightKg || 0,
      target.isBodyweight
    );
    if (parsedSets.length > 0) {
      const marked = parsedSets.map((s, sIdx) => ({
        ...s,
        isWarmup: Boolean(target.sets?.[sIdx]?.isWarmup || target.isWarmup),
        done: true,
      }));
      updateItem(idx, { sets: marked, rawQuickInput: rawValue, touched: true });
    } else {
      updateItem(idx, { rawQuickInput: rawValue, touched: rawValue.trim().length > 0 });
    }
  }

  function toggleSetDone(idx, sIdx) {
    const item = items[idx];
    const targetSet = item.sets[sIdx];
    const nowDone = !targetSet.done;
    const nextSets = item.sets.map((s, k) => (k === sIdx ? { ...s, done: nowDone } : s));
    if (nowDone) {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(25);
      }
      startRestTimer(restPresetSec);
    }
    updateItem(
      idx,
      {
        sets: nextSets,
        rawQuickInput: formatSetsToRaw(nextSets.filter((s) => s.done), item.isBodyweight),
        touched: nextSets.some((s) => s.done) || item.touched,
      },
      nowDone
    );
  }

  function adjustSetField(idx, sIdx, field, delta) {
    const item = items[idx];
    const nextSets = item.sets.map((s, k) => {
      if (k !== sIdx) return s;
      if (field === 'weight') {
        const currentDisp = convertWeightFromKg(s.weightKg || 0, weightUnit);
        const nextDisp = Math.max(0, Number((currentDisp + delta).toFixed(1)));
        return { ...s, weightKg: convertWeightToKg(nextDisp, weightUnit), edited: true };
      }
      return { ...s, reps: Math.max(0, (Number(s.reps) || 0) + delta), edited: true };
    });
    updateItem(idx, {
      sets: nextSets,
      rawQuickInput: formatSetsToRaw(nextSets, item.isBodyweight),
      touched: true,
    });
  }

  async function handlePickExercise(newName, applyMode) {
    if (!exercisePicker) return;
    const trimmed = String(newName || '').trim();
    if (!trimmed) return;
    if (!/[a-zA-Z]/.test(trimmed)) {
      onNotify('Enter a valid exercise name (with letters).');
      return;
    }

    const parsed = parseWorkoutPlan(trimmed, { defaultUnit: weightUnit, userMemory });
    const parsedItem = parsed.days?.[0]?.items?.[0];
    const fallbackMod = editingSession?.modality || (freestyleMode ? 'weightlifting' : selectedDay?.modality) || 'weightlifting';
    const resolved = resolveMovementName(parsedItem?.name || trimmed);

    if (exercisePicker.mode === 'swap') {
      const targetIdx = exercisePicker.index;
      const existing = items[targetIdx];
      const templateItem = {
        ...(parsedItem || {}),
        id: existing?.id || `ex-swap-${Date.now()}`,
        name: resolved.canonicalName,
        canonicalId: resolved.canonicalId,
        itemModality: parsedItem?.itemModality || existing?.itemModality || fallbackMod,
        targetSets: parsedItem?.targetSets || existing?.targetSets || 3,
        targetReps: parsedItem?.targetReps || existing?.targetReps || 8,
      };
      const swappedLogged = {
        ...buildInitialLoggedItem(templateItem, fallbackMod, sortedPrevCompleted),
        touched: true,
      };
      setItems((prev) => prev.map((it, i) => (i === targetIdx ? swappedLogged : it)));
      setHasDraftEdits(true);
      setExpandedSetRows((p) => ({ ...p, [targetIdx]: false }));

      // Adaptive learning: remember user mapping when swapping a custom phrase to a DB movement
      if (existing?.name && existing.name.toLowerCase() !== resolved.canonicalName.toLowerCase() && resolved.matchedFromDb) {
        rememberAliasMapping(existing.name, resolved)
          .then(() => onMemoryChanged && onMemoryChanged())
          .catch(() => {});
      }
      if (!resolved.matchedFromDb) {
        rememberCustomExercises([
          {
            name: resolved.canonicalName,
            canonicalId: resolved.canonicalId,
            category: templateItem.itemModality,
          },
        ])
          .then(() => onMemoryChanged && onMemoryChanged())
          .catch(() => {});
      }

      if (applyMode === 'program' && activeProgram && selectedDay && !editingSession && !freestyleMode) {
        const updatedDays = activeProgram.days.map((d) =>
          d.id === selectedDay.id
            ? {
                ...d,
                items: d.items.map((it, i) => (i === targetIdx ? templateItem : it)),
              }
            : d
        );
        await db.programs.update(activeProgram.id, { days: updatedDays });
        onNotify(`Updated plan to ${resolved.canonicalName}.`);
      } else {
        onNotify(`Swapped to ${resolved.canonicalName} for this session.`);
      }
    } else if (exercisePicker.mode === 'add') {
      const templateItem = {
        ...(parsedItem || {}),
        id: `ex-extra-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: resolved.canonicalName,
        canonicalId: resolved.canonicalId,
        itemModality: parsedItem?.itemModality || fallbackMod,
        targetSets: parsedItem?.targetSets || 3,
        targetReps: parsedItem?.targetReps || 8,
      };
      const newLogged = {
        ...buildInitialLoggedItem(templateItem, fallbackMod, sortedPrevCompleted),
        touched: true,
      };
      const newIndex = items.length;
      setItems([...items, newLogged]);
      setHasDraftEdits(true);
      setFocusedIndex(newIndex);
      setReopenedDoneRows((p) => ({ ...p, [newIndex]: true }));

      if (!resolved.matchedFromDb) {
        rememberCustomExercises([
          {
            name: resolved.canonicalName,
            canonicalId: resolved.canonicalId,
            category: templateItem.itemModality,
          },
        ])
          .then(() => onMemoryChanged && onMemoryChanged())
          .catch(() => {});
      }

      if (applyMode === 'program' && activeProgram && selectedDay && !editingSession && !freestyleMode) {
        const updatedDays = activeProgram.days.map((d) =>
          d.id === selectedDay.id ? { ...d, items: [...d.items, templateItem] } : d
        );
        await db.programs.update(activeProgram.id, { days: updatedDays });
        onNotify(`Added ${resolved.canonicalName} to today & plan.`);
      } else {
        onNotify(`Added ${resolved.canonicalName} for this session.`);
      }
    }

    setExercisePicker(null);
    setSwapQuery('');
  }

  async function handleSaveSession(forcePartial = false) {
    const anyTouched = items.some((it) => it.touched || it.completed || it.skipped || (it.sets || []).some((s) => s.done));
    if (!editingSession && !anyTouched) {
      onNotify('Tap ✓ on a set or block (or enter numbers) before saving.');
      return;
    }

    if (!editingSession && !forcePartial) {
      let unfinishedCount = 0;
      for (const it of items) {
        if (it.skipped) continue;
        if (isLiftingItem(it, displayModality)) {
          unfinishedCount += (it.sets || []).filter((s) => !s.isWarmup && !s.done).length;
        } else if (!it.completed) {
          unfinishedCount += 1;
        }
      }
      if (unfinishedCount > 0) {
        setPartialSavePrompt(unfinishedCount);
        return;
      }
    }
    setPartialSavePrompt(null);

    setSaving(true);
    try {
      const activeItems = editingSession
        ? items
        : items.filter((it) => it.touched || it.completed || it.skipped || (it.sets || []).some((s) => s.done));

      const preparedItems = activeItems.map((item) => {
        if (isLiftingItem(item, displayModality)) {
          const checkedSets = (item.sets || []).filter((s) => s.done);
          const editedSets = (item.sets || []).filter((s) => s.edited);
          const finalSets =
            checkedSets.length > 0 ? checkedSets : editedSets.length > 0 ? editedSets : item.sets || [];
          return { ...item, sets: finalSets };
        }
        if (item.itemModality === 'crossfit') {
          const cf = parseCrossFitScore(item.scoreInput, item.wodFormat);
          return {
            ...item,
            scoreDisplay: cf?.display || item.scoreInput || 'Completed',
            numericScore: cf?.numericScore ?? null,
            scoreDirection: cf?.direction || 'higher_is_better',
          };
        }
        if (item.itemModality === 'running' || item.itemModality === 'cardio') {
          const secs = parseTimeToSeconds(item.durationInput);
          return {
            ...item,
            durationSec: secs ?? (item.targetDurationMin || 25) * 60,
          };
        }
        return item;
      });

      const finishedAt = editingSession?.finishedAt || Date.now();
      const startedAt = editingSession?.startedAt || sessionStartedAt || finishedAt;
      const { items: computedItems, metrics } = computeSessionSummary(
        preparedItems,
        editingSession && (!editingSession.startedAt || !editingSession.finishedAt)
          ? null
          : { startedAt, finishedAt }
      );

      // Persist any custom movements (not in built-in catalog) so they appear in future searches
      rememberCustomExercises(computedItems)
        .then(() => onMemoryChanged && onMemoryChanged())
        .catch(() => {});

      // Distinct PR haptic feedback when beating an all-time best Est. 1RM
      const hitPr = computedItems.some((it) => {
        if (!(it.est1RMKg > 0)) return false;
        const priors = allSessions
          .filter((s) => s.status === 'completed' && (!editingSession || s.id !== editingSession.id))
          .flatMap((s) => s.items || [])
          .filter((p) => (p.canonicalId && p.canonicalId === it.canonicalId) || p.name?.toLowerCase() === it.name?.toLowerCase());
        return priors.length > 0 && priors.every((p) => it.est1RMKg > (p.est1RMKg || 0));
      });
      if (hitPr) {
        triggerHaptic('pr');
      }

      if (editingSession) {
        await db.sessions.update(editingSession.id, {
          localDate,
          status,
          effortZone,
          notes: notes.trim(),
          photos,
          startedAt: editingSession.startedAt || null,
          finishedAt: editingSession.finishedAt || null,
          items: computedItems,
          metrics,
        });
        onNotify(`Updated ${editingSession.dayTitle}.`);
        await onSessionSaved(editingSession.id);
        return;
      }

      const savedId = await db.sessions.add({
        localDate,
        timestamp: finishedAt,
        startedAt,
        finishedAt,
        programId: freestyleMode ? null : activeProgram.id,
        programVersion: freestyleMode ? null : activeProgram.version,
        dayId: freestyleMode ? 'freestyle' : selectedDay.id,
        dayTitle: freestyleMode ? 'Quick Workout' : selectedDay.title,
        modality: freestyleMode ? (computedItems[0]?.itemModality || 'weightlifting') : selectedDay.modality,
        status,
        effortZone,
        notes: notes.trim(),
        photos,
        items: computedItems,
        metrics,
      });

      skipDraftSaveRef.current = true;
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      await db.drafts.delete(draftKey);
      cancelUnfinishedWorkoutReminder();
      hideActiveSessionNotification();
      onNotify(`Saved ${freestyleMode ? 'Quick Workout' : selectedDay.title}.`);
      setFreestyleMode(false);
      await onSessionSaved(savedId);
    } finally {
      setSaving(false);
    }
  }

  const completedCount = items.filter((it) => isItemCompleted(it, displayModality)).length;
  const activeDisciplines = (() => {
    const map = new Map();
    for (const it of items) {
      const d = getDisciplineMeta(it.itemModality || displayModality);
      if (!map.has(d.key)) map.set(d.key, d.label);
    }
    return Array.from(map.values());
  })();
  const isHybridSession = activeDisciplines.length > 1;
  const weightStep = weightUnit === 'lbs' ? 5 : 2.5;

  function closeExercisePicker() {
    setExercisePicker(null);
    if (freestyleMode && items.length === 0) {
      setFreestyleMode(false);
      setSessionStarted(false);
    }
  }

  return (
    <section aria-labelledby="today-heading" style={{ paddingBlockEnd: restSecondsLeft > 0 ? '9.5rem' : '2rem' }}>
      {clockMode && (
        <div className="pinned-rest-bar" role="status" aria-live="polite">
          <span className="num" style={{ fontWeight: 700 }}>
            {clockMode.type === 'wod'
              ? `Stopwatch ${formatSecondsToTime(clockMode.elapsedSec)}`
              : `Rd ${clockMode.round}/${clockMode.totalRounds} · ${clockMode.phase === 'work' ? 'WORK' : 'REST'} ${formatSecondsToTime(clockMode.secLeft)}`}
          </span>
          <button type="button" className="btn btn-sm" onClick={() => setClockMode(null)}>
            Stop
          </button>
        </div>
      )}

      {restSecondsLeft > 0 && (
        <div className="docked-rest-bar" role="status" aria-live="polite">
          <div>
            <div className="small" style={{ color: '#C5CAD8', lineHeight: 1.1 }}>Rest</div>
            <div className="num" style={{ fontSize: '1.75rem', lineHeight: 1 }}>{formatSecondsToTime(restSecondsLeft)}</div>
          </div>
          <div className="toolbar" style={{ gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#2A3248', color: '#FFFFFF' }}
              onClick={() => startRestTimer(restSecondsLeft + 30)}
            >
              +30 s
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: '#F5C518', color: '#0E1424' }}
              onClick={() => startRestTimer(0)}
            >
              Skip
            </button>
          </div>
        </div>
      )}

      <div className="sheet-header" style={{ marginBlockEnd: '0.45rem', alignItems: 'center', gap: '0.5rem', flexWrap: 'nowrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 auto' }}>
          <h2
            id="today-heading"
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.85rem',
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: '-0.02em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {displayTitle}
          </h2>
          <p className="small muted num" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {!editingSession ? `${formatSecondsToTime(sessionElapsedSec)} · ` : ''}
            {items.length > 0 ? `Exercise ${Math.min(focusedIndex + 1, items.length)} of ${items.length}` : dayMeta.label}
            {isHybridSession ? ` · ${activeDisciplines.join(' · ')}` : ''}
            {status === 'deload' ? ' · Light Day' : ''}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.35rem', flexShrink: 0 }}>
          {!editingSession && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ whiteSpace: 'nowrap' }}
              onClick={() => {
                setSessionStarted(false);
                setFreestyleMode(false);
              }}
            >
              ← Today
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            aria-label="Session tools, rest timer, and options"
            style={{ background: 'var(--surface)', whiteSpace: 'nowrap' }}
            onClick={() => setSessionMenuOpen(true)}
          >
            <SlidersHorizontal size={16} weight="bold" aria-hidden="true" />
            <span>Session</span>
          </button>
        </div>
      </div>

      {items.length > 0 && (
        <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', marginBlockEnd: '0.55rem' }}>
          <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', flex: 1, minWidth: 0, scrollbarWidth: 'none' }}>
            {items.map((it, eIdx) => {
              const isCurr = !showAllExercises && focusedIndex === eIdx;
              const shortName = getExerciseTabLabel(it.name);
              return (
                <button
                  key={it.id || eIdx}
                  type="button"
                  className="btn btn-sm"
                  style={{
                    flex: '0 0 auto',
                    minBlockSize: '48px',
                    padding: '0.3rem 0.65rem',
                    fontSize: '0.875rem',
                    background: isCurr ? 'var(--signal)' : 'var(--surface)',
                    color: isCurr ? '#ffffff' : 'var(--text)',
                    whiteSpace: 'nowrap',
                  }}
                  onClick={() => {
                    setShowAllExercises(false);
                    setFocusedIndex(eIdx);
                    const setsArr = it.sets || [];
                    const firstUndone = setsArr.findIndex((s) => !s.done);
                    setActiveSetIndex(firstUndone >= 0 ? firstUndone : 0);
                  }}
                >
                  {shortName}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{
              flexShrink: 0,
              minBlockSize: '48px',
              padding: '0.3rem 0.65rem',
              fontSize: '0.875rem',
              background: showAllExercises ? 'var(--signal)' : 'var(--surface)',
              color: showAllExercises ? '#ffffff' : 'var(--text)',
              whiteSpace: 'nowrap',
            }}
            onClick={() => setShowAllExercises((v) => !v)}
          >
            {showAllExercises ? 'One at a time' : 'All exercises'}
          </button>
        </div>
      )}

      {!showAllExercises && items[focusedIndex] && LIFTING_MODS.includes(items[focusedIndex].itemModality || displayModality) ? (() => {
        const activeItem = items[focusedIndex];
        const setsArr = activeItem.sets || [];
        const safeSetIdx = Math.min(activeSetIndex, Math.max(0, setsArr.length - 1));
        const currSet = setsArr[safeSetIdx] || { weightKg: 0, reps: 8, done: false };
        const dispWeight = convertWeightFromKg(currSet.weightKg || 0, weightUnit);
        const prev = activeItem.prevMatch;
        const lastSet = prev?.sets?.[safeSetIdx] || prev?.sets?.[0];
        const lastHint = lastSet
          ? `last time ${activeItem.isBodyweight ? '' : `${convertWeightFromKg(lastSet.weightKg || 0, weightUnit)} ${weightUnit} × `}${lastSet.reps}`
          : 'first session';

        const adjustWeight = (delta) => {
          const nextDisp = Math.max(0, Number((dispWeight + delta).toFixed(1)));
          const nextKg = convertWeightToKg(nextDisp, weightUnit);
          const nextSets = setsArr.map((s, si) => (si === safeSetIdx ? { ...s, weightKg: nextKg, edited: true } : s));
          updateItem(focusedIndex, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, false), touched: true });
        };

        const adjustReps = (delta) => {
          const nextReps = Math.max(0, (Number(currSet.reps) || 0) + delta);
          const nextSets = setsArr.map((s, si) => (si === safeSetIdx ? { ...s, reps: nextReps, edited: true } : s));
          updateItem(focusedIndex, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, false), touched: true });
        };

        return (
          <div style={{ display: 'grid', gap: '0.5rem', marginBlockEnd: '0.75rem' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', minWidth: 0 }}>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.15rem', fontWeight: 700, lineHeight: 1.05 }}>
                    {getShortExerciseName(activeItem.name)}
                  </div>
                  {activeItem.supersetGroup && (
                    <span className="pill" style={{ fontSize: '0.72rem', padding: '0.12rem 0.45rem' }}>
                      SS {activeItem.supersetGroup}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Options for ${getShortExerciseName(activeItem.name)}`}
                  onClick={() => setActionSheetIndex(focusedIndex)}
                >
                  Options
                </button>
              </div>
              <div className="muted" style={{ fontSize: '0.9rem', marginBlockStart: '0.15rem' }}>
                {activeItem.skipped ? (
                  'Skipped'
                ) : (
                  <>
                    Set {safeSetIdx + 1} of {setsArr.length}
                    {activeItem.targetPercent != null ? ` · @ ${activeItem.targetPercent}%` : ''}
                    {Array.isArray(activeItem.targetRepScheme) && activeItem.targetRepScheme.length > 0 ? ` · ${activeItem.targetRepScheme.join('/')}` : ''}
                    {` · ${lastHint}`}
                  </>
                )}
              </div>
            </div>

            {activeItem.skipped ? (
              <div className="bento-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                <span className="muted">Skipped for this session</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => updateItem(focusedIndex, { skipped: false, touched: true })}
                >
                  Unskip
                </button>
              </div>
            ) : (
              <>

            <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }} role="group" aria-label="Set progress">
              {setsArr.map((s, si) => (
                <button
                  key={si}
                  type="button"
                  aria-label={`Select set ${si + 1}`}
                  onClick={() => setActiveSetIndex(si)}
                  style={{
                    flex: 1,
                    height: '8px',
                    minBlockSize: '8px',
                    padding: 0,
                    border: 0,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: s.done ? '#157A4B' : si === safeSetIdx ? '#2F5BFF' : '#D8DDE9',
                  }}
                />
              ))}
            </div>

            {!activeItem.isBodyweight && (
              <div className="bento-card" style={{ padding: '0.65rem 0.9rem' }}>
                <div className="small muted" style={{ marginBlockEnd: '0.2rem' }}>
                  {activeItem.isAddedWeight
                    ? `Added weight, ${weightUnit} (tap number to type)`
                    : activeItem.targetPercent != null
                    ? `Weight, ${weightUnit} · Target ${activeItem.targetPercent}%`
                    : `Weight, ${weightUnit} (tap number to type)`}
                </div>
                <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    aria-label="Decrease weight"
                    onClick={() => {
                      adjustWeight(-weightStep);
                    }}
                    style={{
                      width: '54px',
                      height: '54px',
                      borderRadius: '14px',
                      border: 0,
                      background: 'var(--bg)',
                      color: 'var(--text)',
                      fontSize: '1.6rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeypadTarget({ idx: focusedIndex, setIdx: safeSetIdx, weightDisplay: String(dispWeight), reps: String(currSet.reps ?? 0), isBodyweight: Boolean(activeItem.isBodyweight) })}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      background: 'transparent',
                      border: 0,
                      textAlign: 'center',
                      fontFamily: 'var(--font-display)',
                      fontSize: '3.4rem',
                      fontWeight: 700,
                      lineHeight: 1,
                      color: 'var(--text)',
                      cursor: 'pointer',
                    }}
                  >
                    {activeItem.isAddedWeight && dispWeight > 0 ? `+${dispWeight}` : dispWeight}
                  </button>
                  <button
                    type="button"
                    aria-label="Increase weight"
                    onClick={() => {
                      adjustWeight(weightStep);
                    }}
                    style={{
                      width: '54px',
                      height: '54px',
                      borderRadius: '14px',
                      border: 0,
                      background: 'var(--bg)',
                      color: 'var(--text)',
                      fontSize: '1.6rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <div className="bento-card" style={{ padding: '0.65rem 0.9rem' }}>
              <div className="small muted" style={{ marginBlockEnd: '0.2rem' }}>
                {activeItem.isTimedHold ? 'Hold (seconds)' : 'Reps'}
              </div>
              <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center' }}>
                <button
                  type="button"
                  aria-label="Decrease reps"
                  onClick={() => {
                    adjustReps(-1);
                  }}
                  style={{
                    width: '54px',
                    height: '54px',
                    borderRadius: '14px',
                    border: 0,
                    background: 'var(--bg)',
                    color: 'var(--text)',
                    fontSize: '1.6rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => setKeypadTarget({ idx: focusedIndex, setIdx: safeSetIdx, weightDisplay: String(dispWeight), reps: String(currSet.reps ?? 0), isBodyweight: Boolean(activeItem.isBodyweight) })}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    background: 'transparent',
                    border: 0,
                    textAlign: 'center',
                    fontFamily: 'var(--font-display)',
                    fontSize: '3.4rem',
                    fontWeight: 700,
                    lineHeight: 1,
                    color: 'var(--text)',
                    cursor: 'pointer',
                  }}
                >
                  {activeItem.isTimedHold ? `${currSet.reps || 0}s` : currSet.reps || 0}
                </button>
                <button
                  type="button"
                  aria-label="Increase reps"
                  onClick={() => {
                    adjustReps(1);
                  }}
                  style={{
                    width: '54px',
                    height: '54px',
                    borderRadius: '14px',
                    border: 0,
                    background: 'var(--bg)',
                    color: 'var(--text)',
                    fontSize: '1.6rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  +
                </button>
              </div>
            </div>

            <button
              type="button"
              className={`btn ${completedCount < items.length ? 'btn-primary' : ''}`}
              style={{ width: '100%', height: '54px', fontSize: '1.25rem', fontFamily: 'var(--font-display)', fontWeight: 700, justifyContent: 'center' }}
              onClick={() => {
                triggerHaptic('setDone');
                const loggedSet = setsArr[safeSetIdx] || { weightKg: 0, reps: 8 };
                const nextSets = setsArr.map((s, si) => {
                  if (si === safeSetIdx) return { ...s, done: true };
                  if (si > safeSetIdx && !s.done && !s.edited && (s.weightKg || 0) === 0) {
                    return { ...s, weightKg: loggedSet.weightKg || 0, reps: loggedSet.reps || s.reps };
                  }
                  return s;
                });
                updateItem(focusedIndex, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, false), touched: true });
                const nextUndone = getNextUnfinishedSetIndex(nextSets, safeSetIdx);
                const nextExName = nextUndone >= 0 ? activeItem.name : items[focusedIndex + 1]?.name || activeItem.name;
                const nextSetNum = nextUndone >= 0 ? nextUndone + 1 : 1;
                startRestTimer(restPresetSec, { exerciseName: nextExName, setNumber: nextSetNum });
                if (!editingSession) {
                  scheduleUnfinishedWorkoutReminder(freestyleMode ? 'Quick Workout' : selectedDay?.title || 'Workout');
                }
                if (nextUndone >= 0) {
                  setActiveSetIndex(nextUndone);
                } else if (focusedIndex + 1 < items.length) {
                  setFocusedIndex(focusedIndex + 1);
                  setActiveSetIndex(0);
                }
              }}
            >
              {currSet.done ? 'Set logged · start rest' : 'Done · start rest'}
            </button>

            <div style={{ display: 'flex', gap: '0.6rem' }}>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, justifyContent: 'center', background: 'var(--surface)' }}
                onClick={() => {
                  setSwapQuery('');
                  setExercisePicker({ mode: 'swap', index: focusedIndex });
                }}
              >
                Swap
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, justifyContent: 'center', background: 'var(--surface)' }}
                onClick={() => {
                  const last = setsArr[setsArr.length - 1] || { weightKg: 0, reps: 8 };
                  const nextSets = [...setsArr, { weightKg: last.weightKg || 0, reps: last.reps || 8, done: false, isWarmup: false }];
                  updateItem(focusedIndex, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, false), touched: true });
                  const firstUndone = getNextUnfinishedSetIndex(nextSets);
                  setActiveSetIndex(firstUndone >= 0 ? firstUndone : nextSets.length - 1);
                }}
              >
                Add set
              </button>
              <button
                type="button"
                className="btn"
                style={{ flex: 1, justifyContent: 'center', background: 'var(--surface)' }}
                onClick={() => {
                  const nextIdx = (focusedIndex + 1) % items.length;
                  setFocusedIndex(nextIdx);
                  setActiveSetIndex(0);
                }}
              >
                Next
              </button>
            </div>
              </>
            )}
          </div>
        );
      })() : null}

      {showPhotos && photos.length > 0 && (
        <div className="session-photo-grid" aria-label="Attached session photos">
          {photos.map((ph) => (
            <div key={ph.id} className="session-photo-card">
              <img src={ph.dataUrl} alt="Workout attachment" />
              <button
                type="button"
                className="session-photo-remove"
                aria-label="Remove photo"
                onClick={() => setPhotos((prev) => prev.filter((p) => p.id !== ph.id))}
              >
                <X size={12} weight="bold" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      {sameDaySavedSession && onEditSession && (
        <div className="notice-line" role="status">
          <span>
            Already logged {sameDaySavedSession.dayTitle} today.
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            onClick={() => onEditSession(sameDaySavedSession)}
          >
            Edit saved log
          </button>
        </div>
      )}

      {(showAllExercises || !items[focusedIndex] || !LIFTING_MODS.includes(items[focusedIndex].itemModality || displayModality)) && (
        <>
          {items.length > 0 && (
            <div className="session-meter" aria-label={`Workout progress: ${completedCount} of ${items.length} movements completed`}>
              <div className="meter-track" aria-hidden="true">
                {items.map((it, mIdx) => (
                  <div
                    key={it.id || mIdx}
                    className={`meter-seg ${isItemCompleted(it, displayModality) ? 'filled' : ''}`}
                  />
                ))}
              </div>
              <span className="meter-label">
                {completedCount}/{items.length} · {Math.round((completedCount / items.length) * 100)}%
              </span>
            </div>
          )}

          <div className="row-list">
        {items.map((item, idx) => {
          if (!showAllExercises && idx !== focusedIndex) return null;
          const mod = item.itemModality || displayModality;
          const currDisc = getDisciplineMeta(mod);
          const prevDisc = idx > 0 ? getDisciplineMeta(items[idx - 1].itemModality || displayModality) : null;
          const showDisciplineHeader = isHybridSession && (idx === 0 || prevDisc?.key !== currDisc.key);
          const prev = item.prevMatch;
          const isLifting = LIFTING_MODS.includes(mod);
          const isDone = isItemCompleted(item, displayModality);
          const isCollapsedDone = isDone && !reopenedDoneRows[idx];
          const isActive = idx === focusedIndex && !isCollapsedDone;
          const isExpanded = !!expandedSetRows[idx];

          const prevSummary = prev
            ? prev.sets?.length
              ? prev.sets
                  .map((s) => `${item.isBodyweight ? '' : `${convertWeightFromKg(s.weightKg, weightUnit)}×`}${s.reps}`)
                  .join(' · ')
              : prev.scoreDisplay
              ? prev.scoreDisplay
              : prev.paceSecPerKm
              ? `${convertDistanceFromKm(prev.distanceKm, distUnit)} ${distUnit} @ ${formatSecondsToTime(
                  Math.round(prev.paceSecPerKm * (distUnit === 'mi' ? 1.60934 : 1))
                )}/${distUnit}`
              : prev.roundsCompleted
              ? `${prev.roundsCompleted} rds (${prev.durationMin}m)`
              : `${prev.durationMin} min`
            : 'First session';

          const currentSummary = isLifting
            ? (item.sets || [])
                .filter((s) => s.done && !s.isWarmup)
                .map((s) => `${item.isBodyweight ? '' : `${convertWeightFromKg(s.weightKg, weightUnit)}×`}${s.reps}`)
                .join(' · ')
            : mod === 'boxing' || mod === 'hiit'
            ? `${item.roundsCompleted} rds · RPE ${item.rpe}`
            : mod === 'crossfit'
            ? `${item.scoreInput || 'Completed'} (${item.scaling || 'Rx'})`
            : mod === 'running' || mod === 'cardio'
            ? `${item.distanceKm != null ? `${convertDistanceFromKm(item.distanceKm, distUnit)} ${distUnit} · ` : ''}${item.durationInput}`
            : `${item.durationMin} min`;

          if (isCollapsedDone) {
            return (
              <Fragment key={item.id || idx}>
                {showDisciplineHeader && (
                  <div className="discipline-divider">
                    <span>{currDisc.label}</span>
                  </div>
                )}
                <div
                  ref={(el) => {
                    exerciseRefs.current[idx] = el;
                  }}
                  tabIndex={-1}
                  className="row-item is-done"
                >
                <div className="done-line">
                  <div>
                    <div className="done-title">
                      <Check size={16} style={{ color: item.skipped ? 'var(--muted)' : 'var(--good)' }} aria-hidden="true" />
                      <span>{getShortExerciseName(item.name)}</span>
                    </div>
                    <div className="done-meta num">{item.skipped ? 'Skipped' : (currentSummary || 'Completed')}</div>
                  </div>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      setReopenedDoneRows((p) => ({ ...p, [idx]: true }));
                      setFocusedIndex(idx);
                    }}
                  >
                    Edit
                  </button>
                </div>
              </div>
              </Fragment>
            );
          }

          const defaultQuickPlaceholder = prev?.sets?.length
            ? prev.sets
                .map((s) => (item.isBodyweight ? `${s.reps}` : `${convertWeightFromKg(s.weightKg, weightUnit)}x${s.reps}`))
                .join(', ')
            : item.isBodyweight
            ? '10 10 8'
            : `${convertWeightFromKg(item.targetWeightKg || 60, weightUnit)} ${item.targetReps || 8} ${item.targetReps || 8}`;

          return (
            <Fragment key={item.id || idx}>
              {showDisciplineHeader && (
                <div className="discipline-divider">
                  <span>{currDisc.label}</span>
                </div>
              )}
              <div
                ref={(el) => {
                  exerciseRefs.current[idx] = el;
                }}
                tabIndex={-1}
                className={`row-item ${isActive ? 'is-active' : ''}`}
                onFocus={() => setFocusedIndex(idx)}
              >
              <div className="row-main">
                <div
                  onClick={() => setFocusedIndex(idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <div className="movement-name">
                    {getShortExerciseName(item.name)}
                    {item.isPerSide && (
                      <span className="small muted" style={{ fontWeight: 400 }}>
                        {' '}
                        (per side)
                      </span>
                    )}
                    {item.isWarmup && (
                      <span className="small muted" style={{ fontWeight: 400 }}>
                        {' '}
                        (Warm-up · excluded)
                      </span>
                    )}
                    {item.supersetGroup && (
                      <span
                        className="small"
                        style={{
                          marginInlineStart: '0.4rem',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: 'var(--accent)',
                          border: '1px solid var(--accent)',
                          borderRadius: '4px',
                          padding: '0.02rem 0.32rem',
                        }}
                      >
                        SS {item.supersetGroup}
                      </span>
                    )}
                    <button
                      type="button"
                      className="text-link"
                      aria-label={`More actions for ${item.name}`}
                      onClick={() => setActionSheetIndex(idx)}
                      style={{ marginInlineStart: 'auto' }}
                    >
                      {item.note || item.setTag ? 'Options*' : 'Options'}
                    </button>
                  </div>
                  <div className="movement-prev num">
                    Last{prev?.prevDate ? ` (${prev.prevDate})` : ''}: {prevSummary}
                    {isLifting && prev && (() => {
                      const hint = computeOverloadSuggestion(prev, item, weightUnit);
                      return hint ? (
                        <span style={{ color: 'var(--good)', marginInlineStart: '0.5rem', fontWeight: 500 }}>
                          · {hint}
                        </span>
                      ) : null;
                    })()}
                  </div>
                  {isLifting && weightUnit === 'kg' && !item.isBodyweight && (() => {
                    const maxKg = Math.max(0, ...(item.sets || []).map((s) => Number(s.weightKg) || 0));
                    const isIsoOrDb = /\b(dumbbell|db|curl|lateral|raise|fly|pushdown|extension|kickback)\b/i.test(item.name || '');
                    const suspicious = (isIsoOrDb && maxKg >= 80) || maxKg >= 180;
                    return suspicious ? (
                      <div className="sanity-warn">
                        {maxKg.toFixed(0)} kg looks heavy for kg — did you mean lbs?
                      </div>
                    ) : null;
                  })()}
                  <div className="row-sub-actions">
                    {isLifting && prev?.sets?.length > 0 && (
                      <>
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => {
                            const copied = formatSetsToRaw(prev.sets, item.isBodyweight);
                            updateItem(
                              idx,
                              {
                                sets: prev.sets.map((s) => ({ ...s, done: true })),
                                rawQuickInput: copied,
                                touched: true,
                              },
                              true
                            );
                            startRestTimer(restPresetSec);
                          }}
                        >
                          Match last
                        </button>
                        {!item.isBodyweight && (
                          <button
                            type="button"
                            className="text-link"
                            onClick={() => {
                              const stepKg = weightUnit === 'lbs' ? convertWeightToKg(5, 'lbs') : 2.5;
                              const baseSets = item.sets?.length ? item.sets : prev.sets;
                              const bumped = baseSets.map((s) => ({
                                ...s,
                                weightKg: Number(((s.weightKg || 0) + stepKg).toFixed(3)),
                                done: false,
                              }));
                              updateItem(idx, {
                                sets: bumped,
                                rawQuickInput: formatSetsToRaw(bumped, false),
                                touched: true,
                              });
                            }}
                          >
                            +{weightUnit === 'lbs' ? '5 lbs' : '2.5 kg'}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div>
                  {isLifting && (
                    <>
                      <label htmlFor={`quick-raw-${idx}`} className="field-label" style={{ marginBlockStart: '0.35rem' }}>
                        Quick entry (weight reps reps, e.g. 60 10 10)
                      </label>
                      <input
                        id={`quick-raw-${idx}`}
                        type="text"
                        className="clean-input"
                        value={item.rawQuickInput || ''}
                        onChange={(e) => applyQuickRaw(idx, e.target.value)}
                        placeholder={defaultQuickPlaceholder}
                      />
                    </>
                  )}

                  {!isLifting && (
                    <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.45rem' }}>
                      <div style={{ flex: 1 }}>
                        {(mod === 'boxing' || mod === 'hiit') && (
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
                            <div>
                              <label htmlFor={`rds-${idx}`} className="field-label">
                                Rounds
                              </label>
                              <NumericDraftInput
                                id={`rds-${idx}`}
                                inputMode="numeric"
                                min={1}
                                className="clean-input"
                                value={item.roundsCompleted ?? 6}
                                onCommit={(rds) => {
                                  updateItem(idx, {
                                    roundsCompleted: rds,
                                    durationMin: Number((rds * (item.roundMin || 3)).toFixed(1)),
                                    touched: true,
                                  });
                                }}
                              />
                            </div>
                            <div>
                              <label htmlFor={`rpe-${idx}`} className="field-label">
                                RPE
                              </label>
                              <NumericDraftInput
                                id={`rpe-${idx}`}
                                inputMode="numeric"
                                min={1}
                                max={10}
                                className="clean-input"
                                value={item.rpe ?? 7}
                                onCommit={(rpe) => updateItem(idx, { rpe: rpe || 7, touched: true })}
                              />
                            </div>
                            {mod === 'boxing' && (
                              <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBlockStart: '0.15rem' }}>
                                {['Shadow', 'Heavy Bag', 'Pads', 'Sparring'].map((drill) => (
                                  <button
                                    key={drill}
                                    type="button"
                                    className={`seg-btn ${(item.drillType || '') === drill ? 'active' : ''}`}
                                    style={{ padding: '0.15rem 0.5rem', minBlockSize: '26px', fontSize: '0.72rem' }}
                                    onClick={() =>
                                      updateItem(idx, {
                                        drillType: item.drillType === drill ? '' : drill,
                                        touched: true,
                                      })
                                    }
                                  >
                                    {drill}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {mod === 'crossfit' && (
                          <div>
                            {item.movementsText && (
                              <div className="small muted" style={{ marginBlockEnd: '0.35rem' }}>
                                {item.movementsText}
                              </div>
                            )}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBlockEnd: '0.3rem' }}>
                              <label htmlFor={`cf-${idx}`} className="field-label" style={{ marginBlockEnd: 0 }}>
                                Score ({item.wodFormat || 'WOD'})
                              </label>
                              <button
                                type="button"
                                className="text-link"
                                style={{ minBlockSize: '20px' }}
                                onClick={() =>
                                  updateItem(idx, { scaling: item.scaling === 'Scaled' ? 'Rx' : 'Scaled', touched: true })
                                }
                              >
                                {item.scaling || 'Rx'}
                              </button>
                            </div>
                            <input
                              id={`cf-${idx}`}
                              type="text"
                              className="clean-input"
                              value={item.scoreInput || ''}
                              onChange={(e) => updateItem(idx, { scoreInput: e.target.value, touched: true })}
                              placeholder={item.wodFormat === 'AMRAP' ? '14+6' : '7:42'}
                            />
                          </div>
                        )}

                        {(mod === 'running' || mod === 'cardio') && (
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: mod === 'running' || item.targetDistanceKm != null ? '1fr 1fr' : '1fr',
                              gap: '0.45rem',
                            }}
                          >
                            {(mod === 'running' || item.targetDistanceKm != null) && (
                              <div>
                                <label htmlFor={`dist-${idx}`} className="field-label">
                                  {distUnit}
                                </label>
                                <NumericDraftInput
                                  id={`dist-${idx}`}
                                  inputMode="decimal"
                                  step="0.1"
                                  min={0}
                                  className="clean-input"
                                  value={convertDistanceFromKm(item.distanceKm || 0, distUnit)}
                                  onCommit={(val) =>
                                    updateItem(idx, {
                                      distanceKm: convertDistanceToKm(val, distUnit),
                                      touched: true,
                                    })
                                  }
                                />
                              </div>
                            )}
                            <div>
                              <label htmlFor={`time-${idx}`} className="field-label">
                                Time
                              </label>
                              <input
                                id={`time-${idx}`}
                                type="text"
                                className="clean-input"
                                value={item.durationInput || ''}
                                onChange={(e) => updateItem(idx, { durationInput: e.target.value, touched: true })}
                                placeholder="25:30"
                              />
                            </div>
                          </div>
                        )}

                        {mod === 'mobility' && (
                          <div>
                            <label htmlFor={`mob-${idx}`} className="field-label">
                              Minutes
                            </label>
                            <NumericDraftInput
                              id={`mob-${idx}`}
                              inputMode="numeric"
                              min={1}
                              className="clean-input"
                              value={item.durationMin ?? 15}
                              onCommit={(val) => updateItem(idx, { durationMin: val, touched: true })}
                            />
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        className="check-btn"
                        aria-pressed={Boolean(item.completed)}
                        aria-label={`Mark ${item.name} done`}
                        onClick={() => {
                          const nextDone = !item.completed;
                          if (
                            nextDone &&
                            mod === 'crossfit' &&
                            (item.wodFormat || 'For Time') === 'For Time' &&
                            !String(item.scoreInput || '').trim()
                          ) {
                            setForTimePrompt({ idx, name: item.name, timeStr: '' });
                            return;
                          }
                          if (nextDone && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                            navigator.vibrate(25);
                          }
                          updateItem(idx, { completed: nextDone, touched: true }, nextDone);
                        }}
                      >
                        <Check size={16} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Optional compact per-exercise note, superset/drop-set tag, and 1-tap Effort (RPE/RIR) */}
              {(openNoteRows[idx] || Boolean(item.note) || Boolean(item.setTag)) && (
                <div
                  style={{
                    marginBlockStart: '0.6rem',
                    paddingBlockStart: '0.55rem',
                    borderBlockStart: '1px solid var(--border)',
                    display: 'grid',
                    gap: '0.45rem',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
                    {isLifting && (
                      <>
                        <span className="small muted">Effort:</span>
                        {[
                          { label: 'Easy', rpe: 7 },
                          { label: 'Solid', rpe: 8 },
                          { label: 'Hard', rpe: 9 },
                          { label: 'Max', rpe: 10 },
                        ].map((opt) => (
                          <button
                            key={opt.rpe}
                            type="button"
                            className={`seg-btn ${Number(item.rpe) === opt.rpe ? 'active' : ''}`}
                            style={{ padding: '0.12rem 0.48rem', minBlockSize: '26px', fontSize: '0.72rem' }}
                            onClick={() =>
                              updateItem(idx, {
                                rpe: Number(item.rpe) === opt.rpe ? null : opt.rpe,
                                touched: true,
                              })
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </>
                    )}
                    <select
                      aria-label={`Set tag for ${item.name}`}
                      value={item.setTag || ''}
                      onChange={(e) => updateItem(idx, { setTag: e.target.value, touched: true })}
                      style={{ width: 'auto', minBlockSize: '28px', padding: '0.15rem 0.4rem', fontSize: '0.74rem' }}
                    >
                      <option value="">No tag</option>
                      <option value="A1">A1</option>
                      <option value="A2">A2</option>
                      <option value="Drop set">Drop set</option>
                      <option value="Rest-pause">Rest-pause</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    className="clean-input"
                    value={item.note || ''}
                    onChange={(e) => updateItem(idx, { note: e.target.value, touched: true })}
                    placeholder="Quick note (e.g. belt on, left shoulder tight, pause reps)..."
                    style={{ fontSize: '0.84rem' }}
                  />
                </div>
              )}

              {/* Zero-keyboard hero set checkmarks + thumb steppers on active lifting exercise */}
              {isLifting && (isActive || reopenedDoneRows[idx]) && !isExpanded && (
                <div className="hero-sets">
                  {(item.sets || []).map((s, sIdx) => {
                    const dispW = convertWeightFromKg(s.weightKg || 0, weightUnit);
                    return (
                      <div key={sIdx} className={`set-pill-row ${s.done ? 'checked' : ''}`}>
                        <span className="small muted num">
                          {s.isWarmup ? 'W' : `#${sIdx + 1}`}
                        </span>

                        <button
                          type="button"
                          className="hero-num-btn"
                          aria-label={`Edit set ${sIdx + 1} weight and reps`}
                          onClick={() =>
                            setKeypadTarget({
                              idx,
                              setIdx: sIdx,
                              weightDisplay: String(dispW),
                              reps: String(s.reps ?? 8),
                              isBodyweight: Boolean(item.isBodyweight),
                            })
                          }
                        >
                          {item.isBodyweight ? `${s.reps} reps` : `${dispW} ${weightUnit} × ${s.reps}`}
                        </button>

                        <div className="stepper-group">
                          {!item.isBodyweight && (
                            <>
                              <button
                                type="button"
                                className="step-btn"
                                aria-label={`Decrease set ${sIdx + 1} weight by ${weightStep} ${weightUnit}`}
                                onClick={() => adjustSetField(idx, sIdx, 'weight', -weightStep)}
                              >
                                -{weightStep}
                              </button>
                              <button
                                type="button"
                                className="step-btn"
                                aria-label={`Increase set ${sIdx + 1} weight by ${weightStep} ${weightUnit}`}
                                onClick={() => adjustSetField(idx, sIdx, 'weight', weightStep)}
                              >
                                +{weightStep}
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="step-btn"
                            aria-label={`Decrease set ${sIdx + 1} reps`}
                            onClick={() => adjustSetField(idx, sIdx, 'reps', -1)}
                          >
                            -1r
                          </button>
                          <button
                            type="button"
                            className="step-btn"
                            aria-label={`Increase set ${sIdx + 1} reps`}
                            onClick={() => adjustSetField(idx, sIdx, 'reps', 1)}
                          >
                            +1r
                          </button>
                        </div>

                        <button
                          type="button"
                          className="check-btn"
                          aria-pressed={Boolean(s.done)}
                          aria-label={`Complete set ${sIdx + 1} of ${item.name}`}
                          onClick={() => toggleSetDone(idx, sIdx)}
                        >
                          <Check size={16} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}

                  <div>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        const last = item.sets[item.sets.length - 1] || { weightKg: 0, reps: 8 };
                        const nextSets = [...item.sets, { ...last, done: false }];
                        updateItem(idx, { sets: nextSets });
                      }}
                    >
                      <Plus size={13} aria-hidden="true" />
                      Add set
                    </button>
                  </div>
                </div>
              )}

              {isLifting && isExpanded && (
                <div className="expanded-sets">
                  {(item.sets || []).map((s, sIdx) => (
                    <div key={sIdx} className="set-grid">
                      <span className="small muted num">#{sIdx + 1}</span>
                      <NumericDraftInput
                        inputMode="decimal"
                        step="0.5"
                        min={0}
                        className="num"
                        value={convertWeightFromKg(s.weightKg || 0, weightUnit)}
                        onCommit={(val) => {
                          const kg = convertWeightToKg(val, weightUnit);
                          const nextSets = item.sets.map((st, k) =>
                            k === sIdx ? { ...st, weightKg: kg, edited: true, done: true } : st
                          );
                          updateItem(idx, {
                            sets: nextSets,
                            rawQuickInput: formatSetsToRaw(nextSets, item.isBodyweight),
                            touched: true,
                          });
                        }}
                        aria-label={`Set ${sIdx + 1} weight in ${weightUnit}`}
                      />
                      <NumericDraftInput
                        inputMode="numeric"
                        min={0}
                        className="num"
                        value={s.reps}
                        onCommit={(reps) => {
                          const nextSets = item.sets.map((st, k) =>
                            k === sIdx ? { ...st, reps, edited: true, done: true } : st
                          );
                          updateItem(idx, {
                            sets: nextSets,
                            rawQuickInput: formatSetsToRaw(nextSets, item.isBodyweight),
                            touched: true,
                          });
                        }}
                        aria-label={`Set ${sIdx + 1} reps`}
                      />
                      <button
                        type="button"
                        className={`btn btn-sm ${s.isWarmup ? 'btn-primary' : 'btn-ghost'}`}
                        title="Mark set as warm-up (excluded from volume & PRs)"
                        aria-label={`Toggle warm-up for set ${sIdx + 1}`}
                        aria-pressed={!!s.isWarmup}
                        onClick={() => {
                          const nextSets = item.sets.map((st, k) =>
                            k === sIdx ? { ...st, isWarmup: !st.isWarmup } : st
                          );
                          updateItem(idx, { sets: nextSets, touched: true });
                        }}
                      >
                        W
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Remove set ${sIdx + 1}`}
                        onClick={() => {
                          const nextSets = item.sets.filter((_, k) => k !== sIdx);
                          updateItem(idx, {
                            sets: nextSets,
                            rawQuickInput: formatSetsToRaw(nextSets, item.isBodyweight),
                            touched: true,
                          });
                        }}
                      >
                        <Trash size={14} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  <div>
                    <button
                      type="button"
                      className="text-link"
                      onClick={() => {
                        const last = item.sets[item.sets.length - 1] || { weightKg: 0, reps: 8 };
                        const nextSets = [...item.sets, { ...last, done: false }];
                        updateItem(idx, {
                          sets: nextSets,
                          rawQuickInput: formatSetsToRaw(nextSets, item.isBodyweight),
                          touched: true,
                        });
                      }}
                    >
                      <Plus size={13} aria-hidden="true" />
                      Add set
                    </button>
                  </div>
                </div>
              )}
            </div>
            </Fragment>
          );
        })}
          </div>
        </>
      )}

      <div className="toolbar" style={{ marginBlockStart: '0.75rem', justifyContent: 'space-between' }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setExercisePicker({ mode: 'add' });
            setSwapQuery('');
          }}
        >
          <Plus size={15} aria-hidden="true" />
          Add exercise
        </button>

        {freestyleMode && items.length > 0 && (
          <button
            type="button"
            className="text-link"
            onClick={async () => {
              const mod = items[0]?.itemModality || 'weightlifting';
              const rawLines = items.map((it) => {
                const w = it.sets?.[0]?.weightKg ? ` @ ${convertWeightFromKg(it.sets[0].weightKg, weightUnit)}${weightUnit}` : '';
                return it.sets?.length
                  ? `${it.name} ${it.sets.length}x${it.sets[0].reps || 8}${w}`
                  : it.name;
              });
              const dayTitle = `Freestyle (${formatFriendlyDate(localDate)})`;
              await saveNewProgramVersion({
                name: dayTitle,
                rawText: `${dayTitle}\n${rawLines.join('\n')}`,
                days: [{ id: 'day-1', title: dayTitle, modality: mod, items }],
                optimizerNotes: [],
              });
              if (onMemoryChanged) await onMemoryChanged();
              onNotify('Saved freestyle workout as a reusable plan.');
            }}
          >
            Save as plan
          </button>
        )}
      </div>

      {/* Clean Bottom Save Bar (no overlap on active inputs, no duplicate timer) */}
      <div className="sticky-save-bar">
        <div className="small num muted" style={{ whiteSpace: 'nowrap' }}>
          {completedCount} / {items.length} done
        </div>

        <div className="toolbar" style={{ gap: '0.65rem', flexWrap: 'nowrap' }}>
          {editingSession ? (
            <button type="button" className="text-link" onClick={onCancelEdit}>
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={async () => {
                await db.drafts.delete(draftKey);
                cancelUnfinishedWorkoutReminder();
                setItems(createInitialItemsForDay(selectedDay, allSessions));
                setNotes('');
                setSessionStartedAt(Date.now());
                setFocusedIndex(0);
                setReopenedDoneRows({});
                onNotify('Draft reset.');
              }}
            >
              Reset
            </button>
          )}
          <button
            type="button"
            className={`btn ${items.length > 0 && completedCount >= items.length ? 'btn-primary' : ''}`}
            disabled={saving || items.length === 0}
            onClick={() => handleSaveSession(false)}
          >
            <Check size={16} aria-hidden="true" />
            {saving ? 'Saving...' : editingSession ? 'Update & Compare' : 'Save & Compare'}
          </button>
        </div>
      </div>

      <dialog
        ref={forTimeDialogRef}
        className="app-dialog"
        aria-labelledby="for-time-title"
        onCancel={(e) => {
          e.preventDefault();
          setForTimePrompt(null);
        }}
      >
        {forTimePrompt && (
          <div>
            <div className="dialog-header">
              <h2 id="for-time-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
                {forTimePrompt.name} — Time?
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Close time prompt"
                onClick={() => setForTimePrompt(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <label htmlFor="for-time-input" className="field-label">
              Completion time (optional, e.g. 7:42)
            </label>
            <input
              id="for-time-input"
              type="text"
              className="clean-input"
              placeholder="7:42"
              value={forTimePrompt.timeStr}
              onChange={(e) => setForTimePrompt((p) => (p ? { ...p, timeStr: e.target.value } : null))}
              style={{ marginBlockEnd: '1rem' }}
            />
            <div className="action-grid-2">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const targetIdx = forTimePrompt.idx;
                  setForTimePrompt(null);
                  updateItem(targetIdx, { completed: true, touched: true }, true);
                }}
              >
                Skip time
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const targetIdx = forTimePrompt.idx;
                  const val = forTimePrompt.timeStr.trim();
                  setForTimePrompt(null);
                  updateItem(targetIdx, { ...(val ? { scoreInput: val } : {}), completed: true, touched: true }, true);
                }}
              >
                Save &amp; Done
              </button>
            </div>
          </div>
        )}
      </dialog>

      <dialog
        ref={partialSaveDialogRef}
        className="app-dialog"
        role="alertdialog"
        aria-labelledby="partial-save-title"
        onCancel={(e) => {
          e.preventDefault();
          setPartialSavePrompt(null);
        }}
      >
        {partialSavePrompt !== null && (
          <div>
            <div className="dialog-header">
              <h2 id="partial-save-title" className="sheet-title" style={{ fontSize: '1.25rem' }}>
                Save partial session?
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPartialSavePrompt(null)} aria-label="Close">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
              {partialSavePrompt} {partialSavePrompt === 1 ? 'set is' : 'sets are'} still unfinished.
            </p>
            <div className="toolbar">
              <button type="button" className="btn btn-primary" onClick={() => handleSaveSession(true)}>
                Save Partial
              </button>
              <button type="button" className="btn" onClick={() => setPartialSavePrompt(null)}>
                Keep Logging
              </button>
            </div>
          </div>
        )}
      </dialog>

      <CalendarDialog
        open={calendarOpen}
        value={localDate}
        allSessions={allSessions}
        onSelect={(dateStr) => setLocalDate(dateStr)}
        onClose={() => setCalendarOpen(false)}
      />

      <PlateCalculatorDialog
        open={plateCalcWeight !== null}
        initialWeight={plateCalcWeight || 0}
        weightUnit={weightUnit}
        onApplyWeight={(dispVal) => {
          const targetItem = items[focusedIndex];
          if (!targetItem) return;
          const kg = convertWeightToKg(dispVal, weightUnit);
          const nextSets = (targetItem.sets || []).map((s, si) =>
            !s.done && (si === activeSetIndex || (s.weightKg || 0) === 0) ? { ...s, weightKg: kg, edited: true } : s
          );
          updateItem(focusedIndex, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, targetItem.isBodyweight), touched: true });
          onNotify(`Applied ${dispVal} ${weightUnit} to ${getShortExerciseName(targetItem.name)}.`);
        }}
        onClose={() => setPlateCalcWeight(null)}
      />

      <dialog
        ref={sessionMenuRef}
        className="app-dialog"
        aria-labelledby="session-menu-title"
        onCancel={(e) => {
          e.preventDefault();
          setSessionMenuOpen(false);
        }}
      >
        <div className="dialog-header">
          <h2 id="session-menu-title" className="sheet-title" style={{ fontSize: '1.25rem' }}>
            Session Tools
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSessionMenuOpen(false)} aria-label="Close session tools">
            <X size={16} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {!editingSession && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSessionMenuOpen(false);
                setSessionStarted(false);
                setFreestyleMode(false);
                cancelUnfinishedWorkoutReminder();
              }}
            >
              Exit to Today
            </button>
          )}
          {!editingSession && days.length > 0 && (
            <div>
              <div className="field-label">Switch Day</div>
              <div className="day-strip" style={{ flexWrap: 'wrap', marginBlockEnd: 0 }}>
                {days.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={`seg-btn ${!freestyleMode && d.id === selectedDay?.id ? 'active' : ''}`}
                    onClick={() => {
                      setFreestyleMode(false);
                      setSelectedDayId(d.id);
                      setSessionMenuOpen(false);
                    }}
                  >
                    {d.title}
                  </button>
                ))}
                <button
                  type="button"
                  className={`seg-btn ${freestyleMode ? 'active' : ''}`}
                  onClick={() => {
                    setFreestyleMode(true);
                    setSessionMenuOpen(false);
                  }}
                >
                  Quick Workout
                </button>
              </div>
            </div>
          )}

          <div>
            <div className="field-label">Auto-Rest Timer</div>
            <div className="toolbar">
              {[60, 90, 120].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`seg-btn ${restPresetSec === sec ? 'active' : ''}`}
                  style={{ minInlineSize: '48px', minBlockSize: '48px' }}
                  onClick={() => {
                    setRestPresetSec(sec);
                    startRestTimer(sec);
                    setSessionMenuOpen(false);
                  }}
                >
                  {sec === 120 ? '2m' : `${sec}s`}
                </button>
              ))}
              <button
                type="button"
                className="seg-btn"
                style={{ minInlineSize: '48px', minBlockSize: '48px' }}
                onClick={() => {
                  startRestTimer(0);
                  setSessionMenuOpen(false);
                  setClockMode({ type: 'wod', startedAt: Date.now(), elapsedSec: 0 });
                }}
              >
                Stopwatch
              </button>
            </div>
          </div>

          <div className="btn-grid-2">
            <label className="btn" style={{ cursor: 'pointer' }}>
              <Camera size={16} weight="duotone" aria-hidden="true" />
              <span>{photos.length > 0 ? `+Photo (${photos.length})` : 'Photo'}</span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    const compressed = await compressImageFile(file);
                    setPhotos((prev) => [...prev, compressed]);
                    setSessionMenuOpen(false);
                    onNotify('Photo attached to session.');
                  } catch (err) {
                    onNotify(err.message || 'Could not attach photo.');
                  }
                }}
              />
            </label>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSessionMenuOpen(false);
                setCalendarOpen(true);
              }}
            >
              <Calendar size={16} aria-hidden="true" />
              <span>{formatFriendlyDate(localDate)}</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const next = !restSoundEnabled;
                setRestSoundEnabled(next);
                await setSetting('restSound', next);
                if (next) playRestCompleteChime(audioCtxRef);
              }}
            >
              {restSoundEnabled ? <SpeakerHigh size={16} weight="duotone" aria-hidden="true" /> : <SpeakerSlash size={16} weight="duotone" aria-hidden="true" />}
              <span>{restSoundEnabled ? 'Chime: ON' : 'Chime: OFF'}</span>
            </button>
            <button
              type="button"
              className={`btn ${status === 'deload' ? 'btn-primary' : ''}`}
              onClick={() => {
                const next = status === 'deload' ? 'completed' : 'deload';
                setStatus(next);
                onNotify(next === 'deload' ? 'Light / Recovery day — won’t count as a drop.' : 'Normal day restored.');
              }}
            >
              <span>{status === 'deload' ? 'Light Day: ON' : 'Light Day'}</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setShowOptions((v) => !v)}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              <span>{showOptions ? 'Hide Notes' : 'Notes & Zone'}</span>
            </button>
          </div>
          {showOptions && (
            <div style={{ display: 'grid', gap: '0.6rem', paddingBlock: '0.5rem', borderBlockStart: '1px solid var(--border)' }}>
              <div>
                <label htmlFor="sheet-session-status" className="field-label">Session Status</label>
                <select id="sheet-session-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="completed">Completed (Baseline for comparison)</option>
                  <option value="partial">Partial (Excluded from baseline)</option>
                  <option value="deload">Deload (Excluded from baseline)</option>
                </select>
              </div>
              <div>
                <label htmlFor="sheet-session-effort" className="field-label">Effort / Zone</label>
                <select id="sheet-session-effort" value={effortZone} onChange={(e) => setEffortZone(e.target.value)}>
                  <option value="">Normal</option>
                  <option value="Zone 2 / Easy">Zone 2 / Easy</option>
                  <option value="Moderate / Tempo">Moderate / Tempo</option>
                  <option value="Hard / Max Effort">Hard / Max Effort</option>
                  <option value="Skill / Technique">Skill / Technique</option>
                </select>
              </div>
              <div>
                <label htmlFor="sheet-session-notes" className="field-label">Session Note</label>
                <input
                  id="sheet-session-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Sleep, soreness, or workout context..."
                />
              </div>
            </div>
          )}
          {photos.length > 0 && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setShowPhotos((v) => !v);
                setSessionMenuOpen(false);
              }}
            >
              {showPhotos ? 'Hide Photos' : `View Photos (${photos.length})`}
            </button>
          )}
        </div>
      </dialog>

      <dialog
        ref={keypadDialogRef}
        className="app-dialog"
        aria-labelledby="keypad-title"
        onCancel={(e) => {
          e.preventDefault();
          setKeypadTarget(null);
        }}
      >
        {keypadTarget && (
          <div>
            <div className="dialog-header">
              <h2 id="keypad-title" className="sheet-title" style={{ fontSize: '1.25rem' }}>
                Set #{keypadTarget.setIdx + 1}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setKeypadTarget(null)} aria-label="Close keypad">
                <X size={16} aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>
            <div className="grid-2" style={{ gap: '0.75rem', marginBlockEnd: '0.85rem' }}>
              {!keypadTarget.isBodyweight && (
                <div>
                  <label htmlFor="keypad-weight" className="field-label">
                    Weight ({weightUnit})
                  </label>
                  <input
                    id="keypad-weight"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0"
                    value={keypadTarget.weightDisplay}
                    onChange={(e) => setKeypadTarget((p) => ({ ...p, weightDisplay: e.target.value }))}
                    style={{ fontSize: '1.5rem', fontFamily: 'var(--font-display)', fontWeight: 700 }}
                  />
                </div>
              )}
              <div>
                <label htmlFor="keypad-reps" className="field-label">
                  Reps
                </label>
                <input
                  id="keypad-reps"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  value={keypadTarget.reps}
                  onChange={(e) => setKeypadTarget((p) => ({ ...p, reps: e.target.value }))}
                  style={{ fontSize: '1.5rem', fontFamily: 'var(--font-display)', fontWeight: 700 }}
                />
              </div>
            </div>
            <div style={{ display: 'grid', gap: '0.6rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const { idx: tIdx, setIdx: tSetIdx, weightDisplay, reps, isBodyweight } = keypadTarget;
                  const kg = isBodyweight ? 0 : convertWeightToKg(Number(weightDisplay) || 0, weightUnit);
                  const r = Math.max(0, Math.round(Number(reps) || 0));
                  const targetItem = items[tIdx];
                  if (targetItem) {
                    triggerHaptic('setDone');
                    const nextSets = (targetItem.sets || []).map((st, k) => {
                      if (k === tSetIdx) return { ...st, weightKg: kg, reps: r, done: true, edited: true };
                      if (k > tSetIdx && !st.done && !st.edited && (st.weightKg || 0) === 0) {
                        return { ...st, weightKg: kg, reps: r };
                      }
                      return st;
                    });
                    updateItem(tIdx, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, isBodyweight), touched: true }, true);
                    const nextUndone = getNextUnfinishedSetIndex(nextSets, tSetIdx);
                    const nextExName = nextUndone >= 0 ? targetItem.name : items[tIdx + 1]?.name || targetItem.name;
                    const nextSetNum = nextUndone >= 0 ? nextUndone + 1 : 1;
                    startRestTimer(restPresetSec, { exerciseName: nextExName, setNumber: nextSetNum });
                    if (!editingSession) {
                      scheduleUnfinishedWorkoutReminder(freestyleMode ? 'Quick Workout' : selectedDay?.title || 'Workout');
                    }
                  }
                  setKeypadTarget(null);
                }}
              >
                Done set
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  const { idx: tIdx, setIdx: tSetIdx, weightDisplay, reps, isBodyweight } = keypadTarget;
                  const kg = isBodyweight ? 0 : convertWeightToKg(Number(weightDisplay) || 0, weightUnit);
                  const r = Math.max(0, Math.round(Number(reps) || 0));
                  const targetItem = items[tIdx];
                  if (targetItem) {
                    const nextSets = (targetItem.sets || []).map((st, k) =>
                      k >= tSetIdx ? { ...st, weightKg: kg, reps: r, edited: true } : st
                    );
                    updateItem(tIdx, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, isBodyweight), touched: true });
                    onNotify('Applied to remaining sets.');
                  }
                  setKeypadTarget(null);
                }}
              >
                Apply to remaining sets
              </button>
            </div>
          </div>
        )}
      </dialog>

      <dialog
        ref={actionSheetRef}
        className="app-dialog action-sheet"
        aria-labelledby="action-sheet-title"
        onCancel={(e) => {
          e.preventDefault();
          setActionSheetIndex(null);
        }}
      >
        {actionSheetIndex !== null && items[actionSheetIndex] && (() => {
          const sheetIdx = actionSheetIndex;
          const sheetItem = items[sheetIdx];
          const sheetLift = LIFTING_MODS.includes(sheetItem.itemModality || displayModality);
          const topKg = Math.max(0, ...(sheetItem.sets || []).map((s) => Number(s.weightKg) || 0));
          return (
            <div>
              <div className="dialog-header">
                <h2 id="action-sheet-title" className="sheet-title" style={{ fontSize: '0.98rem' }}>
                  {sheetItem.name}
                </h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setActionSheetIndex(null)} aria-label="Close actions">
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div style={{ display: 'grid', gap: '0.45rem' }}>
                {sheetLift && (
                  <button
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setExpandedSetRows((p) => ({ ...p, [sheetIdx]: !p[sheetIdx] }));
                      setActionSheetIndex(null);
                    }}
                  >
                    {expandedSetRows[sheetIdx] ? 'Hide numeric inputs' : 'Type numeric sets'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setNoteSheetIndex(sheetIdx);
                    setActionSheetIndex(null);
                  }}
                >
                  {sheetItem.note || sheetItem.setTag ? 'Edit note & effort' : 'Add note & effort'}
                </button>
                {sheetLift && !sheetItem.isBodyweight && (
                  <>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        setPlateCalcWeight(convertWeightFromKg(topKg || 60, weightUnit));
                        setActionSheetIndex(null);
                      }}
                    >
                      <Calculator size={15} weight="duotone" aria-hidden="true" />
                      Plate calculator
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        const warmups = generateWarmupSets(topKg || 60, weightUnit);
                        const existingSets = (sheetItem.sets || []).filter((s) => !s.isWarmup);
                        updateItem(sheetIdx, {
                          sets: [...warmups, ...existingSets],
                          touched: true,
                        });
                        setFocusedIndex(sheetIdx);
                        setActionSheetIndex(null);
                        onNotify(`Added ${warmups.length} warm-up set(s) (excluded from PRs).`);
                      }}
                    >
                      <Flame size={15} weight="duotone" aria-hidden="true" />
                      Add light warm-up sets
                    </button>
                    {(sheetItem.prevMatch?.est1RMKg > 0 || topKg > 0) && (() => {
                      const base1RmKg = sheetItem.prevMatch?.est1RMKg || Math.round(topKg * 1.15);
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', paddingBlock: '0.25rem' }}>
                          <span className="small muted">Use % of your best ({convertWeightFromKg(base1RmKg, weightUnit)}{weightUnit}):</span>
                          <div style={{ display: 'flex', gap: '0.25rem' }}>
                            {[65, 75, 80, 85].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: '0.15rem 0.45rem', minBlockSize: '28px', fontSize: '0.72rem' }}
                                onClick={() => {
                                  const rawDisp = convertWeightFromKg(base1RmKg * (pct / 100), weightUnit);
                                  const step = weightUnit === 'lbs' ? 5 : 2.5;
                                  const roundedDisp = Math.max(step, Math.round(rawDisp / step) * step);
                                  const nextKg = weightUnit === 'lbs' ? Number((roundedDisp / 2.20462).toFixed(2)) : roundedDisp;
                                  updateItem(sheetIdx, {
                                    sets: (sheetItem.sets || []).map((s) => (s.isWarmup ? s : { ...s, weightKg: nextKg, edited: true })),
                                    touched: true,
                                  });
                                  setActionSheetIndex(null);
                                  onNotify(`Set working weight to ${roundedDisp} ${weightUnit} (${pct}% of 1RM).`);
                                }}
                              >
                                {pct}%
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
                {items.length > 1 && (sheetItem.supersetGroup || sheetIdx < items.length - 1) && (
                  <button
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      if (sheetItem.supersetGroup) {
                        const grp = sheetItem.supersetGroup;
                        setItems((prev) => prev.map((it) => (it.supersetGroup === grp ? { ...it, supersetGroup: null } : it)));
                        setActionSheetIndex(null);
                        onNotify('Unlinked superset.');
                      } else {
                        const nextGroup = String.fromCharCode(65 + (sheetIdx % 6));
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === sheetIdx || i === sheetIdx + 1 ? { ...it, supersetGroup: nextGroup } : it
                          )
                        );
                        setActionSheetIndex(null);
                        onNotify(`Paired ${sheetItem.name} + ${items[sheetIdx + 1].name} as Superset ${nextGroup}.`);
                      }
                    }}
                  >
                    {sheetItem.supersetGroup ? `Unlink Superset ${sheetItem.supersetGroup}` : 'Pair as Superset with next'}
                  </button>
                )}
                {items.length > 1 && (
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {sheetIdx > 0 && (
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, justifyContent: 'flex-start' }}
                        onClick={() => {
                          setItems((prev) => {
                            const copy = [...prev];
                            [copy[sheetIdx - 1], copy[sheetIdx]] = [copy[sheetIdx], copy[sheetIdx - 1]];
                            return copy;
                          });
                          setFocusedIndex(sheetIdx - 1);
                          setActionSheetIndex(null);
                        }}
                      >
                        Move Up
                      </button>
                    )}
                    {sheetIdx < items.length - 1 && (
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, justifyContent: 'flex-start' }}
                        onClick={() => {
                          setItems((prev) => {
                            const copy = [...prev];
                            [copy[sheetIdx], copy[sheetIdx + 1]] = [copy[sheetIdx + 1], copy[sheetIdx]];
                            return copy;
                          });
                          setFocusedIndex(sheetIdx + 1);
                          setActionSheetIndex(null);
                        }}
                      >
                        Move Down
                      </button>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    const nextSkipped = !sheetItem.skipped;
                    updateItem(sheetIdx, { skipped: nextSkipped, touched: true });
                    setHasDraftEdits(true);
                    setActionSheetIndex(null);
                    onNotify(nextSkipped ? `Skipped ${getShortExerciseName(sheetItem.name)}.` : `Restored ${getShortExerciseName(sheetItem.name)}.`);
                  }}
                >
                  {sheetItem.skipped ? 'Unskip movement' : 'Skip movement'}
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setExercisePicker({ mode: 'swap', index: sheetIdx });
                    setSwapQuery('');
                    setActionSheetIndex(null);
                  }}
                >
                  Swap movement
                </button>
                {items.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      const removedName = getShortExerciseName(sheetItem.name);
                      setItems((prev) => prev.filter((_, i) => i !== sheetIdx));
                      setHasDraftEdits(true);
                      setFocusedIndex((prev) => (prev >= sheetIdx && prev > 0 ? prev - 1 : prev));
                      setActionSheetIndex(null);
                      onNotify(`Removed ${removedName} from today.`);
                    }}
                  >
                    <Trash size={15} weight="bold" aria-hidden="true" />
                    Remove from today
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </dialog>

      <dialog
        ref={noteSheetRef}
        className="app-dialog"
        aria-labelledby="note-sheet-title"
        onCancel={(e) => {
          e.preventDefault();
          setNoteSheetIndex(null);
        }}
      >
        {noteSheetIndex !== null && items[noteSheetIndex] && (() => {
          const nIdx = noteSheetIndex;
          const nItem = items[nIdx];
          return (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="dialog-header">
                <h2 id="note-sheet-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
                  {getShortExerciseName(nItem.name)} — Note &amp; Effort
                </h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNoteSheetIndex(null)}>
                  <X size={16} aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
              <div>
                <label htmlFor="ex-note-input" className="field-label">Note</label>
                <input
                  id="ex-note-input"
                  type="text"
                  value={nItem.note || ''}
                  placeholder="Cue, pain check, or tempo..."
                  onChange={(e) => updateItem(nIdx, { note: e.target.value, touched: true })}
                />
              </div>
              <div>
                <div className="field-label">Effort / Tag</div>
                <div className="day-strip" style={{ marginBlockEnd: 0 }}>
                  {['', 'Easy', 'Solid', 'RPE 9', 'PR attempt'].map((tag) => (
                    <button
                      key={tag || 'none'}
                      type="button"
                      className={`seg-btn ${(nItem.setTag || '') === tag ? 'active' : ''}`}
                      onClick={() => updateItem(nIdx, { setTag: tag, touched: true })}
                    >
                      {tag || 'None'}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => setNoteSheetIndex(null)}>
                Done
              </button>
            </div>
          );
        })()}
      </dialog>

      <dialog
        ref={swapDialogRef}
        className="app-dialog"
        aria-labelledby="swap-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          closeExercisePicker();
        }}
      >
        <div className="dialog-header">
          <h2 id="swap-dialog-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
            {exercisePicker?.mode === 'add' ? 'Add Exercise' : 'Swap Movement'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Close exercise picker dialog"
            onClick={closeExercisePicker}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <label htmlFor="swap-search" className="field-label">
          {exercisePicker?.mode === 'add' ? 'Search catalog or type movement (e.g. Curl 3x10)' : 'Search exercise database'}
        </label>
        <input
          id="swap-search"
          type="text"
          value={swapQuery}
          onChange={(e) => setSwapQuery(e.target.value)}
          placeholder={exercisePicker?.mode === 'add' ? 'e.g. Hammer Curl 3x12 or 2K Row' : 'e.g. Incline Dumbbell Press'}
          style={{ marginBlockEnd: '0.75rem' }}
        />

        <div className="row-list" style={{ maxBlockSize: '260px', overflow: 'auto', paddingBlockEnd: '0.75rem' }}>
          {swapQuery.trim() && (
            <div className="row-item" style={{ paddingBlock: '0.6rem' }}>
              <div className="small" style={{ marginBlockEnd: '0.35rem' }}>
                <strong>{swapQuery.trim()}</strong>
              </div>
              <div className="toolbar">
                <button type="button" className="btn btn-sm" onClick={() => handlePickExercise(swapQuery, 'today')}>
                  Just today
                </button>
                {!editingSession && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handlePickExercise(swapQuery, 'program')}
                  >
                    {exercisePicker?.mode === 'add' ? 'Add to plan' : 'Update plan'}
                  </button>
                )}
              </div>
            </div>
          )}

          {swapSubstitutes.length > 0 && (
            <div style={{ marginBlockEnd: '0.5rem' }}>
              <div className="small muted" style={{ fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', paddingBlockEnd: '0.25rem' }}>
                Similar Alternatives
              </div>
              {swapSubstitutes.map((ex) => (
                <div key={`sub-${ex.id}`} className="row-item" style={{ paddingBlock: '0.5rem' }}>
                  <div className="small" style={{ marginBlockEnd: '0.25rem' }}>
                    <strong>{ex.name}</strong> <span className="muted">({ex.category})</span>
                  </div>
                  <div className="toolbar">
                    <button type="button" className="btn btn-sm" onClick={() => handlePickExercise(ex.name, 'today')}>
                      Just today
                    </button>
                    {!editingSession && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => handlePickExercise(ex.name, 'program')}>
                        Update plan
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {swapResults.map((ex) => {
            const hint = getPickerPrevHint(ex.name, ex.id);
            return (
              <div key={ex.id} className="row-item" style={{ paddingBlock: '0.6rem' }}>
                <div className="small" style={{ marginBlockEnd: hint ? '0.15rem' : '0.35rem' }}>
                  <strong>{ex.name}</strong> <span className="muted">({ex.category})</span>
                </div>
                {hint && (
                  <div className="small muted num" style={{ marginBlockEnd: '0.35rem' }}>
                    {hint}
                  </div>
                )}
                <div className="toolbar">
                  <button type="button" className="btn btn-sm" onClick={() => handlePickExercise(ex.name, 'today')}>
                    Just today
                  </button>
                  {!editingSession && !freestyleMode && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handlePickExercise(ex.name, 'program')}
                    >
                      {exercisePicker?.mode === 'add' ? 'Add to plan' : 'Update plan'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </dialog>
    </section>
  );
}
