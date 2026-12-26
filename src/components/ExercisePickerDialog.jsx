import { X } from '@phosphor-icons/react';

export default function ExercisePickerDialog({
  dialogRef,
  picker,
  onClose,
  query,
  setQuery,
  substitutes,
  results,
  onPick,
  getPrevHint,
  editingSession,
  freestyleMode,
}) {
  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="swap-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-header">
        <h2 id="swap-dialog-title" className="sheet-title" style={{ fontSize: '1.05rem' }}>
          {picker?.mode === 'add' ? 'Add Exercise' : 'Swap Movement'}
        </h2>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label="Close exercise picker dialog"
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <label htmlFor="swap-search" className="field-label">
        {picker?.mode === 'add' ? 'Search catalog or type movement (e.g. Curl 3x10)' : 'Search exercise database'}
      </label>
      <input
        id="swap-search"
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={picker?.mode === 'add' ? 'e.g. Hammer Curl 3x12 or 2K Row' : 'e.g. Incline Dumbbell Press'}
        style={{ marginBlockEnd: '0.75rem' }}
      />

      <div className="row-list" style={{ maxBlockSize: '260px', overflow: 'auto', paddingBlockEnd: '0.75rem' }}>
        {query.trim() && (
          <div className="row-item" style={{ paddingBlock: '0.6rem' }}>
            <div className="small" style={{ marginBlockEnd: '0.35rem' }}>
              <strong>{query.trim()}</strong>
            </div>
            <div className="toolbar">
              <button type="button" className="btn btn-primary btn-sm" onClick={() => onPick(query, 'today')}>
                {freestyleMode ? 'Add' : 'Just today'}
              </button>
              {!editingSession && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onPick(query, 'program')}
                >
                  {picker?.mode === 'add' ? 'Add to plan' : 'Update plan'}
                </button>
              )}
            </div>
          </div>
        )}

        {substitutes.length > 0 && (
          <div style={{ marginBlockEnd: '0.5rem' }}>
            <div className="small muted" style={{ fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', paddingBlockEnd: '0.25rem' }}>
              Similar Alternatives
            </div>
            {substitutes.map((ex) => (
              <div key={`sub-${ex.id}`} className="row-item" style={{ paddingBlock: '0.5rem' }}>
                <div className="small" style={{ marginBlockEnd: '0.25rem' }}>
                  <strong>{ex.name}</strong> <span className="muted">({ex.category})</span>
                </div>
                <div className="toolbar">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => onPick(ex.name, 'today')}>
                    {freestyleMode ? 'Add' : 'Just today'}
                  </button>
                  {!editingSession && (
                    <button type="button" className="btn btn-sm" onClick={() => onPick(ex.name, 'program')}>
                      Update plan
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {(picker?.mode !== 'swap' || query.trim() || substitutes.length === 0) && results.map((ex) => {
          const hint = getPrevHint(ex.name, ex.id);
          return (
            <div key={ex.id} className="row-item" style={{ paddingBlock: '0.6rem' }}>
              <div className="small" style={{ marginBlockEnd: hint ? '0.15rem' : '0.35rem' }}>
                <strong>{ex.name}</strong> <span className="muted">({ex.category})</span>
              </div>
              {hint && (
                <div className="small muted num" style={{ marginBlockEnd: '0.35rem' }}>
                  {hint}
                </div>
              )}
              <div className="toolbar">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onPick(ex.name, 'today')}>
                  {freestyleMode ? 'Add' : 'Just today'}
                </button>
                {!editingSession && !freestyleMode && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onPick(ex.name, 'program')}
                  >
                    {picker?.mode === 'add' ? 'Add to plan' : 'Update plan'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </dialog>
  );
}
