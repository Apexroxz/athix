import { useState } from 'react';
import { X, Camera, Calendar, SpeakerHigh, SpeakerSlash, SlidersHorizontal } from '@phosphor-icons/react';
import { PHASE_TAGS, summarizeReadiness } from '../lib/sportsScience.js';

function SessionMetaFields({
  showOptions,
  status,
  setStatus,
  effortZone,
  setEffortZone,
  sessionRpe,
  setSessionRpe,
  phaseTag,
  setPhaseTag,
  readiness,
  setReadiness,
  notes,
  setNotes,
  onScaleDeload,
}) {
  if (!showOptions) return null;
  const rSummary = summarizeReadiness(readiness);
  const updateReadiness = (key, val) => {
    if (!setReadiness) return;
    setReadiness((prev) => ({ ...(prev || {}), [key]: prev?.[key] === val ? null : val }));
  };
  return (
    <div style={{ display: 'grid', gap: '0.6rem', paddingBlock: '0.5rem' }}>
      <div>
        <label htmlFor="sheet-session-status" className="field-label">This workout was</label>
        <select id="sheet-session-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="completed">Normal: use it in Compare</option>
          <option value="partial">Cut short: leave out of Compare</option>
          <option value="deload">Light day: leave out of Compare</option>
        </select>
      </div>
      <div>
        <label htmlFor="sheet-session-effort" className="field-label">Kind of effort</label>
        <select id="sheet-session-effort" value={effortZone} onChange={(e) => setEffortZone(e.target.value)}>
          <option value="">Normal</option>
          <option value="Zone 2 / Easy">Easy</option>
          <option value="Moderate / Tempo">Moderate</option>
          <option value="Hard / Max Effort">Hard</option>
          <option value="Skill / Technique">Skill practice</option>
        </select>
      </div>
      {setSessionRpe && (
        <div>
          <label htmlFor="sheet-session-rpe" className="field-label">
            How hard was it? (1 to 10)
          </label>
          <select
            id="sheet-session-rpe"
            value={sessionRpe ?? ''}
            onChange={(e) => setSessionRpe(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Not rated</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                {n} / 10{n <= 3 ? ' — Easy' : n <= 6 ? ' — Moderate' : n <= 8 ? ' — Hard' : ' — Max'}
              </option>
            ))}
          </select>
        </div>
      )}
      {setPhaseTag && (
        <div>
          <div className="field-label">Training phase</div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {PHASE_TAGS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`seg-btn ${phaseTag === p.id ? 'active' : ''}`}
                aria-pressed={phaseTag === p.id}
                onClick={() => {
                  const nextPhase = phaseTag === p.id ? null : p.id;
                  setPhaseTag(nextPhase);
                  if (nextPhase === 'deload' && status !== 'deload') {
                    setStatus('deload');
                  } else if (nextPhase !== 'deload' && status === 'deload') {
                    setStatus('completed');
                  }
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
          {(phaseTag === 'deload' || status === 'deload') && onScaleDeload && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginBlockStart: '0.45rem', width: '100%' }}
              onClick={onScaleDeload}
            >
              Make the remaining sets 20% lighter
            </button>
          )}
        </div>
      )}
      {setReadiness && (
        <div>
          <div className="field-label">
            How you feel today (1 low, 5 great){rSummary ? ` · ${rSummary.status}` : ''}
          </div>
          <div style={{ display: 'grid', gap: '0.35rem' }}>
            {[
              { key: 'sleep', label: 'Sleep' },
              { key: 'soreness', label: 'Freshness' },
              { key: 'energy', label: 'Energy' },
              { key: 'stress', label: 'Calm' },
            ].map((item) => (
              <div key={item.key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span className="small muted">{item.label}</span>
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`seg-btn ${readiness?.[item.key] === n ? 'active' : ''}`}
                      style={{ minWidth: '44px', minHeight: '44px', padding: '0 0.45rem', fontSize: '0.85rem' }}
                      aria-pressed={readiness?.[item.key] === n}
                      onClick={() => updateReadiness(item.key, n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div>
        <label htmlFor="sheet-session-notes" className="field-label">Note</label>
        <input
          id="sheet-session-notes"
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Slept badly, sore shoulder…"
        />
      </div>
    </div>
  );
}

export default function SessionToolsDialog({
  dialogRef,
  setOpen,
  editingSession,
  onRename,
  restPresetSec,
  hasCustomRestPreset,
  setRestPresetSec,
  startRestTimer,
  setClockMode,
  photos,
  setPhotos,
  compressImageFile,
  onNotify,
  onScaleDeload,
  setCalendarOpen,
  localDate,
  formatFriendlyDate,
  restSoundEnabled,
  setRestSoundEnabled,
  setSetting,
  playRestCompleteChime,
  audioCtxRef,
  status,
  setStatus,
  showOptions,
  setShowOptions,
  effortZone,
  setEffortZone,
  sessionRpe = null,
  setSessionRpe = null,
  phaseTag = null,
  setPhaseTag = null,
  readiness = null,
  setReadiness = null,
  notes,
  setNotes,
  showPhotos,
  setShowPhotos,
  resetSession,
  setResetConfirm,
  resetConfirm,
}) {
  const [confirmReset, setConfirmReset] = useState(resetConfirm ?? false);
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="session-menu-title"
      onCancel={(e) => {
        e.preventDefault();
        setOpen(false);
      }}
    >
      <div className="dialog-header">
        <h2 id="session-menu-title" className="sheet-title" >
          Workout tools
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close workout tools">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div style={{ display: 'grid', gap: '0.75rem' }}>
        <div>
          <div className="field-label" style={{ marginBlockEnd: '0.5rem' }}>Rest after each set. Auto gives big lifts longer.</div>
          <div className="seg-row">
            {[null, 60, 90, 120, 180].map((sec) => {
              const active = sec === null ? !hasCustomRestPreset : hasCustomRestPreset && restPresetSec === sec;
              return (
                <button
                  key={sec ?? 'auto'}
                  type="button"
                  className={`seg-btn ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => setRestPresetSec(sec)}
                >
                  {sec === null ? 'Auto' : sec >= 120 ? `${sec / 60} min` : `${sec} s`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="btn-grid-2">
          <button
            type="button"
            className="btn"
            onClick={() => {
              startRestTimer(0);
              setOpen(false);
              setClockMode({ type: 'wod', startedAt: Date.now(), elapsedSec: 0 });
            }}
          >
            Stopwatch
          </button>
          {!editingSession && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setOpen(false);
                onRename?.();
              }}
            >
              Rename workout
            </button>
          )}
          <label className="btn" style={{ cursor: 'pointer' }}>
            <Camera size={16} weight="duotone" aria-hidden="true" />
            <span>{photos.length > 0 ? `Add photo (${photos.length})` : 'Add photo'}</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const compressed = await compressImageFile(file);
                  setPhotos((prev) => [...prev, compressed]);
                  setOpen(false);
                  onNotify('Photo added.');
                } catch (err) {
                  onNotify(err.message || 'Could not attach photo.');
                }
              }}
            />
          </label>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setOpen(false);
              setCalendarOpen(true);
            }}
          >
            <Calendar size={16} aria-hidden="true" />
            <span>{formatFriendlyDate(localDate)}</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              const next = !restSoundEnabled;
              setRestSoundEnabled(next);
              await setSetting('restSound', next);
              if (next) playRestCompleteChime(audioCtxRef);
            }}
          >
            {restSoundEnabled ? <SpeakerHigh size={16} weight="duotone" aria-hidden="true" /> : <SpeakerSlash size={16} weight="duotone" aria-hidden="true" />}
            <span>{restSoundEnabled ? 'Sound on' : 'Sound off'}</span>
          </button>
          <button
            type="button"
            className={`btn ${status === 'deload' ? 'btn-primary' : ''}`}
            onClick={() => {
              const next = status === 'deload' ? 'completed' : 'deload';
              setStatus(next);
              onNotify(next === 'deload' ? 'Light day. It won’t count as a drop in Compare.' : 'Back to a normal day.');
            }}
          >
            <span>{status === 'deload' ? 'Light day: on' : 'Light day'}</span>
          </button>
          <button
            type="button"
            className="btn"
            style={{ gridColumn: '1 / -1', justifyContent: 'center' }}
            onClick={() => setShowOptions((v) => !v)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{showOptions ? 'Fewer details' : 'More details'}</span>
          </button>
        </div>

        <SessionMetaFields
          showOptions={showOptions}
          status={status}
          setStatus={setStatus}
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
          onScaleDeload={onScaleDeload}
        />

        {photos.length > 0 && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setShowPhotos((v) => !v);
              setOpen(false);
            }}
          >
            {showPhotos ? 'Hide photos' : `View photos (${photos.length})`}
          </button>
        )}

        {!editingSession && (
          <>
            <button
              type="button"
              className="btn"
              
              onClick={() => {
                setConfirmReset(true);
              }}
            >
              Start this workout over
            </button>
            {confirmReset && (
              <div style={{ padding: '0.5rem 0 0', borderBlockStart: '1px solid var(--border)', marginBlockStart: '0.5rem' }}>
                <p className="small muted">This clears every set you logged in this workout. You can’t undo it.</p>
                <div style={{ display: 'flex', gap: '0.6rem', marginBlockStart: '0.5rem' }}>
                  <button type="button" className="btn" onClick={() => { setConfirmReset(false); }}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      resetSession?.();
                      setConfirmReset(false);
                      setOpen(false);
                      onNotify('Workout cleared.');
                    }}
                  >
                    Clear it
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}
