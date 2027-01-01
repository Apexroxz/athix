const LEVELS = [
  { label: 'Easy', rpe: 4 },
  { label: 'Steady', rpe: 6 },
  { label: 'Hard', rpe: 8 },
  { label: 'All out', rpe: 10 },
];

/** Nearest of the four words to a saved 1 to 10 effort. */
export function effortLabel(rpe) {
  const n = Number(rpe);
  if (!(n > 0)) return null;
  return (LEVELS.find((l) => n <= l.rpe) || LEVELS[3]).label;
}

export default function EffortPicker({ value, onChange }) {
  const current = effortLabel(value);
  return (
    <div className="bento-card sport-block">
      <div className="stepper-label"><span>How hard was it?</span><span>Optional</span></div>
      <div className="seg-row" role="group" aria-label="How hard was it">
        {LEVELS.map((l) => (
          <button
            key={l.label}
            type="button"
            className={`seg-btn ${current === l.label ? 'active' : ''}`}
            aria-pressed={current === l.label}
            onClick={() => onChange(current === l.label ? null : l.rpe)}
          >
            {l.label}
          </button>
        ))}
      </div>
    </div>
  );
}
