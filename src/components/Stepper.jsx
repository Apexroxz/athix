/** One number with − and + either side. Every sport's card uses the same one. */
export default function Stepper({ label, value, unitHint, onMinus, onPlus, onTap, minusLabel, plusLabel, tapLabel, children }) {
  return (
    <div className="bento-card stepper-card">
      <div className="stepper-label">
        <span>{label}</span>
        {unitHint && <span>{unitHint}</span>}
      </div>
      {children}
      <div className="stepper-row">
        <button type="button" className="stepper-btn" aria-label={minusLabel} onClick={onMinus}>
          −
        </button>
        {onTap ? (
          <button type="button" className="stepper-value" aria-label={tapLabel} onClick={onTap}>
            {value}
          </button>
        ) : (
          <div className="stepper-value">{value}</div>
        )}
        <button type="button" className="stepper-btn" aria-label={plusLabel} onClick={onPlus}>
          +
        </button>
      </div>
    </div>
  );
}
