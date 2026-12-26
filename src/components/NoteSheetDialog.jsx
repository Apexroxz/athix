import { X } from '@phosphor-icons/react';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';

export default function NoteSheetDialog({ dialogRef, index, setIndex, items, updateItem }) {
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="note-sheet-title"
      onCancel={(e) => {
        e.preventDefault();
        setIndex(null);
      }}
    >
      {index !== null && items[index] && (() => {
        const nIdx = index;
        const nItem = items[nIdx];
        return (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div className="dialog-header">
              <h2 id="note-sheet-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
                {getShortExerciseName(nItem.name)} — Note &amp; Effort
              </h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIndex(null)}>
                <X size={16} aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>
            <div>
              <label htmlFor="ex-note-input" className="field-label">Note</label>
              <input
                id="ex-note-input"
                type="text"
                value={nItem.note || ''}
                placeholder="Cue, pain check, or tempo..."
                onChange={(e) => updateItem(nIdx, { note: e.target.value, touched: true })}
              />
            </div>
            <div>
              <div className="field-label">Effort / Tag</div>
              <div className="day-strip" style={{ marginBlockEnd: 0 }}>
                {['', 'Easy', 'Solid', 'RPE 9', 'PR attempt', 'Sore / Pain'].map((tag) => (
                  <button
                    key={tag || 'none'}
                    type="button"
                    className={`seg-btn ${(nItem.setTag || '') === tag ? 'active' : ''}`}
                    aria-pressed={(nItem.setTag || '') === tag}
                    onClick={() => updateItem(nIdx, { setTag: tag, touched: true })}
                  >
                    {tag || 'None'}
                  </button>
                ))}
              </div>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setIndex(null)}>
              Done
            </button>
          </div>
        );
      })()}
    </dialog>
  );
}
