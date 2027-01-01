import { useRef, useState } from 'react';
import { getNextUnfinishedSetIndex, triggerHaptic } from '../lib/gymUtilities.js';
import { getExerciseMeta, getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertWeightFromKg, convertWeightToKg, formatSecondsToTime } from '../lib/modalities.js';
import { scheduleUnfinishedWorkoutReminder } from '../lib/notifications.js';
import { computeRestSuggestionSec } from '../lib/sportsScience.js';

export default function ExerciseFocusCard({
  activeItem,
  focusedIndex,
  items,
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
  completedCount,
  editingSession,
  freestyleMode,
  selectedDayTitle,
  finishWorkout,
  onNotify,
}) {
  const setsArr = activeItem.sets || [];
  const safeSetIdx = Math.min(activeSetIndex, Math.max(0, setsArr.length - 1));
  const currSet = setsArr[safeSetIdx] || { weightKg: 0, reps: 8, done: false };
  const dispWeight = convertWeightFromKg(currSet.weightKg || 0, weightUnit);
  const allSetsDone = setsArr.length > 0 && setsArr.every((s) => s.done);
  const otherExercisesDone = items.every((it, idx) => idx === focusedIndex || it.skipped || (Array.isArray(it.sets) && it.sets.length > 0 && it.sets.every((s) => s.done)) || it.completed);
  const isFinishAction = allSetsDone && otherExercisesDone;
  const isNextAction = allSetsDone && !isFinishAction;
  const nextExItem = isNextAction && focusedIndex + 1 < items.length ? items[focusedIndex + 1] : null;
  const nextBtnLabel = isFinishAction
    ? 'Finish workout'
    : isNextAction
    ? `Next → ${getShortExerciseName(nextExItem?.name || '') || 'exercise'}`
    : 'Done set';
  const swipeStartRef = useRef(null);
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
    <div
      style={{ display: 'grid', gap: '0.5rem', marginBlockEnd: '0.75rem' }}
      onTouchStart={(e) => {
        if (items.length <= 1) return;
        const t = e.touches?.[0];
        if (!t) return;
        swipeStartRef.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const start = swipeStartRef.current;
        swipeStartRef.current = null;
        if (!start || items.length <= 1) return;
        const t = e.changedTouches?.[0];
        if (!t) return;
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        if (Math.abs(dx) < 58 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
        if (dx < 0 && focusedIndex < items.length - 1) {
          triggerHaptic('setDone');
          setFocusedIndex(focusedIndex + 1);
          setActiveSetIndex(0);
        } else if (dx > 0 && focusedIndex > 0) {
          triggerHaptic('setDone');
          setFocusedIndex(focusedIndex - 1);
          setActiveSetIndex(0);
        }
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem', flexWrap: 'wrap' }}>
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
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', flexShrink: 0 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label={`Exercise options for ${getShortExerciseName(activeItem.name)}`}
              onClick={() => setActionSheetIndex(focusedIndex)}
            >
              Exercise options
            </button>
          </div>
        </div>
        <div className="muted" style={{ fontSize: '0.9rem', marginBlockStart: '0.15rem' }}>
          {activeItem.skipped ? (
            'Skipped'
          ) : (
            <>
              <button
                type="button"
                aria-label="Tap to change set type"
                title="Tap to cycle Normal / Warm-up / Drop / Failure"
                onClick={() => {
                  const cur = currSet.isFailure
                    ? 'failure'
                    : currSet.isWarmup || currSet.setType === 'warmup'
                    ? 'warmup'
                    : currSet.setType === 'drop'
                    ? 'drop'
                    : 'normal';
                  const order = ['normal', 'warmup', 'drop', 'failure'];
                  const next = order[(order.indexOf(cur) + 1) % order.length];
                  const nextSets = setsArr.map((s, si) => {
                    if (si !== safeSetIdx) return s;
                    if (next === 'warmup') return { ...s, setType: 'warmup', isWarmup: true, isFailure: false };
                    if (next === 'drop') return { ...s, setType: 'drop', isWarmup: false, isFailure: false };
                    if (next === 'failure') return { ...s, setType: 'straight', isWarmup: false, isFailure: true };
                    return { ...s, setType: 'straight', isWarmup: false, isFailure: false };
                  });
                  triggerHaptic('setDone');
                  updateItem(focusedIndex, { sets: nextSets, touched: true });
                  onNotify?.(`Set ${safeSetIdx + 1}: ${next === 'normal' ? 'working set' : next === 'warmup' ? 'warm-up' : next === 'drop' ? 'drop set' : 'failure'}.`);
                }}
                style={{
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  color: 'inherit',
                  font: 'inherit',
                  cursor: 'pointer',
                  textDecoration: 'underline dotted',
                  textUnderlineOffset: '3px',
                }}
              >
                Set {safeSetIdx + 1} of {setsArr.length}
              </button>
              {getExerciseMeta(activeItem.name)?.unilateral
                ? ' · per side'
                : !activeItem.isBodyweight && /\b(db|dumbbell|dumbbells)\b/i.test(activeItem.name || '')
                ? ' · per hand'
                : ''}
              {activeItem.targetPercent != null ? ` · @ ${activeItem.targetPercent}%` : ''}
              {Array.isArray(activeItem.targetRepScheme) && activeItem.targetRepScheme.length > 0 ? ` · ${activeItem.targetRepScheme.join('/')}` : ''}
              {` · ${lastHint}`}
            </>
          )}
        </div>
        {!activeItem.skipped && (currSet.isFailure || currSet.setType && currSet.setType !== 'straight' || currSet.rir != null || currSet.rpe != null || currSet.holdSec > 0 || currSet.tempo || currSet.progressionTier) && (
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginBlockStart: '0.25rem' }}>
            {currSet.isFailure && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>
                Failure
              </span>
            )}
            {currSet.setType && currSet.setType !== 'straight' && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>
                {currSet.setType === 'drop' ? 'Drop set' : currSet.setType === 'warmup' ? 'Warm-up' : currSet.setType.charAt(0).toUpperCase() + currSet.setType.slice(1)}
              </span>
            )}
            {currSet.rir != null && currSet.rir !== '' && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>RIR {currSet.rir}</span>
            )}
            {currSet.rpe != null && currSet.rpe !== '' && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>RPE {currSet.rpe}</span>
            )}
            {currSet.progressionTier && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>{currSet.progressionTier}</span>
            )}
            {currSet.holdSec > 0 && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>{currSet.holdSec}s hold</span>
            )}
            {currSet.tempo && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>{currSet.tempo}</span>
            )}
            {Array.isArray(currSet.subSets) && currSet.subSets.length > 0 && (
              <span className="pill" style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem' }}>
                → {currSet.subSets.map((sub) => `${convertWeightFromKg(sub.weightKg || 0, weightUnit)}×${sub.reps}`).join(', ')}
              </span>
            )}
          </div>
        )}
      </div>

      {activeItem.skipped ? (
        <div className="bento-card" style={{ display: 'grid', gap: '0.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <span className="muted">Skipped for this session</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => updateItem(focusedIndex, { skipped: false, touched: true })}
            >
              Unskip
            </button>
          </div>
          {items.length > 1 && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ justifyContent: 'center', height: '48px' }}
              onClick={() => {
                const nextIdx = (focusedIndex + 1) % items.length;
                setFocusedIndex(nextIdx);
                setActiveSetIndex(0);
              }}
            >
              Next exercise
            </button>
          )}
        </div>
      ) : (
        <>

      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }} role="group" aria-label="Set progress">
        {setsArr.map((s, si) => {
          const isCurrent = si === safeSetIdx;
          const barColor = s.done ? '#157A4B' : isCurrent ? '#2F5BFF' : '#D8DDE9';
          return (
            <button
              key={`${activeItem.id || focusedIndex}-set-${si}-${setsArr.length}`}
              type="button"
              aria-label={`Select set ${si + 1}${s.done ? ' (done)' : isCurrent ? ' (current)' : ''}`}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => setActiveSetIndex(si)}
              style={{
                flex: 1,
                height: '48px',
                minBlockSize: '48px',
                padding: '10px 0',
                border: 0,
                background: 'transparent',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <span
                style={{
                  display: 'block',
                  width: '100%',
                  height: isCurrent ? '10px' : '8px',
                  borderRadius: '5px',
                  background: barColor,
                  boxShadow: isCurrent && s.done ? '0 0 0 2px var(--text)' : 'none',
                }}
              />
            </button>
          );
        })}
      </div>

      <div className="bento-card" style={{ padding: '0.65rem 0.9rem' }}>
        <div className="small muted" style={{ marginBlockEnd: '0.2rem' }}>
          {activeItem.isBodyweight
            ? activeItem.isAssisted
              ? `Assisted − ${weightUnit} (tap number to type)`
              : activeItem.isAddedWeight
              ? `Added weight, ${weightUnit} (tap number to type)`
              : 'Bodyweight (choose +Weight or Assisted below)'
            : activeItem.targetPercent != null
            ? `Weight, ${weightUnit} · Target ${activeItem.targetPercent}%`
            : `Weight, ${weightUnit} (tap number to type)`}
        </div>
        {activeItem.isBodyweight && (
          <div style={{ display: 'flex', gap: '0.3rem', marginBlockEnd: '0.35rem' }} role="group" aria-label="Bodyweight load mode">
            {[
              { id: 'bw', label: 'BW', isAddedWeight: false, isAssisted: false },
              { id: 'add', label: '+Weight', isAddedWeight: true, isAssisted: false },
              { id: 'assist', label: 'Assisted', isAddedWeight: true, isAssisted: true },
            ].map((mode) => {
              const active =
                mode.id === 'bw'
                  ? !activeItem.isAddedWeight && !activeItem.isAssisted
                  : mode.id === 'add'
                  ? Boolean(activeItem.isAddedWeight && !activeItem.isAssisted)
                  : Boolean(activeItem.isAssisted);
              return (
                <button
                  key={mode.id}
                  type="button"
                  className={`seg-btn ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  style={{ flex: 1, justifyContent: 'center', minBlockSize: '36px', fontSize: '0.78rem', padding: '0.2rem 0.45rem' }}
                  onClick={() =>
                    updateItem(focusedIndex, {
                      isAddedWeight: mode.isAddedWeight,
                      isAssisted: mode.isAssisted,
                    })
                  }
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        )}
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
            onClick={() =>
              setKeypadTarget({
                idx: focusedIndex,
                setIdx: safeSetIdx,
                weightDisplay: String(dispWeight),
                reps: String(currSet.reps ?? 0),
                isBodyweight: Boolean(activeItem.isBodyweight),
                isAddedWeight: Boolean(activeItem.isAddedWeight),
                isAssisted: Boolean(activeItem.isAssisted),
                rir: currSet.rir ?? null,
                rpe: currSet.rpe ?? null,
                setType: currSet.setType || (currSet.isWarmup ? 'warmup' : 'straight'),
                holdSec: currSet.holdSec ?? null,
                tempo: currSet.tempo ?? '',
                progressionTier: currSet.progressionTier ?? '',
                subSets: Array.isArray(currSet.subSets)
                  ? currSet.subSets.map((sub) => ({
                      weightDisplay: String(convertWeightFromKg(sub.weightKg || 0, weightUnit)),
                      reps: String(sub.reps ?? ''),
                    }))
                  : [],
                suggestedRestSec: computeRestSuggestionSec({
                  modality: activeItem.itemModality || 'weightlifting',
                  targetReps: currSet.reps ?? activeItem.targetReps,
                  isCompound: /\b(squat|deadlift|bench|press|row|pull-?ups?|chin-?ups?|dip|rdl)\b/i.test(String(activeItem.name || '')),
                }),
              })
            }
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
            {activeItem.isBodyweight && !activeItem.isAddedWeight && !activeItem.isAssisted
              ? 'BW'
              : activeItem.isAssisted && dispWeight < 0
              ? `−${Math.abs(dispWeight)}`
              : activeItem.isAddedWeight && dispWeight > 0
              ? `+${dispWeight}`
              : dispWeight}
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
            onClick={() =>
              setKeypadTarget({
                idx: focusedIndex,
                setIdx: safeSetIdx,
                weightDisplay: String(dispWeight),
                reps: String(currSet.reps ?? 0),
                isBodyweight: Boolean(activeItem.isBodyweight),
                rir: currSet.rir ?? null,
                rpe: currSet.rpe ?? null,
                setType: currSet.setType || (currSet.isWarmup ? 'warmup' : 'straight'),
                holdSec: currSet.holdSec ?? null,
                tempo: currSet.tempo ?? '',
                progressionTier: currSet.progressionTier ?? '',
                subSets: Array.isArray(currSet.subSets)
                  ? currSet.subSets.map((sub) => ({
                      weightDisplay: String(convertWeightFromKg(sub.weightKg || 0, weightUnit)),
                      reps: String(sub.reps ?? ''),
                    }))
                  : [],
                suggestedRestSec: computeRestSuggestionSec({
                  modality: activeItem.itemModality || 'weightlifting',
                  targetReps: currSet.reps ?? activeItem.targetReps,
                  isCompound: /\b(squat|deadlift|bench|press|row|pull-?ups?|chin-?ups?|dip|rdl)\b/i.test(String(activeItem.name || '')),
                }),
              })
            }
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

      {(() => {
        const isComp = /\b(squat|deadlift|bench|press|row|pull-?up|chin-?up|dip|rdl)\b/i.test(String(activeItem.name || ''));
        const suggSec = computeRestSuggestionSec({
          modality: activeItem.itemModality || 'weightlifting',
          targetReps: currSet.reps ?? activeItem.targetReps,
          isCompound: isComp,
        });
        if (!suggSec || suggSec === restPresetSec) return null;
        return (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ fontSize: '0.82rem', minHeight: '40px', padding: '0.25rem 0.65rem' }}
              onClick={() => startRestTimer(suggSec, { exerciseName: activeItem.name, setNumber: safeSetIdx + 1 })}
            >
              Suggested rest {formatSecondsToTime(suggSec)}
            </button>
          </div>
        );
      })()}

      <button
        type="button"
        className={`btn ${completedCount < items.length ? 'btn-primary' : ''}`}
        style={{ width: '100%', height: '54px', fontSize: '1.25rem', fontFamily: 'var(--font-display)', fontWeight: 700, justifyContent: 'center' }}
        onClick={() => {
          triggerHaptic('setDone');
          if (isFinishAction) {
            finishWorkout?.();
            return;
          }
          if (isNextAction) {
            setFocusedIndex(focusedIndex + 1);
            setActiveSetIndex(0);
            const nextIsComp = /\b(squat|deadlift|bench|press|row|pull-?ups?|chin-?ups?|dip|rdl)\b/i.test(String(activeItem.name || ''));
            const nextSugg = computeRestSuggestionSec({
              modality: activeItem.itemModality || 'weightlifting',
              targetReps: currSet.reps ?? activeItem.targetReps,
              isCompound: nextIsComp,
            });
            startRestTimer(hasCustomRestPreset ? restPresetSec : nextSugg || restPresetSec, { exerciseName: items[focusedIndex + 1]?.name || activeItem.name, setNumber: 1 });
            return;
          }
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
          // Superset auto-bounce: jump to partner exercise in the same superset group if it has an incomplete set.
          let supersetTargetIdx = -1;
          if (activeItem.supersetGroup && items.length > 1) {
            for (let k = 1; k < items.length; k += 1) {
              const candIdx = (focusedIndex + k) % items.length;
              const cand = items[candIdx];
              if (cand && !cand.skipped && cand.supersetGroup === activeItem.supersetGroup) {
                const hasOpenSet = (cand.sets || []).some((s) => !s.done);
                if (hasOpenSet) {
                  supersetTargetIdx = candIdx;
                  break;
                }
              }
            }
          }
          const nextExName = supersetTargetIdx >= 0
            ? items[supersetTargetIdx]?.name || activeItem.name
            : nextUndone >= 0
            ? activeItem.name
            : items[focusedIndex + 1]?.name || activeItem.name;
          const nextSetNum = supersetTargetIdx >= 0
            ? Math.max(1, (items[supersetTargetIdx]?.sets || []).findIndex((s) => !s.done) + 1)
            : nextUndone >= 0
            ? nextUndone + 1
            : 1;
          const isComp = /\b(squat|deadlift|bench|press|row|pull-?ups?|chin-?ups?|dip|rdl)\b/i.test(String(activeItem.name || ''));
          const suggSec = computeRestSuggestionSec({
            modality: activeItem.itemModality || 'weightlifting',
            targetReps: loggedSet.reps ?? activeItem.targetReps,
            isCompound: isComp,
          });
          const itemRestSec = Number(activeItem.restSec) > 0 ? Number(activeItem.restSec) : null;
          startRestTimer(itemRestSec ?? (hasCustomRestPreset ? restPresetSec : suggSec || restPresetSec), { exerciseName: nextExName, setNumber: nextSetNum });
          if (!editingSession) {
            scheduleUnfinishedWorkoutReminder(freestyleMode ? 'Quick Workout' : selectedDayTitle || 'Workout');
          }
          if (supersetTargetIdx >= 0) {
            const partnerSets = items[supersetTargetIdx]?.sets || [];
            const partnerOpen = partnerSets.findIndex((s) => !s.done);
            setFocusedIndex(supersetTargetIdx);
            setActiveSetIndex(partnerOpen >= 0 ? partnerOpen : 0);
          } else if (nextUndone >= 0) {
            setActiveSetIndex(nextUndone);
          } else if (focusedIndex + 1 < items.length) {
            setFocusedIndex(focusedIndex + 1);
            setActiveSetIndex(0);
          }
        }}
      >
        {nextBtnLabel}
      </button>

      <div style={{ display: 'flex', gap: '0.6rem' }}>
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
          disabled={setsArr.length === 0}
          style={{ flex: 1, justifyContent: 'center', background: 'var(--surface)' }}
          onClick={() => {
            if (setsArr.length === 0) return;
            const prevSets = setsArr.map((s) => ({ ...s }));
            const removedIdx = safeSetIdx;
            const removedNum = removedIdx + 1;
            const targetIdx = focusedIndex;
            const nextSets = setsArr.filter((_, si) => si !== removedIdx);
            updateItem(targetIdx, {
              sets: nextSets,
              rawQuickInput: formatSetsToRaw(nextSets, Boolean(activeItem.isBodyweight)),
              touched: true,
            });
            setActiveSetIndex(Math.max(0, Math.min(removedIdx, nextSets.length - 1)));
            onNotify?.(`Removed set ${removedNum}.`, {
              label: 'Undo',
              onClick: () => {
                updateItem(targetIdx, {
                  sets: prevSets,
                  rawQuickInput: formatSetsToRaw(prevSets, Boolean(activeItem.isBodyweight)),
                  touched: true,
                });
                setActiveSetIndex(Math.max(0, Math.min(removedIdx, prevSets.length - 1)));
              },
            });
          }}
        >
          Remove set
        </button>
      </div>
        </>
      )}
    </div>
  );
}
