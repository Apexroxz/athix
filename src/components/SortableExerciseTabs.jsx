import { getExerciseTabLabel } from '../lib/sessionModel.js';

/**
 * Calm horizontal exercise tabs: tap to switch, swipe to scroll.
 * Reordering lives cleanly inside Edit -> Reorder using ↑ / ↓ buttons.
 */
export default function SortableExerciseTabs({
  items,
  focusedIndex,
  showAllExercises,
  exerciseTabRefs,
  onSelectIndex,
  onToggleList,
  onOpenEdit,
}) {
  return (
    <div style={{ marginBlockEnd: '0.55rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          gap: '0.35rem',
          alignItems: 'center',
          flexWrap: 'nowrap',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none',
          paddingBlock: '0.15rem',
          paddingInlineEnd: '1.25rem',
          WebkitMaskImage: items.length > 3 ? 'linear-gradient(to right, #000 calc(100% - 24px), transparent 100%)' : 'none',
          maskImage: items.length > 3 ? 'linear-gradient(to right, #000 calc(100% - 24px), transparent 100%)' : 'none',
        }}
      >
        {items.map((it, eIdx) => {
          const isCurr = !showAllExercises && focusedIndex === eIdx;
          const shortName = getExerciseTabLabel(it.name);
          const itDone = !it.skipped && ((Array.isArray(it.sets) && it.sets.length > 0 && it.sets.every((s) => s.done)) || it.completed);
          return (
            <button
              key={it.id || eIdx}
              ref={(el) => {
                exerciseTabRefs.current[eIdx] = el;
              }}
              type="button"
              className="btn btn-sm"
              onClick={() => onSelectIndex(eIdx, it)}
              style={{
                flex: '0 0 auto',
                minBlockSize: '46px',
                padding: '0.3rem 0.65rem',
                fontSize: '0.875rem',
                background: isCurr ? 'var(--signal)' : 'var(--surface)',
                color: isCurr ? '#ffffff' : 'var(--text)',
                opacity: it.skipped ? 0.55 : 1,
                textDecoration: it.skipped ? 'line-through' : 'none',
                whiteSpace: 'nowrap',
              }}
            >
              {itDone ? `${shortName} ✓` : shortName}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="btn btn-sm"
        aria-pressed={showAllExercises}
        aria-label={showAllExercises ? 'Focus on one exercise at a time' : 'View all exercises as a list'}
        style={{
          flexShrink: 0,
          minBlockSize: '46px',
          padding: '0.3rem 0.6rem',
          fontSize: '0.82rem',
          background: showAllExercises ? 'var(--signal)' : 'var(--surface)',
          color: showAllExercises ? '#ffffff' : 'var(--text)',
          whiteSpace: 'nowrap',
        }}
        onClick={onToggleList}
      >
        {showAllExercises ? 'Focus' : 'List'}
      </button>
      <button
        type="button"
        className="btn btn-sm"
        aria-label="Edit, rename, swap, reorder, or delete current exercise"
        title="Edit, rename, reorder, or delete exercise"
        onClick={onOpenEdit}
        style={{
          flexShrink: 0,
          minBlockSize: '46px',
          padding: '0.3rem 0.6rem',
          fontSize: '0.82rem',
          whiteSpace: 'nowrap',
        }}
      >
        Edit
      </button>
    </div>
  );
}
