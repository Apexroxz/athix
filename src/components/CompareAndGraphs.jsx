import { useEffect, useMemo, useState } from 'react';
import { Bar, Line } from 'react-chartjs-2';
import { ArrowUp, ArrowDown, Minus, PencilSimple, Trash, Copy } from '@phosphor-icons/react';
import { buildSessionComparison, computeSessionEffortScore, getMovementTimeline } from '../lib/analytics.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { formatSecondsToTime, getModalityMeta } from '../lib/modalities.js';
import ShareCardButton from './ShareCardButton.jsx';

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
  const stroke = improved ? 'var(--good)' : declined ? 'var(--bad)' : 'var(--accent)';
  return (
    <svg className="sparkline-svg" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" points={path} />
      <circle cx={lastX} cy={lastY} r="2.4" fill={stroke} />
    </svg>
  );
}

export default function CompareAndGraphs({
  allSessions,
  selectedSessionId,
  athleteProfile,
  weightUnit,
  distUnit,
  onGoToLog,
  onNotify,
  onEditSession,
  onDeleteSession,
}) {
  const sortedSessions = useMemo(
    () => [...allSessions].sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0)),
    [allSessions]
  );

  const [activeId, setActiveId] = useState(selectedSessionId || sortedSessions[0]?.id || null);
  const [chartView, setChartView] = useState('delta');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);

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

  const comparison = useMemo(
    () => buildSessionComparison(latestSession, allSessions, weightUnit, distUnit),
    [latestSession, allSessions, weightUnit, distUnit]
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
  const effectiveMovement =
    selectedMovement && allMovements.includes(selectedMovement)
      ? selectedMovement
      : latestSession?.items?.[0]?.name || allMovements[0] || '';

  const timeline = useMemo(
    () => (effectiveMovement ? getMovementTimeline(effectiveMovement, allSessions, weightUnit, distUnit) : []),
    [effectiveMovement, allSessions, weightUnit, distUnit]
  );

  const effortScore = useMemo(() => computeSessionEffortScore(latestSession), [latestSession]);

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
              (r.pctDelta ?? 0) >= 0 ? 'rgba(22, 163, 74, 0.85)' : 'rgba(220, 38, 38, 0.82)'
            ),
            borderRadius: 2,
          },
        ],
      }
    : {
        labels: chartSourceRows.map((r) => shortLabel(r.name)),
        datasets: [
          {
            label: comparison.previousSession ? `Previous (${comparison.previousSession.localDate})` : 'Previous',
            data: chartSourceRows.map((r) => r.prevChartVal),
            backgroundColor: 'rgba(156, 149, 137, 0.5)',
            borderRadius: 2,
          },
          {
            label: `Latest (${latestSession.localDate})`,
            data: chartSourceRows.map((r) => r.latestChartVal),
            backgroundColor: '#ff5a14',
            borderRadius: 2,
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
        borderColor: '#ff5a14',
        backgroundColor: 'rgba(255, 90, 20, 0.14)',
        fill: true,
        tension: 0.25,
        pointRadius: 5,
        pointBackgroundColor: '#ff5a14',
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
        ticks: { color: '#71717a', maxRotation: 0, autoSkip: true },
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

  return (
    <section aria-labelledby="compare-heading">
      <div className="sheet-header">
        <div>
          <h2 id="compare-heading" className="sheet-title">
            {latestSession.dayTitle}
          </h2>
          <p className="small muted">
            {sessionModLabel}
            {latestSession.effortZone ? ` · ${latestSession.effortZone}` : ''} · Effort {effortScore}/100 ·{' '}
            {comparison.previousSession
              ? `Compared to ${comparison.previousSession.localDate}`
              : 'First workout logged'}
          </p>
        </div>

        <div className="toolbar" style={{ gap: '0.25rem', flexWrap: 'nowrap', maxWidth: '100%' }}>
          <label htmlFor="compare-session-select" className="visually-hidden">
            Select workout session
          </label>
          <select
            id="compare-session-select"
            className="single-line-select"
            value={latestSession.id}
            onChange={(e) => setActiveId(Number(e.target.value))}
            style={{ minWidth: 0, flex: '1 1 auto', maxWidth: '250px', fontSize: '0.84rem' }}
          >
            {sortedSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.localDate} — {s.dayTitle}
              </option>
            ))}
          </select>

          <ShareCardButton session={latestSession} overall={overall} rows={comparison.rows} athleteProfile={athleteProfile} onNotify={onNotify} />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Share or copy workout summary for trainer"
            title="Send summary to trainer"
            onClick={async () => {
              const lines = [
                `ATHIX · ${latestSession.dayTitle} (${latestSession.localDate})`,
                overall?.headline ? `${overall.headline}` : '',
                ...comparison.rows.map((r) => `- ${r.name}: ${r.latestText}${r.pctText ? ` (${r.pctText})` : ''}`),
              ].filter(Boolean);
              const text = lines.join('\n');
              try {
                if (navigator.share) {
                  await navigator.share({ title: `Athix — ${latestSession.dayTitle}`, text });
                  onNotify?.('Shared workout summary.');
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
            }}
          >
            <Copy size={15} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Edit this session"
            onClick={() => onEditSession(latestSession)}
          >
            <PencilSimple size={15} weight="bold" aria-hidden="true" />
          </button>
          {confirmDelete ? (
            <>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  setConfirmDelete(false);
                  onDeleteSession(latestSession.id);
                }}
              >
                Confirm delete
              </button>
              <button type="button" className="text-link" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Delete this session"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash size={15} weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {overall && (
        <div className={`progress-summary ${overall.direction}`}>
          <div style={{ minWidth: 0, flex: '1 1 auto' }}>
            <div className="small muted">{comparison.previousSession ? 'Overall Session Change' : 'First Session'}</div>
            <div className="small">
              {comparison.previousSession
                ? overall.headline
                : 'Baseline saved — repeat this workout next time to see your % progress.'}
            </div>
            {overall.isHybrid && overall.disciplineRollups?.length > 1 && (
              <div className="rollup-chips">
                {overall.disciplineRollups.map((r) => (
                  <span key={r.key} className={`rollup-chip ${r.direction}`}>
                    <span>{r.label}</span>
                    <strong className="num">{r.pctText}</strong>
                  </span>
                ))}
              </div>
            )}
          </div>

          {comparison.previousSession && (
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div className="progress-pct">
                {overall.direction === 'up' && <ArrowUp size={18} aria-hidden="true" />}
                {overall.direction === 'down' && <ArrowDown size={18} aria-hidden="true" />}
                {overall.direction === 'flat' && <Minus size={18} aria-hidden="true" />}
                <span>{overall.pctText}</span>
              </div>
              {overall.totalCompared > 0 && (
                <div className="small muted num">
                  {overall.improvedCount} up · {overall.declinedCount} down · {overall.matchedCount} same
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="compare-list" aria-label={`Previous vs. Latest (${latestSession.localDate})`}>
        {comparison.rows.map((row, i) => {
          const prevRow = i > 0 ? comparison.rows[i - 1] : null;
          const showGroupHead =
            comparison.disciplineRollups?.length > 1 &&
            (i === 0 || prevRow?.disciplineKey !== row.disciplineKey);
          const sparkPoints = getMovementTimeline(row.rawName || row.name, allSessions, weightUnit, distUnit);

          return (
            <div key={i}>
              {showGroupHead && (
                <div className="discipline-group-head">
                  <span>{row.disciplineLabel}</span>
                </div>
              )}
              <div className="compare-row">
                <div className="compare-row-top">
                  <div className="compare-row-title">
                    <span className="compare-name">{getShortExerciseName(row.name)}</span>
                    {row.isPr && <span className="pr-pill">PR</span>}
                  </div>
                  {comparison.previousSession && (
                    <div className="compare-row-metrics">
                      <Sparkline points={sparkPoints} improved={row.isImproved} declined={row.isDeclined} />
                      <span className={`delta ${row.isImproved ? 'good' : row.isDeclined ? 'bad' : 'neutral'}`}>
                        {row.isImproved && <ArrowUp size={13} aria-hidden="true" />}
                        {row.isDeclined && <ArrowDown size={13} aria-hidden="true" />}
                        {!row.isImproved && !row.isDeclined && <Minus size={13} aria-hidden="true" />}
                        {row.deltaText}
                        {row.pctText ? ` (${row.pctText})` : ''}
                      </span>
                    </div>
                  )}
                </div>

                <div className="compare-row-sub">
                  {row.prevDate && (
                    <span className="muted num">
                      Prev: {row.prevText} ({row.prevDate})
                    </span>
                  )}
                  <span className="num compare-latest">
                    {row.prevDate ? 'Now: ' : ''}<strong>{row.latestText}</strong>
                  </span>
                </div>

                {row.contextNote && (
                  <div className="small muted" style={{ marginBlockStart: '0.2rem' }}>
                    {row.contextNote}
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
                    {m}
                  </option>
                ))}
              </select>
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
        </div>
      </div>
    </section>
  );
}
