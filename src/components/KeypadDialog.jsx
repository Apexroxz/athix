import { X } from '@phosphor-icons/react';
import { getNextUnfinishedSetIndex, triggerHaptic } from '../lib/gymUtilities.js';
import { convertWeightToKg } from '../lib/modalities.js';
import { scheduleUnfinishedWorkoutReminder } from '../lib/notifications.js';

export default function KeypadDialog({
  dialogRef,
  target,
  setTarget,
  weightUnit,
  items,
  updateItem,
  formatSetsToRaw,
  startRestTimer,
  restPresetSec,
  editingSession,
  freestyleMode,
  selectedDayTitle,
  onNotify,
}) {
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="keypad-title"
      onCancel={(e) => {
        e.preventDefault();
        setTarget(null);
      }}
    >
      {target && (
        <div>
          <div className="dialog-header">
            <h2 id="keypad-title" className="sheet-title" style={{ fontSize: '1.25rem' }}>
              Set #{target.setIdx + 1}
            </h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTarget(null)} aria-label="Close keypad">
              <X size={16} aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>
          <div className="grid-2" style={{ gap: '0.75rem', marginBlockEnd: '0.85rem' }}>
            {(!target.isBodyweight || target.isAddedWeight || target.isAssisted) && (
              <div>
                <label htmlFor="keypad-weight" className="field-label">
                  {target.isAssisted
                    ? `Assisted (${weightUnit})`
                    : target.isAddedWeight
                      ? `Added weight (${weightUnit})`
                      : `Weight (${weightUnit})`}
                </label>
                <input
                  id="keypad-weight"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min="0"
                  value={target.weightDisplay}
                  onChange={(e) => setTarget((p) => ({ ...p, weightDisplay: e.target.value }))}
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
                value={target.reps}
                onChange={(e) => setTarget((p) => ({ ...p, reps: e.target.value }))}
                style={{ fontSize: '1.5rem', fontFamily: 'var(--font-display)', fontWeight: 700 }}
              />
            </div>
          </div>
          {target.isBodyweight && (
            <div style={{ display: 'flex', gap: '0.6rem', marginBlockEnd: '0.6rem' }}>
              <button
                type="button"
                className={target.isAddedWeight && !target.isAssisted ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setTarget((p) => ({ ...p, isAssisted: false, isAddedWeight: true }))}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                +Weight
              </button>
              <button
                type="button"
                className={target.isAssisted ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setTarget((p) => ({ ...p, isAssisted: true, isAddedWeight: true }))}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                Assisted (−)
              </button>
              <button
                type="button"
                className={!target.isAddedWeight && !target.isAssisted ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setTarget((p) => ({ ...p, isAddedWeight: false, isAssisted: false }))}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                Bodyweight
              </button>
            </div>
          )}
          <div style={{ display: 'grid', gap: '0.6rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const { idx: tIdx, setIdx: tSetIdx, weightDisplay, reps, isBodyweight, isAddedWeight, isAssisted } = target;
                const weightKg = convertWeightToKg(
                  isBodyweight
                    ? isAssisted
                      ? -Math.abs(Number(weightDisplay) || 0)
                      : isAddedWeight
                        ? Math.abs(Number(weightDisplay) || 0)
                        : 0
                      : Number(weightDisplay) || 0,
                  weightUnit
                );
                const r = Math.max(0, Math.round(Number(reps) || 0));
                const targetItem = items[tIdx];
                if (targetItem) {
                  triggerHaptic('setDone');
                  const nextSets = (targetItem.sets || []).map((st, k) => {
                    if (k === tSetIdx) return { ...st, weightKg: weightKg, reps: r, done: true, edited: true };
                    if (k > tSetIdx && !st.done && !st.edited && (st.weightKg || 0) === 0) {
                      return { ...st, weightKg: weightKg, reps: r };
                    }
                    return st;
                  });
                  updateItem(tIdx, {
                    sets: nextSets,
                    rawQuickInput: formatSetsToRaw(nextSets, isBodyweight),
                    touched: true,
                    ...(isBodyweight ? { isAddedWeight: Boolean(isAddedWeight), isAssisted: Boolean(isAssisted) } : {}),
                  });
                  const nextUndone = getNextUnfinishedSetIndex(nextSets, tSetIdx);
                  const nextExName = nextUndone >= 0 ? targetItem.name : items[tIdx + 1]?.name || targetItem.name;
                  const nextSetNum = nextUndone >= 0 ? nextUndone + 1 : 1;
                  startRestTimer(restPresetSec, { exerciseName: nextExName, setNumber: nextSetNum });
                  if (!editingSession) {
                    scheduleUnfinishedWorkoutReminder(freestyleMode ? 'Quick Workout' : selectedDayTitle || 'Workout');
                  }
                }
                setTarget(null);
              }}
            >
              Done set
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const { idx: tIdx, setIdx: tSetIdx, weightDisplay, reps, isBodyweight, isAddedWeight, isAssisted } = target;
                const weightKg = convertWeightToKg(
                  isBodyweight
                    ? isAssisted
                      ? -Math.abs(Number(weightDisplay) || 0)
                      : isAddedWeight
                        ? Math.abs(Number(weightDisplay) || 0)
                        : 0
                      : Number(weightDisplay) || 0,
                  weightUnit
                );
                const r = Math.max(0, Math.round(Number(reps) || 0));
                const targetItem = items[tIdx];
                if (targetItem) {
                  const nextSets = (targetItem.sets || []).map((st, k) =>
                    k >= tSetIdx ? { ...st, weightKg: weightKg, reps: r, edited: true } : st
                  );
                  updateItem(tIdx, {
                    sets: nextSets,
                    rawQuickInput: formatSetsToRaw(nextSets, isBodyweight),
                    touched: true,
                    ...(isBodyweight ? { isAddedWeight: Boolean(isAddedWeight), isAssisted: Boolean(isAssisted) } : {}),
                  });
                  onNotify('Applied to remaining sets.');
                }
                setTarget(null);
              }}
            >
              Apply to remaining sets
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
