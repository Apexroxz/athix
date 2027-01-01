import NumericDraftInput from './NumericDraftInput.jsx';
import {
  convertDistanceFromKm,
  convertDistanceToKm,
  formatSecondsToTime,
  parseDurationInput,
} from '../lib/modalities.js';

export default function RunningCard({ item, idx, mod, distUnit, updateItem }) {
  const dispDist = convertDistanceFromKm(item.distanceKm || 0, distUnit);
  const parsedSec = parseDurationInput(item.durationInput);
  const livePaceSec =
    dispDist > 0 && parsedSec > 0 ? Math.round(parsedSec / dispDist) : null;

  const hasDistance = mod === 'running' || item.targetDistanceKm != null;
  const badTime = Boolean(item.durationInput) && parsedSec === null;

  return (
    <div className="sport-card">
      <div className="bento-card sport-block">
        <div className={hasDistance ? 'btn-grid-2' : ''}>
          {hasDistance && (
            <div>
              <label htmlFor={`dist-${idx}`} className="field-label">Distance, {distUnit}</label>
              <NumericDraftInput
                id={`dist-${idx}`}
                inputMode="decimal"
                step="0.1"
                min={0}
                className="clean-input big-input"
                value={dispDist}
                onCommit={(val) => updateItem(idx, { distanceKm: convertDistanceToKm(val, distUnit), touched: true })}
              />
            </div>
          )}
          <div>
            <label htmlFor={`time-${idx}`} className="field-label">Time</label>
            <input
              id={`time-${idx}`}
              type="text"
              className="clean-input big-input"
              value={item.durationInput || ''}
              onChange={(e) => updateItem(idx, { durationInput: e.target.value, touched: true })}
              onBlur={() => {
                if (parsedSec > 0) {
                  const clean = formatSecondsToTime(parsedSec);
                  if (clean !== item.durationInput) updateItem(idx, { durationInput: clean, touched: true });
                }
              }}
              aria-describedby={badTime ? `time-help-${idx}` : undefined}
              placeholder="25:30"
            />
          </div>
        </div>
        {badTime ? (
          <p id={`time-help-${idx}`} className="focus-sub" role="status" style={{ color: 'var(--warn-text)' }}>
            Type the time as minutes (25) or minutes and seconds (25:30).
          </p>
        ) : livePaceSec !== null && (
          <p className="run-pace num">{formatSecondsToTime(livePaceSec)}<span> per {distUnit}</span></p>
        )}
      </div>
      {mod === 'running' && (
        <div className="bento-card sport-block">
          <div className="stepper-label"><span>How hard was it?</span><span>Optional</span></div>
          <div className="seg-row" role="group" aria-label="How hard was it">
            {[
              { zone: 1, label: 'Easy', runType: 'easy' },
              { zone: 2, label: 'Steady', runType: 'tempo' },
              { zone: 3, label: 'Hard', runType: 'intervals' },
            ].map((z) => {
              const active = Number(item.runZone) === z.zone;
              return (
                <button
                  key={z.zone}
                  type="button"
                  className={`seg-btn ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => updateItem(idx, { runZone: active ? null : z.zone, runType: active ? '' : z.runType, touched: true })}
                >
                  {z.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
