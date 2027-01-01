import { useState } from 'react';
import { X } from '@phosphor-icons/react';

export default function ExercisePickerDialog({
  dialogRef, picker, onClose, query, setQuery, substitutes, results, onPick, getPrevHint, editingSession, freestyleMode,
}) {
  const [alsoPlan, setAlsoPlan] = useState(false);
  const isSwap = picker?.mode === 'swap';
  const canChangePlan = !editingSession && !freestyleMode;
  const typed = query.trim();
  const pick = (name) => {
    onPick(name, canChangePlan && alsoPlan ? 'program' : 'today');
    setAlsoPlan(false);
  };
  const exact = results.some((ex) => ex.name.toLowerCase() === typed.toLowerCase());
  const typedRow = typed && !exact && (
    <button type="button" className="pick-row" onClick={() => pick(typed)}>
      <span className="pick-name">{isSwap ? 'Use' : 'Add'} “{typed}”</span>
      <span className="pick-hint">As you typed it</span>
    </button>
  );
  const showSubs = substitutes.length > 0;
  const list = showSubs ? substitutes : results;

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
        <h2 id="swap-dialog-title" className="sheet-title">{isSwap ? 'Swap exercise' : 'Add exercise'}</h2>
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Close exercise picker" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <label htmlFor="swap-search" className="field-label">Search, or type it with sets like “Curl 3x10”</label>
      <input
        id="swap-search"
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Hammer curl"
      />
      {canChangePlan && (
        <label className="check-row">
          <input type="checkbox" checked={alsoPlan} onChange={(e) => setAlsoPlan(e.target.checked)} />
          <span>{isSwap ? 'Change it in my plan too' : 'Add it to my plan too'}</span>
        </label>
      )}
      <div className="pick-list">
        {!typed && <div className="field-label">{showSubs ? 'Works the same muscles' : 'Recent and popular'}</div>}
        {/\d/.test(typed) && typedRow}
        {list.map((ex) => {
          const hint = getPrevHint(ex.name, ex.id);
          return (
            <button key={ex.id} type="button" className="pick-row" onClick={() => pick(ex.name)}>
              <span className="pick-name">{ex.name}</span>
              {hint && <span className="pick-hint num">{hint}</span>}
            </button>
          );
        })}
        {!/\d/.test(typed) && typedRow}
      </div>
    </dialog>
  );
}
