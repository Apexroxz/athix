import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CaretLeft, CaretRight, Check, Plus, SlidersHorizontal, X } from '@phosphor-icons/react';
import { CalendarDialog, formatFriendlyDate } from './MinimalCalendar.jsx';
import WeekSquares from './WeekSquares.jsx';
import DaySheet from './DaySheet.jsx';
import { getSportColor } from '../lib/shareCardModel.js';
import PlateCalculatorDialog from './PlateCalculator.jsx';
import { getItemTrackingKey, resolveActiveSetIndex, triggerHaptic } from '../lib/gymUtilities.js';
import {
  cancelUnfinishedWorkoutReminder,
  hideActiveSessionNotification,
} from '../lib/notifications.js';
import { compressImageFile } from '../lib/photoUtils.js';
import { db, getSetting, rememberAliasMapping, rememberCustomExercises, saveNewProgramVersion, setSetting, toLocalDateString } from '../lib/db.js';
import { computeSessionSummary, getDisciplineMeta, getSuggestedNextDay } from '../lib/analytics.js';
import { classifyEnergySystem, computeSessionRpeLoad } from '../lib/sportsScience.js';
import {
  convertDistanceFromKm,
  convertWeightFromKg,
  convertWeightToKg,
  formatSecondsToTime,
  getModalityMeta,
  parseDurationInput, plainDayTitle } from '../lib/modalities.js';
import { parseCrossFitScore, parseWorkoutPlan } from '../lib/workoutParser.js';
import { getExerciseSubstitutes, getFocusStarterLifts, getShortExerciseName, searchExerciseCatalog, resolveMovementName } from '../lib/exerciseCatalog.js';
import { playRestCompleteChime } from '../lib/restAudio.js';
import {
  LIFTING_MODS,
  buildInitialLoggedItem,
  createInitialItemsForDay,
  getExerciseTabLabel,
  getSortedCompletedSessions,
  hydrateItemsFromSession,
  isItemCompleted,
  isLiftingItem,
} from '../lib/sessionModel.js';
import { draftHasWork, selectLoggedItems } from '../lib/sessionSave.js';
import ExerciseFocusCard, { findNextOpenExercise } from './ExerciseFocusCard.jsx';
import Stepper from './Stepper.jsx';
import BoxingCard from './BoxingCard.jsx';
import CrossFitCard from './CrossFitCard.jsx';
import RunningCard from './RunningCard.jsx';
import ForTimeDialog from './ForTimeDialog.jsx';
import PartialSaveDialog from './PartialSaveDialog.jsx';
import NoteSheetDialog from './NoteSheetDialog.jsx';
import KeypadDialog from './KeypadDialog.jsx';
import ExercisePickerDialog from './ExercisePickerDialog.jsx';
import ActionSheetDialog from './ActionSheetDialog.jsx';
import SessionToolsDialog from './SessionToolsDialog.jsx';
import { useSessionClock } from '../lib/useSessionClock.js';
import { useRestTimer } from '../lib/useRestTimer.js';
import { resolveSessionTiming, shouldPromptIdleFinish } from '../lib/sessionDuration.js';
import { useDraftPersistence } from '../lib/useDraftPersistence.js';
import { useDialogOpenSync } from '../lib/useDialogOpenSync.js';
import { useActiveSessionNotification } from '../lib/useActiveSessionNotification.js';
import { useScreenWakeLock } from '../lib/nativeDevice.js';
import SortableExerciseTabs from './SortableExerciseTabs.jsx';

const WEEKDAY_PREFIX_RE = /^(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b(\s*(?:[-–—:/|]\s*)?)?/i;
const WEEKDAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function stripWeekdayPrefix(title = '') {
  const raw = String(title || '').trim();
  const stripped = raw.replace(WEEKDAY_PREFIX_RE, '').trim();
  return stripped || raw;
}

export function formatDayTitleForDate(title = '', localDate = '') {
  const raw = String(title || '').trim();
  if (!raw) return raw;
  const match = raw.match(WEEKDAY_PREFIX_RE);
  if (!match) return raw;
  const dateObj = localDate ? new Date(`${localDate}T12:00:00`) : new Date();
  if (Number.isNaN(dateObj.getTime())) return raw;
  const matchedDay = match[1];
  const sep = match[2] || '';
  const isShort = matchedDay.length <= 4;
  const actualDay = isShort
    ? WEEKDAY_NAMES_SHORT[dateObj.getDay()]
    : WEEKDAY_NAMES_FULL[dateObj.getDay()];
  const rest = raw.slice(match[0].length).trim();
  if (!rest) return actualDay;
  return `${actualDay}${sep || ' '}${rest}`;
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
  repeatTitle = '',
  onQuickStarted,
  startDayId = null,
  onDayStarted,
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
  const [freestyleTitle, setFreestyleTitle] = useState('Quick Workout');
  const [sessionTitleOverride, setSessionTitleOverride] = useState('');
  const [editingQuickTitle, setEditingQuickTitle] = useState(false);

  useEffect(() => {
    const onExitWorkout = () => {
      setSessionStarted(false);
      setFreestyleMode(false);
      setEditingQuickTitle(false);
    };
    window.addEventListener('athix:exit-workout', onExitWorkout);
    return () => window.removeEventListener('athix:exit-workout', onExitWorkout);
  }, []);
  const selectedDay = useMemo(
    () => (freestyleMode ? null : days.find((d) => d.id === selectedDayId) || days[0]),
    [freestyleMode, days, selectedDayId]
  );
  const [sessionStarted, setSessionStarted] = useState(false);
  const [localDate, setLocalDate] = useState(() => toLocalDateString(new Date()));
  const [status, setStatus] = useState('completed');
  const [effortZone, setEffortZone] = useState('');
  const [sessionRpe, setSessionRpe] = useState(null);
  const [phaseTag, setPhaseTag] = useState(null);
  const [readiness, setReadiness] = useState(null);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState([]);
  const [showPhotos, setShowPhotos] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [noteSheetIndex, setNoteSheetIndex] = useState(null);
  const [actionSheetIndex, setActionSheetIndex] = useState(null);
  const [partialSavePrompt, setPartialSavePrompt] = useState(null);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);

  const draftKey = freestyleMode
    ? `draft-freestyle-${localDate}`
    : activeProgram
    ? `draft-${activeProgram.id}-${selectedDayId}-${localDate}`
    : `draft-none-${localDate}`;

  // Session/WOD clock + timestamp-based rest timer (persisted across tab switches)
  // Declared before resetSession so setSessionStartedAt is initialized when
  // resetSession's useCallback dependency array is evaluated (avoids TDZ error).
  const [restSoundEnabled, setRestSoundEnabled] = useState(true);
  const restSoundEnabledRef = useRef(true);
  restSoundEnabledRef.current = restSoundEnabled;
  const audioCtxRef = useRef(null);
  const {
    sessionStartedAt,
    setSessionStartedAt,
    lastActivityAt,
    setLastActivityAt,
    markActivity,
    sessionElapsedSec,
    clockMode,
    setClockMode,
  } = useSessionClock({
    editingSession,
    sessionStarted,
    freestyleMode,
    restSoundEnabledRef,
    audioCtxRef,
    onNotify,
  });
  const [manualDurationMin, setManualDurationMin] = useState(() => {
    if (!editingSession) return '';
    if (editingSession.manualDurationMin > 0) return String(editingSession.manualDurationMin);
    if (editingSession.metrics?.totalDurationMin > 0 && !editingSession.metrics?.durationEstimated) {
      return String(Math.round(editingSession.metrics.totalDurationMin));
    }
    return '';
  });
  const [idleFinishPrompt, setIdleFinishPrompt] = useState(null);

  // State used by resetSession — declared before resetSession to avoid TDZ
  // errors when the useCallback dependency array is evaluated.
  const [reopenedDoneRows, setReopenedDoneRows] = useState({});
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [items, setItems] = useState([]);
  const plannedItemCountRef = useRef(null);
  const startRestTimerRef = useRef(null);

  const resetSession = useCallback(() => {
    db.drafts.delete(draftKey);
    cancelUnfinishedWorkoutReminder();
    if (typeof startRestTimerRef.current === 'function') startRestTimerRef.current(0);
    plannedItemCountRef.current = Array.isArray(selectedDay?.items) ? selectedDay.items.length : null;
    setItems(createInitialItemsForDay(selectedDay, allSessions));
    setNotes('');
    setSessionStartedAt(null);
    setLastActivityAt(null);
    setFocusedIndex(0);
    setReopenedDoneRows({});
  }, [draftKey, selectedDay, allSessions, createInitialItemsForDay, setNotes, setSessionStartedAt, setLastActivityAt, setFocusedIndex, setReopenedDoneRows, cancelUnfinishedWorkoutReminder, setItems]);
  const [keypadTarget, setKeypadTarget] = useState(null);
  const [plateCalcWeight, setPlateCalcWeight] = useState(null);
  const actionSheetRef = useRef(null);
  const noteSheetRef = useRef(null);
  const sessionMenuRef = useRef(null);
  const keypadDialogRef = useRef(null);
  const partialSaveDialogRef = useRef(null);
  const forTimeDialogRef = useRef(null);
  const [forTimePrompt, setForTimePrompt] = useState(null);
  const [activeSetIndex, setActiveSetIndexState] = useState(0);
  const activeSetTrackerRef = useRef({ itemKey: null, setIndex: 0 });
  const setActiveSetIndex = useCallback(
    (idxOrFn) => {
      setActiveSetIndexState((prev) => {
        const next = typeof idxOrFn === 'function' ? idxOrFn(prev) : idxOrFn;
        const safe = Number.isFinite(next) ? Math.max(0, next) : 0;
        const currItem = items[focusedIndex];
        activeSetTrackerRef.current = {
          itemKey: getItemTrackingKey(currItem),
          setIndex: safe,
        };
        return safe;
      });
    },
    [items, focusedIndex]
  );
  useEffect(() => {
    const currItem = items[focusedIndex];
    const resolved = resolveActiveSetIndex(currItem, activeSetTrackerRef.current);
    activeSetTrackerRef.current = resolved;
    setActiveSetIndexState((prev) => (prev === resolved.setIndex ? prev : resolved.setIndex));
  }, [items, focusedIndex]);
  const [showAllExercises, setShowAllExercises] = useState(false);
  useScreenWakeLock(Boolean(editingSession || freestyleMode || sessionStarted));
  const [selectedWeekDate, setSelectedWeekDate] = useState(null);
  const [exercisePicker, setExercisePicker] = useState(null); // null | { mode: 'swap', index } | { mode: 'add' }
  const [swapQuery, setSwapQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const exerciseRefs = useRef([]);
  const exerciseTabRefs = useRef([]);
  useEffect(() => {
    const el = exerciseTabRefs.current[focusedIndex];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [focusedIndex, items.length]);
  const { restPresetSec, setRestPresetSec, hasCustomRestPreset, restSecondsLeft, startRestTimer } = useRestTimer({
    setClockMode,
    restSoundEnabledRef,
    audioCtxRef,
  });
  startRestTimerRef.current = startRestTimer;

  const swapDialogRef = useRef(null);

  // In-progress draft detection + autosave (persisted across reloads/tab hides)
  const { setHasDraftEdits, resumeDraftInfo, setResumeDraftInfo, draftSaveTimerRef, skipDraftSaveRef } = useDraftPersistence({
    editingSession,
    freestyleMode,
    selectedDay,
    activeProgram,
    sessionStarted,
    draftKey,
    items,
    notes,
    photos,
    status,
    effortZone,
    sessionRpe,
    phaseTag,
    readiness,
    sessionStartedAt,
    lastActivityAt,
    onDraftError: () => onNotify('Could not auto-save draft — storage may be full.'),
  });

  useEffect(() => {
    getSetting('restSound', true).then((val) => setRestSoundEnabled(val !== false)).catch(() => {});
  }, []);

  useEffect(() => {
    const currSets = items[focusedIndex]?.sets || [];
    const firstUndone = currSets.findIndex((s) => !s.done);
    setActiveSetIndex(firstUndone >= 0 ? firstUndone : 0);
  }, [focusedIndex]);

  useEffect(() => {
    const active = Boolean(editingSession || freestyleMode || sessionStarted);
    onActiveWorkoutChange?.(active);
    return () => {
      onActiveWorkoutChange?.(false);
    };
  }, [editingSession, freestyleMode, sessionStarted]);

  // Every workout opens at the top, and a rest from another workout doesn't follow along.
  const isLogging = Boolean(editingSession || freestyleMode || sessionStarted);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [isLogging]);

  useEffect(() => {
    if (quickStartNonce > 0) {
      setFreestyleMode(true);
      setSessionStartedAt(null); setLastActivityAt(null);
      setSessionStarted(true);
      if (repeatTitle) {
        setFreestyleTitle(repeatTitle);
      } else {
        setExercisePicker({ mode: 'add' });
      }
      setSwapQuery('');
      onQuickStarted?.();
    }
  }, [quickStartNonce]);

  useEffect(() => {
    if (!startDayId || !days.some((d) => d.id === startDayId)) return;
    setSelectedDayId(startDayId);
    setFreestyleMode(false);
    setSessionStartedAt(null); setLastActivityAt(null);
    setSessionStarted(true);
    onDayStarted?.();
  }, [startDayId, days]);

  useEffect(() => {
    if (editingSession) {
      setLocalDate(editingSession.localDate);
      setStatus(editingSession.status || 'completed');
      setEffortZone(editingSession.effortZone || '');
      setSessionRpe(editingSession.sessionRpe ?? null);
      setPhaseTag(editingSession.phaseTag ?? null);
      setReadiness(editingSession.readiness ?? null);
      setNotes(editingSession.notes || '');
      setPhotos(Array.isArray(editingSession.photos) ? editingSession.photos : []);
      setShowPhotos(false);
      setItems(hydrateItemsFromSession(editingSession, weightUnit));
      setShowOptions(Boolean(editingSession.notes || editingSession.effortZone || editingSession.status !== 'completed'));
      setReopenedDoneRows({ 0: true });
      setFocusedIndex(0);
      return;
    }
    if (days.length > 0 && !days.some((d) => d.id === selectedDayId)) {
      setSelectedDayId(days[0].id);
    }
  }, [editingSession, days, selectedDayId, weightUnit]);

  useEffect(() => {
    if (editingSession) return;
    let cancelled = false;
    async function loadDraftOrInit() {
      if (freestyleMode) {
        const existingDraft = await db.drafts.get(draftKey);
        if (!cancelled && existingDraft?.data?.items?.length) {
          setItems(existingDraft.data.items);
          setNotes(existingDraft.data.notes || '');
          setPhotos(Array.isArray(existingDraft.data.photos) ? existingDraft.data.photos : []);
          setStatus(existingDraft.data.status || 'completed');
          setEffortZone(existingDraft.data.effortZone || '');
          setSessionRpe(existingDraft.data.sessionRpe ?? null);
          setPhaseTag(existingDraft.data.phaseTag ?? null);
          setReadiness(existingDraft.data.readiness ?? null);
          setSessionStartedAt(existingDraft.data.startedAt || null);
          setLastActivityAt(existingDraft.data.lastActivityAt || existingDraft.data.startedAt || null);
          setFocusedIndex(0);
        } else if (!cancelled) {
          setItems([]);
          setNotes('');
          setPhotos([]);
          setStatus('completed');
          setEffortZone('');
          setSessionRpe(null);
          setPhaseTag(null);
          setReadiness(null);
          setSessionStartedAt(null);
          setLastActivityAt(null);
          setFocusedIndex(0);
        }
        setReopenedDoneRows({});
        return;
      }
      if (!selectedDay) {
        plannedItemCountRef.current = null;
        setItems([]);
        return;
      }
      const existingDraft = await db.drafts.get(draftKey);
      if (!cancelled && existingDraft?.data?.items?.length) {
        if (plannedItemCountRef.current === null) {
          plannedItemCountRef.current = Array.isArray(selectedDay.items) ? selectedDay.items.length : null;
        }
        setItems(existingDraft.data.items);
        setNotes(existingDraft.data.notes || '');
        setPhotos(Array.isArray(existingDraft.data.photos) ? existingDraft.data.photos : []);
        setStatus(existingDraft.data.status || 'completed');
        setEffortZone(existingDraft.data.effortZone || '');
        setSessionRpe(existingDraft.data.sessionRpe ?? null);
        setPhaseTag(existingDraft.data.phaseTag ?? null);
        setReadiness(existingDraft.data.readiness ?? null);
        setSessionStartedAt(existingDraft.data.startedAt || null);
        setLastActivityAt(existingDraft.data.lastActivityAt || existingDraft.data.startedAt || null);
        const firstIncomplete = existingDraft.data.items.findIndex(
          (it) => !isItemCompleted(it, selectedDay.modality)
        );
        setFocusedIndex(firstIncomplete === -1 ? 0 : firstIncomplete);
      } else if (!cancelled) {
        plannedItemCountRef.current = Array.isArray(selectedDay.items) ? selectedDay.items.length : null;
        setItems(createInitialItemsForDay(selectedDay, allSessions));
        setNotes('');
        setPhotos([]);
        setStatus('completed');
        setEffortZone('');
        setSessionStartedAt(null);
        setLastActivityAt(null);
        setFocusedIndex(0);
      }
      setReopenedDoneRows({});
    }
    loadDraftOrInit();
    return () => {
      cancelled = true;
    };
  }, [draftKey, selectedDay, freestyleMode, editingSession]);

  useDialogOpenSync(noteSheetRef, noteSheetIndex !== null);

  useEffect(() => {
    const dlg = swapDialogRef.current;
    if (!dlg) return;
    if (exercisePicker !== null && !dlg.open) dlg.showModal();
    if (exercisePicker === null && dlg.open) {
      dlg.close();
      document.documentElement.classList.remove('keyboard-open');
    }
  }, [exercisePicker]);

  useDialogOpenSync(actionSheetRef, actionSheetIndex !== null);
  useDialogOpenSync(sessionMenuRef, sessionMenuOpen);
  useDialogOpenSync(keypadDialogRef, keypadTarget !== null);
  useDialogOpenSync(partialSaveDialogRef, partialSavePrompt !== null);
  useDialogOpenSync(forTimeDialogRef, forTimePrompt !== null);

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

  const displayModality = editingSession?.modality || (freestyleMode ? (items[0]?.itemModality || 'weightlifting') : selectedDay?.modality);

  // Keep the OS/browser "active session" notification in sync with progress.
  useActiveSessionNotification({
    editingSession,
    sessionStarted,
    freestyleMode,
    items,
    selectedDayTitle: selectedDay?.title,
    displayModality,
    sessionStartedAt,
  });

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
            className={resumeDraftInfo ? 'btn' : 'btn btn-primary'}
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

  // Days with no movements are hidden from Today so the deck only shows real workouts.
  const playableDays = days.filter((d) => (d.items || []).length > 0);
  const todayDays = playableDays.length > 0 ? playableDays : days;

  if (!editingSession && !freestyleMode && !sessionStarted && activeProgram && todayDays.length > 0) {
    const suggestedIdx = Math.max(
      0,
      todayDays.findIndex((d) => d.id === suggestedNext?.day?.id)
    );
    const orderedDays =
      suggestedIdx > 0
        ? [...todayDays.slice(suggestedIdx), ...todayDays.slice(0, suggestedIdx)]
        : todayDays;
    const nextDay = orderedDays[0];
    const otherDays = orderedDays.slice(1);
    const now = new Date();
    const dow = (now.getDay() + 6) % 7;
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - dow);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const weekStartStr = toLocalDateString(weekStart);
    const weekEndStr = toLocalDateString(weekEnd);
    const doneToday = (allSessions || []).filter((s) => s.status === 'completed' && s.localDate === localDate);
    const begin = (day) => {
      if (!resumeDraftInfo || resumeDraftInfo.dayId !== day.id) startRestTimer(0);
      setSelectedDayId(day.id);
      setFreestyleMode(false);
      setSessionStartedAt(null); setLastActivityAt(null);
      setSessionStarted(true);
    };

    return (
      <section aria-labelledby="start-session-heading" className="page">
        {resumeDraftInfo && (
          <div className="resume-card" role="status">
            <div>
              <span className="card-label">{resumeDraftInfo.isFromPreviousDay ? `Not finished, ${formatFriendlyDate(resumeDraftInfo.draftDate).replace(' · ', ', ')}` : 'Not finished yet'}</span>
              <h3 className="plan-day-name">{plainDayTitle(resumeDraftInfo.title)}</h3>
              <p>{resumeDraftInfo.doneCount} of {resumeDraftInfo.totalCount} exercises done</p>
            </div>
            <div className="btn-grid-2">
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const snap = resumeDraftInfo;
                  const savedDraft = await db.drafts.get(snap.key).catch(() => null);
                  if (snap.draftDate) {
                    setLocalDate(snap.draftDate);
                  }
                  // The plan changed since this workout started: finish it as a quick workout.
                  const planDayGone = !snap.isFreestyle && !snap.dayId;
                  if (planDayGone && savedDraft) {
                    const freeKey = `draft-freestyle-${snap.draftDate}`;
                    if (draftHasWork(await db.drafts.get(freeKey).catch(() => null))) {
                      onNotify('Finish or discard your quick workout first, then resume this one.');
                      return;
                    }
                    await db.drafts.put({ ...savedDraft, key: freeKey });
                    await db.drafts.delete(snap.key);
                    setFreestyleTitle(snap.title);
                  }
                  if (snap.isFreestyle || planDayGone) {
                    setFreestyleMode(true);
                  } else if (snap.dayId) {
                    setSelectedDayId(snap.dayId);
                    setFreestyleMode(false);
                  }
                  if (savedDraft?.data?.items?.length) {
                    setItems(savedDraft.data.items);
                    setNotes(savedDraft.data.notes || '');
                    setPhotos(Array.isArray(savedDraft.data.photos) ? savedDraft.data.photos : []);
                    setStatus(savedDraft.data.status || 'completed');
                    setEffortZone(savedDraft.data.effortZone || '');
                    setSessionRpe(savedDraft.data.sessionRpe ?? null);
                    setPhaseTag(savedDraft.data.phaseTag ?? null);
                    setReadiness(savedDraft.data.readiness ?? null);
                    setSessionStartedAt(savedDraft.data.startedAt || null);
                    setLastActivityAt(savedDraft.data.lastActivityAt || savedDraft.data.startedAt || null);
                  }
                  setSessionStarted(true);
                }}
              >
                Resume
              </button>
              <button
                type="button"
                className="btn rest-more"
                onClick={async () => {
                  const snapshot = resumeDraftInfo;
                  const savedDraft = await db.drafts.get(snapshot.key).catch(() => null);
                  await db.drafts.delete(snapshot.key).catch(() => {});
                  cancelUnfinishedWorkoutReminder();
                  startRestTimer(0);
                  setResumeDraftInfo(null);
                  onNotify('Workout thrown away.', savedDraft ? {
                    label: 'Undo',
                    onClick: async () => {
                      await db.drafts.put(savedDraft).catch(() => {});
                      setResumeDraftInfo(snapshot);
                    },
                  } : null);
                }}
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {resumeDraftInfo?.dayId === nextDay.id ? (
          <h2 id="start-session-heading" className="visually-hidden">Today</h2>
        ) : (
        <>
        <div>
          <p className="page-sub">{doneToday.length > 0 ? 'Done for today. Next up' : 'Next up'}</p>
          <h2 id="start-session-heading" className="page-title">{plainDayTitle(nextDay.title)}</h2>
        </div>
        <div className="bento-card next-day">
          <ul className="plain-list">
            {(nextDay.items || []).slice(0, 6).map((it, i) => (
              <li key={it.id || i}>
                <span><i className="sport-dot" style={{ background: getSportColor(it.itemModality || nextDay.modality) }} aria-hidden="true" />{getShortExerciseName(it.name)}</span>
              </li>
            ))}
          </ul>
          {(nextDay.items || []).length > 6 && <p className="muted">and {nextDay.items.length - 6} more</p>}
          <button type="button" className={`btn btn-main ${resumeDraftInfo ? 'btn-soft' : 'btn-primary'}`} onClick={() => begin(nextDay)}>
            Start workout
          </button>
        </div>
        </>
        )}

        <div>
          <h3 className="section-title">This week</h3>
          <WeekSquares startStr={weekStartStr} endStr={weekEndStr} sessions={allSessions} onSelect={setSelectedWeekDate} />
        </div>
        <DaySheet date={selectedWeekDate} sessions={allSessions} weightUnit={weightUnit} distUnit={distUnit} onClose={() => setSelectedWeekDate(null)} />

        <div className="sheet-stack">
          <h3 className="section-title">Something else today?</h3>
          {otherDays.map((day) => {
            const lastHit = (allSessions || [])
              .filter((s) => s.status === 'completed' && (s.dayId === day.id || (s.dayTitle || '').toLowerCase() === (day.title || '').toLowerCase()))
              .sort((a, b) => (b.localDate || '').localeCompare(a.localDate || ''))[0];
            return (
              <button key={day.id} type="button" className="exercise-list-row" onClick={() => begin(day)}>
                <span>
                  <span className="pick-name">{plainDayTitle(day.title)}</span>
                  <span className="pick-hint">
                    {(day.items || []).length} {(day.items || []).length === 1 ? 'exercise' : 'exercises'}
                    {lastHit ? `, last done ${new Date(`${lastHit.localDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
                  </span>
                </span>
                <CaretRight size={20} weight="bold" aria-hidden="true" />
              </button>
            );
          })}
          <button
            type="button"
            className="exercise-list-row"
            onClick={() => {
              setFreestyleMode(true);
              setSessionStartedAt(null); setLastActivityAt(null);
              setSessionStarted(true);
              setExercisePicker({ mode: 'add' });
              setSwapQuery('');
            }}
          >
            <span>
              <span className="pick-name">Quick workout</span>
              <span className="pick-hint">No plan, just log what you do</span>
            </span>
            <Plus size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  const displayTitle = sessionTitleOverride.trim()
    ? sessionTitleOverride.trim()
    : editingSession
    ? `Edit: ${editingSession.dayTitle}`
    : freestyleMode
    ? freestyleTitle.trim() || 'Quick Workout'
    : plainDayTitle(selectedDay?.title);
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
    const loggedActivity =
      patch?.completed === true ||
      (Array.isArray(patch?.sets) && patch.sets.some((s) => s.done)) ||
      (patch?.roundsCompleted != null && Number(patch.roundsCompleted) > 0) ||
      Boolean(patch?.durationInput) ||
      Boolean(patch?.scoreInput);
    if (!editingSession && loggedActivity) {
      markActivity();
    }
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

  /** What was logged so far, in a few words. Empty when nothing is logged yet. */
  function describeLogged(item) {
    const mod = item.itemModality || displayModality;
    if (LIFTING_MODS.includes(mod)) {
      const doneSets = (item.sets || []).filter((st) => st.done && !st.isWarmup);
      return doneSets
        .map((st) => (item.isBodyweight && !st.weightKg ? `${st.reps}` : `${convertWeightFromKg(st.weightKg || 0, weightUnit)}×${st.reps}`))
        .join(', ');
    }
    if (!item.completed) return '';
    if (mod === 'crossfit') return item.scoreDisplay || item.scoreInput || 'Completed';
    if (mod === 'boxing' || mod === 'hiit') {
      const rounds = Number(item.roundsCompleted) || 0;
      return rounds > 0 ? `${rounds} rounds of ${item.roundMin ?? 3} min` : '';
    }
    if (mod === 'running' || mod === 'cardio') {
      const time = item.durationInput || (item.durationSec > 0 ? formatSecondsToTime(Math.round(item.durationSec)) : '');
      return [item.distanceKm > 0 ? `${convertDistanceFromKm(item.distanceKm, distUnit)} ${distUnit}` : '', time].filter(Boolean).join(' in ');
    }
    return item.durationMin > 0 ? `${item.durationMin} min` : '';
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
      const effectiveEditOrigin =
        applyMode === 'program' && activeProgram && selectedDay && !editingSession && !freestyleMode
          ? 'updatedPlan'
          : 'justToday';
      const swappedLogged = {
        ...buildInitialLoggedItem(templateItem, fallbackMod, sortedPrevCompleted),
        ...(existing?.plannedTargets ? { plannedTargets: existing.plannedTargets } : {}),
        ...(existing?.name ? { swappedFrom: { canonicalId: existing.canonicalId ?? null, name: existing.name } } : {}),
        editOrigin: effectiveEditOrigin,
      };
      setItems((prev) => prev.map((it, i) => (i === targetIdx ? swappedLogged : it)));
      setHasDraftEdits(true);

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
        onNotify(`Swapped to ${resolved.canonicalName}.`);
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
      const effectiveEditOrigin =
        applyMode === 'program' && activeProgram && selectedDay && !editingSession && !freestyleMode
          ? 'updatedPlan'
          : 'justToday';
      const newLogged = {
        ...buildInitialLoggedItem(templateItem, fallbackMod, sortedPrevCompleted),
        editOrigin: effectiveEditOrigin,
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
        onNotify(`Added ${resolved.canonicalName}.`);
      }
    }

    setExercisePicker(null);
    setSwapQuery('');
  }

  async function handleSaveSession(forcePartial = false, finishTimingOverride = null) {
    const anyTouched = items.some((it) => it.touched || it.completed || it.skipped || (it.sets || []).some((s) => s.done));
    if (!editingSession && !anyTouched) {
      onNotify('Nothing logged yet. Tap Done on a set first.');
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
      const activeItems = selectLoggedItems(items, displayModality, { editing: Boolean(editingSession) });
      if (activeItems.length === 0) {
        onNotify('Nothing logged yet. Tap Done on a set first.');
        return;
      }

      const preparedItems = activeItems.map((item, idx) => {
        const stampedItem = { ...item, orderIndex: idx };
        if (isLiftingItem(stampedItem, displayModality)) return stampedItem;
        if (stampedItem.itemModality === 'crossfit') {
          const cf = parseCrossFitScore(stampedItem.scoreInput, stampedItem.wodFormat);
          return {
            ...stampedItem,
            scoreDisplay: cf?.display || stampedItem.scoreInput || 'Completed',
            numericScore: cf?.numericScore ?? null,
            scoreDirection: cf?.direction || 'higher_is_better',
          };
        }
        if (stampedItem.itemModality === 'running' || stampedItem.itemModality === 'cardio') {
          const secs = parseDurationInput(stampedItem.durationInput);
          return {
            ...stampedItem,
            durationSec: secs ?? null,
          };
        }
        return stampedItem;
      });

      const nowMs = Date.now();
      if (!editingSession && !finishTimingOverride && shouldPromptIdleFinish(lastActivityAt, nowMs)) {
        const idleMin = Math.round((nowMs - lastActivityAt) / 60000);
        setIdleFinishPrompt({ forcePartial, idleMin });
        setSaving(false);
        return;
      }

      const resolvedTiming = resolveSessionTiming({
        editingSession,
        sessionStartedAt,
        lastActivityAt,
        now: nowMs,
        manualDurationMin: editingSession ? manualDurationMin : null,
        useLastActivityAsEnd: finishTimingOverride === 'lastActivity',
      });
      const finishedAt = resolvedTiming.finishedAt || nowMs;
      const startedAt = resolvedTiming.startedAt;
      const sessionBwKg = Number(editingSession?.bodyweightKg) || Number(athleteProfile?.bodyweightKg) || 0;
      const { items: computedItems, metrics } = computeSessionSummary(
        preparedItems,
        resolvedTiming,
        sessionBwKg
      );
      const loggedActivityMin = computedItems.reduce((sum, it) => {
        const m = it?.itemModality || (freestyleMode ? computedItems[0]?.itemModality : selectedDay?.modality);
        if (m === 'running' || m === 'cardio' || m === 'boxing' || m === 'hiit') {
          return sum + (Number(it.durationMin) || 0);
        }
        return sum;
      }, 0);
      const effectiveDurMin = Math.max(
        Number(resolvedTiming.manualDurationMin ?? metrics?.totalDurationMin) || 0,
        loggedActivityMin
      ) || null;
      const sRpeLoad = computeSessionRpeLoad(sessionRpe, effectiveDurMin);
      const energySystem = classifyEnergySystem(
        computedItems,
        freestyleMode ? (computedItems[0]?.itemModality || 'weightlifting') : selectedDay?.modality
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

      const plannedItemCount = editingSession
        ? (editingSession.plannedItemCount ?? null)
        : freestyleMode
        ? null
        : (plannedItemCountRef.current ?? (Array.isArray(selectedDay?.items) ? selectedDay.items.length : null));
      const breakReason = editingSession?.breakReason ?? null;

      if (editingSession) {
        await db.sessions.update(editingSession.id, {
          localDate,
          status,
          effortZone,
          sessionRpe,
          sRpeLoad,
          phaseTag,
          readiness,
          energySystem,
          notes: notes.trim(),
          photos,
          bodyweightKg: sessionBwKg,
          startedAt: resolvedTiming.startedAt,
          finishedAt: resolvedTiming.finishedAt,
          manualDurationMin: resolvedTiming.manualDurationMin,
          ...(plannedItemCount !== null ? { plannedItemCount } : {}),
          ...(breakReason ? { breakReason } : {}),
          items: computedItems,
          metrics,
        });
        onNotify(`Updated ${editingSession.dayTitle}.`);
        startRestTimer(0);
        await onSessionSaved(editingSession.id);
        return;
      }

      const savedId = await db.sessions.add({
        localDate,
        timestamp: finishedAt,
        startedAt,
        finishedAt: startedAt ? finishedAt : null,
        manualDurationMin: resolvedTiming.manualDurationMin,
        bodyweightKg: sessionBwKg,
        programId: freestyleMode ? null : activeProgram.id,
        programVersion: freestyleMode ? null : activeProgram.version,
        dayId: freestyleMode ? 'freestyle' : selectedDay.id,
        dayTitle: sessionTitleOverride.trim() || (freestyleMode ? (freestyleTitle.trim() || 'Quick Workout') : formatDayTitleForDate(selectedDay.title, localDate)),
        modality: freestyleMode ? (computedItems[0]?.itemModality || 'weightlifting') : selectedDay.modality,
        status,
        effortZone,
        sessionRpe,
        sRpeLoad,
        phaseTag,
        readiness,
        energySystem,
        ...(plannedItemCount !== null ? { plannedItemCount } : {}),
        ...(breakReason ? { breakReason } : {}),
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
      startRestTimer(0);
      onNotify(`Done. You showed up.`);
      setSessionTitleOverride('');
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
  const weightStep = weightUnit === 'lbs' ? 5 : 2.5;

  function closeExercisePicker() {
    setExercisePicker(null);
    if (freestyleMode && items.length === 0) {
      setFreestyleMode(false);
      setSessionStarted(false);
    }
  }

  return (
    <section aria-labelledby="today-heading" className="session-screen">
      {clockMode && (
        <div className="pinned-rest-bar" role="status" aria-live="polite">
          <span className="num" style={{ fontWeight: 700 }}>
            {clockMode.type === 'wod'
              ? `Stopwatch ${formatSecondsToTime(clockMode.elapsedSec)}`
              : `Rd ${clockMode.round}/${clockMode.totalRounds} · ${clockMode.phase === 'work' ? 'WORK' : 'REST'} ${formatSecondsToTime(clockMode.secLeft)}`}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ minHeight: '44px', minWidth: '56px' }}
            onClick={() => setClockMode(null)}
          >
            Stop
          </button>
        </div>
      )}

      <div className="session-head">
        {!editingSession && (
          <button
            type="button"
            className="btn icon-btn"
            aria-label="Back to Today"
            onClick={() => {
              setSessionStarted(false);
              setFreestyleMode(false);
            }}
          >
            <CaretLeft size={20} weight="bold" aria-hidden="true" />
          </button>
        )}
        <div className="session-head-text">
          {!editingSession && editingQuickTitle ? (
            <input
              type="text"
              className="clean-input"
              aria-label="Workout name"
              value={freestyleMode ? freestyleTitle : (sessionTitleOverride || formatDayTitleForDate(selectedDay?.title || '', localDate))}
              autoFocus
              onChange={(e) => {
                if (freestyleMode) setFreestyleTitle(e.target.value);
                else setSessionTitleOverride(e.target.value);
              }}
              onBlur={() => setEditingQuickTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingQuickTitle(false);
              }}
            />
          ) : (
            <h2 id="today-heading">{displayTitle}</h2>
          )}
          <p className="num">
            {items.length > 0 ? `Exercise ${Math.min(focusedIndex + 1, items.length)} of ${items.length}` : dayMeta.label}
            {!editingSession ? ` · ${formatSecondsToTime(sessionElapsedSec)}` : ''}
            {status === 'deload' ? ' · Light day' : ''}
          </p>
        </div>
        <button
          type="button"
          className="btn icon-btn"
          aria-label="Workout tools"
          onClick={() => setSessionMenuOpen(true)}
        >
          <SlidersHorizontal size={20} weight="bold" aria-hidden="true" />
        </button>
      </div>

      {editingSession && (
        <div className="bento-card" style={{ marginBlockEnd: '0.6rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <label htmlFor="edit-duration-min" className="small" style={{ fontWeight: 600 }}>
            Workout duration (min)
          </label>
          <input
            id="edit-duration-min"
            type="number"
            inputMode="numeric"
            min="1"
            placeholder="Optional"
            value={manualDurationMin}
            onChange={(e) => setManualDurationMin(e.target.value)}
            style={{ width: '96px', textAlign: 'right' }}
          />
        </div>
      )}

      {idleFinishPrompt && (
        <div className="bento-card" style={{ marginBlockEnd: '0.75rem', display: 'grid', gap: '0.5rem' }} role="alertdialog" aria-label="No recent activity">
          <strong style={{ fontSize: '0.95rem' }}>
            No activity for {idleFinishPrompt.idleMin} min
          </strong>
          <p className="small muted" style={{ margin: 0 }}>
            Do you want to end the workout at your last logged set, or right now?
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                const { forcePartial } = idleFinishPrompt;
                setIdleFinishPrompt(null);
                handleSaveSession(forcePartial, 'lastActivity');
              }}
            >
              End at last set
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                const { forcePartial } = idleFinishPrompt;
                setIdleFinishPrompt(null);
                handleSaveSession(forcePartial, 'now');
              }}
            >
              End now
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIdleFinishPrompt(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <SortableExerciseTabs
          items={items}
          focusedIndex={focusedIndex}
          showAllExercises={showAllExercises}
          exerciseTabRefs={exerciseTabRefs}
          onSelectIndex={(eIdx, it) => {
            setShowAllExercises(false);
            setFocusedIndex(eIdx);
            const setsArr = it.sets || [];
            const firstUndone = setsArr.findIndex((s) => !s.done);
            setActiveSetIndex(firstUndone >= 0 ? firstUndone : 0);
          }}
          onReorder={(fromIdx, toIdx) => {
            const origItems = items;
            const movedName = getExerciseTabLabel(items[fromIdx]?.name || 'Exercise');
            setItems((prev) => {
              const copy = [...prev];
              const [m] = copy.splice(fromIdx, 1);
              copy.splice(toIdx, 0, m);
              return copy.map((it, orderIdx) => ({ ...it, orderIndex: orderIdx }));
            });
            setHasDraftEdits(true);
            setFocusedIndex((prev) => {
              if (prev === fromIdx) return toIdx;
              if (fromIdx < prev && toIdx >= prev) return prev - 1;
              if (fromIdx > prev && toIdx <= prev) return prev + 1;
              return prev;
            });
            onNotify(`Moved ${movedName} to #${toIdx + 1}.`, {
              label: 'Undo',
              onClick: () => {
                setItems(origItems);
                setHasDraftEdits(true);
              },
            });
          }}
          onToggleList={() => setShowAllExercises((v) => !v)}
        />
      )}

      {!showAllExercises && items[focusedIndex] && LIFTING_MODS.includes(items[focusedIndex].itemModality || displayModality) && (
        <ExerciseFocusCard
          activeItem={items[focusedIndex]}
          focusedIndex={focusedIndex}
          items={items}
          displayModality={displayModality}
          activeSetIndex={activeSetIndex}
          setActiveSetIndex={setActiveSetIndex}
          setFocusedIndex={setFocusedIndex}
          updateItem={updateItem}
          formatSetsToRaw={formatSetsToRaw}
          startRestTimer={startRestTimer}
          setKeypadTarget={setKeypadTarget}
          setActionSheetIndex={setActionSheetIndex}
          weightUnit={weightUnit}
          weightStep={weightStep}
          restPresetSec={restPresetSec}
          hasCustomRestPreset={hasCustomRestPreset}
          editingSession={editingSession}
          freestyleMode={freestyleMode}
          selectedDayTitle={selectedDay?.title}
          finishWorkout={() => handleSaveSession(false)}
          onNotify={onNotify}
        />
      )}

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

      {showAllExercises && (
        <div className="exercise-list">
          {items.map((item, idx) => {
            const done = isItemCompleted(item, displayModality);
            const setsLeft = (item.sets || []).filter((st) => !st.done).length;
            return (
              <button
                key={item.id || idx}
                type="button"
                className={`exercise-list-row ${done && !item.skipped ? 'is-done' : ''}`}
                onClick={() => {
                  setShowAllExercises(false);
                  setFocusedIndex(idx);
                }}
              >
                <span>
                  <span className="pick-name">{getShortExerciseName(item.name)}</span>
                  <span className="pick-hint num">
                    {item.skipped
                      ? 'Skipped'
                      : describeLogged(item)
                      || (setsLeft > 0 ? `${setsLeft} ${setsLeft === 1 ? 'set' : 'sets'} to do` : 'To do')}
                  </span>
                </span>
                {done && !item.skipped && <Check size={20} weight="bold" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}

      {!showAllExercises && items[focusedIndex] && !LIFTING_MODS.includes(items[focusedIndex].itemModality || displayModality) && (() => {
        const item = items[focusedIndex];
        const idx = focusedIndex;
        const mod = item.itemModality || displayModality;
        const nextIdx = findNextOpenExercise(items, idx, displayModality);
        const last = item.prevMatch ? describeLogged({ ...item.prevMatch, itemModality: mod, completed: true }) : '';
        const markDone = () => {
          if (item.completed || item.skipped) {
            if (nextIdx !== -1) setFocusedIndex(nextIdx);
            else handleSaveSession(false);
            return;
          }
          if (mod === 'crossfit' && !String(item.scoreInput || '').trim() && (item.wodFormat || 'For Time') === 'For Time') {
            setForTimePrompt({ idx, name: item.name, timeStr: '' });
            return;
          }
          triggerHaptic('setDone');
          updateItem(idx, { completed: true, touched: true }, true);
        };
        return (
          <div className="focus-card">
            <div>
              <div className="focus-head">
                <h3 className="focus-name">{getShortExerciseName(item.name)}</h3>
                <button
                  type="button"
                  className="btn btn-sm focus-options"
                  aria-label={`Exercise options for ${item.name}`}
                  onClick={() => setActionSheetIndex(idx)}
                >
                  Options
                </button>
              </div>
              <p className="focus-sub">{item.skipped ? 'Skipped' : last ? `Last time ${last}` : 'First time'}</p>
            </div>
            {!item.skipped && (mod === 'boxing' || mod === 'hiit') && (
              <BoxingCard item={item} idx={idx} mod={mod} updateItem={updateItem} setClockMode={setClockMode} clockMode={clockMode} />
            )}
            {!item.skipped && mod === 'crossfit' && (
              <CrossFitCard item={item} idx={idx} updateItem={updateItem} setClockMode={setClockMode} clockMode={clockMode} />
            )}
            {!item.skipped && (mod === 'running' || mod === 'cardio') && (
              <RunningCard item={item} idx={idx} mod={mod} distUnit={distUnit} updateItem={updateItem} />
            )}
            {!item.skipped && mod === 'mobility' && (
              <Stepper
                label="Minutes"
                value={item.durationMin ?? 15}
                minusLabel="Decrease minutes"
                plusLabel="Increase minutes"
                onMinus={() => updateItem(idx, { durationMin: Math.max(1, (Number(item.durationMin) || 15) - 5), touched: true })}
                onPlus={() => updateItem(idx, { durationMin: (Number(item.durationMin) || 15) + 5, touched: true })}
              />
            )}
            {item.completed && !item.skipped && (
              <button type="button" className="text-link fill-link" onClick={() => updateItem(idx, { completed: false })}>
                This is done. Mark as not done
              </button>
            )}
            <button type="button" className="btn btn-primary btn-main" onClick={markDone}>
              {!item.completed && !item.skipped
                ? 'Done'
                : nextIdx !== -1
                ? `Next: ${getShortExerciseName(items[nextIdx].name)}`
                : editingSession ? 'Save changes' : 'Finish workout'}
            </button>
          </div>
        );
      })()}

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

      {/* Rest and Finish share one dock, so neither can cover the other. */}
      <div className="session-dock">
        {restSecondsLeft > 0 && (
          <div className="rest-card" role="timer" aria-label="Rest">
            <div>
              <div className="rest-label">Rest</div>
              <div className="rest-time num">{formatSecondsToTime(restSecondsLeft)}</div>
            </div>
            <div className="rest-actions">
              <button type="button" className="btn rest-more" onClick={() => startRestTimer(restSecondsLeft + 30)}>+30 s</button>
              <button type="button" className="btn rest-skip" onClick={() => startRestTimer(0)}>Skip</button>
            </div>
          </div>
        )}
        <div className="dock-row">
          <span className="num">{completedCount} of {items.length} done</span>
          {editingSession && (
            <button type="button" className="btn btn-ghost" onClick={onCancelEdit}>Cancel</button>
          )}
          <button type="button" className="btn" disabled={saving || items.length === 0} onClick={() => handleSaveSession(false)}>
            {saving ? 'Saving…' : editingSession ? 'Save changes' : 'Finish workout'}
          </button>
        </div>
      </div>

      <ForTimeDialog
        dialogRef={forTimeDialogRef}
        prompt={forTimePrompt}
        setPrompt={setForTimePrompt}
        updateItem={updateItem}
      />

      <PartialSaveDialog
        dialogRef={partialSaveDialogRef}
        prompt={partialSavePrompt}
        setPrompt={setPartialSavePrompt}
        onSavePartial={() => handleSaveSession(true)}
      />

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

      <SessionToolsDialog
        dialogRef={sessionMenuRef}
        setOpen={setSessionMenuOpen}
        editingSession={editingSession}
        restPresetSec={restPresetSec}
        hasCustomRestPreset={hasCustomRestPreset}
        setRestPresetSec={setRestPresetSec}
        startRestTimer={startRestTimer}
        setClockMode={setClockMode}
        photos={photos}
        setPhotos={setPhotos}
        compressImageFile={compressImageFile}
        onNotify={onNotify}
        setCalendarOpen={setCalendarOpen}
        localDate={localDate}
        formatFriendlyDate={formatFriendlyDate}
        restSoundEnabled={restSoundEnabled}
        setRestSoundEnabled={setRestSoundEnabled}
        onScaleDeload={() => {
          const prevItems = items;
          const step = weightUnit === 'lbs' ? 5 : 2.5;
          let scaledCount = 0;
          const nextItems = items.map((it) => {
            if (!it || it.skipped || it.isBodyweight) return it;
            const mod = String(it.itemModality || displayModality || '').toLowerCase();
            if (!LIFTING_MODS.includes(mod)) return it;
            const nextSets = (it.sets || []).map((s) => {
              if (!s || s.done || s.isWarmup || s.setType === 'warmup' || !(Number(s.weightKg) > 0)) return s;
              const disp = convertWeightFromKg(Number(s.weightKg), weightUnit);
              const scaledDisp = Math.max(step, Math.round((disp * 0.8) / step) * step);
              scaledCount += 1;
              return { ...s, weightKg: convertWeightToKg(scaledDisp, weightUnit), edited: true };
            });
            return { ...it, sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, it.isBodyweight), touched: true };
          });
          if (scaledCount === 0) {
            onNotify('No weighted sets left to make lighter.');
            return;
          }
          setItems(nextItems);
          setHasDraftEdits(true);
          onNotify(`${scaledCount} ${scaledCount === 1 ? 'set' : 'sets'} made about 20% lighter.`, {
            label: 'Undo',
            onClick: () => setItems(prevItems),
          });
        }}
        setSetting={setSetting}
        onRename={() => setEditingQuickTitle(true)}
        playRestCompleteChime={playRestCompleteChime}
        audioCtxRef={audioCtxRef}
        status={status}
        setStatus={setStatus}
        showOptions={showOptions}
        setShowOptions={setShowOptions}
        effortZone={effortZone}
        setEffortZone={setEffortZone}
        sessionRpe={sessionRpe}
        setSessionRpe={setSessionRpe}
        phaseTag={phaseTag}
        setPhaseTag={setPhaseTag}
        readiness={readiness}
        setReadiness={setReadiness}
        notes={notes}
        setNotes={setNotes}
        showPhotos={showPhotos}
        setShowPhotos={setShowPhotos}
        resetSession={resetSession}
        setResetConfirm={setResetConfirm}
        resetConfirm={resetConfirm}
      />

      <KeypadDialog
        dialogRef={keypadDialogRef}
        target={keypadTarget}
        setTarget={setKeypadTarget}
        weightUnit={weightUnit}
        items={items}
        updateItem={updateItem}
        formatSetsToRaw={formatSetsToRaw}
        startRestTimer={startRestTimer}
        restPresetSec={restPresetSec}
        hasCustomRestPreset={hasCustomRestPreset}
        editingSession={editingSession}
        freestyleMode={freestyleMode}
        selectedDayTitle={selectedDay?.title}
        onNotify={onNotify}
      />

      <ActionSheetDialog
        dialogRef={actionSheetRef}
        index={actionSheetIndex}
        setIndex={setActionSheetIndex}
        items={items}
        setItems={setItems}
        displayModality={displayModality}
        formatSetsToRaw={formatSetsToRaw}
        setNoteSheetIndex={setNoteSheetIndex}
        setPlateCalcWeight={setPlateCalcWeight}
        updateItem={updateItem}
        setFocusedIndex={setFocusedIndex}
        activeSetIndex={activeSetIndex}
        weightUnit={weightUnit}
        onNotify={onNotify}
        setHasDraftEdits={setHasDraftEdits}
        setExercisePicker={setExercisePicker}
        setSwapQuery={setSwapQuery}
        activeProgram={activeProgram}
        selectedDay={selectedDay}
        editingSession={editingSession}
        freestyleMode={freestyleMode}
      />

      <NoteSheetDialog
        dialogRef={noteSheetRef}
        index={noteSheetIndex}
        setIndex={setNoteSheetIndex}
        items={items}
        updateItem={updateItem}
      />

      <ExercisePickerDialog
        dialogRef={swapDialogRef}
        picker={exercisePicker}
        onClose={closeExercisePicker}
        query={swapQuery}
        setQuery={setSwapQuery}
        substitutes={swapSubstitutes}
        results={swapResults}
        onPick={handlePickExercise}
        getPrevHint={getPickerPrevHint}
        editingSession={editingSession}
        freestyleMode={freestyleMode}
      />
    </section>
  );
}
