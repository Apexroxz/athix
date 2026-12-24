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
            <h2 id="partial-save-title" className="sheet-title" style={{ fontSize: '1.25rem' }}>
              Save partial session?
            </h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPrompt(null)} aria-label="Close">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
            {prompt} {prompt === 1 ? 'set is' : 'sets are'} still unfinished.
          </p>
          <div className="toolbar">
            <button type="button" className="btn btn-primary" onClick={onSavePartial}>
              Save Partial
            </button>
            <button type="button" className="btn" onClick={() => setPrompt(null)}>
              Keep Logging
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
