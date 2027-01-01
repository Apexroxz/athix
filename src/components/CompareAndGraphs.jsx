import { useEffect, useMemo, useRef, useState } from 'react';
import '../lib/chartSetup.js';
import { Line } from 'react-chartjs-2';
import { CaretDown, CaretLeft, CaretRight, CaretUp, Copy, DotsThree, PencilSimple, Repeat, Trash } from '@phosphor-icons/react';
import { buildSessionComparison, computeWeekStreak, getMovementTimeline } from '../lib/analytics.js';
import { detectReturnToBaseline } from '../lib/sportsScience.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertWeightFromKg, formatSecondsToTime, plainDayTitle } from '../lib/modalities.js';
import { formatBestSet, isHoldItem, isLiftModality, workingSets } from '../lib/progress.js';
import { buildShareCardData, getSportColor } from '../lib/shareCardModel.js';
import { useDialogOpenSync } from '../lib/useDialogOpenSync.js';
import { formatFriendlyDate } from './MinimalCalendar.jsx';
import ShareCardButton from './ShareCardButton.jsx';

const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}%`;

/** The one sentence and the one number this page is about. */
function tellStory(comparison, title, hero) {
  const { previousSession, overallProgress: o } = comparison;
  if (!previousSession || !o || o.totalCompared === 0) {
    return {
      tone: 'first',
      headline: previousSession ? 'Logged. Well done.' : 'First one done',
      value: hero.value,
      text: previousSession
        ? `${hero.unit}. Nothing here could be compared fairly with last time.`
        : `${hero.unit}. Do this workout again and you will see exactly what moved.`,
    };
  }
  const n = o.totalCompared;
  const both = n === 1 ? 'the exercise you did both times' : `the ${n} exercises you did both times`;
  const counts = `${o.improvedCount} of ${n}`;
  if (o.isHybrid) {
    return {
      tone: o.improvedCount > 0 ? 'up' : 'flat',
      headline: o.improvedCount > 0 ? 'You moved forward' : 'You held your level',
      value: counts,
      text: `${n === 1 ? 'exercise' : 'exercises'} went up. Each sport is compared with itself.`,
    };
  }
  if (o.direction === 'up') {
    return {
      tone: 'up',
      headline: `You beat last ${title}`,
      value: o.avgPct > 0 ? signed(o.avgPct) : counts,
      text: o.avgPct > 0 ? `Average change across ${both}.` : `${n === 1 ? 'exercise' : 'exercises'} went up.`,
    };
  }
  if (o.direction === 'down') {
    return {
      tone: 'down',
      headline: 'Lighter today. It still counts.',
      value: o.avgPct < 0 ? signed(o.avgPct) : counts,
      text: o.avgPct < 0 ? `Average change across ${both}.` : 'exercises went up.',
    };
  }
  return { tone: 'flat', headline: 'You held your level', value: 'Held', text: `Same level across ${both}.` };
}

function verdictOf(row) {
  const notCompared = /^not compared:?\s*/i;
  if (row.verdict === 'skipped') return { text: 'Skipped', cls: 'is-quiet' };
  if (row.isPr) return { text: 'New best', cls: 'is-best' };
  if (row.verdict === 'up') return { text: row.deltaText, cls: 'is-up' };
  if (row.verdict === 'down') return { text: row.deltaText, cls: 'is-held' };
  if (row.verdict === 'held') return { text: 'Held', cls: 'is-held' };
  if (row.verdict === 'new') return { text: 'First time', cls: 'is-quiet' };
  const text = String(row.deltaText || '');
  if (notCompared.test(text)) return { text: 'Not compared', cls: 'is-quiet', why: text.replace(notCompared, '') };
  return { text: text || 'Logged', cls: 'is-quiet' };
}

function setText(set, item, unit) {
  return formatBestSet({ ...item, sets: [{ ...set, done: true }] }, unit) || '';
}

export default function CompareAndGraphs({
  allSessions,
  selectedSessionId,
  athleteProfile,
  weightUnit,
  distUnit,
  onGoToLog,
  onGoToWrap,
  onNotify,
  onEditSession,
  onRepeatSession,
  onDeleteSession,
}) {
  const sessions = useMemo(
    () => [...allSessions].sort((a, b) => b.localDate.localeCompare(a.localDate) || (b.timestamp || 0) - (a.timestamp || 0)),
    [allSessions]
  );
  const [activeId, setActiveId] = useState(selectedSessionId || null);
  const [scope, setScope] = useState('same_day');
  const [openRow, setOpenRow] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [askDelete, setAskDelete] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);
  const [pickedMovement, setPickedMovement] = useState('');
  const menuRef = useRef(null);
  useDialogOpenSync(menuRef, menuOpen);

  useEffect(() => {
    if (selectedSessionId) setActiveId(selectedSessionId);
  }, [selectedSessionId]);
  useEffect(() => {
    setOpenRow(null);
    setAskDelete(false);
    setShowPhotos(false);
  }, [activeId]);

  const session = sessions.find((s) => s.id === activeId) || sessions[0] || null;
  const index = session ? sessions.indexOf(session) : -1;
  const comparison = useMemo(
    () => buildSessionComparison(session, allSessions, weightUnit, distUnit, athleteProfile?.bodyweightKg || 0, { compareScope: scope }),
    [session, allSessions, weightUnit, distUnit, athleteProfile, scope]
  );
  const weekStreak = useMemo(() => computeWeekStreak(allSessions), [allSessions]);
  const hero = useMemo(
    () => (session ? buildShareCardData({ session, rows: [], allSessions: [], weightUnit, distUnit }).hero : null),
    [session, weightUnit, distUnit]
  );

  // Exercises from this workout that have a history worth drawing.
  const timelines = useMemo(() => {
    const out = new Map();
    for (const it of session?.items || []) {
      if (it.skipped || !it.name || out.has(it.name)) continue;
      const points = getMovementTimeline(it.name, allSessions, weightUnit, distUnit);
      if (points.length >= 2) out.set(it.name, points);
    }
    return out;
  }, [session, allSessions, weightUnit, distUnit]);

  if (!session) {
    return (
      <section aria-labelledby="compare-heading" className="page">
        <h2 id="compare-heading" className="page-title">See what moved</h2>
        <div className="bento-card empty-card">
          <p>Log a workout twice and this page tells you, in plain words, what got better.</p>
          <button type="button" className="btn btn-primary btn-main" onClick={onGoToLog}>Go to Today</button>
        </div>
      </section>
    );
  }

  const title = plainDayTitle(session.dayTitle);
  const story = tellStory(comparison, title, hero);
  const overall = comparison.overallProgress;
  const previous = comparison.previousSession;
  const isBack = detectReturnToBaseline(session, allSessions, { gapThresholdDays: 14 })?.isComeback;
  const notes = [
    isBack ? 'Good to have you back.' : null,
    ...(comparison.contextAlerts || []),
    overall?.exceptionSummary,
    overall?.repRangeNote,
  ].filter(Boolean);

  const movement = timelines.has(pickedMovement) ? pickedMovement : [...timelines.keys()][0];
  const points = movement ? timelines.get(movement) : [];
  const isPace = ['running', 'cardio'].includes(points[0]?.modality);
  const sportColor = getSportColor(points[0]?.modality);
  const lineColor = ['#157A4B', '#2F5BFF', '#C9252D'].includes(sportColor) ? sportColor : '#2F5BFF';

  async function shareText() {
    setMenuOpen(false);
    const text = [
      `${title}, ${formatFriendlyDate(session.localDate)}`,
      `${story.headline} ${story.value}`,
      ...comparison.rows.map((r) => `${getShortExerciseName(r.name)}: ${r.latestText} (${verdictOf(r).text})`),
      session.notes ? `Note: ${session.notes}` : '',
    ].filter(Boolean).join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      onNotify?.('Copied. Paste it to your coach.');
    } catch (err) {
      if (err?.name !== 'AbortError') onNotify?.('Could not share the text.');
    }
  }

  return (
    <section aria-labelledby="compare-heading" className="page">
      <div className="picker-row">
        <button type="button" className="btn btn-ghost icon-btn" aria-label="Older workout" disabled={index >= sessions.length - 1} onClick={() => setActiveId(sessions[index + 1].id)}>
          <CaretLeft size={22} weight="bold" aria-hidden="true" />
        </button>
        <select aria-label="Choose a workout" value={session.id} onChange={(e) => setActiveId(Number(e.target.value))}>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>{plainDayTitle(s.dayTitle)}, {formatFriendlyDate(s.localDate).replace(' · ', ' ')}</option>
          ))}
        </select>
        <button type="button" className="btn btn-ghost icon-btn" aria-label="Newer workout" disabled={index <= 0} onClick={() => setActiveId(sessions[index - 1].id)}>
          <CaretRight size={22} weight="bold" aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-ghost icon-btn" aria-label="Workout options" onClick={() => setMenuOpen(true)}>
          <DotsThree size={26} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <h2 id="compare-heading" className="page-title">{story.headline}</h2>

      <div className={`verdict-card is-${story.tone}`}>
        <div className="verdict-value">{story.value}</div>
        <p>{story.text}</p>
        {previous && <p className="verdict-since">Compared with {formatFriendlyDate(previous.localDate).replace(' · ', ', ')}</p>}
      </div>

      {notes.length > 0 && <div className="page-notes">{notes.map((n) => <p key={n}>{n}</p>)}</div>}

      <div className="verdict-list">
        {comparison.rows.map((row, i) => {
          const name = row.rawName || row.name;
          const item = (session.items || []).find((it) => sameName(it.name, name));
          const before = (previous?.items || []).find((it) => sameName(it.name, name));
          const isLift = isLiftModality(row.modality);
          const verdict = verdictOf(row);
          const now = (isLift && item && formatBestSet(item, weightUnit)) || row.latestText;
          const was = row.verdict === 'new' || row.verdict === 'skipped' ? null : (isLift && before && formatBestSet(before, weightUnit)) || row.prevText;
          const sets = isLift && item ? workingSets(item) : [];
          const prevSets = isLift && before ? workingSets(before) : [];
          const canOpen = sets.length > 0 || Boolean(item?.movementsText && item.movementsText !== item.name);
          const isOpen = openRow === i;
          const newSport = overall?.disciplineRollups?.length > 1 && comparison.rows[i - 1]?.disciplineKey !== row.disciplineKey;
          const Row = canOpen ? 'button' : 'div';
          return (
            <div key={`${name}-${i}`} className="verdict-group">
              {newSport && <h3 className="group-title">{row.disciplineLabel}</h3>}
              <div className="verdict-row-card">
                <Row
                  className="verdict-row"
                  {...(canOpen ? { type: 'button', 'aria-expanded': isOpen, onClick: () => setOpenRow(isOpen ? null : i) } : {})}
                >
                  <span className="verdict-text">
                    <span className="verdict-name">{getShortExerciseName(row.name)}</span>
                    {row.verdict !== 'skipped' && (
                      <span className="verdict-line">{was && was !== now ? `${was}, now ${now}` : now}</span>
                    )}
                    {(verdict.why || row.contextNote) && <span className="verdict-line">{verdict.why || row.contextNote}</span>}
                  </span>
                  <span className={`verdict-mark ${verdict.cls}`}>
                    {verdict.text}
                    {row.isPr && row.verdict === 'up' && <small>{row.deltaText}</small>}
                  </span>
                </Row>
                {isOpen && (
                  <div className="verdict-detail">
                    {item?.movementsText && item.movementsText !== item.name && <p>{item.movementsText}</p>}
                    {sets.length > 0 && (
                      <table>
                        <thead><tr><th scope="col">Set</th>{prevSets.length > 0 && <th scope="col">Last time</th>}<th scope="col">Today</th></tr></thead>
                        <tbody>
                          {Array.from({ length: Math.max(sets.length, prevSets.length) }, (_, k) => (
                            <tr key={k}>
                              <td>{k + 1}</td>
                              {prevSets.length > 0 && <td>{prevSets[k] ? setText(prevSets[k], before, weightUnit) : 'none'}</td>}
                              <td><strong>{sets[k] ? setText(sets[k], item, weightUnit) : 'none'}</strong></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {row.volumeKg > 0 && !isHoldItem(item) && (
                      <p>{Math.round(convertWeightFromKg(row.volumeKg, weightUnit)).toLocaleString()} {weightUnit} lifted in total</p>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {overall?.smartNextTarget && (
        <div className="bento-card next-card">
          <span className="card-label">Next time</span>
          <p>{overall.smartNextTarget}</p>
        </div>
      )}

      <ShareCardButton
        key={session.id}
        session={session}
        rows={comparison.rows}
        athleteProfile={athleteProfile}
        allSessions={allSessions}
        weekStreak={weekStreak}
        weightUnit={weightUnit}
        distUnit={distUnit}
        label="Share card"
        onNotify={onNotify}
      />
      {onGoToWrap && (
        <button type="button" className="btn btn-main btn-quiet" onClick={onGoToWrap}>See your week</button>
      )}

      {movement && (
        <div className="bento-card trend-card">
          <span className="card-label">Over time</span>
          {timelines.size > 1 ? (
            <select aria-label="Exercise to show over time" value={movement} onChange={(e) => setPickedMovement(e.target.value)}>
              {[...timelines.keys()].map((m) => <option key={m} value={m}>{getShortExerciseName(m)}</option>)}
            </select>
          ) : (
            <strong className="trend-name">{getShortExerciseName(movement)}</strong>
          )}
          <div className="chart-box">
            <Line
              aria-label={`${getShortExerciseName(movement)} over ${points.length} workouts`}
              data={{
                labels: points.map((pt) => new Date(`${pt.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })),
                datasets: [{ data: points.map((pt) => pt.value), borderColor: lineColor, backgroundColor: lineColor, borderWidth: 3, tension: 0.2, pointRadius: 4, pointHoverRadius: 6 }],
              }}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                  legend: { display: false },
                  tooltip: { displayColors: false, callbacks: { label: (c) => (isPace ? `${formatSecondsToTime(c.parsed.y * 60)} ${points[0].unit || ''}` : `${c.parsed.y} ${points[0].unit || ''}`) } },
                },
                scales: {
                  x: { grid: { display: false }, border: { display: false }, ticks: { color: '#7b8397', maxRotation: 0, autoSkip: true, maxTicksLimit: 4, font: { size: 13 } } },
                  y: { reverse: isPace, grace: '15%', border: { display: false }, grid: { color: 'rgba(123, 131, 151, 0.18)' }, ticks: { color: '#7b8397', maxTicksLimit: 4, font: { size: 13 }, callback: (v) => (isPace ? formatSecondsToTime(v * 60) : v) } },
                },
              }}
            />
          </div>
          <p className="trend-note">
            {isPace ? 'Minutes per ' + distUnit + '. Higher on the chart is faster.' : `Shown in ${points[0].unit || weightUnit}.`}
          </p>
        </div>
      )}

      {session.notes && <p className="page-notes">Your note: {session.notes}</p>}
      {session.photos?.length > 0 && (
        <div>
          <button type="button" className="btn btn-ghost" aria-expanded={showPhotos} onClick={() => setShowPhotos((v) => !v)}>
            {showPhotos ? <CaretUp size={18} aria-hidden="true" /> : <CaretDown size={18} aria-hidden="true" />}
            Photos ({session.photos.length})
          </button>
          {showPhotos && (
            <div className="session-photo-grid">
              {session.photos.map((ph) => <div key={ph.id} className="session-photo-card"><img src={ph.dataUrl} alt="From this workout" /></div>)}
            </div>
          )}
        </div>
      )}

      <dialog ref={menuRef} className="app-dialog" aria-label="Workout options" onCancel={(e) => { e.preventDefault(); setMenuOpen(false); }}>
        <div className="dialog-header">
          <h3 className="sheet-title">{askDelete ? 'Delete this workout?' : title}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMenuOpen(false); setAskDelete(false); }}>Close</button>
        </div>
        {askDelete ? (
          <div className="sheet-stack">
            <p>It will also leave your bests and your week. This can't be undone.</p>
            <div className="btn-grid-2">
              <button type="button" className="btn" onClick={() => setAskDelete(false)}>Keep it</button>
              <button type="button" className="btn btn-danger" onClick={() => { setMenuOpen(false); setAskDelete(false); onDeleteSession(session.id); }}>Delete</button>
            </div>
          </div>
        ) : (
          <div className="sheet-stack">
            <button type="button" className="btn" onClick={() => { setMenuOpen(false); onRepeatSession?.(session); }}><Repeat size={20} weight="bold" aria-hidden="true" />Do again today</button>
            <button type="button" className="btn" onClick={() => { setMenuOpen(false); onEditSession(session); }}><PencilSimple size={20} weight="bold" aria-hidden="true" />Edit workout</button>
            <button type="button" className="btn" onClick={shareText}><Copy size={20} weight="bold" aria-hidden="true" />Send as text to a coach</button>
            <span className="card-label">Compare each exercise with</span>
            <div className="seg-row" role="group" aria-label="Compare with">
              {[['same_day', 'This workout'], ['all_days', 'Any workout']].map(([id, label]) => (
                <button key={id} type="button" className={`seg-btn ${scope === id ? 'active' : ''}`} aria-pressed={scope === id} onClick={() => setScope(id)}>{label}</button>
              ))}
            </div>
            <button type="button" className="btn btn-danger-ghost" onClick={() => setAskDelete(true)}><Trash size={20} weight="bold" aria-hidden="true" />Delete workout</button>
          </div>
        )}
      </dialog>
    </section>
  );
}
