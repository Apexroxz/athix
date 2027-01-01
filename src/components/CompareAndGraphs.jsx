import { useEffect, useMemo, useRef, useState } from 'react';
import '../lib/chartSetup.js';
import { Bar, Line } from 'react-chartjs-2';
import { ArrowUp, ArrowDown, Minus, PencilSimple, Trash, Copy, DotsThree } from '@phosphor-icons/react';
import { buildSessionComparison, computeWeekStreak, formatBodyweightSetLabel, getMovementTimeline } from '../lib/analytics.js';
import { detectReturnToBaseline } from '../lib/sportsScience.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertWeightFromKg } from '../lib/modalities.js';
import { formatSecondsToTime, getModalityMeta } from '../lib/modalities.js';
import { SessionSummaryCard } from './ShareCardButton.jsx';
import { computeAllTimePRs } from '../lib/personalRecords.js';

function Sparkline({ points, improved, declined }) {
  if (!points || points.length < 2) return null;
  const vals = points.slice(-8).map((p) => Number(p.value) || 0);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const w = 64;
  const h = 22;
  const pad = 3;
  const coords = vals.map((v, i) => {
    const x = pad + (i / (vals.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });
  const path = coords.map(([x, y]) => `${x},${y}`).join(' ');
  const [lastX, lastY] = coords[coords.length - 1];
  const stroke = improved ? 'var(--good)' : declined ? 'var(--muted)' : 'var(--accent)';
  return (
    <svg className="sparkline-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" points={path} />
      <circle cx={lastX} cy={lastY} r="2.4" fill={stroke} />
    </svg>
  );
}

export default function CompareAndGraphs({
  allSessions,
  allPrograms = [],
  selectedSessionId,
  athleteProfile,
  weightUnit,
  distUnit,
  onGoToLog,
  onNotify,
  onEditSession,
  onRepeatSession,
  onDeleteSession,
}) {
  const sortedSessions = useMemo(
    () => [...allSessions].sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0)),
    [allSessions]
  );

  const [activeId, setActiveId] = useState(selectedSessionId || sortedSessions[0]?.id || null);
  const [showAllPrs, setShowAllPrs] = useState(false);
  const allTimePrs = useMemo(() => computeAllTimePRs(allSessions), [allSessions]);
  const [chartView, setChartView] = useState('delta');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);
  const [expandedRow, setExpandedRow] = useState(null);

  useEffect(() => {
    setConfirmDelete(false);
  }, [activeId]);

  useEffect(() => {
    if (selectedSessionId) {
      setActiveId(selectedSessionId);
    } else if (!activeId && sortedSessions[0]?.id) {
      setActiveId(sortedSessions[0].id);
    }
  }, [selectedSessionId, sortedSessions]);

  const latestSession = useMemo(
    () => sortedSessions.find((s) => s.id === activeId) || sortedSessions[0] || null,
    [sortedSessions, activeId]
  );

  const [compareScope, setCompareScope] = useState('same_day');
  const dayFilter = useMemo(
    () =>
      compareScope === 'same_day' && latestSession
        ? { dayId: latestSession.dayId, dayTitle: latestSession.dayTitle }
        : null,
    [compareScope, latestSession]
  );

  const comparison = useMemo(
    () =>
      buildSessionComparison(latestSession, allSessions, weightUnit, distUnit, athleteProfile?.bodyweightKg || 0, {
        compareScope,
      }),
    [latestSession, allSessions, weightUnit, distUnit, athleteProfile, compareScope]
  );

  const allMovements = useMemo(() => {
    const names = new Set();
    for (const s of sortedSessions) {
      for (const item of s.items || []) {
        if (item.name) names.add(item.name);
      }
    }
    return [...names];
  }, [sortedSessions]);

  const [selectedMovement, setSelectedMovement] = useState('');
  const defaultTrendMovement = useMemo(() => {
    const withHistory = allMovements.find(
      (name) => getMovementTimeline(name, allSessions, weightUnit, distUnit).length >= 2
    );
    return withHistory || latestSession?.items?.[0]?.name || allMovements[0] || '';
  }, [allMovements, allSessions, weightUnit, distUnit, latestSession]);
  const effectiveMovement =
    selectedMovement && allMovements.includes(selectedMovement)
      ? selectedMovement
      : defaultTrendMovement;

  const timeline = useMemo(
    () =>
      effectiveMovement
        ? getMovementTimeline(effectiveMovement, allSessions, weightUnit, distUnit, { dayFilter })
        : [],
    [effectiveMovement, allSessions, weightUnit, distUnit, dayFilter]
  );

  const weekStreak = useMemo(() => computeWeekStreak(allSessions), [allSessions]);

  if (!latestSession) {
    return (
      <section>
        <h2 className="sheet-title">No sessions logged yet</h2>
        <p className="muted" style={{ marginBlockEnd: '1rem' }}>
          Log your first workout in Today to see percentage progress and trends.
        </p>
        {onGoToLog && (
          <button type="button" className="btn btn-primary" onClick={onGoToLog}>
            Go to Today →
          </button>
        )}
      </section>
    );
  }

  const comparedChartRows = comparison.rows.filter((r) => r.pctDelta !== null);
  const baselineCount = comparison.rows.length - comparedChartRows.length;
  const chartSourceRows = comparedChartRows.length > 0 ? comparedChartRows : [];
  const distinctUnits = new Set(chartSourceRows.map((r) => r.chartUnit).filter(Boolean));
  const usePctBars = distinctUnits.size > 1 && chartSourceRows.some((r) => r.pctDelta !== null);
  const shortLabel = (name) =>
    name
      .replace(/Barbell /i, '')
      .replace(/ - Medium Grip/i, '')
      .replace(/Dumbbell /i, 'DB ')
      .slice(0, 16);

  const barData = usePctBars
    ? {
        labels: chartSourceRows.map((r) => shortLabel(r.name)),
        datasets: [
          {
            label: '% Change vs. Previous',
            data: chartSourceRows.map((r) => r.pctDelta ?? 0),
            backgroundColor: chartSourceRows.map((r) =>
              (r.pctDelta ?? 0) >= 0 ? '#157A4B' : '#C9252D'
            ),
            borderRadius: 6,
          },
        ],
      }
    : {
        labels: chartSourceRows.map((r) => shortLabel(r.name)),
        datasets: [
          {
            label: comparison.previousSession ? `Previous (${comparison.previousSession.localDate})` : 'Previous',
            data: chartSourceRows.map((r) => r.prevChartVal),
            backgroundColor: 'rgba(84, 91, 110, 0.35)',
            borderRadius: 6,
          },
          {
            label: `Latest (${latestSession.localDate})`,
            data: chartSourceRows.map((r) => r.latestChartVal),
            backgroundColor: '#2F5BFF',
            borderRadius: 6,
          },
        ],
      };

  const lineData = {
    labels: timeline.map((pt) => {
      const [, m, d] = pt.date.split('-');
      return `${m}/${d}`;
    }),
    datasets: [
      {
        label: effectiveMovement,
        data: timeline.map((pt) => pt.value),
        borderColor: '#2F5BFF',
        backgroundColor: 'rgba(47, 91, 255, 0.14)',
        fill: true,
        tension: 0.25,
        pointRadius: 5,
        pointBackgroundColor: '#2F5BFF',
      },
    ],
  };

  const isPaceChart =
    chartView === 'delta'
      ? !usePctBars && comparison.rows.some((r) => r.chartUnit?.startsWith('min/'))
      : timeline[0]?.modality === 'running';

  const isIntegerTrend =
    chartView === 'trend' &&
    ['boxing', 'hiit', 'calisthenics'].includes(timeline[0]?.modality);

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 10, right: 12, bottom: 4, left: 4 } },
    plugins: {
      legend: {
        display: chartView === 'delta',
        labels: { color: '#71717a', boxWidth: 12 },
      },
    },
    scales: {
      x: {
        ticks: { color: '#71717a', maxRotation: 0, autoSkip: chartView !== 'delta' },
        grid: { display: false },
      },
      y: {
        grace: '15%',
        ticks: {
          color: '#71717a',
          precision: isIntegerTrend ? 0 : undefined,
          callback: (val) => {
            if (isPaceChart) return formatSecondsToTime(Number(val) * 60);
            if (chartView === 'delta' && usePctBars) return `${val > 0 ? '+' : ''}${val}%`;
            return val;
          },
        },
        grid: { color: 'rgba(113, 113, 122, 0.15)' },
      },
    },
  };

  const modMeta = getModalityMeta(latestSession.modality);
  const uniqueMods = new Set((latestSession.items || []).map((it) => it.itemModality || latestSession.modality).filter(Boolean));
  const sessionModLabel = uniqueMods.size > 1 ? `Hybrid (${uniqueMods.size} disciplines)` : modMeta.label;
  const overall = comparison.overallProgress;

  // Best improved row (clearest numeric gain) for the top-card "win" line.
  const bestWinRow = useMemo(() => {
    const improved = (comparison.rows || []).filter((r) => r.isImproved && typeof r.pctDelta === 'number' && r.pctDelta > 0);
    if (improved.length === 0) return null;
    return improved.reduce((best, r) => (r.pctDelta > best.pctDelta ? r : best), improved[0]);
  }, [comparison.rows]);

  const bestWin = bestWinRow ? `${getShortExerciseName(bestWinRow.name)} ${bestWinRow.deltaText}` : null;

  return (
    <section aria-labelledby="compare-heading">
      <div className="sheet-header" style={{ flexWrap: 'wrap', maxWidth: '100%' }}>
        <div style={{ minWidth: 0 }}>
          <h2 id="compare-heading" className="sheet-title">
            {latestSession.dayTitle}
          </h2>
          <p className="small muted">
            {sessionModLabel}
            {latestSession.effortZone ? ` · ${latestSession.effortZone}` : ''}
            {comparison.previousSession ? ` · Compared to ${comparison.previousSession.localDate}` : ''}
          </p>
        </div>

        <div className="toolbar" style={{ gap: '0.35rem', flexWrap: 'wrap', maxWidth: '100%', minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flex: '1 1 100%', minWidth: 0 }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Previous workout"
              disabled={sortedSessions.findIndex((s) => s.id === latestSession.id) >= sortedSessions.length - 1}
              onClick={() => {
                const idx = sortedSessions.findIndex((s) => s.id === latestSession.id);
                if (idx >= 0 && idx < sortedSessions.length - 1) setActiveId(sortedSessions[idx + 1].id);
              }}
              style={{ minInlineSize: '40px', minBlockSize: '44px', padding: 0, flexShrink: 0 }}
            >
              ‹
            </button>
            <label htmlFor="compare-session-select" className="visually-hidden">
              Select workout session
            </label>
            <select
              id="compare-session-select"
              className="single-line-select"
              value={latestSession.id}
              onChange={(e) => setActiveId(Number(e.target.value))}
              style={{ minWidth: 0, flex: '1 1 auto', maxWidth: '100%' }}
            >
              {sortedSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.localDate} — {s.dayTitle}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Next workout"
              disabled={sortedSessions.findIndex((s) => s.id === latestSession.id) <= 0}
              onClick={() => {
                const idx = sortedSessions.findIndex((s) => s.id === latestSession.id);
                if (idx > 0) setActiveId(sortedSessions[idx - 1].id);
              }}
              style={{ minInlineSize: '40px', minBlockSize: '44px', padding: 0, flexShrink: 0 }}
            >
              ›
            </button>
          </div>

          <div style={{ display: 'inline-flex', gap: '0.25rem' }} role="group" aria-label="Comparison scope">
            {[
              { id: 'same_day', label: 'Same day' },
              { id: 'all_days', label: 'All days' },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`seg-btn ${compareScope === sc.id ? 'active' : ''}`}
                aria-pressed={compareScope === sc.id}
                style={{ minBlockSize: '44px', padding: '0.25rem 0.65rem', fontSize: '0.82rem' }}
                onClick={() => setCompareScope(sc.id)}
              >
                {sc.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Edit this session"
            onClick={() => onEditSession(latestSession)}
          >
            <PencilSimple size={15} weight="bold" aria-hidden="true" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Session options"
            onClick={() => setConfirmDelete((prev) => !prev)}
          >
            <DotsThree size={16} weight="bold" aria-hidden="true" />
            <span>Options</span>
          </button>
        </div>
        {confirmDelete && (
          <div className="bento-card" style={{ marginBlockStart: '0.65rem', display: 'grid', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: '0.95rem' }}>Session Options</strong>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(false)}>
                Close
              </button>
            </div>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                setConfirmDelete(false);
                await onRepeatSession?.(latestSession);
              }}
            >
              <span>Do again today</span>
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const lines = [
                  `ATHIX · ${latestSession.dayTitle} (${latestSession.localDate})`,
                  overall?.headline ? `${overall.headline}` : '',
                  ...comparison.rows.map((r) => `- ${getShortExerciseName(r.name)}: ${r.latestText}${r.pctText ? ` (${r.pctText})` : ''}`),
                ].filter(Boolean);
                const text = lines.join('\n');
                try {
                  if (navigator.share) {
                    await navigator.share({ title: `Athix — ${latestSession.dayTitle}`, text });
                    onNotify?.('Shared workout summary.');
                    setConfirmDelete(false);
                    return;
                  }
                } catch {
                  // fallback to clipboard
                }
                try {
                  await navigator.clipboard?.writeText(text);
                  onNotify?.('Copied workout summary for your trainer.');
                } catch {
                  // ignore
                }
                setConfirmDelete(false);
              }}
            >
              <Copy size={16} weight="bold" aria-hidden="true" />
              <span>Copy Summary for Trainer</span>
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                setConfirmDelete('ask');
              }}
            >
              <Trash size={16} weight="bold" aria-hidden="true" />
              <span>Delete Session</span>
            </button>
            {confirmDelete === 'ask' && (
              <div style={{ paddingTop: '0.5rem', borderTop: '1px solid var(--border)' }}>
                <p className="small muted" style={{ marginBlockEnd: '0.5rem' }}>
                  Delete this session permanently? It will be removed from Compare, Wrap, PRs, and streaks.
                </p>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="button" className="btn" onClick={() => setConfirmDelete(true)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      setConfirmDelete(false);
                      onDeleteSession(latestSession.id);
                    }}
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {overall && (
        <div
          className="bento-card"
          style={{
            background: 'var(--surface)',
            color: 'var(--text)',
            border: '1px solid var(--border-strong)',
            marginBlockEnd: '0.85rem',
          }}
        >
          {comparison.previousSession ? (
            <>
              <div
                style={{
                  fontSize: '1.1rem',
                  fontWeight: 600,
                  marginBlockEnd: '0.2rem',
                }}
              >
                {overall.direction === 'up'
                  ? (bestWin ? `${bestWin} since last time.` : 'Progress since last time.')
                  : overall.direction === 'down' || (overall.improvedCount === 0 && overall.declinedCount > 0)
                  ? 'Lighter today. It still counts.'
                  : overall.isHybrid
                  ? 'Mixed day — compare each sport below.'
                  : 'Held steady.'}
              </div>
              {detectReturnToBaseline(latestSession, allSessions, { gapThresholdDays: 14 })?.isComeback && (
                <div className="small muted" style={{ marginBlockEnd: '0.2rem' }}>
                  Good to have you back.
                </div>
              )}
              {overall.direction !== 'up' && bestWin && (
                <div style={{ fontSize: '0.95rem', opacity: 0.9, marginBlockEnd: '0.2rem' }}>
                  Best win: <strong>{bestWin}</strong>
                </div>
              )}
              <div style={{ fontSize: '0.95rem', opacity: 0.85 }}>
                {`${overall.improvedCount} up · ${overall.matchedCount} held · ${overall.declinedCount} lighter`}
              </div>
              {overall.exceptionSummary && (
                <div className="small muted" style={{ marginBlockStart: '0.3rem' }}>
                  {overall.exceptionSummary}
                </div>
              )}
              {overall.smartNextTarget ? (
                <div className="small muted" style={{ marginBlockStart: '0.35rem' }}>
                  Next target: {overall.smartNextTarget}
                </div>
              ) : null}
              {overall.consistencyMessage ? (
                <div className="small muted" style={{ marginBlockStart: '0.3rem' }}>
                  {overall.consistencyMessage}
                </div>
              ) : null}
              {overall.repRangeNote ? (
                <div className="small muted" style={{ marginBlockStart: '0.3rem' }}>
                  {overall.repRangeNote}
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div style={{ fontSize: '1.05rem', opacity: 0.95 }}>
                Done. You showed up. Repeat this session to compare next time.
              </div>
              {detectReturnToBaseline(latestSession, allSessions, { gapThresholdDays: 14 })?.isComeback && (
                <div className="small muted" style={{ marginBlockStart: '0.25rem' }}>
                  Good to have you back.
                </div>
              )}
            </>
          )}
          {overall.isHybrid && overall.disciplineRollups?.length > 1 && (
            <div className="rollup-chips" style={{ marginBlockStart: '0.5rem' }}>
              {overall.disciplineRollups.map((r) => (
                <span key={r.key} className={`rollup-chip ${r.direction}`} style={{ background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border-strong)' }}>
                  <span>{r.label}</span>
                  <strong className="num">{r.pctText}</strong>
                </span>
              ))}
            </div>
          )}
          {comparison.contextAlerts?.length > 0 && (
            <div style={{ display: 'grid', gap: '0.25rem', marginBlockStart: '0.5rem' }}>
              {comparison.contextAlerts.map((alert, idx) => (
                <p key={idx} className="small muted" style={{ margin: 0 }}>
                  {alert}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      <SessionSummaryCard
        session={latestSession}
        rows={comparison.rows}
        athleteProfile={athleteProfile}
        allSessions={allSessions}
        weekStreak={weekStreak}
        weightUnit={weightUnit}
        distUnit={distUnit}
        defaultExpanded={Boolean(selectedSessionId && latestSession?.id === selectedSessionId)}
        onNotify={onNotify}
      />

      {timeline.length >= 3 && (() => {
        const recent6 = timeline.slice(-6);
        const firstVal = Number(recent6[0]?.value) || 0;
        const lastVal = Number(recent6[recent6.length - 1]?.value) || 0;
        const gain = Number((lastVal - firstVal).toFixed(1));
        const maxVal = Math.max(...recent6.map((p) => Number(p.value) || 0), 1);
        return (
          <div className="bento-card" style={{ marginBlockEnd: '0.85rem' }} aria-label="Your journey">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', marginBlockEnd: '0.5rem' }}>
              <strong style={{ fontSize: '0.95rem' }}>
                Your journey · {getShortExerciseName(effectiveMovement)}
              </strong>
              {gain > 0 && (
                <span className="small" style={{ color: 'var(--good)', fontWeight: 600 }}>
                  +{gain} {recent6[0]?.unit || weightUnit} over {recent6.length} sessions
                </span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.4rem', height: '56px' }}>
              {recent6.map((pt, idx) => {
                const v = Number(pt.value) || 0;
                const pct = Math.max(16, Math.round((v / maxVal) * 100));
                const isLast = idx === recent6.length - 1;
                return (
                  <div key={`${pt.date}-${idx}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem', height: '100%', justifyContent: 'flex-end' }}>
                    <div
                      title={`${pt.date}: ${v} ${pt.unit || weightUnit}`}
                      style={{
                        width: '100%',
                        height: `${pct}%`,
                        borderRadius: '6px 6px 3px 3px',
                        background: isLast ? 'var(--signal)' : 'var(--border-strong)',
                      }}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      <div className="bento-card" style={{ padding: '0.4rem 1rem' }} aria-label={`Previous vs. Latest (${latestSession.localDate})`}>
        {comparison.rows.map((row, i) => {
          const prevRow = i > 0 ? comparison.rows[i - 1] : null;
          const showGroupHead =
            comparison.disciplineRollups?.length > 1 &&
            (i === 0 || prevRow?.disciplineKey !== row.disciplineKey);
          const sparkPoints = getMovementTimeline(row.rawName || row.name, allSessions, weightUnit, distUnit, { dayFilter });

          const latestMatchItem = (latestSession?.items || []).find(
            (it) => (it.name || '').toLowerCase() === (row.rawName || row.name || '').toLowerCase()
          );

          const formatBestSet = (sessionObj) => {
            const matchItem = (sessionObj?.items || []).find(
              (it) => (it.name || '').toLowerCase() === (row.rawName || row.name || '').toLowerCase()
            );
            if (matchItem?.skipped) return null;
            const working = (matchItem?.sets || []).filter((s) => !s.isWarmup);
            if (!working.length) return null;
            const best = working.reduce((a, b) => {
              const aw = Number(a.weightKg) || 0;
              const bw = Number(b.weightKg) || 0;
              if (bw !== aw) return bw > aw ? b : a;
              return (Number(b.reps) || 0) > (Number(a.reps) || 0) ? b : a;
            }, working[0]);
            const w = convertWeightFromKg(Number(best.weightKg) || 0, weightUnit);
            const rawReps = best.reps;
            const isNamedReps = rawReps === 'AMRAP' || rawReps === 'max';
            const repLabel = matchItem?.isTimedHold ? `${rawReps || 0}s hold` : `${rawReps ?? 0}`;
            if (matchItem?.isBodyweight) {
              const bwLabel = formatBodyweightSetLabel(best.weightKg, weightUnit);
              return `${bwLabel} × ${repLabel}`;
            }
            if (w > 0) {
              const weightLabel = matchItem?.isAddedWeight ? `+${w} ${weightUnit}` : `${w} ${weightUnit}`;
              const pctLabel = matchItem?.targetPercent != null ? ` @ ${matchItem.targetPercent}%` : '';
              return `${weightLabel} × ${repLabel}${pctLabel}`;
            }
            if (w < 0) {
              return `${w} ${weightUnit} × ${repLabel}`;
            }
            if (matchItem?.targetPercent != null) {
              return `${repLabel} @ ${matchItem.targetPercent}%`;
            }
            if (matchItem?.isTimedHold || isNamedReps) return repLabel;
            return `${rawReps || 0} reps`;
          };

          const prevBest = comparison.previousSession ? formatBestSet(comparison.previousSession) : null;
          const currBest = formatBestSet(latestSession);
          const isSameDelta = !row.isImproved && !row.isDeclined;

          const prevMatchItem = comparison.previousSession?.items?.find(
            (it) => (it.name || '').toLowerCase() === (row.rawName || row.name || '').toLowerCase()
          );
          const currentSets = (latestMatchItem?.sets || []).filter((s) => !s.isWarmup);
          const prevSets = (prevMatchItem?.sets || []).filter((s) => !s.isWarmup);

          const last5Trend = (pts) => {
            if (!pts || pts.length < 2) return null;
            const first = Number(pts[0].value) || 0;
            const last = Number(pts[pts.length - 1].value) || 0;
            const diff = last - first;
            return `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} ${row.chartUnit || weightUnit} vs ${pts.length} sessions ago`;
          };

          const rowVolume = row.volumeKg != null ? convertWeightFromKg(row.volumeKg, weightUnit) : 0;
          const rowBestSet = row.bestSet ? `${convertWeightFromKg(row.bestSet.weightKg, weightUnit)} × ${row.bestSet.reps}` : null;
          const rowE1rm = row.est1RMKg != null ? convertWeightFromKg(row.est1RMKg, weightUnit) : 0;

          return (
            <div key={`${row.name}-${i}`} onClick={() => setExpandedRow(expandedRow === row.name ? null : row.name)} style={{ cursor: 'pointer' }}>
              {showGroupHead && (
                <div className="discipline-group-head">
                  <span>{row.disciplineLabel}</span>
                </div>
              )}
              <div className="compare-row">
                <div className="compare-row-top">
                  <div className="compare-row-title">
                    <span className="compare-name">{getShortExerciseName(row.name)}</span>
                    {latestMatchItem?.supersetGroup && (
                      <span className="pill" style={{ fontSize: '0.78rem', padding: '0.15rem 0.5rem' }}>
                        {String(latestMatchItem.supersetGroup).replace(/^SS/i, 'SS ')}
                      </span>
                    )}
                    {row.isPr && <span className="pr-pill">PR</span>}
                  </div>
                  {comparison.previousSession && (
                    <div className="compare-row-metrics">
                      {!row.skipped && <Sparkline points={sparkPoints} improved={row.isImproved} declined={row.isDeclined} />}
                      <span className={`delta ${row.isImproved ? 'good' : 'neutral'}`}>
                        {row.isImproved && <ArrowUp size={13} aria-hidden="true" />}
                        {row.isDeclined && <ArrowDown size={13} aria-hidden="true" />}
                        {row.skipped ? (
                          'Skipped'
                        ) : !row.prevDate ? (
                          'Baseline'
                        ) : row.isImproved ? (
                          `Up · ${row.deltaText}`
                        ) : row.isDeclined ? (
                          `${row.modality === 'running' || row.modality === 'cardio' ? 'Slower' : 'Lighter'} · ${row.deltaText}`
                        ) : /^not compared:/i.test(String(row.deltaText || '')) ? (
                          row.deltaText
                        ) : (
                          'Held'
                        )}
                      </span>
                    </div>
                  )}
                </div>

                <div className="compare-row-sub">
                  {row.skipped ? (
                    !comparison.previousSession ? <span className="muted">Skipped</span> : null
                  ) : currBest && prevBest ? (
                    <span className="num">
                      <span className="muted">{prevBest} → </span>
                      <strong>{currBest}</strong>
                    </span>
                  ) : currBest ? (
                    <span className="num compare-latest">
                      <strong>{currBest}</strong>
                    </span>
                  ) : (
                    <>
                      {row.prevDate && (
                        <span className="muted num">
                          {row.prevText} →{' '}
                        </span>
                      )}
                      <span className="num compare-latest">
                        <strong>{row.latestText}</strong>
                      </span>
                    </>
                  )}
                </div>

                {latestMatchItem?.movementsText && (
                  <div className="small muted" style={{ marginBlockStart: '0.2rem' }}>
                    {latestMatchItem.movementsText}
                  </div>
                )}
                {row.contextNote && (
                  <div className="small muted" style={{ marginBlockStart: '0.2rem' }}>
                    {row.contextNote}
                  </div>
                )}

                {expandedRow === row.name && comparison.previousSession && !row.skipped && (
                  <div className="compare-row-details">
                    {!['running', 'cardio', 'boxing', 'hiit', 'crossfit', 'mobility'].includes(row.modality) && (
                      <div className="details-section" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 1.1rem', fontSize: '0.88rem' }}>
                        <span>
                          <span className="muted">Total lifted </span>
                          <strong className="num">{rowVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} {weightUnit}</strong>
                        </span>
                        {rowBestSet && (
                          <span>
                            <span className="muted">Best set </span>
                            <strong className="num">{rowBestSet}</strong>
                          </span>
                        )}
                        <span>
                          <span className="muted">Estimated max </span>
                          <strong className="num">{rowE1rm.toLocaleString(undefined, { maximumFractionDigits: 0 })} {weightUnit}</strong>
                        </span>
                      </div>
                    )}
                    {currentSets.length > 0 && (
                      <div className="details-section">
                        <div className="details-title">Set by set vs {row.prevDate || 'previous'}</div>
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                          {currentSets.map((set, si) => {
                            const p = prevSets[si];
                            return (
                              <div key={si} className="set-pair" style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                                <span className="small muted">Set {si + 1}</span>
                                <span className="num">
                                  {convertWeightFromKg(Number(set.weightKg) || 0, weightUnit)} × {set.reps}
                                  {p && (
                                    <span className="muted" style={{ fontSize: '0.75rem' }}>
                                      {' '}(was {convertWeightFromKg(Number(p.weightKg) || 0, weightUnit)} × {p.reps})
                                    </span>
                                  )}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="details-section">
                      <div className="details-title">Recent trend</div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBlockStart: '0.25rem' }}>
                        <Sparkline points={row.last5} improved={row.isImproved} declined={row.isDeclined} />
                        <span className="small muted">{last5Trend(row.last5) || '—'}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {latestSession.notes && (
        <p className="small muted" style={{ marginBlockStart: '0.75rem' }}>
          Note: &ldquo;{latestSession.notes}&rdquo;
        </p>
      )}

      {latestSession.photos?.length > 0 && (
        <div style={{ marginBlockStart: '0.65rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowPhotos((v) => !v)}
          >
            {showPhotos ? 'Hide Session Photos' : `View Session Photos (${latestSession.photos.length})`}
          </button>
          {showPhotos && (
            <div className="session-photo-grid" style={{ marginBlockStart: '0.45rem' }}>
              {latestSession.photos.map((ph) => (
                <div key={ph.id} className="session-photo-card">
                  <img src={ph.dataUrl} alt="Saved workout" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div style={{ marginBlockStart: '1.75rem' }}>
        <div className="sheet-header" style={{ marginBlockEnd: '0.5rem' }}>
          <div className="day-strip" style={{ marginBlockEnd: 0 }}>
            <button
              type="button"
              className={`seg-btn ${chartView === 'delta' ? 'active' : ''}`}
              onClick={() => setChartView('delta')}
            >
              Session Delta
            </button>
            <button
              type="button"
              className={`seg-btn ${chartView === 'trend' ? 'active' : ''}`}
              onClick={() => setChartView('trend')}
            >
              Movement Trend
            </button>
          </div>

          {chartView === 'trend' && (
            <div>
              <label htmlFor="movement-trend-select" className="visually-hidden">
                Select movement
              </label>
              <select
                id="movement-trend-select"
                className="single-line-select"
                value={effectiveMovement}
                onChange={(e) => setSelectedMovement(e.target.value)}
                style={{ width: 'auto', maxWidth: '240px', fontSize: '0.84rem' }}
              >
                {allMovements.map((m) => (
                  <option key={m} value={m}>
                    {getShortExerciseName(m)}
                  </option>
                ))}
              </select>

          <div style={{ display: 'inline-flex', gap: '0.25rem' }} role="group" aria-label="Comparison scope">
            {[
              { id: 'same_day', label: 'Same day' },
              { id: 'all_days', label: 'All days' },
            ].map((sc) => (
              <button
                key={sc.id}
                type="button"
                className={`seg-btn ${compareScope === sc.id ? 'active' : ''}`}
                aria-pressed={compareScope === sc.id}
                style={{ minBlockSize: '44px', padding: '0.25rem 0.65rem', fontSize: '0.82rem' }}
                onClick={() => setCompareScope(sc.id)}
              >
                {sc.label}
              </button>
            ))}
          </div>
            </div>
          )}
        </div>

        <div className="bento-card">
          <div className="chart-box">
            {chartView === 'delta' ? (
              chartSourceRows.length > 0 ? (
                <Bar data={barData} options={chartOptions} />
              ) : (
                <p className="small muted" style={{ paddingBlock: '2rem', textAlign: 'center' }}>
                  First time logged — repeat this workout next time to see your % progress.
                </p>
              )
            ) : timeline.length > 1 ? (
              <Line data={lineData} options={chartOptions} />
            ) : (
              <p className="small muted" style={{ paddingBlock: '2rem', textAlign: 'center' }}>
                {timeline.length === 1
                  ? 'Logged once — log 1 more session to plot a trend line.'
                  : 'Not enough sessions for this movement yet.'}
              </p>
            )}
          </div>
          {chartView === 'delta' && baselineCount > 0 && chartSourceRows.length > 0 && (
            <p className="small muted" style={{ marginBlockStart: '0.45rem', marginBlockEnd: 0 }}>
              {baselineCount} new baseline movement{baselineCount > 1 ? 's' : ''} omitted from chart to avoid fake spikes.
            </p>
          )}
          {chartView === 'trend' && timeline.length >= 2 && (() => {
            const minDate = timeline[0]?.date;
            const maxDate = timeline[timeline.length - 1]?.date;
            const switches = (allPrograms || []).filter(
              (p) => p?.localDate && p.localDate >= minDate && p.localDate <= maxDate
            );
            if (switches.length === 0) return null;
            return (
              <p className="small muted" style={{ marginBlockStart: '0.45rem', marginBlockEnd: 0 }}>
                {switches
                  .slice(-2)
                  .map((p) => `Plan switched: ${p.name} v${p.version} (${p.localDate})`)
                  .join(' · ')}
              </p>
            );
          })()}
        </div>
      </div>

      {(allTimePrs.lifting.length > 0 || allTimePrs.bodyweight.length > 0 || allTimePrs.endurance.longestRun || allTimePrs.endurance.mostBoxingRounds) && (
        <div className="bento-card" style={{ marginBlockStart: '0.85rem' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ width: '100%', justifyContent: 'space-between', paddingInline: 0 }}
            aria-expanded={showAllPrs}
            onClick={() => setShowAllPrs((v) => !v)}
          >
            <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>
              All-Time PRs ({allTimePrs.lifting.length + allTimePrs.bodyweight.length})
            </span>
            <span>{showAllPrs ? '−' : '+'}</span>
          </button>
          {showAllPrs && (
            <div style={{ display: 'grid', gap: '0.45rem', marginBlockStart: '0.55rem' }}>
              {allTimePrs.lifting.slice(0, 12).map((pr) => (
                <div key={pr.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', borderBlockEnd: '1px solid var(--border)', paddingBlockEnd: '0.35rem' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {pr.label}
                  </span>
                  <span className="small num" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {convertWeightFromKg(pr.weightKg, weightUnit)}{weightUnit} × {pr.reps} · <span className="muted">est {convertWeightFromKg(pr.est1RMKg, weightUnit)}</span>
                  </span>
                </div>
              ))}
              {allTimePrs.bodyweight.slice(0, 8).map((pr) => (
                <div key={pr.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', borderBlockEnd: '1px solid var(--border)', paddingBlockEnd: '0.35rem' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{pr.label}</span>
                  <span className="small num" style={{ whiteSpace: 'nowrap' }}>
                    {pr.isHold ? `${formatSecondsToTime(pr.value)} hold` : `${pr.value} reps`}
                  </span>
                </div>
              ))}
              {allTimePrs.endurance.longestRun && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Longest Run</span>
                  <span className="small num">
                    {allTimePrs.endurance.longestRun.distanceKm.toFixed(1)} km ({allTimePrs.endurance.longestRun.date})
                  </span>
                </div>
              )}
              {allTimePrs.endurance.mostBoxingRounds && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>Most Boxing Rounds</span>
                  <span className="small num">
                    {allTimePrs.endurance.mostBoxingRounds.rounds} rds ({allTimePrs.endurance.mostBoxingRounds.date})
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {onGoToLog && (
        <div style={{ marginBlockStart: '1rem' }}>
          <button type="button" className="btn btn-primary" style={{ width: '100%' }} onClick={onGoToLog}>
            Done · Back to Today
          </button>
        </div>
      )}
    </section>
  );
}
