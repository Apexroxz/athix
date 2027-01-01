import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretLeft, CaretRight, ShareNetwork } from '@phosphor-icons/react';
import { computeAllTimePRs, computeMilestones, computePeriodRecap, computeWeekStreak } from '../lib/analytics.js';
import { computeRollingLoadTrend, computeRunningPolarizedMix } from '../lib/sportsScience.js';
import { buildAthleticResume, computeBehavioralGaps } from '../lib/trainingInsights.js';
import { downloadJsonBackupFile, exportTextFile, getSetting, toLocalDateString } from '../lib/db.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertDistanceFromKm, convertWeightFromKg, getModalityMeta } from '../lib/modalities.js';
import { getSportColor } from '../lib/shareCardModel.js';
import { useDialogOpenSync } from '../lib/useDialogOpenSync.js';
import { generateWrapPosterCard } from './ShareCardButton.jsx';
import { formatFriendlyDate } from './MinimalCalendar.jsx';
import MuscleHeatMap from './MuscleHeatMap.jsx';
import CalisthenicsSkillTree from './CalisthenicsSkillTree.jsx';
import WeekSquares from './WeekSquares.jsx';
import DaySheet from './DaySheet.jsx';

/** Working sets a week that suit most people, per group shown in the app. */
const WEEKLY_SETS = {
  Chest: [8, 20], Back: [10, 22], Quads: [8, 20], 'Hamstrings & Glutes': [10, 32],
  Calves: [6, 18], Shoulders: [8, 20], Arms: [12, 34], Core: [4, 16],
};
const SPORT_NAME = { '#2F5BFF': 'Strength', '#C9252D': 'Boxing', '#F5C518': 'CrossFit', '#157A4B': 'Running', '#545B6E': 'Mobility' };

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const hours = (min) => (min >= 60 ? `${Number((min / 60).toFixed(1))} h` : `${Math.round(min)} min`);

/** How many times each sport was trained. A mixed workout counts once for each of its sports. */
function countSports(sessions) {
  const counts = new Map();
  for (const s of sessions) {
    const mods = (s.items || []).filter((it) => !it.skipped).map((it) => it.itemModality || s.modality);
    const colors = new Set((mods.length ? mods : [s.modality]).map(getSportColor));
    for (const c of colors) counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts.entries()].map(([color, count]) => ({ color, count, name: SPORT_NAME[color] || getModalityMeta(sessions[0]?.modality).label }))
    .sort((a, b) => b.count - a.count);
}

function Fold({ title, hint, children }) {
  return (
    <details className="bento-card fold">
      <summary>
        <span className="fold-title">{title}</span>
        {hint && <span className="fold-hint">{hint}</span>}
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}

export default function RecapView({
  allSessions, allPrograms, athleteProfile, weightUnit, distUnit, lastBackupAt, onBackupDone, onOpenSession, onGoToLog, onNotify,
}) {
  const [periodType, setPeriodType] = useState('week');
  const [offset, setOffset] = useState(0);
  const [openDate, setOpenDate] = useState(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [goal, setGoal] = useState(3);
  const shareRef = useRef(null);
  useDialogOpenSync(shareRef, shareOpen);

  useEffect(() => {
    getSetting('athixWeeklyGoalDaysPerWeek', 3).then((val) => setGoal(Number(val) || 3));
  }, []);

  const recap = useMemo(
    () => computePeriodRecap(periodType, offset, allSessions, allPrograms, weightUnit, distUnit),
    [periodType, offset, allSessions, allPrograms, weightUnit, distUnit]
  );
  const { startStr, endStr } = recap.bounds;
  const inPeriod = useMemo(
    () => (allSessions || []).filter((s) => s.status !== 'skipped' && s.localDate >= startStr && s.localDate <= endStr),
    [allSessions, startStr, endStr]
  );
  const sports = useMemo(() => countSports(inPeriod), [inPeriod]);
  const streak = useMemo(() => computeWeekStreak(allSessions), [allSessions]);
  const bests = useMemo(() => computeAllTimePRs(allSessions, weightUnit, distUnit), [allSessions, weightUnit, distUnit]);
  const trophies = useMemo(() => computeMilestones(allSessions, athleteProfile), [allSessions, athleteProfile]);
  const load = useMemo(() => computeRollingLoadTrend(allSessions), [allSessions]);
  const runMix = useMemo(() => computeRunningPolarizedMix(inPeriod), [inPeriod]);
  const habits = useMemo(() => computeBehavioralGaps(inPeriod), [inPeriod]);

  if (allSessions.length === 0) {
    return (
      <section aria-labelledby="wrap-heading" className="page">
        <h2 id="wrap-heading" className="page-title">Your week starts here</h2>
        <div className="bento-card empty-card">
          <p>Every workout fills in a day. New bests and your streak show up on this page.</p>
          <button type="button" className="btn btn-primary btn-main" onClick={onGoToLog}>Go to Today</button>
        </div>
      </section>
    );
  }

  const isWeek = periodType === 'week';
  const isNow = offset === 0;
  const count = recap.curr.sessionsCount;
  const daysTrained = new Set(inPeriod.map((s) => s.localDate)).size;
  const left = Math.max(0, goal - daysTrained);

  let goalLine = null;
  if (isWeek && daysTrained >= goal) goalLine = daysTrained > goal ? `Goal beaten: ${daysTrained} days, and you aimed for ${goal}.` : `Goal reached: ${goal} of ${goal} days.`;
  else if (isWeek && isNow) {
    const daysRemaining = Math.round((new Date(`${endStr}T12:00:00`) - new Date(`${toLocalDateString(new Date())}T12:00:00`)) / 86400000)
      + (inPeriod.some((s) => s.localDate === toLocalDateString(new Date())) ? 0 : 1);
    goalLine = daysRemaining >= left
      ? `${plural(left, 'more day')} reaches your goal of ${goal}.`
      : 'Every workout still counts this week.';
  } else if (isWeek && count > 0) goalLine = `You trained on ${plural(daysTrained, 'day')}.`;

  const totals = [
    ['Time', recap.curr.totalDurationMin, recap.prev.totalDurationMin, hours, recap.curr.hasEstimatedDuration ? 'about ' : ''],
    ['Lifted', recap.curr.totalVolumeKg, recap.prev.totalVolumeKg, (v) => `${Math.round(convertWeightFromKg(v, weightUnit)).toLocaleString()} ${weightUnit}`, ''],
    ['Distance', recap.curr.totalDistanceKm, recap.prev.totalDistanceKm, (v) => `${convertDistanceFromKm(v, distUnit)} ${distUnit}`, ''],
    ['Boxing', recap.curr.totalRounds, recap.prev.totalRounds, (v) => plural(v, 'round'), ''],
  ].filter(([, now]) => now > 0);

  // Ranges are per week, so a month is shown as its weekly average.
  const today = toLocalDateString(new Date());
  const lastDay = endStr < today ? endStr : today;
  const weeks = isWeek ? 1 : Math.max(1, (Math.round((new Date(`${lastDay}T12:00:00`) - new Date(`${startStr}T12:00:00`)) / 86400000) + 1) / 7);
  const muscles = (recap.muscleSetLandmarks || []).map((m) => {
    const perWeek = Number((m.sets / weeks).toFixed(1));
    const [low, high] = WEEKLY_SETS[m.label] || [8, 20];
    const word = perWeek < low ? (isWeek && isNow ? 'So far' : 'Room for more') : perWeek > high ? 'A lot' : 'Good amount';
    return { ...m, perWeek, low, high, word };
  });
  const trainedGroups = new Set((recap.muscleBalance || []).map((b) => b.label));
  const missing = inPeriod.length >= 2 && trainedGroups.size > 0 ? ['Push', 'Pull', 'Legs'].filter((g) => !trainedGroups.has(g)) : [];
  const earned = trophies.filter((t) => t.earned).length;

  const daysSinceBackup = lastBackupAt ? Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / 86400000) : null;
  const needsBackup = daysSinceBackup === null || daysSinceBackup >= 14;

  function poster(size) {
    setShareOpen(false);
    generateWrapPosterCard({ periodType, recap, weekStreak: isNow ? streak : 0, weightUnit, distUnit, athleteProfile, allSessions: inPeriod, size, onNotify });
  }

  async function coachSummary() {
    setShareOpen(false);
    const resume = buildAthleticResume({ allSessions, allPrograms, athleteProfile, weightUnit, distUnit });
    const ok = await exportTextFile(resume.filename, resume.text, 'text/markdown;charset=utf-8');
    onNotify?.(ok ? 'Coach summary ready.' : 'Could not make the summary.');
  }

  return (
    <section aria-labelledby="wrap-heading" className="page">
      <div className="picker-row">
        <div className="seg-row picker-grow" role="group" aria-label="Week or month">
          {[['week', 'Week'], ['month', 'Month']].map(([id, label]) => (
            <button key={id} type="button" className={`seg-btn ${periodType === id ? 'active' : ''}`} aria-pressed={periodType === id} onClick={() => { setPeriodType(id); setOffset(0); }}>{label}</button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost icon-btn" aria-label={isWeek ? 'Earlier week' : 'Earlier month'} onClick={() => setOffset((o) => o - 1)}>
          <CaretLeft size={22} weight="bold" aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-ghost icon-btn" aria-label={isWeek ? 'Later week' : 'Later month'} disabled={isNow} onClick={() => setOffset((o) => Math.min(0, o + 1))}>
          <CaretRight size={22} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <div>
        <h2 id="wrap-heading" className="page-title">{isNow ? (isWeek ? 'Your week' : 'Your month') : recap.bounds.label}</h2>
        {isNow && <p className="page-sub">{recap.bounds.label}</p>}
      </div>

      <div className="wrap-hero">
        <span className="wrap-count">{count}</span>
        <span className="wrap-words">
          <strong>{count === 1 ? 'workout' : 'workouts'}</strong>
          {isNow && streak > 1 && <span>{streak}-week streak</span>}
        </span>
      </div>
      {goalLine && <p className="wrap-goal">{goalLine}</p>}

      {sports.length > 0 && (
        <div>
          <div className="sport-bar" aria-hidden="true">{sports.map((s) => <span key={s.color} style={{ flexGrow: s.count, background: s.color }} />)}</div>
          <p className="sport-key">
            {sports.map((s) => <span key={s.color}><i style={{ background: s.color }} aria-hidden="true" />{s.name} {s.count}</span>)}
          </p>
        </div>
      )}

      <WeekSquares startStr={startStr} endStr={endStr} sessions={inPeriod} onSelect={setOpenDate} />

      {recap.records.length > 0 && (
        <div className="best-card">
          <h3>{recap.records.length === 1 ? 'New best' : `${recap.records.length} new bests`}</h3>
          <ul className="plain-list">
            {recap.records.slice(0, 5).map((r) => (
              <li key={`${r.name}-${r.kind}-${r.date}`}>
                <button type="button" onClick={() => onOpenSession?.(r.sessionId)}>
                  <span className="best-name">{r.name}<small>{[r.why, r.previous ? `was ${r.previous}` : null].filter(Boolean).join(', ')}</small></span>
                  <strong>{r.value}</strong>
                </button>
              </li>
            ))}
          </ul>
          {recap.records.length > 5 && <p>and {recap.records.length - 5} more in All-time bests below</p>}
        </div>
      )}

      {count > 0 ? (
        <button type="button" className="btn btn-main btn-sun" onClick={() => setShareOpen(true)}>
          <ShareNetwork size={22} weight="bold" aria-hidden="true" />
          {isWeek ? 'Share my week' : 'Share my month'}
        </button>
      ) : isNow ? (
        <button type="button" className="btn btn-main btn-sun" onClick={onGoToLog}>Start a workout</button>
      ) : null}

      {totals.length > 0 && (
        <div className="bento-card">
          <ul className="plain-list totals">
            {totals.map(([label, now, before, fmt, prefix]) => (
              <li key={label}>
                <span>{label}<small>{before > 0 ? `${isWeek ? 'Week' : 'Month'} before: ${fmt(before)}` : ''}</small></span>
                <strong>{prefix}{fmt(now)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}

      {muscles.length > 0 && (
        <Fold title="Muscles" hint={missing.length ? `${missing.join(' and ')} not trained yet` : 'Sets per week'}>
          <ul className="muscle-list">
            {muscles.map((m) => (
              <li key={m.label}>
                <span className="muscle-top"><span>{m.label}</span><span className="muted">{m.word}</span><strong>{m.perWeek}</strong></span>
                <span className="muscle-track" aria-hidden="true">
                  <span className="muscle-zone" style={{ left: `${(m.low / 36) * 100}%`, width: `${((m.high - m.low) / 36) * 100}%` }} />
                  <span className="muscle-fill" style={{ width: `${Math.min(100, (m.perWeek / 36) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
          <p className="muted">{isWeek ? 'Hard sets this week.' : 'Average hard sets per week.'} The lighter band is a range that suits most people building muscle. An exercise counts half for muscles that only help.</p>
          <MuscleHeatMap muscleBalance={recap.muscleBalance} muscleSetLandmarks={recap.muscleSetLandmarks} />
        </Fold>
      )}

      {runMix.totalMin > 0 && (runMix.zone1Pct + runMix.zone2Pct + runMix.zone3Pct > 0) && (
        <Fold title="Running effort" hint={`${runMix.zone1Pct}% easy`}>
          <div className="sport-bar" aria-hidden="true">
            {[[runMix.zone1Pct, '#157A4B'], [runMix.zone2Pct, '#F5C518'], [runMix.zone3Pct, '#C9252D']].filter(([p]) => p > 0).map(([p, c]) => <span key={c} style={{ flexGrow: p, background: c }} />)}
          </div>
          <p>Easy {runMix.zone1Pct}%, steady {runMix.zone2Pct}%, hard {runMix.zone3Pct}%.</p>
          <p className="muted">
            Most runners do well with about 80% easy.
            {runMix.untaggedMin > 0 ? ` ${Math.round(runMix.untaggedMin)} min had no effort chosen, so they are left out.` : ''}
          </p>
        </Fold>
      )}

      {isNow && load?.deltaPct != null && (
        <Fold title="Training load" hint={load.deltaPct > 20 ? 'Higher than usual' : load.deltaPct < -20 ? 'Lighter than usual' : 'Your usual level'}>
          <p>{Math.abs(load.deltaPct)}% {load.deltaPct >= 0 ? 'above' : 'below'} your average week of the last four.</p>
          <p className="muted">Load is how hard a workout felt times how long it lasted.{load.deltaPct > 20 ? ' Sleep and food matter more in a week like this.' : ''}</p>
        </Fold>
      )}

      {isNow && recap.plateaus?.length > 0 && (
        <Fold title="Worth a change" hint={plural(recap.plateaus.length, 'exercise')}>
          {recap.plateaus.map((p) => <p key={p}>{p}</p>)}
        </Fold>
      )}

      {habits.hasData && (
        <Fold title="Your habits" hint={plural(habits.insights.length, 'pattern')}>
          {habits.insights.map((line) => <p key={line}>{line}</p>)}
        </Fold>
      )}

      {bests.length > 0 && (
        <Fold title="All-time bests" hint={String(bests.length)}>
          <ul className="plain-list totals">
            {bests.map((b) => (
              <li key={`${b.name}-${b.kind}`}>
                <span>{getShortExerciseName(b.name)}<small>{[b.subText, formatFriendlyDate(b.date).replace(' · ', ', ')].filter(Boolean).join(', ')}</small></span>
                <strong>{b.valueText}</strong>
              </li>
            ))}
          </ul>
        </Fold>
      )}

      {trophies.length > 0 && (
        <Fold title="Trophies" hint={`${earned} of ${trophies.length}`}>
          <div className="trophy-grid">
            {trophies.map((t) => (
              <div key={t.id} className={`trophy-pill ${t.earned ? 'earned' : ''}`}>
                <strong>{t.label}</strong>
                <span className="muted">{t.detail}</span>
              </div>
            ))}
          </div>
        </Fold>
      )}
      <CalisthenicsSkillTree allSessions={allSessions} />

      {needsBackup && (
        <div className="bento-card backup-card">
          <p>{daysSinceBackup === null ? 'Your workouts live only on this phone. Keep a copy somewhere safe.' : `Your last copy is ${daysSinceBackup} days old.`}</p>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              if (await downloadJsonBackupFile()) await onBackupDone?.();
            }}
          >
            Save a copy
          </button>
        </div>
      )}

      <DaySheet date={openDate} sessions={inPeriod} weightUnit={weightUnit} distUnit={distUnit} onClose={() => setOpenDate(null)} onOpenSession={onOpenSession} />

      <dialog ref={shareRef} className="app-dialog" aria-label="Share" onCancel={(e) => { e.preventDefault(); setShareOpen(false); }}>
        <div className="dialog-header">
          <h3 className="sheet-title">{isWeek ? 'Share my week' : 'Share my month'}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShareOpen(false)}>Close</button>
        </div>
        <div className="sheet-stack">
          <button type="button" className="btn btn-main btn-sun" onClick={() => poster('story')}>Tall, for stories</button>
          <button type="button" className="btn" onClick={() => poster('square')}>Square, for posts</button>
          <button type="button" className="btn" onClick={coachSummary}>Written summary for a coach</button>
        </div>
      </dialog>
    </section>
  );
}
