import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Plus, Trash, PencilSimple, X, Sparkle } from '@phosphor-icons/react';
import { parseWorkoutPlan } from '../lib/workoutParser.js';
import { resolveMovementName, searchExerciseCatalog } from '../lib/exerciseCatalog.js';
import { MODALITY_LIST, convertWeightFromKg } from '../lib/modalities.js';
import { STARTER_TEMPLATES } from '../lib/starterTemplates.js';
import { triggerHaptic } from '../lib/gymUtilities.js';
import {
  activateProgram,
  deleteProgramVersion,
  rememberCustomExercises,
  rememberModalityCorrection,
  saveNewProgramVersion,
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
  athleteProfile,
  userMemory,
  weightUnit,
  onWeightUnitChange,
  onProgramSaved,
  onMemoryChanged,
  onNotify,
}) {
  const [programName, setProgramName] = useState(activeProgram?.name || 'My Training Plan');
  const [days, setDays] = useState(() => activeProgram?.days || []);
  const [rawText, setRawText] = useState(activeProgram?.rawText || '');
  const [viewMode, setViewMode] = useState('builder'); // 'builder' | 'paste'
  const [editingItemId, setEditingItemId] = useState(null);
  const [selectedBuilderDayId, setSelectedBuilderDayId] = useState(() => activeProgram?.days?.[0]?.id || null);
  const swipeStartRef = useRef(null);
  const [pickerDayId, setPickerDayId] = useState(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [saving, setSaving] = useState(false);
  const pickerDialogRef = useRef(null);
  const deleteDialogRef = useRef(null);

  useEffect(() => {
    const dlg = deleteDialogRef.current;
    if (!dlg) return;
    if (confirmDeleteId !== null && !dlg.open) dlg.showModal();
    if (confirmDeleteId === null && dlg.open) dlg.close();
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!activeProgram) {
      setProgramName('My Training Plan');
      setDays([]);
      setRawText('');
      setEditingItemId(null);
      setSelectedBuilderDayId(null);
      return;
    }
    setProgramName(activeProgram.name || 'My Training Plan');
    setDays(activeProgram.days || []);
    setRawText(activeProgram.rawText || '');
    setEditingItemId(null);
    setSelectedBuilderDayId(activeProgram.days?.[0]?.id || null);
  }, [activeProgram?.id]);

  useEffect(() => {
    if (days.length > 0 && !days.some((d) => d.id === selectedBuilderDayId)) {
      setSelectedBuilderDayId(days[0].id);
    }
  }, [days, selectedBuilderDayId]);

  useEffect(() => {
    const dlg = pickerDialogRef.current;
    if (!dlg) return;
    if (pickerDayId && !dlg.open) dlg.showModal();
    if (!pickerDayId && dlg.open) dlg.close();
  }, [pickerDayId]);

  const pickerResults = useMemo(() => searchExerciseCatalog(pickerQuery, 10), [pickerQuery]);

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
    setSelectedBuilderDayId(parsed.days?.[0]?.id || null);
    setEditingItemId(null);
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
    setSelectedBuilderDayId(newDay.id);
  }

  function handleUpdateDay(dayId, patch) {
    setDays((prev) => prev.map((d) => (d.id === dayId ? { ...d, ...patch } : d)));
  }

  function handleDeleteDay(dayId) {
    setDays((prev) => prev.filter((d) => d.id !== dayId));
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

  function handleDeleteItem(dayId, itemId) {
    setDays((prev) =>
      prev.map((d) =>
        d.id === dayId ? { ...d, items: d.items.filter((it) => it.id !== itemId) } : d
      )
    );
  }

  async function handleAddExerciseToDay(rawInput) {
    if (!pickerDayId) return;
    const trimmed = String(rawInput || '').trim();
    if (!trimmed) return;
    if (!/[a-zA-Z]/.test(trimmed)) {
      onNotify('Enter a valid exercise name (with letters).');
      return;
    }

    const targetDay = days.find((d) => d.id === pickerDayId);
    const parsed = parseWorkoutPlan(trimmed, { defaultUnit: weightUnit, userMemory });
    const parsedItem = parsed.days?.[0]?.items?.[0];
    const resolved = resolveMovementName(parsedItem?.name || trimmed);
    const itemMod = parsedItem?.itemModality || targetDay?.modality || 'weightlifting';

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
      prev.map((d) => (d.id === pickerDayId ? { ...d, items: [...d.items, newItem] } : d))
    );

    if (!resolved.matchedFromDb) {
      rememberCustomExercises([
        { name: resolved.canonicalName, canonicalId: resolved.canonicalId, category: itemMod },
      ])
        .then(() => onMemoryChanged && onMemoryChanged())
        .catch(() => {});
    }

    setPickerDayId(null);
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
    setSelectedBuilderDayId(parsed.days[0]?.id || null);
    if (!activeProgram && STARTER_TEMPLATES.some((t) => t.name === programName)) {
      setProgramName(parsed.days[0]?.title || 'My Training Plan');
    }
    setViewMode('builder');
    onNotify(`Structured ${parsed.days.length} day(s) — review or tweak below.`);
  }

  async function handleSaveProgram(mode = 'update') {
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
      if (mode === 'update' && activeProgram?.id) {
        await updateProgramInPlace(activeProgram.id, payload);
        await onProgramSaved({ goToLog: true });
        onNotify(`Updated ${payload.name}.`);
      } else {
        await saveNewProgramVersion(payload);
        await onProgramSaved({ goToLog: true });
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
    const wt = item.targetWeightKg ? ` @ ${convertWeightFromKg(item.targetWeightKg, weightUnit)}${weightUnit}` : '';
    return `${item.targetSets || 3}×${item.targetReps || 8}${wt}`;
  }

  return (
    <section aria-labelledby="plan-heading">
      <div className="sheet-header">
        <div>
          <h2 id="plan-heading" className="sheet-title">
            Workout Plan
          </h2>
          <p className="small muted">
            Build day-by-day or paste simple text — no messy file uploads.
          </p>
        </div>

        <div className="day-strip" style={{ marginBlockEnd: 0 }}>
          <button
            type="button"
            className={`seg-btn ${viewMode === 'builder' ? 'active' : ''}`}
            onClick={() => setViewMode('builder')}
          >
            Builder ({days.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${viewMode === 'paste' ? 'active' : ''}`}
            onClick={() => {
              if (days.length > 0) setRawText(serializeDaysToText(days, weightUnit));
              setViewMode('paste');
            }}
          >
            Quick Paste
          </button>
        </div>
      </div>

      {viewMode === 'paste' ? (
        <div>
          <div className="bento-card" style={{ marginBlockEnd: '0.85rem', padding: '0.75rem 0.9rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBlockEnd: '0.35rem' }}>
              <span className="field-label" style={{ marginBlockEnd: 0 }}>Recommended Simple Format</span>
              <button
                type="button"
                className="text-link"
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
            <span className="field-label">Starter Templates</span>
            <div className="day-strip" style={{ marginBlockEnd: 0 }}>
              {orderedTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="seg-btn"
                  onClick={() => loadTemplate(tpl)}
                >
                  {tpl.recommended ? `★ ${tpl.label}` : tpl.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ marginBlockEnd: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBlockEnd: '0.35rem' }}>
              <label htmlFor="program-name-input" className="field-label" style={{ marginBlockEnd: 0 }}>
                Plan Name
              </label>
              {onWeightUnitChange && (
                <div className="day-strip" role="group" aria-label="Default weight unit" style={{ marginBlockEnd: 0, gap: '0.15rem' }}>
                  {['kg', 'lbs'].map((u) => (
                    <button
                      key={u}
                      type="button"
                      className={`seg-btn ${weightUnit === u ? 'active' : ''}`}
                      style={{ padding: '0.15rem 0.5rem', minBlockSize: '26px', fontSize: '0.72rem' }}
                      onClick={() => onWeightUnitChange(u)}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <input
              id="program-name-input"
              type="text"
              value={programName}
              onChange={(e) => setProgramName(e.target.value)}
              placeholder="e.g. Push / Pull / Legs"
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
              {days.length > 1 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <div className="day-strip" role="tablist" aria-label="Plan days" style={{ marginBlockEnd: 0 }}>
                    {days.map((d, dIdx) => (
                      <button
                        key={d.id}
                        type="button"
                        role="tab"
                        aria-selected={selectedBuilderDayId === d.id}
                        className={`seg-btn ${selectedBuilderDayId === d.id ? 'active' : ''}`}
                        onClick={() => setSelectedBuilderDayId(d.id)}
                      >
                        {d.title || `Day ${dIdx + 1}`}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingInline: '0.15rem' }}>
                    <span className="small muted">
                      Day {Math.max(1, days.findIndex((d) => d.id === selectedBuilderDayId) + 1)} of {days.length} · Swipe left/right to switch
                    </span>
                    <div className="toolbar" style={{ gap: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Previous day"
                        disabled={days.findIndex((d) => d.id === selectedBuilderDayId) <= 0}
                        onClick={() => {
                          const idx = days.findIndex((d) => d.id === selectedBuilderDayId);
                          if (idx > 0) setSelectedBuilderDayId(days[idx - 1].id);
                        }}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Next day"
                        disabled={days.findIndex((d) => d.id === selectedBuilderDayId) >= days.length - 1}
                        onClick={() => {
                          const idx = days.findIndex((d) => d.id === selectedBuilderDayId);
                          if (idx >= 0 && idx < days.length - 1) setSelectedBuilderDayId(days[idx + 1].id);
                        }}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {(days.filter((d) => d.id === selectedBuilderDayId).length ? days.filter((d) => d.id === selectedBuilderDayId) : days.slice(0, 1)).map((day) => (
                <div
                  key={day.id}
                  className="bento-card"
                  onTouchStart={(e) => {
                    const t = e.touches?.[0];
                    if (t) swipeStartRef.current = { x: t.clientX, y: t.clientY };
                  }}
                  onTouchEnd={(e) => {
                    const start = swipeStartRef.current;
                    swipeStartRef.current = null;
                    const t = e.changedTouches?.[0];
                    if (!start || !t || days.length <= 1) return;
                    const dx = t.clientX - start.x;
                    const dy = t.clientY - start.y;
                    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                      const idx = days.findIndex((d) => d.id === day.id);
                      if (dx < 0 && idx < days.length - 1) {
                        triggerHaptic('selection');
                        setSelectedBuilderDayId(days[idx + 1].id);
                      } else if (dx > 0 && idx > 0) {
                        triggerHaptic('selection');
                        setSelectedBuilderDayId(days[idx - 1].id);
                      }
                    }
                  }}
                >
                  <div className="preview-row-head" style={{ marginBlockEnd: '0.65rem', alignItems: 'center' }}>
                    <input
                      type="text"
                      value={day.title}
                      aria-label={`Day title for ${day.title}`}
                      onChange={(e) => handleUpdateDay(day.id, { title: e.target.value })}
                      style={{ fontWeight: 700, fontSize: '0.96rem', padding: '0.32rem 0.55rem' }}
                    />
                    <div className="toolbar" style={{ gap: '0.35rem', flexWrap: 'nowrap' }}>
                      <select
                        aria-label={`Workout type for ${day.title}`}
                        value={day.modality === 'hypertrophy' ? 'weightlifting' : day.modality}
                        onChange={(e) => handleUpdateDay(day.id, { modality: e.target.value })}
                        style={{ width: 'auto', padding: '0.2rem 0.45rem', fontSize: '0.76rem', minBlockSize: '30px' }}
                      >
                        {MODALITY_LIST.filter((m) => m.id !== 'hypertrophy').map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.shortLabel}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`Delete ${day.title}`}
                        onClick={() => handleDeleteDay(day.id)}
                      >
                        <Trash size={14} weight="bold" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {day.items.length > 0 && (
                    <div className="row-list" style={{ marginBlockEnd: '0.65rem' }}>
                      {day.items.map((item) => {
                        const isEditing = editingItemId === item.id;
                        const isLift = ['weightlifting', 'hypertrophy', 'calisthenics'].includes(item.itemModality);
                        return (
                          <div key={item.id} className="row-item" style={{ paddingBlock: '0.55rem' }}>
                            {isEditing ? (
                              <div style={{ display: 'grid', gap: '0.45rem' }}>
                                <input
                                  type="text"
                                  value={item.name}
                                  aria-label="Edit movement name"
                                  onChange={(e) => handleUpdateItem(day.id, item.id, { name: e.target.value })}
                                />
                                <div className="toolbar" style={{ gap: '0.4rem' }}>
                                  {isLift && (
                                    <>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.targetSets || 3}
                                        aria-label="Target sets"
                                        style={{ width: '64px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { targetSets: Number(e.target.value) || 1 })}
                                      />
                                      <span className="small muted">sets ×</span>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.targetReps || 8}
                                        aria-label="Target reps"
                                        style={{ width: '64px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { targetReps: Number(e.target.value) || 1 })}
                                      />
                                      <span className="small muted">reps</span>
                                    </>
                                  )}
                                  {(item.itemModality === 'running' || item.itemModality === 'cardio') && (
                                    <>
                                      <input
                                        type="number"
                                        min="0"
                                        step="0.5"
                                        value={item.targetDistanceKm ?? 5}
                                        aria-label="Target distance (km)"
                                        style={{ width: '68px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { targetDistanceKm: Number(e.target.value) || 0 })}
                                      />
                                      <span className="small muted">km ·</span>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.targetDurationMin ?? 25}
                                        aria-label="Target duration (min)"
                                        style={{ width: '64px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { targetDurationMin: Number(e.target.value) || 1 })}
                                      />
                                      <span className="small muted">min</span>
                                    </>
                                  )}
                                  {(item.itemModality === 'boxing' || item.itemModality === 'hiit') && (
                                    <>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.rounds || item.targetRounds || 6}
                                        aria-label="Target rounds"
                                        style={{ width: '64px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { rounds: Number(e.target.value) || 1, targetRounds: Number(e.target.value) || 1 })}
                                      />
                                      <span className="small muted">rds ×</span>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.roundMin || 3}
                                        aria-label="Minutes per round"
                                        style={{ width: '64px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { roundMin: Number(e.target.value) || 1 })}
                                      />
                                      <span className="small muted">min</span>
                                    </>
                                  )}
                                  {item.itemModality === 'crossfit' && (
                                    <>
                                      <select
                                        aria-label="WOD format"
                                        value={item.wodFormat || 'For Time'}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { wodFormat: e.target.value })}
                                        style={{ width: 'auto' }}
                                      >
                                        <option value="For Time">For Time</option>
                                        <option value="AMRAP">AMRAP</option>
                                        <option value="EMOM">EMOM</option>
                                      </select>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.timeCapMin ?? ''}
                                        placeholder="Optional"
                                        aria-label="Time cap (min)"
                                        style={{ width: '76px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { timeCapMin: e.target.value ? Number(e.target.value) : null })}
                                      />
                                      <span className="small muted">min cap</span>
                                    </>
                                  )}
                                  {item.itemModality === 'mobility' && (
                                    <>
                                      <input
                                        type="number"
                                        min="1"
                                        value={item.targetDurationMin || 15}
                                        aria-label="Mobility duration (min)"
                                        style={{ width: '64px' }}
                                        onChange={(e) => handleUpdateItem(day.id, item.id, { targetDurationMin: Number(e.target.value) || 1 })}
                                      />
                                      <span className="small muted">min</span>
                                    </>
                                  )}
                                  <button type="button" className="btn btn-sm" onClick={() => setEditingItemId(null)}>
                                    Done
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="preview-item-row">
                                <div style={{ minWidth: 0 }}>
                                  <span style={{ fontWeight: 600 }}>{item.name}</span>{' '}
                                  <span className="muted num small">{formatTargetSummary(item)}</span>
                                  {item.ambiguousReason && (
                                    <div className="small" style={{ color: '#b45309', marginBlockStart: '0.2rem' }}>
                                      <strong>Check this:</strong> {item.ambiguousReason}
                                      {item.rawLine ? ` · "${item.rawLine}"` : ''}
                                    </div>
                                  )}
                                </div>
                                <div className="toolbar" style={{ gap: '0.25rem', flexWrap: 'nowrap' }}>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    aria-label={`Edit ${item.name}`}
                                    style={{ padding: '0.2rem', minBlockSize: '26px' }}
                                    onClick={() => setEditingItemId(item.id)}
                                  >
                                    <PencilSimple size={13} weight="bold" aria-hidden="true" />
                                  </button>
                                  <select
                                    aria-label={`Workout type for ${item.name}`}
                                    value={item.itemModality === 'hypertrophy' ? 'weightlifting' : item.itemModality}
                                    onChange={async (e) => {
                                      const nextMod = e.target.value;
                                      handleUpdateItem(day.id, item.id, { itemModality: nextMod });
                                      await rememberModalityCorrection(item.name, nextMod);
                                      if (onMemoryChanged) await onMemoryChanged();
                                    }}
                                    style={{ width: 'auto', padding: '0.15rem 0.35rem', fontSize: '0.72rem', minBlockSize: '26px' }}
                                  >
                                    {MODALITY_LIST.filter((m) => m.id !== 'hypertrophy').map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.shortLabel}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    aria-label={`Remove ${item.name}`}
                                    style={{ padding: '0.2rem', minBlockSize: '26px' }}
                                    onClick={() => handleDeleteItem(day.id, item.id)}
                                  >
                                    <X size={13} aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setPickerQuery('');
                      setPickerDayId(day.id);
                    }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Add Exercise
                  </button>
                </div>
              ))}

              <div className="toolbar" style={{ marginBlockStart: '0.25rem' }}>
                <button type="button" className="btn" onClick={handleAddDay}>
                  <Plus size={15} aria-hidden="true" />
                  Add Day
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving || !programName.trim() || days.length === 0}
                  onClick={() => {
                    triggerHaptic('success');
                    handleSaveProgram(activeProgram ? 'update' : 'new');
                  }}
                >
                  <Check size={15} aria-hidden="true" />
                  {saving ? 'Saving...' : activeProgram ? 'Update Plan' : 'Save Active Plan'}
                </button>
                {activeProgram && (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={saving || !programName.trim() || days.length === 0}
                      onClick={() => {
                        triggerHaptic('success');
                        handleSaveProgram('new');
                      }}
                    >
                      Save New Version
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => setConfirmDeleteId(activeProgram.id)}
                    >
                      <Trash size={14} weight="bold" aria-hidden="true" />
                      Delete Plan
                    </button>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {programs.length > 0 && (
        <div style={{ marginBlockStart: '2rem', paddingBlockStart: '1rem', borderBlockStart: '1px solid var(--border)' }}>
          <div className="field-label" style={{ marginBlockEnd: '0.5rem' }}>
            Plan Versions (History stays connected)
          </div>
          <div className="day-strip" style={{ marginBlockEnd: 0 }}>
            {programs.map((p) => (
              <div key={p.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                <button
                  type="button"
                  className={`seg-btn ${p.isActive ? 'active' : ''}`}
                  onClick={async () => {
                    setConfirmDeleteId(null);
                    await activateProgram(p.id);
                    await onProgramSaved();
                    onNotify(`Switched to ${p.name} v${p.version}.`);
                  }}
                >
                  {p.name} v{p.version}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ minBlockSize: '36px', padding: '0.2rem 0.55rem', fontSize: '0.75rem' }}
                  aria-label={`Delete ${p.name} v${p.version}`}
                  onClick={() => setConfirmDeleteId(p.id)}
                >
                  <Trash size={14} weight="bold" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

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
                    setConfirmDeleteId(null);
                    await deleteProgramVersion(target.id);
                    await onProgramSaved();
                    onNotify(`Deleted ${target.name} v${target.version}.`);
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
        ref={pickerDialogRef}
        className="app-dialog"
        aria-labelledby="plan-picker-title"
        onCancel={(e) => {
          e.preventDefault();
          setPickerDayId(null);
        }}
      >
        <div className="dialog-header">
          <h2 id="plan-picker-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
            Add Exercise to Day
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Close exercise picker"
            onClick={() => setPickerDayId(null)}
          >
            <X size={18} aria-hidden="true" />
          </button>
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
          autoFocus
        />

        <div className="row-list" style={{ marginBlockStart: '0.75rem', maxBlockSize: '280px', overflowY: 'auto' }}>
          {pickerQuery.trim() && (
            <div className="row-item" style={{ paddingBlock: '0.55rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ width: '100%', justifyContent: 'flex-start' }}
                onClick={() => handleAddExerciseToDay(pickerQuery)}
              >
                <Plus size={14} aria-hidden="true" />
                Add &ldquo;{pickerQuery.trim()}&rdquo;
              </button>
            </div>
          )}
          {pickerResults.map((ex) => (
            <div key={ex.id} className="row-item" style={{ paddingBlock: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ width: '100%', justifyContent: 'space-between' }}
                onClick={() => handleAddExerciseToDay(ex.name)}
              >
                <span>{ex.name}</span>
                <span className="small muted">{ex.category}</span>
              </button>
            </div>
          ))}
        </div>
      </dialog>
    </section>
  );
}
