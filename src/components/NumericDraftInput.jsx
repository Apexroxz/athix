import { useEffect, useRef, useState } from 'react';

/**
 * Number input that keeps in-progress text (including empty string) while typing so "0" does not snap back.
 */
export default function NumericDraftInput({
  value,
  onCommit,
  className,
  id,
  step,
  min,
  max,
  inputMode = 'decimal',
  'aria-label': ariaLabel,
}) {
  const [draft, setDraft] = useState(() => (value === 0 || Number.isFinite(value) ? String(value) : ''));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(value === 0 || Number.isFinite(value) ? String(value) : '');
    }
  }, [value]);

  return (
    <input
      id={id}
      type="number"
      inputMode={inputMode}
      step={step}
      min={min}
      max={max}
      className={className}
      aria-label={ariaLabel}
      value={draft}
      onFocus={(e) => {
        focusedRef.current = true;
        if (draft === '0') {
          e.target.select();
        }
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (next.trim() !== '') {
          const parsed = Number(next);
          if (Number.isFinite(parsed)) {
            onCommit(parsed);
          }
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        const trimmed = draft.trim();
        if (trimmed === '' || !Number.isFinite(Number(trimmed))) {
          setDraft('0');
          onCommit(0);
        } else {
          const normalized = Number(trimmed);
          setDraft(String(normalized));
          onCommit(normalized);
        }
      }}
    />
  );
}
