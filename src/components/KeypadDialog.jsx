import { X } from '@phosphor-icons/react';
import { getNextUnfinishedSetIndex, triggerHaptic } from '../lib/gymUtilities.js';
import { convertWeightToKg } from '../lib/modalities.js';
import { scheduleUnfinishedWorkoutReminder } from '../lib/notifications.js';
import { SET_TYPES } from '../lib/sportsScience.js';

function getEffortScale() {
  try {
    return localStorage.getItem('athix_effort_scale') === 'rpe' ? 'rpe' : 'rir';
  } catch {
    return 'rir';
  }
}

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
  hasCustomRestPreset = false,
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
            <h2 id="keypad-title" className="sheet-title">
              Set {target.setIdx + 1}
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
                    ? `Help (${weightUnit})`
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
                {target.isTimedHold ? 'Hold (seconds)' : 'Reps'}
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
                Add weight
              </button>
              <button
                type="button"
                className={target.isAssisted ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setTarget((p) => ({ ...p, isAssisted: true, isAddedWeight: true }))}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                With help
              </button>
              <button
                type="button"
                className={!target.isAddedWeight && !target.isAssisted ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                onClick={() => setTarget((p) => ({ ...p, isAddedWeight: false, isAssisted: false }))}
                style={{ flex: 1, justifyContent: 'center' }}
              >
                Body weight
              </button>
            </div>
          )}
          <details
            open={Boolean(
              (target.setType && target.setType !== 'straight') ||
              target.rir != null ||
              target.rpe != null ||
              target.holdSec > 0 ||
              target.tempo ||
              target.progressionTier ||
              (Array.isArray(target.subSets) && target.subSets.length > 0)
            )}
            style={{ marginBlockEnd: '0.75rem' }}
          >
            <summary
              className="small muted"
              style={{ cursor: 'pointer', fontWeight: 600, paddingBlock: '0.35rem', userSelect: 'none' }}
            >
              More: effort, set type, tempo
            </summary>
          <div style={{ display: 'grid', gap: '0.5rem', marginBlockStart: '0.45rem' }}>
            <div>
              <div className="field-label" style={{ marginBlockEnd: '0.25rem' }}>
                {getEffortScale() === 'rpe' ? 'How hard, 6 to 10' : 'Reps you had left'}
              </div>
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {(getEffortScale() === 'rpe' ? [6, 7, 8, 9, 10] : [0, 1, 2, 3, 4]).map((val) => {
                  const active =
                    getEffortScale() === 'rpe'
                      ? Number(target.rpe) === val
                      : Number(target.rir) === val && target.rir !== null && target.rir !== undefined && target.rir !== '';
                  return (
                    <button
                      key={val}
                      type="button"
                      className={`seg-btn ${active ? 'active' : ''}`}
                      style={{ minWidth: '40px', minHeight: '48px', fontSize: '0.85rem' }}
                      aria-pressed={active}
                      onClick={() =>
                        setTarget((p) =>
                          getEffortScale() === 'rpe'
                            ? { ...p, rpe: active ? null : val }
                            : { ...p, rir: active ? null : val }
                        )
                      }
                    >
                      {getEffortScale() === 'rpe' ? val : `${val}`}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="field-label" style={{ marginBlockEnd: '0.25rem' }}>Set type</div>
              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                {SET_TYPES.map((st) => {
                  const currType = target.setType || 'straight';
                  return (
                    <button
                      key={st.id}
                      type="button"
                      className={`seg-btn ${currType === st.id ? 'active' : ''}`}
                      style={{ minHeight: '48px', padding: '0 0.55rem', fontSize: '0.78rem' }}
                      aria-pressed={currType === st.id}
                      onClick={() => setTarget((p) => ({ ...p, setType: st.id }))}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {(target.setType === 'drop' || target.setType === 'myorep') && (
              <div style={{ display: 'grid', gap: '0.35rem', padding: '0.55rem', borderRadius: '12px', background: 'var(--surface-subtle)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="small" style={{ fontWeight: 600 }}>
                    {target.setType === 'drop' ? 'Drops' : 'Mini-sets'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ minHeight: '48px', padding: '0.15rem 0.55rem', fontSize: '0.78rem' }}
                    onClick={() =>
                      setTarget((p) => ({
                        ...p,
                        subSets: [...(p.subSets || []), { weightDisplay: '', reps: '' }],
                      }))
                    }
                  >
                    + Add {target.setType === 'drop' ? 'drop' : 'mini-set'}
                  </button>
                </div>
                {(target.subSets || []).map((sub, si) => (
                  <div key={si} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <input
                      type="number"
                      inputMode="decimal"
                      placeholder={weightUnit}
                      aria-label={`Sub-set ${si + 1} weight`}
                      value={sub.weightDisplay ?? ''}
                      onChange={(e) =>
                        setTarget((p) => ({
                          ...p,
                          subSets: (p.subSets || []).map((x, j) => (j === si ? { ...x, weightDisplay: e.target.value } : x)),
                        }))
                      }
                      style={{ flex: 1, minHeight: '48px' }}
                    />
                    <span className="small muted">×</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      placeholder="reps"
                      aria-label={`Sub-set ${si + 1} reps`}
                      value={sub.reps ?? ''}
                      onChange={(e) =>
                        setTarget((p) => ({
                          ...p,
                          subSets: (p.subSets || []).map((x, j) => (j === si ? { ...x, reps: e.target.value } : x)),
                        }))
                      }
                      style={{ flex: 1, minHeight: '48px' }}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Remove sub-set ${si + 1}`}
                      style={{ minHeight: '48px', minWidth: '38px', padding: 0 }}
                      onClick={() =>
                        setTarget((p) => ({
                          ...p,
                          subSets: (p.subSets || []).filter((_, j) => j !== si),
                        }))
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid-2" style={{ gap: '0.5rem' }}>
              <div>
                <label htmlFor="keypad-hold" className="field-label">Pause (seconds)</label>
                <input
                  id="keypad-hold"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  placeholder="—"
                  value={target.holdSec ?? ''}
                  onChange={(e) => setTarget((p) => ({ ...p, holdSec: e.target.value ? Number(e.target.value) : null }))}
                />
              </div>
              <div>
                <label htmlFor="keypad-tempo" className="field-label">Tempo</label>
                <input
                  id="keypad-tempo"
                  type="text"
                  placeholder="e.g. 30X0"
                  value={target.tempo ?? ''}
                  onChange={(e) => setTarget((p) => ({ ...p, tempo: e.target.value }))}
                />
              </div>
            </div>
            {(target.isBodyweight || target.holdSec) && (
              <div>
                <div className="field-label">Skill level</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                  {['Tuck', 'Adv Tuck', 'Straddle', 'Full'].map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      className={`seg-btn ${target.progressionTier === tier ? 'active' : ''}`}
                      aria-pressed={target.progressionTier === tier}
                      style={{ padding: '0.3rem 0.6rem', minBlockSize: '48px', fontSize: '0.8rem' }}
                      onClick={() =>
                        setTarget((p) => ({
                          ...p,
                          progressionTier: p.progressionTier === tier ? '' : tier,
                        }))
                      }
                    >
                      {tier}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          </details>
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
                const targetItem = items[tIdx];
                const r = Math.max(0, Math.round(Number(reps) || 0));
                const holdPatch = target.isTimedHold ? { holdSec: r } : target.holdSec ? { holdSec: target.holdSec } : {};
                if (targetItem) {
                  triggerHaptic('setDone');
                  const nextSets = (targetItem.sets || []).map((st, k) => {
                    if (k === tSetIdx) {
                      return {
                        ...st,
                        weightKg: weightKg,
                        reps: r,
                        done: true,
                        edited: true,
                        ...(target.rir !== undefined ? { rir: target.rir } : {}),
                        ...(target.rpe !== undefined ? { rpe: target.rpe } : {}),
                        ...(target.setType ? { setType: target.setType, isWarmup: target.setType === 'warmup' } : {}),
                        ...holdPatch,
                        ...(target.tempo?.trim() ? { tempo: target.tempo.trim() } : {}),
                        ...(target.progressionTier ? { progressionTier: target.progressionTier } : {}),
                        ...(Array.isArray(target.subSets)
                          ? {
                              subSets: target.subSets
                                .filter((sub) => Number(sub.reps) > 0)
                                .map((sub) => ({
                                  weightKg: convertWeightToKg(Number(sub.weightDisplay) || 0, weightUnit),
                                  reps: Math.max(0, Math.round(Number(sub.reps) || 0)),
                                })),
                            }
                          : {}),
                      };
                    }
                    if (k > tSetIdx && !isBodyweight && !st.done && !st.edited && !(st.weightKg > 0) && weightKg > 0) {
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
                  startRestTimer(
                    hasCustomRestPreset ? restPresetSec : (target.suggestedRestSec || restPresetSec),
                    { exerciseName: nextExName, setNumber: nextSetNum }
                  );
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
                const targetItem = items[tIdx];
                const r = Math.max(0, Math.round(Number(reps) || 0));
                const holdPatch = target.isTimedHold ? { holdSec: r } : target.holdSec ? { holdSec: target.holdSec } : {};
                if (targetItem) {
                  const nextSets = (targetItem.sets || []).map((st, k) =>
                    k === tSetIdx || (k > tSetIdx && !st.done && !st.isWarmup) ? { ...st, weightKg: weightKg, reps: r, edited: true, ...holdPatch } : st
                  );
                  updateItem(tIdx, {
                    sets: nextSets,
                    rawQuickInput: formatSetsToRaw(nextSets, isBodyweight),
                    touched: true,
                    ...(isBodyweight ? { isAddedWeight: Boolean(isAddedWeight), isAssisted: Boolean(isAssisted) } : {}),
                  });
                  onNotify('Used for this and the sets after it.');
                }
                setTarget(null);
              }}
            >
              Use for the sets after this too
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
