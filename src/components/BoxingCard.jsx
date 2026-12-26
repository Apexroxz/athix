import { Play } from '@phosphor-icons/react';
import NumericDraftInput from './NumericDraftInput.jsx';
import { computeBoxingWorkRestRatio } from '../lib/sportsScience.js';

export const BOXING_PUNCH_KEY = {
  1: 'Jab',
  2: 'Cross',
  3: 'Lead Hook',
  4: 'Rear Hook',
  5: 'Lead Uppercut',
  6: 'Rear Uppercut',
};

const QUICK_COMBOS = ['1-2', '1-1-2', '1-2-3', '1-2-3-2', '1-6-3-2', '2-3-2'];

export default function BoxingCard({ item, idx, mod, updateItem, setClockMode, clockMode }) {
  const isRoundTimerRunning = clockMode?.type === 'rounds';
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' }}>
      <div>
        <label htmlFor={`rds-${idx}`} className="field-label">
          Rounds
        </label>
        <NumericDraftInput
          id={`rds-${idx}`}
          inputMode="numeric"
          min={1}
          className="clean-input"
          value={item.roundsCompleted ?? 6}
          onCommit={(rds) => {
            updateItem(idx, {
              roundsCompleted: rds,
              durationMin: Number((rds * (item.roundMin || 3)).toFixed(1)),
              touched: true,
            });
          }}
        />
      </div>
      <div>
        <label htmlFor={`rpe-${idx}`} className="field-label">
          RPE
        </label>
        <NumericDraftInput
          id={`rpe-${idx}`}
          inputMode="numeric"
          min={1}
          max={10}
          className="clean-input"
          value={item.rpe ?? 7}
          onCommit={(rpe) => updateItem(idx, { rpe: rpe || 7, touched: true })}
        />
      </div>
      <div>
        <label htmlFor={`rmin-${idx}`} className="field-label">
          Round (min)
        </label>
        <NumericDraftInput
          id={`rmin-${idx}`}
          inputMode="decimal"
          min={0.5}
          step="0.5"
          className="clean-input"
          value={item.roundMin ?? 3}
          onCommit={(rm) => {
            const nextRm = Math.max(0.5, Number(rm) || 3);
            const rds = Number(item.roundsCompleted ?? 6);
            updateItem(idx, {
              roundMin: nextRm,
              durationMin: Number((rds * nextRm).toFixed(1)),
              touched: true,
            });
          }}
        />
      </div>
      <div>
        <label htmlFor={`rrest-${idx}`} className="field-label">
          Rest (sec)
        </label>
        <NumericDraftInput
          id={`rrest-${idx}`}
          inputMode="numeric"
          min={0}
          className="clean-input"
          value={item.roundRestSec ?? 60}
          onCommit={(rs) => updateItem(idx, { roundRestSec: Math.max(0, Number(rs) || 0), touched: true })}
        />
      </div>
      <button
        type="button"
        className="btn btn-sm"
        style={{ gridColumn: '1 / -1', justifyContent: 'center', marginBlockStart: '0.1rem' }}
        onClick={() => {
          if (isRoundTimerRunning) {
            setClockMode(null);
            return;
          }
          const totalRounds = Math.max(1, Number(item.roundsCompleted ?? 6));
          const workSec = Math.max(10, Math.round(Number(item.roundMin ?? 3) * 60));
          const restSec = Math.max(0, Math.round(Number(item.roundRestSec ?? 60)));
          setClockMode({
            type: 'rounds',
            round: 1,
            totalRounds,
            workSec,
            restSec,
            phase: 'work',
            phaseEndsAt: Date.now() + workSec * 1000,
            secLeft: workSec,
            startedAt: Date.now(),
          });
        }}
      >
        <Play size={14} weight="fill" aria-hidden="true" />
        {isRoundTimerRunning
          ? 'Stop Round Timer'
          : `Start Round Timer (${item.roundsCompleted ?? 6} × ${item.roundMin ?? 3}m / ${item.roundRestSec ?? 60}s rest · ${computeBoxingWorkRestRatio(item.roundMin ?? 3, item.roundRestSec ?? 60).ratioText})`}
      </button>
      {mod === 'boxing' && (
        <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
          <span className="small muted" style={{ marginInlineEnd: '0.15rem' }}>Late rounds:</span>
          {[
            { id: 'held', label: 'Output held' },
            { id: 'faded', label: 'Faded late' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`seg-btn ${(item.roundFade || '') === opt.id ? 'active' : ''}`}
              aria-pressed={(item.roundFade || '') === opt.id}
              style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem' }}
              onClick={() =>
                updateItem(idx, {
                  roundFade: item.roundFade === opt.id ? '' : opt.id,
                  touched: true,
                })
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
      {mod === 'boxing' && (
        <>
          <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBlockStart: '0.15rem' }}>
            {['Shadow', 'Heavy Bag', 'Pads', 'Sparring'].map((drill) => (
              <button
                key={drill}
                type="button"
                className={`seg-btn ${(item.drillType || '') === drill ? 'active' : ''}`}
                aria-pressed={(item.drillType || '') === drill}
                style={{ padding: '0.4rem 0.7rem', minBlockSize: '44px', fontSize: '0.82rem' }}
                onClick={() =>
                  updateItem(idx, {
                    drillType: item.drillType === drill ? '' : drill,
                    touched: true,
                  })
                }
              >
                {drill}
              </button>
            ))}
          </div>
          <div style={{ gridColumn: '1 / -1', marginBlockStart: '0.2rem' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBlockEnd: '0.3rem' }}>
              Combos · 1 Jab · 2 Cross · 3 L-Hook · 4 R-Hook · 5 L-Up · 6 R-Up
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
              {QUICK_COMBOS.map((combo) => {
                const active = Array.isArray(item.combos) && item.combos.includes(combo);
                return (
                  <button
                    key={combo}
                    type="button"
                    className={`seg-btn ${active ? 'active' : ''}`}
                    aria-pressed={active}
                    style={{ padding: '0.3rem 0.6rem', minBlockSize: '44px', fontSize: '0.8rem' }}
                    onClick={() => {
                      const prev = Array.isArray(item.combos) ? item.combos : [];
                      const next = active ? prev.filter((c) => c !== combo) : [...prev, combo];
                      updateItem(idx, { combos: next, touched: true });
                    }}
                  >
                    {combo}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
