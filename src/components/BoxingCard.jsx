import { useRef, useState } from 'react';
import { Play, Stop } from '@phosphor-icons/react';
import NumericDraftInput from './NumericDraftInput.jsx';
import EffortPicker from './EffortPicker.jsx';
import Stepper from './Stepper.jsx';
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
  { label: '3 min', sub: '1 min rest', roundMin: 3, restSec: 60 },
  { label: '2 min', sub: '1 min rest', roundMin: 2, restSec: 60 },
  { label: '3 min', sub: '30 s rest', roundMin: 3, restSec: 30 },
];
const NAMED_DRILL_RE =
  /\b(shadow(?:\s*box(?:ing)?)?|heavy\s*bag|double[-\s]*end(?:\s*bag)?|speed\s*bag|pads?|mitts?|focus\s*mitts?|sparring|footwork|skipping|jump\s*rope)\b/i;

export default function BoxingCard({ item, idx, mod, updateItem, setClockMode, clockMode }) {
  const isRoundTimerRunning = clockMode?.type === 'rounds';
  const rounds = item.roundsCompleted ?? 6;
  const roundMin = item.roundMin ?? 3;
  const restSec = item.roundRestSec ?? 60;
  const setRounds = (n) =>
    updateItem(idx, { roundsCompleted: n, durationMin: Number((n * Number(roundMin)).toFixed(1)), touched: true });
  const setTiming = (rm, rs) =>
    updateItem(idx, { roundMin: rm, roundRestSec: rs, durationMin: Number((Number(rounds) * rm).toFixed(1)), touched: true });
  const exerciseNamesDrill = NAMED_DRILL_RE.test(String(item.name || ''));
  const [bellSound, setBellSound] = useState(() => getBoxingBellSound());
  const audioRef = useRef(null);

  const toggleDrill = (drill) =>
    updateItem(idx, {
      drillType: item.drillType === drill ? '' : drill,
      touched: true,
    });

  return (
    <div className="sport-card">
      <Stepper
        label="Rounds done"
        value={rounds}
        minusLabel="Decrease rounds"
        plusLabel="Increase rounds"
        onMinus={() => setRounds(Math.max(1, Number(rounds) - 1))}
        onPlus={() => setRounds(Number(rounds) + 1)}
      />

      <div className="bento-card sport-block">
        <div className="stepper-label"><span>Each round</span></div>
        <div className="seg-row" role="group" aria-label="Round and rest length">
          {ROUND_PRESETS.map((preset) => {
            const active = Number(roundMin) === preset.roundMin && Number(restSec) === preset.restSec;
            return (
              <button
                key={`${preset.label}-${preset.sub}`}
                type="button"
                className={`seg-btn seg-two ${active ? 'active' : ''}`}
                aria-pressed={active}
                onClick={() => setTiming(preset.roundMin, preset.restSec)}
              >
                <span>{preset.label}</span>
                <span>{preset.sub}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="btn btn-ink"
          onClick={() => {
            if (isRoundTimerRunning) {
              setClockMode(null);
              return;
            }
            const workSec = Math.max(10, Math.round(Number(roundMin) * 60));
            setClockMode({
              type: 'rounds',
              round: 1,
              totalRounds: Math.max(1, Number(rounds)),
              workSec,
              restSec: Math.max(0, Math.round(Number(restSec))),
              phase: 'work',
              phaseEndsAt: Date.now() + workSec * 1000,
              secLeft: workSec,
              startedAt: Date.now(),
            });
          }}
        >
          {isRoundTimerRunning ? <Stop size={16} weight="fill" aria-hidden="true" /> : <Play size={16} weight="fill" aria-hidden="true" />}
          {isRoundTimerRunning ? 'Stop round timer' : 'Start round timer'}
        </button>
      </div>

      <EffortPicker value={item.rpe} onChange={(rpe) => updateItem(idx, { rpe, touched: true })} />

      <details className="sport-more">
        <summary>More: custom times, drill, combos, bell</summary>
        <div style={{ display: 'grid', gap: '0.75rem', marginBlockStart: '0.5rem' }}>
          <div className="btn-grid-2">
            <div>
              <label htmlFor={`rmin-${idx}`} className="field-label">Round, minutes</label>
              <NumericDraftInput
                id={`rmin-${idx}`}
                inputMode="decimal"
                min={0.5}
                step="0.5"
                className="clean-input"
                value={roundMin}
                onCommit={(rm) => setTiming(Math.max(0.5, Number(rm) || 3), restSec)}
              />
            </div>
            <div>
              <label htmlFor={`rrest-${idx}`} className="field-label">Rest, seconds</label>
              <NumericDraftInput
                id={`rrest-${idx}`}
                inputMode="numeric"
                min={0}
                className="clean-input"
                value={restSec}
                onCommit={(rs) => setTiming(roundMin, Math.max(0, Number(rs) || 0))}
              />
            </div>
          </div>

          {/* Late-round check-in */}
          {mod === 'boxing' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' }}>
              <span className="small muted" style={{ marginInlineEnd: '0.15rem' }}>Late rounds:</span>
              {[
                { id: 'held', label: 'Stayed strong' },
                { id: 'faded', label: 'Faded late' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`seg-btn ${(item.roundFade || '') === opt.id ? 'active' : ''}`}
                  aria-pressed={(item.roundFade || '') === opt.id}
                  style={{ padding: '0.3rem 0.65rem', minBlockSize: '48px', fontSize: '0.875rem' }}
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
                  style={{ width: '100%', whiteSpace: 'nowrap', padding: '0.35rem 0.55rem', minBlockSize: '48px', fontSize: '0.875rem', justifyContent: 'center' }}
                  onClick={() => toggleDrill(drill)}
                >
                  {drill}
                </button>
              ))}
            </div>
          )}

          {mod === 'boxing' && (
            <div>
              <div style={{ fontSize: '0.875rem', color: 'var(--muted)', marginBlockEnd: '0.3rem' }}>
                Round bell sound
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center' }}>
                {BELL_SOUNDS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`seg-btn ${bellSound === b.id ? 'active' : ''}`}
                    aria-pressed={bellSound === b.id}
                    style={{ padding: '0.3rem 0.55rem', minBlockSize: '48px', fontSize: '0.875rem' }}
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
              <div style={{ fontSize: '0.875rem', color: 'var(--muted)', marginBlockEnd: '0.3rem' }}>
                Combos · 1 jab, 2 cross, 3 lead hook, 4 rear hook, 5 lead uppercut, 6 rear uppercut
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
                      style={{ padding: '0.3rem 0.6rem', minBlockSize: '48px', fontSize: '0.875rem' }}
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
