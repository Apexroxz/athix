import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash, Check, SlidersHorizontal, Timer, Calendar, X, SpeakerHigh, SpeakerSlash, DotsThree, Calculator, Flame, Play, Camera } from '@phosphor-icons/react';
import { CalendarDialog, ConsistencyStrip, formatFriendlyDate } from './MinimalCalendar.jsx';
import PlateCalculatorDialog from './PlateCalculator.jsx';
import { generateWarmupSets, getItemTrackingKey, getNextUnfinishedSetIndex, resolveActiveSetIndex, triggerHaptic } from '../lib/gymUtilities.js';
import {
  cancelUnfinishedWorkoutReminder,
  hideActiveSessionNotification,
  scheduleUnfinishedWorkoutReminder,
} from '../lib/notifications.js';
import { compressImageFile } from '../lib/photoUtils.js';
import { db, getSetting, rememberAliasMapping, rememberCustomExercises, saveNewProgramVersion, setSetting, toLocalDateString } from '../lib/db.js';
import { computeSessionSummary, getDisciplineMeta, getSuggestedNextDay } from '../lib/analytics.js';
import { classifyEnergySystem, computeSessionRpeLoad } from '../lib/sportsScience.js';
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
import NumericDraftInput from './NumericDraftInput.jsx';
import ExerciseFocusCard from './ExerciseFocusCard.jsx';
import BoxingCard from './BoxingCard.jsx';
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
  const [expandedSetRows, setExpandedSetRows] = useState({});
  const [openNoteRows, setOpenNoteRows] = useState({});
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

  const resetSession = useCallback(() => {
    db.drafts.delete(draftKey);
    cancelUnfinishedWorkoutReminder();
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
  const todayDeckRef = useRef(null);
  const [todayCardIdx, setTodayCardIdx] = useState(0);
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
  const [selectedWeekDate, setSelectedWeekDate] = useState(null);
  const [exercisePicker, setExercisePicker] = useState(null); // null | { mode: 'swap', index } | { mode: 'add' }
  const [swapQuery, setSwapQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [showTimerPresets, setShowTimerPresets] = useState(false);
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

  const swapDialogRef = useRef(null);

  // In-progress draft detection + autosave (persisted across reloads/tab hides)
  const { hasDraftEdits, setHasDraftEdits, resumeDraftInfo, setResumeDraftInfo, draftSaveTimerRef, skipDraftSaveRef } = useDraftPersistence({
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

  useEffect(() => {
    if (quickStartNonce > 0) {
      setFreestyleMode(true);
      setSessionStartedAt(null); setLastActivityAt(null);
      setSessionStarted(true);
      setExercisePicker({ mode: 'add' });
      setSwapQuery('');
    }
  }, [quickStartNonce]);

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
      setExpandedSetRows({});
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
        setItems(createInitialItemsForDay(selectedDay, allSessions));
        setNotes('');
        setPhotos([]);
        setStatus('completed');
        setEffortZone('');
        setSessionStartedAt(null);
        setLastActivityAt(null);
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
                  const snapshot = resumeDraftInfo;
                  const savedDraft = await db.drafts.get(snapshot.key).catch(() => null);
                  await db.drafts.delete(snapshot.key).catch(() => {});
                  cancelUnfinishedWorkoutReminder();
                  startRestTimer(0);
                  setResumeDraftInfo(null);
                  onNotify('Discarded draft.', savedDraft ? {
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
            className={resumeDraftInfo ? 'btn' : 'btn btn-primary'}
            style={{ width: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            onClick={() => {
              setSelectedDayId(nextDay.id);
              setFreestyleMode(false);
              setSessionStartedAt(null); setLastActivityAt(null);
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
              <div className="field-label" style={{ marginBlockEnd: '0.5rem' }}>
                Choose another workout
              </div>
              <div style={{ display: 'grid', gap: '0.45rem', marginBlockEnd: '0.65rem' }}>
                {otherDays.map((day) => {
                  const lastHit = (allSessions || [])
                    .filter((s) => s.status === 'completed' && (s.dayId === day.id || (s.dayTitle || '').toLowerCase() === (day.title || '').toLowerCase()))
                    .sort((a, b) => (b.localDate || '').localeCompare(a.localDate || '') || (b.timestamp || 0) - (a.timestamp || 0))[0];
                  const lastLabel = !lastHit
                    ? 'Not logged yet'
                    : lastHit.localDate === localDate
                    ? 'Last: Today'
                    : `Last: ${formatFriendlyDate(lastHit.localDate)}`;
                  return (
                    <button
                      key={day.id}
                      type="button"
                      className="btn"
                      style={{
                        justifyContent: 'space-between',
                        background: 'var(--bg)',
                        gap: '0.5rem',
                        textAlign: 'left',
                      }}
                      onClick={() => {
                        setSelectedDayId(day.id);
                        setFreestyleMode(false);
                        setSessionStartedAt(null); setLastActivityAt(null);
                        setSessionStarted(true);
                      }}
                    >
                      <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flex: 1 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                          {day.title}
                        </span>
                        <span className="small muted">
                          {(day.items || []).length} {(day.items || []).length === 1 ? 'exercise' : 'exercises'} · {lastLabel}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <button
            type="button"
            className="btn"
            style={{ width: '100%', background: 'var(--bg)' }}
            onClick={() => {
              setFreestyleMode(true);
              setSessionStartedAt(null); setLastActivityAt(null);
              setSessionStarted(true);
              setExercisePicker({ mode: 'add' });
              setSwapQuery('');
            }}
          >
            <Plus size={15} aria-hidden="true" />
            Quick Workout
          </button>
        </div>

        {(() => {
          const todayDone = (allSessions || [])
            .filter((s) => s.status === 'completed' && s.localDate === localDate)
            .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
          if (todayDone.length === 0) return null;
          return (
            <div className="bento-card" style={{ padding: '0.85rem' }}>
              <div className="field-label" style={{ marginBlockEnd: '0.4rem' }}>
                Done today · {todayDone.length} {todayDone.length === 1 ? 'session' : 'sessions'}
              </div>
              <div style={{ display: 'grid', gap: '0.3rem' }}>
                {todayDone.map((s) => {
                  const ts = s.startedAt || s.finishedAt || s.timestamp;
                  const timeLabel = ts
                    ? new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
                    : '';
                  return (
                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.88rem' }}>
                      <span style={{ fontWeight: 600 }}>{s.dayTitle}</span>
                      <span className="small muted num">{timeLabel}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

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

  async function handleSaveSession(forcePartial = false, finishTimingOverride = null) {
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

      const preparedItems = activeItems.map((item, idx) => {
        const stampedItem = { ...item, orderIndex: idx };
        if (isLiftingItem(stampedItem, displayModality)) {
          const checkedSets = (stampedItem.sets || []).filter((s) => s.done);
          const editedSets = (stampedItem.sets || []).filter((s) => s.edited);
          const finalSets =
            checkedSets.length > 0 ? checkedSets : editedSets.length > 0 ? editedSets : stampedItem.sets || [];
          return { ...stampedItem, sets: finalSets };
        }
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
          const secs = parseTimeToSeconds(stampedItem.durationInput);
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
        finishedAt: startedAt ? finishedAt : null,
        manualDurationMin: resolvedTiming.manualDurationMin,
        bodyweightKg: sessionBwKg,
        programId: freestyleMode ? null : activeProgram.id,
        programVersion: freestyleMode ? null : activeProgram.version,
        dayId: freestyleMode ? 'freestyle' : selectedDay.id,
        dayTitle: freestyleMode ? 'Quick Workout' : selectedDay.title,
        modality: freestyleMode ? (computedItems[0]?.itemModality || 'weightlifting') : selectedDay.modality,
        status,
        effortZone,
        sessionRpe,
        sRpeLoad,
        phaseTag,
        readiness,
        energySystem,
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
    <section aria-labelledby="today-heading" style={{ paddingBlockEnd: restSecondsLeft > 0 ? '6.5rem' : '2rem' }}>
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

      {restSecondsLeft > 0 && (
        <div
          style={{
            position: 'fixed',
            left: '0.75rem',
            right: '0.75rem',
            bottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))',
            zIndex: 45,
            maxWidth: '520px',
            marginInline: 'auto',
          }}
        >
          <div className="docked-rest-bar" role="status" aria-live="polite" style={{ position: 'static', boxShadow: '0 8px 24px rgba(14, 20, 36, 0.28)', marginBlockEnd: 0 }}>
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
        <div className="bento-card" style={{ marginBlockEnd: '0.75rem', border: '1px solid var(--border-strong)', display: 'grid', gap: '0.5rem' }} role="alertdialog" aria-label="No recent activity">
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
        <div
          style={{
            display: 'flex',
            gap: '0.35rem',
            alignItems: 'center',
            flexWrap: 'nowrap',
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
            scrollbarWidth: 'none',
            paddingBlockEnd: '0.15rem',
            marginBlockEnd: '0.55rem',
          }}
        >
          {items.map((it, eIdx) => {
            const isCurr = !showAllExercises && focusedIndex === eIdx;
            const shortName = getExerciseTabLabel(it.name);
            return (
              <button
                key={it.id || eIdx}
                ref={(el) => {
                  exerciseTabRefs.current[eIdx] = el;
                }}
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

      {!showAllExercises && items[focusedIndex] && LIFTING_MODS.includes(items[focusedIndex].itemModality || displayModality) && (
        <ExerciseFocusCard
          activeItem={items[focusedIndex]}
          focusedIndex={focusedIndex}
          items={items}
          activeSetIndex={activeSetIndex}
          setActiveSetIndex={setActiveSetIndex}
          setFocusedIndex={setFocusedIndex}
          updateItem={updateItem}
          formatSetsToRaw={formatSetsToRaw}
          startRestTimer={startRestTimer}
          setKeypadTarget={setKeypadTarget}
          setActionSheetIndex={setActionSheetIndex}
          setSwapQuery={setSwapQuery}
          setExercisePicker={setExercisePicker}
          weightUnit={weightUnit}
          weightStep={weightStep}
          restPresetSec={restPresetSec}
          hasCustomRestPreset={hasCustomRestPreset}
          completedCount={completedCount}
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

          // Hint only from plan targets or last session — never an invented weight/rep count.
          const planHint = [
            item.targetWeightKg != null ? `${convertWeightFromKg(item.targetWeightKg, weightUnit)}` : null,
            item.targetReps != null ? `${item.targetReps}` : null,
          ]
            .filter((v) => v !== null)
            .join('x');
          const defaultQuickPlaceholder = prev?.sets?.length
            ? prev.sets
                .map((s) => (item.isBodyweight ? `${s.reps}` : `${convertWeightFromKg(s.weightKg || 0, weightUnit)}x${s.reps}`))
                .join(', ')
            : planHint;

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
                          <BoxingCard
                            item={item}
                            idx={idx}
                            mod={mod}
                            updateItem={updateItem}
                            setClockMode={setClockMode}
                            clockMode={clockMode}
                          />
                        )}

                        {mod === 'crossfit' && (
                          <div>
                            {item.movementsText && (
                              <div className="small muted" style={{ marginBlockEnd: '0.35rem' }}>
                                {item.movementsText}
                              </div>
                            )}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBlockEnd: '0.4rem' }}>
                              {['AMRAP', 'EMOM', 'For Time'].map((fmt) => {
                                const currFmt = item.wodFormat || (/amrap/i.test(item.name || '') ? 'AMRAP' : /emom/i.test(item.name || '') ? 'EMOM' : 'For Time');
                                const active = currFmt.toUpperCase() === fmt.toUpperCase();
                                return (
                                  <button
                                    key={fmt}
                                    type="button"
                                    className={`seg-btn ${active ? 'active' : ''}`}
                                    aria-pressed={active}
                                    style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem' }}
                                    onClick={() => updateItem(idx, { wodFormat: fmt, touched: true })}
                                  >
                                    {fmt}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                className={`seg-btn ${item.scaling === 'Scaled' ? 'active' : ''}`}
                                aria-pressed={item.scaling === 'Scaled'}
                                style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem', marginInlineStart: 'auto' }}
                                onClick={() =>
                                  updateItem(idx, { scaling: item.scaling === 'Scaled' ? 'Rx' : 'Scaled', touched: true })
                                }
                              >
                                {item.scaling || 'Rx'}
                              </button>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 96px', gap: '0.45rem' }}>
                              <div>
                                <label htmlFor={`cf-${idx}`} className="field-label">
                                  Score ({item.wodFormat || (/amrap/i.test(item.name || '') ? 'AMRAP' : /emom/i.test(item.name || '') ? 'EMOM' : 'For Time')})
                                </label>
                                <input
                                  id={`cf-${idx}`}
                                  type="text"
                                  className="clean-input"
                                  value={item.scoreInput || ''}
                                  onChange={(e) => updateItem(idx, { scoreInput: e.target.value, touched: true })}
                                  placeholder={(item.wodFormat === 'AMRAP' || /amrap/i.test(item.name || '')) ? '14+6' : '7:42'}
                                />
                              </div>
                              <div>
                                <label htmlFor={`cf-cap-${idx}`} className="field-label">
                                  Cap (min)
                                </label>
                                <NumericDraftInput
                                  id={`cf-cap-${idx}`}
                                  inputMode="numeric"
                                  min={0}
                                  className="clean-input"
                                  aria-label="Time cap in minutes"
                                  placeholder="20"
                                  value={item.timeCapMin ?? ''}
                                  onCommit={(cap) =>
                                    updateItem(idx, {
                                      timeCapMin: cap ? Math.max(0, Number(cap)) : null,
                                      touched: true,
                                    })
                                  }
                                />
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBlockStart: '0.4rem' }}>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ flex: '1 1 auto', justifyContent: 'center', minBlockSize: '44px' }}
                                onClick={() => {
                                  const fmt = String(item.wodFormat || 'For Time').toUpperCase();
                                  const capMin = Math.max(1, Number(item.timeCapMin) || 12);
                                  if (fmt === 'EMOM') {
                                    setClockMode({
                                      type: 'rounds',
                                      round: 1,
                                      totalRounds: capMin,
                                      workSec: 60,
                                      restSec: 0,
                                      phase: 'work',
                                      phaseEndsAt: Date.now() + 60000,
                                      secLeft: 60,
                                      startedAt: Date.now(),
                                    });
                                  } else {
                                    setClockMode({
                                      type: 'wod',
                                      startedAt: Date.now(),
                                      durationSec: capMin * 60,
                                      secLeft: capMin * 60,
                                    });
                                  }
                                }}
                              >
                                <Play size={14} weight="fill" aria-hidden="true" />
                                Start {item.wodFormat || 'WOD'} Clock
                              </button>
                              {String(item.wodFormat || '').toUpperCase() === 'AMRAP' && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ minBlockSize: '44px' }}
                                  onClick={() => {
                                    const raw = String(item.scoreInput || '').trim();
                                    const m = raw.match(/^(\d+)(?:\s*\+\s*(\d+))?$/);
                                    const nextRounds = m ? Number(m[1]) + 1 : 1;
                                    const extra = m && m[2] ? `+${m[2]}` : '';
                                    updateItem(idx, { scoreInput: `${nextRounds}${extra}`, touched: true });
                                  }}
                                >
                                  +1 Round
                                </button>
                              )}
                              {String(item.wodFormat || '').toUpperCase() === 'EMOM' && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ minBlockSize: '44px' }}
                                    onClick={() => {
                                      const prev = Array.isArray(item.emomHits) ? item.emomHits : [];
                                      updateItem(idx, { emomHits: [...prev, true], touched: true });
                                    }}
                                  >
                                    Hit
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ minBlockSize: '44px' }}
                                    onClick={() => {
                                      const prev = Array.isArray(item.emomHits) ? item.emomHits : [];
                                      updateItem(idx, { emomHits: [...prev, false], touched: true });
                                    }}
                                  >
                                    Miss
                                  </button>
                                </>
                              )}
                            </div>
                            {Array.isArray(item.emomHits) && item.emomHits.length > 0 && (
                              <div className="small muted" style={{ marginBlockStart: '0.25rem' }}>
                                EMOM consistency: {item.emomHits.filter(Boolean).length}/{item.emomHits.length} min hit
                              </div>
                            )}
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
                            {mod === 'running' && (
                              <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBlockStart: '0.15rem' }}>
                                {[
                                  { zone: 1, label: 'Easy · Z1', runType: 'easy' },
                                  { zone: 2, label: 'Tempo · Z2', runType: 'tempo' },
                                  { zone: 3, label: 'Intervals · Z3', runType: 'intervals' },
                                ].map((z) => (
                                  <button
                                    key={z.zone}
                                    type="button"
                                    className={`seg-btn ${Number(item.runZone) === z.zone ? 'active' : ''}`}
                                    aria-pressed={Number(item.runZone) === z.zone}
                                    style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem' }}
                                    onClick={() =>
                                      updateItem(idx, {
                                        runZone: Number(item.runZone) === z.zone ? null : z.zone,
                                        runType: Number(item.runZone) === z.zone ? '' : z.runType,
                                        touched: true,
                                      })
                                    }
                                  >
                                    {z.label}
                                  </button>
                                ))}
                              </div>
                            )}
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
          ) : null}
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
        onExitToToday={() => {
          setSessionMenuOpen(false);
          setSessionStarted(false);
          setFreestyleMode(false);
          cancelUnfinishedWorkoutReminder();
        }}
        days={days}
        selectedDay={selectedDay}
        freestyleMode={freestyleMode}
        setFreestyleMode={setFreestyleMode}
        setSelectedDayId={setSelectedDayId}
        restPresetSec={restPresetSec}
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
        setSetting={setSetting}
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
        expandedSetRows={expandedSetRows}
        setExpandedSetRows={setExpandedSetRows}
        setNoteSheetIndex={setNoteSheetIndex}
        setPlateCalcWeight={setPlateCalcWeight}
        updateItem={updateItem}
        setFocusedIndex={setFocusedIndex}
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
