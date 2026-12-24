import { X } from '@phosphor-icons/react';

export default function ForTimeDialog({ dialogRef, prompt, setPrompt, updateItem }) {
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="for-time-title"
      onCancel={(e) => {
        e.preventDefault();
        setPrompt(null);
      }}
    >
      {prompt && (
        <div>
          <div className="dialog-header">
            <h2 id="for-time-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
              {prompt.name} — Time?
            </h2>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Close time prompt"
              onClick={() => setPrompt(null)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <label htmlFor="for-time-input" className="field-label">
            Completion time (optional, e.g. 7:42)
          </label>
          <input
            id="for-time-input"
            type="text"
            className="clean-input"
            placeholder="7:42"
            value={prompt.timeStr}
            onChange={(e) => setPrompt((p) => (p ? { ...p, timeStr: e.target.value } : null))}
            style={{ marginBlockEnd: '1rem' }}
          />
          <div className="action-grid-2">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const targetIdx = prompt.idx;
                setPrompt(null);
                updateItem(targetIdx, { completed: true, touched: true }, true);
              }}
            >
              Skip time
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const targetIdx = prompt.idx;
                const val = prompt.timeStr.trim();
                setPrompt(null);
                updateItem(targetIdx, { ...(val ? { scoreInput: val } : {}), completed: true, touched: true }, true);
              }}
            >
              Save &amp; Done
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
