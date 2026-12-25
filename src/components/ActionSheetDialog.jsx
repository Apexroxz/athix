import { useState } from 'react';
import { X, Calculator, Flame, Trash } from '@phosphor-icons/react';
import { db } from '../lib/db.js';
import { generateWarmupSets } from '../lib/gymUtilities.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { LIFTING_MODS } from '../lib/sessionModel.js';
import { convertWeightFromKg } from '../lib/modalities.js';

export default function ActionSheetDialog({
  dialogRef,
  index,
  setIndex,
  items,
  setItems,
  displayModality,
  expandedSetRows,
  setExpandedSetRows,
  setNoteSheetIndex,
  setPlateCalcWeight,
  updateItem,
  setFocusedIndex,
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
  const canUpdatePlan = Boolean(activeProgram && selectedDay && !editingSession && !freestyleMode);
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog action-sheet"
      aria-labelledby="action-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        setIndex(null);
      }}
    >
      {index !== null && items[index] && (() => {
        const sheetIdx = index;
        const sheetItem = items[sheetIdx];
        const sheetLift = LIFTING_MODS.includes(sheetItem.itemModality || displayModality);
        const topKg = Math.max(0, ...(sheetItem.sets || []).map((s) => Number(s.weightKg) || 0));
        return (
          <div>
            <div className="dialog-header">
              <h2 id="action-sheet-title" className="sheet-title" style={{ fontSize: '0.98rem' }}>
                {sheetItem.name}
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIndex(null)} aria-label="Close actions">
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
                    setIndex(null);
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
                  setIndex(null);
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
                      setIndex(null);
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
                      setIndex(null);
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
                                setIndex(null);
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
                      setIndex(null);
                      onNotify('Unlinked superset.');
                    } else {
                      const nextGroup = String.fromCharCode(65 + (sheetIdx % 6));
                      setItems((prev) =>
                        prev.map((it, i) =>
                          i === sheetIdx || i === sheetIdx + 1 ? { ...it, supersetGroup: nextGroup } : it
                        )
                      );
                      setIndex(null);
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
                        const targetIdx = sheetIdx - 1;
                        setItems((prev) => {
                          const copy = [...prev];
                          [copy[targetIdx], copy[sheetIdx]] = [copy[sheetIdx], copy[targetIdx]];
                          return copy;
                        });
                        setHasDraftEdits(true);
                        setFocusedIndex(targetIdx);
                        setIndex(null);
                        if (canUpdatePlan) {
                          onNotify(`Moved ${getShortExerciseName(sheetItem.name)} up for today.`, {
                            label: 'Update plan',
                            onClick: async () => {
                              const nextDays = activeProgram.days.map((d) => {
                                if (d.id !== selectedDay.id) return d;
                                const pItems = [...(d.items || [])];
                                if (sheetIdx < pItems.length) {
                                  [pItems[targetIdx], pItems[sheetIdx]] = [pItems[sheetIdx], pItems[targetIdx]];
                                }
                                return { ...d, items: pItems };
                              });
                              await db.programs.update(activeProgram.id, { days: nextDays });
                              onNotify('Updated plan order.');
                            },
                          });
                        }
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
                        const targetIdx = sheetIdx + 1;
                        setItems((prev) => {
                          const copy = [...prev];
                          [copy[sheetIdx], copy[targetIdx]] = [copy[targetIdx], copy[sheetIdx]];
                          return copy;
                        });
                        setHasDraftEdits(true);
                        setFocusedIndex(targetIdx);
                        setIndex(null);
                        if (canUpdatePlan) {
                          onNotify(`Moved ${getShortExerciseName(sheetItem.name)} down for today.`, {
                            label: 'Update plan',
                            onClick: async () => {
                              const nextDays = activeProgram.days.map((d) => {
                                if (d.id !== selectedDay.id) return d;
                                const pItems = [...(d.items || [])];
                                if (targetIdx < pItems.length) {
                                  [pItems[sheetIdx], pItems[targetIdx]] = [pItems[targetIdx], pItems[sheetIdx]];
                                }
                                return { ...d, items: pItems };
                              });
                              await db.programs.update(activeProgram.id, { days: nextDays });
                              onNotify('Updated plan order.');
                            },
                          });
                        }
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
                  setIndex(null);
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
                {sheetItem.skipped ? 'Unskip movement' : 'Skip movement'}
              </button>
              <button
                type="button"
                className="btn"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => {
                  setExercisePicker({ mode: 'swap', index: sheetIdx });
                  setSwapQuery('');
                  setIndex(null);
                }}
              >
                Swap movement
              </button>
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
                      setIndex(null);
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
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', paddingBlockStart: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          const removedName = getShortExerciseName(sheetItem.name);
                          const prevItems = [...items];
                          setItems((prev) => prev.filter((_, i) => i !== sheetIdx));
                          setHasDraftEdits(true);
                          setFocusedIndex((prev) => (prev >= sheetIdx && prev > 0 ? prev - 1 : prev));
                          setConfirmRemove(false);
                          setIndex(null);
                          onNotify(`Removed ${removedName} just today.`, {
                            label: 'Undo',
                            onClick: () => {
                              setItems(prevItems);
                              setHasDraftEdits(true);
                            },
                          });
                        }}
                      >
                        Just today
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
                          setConfirmRemove(false);
                          setIndex(null);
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
                        Update plan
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
