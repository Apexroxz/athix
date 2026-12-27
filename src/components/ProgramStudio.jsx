import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Trash, PencilSimple, X, Sparkle, ArrowUp, ArrowDown, ArrowsLeftRight } from '@phosphor-icons/react';
import { parseWorkoutPlan } from '../lib/workoutParser.js';
import { getFocusStarterLifts, getShortExerciseName, resolveMovementName, searchExerciseCatalog } from '../lib/exerciseCatalog.js';
import { MODALITY_LIST, convertDistanceFromKm, convertDistanceToKm, convertWeightFromKg, convertWeightToKg } from '../lib/modalities.js';
import { STARTER_TEMPLATES } from '../lib/starterTemplates.js';
import {
  activateProgram,
  deleteProgramVersion,
  getSetting,
  rememberCustomExercises,
  rememberModalityCorrection,
  saveNewProgramVersion,
  setSetting,
  updateProgramInPlace,
} from '../lib/db.js';

const EXAMPLE_PASTE = `Day 1: Push
Barbell Bench Press 3x8 @ 70kg
Incline Dumbbell Press 3x10
Overhead Press 3x8

Day 2: Pull & Run
Barbell Deadlift 3x5 @ 110kg
Pullups 3x10
5K Run`;

function serializeDaysToText(days = [], weightUnit = 'kg') {
  return days
    .map((d) => {
      const lines = [d.title];
      for (const it of d.items || []) {
        if (['weightlifting', 'hypertrophy', 'calisthenics'].includes(it.itemModality)) {
          const w = it.targetWeightKg ? ` @ ${convertWeightFromKg(it.targetWeightKg, weightUnit)}${weightUnit}` : '';
          lines.push(`${it.name} ${it.targetSets || 3}x${it.targetReps || 8}${w}`);
        } else if (it.itemModality === 'running' || it.itemModality === 'cardio') {
          lines.push(`${it.name}${it.targetDistanceKm ? ` ${it.targetDistanceKm}km` : ` ${it.targetDurationMin || 25}min`}`);
        } else if (it.itemModality === 'boxing' || it.itemModality === 'hiit') {
          lines.push(`${it.name} ${it.rounds || it.targetRounds || 6}x${it.roundMin || 3}min`);
        } else {
          lines.push(it.name);
        }
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

export default function ProgramStudio({
  programs,
  activeProgram,
  allSessions = [],
  athleteProfile,
  userMemory,
  weightUnit,
  distUnit = 'km',
  initialMode = null,
  onInitialModeConsumed,
  onWeightUnitChange,
  onProgramSaved,
  onMemoryChanged,
  onNotify,
}) {
  const [programName, setProgramName] = useState(activeProgram?.name || 'My Training Plan');
  const [days, setDays] = useState(() => activeProgram?.days || []);
  const [rawText, setRawText] = useState(activeProgram?.rawText || '');
  const [weeklyGoalDaysPerWeek, setWeeklyGoalDaysPerWeek] = useState(3);
  const [viewMode, setViewMode] = useState(initialMode === 'paste' ? 'paste' : 'builder'); // 'builder' | 'paste'
  const [sheetItemTarget, setSheetItemTarget] = useState(null); // { dayId, itemId }
  const [pickerState, setPickerState] = useState(null); // null | { mode: 'add' | 'swap', dayId, itemId? }
  const [pickerQuery, setPickerQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmDeleteDayId, setConfirmDeleteDayId] = useState(null);
  const [planOptionsOpen, setPlanOptionsOpen] = useState(false);
  const [undoState, setUndoState] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveBadge, setSaveBadge] = useState(activeProgram ? 'Saved' : '');
  const pickerDialogRef = useRef(null);
  const deleteDialogRef = useRef(null);
  const deleteDayDialogRef = useRef(null);
  const itemSheetRef = useRef(null);
  const planOptionsRef = useRef(null);
  const longPressTimerRef = useRef(null);
  const autoSaveTimerRef = useRef(null);
  const pendingAutoSaveRef = useRef(null);
  const skipNextAutoSaveRef = useRef(true);
  const [expandedDayIdx, setExpandedDayIdx] = useState(0);
  const [editingDayId, setEditingDayId] = useState(null);

  useEffect(() => {
    const dlg = deleteDialogRef.current;
    if (!dlg) return;
    if (confirmDeleteId !== null && !dlg.open) dlg.showModal();
    if (confirmDeleteId === null && dlg.open) dlg.close();
  }, [confirmDeleteId]);

  useEffect(() => {
    const dlg = deleteDayDialogRef.current;
    if (!dlg) return;
    if (confirmDeleteDayId !== null && !dlg.open) dlg.showModal();
    if (confirmDeleteDayId === null && dlg.open) dlg.close();
  }, [confirmDeleteDayId]);

  useEffect(() => {
    const dlg = itemSheetRef.current;
    if (!dlg) return;
    if (sheetItemTarget !== null && !dlg.open) dlg.showModal();
    if (sheetItemTarget === null && dlg.open) dlg.close();
  }, [sheetItemTarget]);

  useEffect(() => {
    const dlg = planOptionsRef.current;
    if (!dlg) return;
    if (planOptionsOpen && !dlg.open) dlg.showModal();
    if (!planOptionsOpen && dlg.open) dlg.close();
  }, [planOptionsOpen]);

  useEffect(() => {
    if (initialMode === 'paste') {
      setViewMode('paste');
      onInitialModeConsumed?.();
    }
  }, [initialMode]);

  useEffect(() => {
    getSetting('athixWeeklyGoalDaysPerWeek', 3).then((val) => setWeeklyGoalDaysPerWeek(Number(val) || 3));
  }, []);

  useEffect(() => {
    setSetting('athixWeeklyGoalDaysPerWeek', weeklyGoalDaysPerWeek);
  }, [weeklyGoalDaysPerWeek]);

  useEffect(() => {
    skipNextAutoSaveRef.current = true;
    if (!activeProgram) {
      try {
        const savedDraft = JSON.parse(localStorage.getItem('athix-plan-draft') || 'null');
        if (savedDraft && ((Array.isArray(savedDraft.days) && savedDraft.days.length > 0) || savedDraft.rawText)) {
          setProgramName(savedDraft.programName || 'My Training Plan');
          setDays(savedDraft.days || []);
          setRawText(savedDraft.rawText || '');
          setSheetItemTarget(null);
          return;
        }
      } catch {
        // ignore storage errors
      }
      setProgramName('My Training Plan');
      setDays([]);
      setRawText('');
      setSheetItemTarget(null);
      setSaveBadge('');
      return;
    }
    setProgramName(activeProgram.name || 'My Training Plan');
    setDays(activeProgram.days || []);
    setRawText(activeProgram.rawText || '');
    setSheetItemTarget(null);
    setSaveBadge('Saved');
  }, [activeProgram?.id]);

  useEffect(() => {
    if (activeProgram) return;
    try {
      if (days.length > 0 || rawText.trim()) {
        localStorage.setItem('athix-plan-draft', JSON.stringify({ programName, days, rawText }));
      } else {
        localStorage.removeItem('athix-plan-draft');
      }
    } catch {
      // ignore storage errors
    }
  }, [activeProgram, programName, days, rawText]);

  // Auto-save every plan change to IndexedDB and show "Saved" (debounced).
  useEffect(() => {
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return undefined;
    }
    const nonEmptyDays = days.filter((d) => d.items && d.items.length > 0);
    if (!nonEmptyDays.length || !programName.trim()) {
      pendingAutoSaveRef.current = null;
      return undefined;
    }
    // Only auto-create when user has already populated builder days; if activeProgram exists, auto-update in place
    setSaveBadge('Saving...');
    pendingAutoSaveRef.current = async () => {
      try {
        const payload = {
          name: programName.trim() || 'My Training Plan',
          rawText: serializeDaysToText(nonEmptyDays, weightUnit),
          days,
          optimizerNotes: [],
        };
        if (activeProgram?.id) {
          await updateProgramInPlace(activeProgram.id, payload);
        } else {
          await saveNewProgramVersion(payload);
        }
        try {
          localStorage.removeItem('athix-plan-draft');
        } catch {
          // ignore
        }
        await onProgramSaved({ goToLog: false });
        setSaveBadge('Saved');
      } catch {
        setSaveBadge('');
      }
    };
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      pendingAutoSaveRef.current?.();
    }, 150);
    // Only clear the pending timer here — never save on cleanup. Saving in the
    // cleanup fired with the previous render's stale days and raced the next
    // scheduled save, creating duplicate program versions on every edit.
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [days, programName]);

  // Flush any pending debounced save exactly once when the Studio unmounts.
  useEffect(
    () => () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
        pendingAutoSaveRef.current?.();
      }
    },
    []
  );

  useEffect(() => {
    const dlg = pickerDialogRef.current;
    if (!dlg) return;
    if (pickerState && !dlg.open) dlg.showModal();
    if (!pickerState && dlg.open) dlg.close();
  }, [pickerState]);

  const pickerResults = useMemo(() => searchExerciseCatalog(pickerQuery, 10), [pickerQuery]);

  const recentExercises = useMemo(() => {
    const seen = new Set();
    const list = [];
    const sorted = [...(allSessions || [])].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    for (const s of sorted) {
      for (const it of s.items || []) {
        const short = getShortExerciseName(it.name || '');
        const key = short.toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        list.push({ id: `recent-${key}`, name: it.name, shortName: short, category: it.itemModality || 'Strength' });
        if (list.length >= 5) return list;
      }
    }
    return list;
  }, [allSessions]);

  const commonExercises = useMemo(() => {
    const recentKeys = new Set(recentExercises.map((r) => r.shortName.toLowerCase()));
    const starters = getFocusStarterLifts(athleteProfile) || [];
    return starters
      .map((ex) => ({
        ...ex,
        shortName: getShortExerciseName(ex.name),
      }))
      .filter((ex) => !recentKeys.has(ex.shortName.toLowerCase()))
      .slice(0, 8);
  }, [athleteProfile, recentExercises]);

  const pastePreview = useMemo(() => {
    if (viewMode !== 'paste' || !rawText.trim()) return null;
    return parseWorkoutPlan(rawText, { defaultUnit: weightUnit, userMemory });
  }, [viewMode, rawText, weightUnit, userMemory]);

  const orderedTemplates = useMemo(() => {
    const focuses = Array.isArray(athleteProfile?.focuses) && athleteProfile.focuses.length
      ? athleteProfile.focuses
      : athleteProfile?.focus
      ? [athleteProfile.focus]
      : [];
    const wantsHybrid = focuses.some((f) => ['Hybrid', 'Boxing / Combat', 'Running', 'CrossFit'].includes(f));
    const list = STARTER_TEMPLATES.map((tpl) => ({
      ...tpl,
      recommended:
        (wantsHybrid && tpl.id === 'hybrid') ||
        (focuses.includes('Strength') && tpl.id === 'ppl-3'),
    }));
    return list.sort((a, b) => Number(b.recommended) - Number(a.recommended));
  }, [athleteProfile]);

  function loadTemplate(tpl) {
    const parsed = parseWorkoutPlan(tpl.rawText, { defaultUnit: weightUnit, userMemory });
    setProgramName(tpl.name);
    setRawText(tpl.rawText);
    setDays(parsed.days || []);
    setSheetItemTarget(null);
    setViewMode('builder');
    onNotify(`Loaded ${tpl.label} template.`);
  }

  function handleAddDay() {
    const nextIdx = days.length + 1;
    const newDay = {
      id: `day-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `Day ${nextIdx}`,
      modality: 'weightlifting',
      items: [],
    };
    setDays((prev) => [...prev, newDay]);
  }

  function handleUpdateDay(dayId, patch) {
    setDays((prev) => prev.map((d) => (d.id === dayId ? { ...d, ...patch } : d)));
  }

  function handleDeleteDay(dayId) {
    const idx = days.findIndex((d) => d.id === dayId);
    const targetDay = days[idx];
    if (!targetDay) return;
    setDays((prev) => prev.filter((d) => d.id !== dayId));
    setUndoState({ type: 'day', day: targetDay, index: idx, label: targetDay.title });
  }

  function handleUpdateItem(dayId, itemId, patch) {
    setDays((prev) =>
      prev.map((d) =>
        d.id === dayId
          ? { ...d, items: d.items.map((it) => (it.id === itemId ? { ...it, ...patch, ambiguousReason: null } : it)) }
          : d
      )
    );
  }

  function handleMoveItem(dayId, itemId, delta) {
    setDays((prev) =>
      prev.map((d) => {
        if (d.id !== dayId) return d;
        const idx = d.items.findIndex((it) => it.id === itemId);
        const nextIdx = idx + delta;
        if (idx < 0 || nextIdx < 0 || nextIdx >= d.items.length) return d;
        const copy = [...d.items];
        [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
        return { ...d, items: copy };
      })
    );
  }

  function handleDeleteItem(dayId, itemId) {
    const targetDay = days.find((d) => d.id === dayId);
    const idx = targetDay ? targetDay.items.findIndex((it) => it.id === itemId) : -1;
    const targetItem = idx >= 0 ? targetDay.items[idx] : null;
    setDays((prev) =>
      prev.map((d) =>
        d.id === dayId ? { ...d, items: d.items.filter((it) => it.id !== itemId) } : d
      )
    );
    if (targetItem) {
      setUndoState({ type: 'item', dayId, item: targetItem, index: idx, label: getShortExerciseName(targetItem.name) });
    }
  }

  async function handleUndoDelete() {
    if (!undoState) return;
    const snap = undoState;
    setUndoState(null);
    if (snap.type === 'item') {
      setDays((prev) =>
        prev.map((d) => {
          if (d.id !== snap.dayId) return d;
          const copy = [...d.items];
          copy.splice(Math.min(snap.index, copy.length), 0, snap.item);
          return { ...d, items: copy };
        })
      );
      onNotify(`Restored ${snap.label}.`);
    } else if (snap.type === 'day') {
      setDays((prev) => {
        const copy = [...prev];
        copy.splice(Math.min(snap.index, copy.length), 0, snap.day);
        return copy;
      });
      onNotify(`Restored ${snap.label}.`);
    } else if (snap.type === 'plan' && snap.program) {
      await saveNewProgramVersion({
        name: snap.program.name,
        rawText: snap.program.rawText || '',
        days: snap.program.days || [],
        optimizerNotes: snap.program.optimizerNotes || [],
      });
      await onProgramSaved({ goToLog: false });
      onNotify(`Restored ${snap.label}.`);
    }
  }

  async function handlePickExercise(rawInput) {
    if (!pickerState?.dayId) return;
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return;
    if (!/[a-zA-Z]/.test(trimmed)) {
      onNotify('Enter a valid exercise name (with letters).');
      return;
    }

    const targetDay = days.find((d) => d.id === pickerState.dayId);
    const parsed = parseWorkoutPlan(trimmed, { defaultUnit: weightUnit, userMemory });
    const parsedItem = parsed.days?.[0]?.items?.[0];
    const resolved = resolveMovementName(parsedItem?.name || trimmed);
    const itemMod = parsedItem?.itemModality || targetDay?.modality || 'weightlifting';

    if (pickerState.mode === 'swap' && pickerState.itemId) {
      handleUpdateItem(pickerState.dayId, pickerState.itemId, {
        name: resolved.canonicalName,
        canonicalId: resolved.canonicalId,
        itemModality: itemMod,
      });
    } else {
      const newItem = {
        ...(parsedItem || {}),
        id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: resolved.canonicalName,
        canonicalId: resolved.canonicalId,
        itemModality: itemMod,
        targetSets: parsedItem?.targetSets || 3,
        targetReps: parsedItem?.targetReps || 8,
      };
      setDays((prev) =>
        prev.map((d) => (d.id === pickerState.dayId ? { ...d, items: [...d.items, newItem] } : d))
      );
    }

    if (!resolved.matchedFromDb) {
      rememberCustomExercises([
        { name: resolved.canonicalName, canonicalId: resolved.canonicalId, category: itemMod },
      ])
        .then(() => onMemoryChanged && onMemoryChanged())
        .catch(() => {});
    }

    setPickerState(null);
    setPickerQuery('');
  }

  function handleParsePasteIntoBuilder() {
    if (!rawText.trim()) {
      onNotify('Paste a few workout lines first, or tap Load Example.');
      return;
    }
    const parsed = parseWorkoutPlan(rawText, { defaultUnit: weightUnit, userMemory });
    if (!parsed.days.length) {
      onNotify('Could not detect any exercises. Try lines like "Bench Press 3x8".');
      return;
    }
    setDays(parsed.days);
    setExpandedDayIdx(0);
    if (!activeProgram && STARTER_TEMPLATES.some((t) => t.name === programName)) {
      setProgramName(parsed.days[0]?.title || 'My Training Plan');
    }
    setViewMode('builder');
    onNotify(`Structured ${parsed.days.length} day(s) — auto-saved.`);
  }

  async function handleSaveProgram(mode = 'update', { goToLog = true } = {}) {
    const emptyDay = days.find((d) => !d.items || d.items.length === 0);
    if (emptyDay) {
      onNotify(`Add at least 1 exercise to "${emptyDay.title}" or delete the empty day first.`);
      return;
    }
    const nonEmptyDays = days.filter((d) => d.items && d.items.length > 0);
    if (!nonEmptyDays.length) {
      onNotify('Add at least one day with an exercise before saving.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: programName.trim() || 'My Training Plan',
        rawText: viewMode === 'builder' ? serializeDaysToText(nonEmptyDays, weightUnit) : rawText.trim() || serializeDaysToText(nonEmptyDays, weightUnit),
        days: nonEmptyDays,
        optimizerNotes: [],
      };
      try {
        localStorage.removeItem('athix-plan-draft');
      } catch {
        // ignore
      }
      if (mode === 'update' && activeProgram?.id) {
        await updateProgramInPlace(activeProgram.id, payload);
        await onProgramSaved({ goToLog });
        onNotify(`Updated ${payload.name}.`);
      } else {
        await saveNewProgramVersion(payload);
        await onProgramSaved({ goToLog });
        onNotify(`Saved ${payload.name}.`);
      }
    } finally {
      setSaving(false);
    }
  }

  function formatTargetSummary(item) {
    if (item.itemModality === 'boxing' || item.itemModality === 'hiit') {
      return `${item.rounds || item.targetRounds || 6} × ${item.roundMin || 3}m`;
    }
    if (item.itemModality === 'crossfit') return item.timeCapMin ? `${item.wodFormat || 'WOD'} ${item.timeCapMin}m` : (item.wodFormat || 'WOD');
    if (item.itemModality === 'running' || item.itemModality === 'cardio') {
      return item.targetDistanceKm ? `${item.targetDistanceKm} km` : `${item.targetDurationMin || 25} min`;
    }
    if (item.itemModality === 'mobility') return `${item.targetDurationMin || 15} min`;
    const wtVal = item.targetWeightKg ? convertWeightFromKg(item.targetWeightKg, weightUnit) : null;
    const wt = wtVal != null ? (item.isAddedWeight ? ` · +${wtVal}${weightUnit}` : ` · ${wtVal}`) : '';
    if (item.targetRepScheme?.length) return `${item.targetRepScheme.join('/')}${wt}`;
    if (item.isTimedHold) return `${item.targetSets || 3} × ${item.targetHoldSec || item.targetReps || 10}s`;
    if (item.targetPercent) return `${item.targetSets || 3} × ${item.targetReps || 8} · ${item.targetPercent}%`;
    return `${item.targetSets || 3} × ${item.targetReps || 8}${wt}`;
  }

  return (
    <section aria-labelledby="plan-heading">
      <div className="sheet-header" style={{ alignItems: 'center', marginBlockEnd: '0.75rem' }}>
        <h2
          id="plan-heading"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '2.5rem',
            fontWeight: 700,
            lineHeight: 1.05,
            letterSpacing: '-0.02em',
          }}
        >
          My plan
        </h2>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {saveBadge && (
            <span className="small muted" role="status" style={{ fontWeight: 600 }}>
              {saveBadge}
            </span>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setPlanOptionsOpen(true)}
          >
            Plan options
          </button>
        </div>
      </div>

      {undoState && (
        <div className="notice-line" role="status" style={{ marginBlockEnd: '0.85rem' }}>
          <span>Deleted {undoState.label}.</span>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleUndoDelete}>
            Undo
          </button>
        </div>
      )}

      {viewMode === 'paste' ? (
        <div>
          <div className="bento-card" style={{ marginBlockEnd: '0.85rem', padding: '0.75rem 0.9rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBlockEnd: '0.35rem' }}>
              <span className="field-label" style={{ marginBlockEnd: 0 }}>Recommended Simple Format</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => setRawText(EXAMPLE_PASTE)}
              >
                Load Example
              </button>
            </div>
            <pre className="small muted" style={{ margin: 0, fontFamily: 'var(--font-mono)', whiteSpace: 'pre-wrap' }}>
              {`Day 1: Push\nBench Press 3x8 @ 70kg\n5K Run`}
            </pre>
          </div>

          <label htmlFor="program-raw-text" className="field-label">
            Paste Workout Text
          </label>
          <textarea
            id="program-raw-text"
            rows={10}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder={EXAMPLE_PASTE}
          />

          {pastePreview && (
            <div className="small muted" style={{ marginBlockStart: '0.5rem' }}>
              Detected: <strong>{pastePreview.days.length} {pastePreview.days.length === 1 ? 'day' : 'days'}</strong>
              {' · '}
              <strong>{pastePreview.days.reduce((s, d) => s + (d.items?.length || 0), 0)} exercises</strong>
              {pastePreview.skippedLines?.length > 0 ? ` · ${pastePreview.skippedLines.length} ignored notes/gibberish` : ''}
            </div>
          )}

          <div className="toolbar" style={{ marginBlockStart: '0.9rem' }}>
            <button type="button" className="btn btn-primary" onClick={handleParsePasteIntoBuilder}>
              <Sparkle size={15} weight="duotone" aria-hidden="true" />
              Structure into Builder →
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setViewMode('builder')}>
              Back to Builder
            </button>
          </div>
        </div>
      ) : (
        <div>
          <div style={{ marginBlockEnd: '0.85rem' }}>
            <input
              id="program-name-input"
              type="text"
              value={programName}
              aria-label="Plan Name"
              onChange={(e) => setProgramName(e.target.value)}
              placeholder="Plan name (e.g. Push / Pull / Legs)"
            />
          </div>

          {days.length === 0 ? (
            <div className="bento-card" style={{ textAlign: 'center', padding: '1.5rem 1rem', marginBlockEnd: '0.85rem' }}>
              <p className="muted small" style={{ marginBlockEnd: '0.85rem' }}>
                Choose how to create your training plan:
              </p>
              <div className="toolbar" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => loadTemplate(orderedTemplates[0])}
                >
                  Template ({orderedTemplates[0]?.label})
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    if (days.length > 0) setRawText(serializeDaysToText(days, weightUnit));
                    setViewMode('paste');
                  }}
                >
                  Paste Text
                </button>
                <button type="button" className="btn" onClick={handleAddDay}>
                  <Plus size={15} aria-hidden="true" />
                  Build
                </button>
              </div>
            </div>
          ) : (
            <div className="bento-stack">
              {days.map((day, dIdx) => {
                const isExpanded = Math.min(expandedDayIdx, days.length - 1) === dIdx;
                const isEditingDay = editingDayId === day.id;
                if (!isExpanded) {
                  return (
                    <div key={day.id} className="bento-card" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.05 }}>
                          {day.title}
                        </div>
                        <div className="small muted">
                          {day.items.length} {day.items.length === 1 ? 'exercise' : 'exercises'}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn"
                        style={{ width: '80px', justifyContent: 'center', background: 'var(--bg)' }}
                        onClick={() => setExpandedDayIdx(dIdx)}
                      >
                        Open
                      </button>
                    </div>
                  );
                }
                return (
                <div key={day.id} className="bento-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBlockEnd: '0.65rem' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {isEditingDay ? (
                        <input
                          type="text"
                          value={day.title}
                          aria-label={`Day title for ${day.title}`}
                          onChange={(e) => handleUpdateDay(day.id, { title: e.target.value })}
                          style={{ fontWeight: 700, fontSize: '1rem', padding: '0.35rem 0.6rem' }}
                        />
                      ) : (
                        <>
                          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.75rem', fontWeight: 700, lineHeight: 1.05 }}>
                            {day.title}
                          </div>
                          <div className="small muted">
                            {day.items.length} {day.items.length === 1 ? 'exercise' : 'exercises'}
                          </div>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn"
                      style={{ width: '96px', justifyContent: 'center', background: 'var(--bg)' }}
                      disabled={saving || days.length === 0}
                      onClick={() => {
                        handleSaveProgram(activeProgram ? 'update' : 'new');
                      }}
                    >
                      Start
                    </button>
                  </div>
                  {isEditingDay && (
                    <div className="toolbar" style={{ gap: '0.4rem', marginBlockEnd: '0.65rem' }}>
                      <select
                        aria-label={`Workout type for ${day.title}`}
                        className="compact-select"
                        value={day.modality === 'hypertrophy' ? 'weightlifting' : day.modality}
                        onChange={(e) => handleUpdateDay(day.id, { modality: e.target.value })}
                      >
                        {MODALITY_LIST.filter((m) => m.id !== 'hypertrophy').map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => setConfirmDeleteDayId(day.id)}
                      >
                        <Trash size={14} weight="bold" aria-hidden="true" />
                        Delete day
                      </button>
                    </div>
                  )}

                  {day.items.length > 0 && (
                    <div className="row-list" style={{ marginBlockEnd: '0.65rem' }}>
                      {day.items.map((item) => {
                        return (
                          <div key={item.id} className="row-item" style={{ paddingBlock: '0.45rem' }}>
                            <button
                              type="button"
                              onClick={() => setSheetItemTarget({ dayId: day.id, itemId: item.id })}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                setSheetItemTarget({ dayId: day.id, itemId: item.id });
                              }}
                              onPointerDown={() => {
                                if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                                longPressTimerRef.current = setTimeout(() => {
                                  setSheetItemTarget({ dayId: day.id, itemId: item.id });
                                }, 500);
                              }}
                              onPointerUp={() => {
                                if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                              }}
                              onPointerCancel={() => {
                                if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
                              }}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.75rem',
                                minHeight: '48px',
                                background: 'transparent',
                                border: 0,
                                padding: '0.35rem 0',
                                textAlign: 'left',
                                color: 'inherit',
                                cursor: 'pointer',
                              }}
                            >
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '1.05rem', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <span>{getShortExerciseName(item.name)}</span>
                                  {item.supersetGroup && (
                                    <span className="small" style={{ background: 'var(--signal-bg)', color: 'var(--signal)', padding: '0.08rem 0.4rem', borderRadius: '6px', fontWeight: 700 }}>
                                      {String(item.supersetGroup).replace(/^SS/i, 'SS ')}
                                    </span>
                                  )}
                                </div>
                                {item.movementsText && (
                                  <div className="small muted" style={{ marginBlockStart: '0.1rem' }}>
                                    {item.movementsText}
                                  </div>
                                )}
                                {item.ambiguousReason && (
                                  <div className="small" style={{ color: '#b45309' }}>
                                    Check this: {item.ambiguousReason}
                                  </div>
                                )}
                              </div>
                              <div
                                style={{
                                  fontFamily: 'var(--font-display)',
                                  fontSize: '1.25rem',
                                  fontWeight: 700,
                                  color: 'var(--muted)',
                                  lineHeight: 1.05,
                                  flexShrink: 0,
                                }}
                              >
                                {formatTargetSummary(item)}
                              </div>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="action-grid-2" style={{ marginBlockStart: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ background: 'var(--bg)' }}
                      onClick={() => {
                        setPickerQuery('');
                        setPickerState({ mode: 'add', dayId: day.id });
                      }}
                    >
                      <Plus size={15} aria-hidden="true" />
                      Add exercise
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ background: 'var(--bg)' }}
                      onClick={() => setEditingDayId(isEditingDay ? null : day.id)}
                    >
                      {isEditingDay ? <Check size={15} aria-hidden="true" /> : <PencilSimple size={15} aria-hidden="true" />}
                      {isEditingDay ? 'Done day' : 'Edit day'}
                    </button>
                  </div>
                </div>
                );
              })}

              <div className="action-grid-2" style={{ marginBlockStart: '0.25rem' }}>
                <button
                  type="button"
                  className="btn"
                  style={{ background: 'var(--surface)' }}
                  onClick={() => {
                    if (days.length > 0) setRawText(serializeDaysToText(days, weightUnit));
                    setViewMode('paste');
                  }}
                >
                  Paste a plan
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ background: 'var(--surface)' }}
                  onClick={() => {
                    handleAddDay();
                    setExpandedDayIdx(days.length);
                  }}
                >
                  Add day
                </button>
              </div>
              {(activeProgram || programs.length > 0) && (
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', background: 'var(--surface)' }}
                  onClick={() => setPlanOptionsOpen(true)}
                >
                  Plan Options &amp; Versions
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <dialog
        ref={planOptionsRef}
        className="app-dialog"
        aria-labelledby="plan-options-title"
        onCancel={(e) => {
          e.preventDefault();
          setPlanOptionsOpen(false);
        }}
      >
        <div className="dialog-header">
          <h2 id="plan-options-title" className="sheet-title" style={{ fontSize: '1.08rem' }}>
            Plan Options
          </h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPlanOptionsOpen(false)}>
            <X size={16} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>
        <div style={{ display: 'grid', gap: '0.65rem' }}>
          {onWeightUnitChange && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
              <span className="field-label" style={{ marginBlockEnd: 0 }}>Weight unit</span>
              <div className="day-strip" role="group" aria-label="Default weight unit" style={{ marginBlockEnd: 0, gap: '0.25rem', paddingInlineEnd: 0, WebkitMaskImage: 'none', maskImage: 'none' }}>
                {['kg', 'lbs'].map((u) => (
                  <button
                    key={u}
                    type="button"
                    className={`seg-btn ${weightUnit === u ? 'active' : ''}`}
                    style={{ minBlockSize: '48px', padding: '0.2rem 0.75rem' }}
                    onClick={() => onWeightUnitChange(u)}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <label htmlFor="weekly-goal-days" className="field-label" style={{ marginBlockEnd: 0 }}>
              Days per week
            </label>
            <select
              id="weekly-goal-days"
              aria-label="Weekly goal days per week"
              className="compact-select"
              value={weeklyGoalDaysPerWeek}
              onChange={(e) => setWeeklyGoalDaysPerWeek(Number(e.target.value) || 3)}
              style={{ minBlockSize: '48px', padding: '0.2rem 0.75rem', fontSize: '0.95rem' }}
            >
              {[3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          {programs.length > 0 && (
            <div style={{ paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border)' }}>
              <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>
                Switch plan (history stays connected)
              </div>
              <div style={{ display: 'grid', gap: '0.45rem' }}>
                {programs.map((p) => (
                  <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className={`seg-btn ${p.isActive ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'flex-start' }}
                      onClick={async () => {
                        setConfirmDeleteId(null);
                        setPlanOptionsOpen(false);
                        await activateProgram(p.id);
                        await onProgramSaved();
                        onNotify(`Switched to ${p.name} v${p.version}.`);
                      }}
                    >
                      {p.name} v{p.version}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      aria-label={`Delete ${p.name} v${p.version}`}
                      onClick={() => {
                        setPlanOptionsOpen(false);
                        setConfirmDeleteId(p.id);
                      }}
                    >
                      <Trash size={14} weight="bold" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{ display: 'grid', gap: '0.45rem', paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border)' }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPlanOptionsOpen(false);
                setRawText('');
                setViewMode('paste');
              }}
            >
              Paste / start new plan
            </button>
            {activeProgram && (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={saving || !programName.trim() || days.length === 0}
                onClick={() => {
                  setPlanOptionsOpen(false);
                  handleSaveProgram('new', { goToLog: false });
                }}
              >
                Save copy as new version
              </button>
            )}
          </div>
          {activeProgram && (
            <div style={{ paddingBlockStart: '0.5rem', borderBlockStart: '1px solid var(--border)', display: 'grid', gap: '0.35rem' }}>
              <span className="small muted">
                Deleting permanently removes this plan template. Logged workouts stay safe.
              </span>
              <button
                type="button"
                className="btn btn-danger-ghost"
                onClick={() => {
                  setPlanOptionsOpen(false);
                  setConfirmDeleteId(activeProgram.id);
                }}
              >
                Delete active plan
              </button>
            </div>
          )}
        </div>
      </dialog>

      <dialog
        ref={deleteDialogRef}
        className="app-dialog"
        aria-labelledby="plan-delete-title"
        onCancel={(e) => {
          e.preventDefault();
          setConfirmDeleteId(null);
        }}
      >
        {(() => {
          const target = programs.find((p) => p.id === confirmDeleteId);
          return (
            <>
              <div className="dialog-header">
                <h2 id="plan-delete-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
                  Delete {target ? `${target.name} v${target.version}` : 'Workout Plan'}?
                </h2>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Cancel delete"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    <X size={16} aria-hidden="true" />
                    <span>Close</span>
                  </button>
                </div>
                <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
                  This removes the plan from Plan and Today. Your logged workout history in Compare and Wrap stays safe.
                </p>
                <div className="toolbar" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteId(null)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={async () => {
                      if (!target) {
                        setConfirmDeleteId(null);
                        return;
                      }
                      const snapshot = { ...target };
                      setConfirmDeleteId(null);
                      await deleteProgramVersion(target.id);
                      await onProgramSaved();
                      setUndoState({ type: 'plan', program: snapshot, label: `${snapshot.name} v${snapshot.version}` });
                    }}
                  >
                    Delete Plan
                  </button>
                </div>
              </>
            );
          })()}
        </dialog>

      <dialog
        ref={deleteDayDialogRef}
        className="app-dialog"
        aria-labelledby="day-delete-title"
        onCancel={(e) => {
          e.preventDefault();
          setConfirmDeleteDayId(null);
        }}
      >
        {(() => {
          const targetDay = days.find((d) => d.id === confirmDeleteDayId);
          return (
            <>
              <div className="dialog-header">
                <h2 id="day-delete-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
                  Delete {targetDay?.title || 'Day'}?
                </h2>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Cancel delete day"
                  onClick={() => setConfirmDeleteDayId(null)}
                >
                  <X size={16} aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>
              <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
                You can undo right after deleting.
              </p>
              <div className="toolbar" style={{ justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setConfirmDeleteDayId(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    const id = confirmDeleteDayId;
                    setConfirmDeleteDayId(null);
                    if (id) handleDeleteDay(id);
                  }}
                >
                  Delete Day
                </button>
              </div>
            </>
          );
        })()}
      </dialog>

      <dialog
        ref={itemSheetRef}
        className="app-dialog"
        aria-labelledby="plan-item-sheet-title"
        onCancel={(e) => {
          e.preventDefault();
          setSheetItemTarget(null);
        }}
      >
        {sheetItemTarget && (() => {
          const day = days.find((d) => d.id === sheetItemTarget.dayId);
          const itemIdx = day ? day.items.findIndex((it) => it.id === sheetItemTarget.itemId) : -1;
          const item = itemIdx >= 0 ? day.items[itemIdx] : null;
          if (!day || !item) return null;
          const isLift = ['weightlifting', 'hypertrophy', 'calisthenics'].includes(item.itemModality);
          const isCardio = item.itemModality === 'running' || item.itemModality === 'cardio';
          const isBoxing = item.itemModality === 'boxing' || item.itemModality === 'hiit';
          const isCrossFit = item.itemModality === 'crossfit';
          const isMobility = item.itemModality === 'mobility';
          return (
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <div className="dialog-header">
                <h2 id="plan-item-sheet-title" className="sheet-title" style={{ fontSize: '1.1rem' }}>
                  Edit Exercise
                </h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSheetItemTarget(null)}>
                  <X size={16} aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>

              <div>
                <label htmlFor="sheet-ex-name" className="field-label">Exercise name</label>
                <input
                  id="sheet-ex-name"
                  type="text"
                  value={item.name}
                  onChange={(e) => handleUpdateItem(day.id, item.id, { name: e.target.value })}
                />
              </div>

              {isLift && (
                <div className="grid-2" style={{ gap: '0.5rem' }}>
                  <div>
                    <label htmlFor="sheet-ex-sets" className="field-label">Sets</label>
                    <input
                      id="sheet-ex-sets"
                      type="number"
                      min="1"
                      value={item.targetSets || 3}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { targetSets: Number(e.target.value) || 1 })}
                    />
                  </div>
                  <div>
                    <label htmlFor="sheet-ex-reps" className="field-label">Reps</label>
                    <input
                      id="sheet-ex-reps"
                      type="number"
                      min="1"
                      value={typeof item.targetReps === 'number' ? item.targetReps : 8}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { targetReps: Number(e.target.value) || 1 })}
                    />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label htmlFor="sheet-ex-weight" className="field-label">Weight ({weightUnit})</label>
                    <input
                      id="sheet-ex-weight"
                      type="number"
                      min="0"
                      step="0.5"
                      value={item.targetWeightKg ? convertWeightFromKg(item.targetWeightKg, weightUnit) : ''}
                      placeholder="Optional"
                      onChange={(e) => {
                        const val = e.target.value;
                        handleUpdateItem(day.id, item.id, {
                          targetWeightKg: val === '' ? null : convertWeightToKg(Number(val) || 0, weightUnit),
                        });
                      }}
                    />
                  </div>
                </div>
              )}

              {isCardio && (
                <div className="grid-2" style={{ gap: '0.5rem' }}>
                  <div>
                    <label htmlFor="sheet-ex-time" className="field-label">Time (min)</label>
                    <input
                      id="sheet-ex-time"
                      type="number"
                      min="1"
                      value={item.targetDurationMin ?? 25}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { targetDurationMin: Number(e.target.value) || 1 })}
                    />
                  </div>
                  <div>
                    <label htmlFor="sheet-ex-dist" className="field-label">Distance ({distUnit})</label>
                    <input
                      id="sheet-ex-dist"
                      type="number"
                      min="0"
                      step="0.5"
                      value={item.targetDistanceKm ? convertDistanceFromKm(item.targetDistanceKm, distUnit) : 0}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { targetDistanceKm: convertDistanceToKm(Number(e.target.value) || 0, distUnit) })}
                    />
                  </div>
                </div>
              )}

              {isBoxing && (
                <div className="grid-2" style={{ gap: '0.5rem' }}>
                  <div>
                    <label htmlFor="sheet-ex-rounds" className="field-label">Rounds</label>
                    <input
                      id="sheet-ex-rounds"
                      type="number"
                      min="1"
                      value={item.rounds || item.targetRounds || 6}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { rounds: Number(e.target.value) || 1, targetRounds: Number(e.target.value) || 1 })}
                    />
                  </div>
                  <div>
                    <label htmlFor="sheet-ex-roundmin" className="field-label">Min / round</label>
                    <input
                      id="sheet-ex-roundmin"
                      type="number"
                      min="1"
                      value={item.roundMin || 3}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { roundMin: Number(e.target.value) || 1 })}
                    />
                  </div>
                </div>
              )}

              {isCrossFit && (
                <div className="grid-2" style={{ gap: '0.5rem' }}>
                  <div>
                    <label htmlFor="sheet-ex-wod" className="field-label">Format</label>
                    <select
                      id="sheet-ex-wod"
                      value={item.wodFormat || 'For Time'}
                      onChange={(e) => handleUpdateItem(day.id, item.id, { wodFormat: e.target.value })}
                    >
                      <option value="For Time">For Time</option>
                      <option value="AMRAP">AMRAP</option>
                      <option value="EMOM">EMOM</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sheet-ex-cap" className="field-label">Time cap (min)</label>
                    <input
                      id="sheet-ex-cap"
                      type="number"
                      min="1"
                      value={item.timeCapMin ?? ''}
                      placeholder="Optional"
                      onChange={(e) => handleUpdateItem(day.id, item.id, { timeCapMin: e.target.value ? Number(e.target.value) : null })}
                    />
                  </div>
                </div>
              )}

              {isMobility && (
                <div>
                  <label htmlFor="sheet-ex-mob" className="field-label">Time (min)</label>
                  <input
                    id="sheet-ex-mob"
                    type="number"
                    min="1"
                    value={item.targetDurationMin || 15}
                    onChange={(e) => handleUpdateItem(day.id, item.id, { targetDurationMin: Number(e.target.value) || 1 })}
                  />
                </div>
              )}

              <div className="btn-grid-2">
                <button
                  type="button"
                  className="btn"
                  disabled={itemIdx <= 0}
                  onClick={() => handleMoveItem(day.id, item.id, -1)}
                >
                  <ArrowUp size={15} aria-hidden="true" />
                  Move up
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={itemIdx >= day.items.length - 1}
                  onClick={() => handleMoveItem(day.id, item.id, 1)}
                >
                  <ArrowDown size={15} aria-hidden="true" />
                  Move down
                </button>
              </div>

              <div className="btn-grid-2">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setSheetItemTarget(null);
                    setPickerQuery('');
                    setPickerState({ mode: 'swap', dayId: day.id, itemId: item.id });
                  }}
                >
                  <ArrowsLeftRight size={15} aria-hidden="true" />
                  Swap
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => {
                    setSheetItemTarget(null);
                    handleDeleteItem(day.id, item.id);
                  }}
                >
                  <Trash size={15} aria-hidden="true" />
                  Delete
                </button>
              </div>

              <button type="button" className="btn btn-primary" onClick={() => setSheetItemTarget(null)}>
                Done
              </button>
            </div>
          );
        })()}
      </dialog>

      <dialog
        ref={pickerDialogRef}
        className="app-dialog"
        aria-labelledby="plan-picker-title"
        onCancel={(e) => {
          e.preventDefault();
          setPickerState(null);
        }}
      >
        <div className="dialog-header">
          <h2 id="plan-picker-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
            {pickerState?.mode === 'swap' ? 'Swap Exercise' : 'Add Exercise to Day'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Close exercise picker"
            onClick={() => setPickerState(null)}
          >
            <X size={18} aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <div className="row-list" style={{ maxBlockSize: '340px', overflowY: 'auto', marginBlockEnd: '0.75rem' }}>
          {!pickerQuery.trim() && recentExercises.length > 0 && (
            <>
              <div className="field-label" style={{ marginBlockEnd: '0.25rem' }}>Recent</div>
              {recentExercises.map((ex) => (
                <div key={ex.id} className="row-item" style={{ paddingBlock: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => handlePickExercise(ex.name)}
                  >
                    <span>{ex.shortName}</span>
                    <span className="small muted">{ex.category}</span>
                  </button>
                </div>
              ))}
            </>
          )}

          {!pickerQuery.trim() && (
            <>
              <div className="field-label" style={{ marginBlockStart: '0.5rem', marginBlockEnd: '0.25rem' }}>Common lifts</div>
              {commonExercises.map((ex) => (
                <div key={ex.id} className="row-item" style={{ paddingBlock: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => handlePickExercise(ex.name)}
                  >
                    <span>{ex.shortName}</span>
                    <span className="small muted">{ex.category}</span>
                  </button>
                </div>
              ))}
            </>
          )}

          {pickerQuery.trim() && (
            <>
              <div className="row-item" style={{ paddingBlock: '0.55rem' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ width: '100%', justifyContent: 'flex-start' }}
                  onClick={() => handlePickExercise(pickerQuery)}
                >
                  <Plus size={14} aria-hidden="true" />
                  Add &ldquo;{pickerQuery.trim()}&rdquo;
                </button>
              </div>
              {pickerResults.map((ex) => (
                <div key={ex.id} className="row-item" style={{ paddingBlock: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => handlePickExercise(ex.name)}
                  >
                    <span>{getShortExerciseName(ex.name)}</span>
                    <span className="small muted">{ex.category}</span>
                  </button>
                </div>
              ))}
            </>
          )}
        </div>

        <label htmlFor="plan-picker-search" className="field-label">
          Search catalog or type movement (e.g. Bench Press 3x8)
        </label>
        <input
          id="plan-picker-search"
          type="text"
          value={pickerQuery}
          onChange={(e) => setPickerQuery(e.target.value)}
          placeholder="Search Squat, 5K Run, Heavy Bag..."
        />
      </dialog>
    </section>
  );
}
