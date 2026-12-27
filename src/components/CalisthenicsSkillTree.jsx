import { useMemo, useState } from 'react';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import { computeSkillTreeProgress } from '../lib/calisthenicsTree.js';

export default function CalisthenicsSkillTree({ allSessions }) {
  const [open, setOpen] = useState(false);
  const trees = useMemo(() => computeSkillTreeProgress(allSessions), [allSessions]);
  const totalUnlocked = trees.reduce((sum, t) => sum + t.unlockedCount, 0);
  const totalNodes = trees.reduce((sum, t) => sum + t.totalCount, 0);
  if (totalUnlocked === 0) return null;

  return (
    <div className="bento-card" style={{ marginBlockStart: '0.85rem', paddingBlock: '0.65rem' }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'transparent',
          border: 0,
          padding: '0.2rem 0',
          color: 'inherit',
          cursor: 'pointer',
          fontWeight: 700,
          fontSize: '0.98rem',
        }}
      >
        <span>Skill Tree</span>
        <span className="small muted num" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          {totalUnlocked}/{totalNodes} logged
          {open ? <CaretDown size={15} weight="bold" aria-hidden="true" /> : <CaretRight size={15} weight="bold" aria-hidden="true" />}
        </span>
      </button>

      {open && (
        <div style={{ marginBlockStart: '0.65rem', display: 'grid', gap: '0.85rem' }}>
          {trees.map((tree) => {
            const nodeW = 86;
            const gap = 22;
            const svgW = tree.nodes.length * nodeW + (tree.nodes.length - 1) * gap + 8;
            return (
              <div key={tree.id} style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBlockEnd: '0.3rem' }}>
                  <strong className="small">{tree.label}</strong>
                  <span className="small muted num">
                    {tree.unlockedCount}/{tree.totalCount}
                  </span>
                </div>
                <div
                  style={{
                    maxWidth: '100%',
                    overflowX: 'auto',
                    WebkitOverflowScrolling: 'touch',
                    paddingBlockEnd: '0.15rem',
                    paddingInlineEnd: tree.nodes.length > 3 ? '1.5rem' : 0,
                    WebkitMaskImage:
                      tree.nodes.length > 3
                        ? 'linear-gradient(to right, #000 calc(100% - 28px), transparent 100%)'
                        : 'none',
                    maskImage:
                      tree.nodes.length > 3
                        ? 'linear-gradient(to right, #000 calc(100% - 28px), transparent 100%)'
                        : 'none',
                  }}
                >
                  <svg
                    width={svgW}
                    height={56}
                    viewBox={`0 0 ${svgW} 56`}
                    role="img"
                    aria-label={`${tree.label} progression tree`}
                    style={{ display: 'block' }}
                  >
                    {tree.nodes.map((node, i) => {
                      const x = 4 + i * (nodeW + gap);
                      const nextLogged = tree.nodes[i + 1]?.logged;
                      return (
                        <g key={node.id}>
                          {i < tree.nodes.length - 1 && (
                            <line
                              x1={x + nodeW}
                              y1={28}
                              x2={x + nodeW + gap}
                              y2={28}
                              stroke={node.logged && nextLogged ? 'var(--signal)' : 'var(--border-strong)'}
                              strokeWidth="2"
                            />
                          )}
                          <rect
                            x={x}
                            y={6}
                            width={nodeW}
                            height={44}
                            rx={8}
                            fill={node.logged ? 'var(--signal-bg)' : 'var(--bg)'}
                            stroke={node.logged ? 'var(--signal)' : 'var(--border-strong)'}
                            strokeWidth={node.logged ? '2' : '1'}
                          />
                          <text
                            x={x + nodeW / 2}
                            y={node.bestText ? 25 : 32}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="700"
                            fill="var(--text)"
                            style={{ fontFamily: 'var(--font-sans)' }}
                          >
                            {node.label}
                          </text>
                          {node.bestText && (
                            <text
                              x={x + nodeW / 2}
                              y={41}
                              textAnchor="middle"
                              fontSize="10"
                              fontWeight="600"
                              fill="var(--signal)"
                              style={{ fontFamily: 'var(--font-sans)' }}
                            >
                              {node.bestText}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
