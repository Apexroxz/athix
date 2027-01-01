import { useRef } from 'react';
import { useDialogOpenSync } from '../lib/useDialogOpenSync.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertDistanceFromKm, convertWeightFromKg, formatSecondsToTime } from '../lib/modalities.js';
import { formatBestSet, isLiftModality, liftedVolumeKg, workingSets } from '../lib/progress.js';
import { formatFriendlyDate } from './MinimalCalendar.jsx';

function describe(it, sessionModality, weightUnit, distUnit) {
  const mod = it.itemModality || sessionModality;
  if (isLiftModality(mod)) {
    const n = workingSets(it).length;
    return [`${n} ${n === 1 ? 'set' : 'sets'}`, formatBestSet(it, weightUnit)].filter(Boolean).join(', best ');
  }
  if (mod === 'running' || mod === 'cardio') {
    return [
      it.distanceKm ? `${convertDistanceFromKm(it.distanceKm, distUnit)} ${distUnit}` : null,
      it.paceSecPerKm
        ? `${formatSecondsToTime(Math.round(it.paceSecPerKm * (distUnit === 'mi' ? 1.60934 : 1)))} per ${distUnit}`
        : it.durationMin ? `${Math.round(it.durationMin)} min` : null,
    ].filter(Boolean).join(', ');
  }
  if (mod === 'boxing' || mod === 'hiit') return `${it.roundsCompleted || 0} rounds`;
  if (mod === 'crossfit') return [it.scoreDisplay || 'Done', it.scaling].filter(Boolean).join(', ');
  return `${Math.round(it.durationMin || 0)} min`;
}

/** What happened on one day, opened from the day squares. */
export default function DaySheet({ date, sessions, weightUnit, distUnit, onClose, onOpenSession }) {
  const ref = useRef(null);
  useDialogOpenSync(ref, Boolean(date));
  const list = date ? (sessions || []).filter((s) => s.localDate === date) : [];
  return (
    <dialog ref={ref} className="app-dialog" aria-label="What you did that day" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      {date && (
        <>
          <div className="dialog-header">
            <h3 className="sheet-title">{formatFriendlyDate(date).replace(' · ', ', ')}</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
          </div>
          {list.length === 0 && <p>No workout on this day. Rest is part of training.</p>}
          <div className="sheet-stack">
            {list.map((s) => {
              const volume = Math.round(convertWeightFromKg(liftedVolumeKg(s), weightUnit));
              return (
                <div key={s.id} className="day-session">
                  <h4>{s.dayTitle}</h4>
                  {volume > 0 && <p className="muted">{volume.toLocaleString()} {weightUnit} lifted</p>}
                  <ul className="plain-list">
                    {(s.items || []).filter((it) => !it.isWarmup && !it.skipped).map((it, i) => (
                      <li key={it.id || i}>
                        <span>{getShortExerciseName(it.name)}</span>
                        <span className="muted">{describe(it, s.modality, weightUnit, distUnit)}</span>
                      </li>
                    ))}
                  </ul>
                  {s.photos?.length > 0 && (
                    <div className="session-photo-grid">
                      {s.photos.map((ph) => <div key={ph.id} className="session-photo-card"><img src={ph.dataUrl} alt="From this workout" /></div>)}
                    </div>
                  )}
                  {onOpenSession && <button type="button" className="btn" onClick={() => { onClose(); onOpenSession(s.id); }}>See what moved</button>}
                </div>
              );
            })}
          </div>
        </>
      )}
    </dialog>
  );
}
