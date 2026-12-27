import { useEffect, useMemo, useRef, useState } from 'react';
import '../lib/chartSetup.js';
import { Doughnut } from 'react-chartjs-2';
import { CaretDown, CaretLeft, CaretRight, DownloadSimple, X, ArrowRight, Images, ShareNetwork, Trophy } from '@phosphor-icons/react';
import { computeAllTimePRs, computeMilestones, computePeriodRecap, computeWeekStreak } from '../lib/analytics.js';
import { DEFAULT_MUSCLE_LANDMARKS, computeRollingLoadTrend, computeRunningPolarizedMix, getFocusDefaults } from '../lib/sportsScience.js';
import { buildAthleticResume, computeBehavioralGaps } from '../lib/trainingInsights.js';
import { generateWrapPosterCard } from './ShareCardButton.jsx';
import { downloadJsonBackupFile, exportTextFile, getSetting, setSetting } from '../lib/db.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { convertDistanceFromKm, convertWeightFromKg, formatSecondsToTime, getModalityMeta } from '../lib/modalities.js';
import { ConsistencyStrip, formatFriendlyDate } from './MinimalCalendar.jsx';
import MuscleHeatMap from './MuscleHeatMap.jsx';
import CalisthenicsSkillTree from './CalisthenicsSkillTree.jsx';

export default function RecapView({
  allSessions,
  allPrograms,
  athleteProfile,
  weightUnit,
  distUnit,
  lastBackupAt,
  onBackupDone,
  onOpenSession,
  onGoToLog,
  onNotify,
}) {
  const [periodType, setPeriodType] = useState('week');
  const [offset, setOffset] = useState(0);
  const [selectedDate, setSelectedDate] = useState(null);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [weeklyGoalDays, setWeeklyGoalDays] = useState(3);
  const shareDialogRef = useRef(null);

  useEffect(() => {
    const dlg = shareDialogRef.current;
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (shareSheetOpen && !dlg.open) dlg.showModal();
    if (!shareSheetOpen && dlg.open) dlg.close();
  }, [shareSheetOpen]);
  const [openPhotoSessions, setOpenPhotoSessions] = useState({});
  const [showMuscleMap, setShowMuscleMap] = useState(false);
  const [showTrophies, setShowTrophies] = useState(false);
  const [showPrVault, setShowPrVault] = useState(false);
  const [showPlanVsReality, setShowPlanVsReality] = useState(false);
  const daySheetRef = useRef(null);

  useEffect(() => {
    const dlg = daySheetRef.current;
    if (!dlg) return;
    if (selectedDate && !dlg.open) dlg.showModal();
    if (!selectedDate && dlg.open) dlg.close();
  }, [selectedDate]);

  useEffect(() => {
    setSelectedDate(null);
  }, [periodType, offset]);

  useEffect(() => {
    getSetting('athixWeeklyGoalDaysPerWeek', 3).then((val) => setWeeklyGoalDays(Number(val) || 3));
  }, []);

  const daysSinceBackup = lastBackupAt
    ? Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const showBackupNudge = allSessions.length >= 1 && (daysSinceBackup === null || daysSinceBackup >= 14);

  const recap = useMemo(
    () => computePeriodRecap(periodType, offset, allSessions, allPrograms, weightUnit, distUnit),
    [periodType, offset, allSessions, allPrograms, weightUnit, distUnit]
  );
  const weekStreak = useMemo(() => computeWeekStreak(allSessions), [allSessions]);
  const sessionsThisWeek = useMemo(() => {
    if (periodType !== 'week') return [];
    return (allSessions || []).filter(
      (s) => s.status === 'completed' && s.localDate >= recap.bounds.startStr && s.localDate <= recap.bounds.endStr
    );
  }, [periodType, recap.bounds, allSessions]);
  const daysTrainedThisWeek = useMemo(() => new Set(sessionsThisWeek.map((s) => s.localDate)).size, [sessionsThisWeek]);
  const totalCompleted = useMemo(() => (allSessions || []).filter((s) => s.status === 'completed').length, [allSessions]);
  const nextMilestone = useMemo(() => {
    const goal = Math.max(1, Number(weeklyGoalDays) || 3);
    const remaining = Math.max(0, goal - daysTrainedThisWeek);
    const targetWeek = remaining === 0 ? Math.max(1, weekStreak) : weekStreak + 1;
    return { remaining, weekNumber: targetWeek, goalHit: remaining === 0 };
  }, [daysTrainedThisWeek, weeklyGoalDays, weekStreak]);
  const prVault = useMemo(
    () => computeAllTimePRs(allSessions, weightUnit, distUnit),
    [allSessions, weightUnit, distUnit]
  );
  const milestones = useMemo(
    () => computeMilestones(allSessions, athleteProfile),
    [allSessions, athleteProfile]
  );
  const loadTrend = useMemo(() => computeRollingLoadTrend(allSessions), [allSessions]);
  const behavioralGaps = useMemo(() => {
    const inPeriod = (allSessions || []).filter(
      (s) => s.status === 'completed' && s.localDate >= recap.bounds.startStr && s.localDate <= recap.bounds.endStr
    );
    return computeBehavioralGaps(inPeriod);
  }, [allSessions, recap.bounds]);

  const doughnutData = {
    labels: recap.modalityLabels.map((m) => m.label),
    datasets: [
      {
        data: recap.modalityLabels.map((m) => m.count),
        backgroundColor: recap.modalityLabels.map((m) => m.color),
        borderWidth: 0,
      },
    ],
  };

  if (allSessions.length === 0) {
    return (
      <section aria-labelledby="wrap-heading">
        <h2 id="wrap-heading" className="sheet-title" style={{ marginBlockEnd: '0.5rem' }}>
          Weekly Wrap
        </h2>
        <div className="bento-card" style={{ padding: '1.5rem' }}>
          <h3 style={{ marginBlockEnd: '0.35rem' }}>Log your first workout</h3>
          <p className="small muted" style={{ marginBlockEnd: '1rem' }}>
            Your weekly volume, muscle balance, streaks, and Trophy Case appear here after your first session.
          </p>
          {onGoToLog && (
            <button type="button" className="btn btn-primary" onClick={onGoToLog}>
              Go to Today →
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="wrap-heading">
      <div className="sheet-header">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <h2 id="wrap-heading" className="sheet-title">
              {periodType === 'week' ? 'Weekly Wrap' : 'Monthly Wrap'}
            </h2>
            {weekStreak > 0 && (
              <span className="streak-chip">{weekStreak}W Streak</span>
            )}
          </div>
          <p className="small muted">
            {recap.bounds.label}
            {athleteProfile?.focuses?.length
              ? ` · ${athleteProfile.focuses.join(' · ')}`
              : athleteProfile?.focus
              ? ` · ${athleteProfile.focus}`
              : ''}
          </p>
        </div>

        <div className="toolbar">
          <div className="day-strip" style={{ marginBlockEnd: 0 }}>
            <button
              type="button"
              className={`seg-btn ${periodType === 'week' ? 'active' : ''}`}
              onClick={() => {
                setPeriodType('week');
                setOffset(0);
              }}
            >
              Weekly
            </button>
            <button
              type="button"
              className={`seg-btn ${periodType === 'month' ? 'active' : ''}`}
              onClick={() => {
                setPeriodType('month');
                setOffset(0);
              }}
            >
              Monthly
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Share wrap card"
            title={recap.curr.sessionsCount > 0 ? 'Share wrap card' : 'Log a workout in this period to share'}
            disabled={recap.curr.sessionsCount === 0}
            onClick={() => setShareSheetOpen(true)}
          >
            <ShareNetwork size={16} weight="duotone" aria-hidden="true" />
            <span>Share</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Previous period"
            onClick={() => setOffset((o) => o - 1)}
          >
            <CaretLeft size={16} weight="bold" aria-hidden="true" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Next period"
            disabled={offset >= 0}
            onClick={() => setOffset((o) => Math.min(0, o + 1))}
          >
            <span>Next</span>
            <CaretRight size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: '2.25rem',
          fontWeight: 700,
          lineHeight: 1.05,
          marginBlockEnd: '0.75rem',
        }}
      >
        {recap.curr.sessionsCount} {recap.curr.sessionsCount === 1 ? 'workout' : 'workouts'}.{' '}
        {recap.curr.sessionsCount > 0 ? 'On track.' : 'Ready when you are.'}
      </div>

      {periodType === 'week' && (() => {
        const goalPct = Math.min(100, Math.round((daysTrainedThisWeek / Math.max(1, weeklyGoalDays)) * 100));
        const goalHit = daysTrainedThisWeek >= weeklyGoalDays;
        const isStreakMilestone = [4, 8, 12, 24, 52].includes(weekStreak);
        const remaining = Math.max(0, weeklyGoalDays - daysTrainedThisWeek);
        const periodSessions = (allSessions || []).filter(
          (s) => s.localDate >= recap.bounds.startStr && s.localDate <= recap.bounds.endStr && s.status === 'completed'
        );
        const runMix = computeRunningPolarizedMix(periodSessions);
        const topMuscle = (recap.muscleSetLandmarks || [])[0];
        let takeaway = null;
        if (runMix.totalMin >= 20 && runMix.isPolarized) {
          takeaway = `${runMix.zone1Pct}% easy running this week — right in the 80/20 sweet spot.`;
        } else if (recap.curr.totalRounds >= 10) {
          takeaway = `${recap.curr.totalRounds} boxing rounds logged this week.`;
        } else if (topMuscle && topMuscle.sets >= 6) {
          takeaway = `Most trained: ${topMuscle.label} (${topMuscle.sets} sets).`;
        }
        const summaryText = goalHit
          ? takeaway ? `Weekly goal hit. ${takeaway}` : 'Weekly goal hit.'
          : isStreakMilestone
          ? `${weekStreak}-week milestone · ${remaining} more ${remaining === 1 ? 'day' : 'days'} to go.`
          : takeaway
          ? `${remaining} more ${remaining === 1 ? 'day' : 'days'} to go · ${takeaway}`
          : `${remaining} more ${remaining === 1 ? 'day' : 'days'} to hit your weekly goal.`;
        return (
          <div className="bento-card" style={{ marginBlockEnd: '0.9rem', padding: '0.95rem 1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem', marginBlockEnd: '0.5rem' }}>
              <span style={{ fontWeight: 650, fontSize: '0.95rem' }}>Weekly goal</span>
              <span className="num" style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem', fontWeight: 700, color: goalHit ? 'var(--good)' : 'var(--signal)' }}>
                {daysTrainedThisWeek} / {weeklyGoalDays} days
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuenow={daysTrainedThisWeek}
              aria-valuemin={0}
              aria-valuemax={weeklyGoalDays}
              aria-label="Weekly workout goal progress"
              style={{ width: '100%', height: '8px', borderRadius: '999px', background: 'var(--surface-subtle)', overflow: 'hidden', marginBlockEnd: '0.45rem' }}
            >
              <div style={{ width: `${goalPct}%`, height: '100%', borderRadius: '999px', background: goalHit ? 'var(--good)' : 'var(--signal)', transition: 'width 0.25s ease' }} />
            </div>
            <div className="small muted">{summaryText}</div>
          </div>
        );
      })()}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.65rem', marginBlockEnd: '0.9rem' }}>
          <div className="bento-card" style={{ padding: '0.85rem 0.75rem' }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.9rem', fontWeight: 700, lineHeight: 1.05 }}>
            {recap.curr.totalDurationMin >= 60
              ? `${(recap.curr.totalDurationMin / 60).toFixed(1)} h`
              : `${recap.curr.totalDurationMin} m`}
            {recap.curr.totalDurationMin > 0 && recap.curr.hasEstimatedDuration ? ' est.' : ''}
          </div>
          <div className="small muted">Time</div>
        </div>

        {(() => {
          const heroType = getFocusDefaults(athleteProfile?.focuses || athleteProfile?.focus).wrapHeroMetric;
          let valueStr = `${recap.displayVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${weightUnit}`;
          let labelStr = 'Lifted';
          if (heroType === 'distance' && recap.displayDistance > 0) {
            valueStr = `${recap.displayDistance} ${distUnit}`;
            labelStr = 'Distance';
          } else if (heroType === 'rounds' && recap.curr.totalRounds > 0) {
            valueStr = `${recap.curr.totalRounds} rds`;
            labelStr = 'Rounds';
          } else if (heroType === 'sessions' && recap.displayVolume === 0) {
            valueStr = `${recap.curr.sessionsCount}`;
            labelStr = 'Sessions';
          } else if (recap.displayDistance > 0 && recap.displayVolume === 0) {
            valueStr = `${recap.displayDistance} ${distUnit}`;
            labelStr = 'Distance';
          }
          return (
            <div className="bento-card" style={{ padding: '0.85rem 0.75rem' }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.9rem', fontWeight: 700, lineHeight: 1.05 }}>
                {valueStr}
              </div>
              <div className="small muted">{labelStr}</div>
            </div>
          );
        })()}

        <div className="bento-card" style={{ padding: '0.85rem 0.75rem', gridColumn: periodType === 'week' ? '1 / -1' : undefined }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.9rem', fontWeight: 700, lineHeight: 1.05 }}>
            {weekStreak} wk
          </div>
          <div className="small muted">Streak</div>
        </div>

      </div>

      {(() => {
        const periodSessions = (allSessions || []).filter(
          (s) => s.localDate >= recap.bounds.startStr && s.localDate <= recap.bounds.endStr
        );
        const mix = computeRunningPolarizedMix(periodSessions);
        if (mix.totalMin <= 0) return null;
        return (
          <div className="bento-card" style={{ marginBlockEnd: '0.9rem', padding: '0.85rem 1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBlockEnd: '0.45rem' }}>
              <span style={{ fontWeight: 650, fontSize: '0.92rem' }}>Running mix (80/20)</span>
              <span className="small muted num">{mix.totalMin} min</span>
            </div>
            <div style={{ display: 'flex', height: '8px', borderRadius: '999px', overflow: 'hidden', background: 'var(--surface-subtle)', marginBlockEnd: '0.45rem' }}>
              {mix.zone1Pct > 0 && <div style={{ width: `${mix.zone1Pct}%`, background: '#157A4B' }} />}
              {mix.zone2Pct > 0 && <div style={{ width: `${mix.zone2Pct}%`, background: '#D99B00' }} />}
              {mix.zone3Pct > 0 && <div style={{ width: `${mix.zone3Pct}%`, background: '#2F5BFF' }} />}
            </div>
            <div className="small muted num">
              Easy Z1 {mix.zone1Pct}% · Tempo Z2 {mix.zone2Pct}% · Intervals Z3 {mix.zone3Pct}%
            </div>
          </div>
        );
      })()}

      <ConsistencyStrip
        startStr={recap.bounds.startStr}
        endStr={recap.bounds.endStr}
        allSessions={allSessions}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
      />

      <dialog
        ref={daySheetRef}
        className="app-dialog"
        aria-label={selectedDate ? `Activity for ${selectedDate}` : 'Day Activity'}
        onCancel={(e) => {
          e.preventDefault();
          setSelectedDate(null);
        }}
      >
        {selectedDate && (() => {
          const daySessions = (allSessions || []).filter((s) => s.localDate === selectedDate);
          return (
            <div>
              <div className="dialog-header" style={{ marginBlockEnd: '0.65rem' }}>
                <div>
                  <div className="small muted">Day Activity</div>
                  <strong style={{ fontSize: '0.98rem' }}>{formatFriendlyDate(selectedDate)} · {selectedDate}</strong>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Close day activity"
                  onClick={() => setSelectedDate(null)}
                >
                  <X size={16} aria-hidden="true" />
                  <span>Close</span>
                </button>
              </div>

              {daySessions.length === 0 ? (
                <p className="small muted" style={{ marginBlockStart: '0.4rem' }}>
                  Rest day — no workout logged.
                </p>
              ) : (
                <div className="day-activity-list">
                  {daySessions.map((s) => {
                    const uniqueMods = new Set((s.items || []).map((it) => it.itemModality || s.modality).filter(Boolean));
                    const modLabel = uniqueMods.size > 1 ? `Hybrid (${uniqueMods.size})` : getModalityMeta(s.modality).label;
                    return (
                      <div key={s.id} className="day-activity-session">
                        <div className="day-activity-session-head">
                          <div>
                            <div style={{ fontWeight: 650 }}>{s.dayTitle}</div>
                            <div className="small muted num">
                              {modLabel}
                              {s.metrics?.totalVolumeKg > 0 ? ` · ${convertWeightFromKg(s.metrics.totalVolumeKg, weightUnit).toLocaleString()} ${weightUnit}` : ''}
                              {s.metrics?.totalDistanceKm > 0 ? ` · ${convertDistanceFromKm(s.metrics.totalDistanceKm, distUnit)} ${distUnit}` : ''}
                              {s.metrics?.totalDurationMin > 0
                                ? ` · ${Math.round(s.metrics.totalDurationMin)}m${s.metrics?.durationEstimated || !s.startedAt || !s.finishedAt ? ' est.' : ''}`
                                : ''}
                            </div>
                          </div>
                          {onOpenSession && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setSelectedDate(null);
                                onOpenSession(s.id);
                              }}
                            >
                              Compare
                              <ArrowRight size={14} aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <ul className="day-activity-items">
                          {(s.items || []).filter((it) => !it.isWarmup).map((it, idx) => {
                            const mod = it.itemModality || s.modality;
                            let detail = '';
                            if (mod === 'running' || mod === 'cardio') {
                              const parts = [];
                              if (it.distanceKm) parts.push(`${convertDistanceFromKm(it.distanceKm, distUnit)} ${distUnit}`);
                              if (it.paceSecPerKm) {
                                parts.push(`@ ${formatSecondsToTime(Math.round(it.paceSecPerKm * (distUnit === 'mi' ? 1.60934 : 1)))}/${distUnit}`);
                              } else if (it.durationMin) {
                                parts.push(`${Math.round(it.durationMin)} min`);
                              }
                              detail = parts.join(' · ');
                            } else if (mod === 'boxing' || mod === 'hiit') {
                              detail = `${it.roundsCompleted || 0} rds (${it.durationMin || 0}m)`;
                            } else if (mod === 'crossfit') {
                              detail = `${it.scoreDisplay || 'Completed'} (${it.scaling || 'Rx'})`;
                            } else if (mod === 'mobility') {
                              detail = `${it.durationMin || 0} min`;
                            } else if (it.isBodyweight && !it.volumeKg) {
                              detail = `${it.totalReps || 0} reps`;
                            } else {
                              const setCount = it.sets?.length || 0;
                              const w = convertWeightFromKg(it.topWeightKg || 0, weightUnit);
                              detail = w > 0
                                ? `${w} ${weightUnit} · ${setCount} ${setCount === 1 ? 'set' : 'sets'}`
                                : `${setCount} ${setCount === 1 ? 'set' : 'sets'}`;
                            }
                            return (
                              <li key={it.id || idx} className="day-activity-item">
                                <span>{getShortExerciseName(it.name)}</span>
                                <span className="num muted">{detail}</span>
                              </li>
                            );
                          })}
                        </ul>
                        {s.photos?.length > 0 && (
                          <div style={{ marginBlockStart: '0.5rem' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() =>
                                setOpenPhotoSessions((p) => ({ ...p, [s.id]: !p[s.id] }))
                              }
                            >
                              <Images size={14} weight="duotone" aria-hidden="true" />
                              {openPhotoSessions[s.id] ? 'Hide Photos' : `View Photos (${s.photos.length})`}
                            </button>
                            {openPhotoSessions[s.id] && (
                              <div className="session-photo-grid" style={{ marginBlockStart: '0.4rem' }}>
                                {s.photos.map((ph) => (
                                  <div key={ph.id} className="session-photo-card">
                                    <img src={ph.dataUrl} alt="Saved workout" />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}
      </dialog>

      <div className="grid-2">
        <div className="bento-card">
          <h3 style={{ fontSize: '0.98rem', marginBlockEnd: '0.65rem' }}>Highlights</h3>
          {recap.wins.length === 0 &&
          (!recap.plateaus || recap.plateaus.length === 0) &&
          recap.programSwitches.length === 0 ? (
            <p className="small muted">
              {recap.curr.sessionsCount > 0
                ? 'Steady work logged. Beat a prior top weight or pace to surface PR highlights here.'
                : 'No workouts logged in this period.'}
              {recap.curr.sessionsCount === 0 && onGoToLog && (
                <>
                  {' '}
                  <button type="button" className="text-link" onClick={onGoToLog}>
                    Go to Today →
                  </button>
                </>
              )}
            </p>
          ) : (
            <ul style={{ margin: 0, paddingInlineStart: '1.1rem', display: 'grid', gap: '0.45rem' }}>
              {recap.wins.map((w, idx) => (
                <li key={idx} className="small" style={{ color: 'var(--good)' }}>
                  {w}
                </li>
              ))}
              {(recap.plateaus || []).map((pl, idx) => (
                <li key={`pl-${idx}`} className="small" style={{ color: 'var(--warn-text)' }}>
                  {pl}
                </li>
              ))}
              {recap.programSwitches.map((sw, idx) => (
                <li key={`sw-${idx}`} className="small muted">
                  {sw}
                </li>
              ))}
            </ul>
          )}

          {recap.muscleBalance && recap.muscleBalance.length > 0 && (() => {
            const maxCount = Math.max(...recap.muscleBalance.map((b) => b.count), 1);
            const coreGroups = ['Push', 'Pull', 'Legs'];
            const present = new Set(recap.muscleBalance.map((b) => b.label));
            const missing = coreGroups.filter((g) => !present.has(g));
            return (
              <div style={{ marginBlockStart: '0.85rem', borderBlockStart: '1px solid var(--border-strong)', paddingBlockStart: '0.5rem' }}>
                <button
                  type="button"
                  aria-expanded={showMuscleMap}
                  onClick={() => setShowMuscleMap((v) => !v)}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: 'transparent',
                    border: 0,
                    padding: '0.35rem 0',
                    color: 'inherit',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '0.94rem',
                  }}
                >
                  <span>Muscle Map</span>
                  <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    {(() => {
                      const names = (recap.muscleSetLandmarks?.length ? recap.muscleSetLandmarks : recap.muscleBalance).map((m) => m.label);
                      if (names.length === 0) return '';
                      if (names.length === 1) return names[0];
                      if (names.length === 2) return `${names[0]} and ${names[1].toLowerCase()}`;
                      if (names.length === 3) return `${names[0]}, ${names[1].toLowerCase()} and ${names[2].toLowerCase()}`;
                      return `${names[0]}, ${names[1].toLowerCase()} +${names.length - 2} more`;
                    })()}
                    {showMuscleMap ? <CaretDown size={15} weight="bold" aria-hidden="true" /> : <CaretRight size={15} weight="bold" aria-hidden="true" />}
                  </span>
                </button>
                {showMuscleMap && (
                  <>
                    <div className="muscle-bar-list">
                      {recap.muscleBalance.map((b) => (
                        <div key={b.label} className="muscle-bar-row">
                          <span className="small muted">{b.label}</span>
                          <div className="muscle-bar-track" aria-hidden="true">
                            <div
                              className="muscle-bar-fill"
                              style={{ width: `${Math.round((b.count / maxCount) * 100)}%` }}
                            />
                          </div>
                          <span className="small num" style={{ textAlign: 'right' }}>{b.count}</span>
                        </div>
                      ))}
                      {recap.curr.sessionsCount >= 2 && missing.length > 0 && (
                        <p className="small muted" style={{ margin: '0.25rem 0 0' }}>
                          Coach note: {missing.join(' & ')} untouched this {periodType}.
                        </p>
                      )}
                    </div>
                    <MuscleHeatMap
                      muscleBalance={recap.muscleBalance}
                      muscleSetLandmarks={recap.muscleSetLandmarks}
                    />
                    {recap.muscleSetLandmarks?.length > 0 && (
                      <p className="small muted" style={{ marginBlockStart: '0.5rem', textAlign: 'center' }}>
                        Sets (est. MEV–MRV):{' '}
                        {recap.muscleSetLandmarks
                          .map((m) => {
                            const key = String(m.label || '').toLowerCase().split(' ')[0];
                            const lm = DEFAULT_MUSCLE_LANDMARKS[key];
                            return lm ? `${m.label} ${m.sets} (${lm.mev}–${lm.mrv})` : `${m.label} ${m.sets}`;
                          })
                          .join(' · ')}
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {recap.modalityLabels.length > 0 && (
            <p className="small muted" style={{ marginBlockStart: '1rem' }}>
              {recap.modalityLabels.map((m) => `${m.count} ${m.label}`).join(' · ')}
            </p>
          )}
          {loadTrend && loadTrend.hasData && (
            <div style={{ marginBlockStart: '0.9rem', paddingBlockStart: '0.75rem', borderBlockStart: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '0.5rem' }}>
                <span className="small" style={{ fontWeight: 600 }}>Weekly load</span>
                <span className="small num muted">
                  7d: {loadTrend.acute7d} AU · 4-wk avg: {loadTrend.chronicWeeklyAvg} AU
                  {loadTrend.deltaPct !== null ? ` (${loadTrend.deltaPct > 0 ? '+' : ''}${loadTrend.deltaPct}%)` : ''}
                </span>
              </div>
              <p className="small muted" style={{ margin: '0.2rem 0 0' }}>{loadTrend.note}</p>
            </div>
          )}
        </div>

        <div className="bento-card">
          <h3 style={{ fontSize: '0.98rem', marginBlockEnd: '0.35rem' }}>Discipline Mix</h3>
          {recap.modalityLabels.length > 0 ? (
            <div className="chart-box" style={{ blockSize: '200px' }}>
              <Doughnut
                data={doughnutData}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '65%',
                  plugins: { legend: { position: 'right', labels: { color: '#71717a', boxWidth: 10 } } },
                }}
              />
            </div>
          ) : (
            <div>
              <p className="small muted" style={{ marginBlockEnd: '0.65rem' }}>
                No sessions in this window yet.
              </p>
              {onGoToLog && (
                <button type="button" className="btn btn-sm" onClick={onGoToLog}>
                  Go to Today →
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {milestones.length > 0 && (
        <div className="bento-card" style={{ marginBlockStart: '0.85rem', paddingBlock: '0.65rem' }}>
          <button
            type="button"
            aria-expanded={showTrophies}
            onClick={() => setShowTrophies((v) => !v)}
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
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <Trophy size={16} weight="duotone" color="var(--signal)" aria-hidden="true" />
              Trophy Case
            </span>
            <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              {milestones.filter((m) => m.earned).length}/{milestones.length} earned
              {showTrophies ? <CaretDown size={15} weight="bold" aria-hidden="true" /> : <CaretRight size={15} weight="bold" aria-hidden="true" />}
            </span>
          </button>
          {showTrophies && (
            <div className="trophy-grid" style={{ marginBlockStart: '0.65rem' }}>
              {milestones.map((m) => (
                <div key={m.id} className={`trophy-pill ${m.earned ? 'earned' : ''}`}>
                  <span style={{ fontWeight: 700 }}>{m.label}</span>
                  <span className="num small muted">{m.detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {behavioralGaps.hasData && (
        <div className="bento-card" style={{ marginBlockStart: '0.85rem', paddingBlock: '0.65rem' }}>
          <button
            type="button"
            aria-expanded={showPlanVsReality}
            onClick={() => setShowPlanVsReality((v) => !v)}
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
            <span>Plan vs. Reality</span>
            <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              {behavioralGaps.insights.length} {behavioralGaps.insights.length === 1 ? 'pattern' : 'patterns'}
              {showPlanVsReality ? <CaretDown size={15} weight="bold" aria-hidden="true" /> : <CaretRight size={15} weight="bold" aria-hidden="true" />}
            </span>
          </button>
          {showPlanVsReality && (
            <div style={{ marginBlockStart: '0.55rem', display: 'grid', gap: '0.4rem' }}>
              {behavioralGaps.insights.map((line, i) => (
                <p key={i} className="small muted" style={{ margin: 0 }}>
                  {line}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
      <CalisthenicsSkillTree allSessions={allSessions} />
      {prVault.length > 0 && (
        <div className="bento-card" style={{ marginBlockStart: '0.85rem', paddingBlock: '0.65rem' }}>
          <button
            type="button"
            aria-expanded={showPrVault}
            onClick={() => setShowPrVault((v) => !v)}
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
            <span>PR Vault</span>
            <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              {prVault.length} {prVault.length === 1 ? 'record' : 'records'}
              {showPrVault ? <CaretDown size={15} weight="bold" aria-hidden="true" /> : <CaretRight size={15} weight="bold" aria-hidden="true" />}
            </span>
          </button>
          {showPrVault && (
            <div className="pr-vault-grid" style={{ marginBlockStart: '0.65rem' }}>
              {prVault.map((pr) => (
                <div key={pr.name} className="pr-vault-item">
                  <div className="small" style={{ fontWeight: 700, lineHeight: 1.25 }}>
                    {getShortExerciseName(pr.name)}
                  </div>
                  <div className="num" style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--signal)' }}>
                    {pr.valueText}
                    {athleteProfile?.bodyweightKg > 0 && pr.topWeightKg > 0 && (
                      <span className="small muted" style={{ marginInlineStart: '0.35rem', fontWeight: 600 }}>
                        ({(pr.topWeightKg / athleteProfile.bodyweightKg).toFixed(2)}× BW)
                      </span>
                    )}
                  </div>
                  <div className="small muted num">
                    {pr.subText} · {pr.date}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showBackupNudge && (
        <div
          className="notice-line"
          style={{ marginBlockStart: '1.5rem', marginBlockEnd: 0, border: '1px solid var(--border)' }}
        >
          <span className="muted">
            {daysSinceBackup === null
              ? `You have ${allSessions.length === 1 ? '1 local workout' : `${allSessions.length} local workouts`} — save a quick .json backup to protect against clearing browser data.`
              : `Last backup was ${daysSinceBackup} days ago — keep a fresh .json copy in Files or Drive.`}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
            onClick={async () => {
              const saved = await downloadJsonBackupFile();
              if (saved && onBackupDone) await onBackupDone();
            }}
          >
            <DownloadSimple size={14} weight="bold" aria-hidden="true" />
            Export .json
          </button>
        </div>
      )}

      <div className="small muted" style={{ textAlign: 'center', marginBlockStart: '1.25rem' }}>
        Same work. Better you.
      </div>
      <dialog
        ref={shareDialogRef}
        className="app-dialog"
        aria-label="Share wrap card"
        onCancel={(e) => {
          e.preventDefault();
          setShareSheetOpen(false);
        }}
      >
        <div className="dialog-header">
          <h3 className="sheet-title" style={{ fontSize: '1.08rem' }}>Share {periodType === 'week' ? 'Weekly' : 'Monthly'} Wrap</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShareSheetOpen(false)}>
            Close
          </button>
        </div>
        <div style={{ display: 'grid', gap: '0.6rem' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShareSheetOpen(false);
              generateWrapPosterCard({
                periodType,
                recap,
                weekStreak,
                weightUnit,
                distUnit,
                athleteProfile,
                onNotify,
                story: true,
              });
            }}
          >
            Story Card (1080×1920)
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setShareSheetOpen(false);
              generateWrapPosterCard({
                periodType,
                recap,
                weekStreak,
                weightUnit,
                distUnit,
                athleteProfile,
                onNotify,
                story: false,
              });
            }}
          >
            Square Card (1080×1080)
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              setShareSheetOpen(false);
              const resume = buildAthleticResume({
                allSessions,
                allPrograms,
                athleteProfile,
                weightUnit,
                distUnit,
              });
              const ok = await exportTextFile(resume.text, resume.filename, 'text/markdown;charset=utf-8');
              if (onNotify) {
                onNotify(ok ? 'Coach summary exported (.md).' : 'Could not export summary.');
              }
            }}
          >
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            Coach / Physio Summary (.md)
          </button>
        </div>
      </dialog>
    </section>
  );
}
