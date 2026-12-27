import NumericDraftInput from './NumericDraftInput.jsx';
import {
  convertDistanceFromKm,
  convertDistanceToKm,
  formatSecondsToTime,
  parseTimeToSeconds,
} from '../lib/modalities.js';

export default function RunningCard({ item, idx, mod, distUnit, updateItem }) {
  const dispDist = convertDistanceFromKm(item.distanceKm || 0, distUnit);
  const parsedSec = parseTimeToSeconds(item.durationInput);
  const livePaceSec =
    dispDist > 0 && parsedSec > 0 ? Math.round(parsedSec / dispDist) : null;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: mod === 'running' || item.targetDistanceKm != null ? '1fr 1fr' : '1fr',
        gap: '0.45rem',
      }}
    >
      {(mod === 'running' || item.targetDistanceKm != null) && (
        <div>
          <label htmlFor={`dist-${idx}`} className="field-label">
            {distUnit}
          </label>
          <NumericDraftInput
            id={`dist-${idx}`}
            inputMode="decimal"
            step="0.1"
            min={0}
            className="clean-input"
            value={convertDistanceFromKm(item.distanceKm || 0, distUnit)}
            onCommit={(val) =>
              updateItem(idx, {
                distanceKm: convertDistanceToKm(val, distUnit),
                touched: true,
              })
            }
          />
        </div>
      )}
      <div>
        <label htmlFor={`time-${idx}`} className="field-label">
          Time
        </label>
        <input
          id={`time-${idx}`}
          type="text"
          className="clean-input"
          value={item.durationInput || ''}
          onChange={(e) => updateItem(idx, { durationInput: e.target.value, touched: true })}
          placeholder="25:30"
        />
      </div>
      {livePaceSec !== null && (
        <div className="small muted num" style={{ gridColumn: '1 / -1' }}>
          Pace: <strong style={{ color: 'var(--text)' }}>{formatSecondsToTime(livePaceSec)}/{distUnit}</strong>
        </div>
      )}
      {mod === 'running' && (
        <div
          role="group"
          aria-label="Run effort zone"
          style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBlockStart: '0.15rem' }}
        >
          {[
            { zone: 1, label: 'Easy', runType: 'easy' },
            { zone: 2, label: 'Steady', runType: 'tempo' },
            { zone: 3, label: 'Hard intervals', runType: 'intervals' },
          ].map((z) => (
            <button
              key={z.zone}
              type="button"
              className={`seg-btn ${Number(item.runZone) === z.zone ? 'active' : ''}`}
              aria-pressed={Number(item.runZone) === z.zone}
              style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem' }}
              onClick={() =>
                updateItem(idx, {
                  runZone: Number(item.runZone) === z.zone ? null : z.zone,
                  runType: Number(item.runZone) === z.zone ? '' : z.runType,
                  touched: true,
                })
              }
            >
              {z.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
