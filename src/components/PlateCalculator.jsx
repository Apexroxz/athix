import { useEffect, useRef, useState } from 'react';
import { X } from '@phosphor-icons/react';
import { calcPlatesPerSide } from '../lib/gymUtilities.js';

export default function PlateCalculatorDialog({ open, initialWeight, weightUnit, onApplyWeight, onClose }) {
  const dlgRef = useRef(null);
  const [target, setTarget] = useState(initialWeight || (weightUnit === 'lbs' ? 135 : 60));
  const [barWeight, setBarWeight] = useState(weightUnit === 'lbs' ? 45 : 20);

  useEffect(() => {
    if (open) {
      setTarget(initialWeight > 0 ? initialWeight : weightUnit === 'lbs' ? 135 : 60);
      setBarWeight(weightUnit === 'lbs' ? 45 : 20);
    }
  }, [open, initialWeight, weightUnit]);

  useEffect(() => {
    const dlg = dlgRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  const result = calcPlatesPerSide(target, weightUnit, barWeight);
  const barChoices = weightUnit === 'lbs' ? [45, 35] : [20, 15];

  return (
    <dialog
      ref={dlgRef}
      className="app-dialog"
      aria-labelledby="plate-calc-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-header">
        <h2 id="plate-calc-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
          Plate Calculator
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Close plate calculator" onClick={onClose}>
          <X size={16} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      <div style={{ marginBlockEnd: '0.75rem' }}>
        <div className="field-label" style={{ marginBlockEnd: '0.3rem' }}>Bar Weight ({weightUnit})</div>
        <div className="day-strip" style={{ marginBlockEnd: 0 }}>
          {barChoices.map((bw) => (
            <button
              key={bw}
              type="button"
              className={`seg-btn ${barWeight === bw ? 'active' : ''}`}
              onClick={() => setBarWeight(bw)}
            >
              {bw} {weightUnit}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBlockEnd: '0.85rem' }}>
        <label htmlFor="plate-target-input" className="field-label">
          Total Weight ({weightUnit}) · {result.barWeight} {weightUnit} Bar
        </label>
        <input
          id="plate-target-input"
          type="number"
          inputMode="decimal"
          step={weightUnit === 'lbs' ? '5' : '2.5'}
          min="0"
          className="num"
          value={target}
          onChange={(e) => setTarget(Number(e.target.value) || 0)}
        />
      </div>

      {/* Visual Barbell Sleeve Diagram */}
      <div className="barbell-visual" aria-label="Plates per side diagram">
        <div className="barbell-bar" />
        {result.plates.length === 0 ? (
          <span className="small muted num" style={{ marginInlineStart: '0.5rem' }}>Empty bar</span>
        ) : (
          result.plates.map((p, idx) => {
            const h = Math.max(24, Math.min(64, Math.round(24 + (p / (weightUnit === 'lbs' ? 45 : 25)) * 40)));
            return (
              <div
                key={idx}
                className="plate-block"
                style={{ height: `${h}px` }}
                title={`${p} ${weightUnit}`}
              >
                {p}
              </div>
            );
          })
        )}
      </div>

      <p className="small num" style={{ marginBlockStart: '0.85rem', marginBlockEnd: onApplyWeight ? '0.85rem' : 0 }}>
        <strong>Per side:</strong>{' '}
        {result.plates.length > 0 ? result.plates.join(' + ') + ` ${weightUnit}` : '0'}
        {result.remainder > 0 && (
          <span style={{ color: 'var(--warn-text)', marginInlineStart: '0.45rem' }}>
            (Remainder: {result.remainder} {weightUnit})
          </span>
        )}
      </p>

      {onApplyWeight && (
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          onClick={() => {
            onApplyWeight(target);
            onClose();
          }}
        >
          Apply {target} {weightUnit}
        </button>
      )}
    </dialog>
  );
}
