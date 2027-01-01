import { X } from '@phosphor-icons/react';

export default function PartialSaveDialog({ dialogRef, prompt, setPrompt, onSavePartial }) {
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      role="alertdialog"
      aria-labelledby="partial-save-title"
      onCancel={(e) => {
        e.preventDefault();
        setPrompt(null);
      }}
    >
      {prompt !== null && (
        <div>
          <div className="dialog-header">
            <h2 id="partial-save-title" className="sheet-title">
              Finish now?
            </h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPrompt(null)} aria-label="Close">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
            {prompt} {prompt === 1 ? 'set is' : 'sets are'} not done. They won’t be saved, and what you did will be.
          </p>
          <div className="btn-grid-2">
            <button type="button" className="btn btn-primary" onClick={onSavePartial}>
              Finish workout
            </button>
            <button type="button" className="btn" onClick={() => setPrompt(null)}>
              Keep going
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
