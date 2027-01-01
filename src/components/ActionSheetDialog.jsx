import { useState } from 'react';
import { Calculator, CaretLeft, Flame, PencilSimple, Trash, X } from '@phosphor-icons/react';
import SortableExerciseList from './SortableExerciseList.jsx';
import { db } from '../lib/db.js';
import { generateWarmupSets } from '../lib/gymUtilities.js';
import { getShortExerciseName, resolveMovementName } from '../lib/exerciseCatalog.js';
import { LIFTING_MODS, stampSetDoneState } from '../lib/sessionModel.js';
import { convertWeightFromKg } from '../lib/modalities.js';

export default function ActionSheetDialog({
  dialogRef,
  index,
  setIndex,
  items,
  setItems,
  displayModality,
  formatSetsToRaw,
  setNoteSheetIndex,
  setPlateCalcWeight,
  updateItem,
  setFocusedIndex,
  activeSetIndex = 0,
  weightUnit,
  onNotify,
  setHasDraftEdits,
  setExercisePicker,
  setSwapQuery,
  activeProgram = null,
  selectedDay = null,
  editingSession = null,
  freestyleMode = false,
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [reorderMode, setReorderMode] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const canUpdatePlan = Boolean(activeProgram && selectedDay && !editingSession && !freestyleMode);

  const closeSheet = () => {
    setConfirmRemove(false);
    setReorderMode(false);
    setShowMore(false);
    setEditingName(false);
    setNameDraft('');
    setIndex(null);
  };

  const moveItemTo = (fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy.map((it, orderIdx) => ({ ...it, orderIndex: orderIdx }));
    });
    setHasDraftEdits(true);
    setFocusedIndex((prev) => {
      if (prev === fromIdx) return toIdx;
      if (fromIdx < prev && toIdx >= prev) return prev - 1;
      if (fromIdx > prev && toIdx <= prev) return prev + 1;
      return prev;
    });
  };

  const saveOrderToPlan = async () => {
    if (!canUpdatePlan) return;
    const nextDays = activeProgram.days.map((d) => {
      if (d.id !== selectedDay.id) return d;
      const byId = new Map((d.items || []).map((it) => [it.id, it]));
      const byName = new Map((d.items || []).map((it) => [(it.name || '').toLowerCase(), it]));
      const reordered = [];
      for (const cur of items) {
        const match = byId.get(cur.id) || byName.get((cur.name || '').toLowerCase());
        if (match && !reordered.includes(match)) reordered.push(match);
      }
      for (const orig of d.items || []) {
        if (!reordered.includes(orig)) reordered.push(orig);
      }
      return { ...d, items: reordered };
    });
    await db.programs.update(activeProgram.id, { days: nextDays });
    onNotify('Updated plan order.');
    closeSheet();
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog action-sheet"
      aria-labelledby="action-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        closeSheet();
      }}
    >
      {index !== null && items[index] && (() => {
        const sheetIdx = index;
        const sheetItem = items[sheetIdx];
        const sheetLift = LIFTING_MODS.includes(sheetItem.itemModality || displayModality);
        const topKg = Math.max(0, ...(sheetItem.sets || []).map((s) => Number(s.weightKg) || 0));

        if (reorderMode) {
          return (
            <div>
              <div className="dialog-header">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setReorderMode(false)}
                  aria-label="Back to exercise options"
                >
                  <CaretLeft size={16} weight="bold" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <h2 id="action-sheet-title" className="sheet-title">
                  Reorder workout
                </h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={closeSheet} aria-label="Close">
                  <X size={18} aria-hidden="true" />
                </button>
              </div>
              <div style={{ marginBlockEnd: '0.5rem' }}>
                <SortableExerciseList
                  items={items.map((it, i) => ({ ...it, id: it.id || `${it.name}-${i}` }))}
                  showNumbers
                  compact
                  onReorder={(fromIdx, toIdx) => moveItemTo(fromIdx, toIdx)}
                />
              </div>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={closeSheet}>
                  Only today
                </button>
                {canUpdatePlan && (
                  <button type="button" className="btn" style={{ flex: 1 }} onClick={saveOrderToPlan}>
                    Save to plan
                  </button>
                )}
              </div>
            </div>
          );
        }

        return (
          <div>
            <div className="dialog-header">
              <h2 id="action-sheet-title" className="sheet-title">
                {getShortExerciseName(sheetItem.name)}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={closeSheet} aria-label="Close actions">
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div style={{ display: 'grid', gap: '0.75rem' }}>
              {/* Section 1: Change today (quick mid-workout fixes) */}
              <div style={{ display: 'grid', gap: '0.4rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: items.length > 1 ? 'repeat(3, 1fr)' : 'repeat(2, 1fr)', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setExercisePicker({ mode: 'swap', index: sheetIdx });
                      setSwapQuery('');
                      closeSheet();
                    }}
                  >
                    Swap
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      const nextSkipped = !sheetItem.skipped;
                      updateItem(sheetIdx, { skipped: nextSkipped, touched: true });
                      setHasDraftEdits(true);
                      closeSheet();
                      onNotify(
                        nextSkipped ? `Skipped ${getShortExerciseName(sheetItem.name)}.` : `Restored ${getShortExerciseName(sheetItem.name)}.`,
                        {
                          label: 'Undo',
                          onClick: () => {
                            updateItem(sheetIdx, { skipped: !nextSkipped, touched: true });
                            setHasDraftEdits(true);
                          },
                        }
                      );
                    }}
                  >
                    {sheetItem.skipped ? 'Unskip' : 'Skip'}
                  </button>
                  {items.length > 1 && (
                    <button type="button" className="btn" onClick={() => setReorderMode(true)}>
                      Reorder
                    </button>
                  )}
                </div>
              </div>

              {/* Section 2: Tools */}
              <div style={{ display: 'grid', gap: '0.4rem' }}>
                {sheetLift && !sheetItem.skipped && sheetItem.prevMatch?.sets?.length > 0 && (
                  <button
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      const before = sheetItem.sets || [];
                      const nextSets = sheetItem.prevMatch.sets
                        .filter((s) => !s.isWarmup)
                        .map((s) => stampSetDoneState({ weightKg: s.weightKg || 0, reps: s.reps, ...(s.holdSec ? { holdSec: s.holdSec } : {}) }, true));
                      updateItem(sheetIdx, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, sheetItem.isBodyweight), touched: true });
                      setHasDraftEdits(true);
                      closeSheet();
                      onNotify('All sets logged the same as last time.', {
                        label: 'Undo',
                        onClick: () => updateItem(sheetIdx, { sets: before, rawQuickInput: formatSetsToRaw(before, sheetItem.isBodyweight) }),
                      });
                    }}
                  >
                    Log all sets same as last time
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setNoteSheetIndex(sheetIdx);
                    closeSheet();
                  }}
                >
                  {sheetItem.note || sheetItem.setTag ? 'Edit note' : 'Add a note'}
                </button>
                {sheetLift && !sheetItem.isBodyweight && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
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
                        closeSheet();
                        onNotify(`Added ${warmups.length} warm-up sets. They don’t count in Compare.`);
                      }}
                    >
                      <Flame size={15} weight="duotone" aria-hidden="true" />
                      Add warm-ups
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        setPlateCalcWeight(convertWeightFromKg(topKg || 60, weightUnit));
                        closeSheet();
                      }}
                    >
                      <Calculator size={15} weight="duotone" aria-hidden="true" />
                      Plates
                    </button>
                  </div>
                )}
              </div>

              {/* Section 3: More (collapsed by default for calm UX) */}
              <div style={{ display: 'grid', gap: '0.4rem', paddingBlockStart: '0' }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ justifyContent: 'space-between' }}
                  aria-expanded={showMore}
                  onClick={() => setShowMore((v) => !v)}
                >
                  <span>More</span>
                  <span>{showMore ? '−' : '+'}</span>
                </button>
                {showMore && (
                  <div style={{ display: 'grid', gap: '0.75rem' }}>
                {(sheetLift || (sheetItem.itemModality || displayModality) === 'calisthenics') && (sheetItem.sets || []).length > 0 && (() => {
                  const safeSi = Math.min(Math.max(0, activeSetIndex), (sheetItem.sets || []).length - 1);
                  const curS = sheetItem.sets[safeSi] || {};
                  const curTag = curS.isFailure
                    ? 'failure'
                    : curS.isWarmup || curS.setType === 'warmup'
                    ? 'warmup'
                    : curS.setType === 'drop'
                    ? 'drop'
                    : 'working';
                  const applyTag = (tag) => {
                    const nextSets = (sheetItem.sets || []).map((s, si) => {
                      if (si !== safeSi) return s;
                      if (tag === 'warmup') return { ...s, setType: 'warmup', isWarmup: true, isFailure: false };
                      if (tag === 'drop') return { ...s, setType: 'drop', isWarmup: false, isFailure: false };
                      if (tag === 'failure') return { ...s, setType: 'straight', isWarmup: false, isFailure: true };
                      return { ...s, setType: 'straight', isWarmup: false, isFailure: false };
                    });
                    updateItem(sheetIdx, { sets: nextSets, touched: true });
                    setHasDraftEdits(true);
                    closeSheet();
                    onNotify(`Set ${safeSi + 1} marked as ${tag === 'working' ? 'working set' : tag}.`);
                  };
                  return (
                    <div style={{ display: 'grid', gap: '0.25rem' }}>
                      <span className="small muted">Set {safeSi + 1} type</span>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.3rem' }}>
                        {[
                          { id: 'working', label: 'Normal' },
                          { id: 'warmup', label: 'Warm-up' },
                          { id: 'drop', label: 'Drop' },
                          { id: 'failure', label: 'Failure' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            className={`seg-btn ${curTag === opt.id ? 'active' : ''}`}
                            aria-pressed={curTag === opt.id}
                            style={{ minBlockSize: '48px', padding: '0.2rem 0.25rem', fontSize: '0.78rem' }}
                            onClick={() => applyTag(opt.id)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                {sheetLift && (
                  <div style={{ display: 'grid', gap: '0.25rem' }}>
                    <span className="small muted">Rest after each set</span>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: '0.28rem' }}>
                      {[
                        { label: 'Auto', val: null },
                        { label: '60 s', val: 60 },
                        { label: '90 s', val: 90 },
                        { label: '2 min', val: 120 },
                        { label: '3 min', val: 180 },
                      ].map((opt) => {
                        const active = (sheetItem.restSec ?? null) === opt.val;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            className={`seg-btn ${active ? 'active' : ''}`}
                            aria-pressed={active}
                            style={{ minBlockSize: '48px', padding: '0.2rem 0.15rem', fontSize: '0.78rem' }}
                            onClick={() => {
                              updateItem(sheetIdx, { restSec: opt.val, touched: true });
                              setHasDraftEdits(true);
                              onNotify(opt.val ? `Rest timer set to ${opt.label} for ${getShortExerciseName(sheetItem.name)}.` : 'Rest timer set to Auto.');
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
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
                        closeSheet();
                        onNotify('Superset removed.');
                      } else {
                        const nextGroup = String.fromCharCode(65 + (sheetIdx % 6));
                        setItems((prev) =>
                          prev.map((it, i) =>
                            i === sheetIdx || i === sheetIdx + 1 ? { ...it, supersetGroup: nextGroup } : it
                          )
                        );
                        closeSheet();
                        onNotify(`Paired ${sheetItem.name} + ${items[sheetIdx + 1].name} as Superset ${nextGroup}.`);
                      }
                    }}
                  >
                    {sheetItem.supersetGroup ? 'Stop superset' : `Superset with ${getShortExerciseName(items[sheetIdx + 1].name)}`}
                  </button>
                )}
                {editingName ? (
                  <div style={{ display: 'grid', gap: '0.35rem' }}>
                    <input
                      type="text"
                      aria-label="Exercise name"
                      autoFocus
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setEditingName(false);
                      }}
                    />
                    <div className="small muted" style={{ fontSize: '0.76rem' }}>
                      Tip: use <strong>Swap</strong> to switch to a different exercise. Renaming fixes the label.
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!nameDraft.trim()}
                        style={{ flex: 1 }}
                        onClick={() => {
                          const prevName = sheetItem.name;
                          const prevCanonical = sheetItem.canonicalId;
                          const nextName = nameDraft.trim();
                          if (!nextName) return;
                          const resolved = resolveMovementName(nextName);
                          const sameMovement = !prevCanonical || resolved.canonicalId === prevCanonical;
                          updateItem(sheetIdx, {
                            name: nextName,
                            canonicalId: sameMovement ? prevCanonical : resolved.canonicalId,
                            touched: true,
                          });
                          setHasDraftEdits(true);
                          setEditingName(false);
                          onNotify(
                            sameMovement
                              ? `Renamed to ${nextName} (history kept).`
                              : `Renamed to ${nextName} (tracked separately from ${getShortExerciseName(prevName)}).`,
                            {
                              label: 'Undo',
                              onClick: () => {
                                updateItem(sheetIdx, { name: prevName, canonicalId: prevCanonical, touched: true });
                                setHasDraftEdits(true);
                              },
                            }
                          );
                        }}
                      >
                        {canUpdatePlan ? 'Only today' : 'Save'}
                      </button>
                      {canUpdatePlan && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!nameDraft.trim()}
                          style={{ flex: 1 }}
                          onClick={async () => {
                            const prevName = sheetItem.name;
                            const prevCanonical = sheetItem.canonicalId;
                            const prevDays = activeProgram.days;
                            const nextName = nameDraft.trim();
                            if (!nextName) return;
                            const resolved = resolveMovementName(nextName);
                            const sameMovement = !prevCanonical || resolved.canonicalId === prevCanonical;
                            const nextCanonical = sameMovement ? prevCanonical : resolved.canonicalId;
                            const nextDays = activeProgram.days.map((d) =>
                              d.id !== selectedDay.id
                                ? d
                                : {
                                    ...d,
                                    items: (d.items || []).map((it) =>
                                      it.id === sheetItem.id || (it.name || '').toLowerCase() === (prevName || '').toLowerCase()
                                        ? { ...it, name: nextName, canonicalId: nextCanonical }
                                        : it
                                    ),
                                  }
                            );
                            await db.programs.update(activeProgram.id, { days: nextDays });
                            updateItem(sheetIdx, { name: nextName, canonicalId: nextCanonical, touched: true });
                            setHasDraftEdits(true);
                            setEditingName(false);
                            onNotify(
                              sameMovement
                                ? `Renamed to ${nextName} in plan (history kept).`
                                : `Renamed to ${nextName} in plan (tracked separately).`,
                              {
                                label: 'Undo',
                                onClick: async () => {
                                  await db.programs.update(activeProgram.id, { days: prevDays });
                                  updateItem(sheetIdx, { name: prevName, canonicalId: prevCanonical, touched: true });
                                  setHasDraftEdits(true);
                                },
                              }
                            );
                          }}
                        >
                          Save to plan
                        </button>
                      )}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingName(false)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setNameDraft(sheetItem.name || '');
                      setEditingName(true);
                    }}
                  >
                    <PencilSimple size={15} weight="bold" aria-hidden="true" />
                    Rename
                  </button>
                )}
                    {sheetLift && !sheetItem.isBodyweight && (sheetItem.prevMatch?.est1RMKg > 0 || topKg > 0) && (() => {
                      const base1RmKg = sheetItem.prevMatch?.est1RMKg || Math.round(topKg * 1.15);
                      return (
                        <div style={{ display: 'grid', gap: '0.3rem', paddingBlock: '0.2rem' }}>
                          <span className="small muted">Set weight from your best (about {convertWeightFromKg(base1RmKg, weightUnit)}{weightUnit}):</span>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {[65, 75, 80, 85].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: '0.25rem 0.55rem', minInlineSize: '48px', minBlockSize: '44px', fontSize: '0.8rem' }}
                                onClick={() => {
                                  const rawDisp = convertWeightFromKg(base1RmKg * (pct / 100), weightUnit);
                                  const step = weightUnit === 'lbs' ? 5 : 2.5;
                                  const roundedDisp = Math.max(step, Math.round(rawDisp / step) * step);
                                  const nextKg = weightUnit === 'lbs' ? Number((roundedDisp / 2.20462).toFixed(2)) : roundedDisp;
                                  updateItem(sheetIdx, {
                                    sets: (sheetItem.sets || []).map((s) => (s.isWarmup ? s : { ...s, weightKg: nextKg, edited: true })),
                                    touched: true,
                                  });
                                  closeSheet();
                                  onNotify(`Set working weight to ${roundedDisp} ${weightUnit} (${pct}% of your best).`);
                                }}
                              >
                                {pct}%
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
                {items.length > 1 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-danger-ghost"
                      style={{ justifyContent: 'flex-start' }}
                      onClick={() => {
                        if (canUpdatePlan) {
                          setConfirmRemove(true);
                          return;
                        }
                        const removedName = getShortExerciseName(sheetItem.name);
                        const prevItems = [...items];
                        setItems((prev) => prev.filter((_, i) => i !== sheetIdx));
                        setHasDraftEdits(true);
                        setFocusedIndex((prev) => (prev >= sheetIdx && prev > 0 ? prev - 1 : prev));
                        closeSheet();
                        onNotify(`Removed ${removedName} from today.`, {
                          label: 'Undo',
                          onClick: () => {
                            setItems(prevItems);
                            setHasDraftEdits(true);
                          },
                        });
                      }}
                    >
                      <Trash size={15} weight="bold" aria-hidden="true" />
                      Remove exercise
                    </button>
                    {confirmRemove && canUpdatePlan && (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            const removedName = getShortExerciseName(sheetItem.name);
                            const prevItems = [...items];
                            setItems((prev) => prev.filter((_, i) => i !== sheetIdx));
                            setHasDraftEdits(true);
                            setFocusedIndex((prev) => (prev >= sheetIdx && prev > 0 ? prev - 1 : prev));
                            closeSheet();
                            onNotify(`Removed ${removedName} just today.`, {
                              label: 'Undo',
                              onClick: () => {
                                setItems(prevItems);
                                setHasDraftEdits(true);
                              },
                            });
                          }}
                        >
                          Only today
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={async () => {
                            const removedName = getShortExerciseName(sheetItem.name);
                            const prevItems = [...items];
                            const prevDays = activeProgram.days;
                            const nextDays = activeProgram.days.map((d) =>
                              d.id !== selectedDay.id
                                ? d
                                : {
                                    ...d,
                                    items: (d.items || []).filter(
                                      (it) =>
                                        it.id !== sheetItem.id &&
                                        (it.name || '').toLowerCase() !== (sheetItem.name || '').toLowerCase()
                                    ),
                                  }
                            );
                            await db.programs.update(activeProgram.id, { days: nextDays });
                            setItems((prev) => prev.filter((_, i) => i !== sheetIdx));
                            setHasDraftEdits(true);
                            setFocusedIndex((prev) => (prev >= sheetIdx && prev > 0 ? prev - 1 : prev));
                            closeSheet();
                            onNotify(`Removed ${removedName} from plan.`, {
                              label: 'Undo',
                              onClick: async () => {
                                await db.programs.update(activeProgram.id, { days: prevDays });
                                setItems(prevItems);
                                setHasDraftEdits(true);
                              },
                            });
                          }}
                        >
                          Save to plan
                        </button>
                      </div>
                    )}
                  </>
                )}
            </div>
          </div>
        );
      })()}
    </dialog>
  );
}
