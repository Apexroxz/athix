import { useState } from 'react';
import { X, Camera, Calendar, SpeakerHigh, SpeakerSlash, SlidersHorizontal } from '@phosphor-icons/react';

function SessionMetaFields({ showOptions, status, setStatus, effortZone, setEffortZone, notes, setNotes }) {
  if (!showOptions) return null;
  return (
    <div style={{ display: 'grid', gap: '0.6rem', paddingBlock: '0.5rem', borderBlockStart: '1px solid var(--border)' }}>
      <div>
        <label htmlFor="sheet-session-status" className="field-label">Session Status</label>
        <select id="sheet-session-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="completed">Completed (Baseline for comparison)</option>
          <option value="partial">Partial (Excluded from baseline)</option>
          <option value="deload">Deload (Excluded from baseline)</option>
        </select>
      </div>
      <div>
        <label htmlFor="sheet-session-effort" className="field-label">Effort / Zone</label>
        <select id="sheet-session-effort" value={effortZone} onChange={(e) => setEffortZone(e.target.value)}>
          <option value="">Normal</option>
          <option value="Zone 2 / Easy">Zone 2 / Easy</option>
          <option value="Moderate / Tempo">Moderate / Tempo</option>
          <option value="Hard / Max Effort">Hard / Max Effort</option>
          <option value="Skill / Technique">Skill / Technique</option>
        </select>
      </div>
      <div>
        <label htmlFor="sheet-session-notes" className="field-label">Session Note</label>
        <input
          id="sheet-session-notes"
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Sleep, soreness, or workout context..."
        />
      </div>
    </div>
  );
}

export default function SessionToolsDialog({
  dialogRef,
  setOpen,
  editingSession,
  onExitToToday,
  days,
  selectedDay,
  freestyleMode,
  setFreestyleMode,
  setSelectedDayId,
  restPresetSec,
  setRestPresetSec,
  startRestTimer,
  setClockMode,
  photos,
  setPhotos,
  compressImageFile,
  onNotify,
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
        <h2 id="session-menu-title" className="sheet-title" style={{ fontSize: '1.25rem' }}>
          Session Tools
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Close session tools">
          <X size={16} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      <div style={{ display: 'grid', gap: '0.75rem' }}>
        {!editingSession && (
          <button
            type="button"
            className="btn"
            onClick={onExitToToday}
          >
            Exit to Today
          </button>
        )}
        {!editingSession && days.length > 0 && (
          <div>
            <div className="field-label">Switch Day</div>
            <div className="day-strip" style={{ flexWrap: 'wrap', marginBlockEnd: 0 }}>
              {days.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={`seg-btn ${!freestyleMode && d.id === selectedDay?.id ? 'active' : ''}`}
                  onClick={() => {
                    setFreestyleMode(false);
                    setSelectedDayId(d.id);
                    setOpen(false);
                  }}
                >
                  {d.title}
                </button>
              ))}
              <button
                type="button"
                className={`seg-btn ${freestyleMode ? 'active' : ''}`}
                onClick={() => {
                  setFreestyleMode(true);
                  setOpen(false);
                }}
              >
                Quick Workout
              </button>
            </div>
          </div>
        )}

        <div>
          <div className="field-label">Auto-Rest Timer</div>
          <div className="toolbar">
            {[60, 90, 120].map((sec) => (
              <button
                key={sec}
                type="button"
                className={`seg-btn ${restPresetSec === sec ? 'active' : ''}`}
                style={{ minInlineSize: '48px', minBlockSize: '48px' }}
                onClick={() => {
                  setRestPresetSec(sec);
                  startRestTimer(sec);
                  setOpen(false);
                }}
              >
                {sec === 120 ? '2m' : `${sec}s`}
              </button>
            ))}
            <button
              type="button"
              className="seg-btn"
              style={{ minInlineSize: '48px', minBlockSize: '48px' }}
              onClick={() => {
                startRestTimer(0);
                setOpen(false);
                setClockMode({ type: 'wod', startedAt: Date.now(), elapsedSec: 0 });
              }}
            >
              Stopwatch
            </button>
          </div>
        </div>

        <div className="btn-grid-2">
          <label className="btn" style={{ cursor: 'pointer' }}>
            <Camera size={16} weight="duotone" aria-hidden="true" />
            <span>{photos.length > 0 ? `+Photo (${photos.length})` : 'Photo'}</span>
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
                  onNotify('Photo attached to session.');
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
            <span>{restSoundEnabled ? 'Chime: ON' : 'Chime: OFF'}</span>
          </button>
          <button
            type="button"
            className={`btn ${status === 'deload' ? 'btn-primary' : ''}`}
            onClick={() => {
              const next = status === 'deload' ? 'completed' : 'deload';
              setStatus(next);
              onNotify(next === 'deload' ? 'Light / Recovery day — won’t count as a drop.' : 'Normal day restored.');
            }}
          >
            <span>{status === 'deload' ? 'Light Day: ON' : 'Light Day'}</span>
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setShowOptions((v) => !v)}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{showOptions ? 'Hide Notes' : 'Notes & Zone'}</span>
          </button>
        </div>

        <SessionMetaFields
          showOptions={showOptions}
          status={status}
          setStatus={setStatus}
          effortZone={effortZone}
          setEffortZone={setEffortZone}
          notes={notes}
          setNotes={setNotes}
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
            {showPhotos ? 'Hide Photos' : `View Photos (${photos.length})`}
          </button>
        )}

        {!editingSession && (
          <>
            <button
              type="button"
              className="btn"
              style={{ color: 'var(--text)', border: '1px solid var(--border)' }}
              onClick={() => {
                setConfirmReset(true);
              }}
            >
              Reset Session
            </button>
            {confirmReset && (
              <div style={{ padding: '0.5rem 0 0', borderBlockStart: '1px solid var(--border)', marginBlockStart: '0.5rem' }}>
                <p className="small muted">This clears all sets, timers, and draft progress for this session. It cannot be undone.</p>
                <div style={{ display: 'flex', gap: '0.6rem', marginBlockStart: '0.5rem' }}>
                  <button type="button" className="btn" onClick={() => { setConfirmReset(false); }}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      resetSession?.();
                      setConfirmReset(false);
                      setOpen(false);
                      onNotify('Session reset.');
                    }}
                  >
                    Reset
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
