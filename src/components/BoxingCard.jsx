import { useRef, useState } from 'react';
import { Play, Stop } from '@phosphor-icons/react';
import NumericDraftInput from './NumericDraftInput.jsx';
import { computeBoxingWorkRestRatio } from '../lib/sportsScience.js';
import {
  BELL_SOUNDS,
  getBoxingBellSound,
  playBoxingBell,
  setBoxingBellSound,
} from '../lib/restAudio.js';

export const BOXING_PUNCH_KEY = {
  1: 'Jab',
  2: 'Cross',
  3: 'Lead Hook',
  4: 'Rear Hook',
  5: 'Lead Uppercut',
  6: 'Rear Uppercut',
};

const QUICK_COMBOS = ['1-2', '1-1-2', '1-2-3', '1-2-3-2', '1-6-3-2', '2-3-2'];
const CORE_DRILLS = ['Shadow', 'Heavy Bag', 'Pads', 'Sparring'];
const EXTRA_DRILLS = ['Double-End', 'Speed Bag', 'Footwork', 'Skipping'];
const ROUND_PRESETS = [
  { label: 'Pro 3m / 1m', roundMin: 3, restSec: 60 },
  { label: 'Amateur 2m / 1m', roundMin: 2, restSec: 60 },
  { label: 'Cond. 3m / 30s', roundMin: 3, restSec: 30 },
];
const NAMED_DRILL_RE =
  /\b(shadow(?:\s*box(?:ing)?)?|heavy\s*bag|double[-\s]*end(?:\s*bag)?|speed\s*bag|pads?|mitts?|focus\s*mitts?|sparring|footwork|skipping|jump\s*rope)\b/i;

export default function BoxingCard({ item, idx, mod, updateItem, setClockMode, clockMode }) {
  const isRoundTimerRunning = clockMode?.type === 'rounds';
  const rounds = item.roundsCompleted ?? 6;
  const roundMin = item.roundMin ?? 3;
  const restSec = item.roundRestSec ?? 60;
  const wr = computeBoxingWorkRestRatio(roundMin, restSec);
  const exerciseNamesDrill = NAMED_DRILL_RE.test(String(item.name || ''));
  const [bellSound, setBellSound] = useState(() => getBoxingBellSound());
  const audioRef = useRef(null);

  const toggleDrill = (drill) =>
    updateItem(idx, {
      drillType: item.drillType === drill ? '' : drill,
      touched: true,
    });

  return (
    <div style={{ display: 'grid', gap: '0.5rem', minWidth: 0, maxWidth: '100%' }}>
      {/* Primary row: Rounds + Start Rounds timer */}
      <div style={{ display: 'grid', gridTemplateColumns: '92px 1fr', gap: '0.45rem', alignItems: 'end' }}>
        <div>
          <label htmlFor={`rds-${idx}`} className="field-label">
            Rounds
          </label>
          <NumericDraftInput
            id={`rds-${idx}`}
            inputMode="numeric"
            min={1}
            className="clean-input"
            value={rounds}
            onCommit={(rds) => {
              updateItem(idx, {
                roundsCompleted: rds,
                durationMin: Number((rds * (item.roundMin || 3)).toFixed(1)),
                touched: true,
              });
            }}
          />
        </div>
        <button
          type="button"
          className={`btn ${isRoundTimerRunning ? '' : 'btn-primary'}`}
          style={{ width: '100%', justifyContent: 'center', minBlockSize: '46px', paddingInline: '0.65rem' }}
          onClick={() => {
            if (isRoundTimerRunning) {
              setClockMode(null);
              return;
            }
            const totalRounds = Math.max(1, Number(rounds));
            const workSec = Math.max(10, Math.round(Number(roundMin) * 60));
            const rest = Math.max(0, Math.round(Number(restSec)));
            setClockMode({
              type: 'rounds',
              round: 1,
              totalRounds,
              workSec,
              restSec: rest,
              phase: 'work',
              phaseEndsAt: Date.now() + workSec * 1000,
              secLeft: workSec,
              startedAt: Date.now(),
            });
          }}
        >
          {isRoundTimerRunning ? (
            <Stop size={15} weight="fill" aria-hidden="true" />
          ) : (
            <Play size={15} weight="fill" aria-hidden="true" />
          )}
          {isRoundTimerRunning ? 'Stop' : `Start (${roundMin}m / ${restSec}s · ${wr.ratioText})`}
        </button>
      </div>

      {/* Everything secondary sits cleanly under "More" */}
      <details>
        <summary
          className="small muted"
          style={{ cursor: 'pointer', paddingBlock: '0.25rem', userSelect: 'none', fontWeight: 600 }}
        >
          More
        </summary>
        <div style={{ display: 'grid', gap: '0.5rem', marginBlockStart: '0.45rem' }}>
          {/* 1-tap round format presets */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }} role="group" aria-label="Round format presets">
            {ROUND_PRESETS.map((preset) => {
              const active = Number(roundMin) === preset.roundMin && Number(restSec) === preset.restSec;
              return (
                <button
                  key={preset.label}
                  type="button"
                  className={`seg-btn ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  style={{ flex: '1 1 auto', justifyContent: 'center', padding: '0.35rem 0.55rem', minBlockSize: '44px', fontSize: '0.78rem' }}
                  onClick={() =>
                    updateItem(idx, {
                      roundMin: preset.roundMin,
                      roundRestSec: preset.restSec,
                      durationMin: Number((Number(rounds) * preset.roundMin).toFixed(1)),
                      touched: true,
                    })
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {/* Effort (never pre-filled) + fine-tune timing */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem' }}>
            <div>
              <label htmlFor={`rpe-${idx}`} className="field-label">
                Effort (1–10)
              </label>
              <NumericDraftInput
                id={`rpe-${idx}`}
                inputMode="numeric"
                min={1}
                max={10}
                className="clean-input"
                placeholder="—"
                value={item.rpe ?? ''}
                onCommit={(rpe) =>
                  updateItem(idx, {
                    rpe: rpe ? Math.min(10, Math.max(1, Number(rpe))) : null,
                    touched: true,
                  })
                }
              />
            </div>
            <div>
              <label htmlFor={`rmin-${idx}`} className="field-label">
                Round (m)
              </label>
              <NumericDraftInput
                id={`rmin-${idx}`}
                inputMode="decimal"
                min={0.5}
                step="0.5"
                className="clean-input"
                value={roundMin}
                onCommit={(rm) => {
                  const nextRm = Math.max(0.5, Number(rm) || 3);
                  updateItem(idx, {
                    roundMin: nextRm,
                    durationMin: Number((Number(rounds) * nextRm).toFixed(1)),
                    touched: true,
                  });
                }}
              />
            </div>
            <div>
              <label htmlFor={`rrest-${idx}`} className="field-label">
                Rest (s)
              </label>
              <NumericDraftInput
                id={`rrest-${idx}`}
                inputMode="numeric"
                min={0}
                className="clean-input"
                value={restSec}
                onCommit={(rs) => updateItem(idx, { roundRestSec: Math.max(0, Number(rs) || 0), touched: true })}
              />
            </div>
          </div>

          {/* Late-round check-in */}
          {mod === 'boxing' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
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

          {/* Hide drill choices when the exercise name already names one */}
          {mod === 'boxing' && !exerciseNamesDrill && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.35rem', minWidth: 0 }} role="group" aria-label="Drill type">
              {[...CORE_DRILLS, ...EXTRA_DRILLS].map((drill) => (
                <button
                  key={drill}
                  type="button"
                  className={`seg-btn ${(item.drillType || '') === drill ? 'active' : ''}`}
                  aria-pressed={(item.drillType || '') === drill}
                  style={{ width: '100%', whiteSpace: 'nowrap', padding: '0.35rem 0.55rem', minBlockSize: '44px', fontSize: '0.8rem', justifyContent: 'center' }}
                  onClick={() => toggleDrill(drill)}
                >
                  {drill}
                </button>
              ))}
            </div>
          )}

          {mod === 'boxing' && (
            <div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBlockEnd: '0.3rem' }}>
                Round bell sound
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center' }}>
                {BELL_SOUNDS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`seg-btn ${bellSound === b.id ? 'active' : ''}`}
                    aria-pressed={bellSound === b.id}
                    style={{ padding: '0.3rem 0.55rem', minBlockSize: '40px', fontSize: '0.78rem' }}
                    onClick={() => {
                      const next = setBoxingBellSound(b.id);
                      setBellSound(next);
                      playBoxingBell(audioRef, next);
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {mod === 'boxing' && (
            <div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBlockEnd: '0.3rem' }}>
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
          )}
        </div>
      </details>
    </div>
  );
}
