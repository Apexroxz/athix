import { useState } from 'react';
import { Play, Stop } from '@phosphor-icons/react';
import NumericDraftInput from './NumericDraftInput.jsx';
import { BENCHMARK_WODS } from '../data/benchmarkWods.js';

export default function CrossFitCard({ item, idx, updateItem, setClockMode, clockMode }) {
  const currFmt =
    item.wodFormat ||
    (/amrap/i.test(item.name || '') ? 'AMRAP' : /emom/i.test(item.name || '') ? 'EMOM' : 'For Time');
  const isAmrap = currFmt.toUpperCase() === 'AMRAP';
  const isEmom = currFmt.toUpperCase() === 'EMOM';
  const isClockRunning = clockMode?.type === 'wod' || (isEmom && clockMode?.type === 'rounds');
  const [showBenchmarks, setShowBenchmarks] = useState(false);

  return (
    <div>
      {item.movementsText && (
        <div className="small muted" style={{ marginBlockEnd: '0.35rem' }}>
          {item.movementsText}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBlockEnd: '0.4rem' }}>
        {['AMRAP', 'EMOM', 'For Time'].map((fmt) => {
          const active = currFmt.toUpperCase() === fmt.toUpperCase();
          return (
            <button
              key={fmt}
              type="button"
              className={`seg-btn ${active ? 'active' : ''}`}
              aria-pressed={active}
              style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem' }}
              onClick={() => updateItem(idx, { wodFormat: fmt, touched: true })}
            >
              {fmt}
            </button>
          );
        })}
        <button
          type="button"
          className={`seg-btn ${item.scaling === 'Scaled' ? 'active' : ''}`}
          aria-pressed={item.scaling === 'Scaled'}
          style={{ padding: '0.3rem 0.65rem', minBlockSize: '44px', fontSize: '0.8rem', marginInlineStart: 'auto' }}
          onClick={() =>
            updateItem(idx, { scaling: item.scaling === 'Scaled' ? 'Rx' : 'Scaled', touched: true })
          }
        >
          {item.scaling || 'Rx'}
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 96px', gap: '0.45rem' }}>
        <div>
          <label htmlFor={`cf-${idx}`} className="field-label">
            Score ({currFmt})
          </label>
          <input
            id={`cf-${idx}`}
            type="text"
            className="clean-input"
            value={item.scoreInput || ''}
            onChange={(e) => updateItem(idx, { scoreInput: e.target.value, touched: true })}
            placeholder={isAmrap ? '14+6' : isEmom ? '12/12' : '7:42'}
          />
        </div>
        <div>
          <label htmlFor={`cf-cap-${idx}`} className="field-label">
            Cap (min)
          </label>
          <NumericDraftInput
            id={`cf-cap-${idx}`}
            inputMode="numeric"
            min={0}
            className="clean-input"
            aria-label="Time cap in minutes"
            placeholder="20"
            value={item.timeCapMin ?? ''}
            onCommit={(cap) =>
              updateItem(idx, {
                timeCapMin: cap ? Math.max(0, Number(cap)) : null,
                touched: true,
              })
            }
          />
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginBlockStart: '0.4rem' }}>
        <button
          type="button"
          className="btn btn-sm"
          style={{ flex: '1 1 auto', justifyContent: 'center', minBlockSize: '44px' }}
          onClick={() => {
            if (isClockRunning) {
              setClockMode(null);
              return;
            }
            const capMin = Math.max(1, Number(item.timeCapMin) || 12);
            if (isEmom) {
              setClockMode({
                type: 'rounds',
                round: 1,
                totalRounds: capMin,
                workSec: 60,
                restSec: 0,
                phase: 'work',
                phaseEndsAt: Date.now() + 60000,
                secLeft: 60,
                startedAt: Date.now(),
              });
            } else {
              setClockMode({
                type: 'wod',
                startedAt: Date.now(),
                durationSec: capMin * 60,
                secLeft: capMin * 60,
              });
            }
          }}
        >
          {isClockRunning ? (
            <Stop size={14} weight="fill" aria-hidden="true" />
          ) : (
            <Play size={14} weight="fill" aria-hidden="true" />
          )}
          {isClockRunning ? 'Stop Clock' : `Start ${currFmt} Clock`}
        </button>
        {isAmrap && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ minBlockSize: '44px' }}
            onClick={() => {
              const raw = String(item.scoreInput || '').trim();
              const m = raw.match(/^(\d+)(?:\s*\+\s*(\d+))?$/);
              const nextRounds = m ? Number(m[1]) + 1 : 1;
              const extra = m && m[2] ? `+${m[2]}` : '';
              updateItem(idx, { scoreInput: `${nextRounds}${extra}`, touched: true });
            }}
          >
            +1 Round
          </button>
        )}
        {isEmom && (
          <>
            <button
              type="button"
              className="btn btn-sm"
              style={{ minBlockSize: '44px' }}
              onClick={() => {
                const prev = Array.isArray(item.emomHits) ? item.emomHits : [];
                updateItem(idx, { emomHits: [...prev, true], touched: true });
              }}
            >
              Hit
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ minBlockSize: '44px' }}
              onClick={() => {
                const prev = Array.isArray(item.emomHits) ? item.emomHits : [];
                updateItem(idx, { emomHits: [...prev, false], touched: true });
              }}
            >
              Miss
            </button>
          </>
        )}
      </div>
      {Array.isArray(item.emomHits) && item.emomHits.length > 0 && (
        <div className="small muted" style={{ marginBlockStart: '0.25rem' }}>
          EMOM consistency: {item.emomHits.filter(Boolean).length}/{item.emomHits.length} min hit
        </div>
      )}
      <div style={{ marginBlockStart: '0.45rem' }}>
        <button
          type="button"
          className="text-link small"
          onClick={() => setShowBenchmarks((v) => !v)}
        >
          {showBenchmarks ? 'Hide benchmarks' : 'Benchmarks'}
        </button>
        {showBenchmarks && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBlockStart: '0.35rem', maxBlockSize: '150px', overflowY: 'auto' }}>
            {BENCHMARK_WODS.map((wod) => (
              <button
                key={wod.name}
                type="button"
                className="seg-btn"
                style={{ padding: '0.25rem 0.55rem', minBlockSize: '36px', fontSize: '0.78rem' }}
                onClick={() => {
                  updateItem(idx, {
                    name: wod.name,
                    wodFormat: wod.wodFormat,
                    movementsText: wod.movementsText,
                    timeCapMin: wod.timeCapMin,
                    ...(wod.repsPerRound ? { repsPerRound: wod.repsPerRound } : {}),
                    touched: true,
                  });
                  setShowBenchmarks(false);
                }}
              >
                {wod.name}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
