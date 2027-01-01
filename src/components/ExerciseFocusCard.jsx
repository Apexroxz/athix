import { useRef } from 'react';
import { getNextUnfinishedSetIndex, triggerHaptic } from '../lib/gymUtilities.js';
import { getExerciseMeta, getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertWeightFromKg, convertWeightToKg, formatSecondsToTime } from '../lib/modalities.js';
import { scheduleUnfinishedWorkoutReminder } from '../lib/notifications.js';
import { findLastDoneSetTimestamp, isItemCompleted, stampSetDoneState } from '../lib/sessionModel.js';
import { computeRestSuggestionSec } from '../lib/sportsScience.js';
import Stepper from './Stepper.jsx';

const COMPOUND_RE = /\b(squat|deadlift|bench|press|row|pull-?ups?|chin-?ups?|dips?|rdl)\b/i;
const SET_TYPE_LABELS = { drop: 'Drop set', warmup: 'Warm-up', myorep: 'Myo-reps' };

/** The next exercise still to do after `from`, wrapping round to ones left behind. -1 when none. */
export function findNextOpenExercise(items, from, fallbackModality) {
  for (let k = 1; k < items.length; k += 1) {
    const idx = (from + k) % items.length;
    if (!isItemCompleted(items[idx], fallbackModality)) return idx;
  }
  return -1;
}

export default function ExerciseFocusCard({
  activeItem,
  focusedIndex,
  items,
  displayModality,
  activeSetIndex,
  setActiveSetIndex,
  setFocusedIndex,
  updateItem,
  formatSetsToRaw,
  startRestTimer,
  setKeypadTarget,
  setActionSheetIndex,
  weightUnit,
  weightStep,
  restPresetSec,
  hasCustomRestPreset = false,
  editingSession,
  freestyleMode,
  selectedDayTitle,
  finishWorkout,
  onNotify,
}) {
  const swipeStartRef = useRef(null);
  const setsArr = activeItem.sets || [];
  const safeSetIdx = Math.min(activeSetIndex, Math.max(0, setsArr.length - 1));
  const currSet = setsArr[safeSetIdx] || { weightKg: 0, reps: 8, done: false };
  const isBw = Boolean(activeItem.isBodyweight);
  const isHold = Boolean(activeItem.isTimedHold);
  const dispWeight = convertWeightFromKg(currSet.weightKg || 0, weightUnit);
  const loadMode = dispWeight > 0 ? 'add' : dispWeight < 0 ? 'assist' : activeItem.isAssisted ? 'assist' : activeItem.isAddedWeight ? 'add' : 'bw';
  const shortName = getShortExerciseName(activeItem.name);

  const allSetsDone = setsArr.length > 0 && setsArr.every((s) => s.done);
  const nextOpenIdx = findNextOpenExercise(items, focusedIndex, displayModality);
  const isFinishAction = allSetsDone && nextOpenIdx === -1;
  const isNextAction = allSetsDone && nextOpenIdx !== -1;
  const isLeaveDoneSet = !allSetsDone && currSet.done;
  const mainLabel = isFinishAction
    ? editingSession ? 'Save changes' : 'Finish workout'
    : isNextAction
    ? `Next: ${getShortExerciseName(items[nextOpenIdx].name)}`
    : isLeaveDoneSet
    ? 'Next set'
    : 'Done set';

  const prev = activeItem.prevMatch;
  const lastSet = prev?.sets?.[safeSetIdx] || prev?.sets?.[0];
  const loadText = (kg, reps) => {
    const w = convertWeightFromKg(kg || 0, weightUnit);
    const amount = isHold ? formatSecondsToTime(reps) : `${reps}`;
    if (!isBw) return `${w} ${weightUnit} × ${amount}`;
    if (w > 0) return `+${w} ${weightUnit} × ${amount}`;
    if (w < 0) return `${Math.abs(w)} ${weightUnit} help × ${amount}`;
    return isHold ? amount : `${amount} reps`;
  };
  const lastHint = lastSet ? `Last time ${loadText(lastSet.weightKg, lastSet.holdSec > 0 && isHold ? lastSet.holdSec : lastSet.reps)}` : 'First time';

  const saveSets = (nextSets, extra = {}) =>
    updateItem(focusedIndex, { sets: nextSets, rawQuickInput: formatSetsToRaw(nextSets, isBw), touched: true, ...extra });
  const patchSet = (patch, extra) =>
    saveSets(setsArr.map((s, si) => (si === safeSetIdx ? { ...s, ...patch, edited: true } : s)), extra);

  const adjustWeight = (delta) => {
    // Bodyweight moves run through zero: below it is help from a band or machine, above it is added weight.
    const nextDisp = Number((dispWeight + delta).toFixed(1));
    const disp = isBw ? nextDisp : Math.max(0, nextDisp);
    patchSet(
      { weightKg: convertWeightToKg(disp, weightUnit) },
      isBw ? { isAddedWeight: disp !== 0, isAssisted: disp < 0 } : undefined
    );
  };
  const setLoadMode = (mode) => {
    const size = Math.abs(dispWeight) || weightStep * (mode === 'assist' ? 4 : 1);
    const kg = mode === 'bw' ? 0 : convertWeightToKg(mode === 'assist' ? -size : size, weightUnit);
    saveSets(
      setsArr.map((s) => (s.done ? s : { ...s, weightKg: kg, edited: true })),
      { isAddedWeight: mode !== 'bw', isAssisted: mode === 'assist' }
    );
  };
  const adjustReps = (delta) => {
    const reps = Math.max(0, (Number(currSet.reps) || 0) + delta);
    patchSet({ reps, ...(isHold && currSet.holdSec ? { holdSec: reps } : {}) });
  };

  const suggestedRestSec = computeRestSuggestionSec({
    modality: activeItem.itemModality || 'weightlifting',
    targetReps: currSet.reps ?? activeItem.targetReps,
    isCompound: COMPOUND_RE.test(String(activeItem.name || '')),
  });
  const restSec = Number(activeItem.restSec) > 0
    ? Number(activeItem.restSec)
    : hasCustomRestPreset ? restPresetSec : suggestedRestSec || restPresetSec;

  const openKeypad = () =>
    setKeypadTarget({
      idx: focusedIndex,
      setIdx: safeSetIdx,
      weightDisplay: String(Math.abs(dispWeight)),
      reps: String(currSet.reps ?? 0),
      isBodyweight: isBw,
      isTimedHold: isHold,
      isAddedWeight: isBw && loadMode !== 'bw',
      isAssisted: isBw && loadMode === 'assist',
      rir: currSet.rir ?? null,
      rpe: currSet.rpe ?? null,
      setType: currSet.setType || (currSet.isWarmup ? 'warmup' : 'straight'),
      holdSec: isHold ? null : currSet.holdSec ?? null,
      tempo: currSet.tempo ?? '',
      progressionTier: currSet.progressionTier ?? '',
      subSets: (Array.isArray(currSet.subSets) ? currSet.subSets : []).map((sub) => ({
        weightDisplay: String(convertWeightFromKg(sub.weightKg || 0, weightUnit)),
        reps: String(sub.reps ?? ''),
      })),
      suggestedRestSec: restSec,
    });

  // Offered only after the person changes a set and later sets differ. Nothing is filled in silently.
  const laterOpen = setsArr.filter((s, si) => si > safeSetIdx && !s.done && !s.isWarmup);
  const canFill =
    !currSet.isWarmup && currSet.edited &&
    laterOpen.some((s) => (s.weightKg || 0) !== (currSet.weightKg || 0) || Number(s.reps) !== Number(currSet.reps));
  const fillLater = () => {
    const before = setsArr;
    const idx = focusedIndex;
    saveSets(
      setsArr.map((s, si) =>
        si > safeSetIdx && !s.done && !s.isWarmup ? { ...s, weightKg: currSet.weightKg, reps: currSet.reps, edited: true } : s
      )
    );
    onNotify?.(`${laterOpen.length === 1 ? 'Last set' : `Next ${laterOpen.length} sets`} changed to ${loadText(currSet.weightKg, currSet.reps)}.`, {
      label: 'Undo',
      onClick: () => updateItem(idx, { sets: before, rawQuickInput: formatSetsToRaw(before, isBw) }),
    });
  };

  const goTo = (idx) => {
    triggerHaptic('setDone');
    setFocusedIndex(idx);
  };

  const onMainAction = () => {
    if (isFinishAction) {
      finishWorkout?.();
      return;
    }
    if (isNextAction) {
      goTo(nextOpenIdx);
      return;
    }
    if (isLeaveDoneSet) {
      setActiveSetIndex(Math.max(0, getNextUnfinishedSetIndex(setsArr, safeSetIdx)));
      return;
    }
    triggerHaptic('setDone');
    const prevCompletedAt = findLastDoneSetTimestamp(items, focusedIndex, safeSetIdx);
    const nextSets = setsArr.map((s, si) => {
      if (si === safeSetIdx) return stampSetDoneState(s, true, { now: Date.now(), prevCompletedAt });
      // A first-time lift has no weight yet, so blank sets start from the one just done.
      const blank = si > safeSetIdx && !isBw && !s.done && !s.edited && !(s.weightKg > 0);
      return blank && currSet.weightKg > 0 ? { ...s, weightKg: currSet.weightKg, reps: currSet.reps || s.reps } : s;
    });
    saveSets(nextSets);

    const nextSetIdx = getNextUnfinishedSetIndex(nextSets, safeSetIdx);
    let targetIdx = focusedIndex;
    if (activeItem.supersetGroup) {
      for (let k = 1; k < items.length; k += 1) {
        const idx = (focusedIndex + k) % items.length;
        const cand = items[idx];
        if (cand.supersetGroup === activeItem.supersetGroup && !isItemCompleted(cand, displayModality)) {
          targetIdx = idx;
          break;
        }
      }
    }
    if (targetIdx === focusedIndex && nextSetIdx < 0 && nextOpenIdx !== -1) targetIdx = nextOpenIdx;

    const workoutOver = targetIdx === focusedIndex && nextSetIdx < 0;
    if (!editingSession) {
      if (workoutOver) {
        startRestTimer(0);
      } else {
        const setNumber = targetIdx === focusedIndex
          ? nextSetIdx + 1
          : Math.max(1, (items[targetIdx].sets || []).findIndex((s) => !s.done) + 1);
        startRestTimer(restSec, { exerciseName: items[targetIdx].name, setNumber });
      }
      scheduleUnfinishedWorkoutReminder(freestyleMode ? 'Quick Workout' : selectedDayTitle || 'Workout');
    }
    if (targetIdx !== focusedIndex) setFocusedIndex(targetIdx);
    else if (nextSetIdx >= 0) setActiveSetIndex(nextSetIdx);
  };

  const removeSet = () => {
    if (setsArr.length === 0) return;
    const before = setsArr;
    const idx = focusedIndex;
    const nextSets = setsArr.filter((_, si) => si !== safeSetIdx);
    saveSets(nextSets);
    setActiveSetIndex(Math.max(0, Math.min(safeSetIdx, nextSets.length - 1)));
    onNotify?.(`Removed set ${safeSetIdx + 1}.`, {
      label: 'Undo',
      onClick: () => updateItem(idx, { sets: before, rawQuickInput: formatSetsToRaw(before, isBw) }),
    });
  };

  const details = [
    currSet.isFailure ? 'To failure' : null,
    currSet.setType && currSet.setType !== 'straight'
      ? SET_TYPE_LABELS[currSet.setType] || currSet.setType.charAt(0).toUpperCase() + currSet.setType.slice(1)
      : currSet.isWarmup ? 'Warm-up' : null,
    currSet.rir != null && currSet.rir !== '' ? `${currSet.rir} reps left` : null,
    currSet.rpe != null && currSet.rpe !== '' ? `Effort ${currSet.rpe} of 10` : null,
    currSet.progressionTier || null,
    currSet.holdSec > 0 && !isHold ? `${currSet.holdSec}s hold` : null,
    currSet.tempo ? `Tempo ${currSet.tempo}` : null,
    currSet.subSets?.length > 0
      ? `then ${currSet.subSets.map((sub) => `${convertWeightFromKg(sub.weightKg || 0, weightUnit)}×${sub.reps}`).join(', ')}`
      : null,
  ].filter(Boolean);
  const perSide = getExerciseMeta(activeItem.name)?.unilateral
    ? 'per side'
    : !isBw && /\b(db|dumbbells?)\b/i.test(activeItem.name || '') ? 'per hand' : null;

  return (
    <div
      className="focus-card"
      onTouchStart={(e) => {
        const t = e.touches?.[0];
        swipeStartRef.current = t && items.length > 1 ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchEnd={(e) => {
        const start = swipeStartRef.current;
        swipeStartRef.current = null;
        const t = e.changedTouches?.[0];
        if (!start || !t) return;
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        const next = focusedIndex + (dx < 0 ? 1 : -1);
        if (next >= 0 && next < items.length) goTo(next);
      }}
    >
      <div>
        <div className="focus-head">
          <h3 className="focus-name">{shortName}</h3>
          <button
            type="button"
            className="btn btn-sm focus-options"
            aria-label={`Exercise options for ${shortName}`}
            onClick={() => setActionSheetIndex(focusedIndex)}
          >
            Options
          </button>
        </div>
        <p className="focus-sub">
          {activeItem.skipped
            ? 'Skipped'
            : [
                `Set ${safeSetIdx + 1} of ${setsArr.length}`,
                lastHint,
                perSide,
                activeItem.supersetGroup ? `Superset ${activeItem.supersetGroup}` : null,
                activeItem.targetPercent != null ? `Target ${activeItem.targetPercent}%` : null,
                activeItem.targetRepScheme?.length > 0 ? `Plan ${activeItem.targetRepScheme.join('/')}` : null,
              ].filter(Boolean).join(' · ')}
        </p>
        {!activeItem.skipped && details.length > 0 && <p className="focus-sub focus-details">{details.join(' · ')}</p>}
      </div>

      {activeItem.skipped ? (
        <>
          <button type="button" className="btn" onClick={() => updateItem(focusedIndex, { skipped: false })}>
            Do it after all
          </button>
          {nextOpenIdx !== -1 && (
            <button type="button" className="btn btn-primary btn-main" onClick={() => goTo(nextOpenIdx)}>
              Next: {getShortExerciseName(items[nextOpenIdx].name)}
            </button>
          )}
        </>
      ) : (
        <>
          <div className="set-bars" role="group" aria-label="Sets">
            {setsArr.map((s, si) => (
              <button
                key={`${activeItem.id || focusedIndex}-set-${si}-${setsArr.length}`}
                type="button"
                className={`set-bar ${s.done ? 'is-done' : ''} ${si === safeSetIdx ? 'is-current' : ''}`}
                aria-label={`Set ${si + 1}, ${loadText(s.weightKg, s.reps)}${s.done ? ', done' : ''}`}
                aria-current={si === safeSetIdx ? 'step' : undefined}
                onClick={() => setActiveSetIndex(si)}
              >
                <span />
              </button>
            ))}
          </div>

          <Stepper
            label={
              !isBw
                ? `Weight, ${weightUnit}`
                : loadMode === 'add' ? `Added weight, ${weightUnit}` : loadMode === 'assist' ? `Help from band or machine, ${weightUnit}` : 'Your body weight'
            }
            unitHint="Tap number to type"
            value={isBw ? (dispWeight === 0 ? 'BW' : dispWeight > 0 ? `+${dispWeight}` : `−${Math.abs(dispWeight)}`) : dispWeight}
            minusLabel="Decrease weight"
            plusLabel="Increase weight"
            tapLabel={`Type weight, now ${dispWeight} ${weightUnit}`}
            onMinus={() => adjustWeight(-weightStep)}
            onPlus={() => adjustWeight(weightStep)}
            onTap={openKeypad}
          >
            {isBw && (
              <div className="seg-row" role="group" aria-label="Body weight, added weight or help">
                {[
                  { id: 'assist', label: 'With help' },
                  { id: 'bw', label: 'Body weight' },
                  { id: 'add', label: 'Add weight' },
                ].map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    className={`seg-btn ${loadMode === mode.id ? 'active' : ''}`}
                    aria-pressed={loadMode === mode.id}
                    onClick={() => setLoadMode(mode.id)}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            )}
          </Stepper>

          <Stepper
            label={isHold ? 'Hold, seconds' : 'Reps'}
            value={isHold ? `${currSet.reps || 0}s` : currSet.reps || 0}
            minusLabel={isHold ? 'Decrease hold' : 'Decrease reps'}
            plusLabel={isHold ? 'Increase hold' : 'Increase reps'}
            tapLabel={`Type ${isHold ? 'seconds' : 'reps'}, now ${currSet.reps || 0}`}
            onMinus={() => adjustReps(isHold ? -5 : -1)}
            onPlus={() => adjustReps(isHold ? 5 : 1)}
            onTap={openKeypad}
          />

          {canFill ? (
            <button type="button" className="text-link fill-link" onClick={fillLater}>
              Use {loadText(currSet.weightKg, currSet.reps)} for {laterOpen.length === 1 ? 'the last set' : `the next ${laterOpen.length} sets`} too
            </button>
          ) : currSet.done ? (
            <button
              type="button"
              className="text-link fill-link"
              onClick={() => saveSets(setsArr.map((s, si) => (si === safeSetIdx ? stampSetDoneState(s, false) : s)))}
            >
              Set {safeSetIdx + 1} is done. Mark as not done
            </button>
          ) : null}

          <button type="button" className="btn btn-primary btn-main" onClick={onMainAction}>
            {mainLabel}
          </button>

          <div className="btn-grid-2">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const last = setsArr[setsArr.length - 1] || { weightKg: 0, reps: 8 };
                const nextSets = [...setsArr, { weightKg: last.weightKg || 0, reps: last.reps || 8, done: false, isWarmup: false }];
                saveSets(nextSets);
                setActiveSetIndex(Math.max(0, getNextUnfinishedSetIndex(nextSets)));
              }}
            >
              Add set
            </button>
            <button type="button" className="btn" disabled={setsArr.length === 0} onClick={removeSet}>
              Remove set
            </button>
          </div>
        </>
      )}
    </div>
  );
}
