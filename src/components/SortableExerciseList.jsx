import { ArrowDown, ArrowUp } from '@phosphor-icons/react';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { triggerHaptic } from '../lib/gymUtilities.js';

/**
 * Clean, zero-glitch exercise list with instant ↑ / ↓ reorder buttons.
 * Zero drag-gesture conflicts with mobile scrolling.
 */
export default function SortableExerciseList({
  items,
  formatTargetSummary,
  onEditItem,
  onReorder,
  showNumbers = false,
  compact = false,
  reorder = true,
}) {
  return (
    <div className="row-list" style={{ marginBlockEnd: compact ? '0.5rem' : '0.65rem' }}>
      {items.map((item, idx) => (
        <div
          key={item.id || `${item.name}-${idx}`}
          className="row-item"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            paddingBlock: '0.3rem',
          }}
        >
          <button
            type="button"
            onClick={() => onEditItem?.(item.id)}
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.6rem',
              minHeight: '46px',
              background: 'transparent',
              border: 0,
              padding: '0.25rem 0',
              textAlign: 'left',
              color: 'inherit',
              cursor: onEditItem ? 'pointer' : 'default',
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: compact ? '0.95rem' : '1.02rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                {showNumbers && (
                  <span className="muted num" style={{ fontSize: '0.88rem', minInlineSize: '1.35rem' }}>
                    {idx + 1}.
                  </span>
                )}
                <span>{getShortExerciseName(item.name)}</span>
                {item.supersetGroup && (
                  <span className="small" style={{ background: 'var(--signal-bg)', color: 'var(--signal)', padding: '0.08rem 0.4rem', borderRadius: '6px', fontWeight: 700 }}>
                    {String(item.supersetGroup).replace(/^SS/i, 'SS ')}
                  </span>
                )}
              </div>
              {!compact && item.movementsText && item.movementsText !== item.name && (
                <div className="small muted" style={{ marginBlockStart: '0.1rem' }}>
                  {item.movementsText}
                </div>
              )}
              {!compact && item.ambiguousReason && (
                <div className="small" style={{ color: 'var(--warn-text)' }}>
                  Check this: {item.ambiguousReason}
                </div>
              )}
            </div>
            {formatTargetSummary && !compact && (
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.18rem',
                  fontWeight: 700,
                  color: 'var(--muted)',
                  lineHeight: 1.05,
                  flexShrink: 0,
                }}
              >
                {formatTargetSummary(item)}
              </div>
            )}
          </button>

          {reorder && items.length > 1 && (
            <div style={{ display: 'inline-flex', gap: '0.18rem', flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`Move ${getShortExerciseName(item.name)} up`}
                disabled={idx === 0}
                onClick={() => {
                  triggerHaptic('setDone');
                  onReorder(idx, idx - 1);
                }}
                style={{ minInlineSize: '48px', minBlockSize: '48px', padding: 0 }}
              >
                <ArrowUp size={16} weight="bold" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`Move ${getShortExerciseName(item.name)} down`}
                disabled={idx === items.length - 1}
                onClick={() => {
                  triggerHaptic('setDone');
                  onReorder(idx, idx + 1);
                }}
                style={{ minInlineSize: '48px', minBlockSize: '48px', padding: 0 }}
              >
                <ArrowDown size={16} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
