import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Barbell,
  ClipboardText,
  ChartLineUp,
  CalendarDots,
  GearSix,
  Sun,
  Moon,
  WifiSlash,
  ArrowsClockwise,
} from '@phosphor-icons/react';
import { registerSW } from 'virtual:pwa-register';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { db, getSetting, loadUserMemory, setSetting, toLocalDateString } from './lib/db.js';
import { draftHasWork } from './lib/sessionSave.js';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { syncNativeStatusBar } from './lib/nativeDevice.js';

const LogWorkout = lazy(() => import('./components/LogWorkout.jsx'));
const AthleteOnboarding = lazy(() => import('./components/AthleteOnboarding.jsx'));
const loadPlan = () => import('./components/ProgramStudio.jsx');
const ProgramStudio = lazy(loadPlan);
const loadCompare = () => import('./components/CompareAndGraphs.jsx');
const CompareAndGraphs = lazy(loadCompare);
const loadWrap = () => import('./components/RecapView.jsx');
const RecapView = lazy(loadWrap);
const BackupDialog = lazy(() => import('./components/BackupDialog.jsx'));

const TABS = [
  { id: 'log', label: 'Today', icon: Barbell },
  { id: 'studio', label: 'Plan', icon: ClipboardText },
  { id: 'compare', label: 'Compare', icon: ChartLineUp },
  { id: 'recap', label: 'Wrap', icon: CalendarDots },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('log');
  const [programs, setPrograms] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [editingSession, setEditingSession] = useState(null);
  const [weightUnit, setWeightUnit] = useState('kg');
  const [distUnit, setDistUnit] = useState('km');
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem('athix_theme') || 'system'; } catch { return 'system'; }
  });
  const [phoneIsDark, setPhoneIsDark] = useState(() => Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches));
  const isDark = theme === 'dark' || (theme !== 'light' && phoneIsDark);
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const [lastBackupAt, setLastBackupAt] = useState(null);
  const [userMemory, setUserMemory] = useState({ modalities: {}, aliases: {} });
  const [storagePersisted, setStoragePersisted] = useState(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [statusToast, setStatusToast] = useState(null);
  const notify = useCallback((text, action = null) => {
    setStatusToast(text ? { id: Date.now(), text, action } : null);
  }, []);
  const [resetNonce, setResetNonce] = useState(0);
  const [athleteProfile, setAthleteProfile] = useState(null);
  const [inActiveWorkout, setInActiveWorkout] = useState(false);
  const inActiveWorkoutRef = useRef(false);
  inActiveWorkoutRef.current = inActiveWorkout;
  const [quickStartNonce, setQuickStartNonce] = useState(0);
  const [repeatTitle, setRepeatTitle] = useState('');
  const [startDayId, setStartDayId] = useState(null);
  // Goes up after each finished workout so the logger starts clean, even if Today is reopened at once.
  const [logRound, setLogRound] = useState(0);
  const [planInitialMode, setPlanInitialMode] = useState(null);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updateSwFn, setUpdateSwFn] = useState(null);
  const [ready, setReady] = useState(false);
  const tabRefs = useRef([]);

  const loadWorkspace = useCallback(async () => {
    const [allPrograms, allSessions, savedWeight, savedDist, savedTheme, savedBackupAt, savedProfile, memory] = await Promise.all([
      db.programs.orderBy('id').reverse().toArray(),
      db.sessions.toArray(),
      getSetting('weightUnit', 'kg'),
      getSetting('distUnit', 'km'),
      getSetting('theme', 'system'),
      getSetting('lastBackupAt', null),
      getSetting('athleteProfile', null),
      loadUserMemory(),
    ]);
    // exerciseCatalog (and its bundled exercise DB) is only needed here for memory sync,
    // so import it lazily to keep it out of the initial bundle.
    const { setUserAliases, setCustomExercises } = await import('./lib/exerciseCatalog.js');
    setUserAliases(memory?.aliases || {});
    setCustomExercises(memory?.customExercises || []);
    setUserMemory(memory || { modalities: {}, aliases: {} });
    setPrograms(allPrograms);
    setSessions(allSessions);
    setWeightUnit(savedWeight);
    setDistUnit(savedDist);
    setTheme(savedTheme);
    setLastBackupAt(savedBackupAt);
    setAthleteProfile(savedProfile);
  }, []);

  // Fetch the other pages once the first one is up, so no tab ever shows a loading gap.
  useEffect(() => {
    if (!ready) return undefined;
    const timer = setTimeout(() => {
      [loadPlan, loadCompare, loadWrap].forEach((load) => load().catch(() => {}));
    }, 600);
    return () => clearTimeout(timer);
  }, [ready]);

  // Follow the phone's own light/dark setting until the user picks one.
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!query) return undefined;
    const onChange = (e) => setPhoneIsDark(e.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // One answer to "is it dark?" drives the page, the status bar and the button icon.
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#0e1424' : '#eef0f5');
    try { localStorage.setItem('athix_theme', theme); } catch { /* the saved setting still applies */ }
    syncNativeStatusBar(isDark);
    if (Capacitor.isNativePlatform()) {
      SystemBars.setStyle({ style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
    }
  }, [isDark, theme]);

  // Hide mobile fixed bottom tabs while soft keyboard is open so inputs remain unobstructed.
  useEffect(() => {
    const root = document.documentElement;
    let blurTimer = null;
    const isTextEntry = (el) => {
      if (!el || !el.tagName) return false;
      if (el.tagName === 'TEXTAREA') return !el.readOnly && !el.disabled;
      if (el.tagName !== 'INPUT' || el.readOnly || el.disabled) return false;
      const t = (el.type || 'text').toLowerCase();
      return !['checkbox', 'radio', 'file', 'range', 'button', 'submit', 'reset'].includes(t);
    };
    const onFocusIn = (e) => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (isTextEntry(e.target)) {
        root.classList.add('keyboard-open');
      }
    };
    const onFocusOut = () => {
      blurTimer = setTimeout(() => {
        if (!isTextEntry(document.activeElement)) {
          root.classList.remove('keyboard-open');
        }
      }, 80);
    };
    const onPointerClick = () => {
      setTimeout(() => {
        if (!isTextEntry(document.activeElement)) {
          root.classList.remove('keyboard-open');
        }
      }, 120);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    document.addEventListener('click', onPointerClick);
    return () => {
      if (blurTimer) clearTimeout(blurTimer);
      root.classList.remove('keyboard-open');
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('click', onPointerClick);
    };
  }, []);

  // Android hardware back button: close open dialogs first, then return to Today, else exit.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let listenerHandle = null;
    let disposed = false;
    import('@capacitor/app')
      .then(({ App: CapApp }) =>
        CapApp.addListener('backButton', () => {
          const openDialog = document.querySelector('dialog[open]');
          if (openDialog) {
            const notCancelled = openDialog.dispatchEvent(new Event('cancel', { cancelable: true }));
            if (notCancelled && openDialog.open) openDialog.close();
            return;
          }
          if (activeTabRef.current === 'log' && inActiveWorkoutRef.current) {
            window.dispatchEvent(new CustomEvent('athix:exit-workout'));
            return;
          }
          if (activeTabRef.current !== 'log') {
            setActiveTab('log');
            return;
          }
          CapApp.exitApp().catch(() => {});
        })
      )
      .then((handle) => {
        if (disposed) handle.remove();
        else listenerHandle = handle;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      listenerHandle?.remove();
    };
  }, []);

  // Transient toast: plain messages hide after 3s, messages offering Undo after 8.5s.
  useEffect(() => {
    if (!statusToast) return undefined;
    const t = setTimeout(() => setStatusToast(null), statusToast.action ? 8500 : 3000);
    return () => clearTimeout(t);
  }, [statusToast]);

  // Messages never linger across screens.
  useEffect(() => {
    setStatusToast(null);
  }, [activeTab]);

  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setNeedRefresh(true);
        setUpdateSwFn(() => updateSW);
      },
    });
  }, []);

  useEffect(() => {
    let mounted = true;
    async function init() {
      if (navigator.storage?.persist) {
        try {
          const granted = await navigator.storage.persist();
          if (mounted) setStoragePersisted(granted);
        } catch {
          // Ignore browsers blocking persist()
        }
      }
      if (mounted) {
        await loadWorkspace();
        setReady(true);
      }
    }
    init();

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      mounted = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadWorkspace]);

  async function toggleTheme() {
    const next = isDark ? 'light' : 'dark';
    setTheme(next);
    await setSetting('theme', next);
  }

  function handleTabKeyDown(e, idx) {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = TABS[nextIdx];
      if (targetTab.id !== 'log') setEditingSession(null);
      setActiveTab(targetTab.id);
      tabRefs.current[nextIdx]?.focus();
    }
  }

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  const activeProgram = programs.find((p) => p.isActive === 1) || programs[0] || null;

  const onboardingPending =
    !athleteProfile?.onboarded || !athleteProfile?.name || !(athleteProfile?.bodyweightKg > 0);

  const isFullScreenLogger = activeTab === 'log' && inActiveWorkout && !onboardingPending;

  return (
    <div className={`app-shell ${isFullScreenLogger ? 'in-active-workout' : ''} ${activeTab === 'recap' ? 'wrap-shell' : ''}`}>
      {!isFullScreenLogger && (
        <header className="app-header">
          <div className="brand">
            <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '1.5rem' }}>
              <svg width="28" height="28" viewBox="0 0 100 100" aria-hidden="true">
                <rect width="100" height="100" rx="22" fill="#2F5BFF" />
                <path d="M14 80 41 18h18l27 62H68L50 36 32 80Z" fill="#fff" />
                <path d="M36 68 64 52v13L36 81Z" fill="#F5C518" />
              </svg>
              Athix
            </h1>
          </div>

          {!onboardingPending && (
            <div className="header-actions">
              {isOffline && (
                <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', marginInlineEnd: '0.35rem' }}>
                  <WifiSlash size={14} weight="bold" aria-hidden="true" />
                  Offline
                </span>
              )}
              <button
                type="button"
                className="btn btn-ghost icon-btn"
                onClick={toggleTheme}
                aria-label="Switch between light and dark"
              >
                {isDark ? <Sun size={22} weight="bold" aria-hidden="true" /> : <Moon size={22} weight="bold" aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="btn btn-ghost icon-btn"
                onClick={() => setBackupOpen(true)}
                aria-label="Settings and backups"
              >
                <GearSix size={22} weight="bold" aria-hidden="true" />
              </button>
            </div>
          )}
        </header>
      )}

      {!onboardingPending && !isFullScreenLogger && (
        <nav aria-label="Primary sections">
        <div role="tablist" aria-label="Athix views" className="tablist">
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className="tab-btn"
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                onClick={() => {
                  const pausedMessage =
                    tab.id !== 'log' && editingSession ? 'Editing paused — tap Today to resume or Cancel Edit.' : null;
                  setActiveTab(tab.id);
                  if (pausedMessage) setTimeout(() => notify(pausedMessage), 0);
                }}
              >
                <Icon size={22} weight={selected ? 'fill' : 'regular'} aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}

      <main>
        {needRefresh && (
          <div className="notice-line" role="status">
            <span>New version of Athix is ready offline.</span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                if (updateSwFn) updateSwFn(true);
                else window.location.reload();
              }}
            >
              <ArrowsClockwise size={13} weight="bold" aria-hidden="true" />
              Reload
            </button>
          </div>
        )}

        <div role="status" aria-live="polite" className={statusToast ? 'live-toast' : 'visually-hidden'}>
          <span>{statusToast?.text}</span>
          {statusToast?.action && (
            <button
              type="button"
              className="text-link"
              style={{ marginInlineStart: '0.6rem' }}
              onClick={() => {
                statusToast.action.onClick?.();
                setStatusToast(null);
              }}
            >
              {statusToast.action.label}
            </button>
          )}
        </div>

        {!ready ? (
          <p className="muted small">Loading...</p>
        ) : (
          <Suspense fallback={<p className="muted small">Loading view...</p>}>
            <div role="tabpanel" aria-labelledby="tab-log" hidden={activeTab !== 'log'}>
              {activeTab === 'log' && onboardingPending ? (
                <ErrorBoundary>
                  <AthleteOnboarding
                    weightUnit={weightUnit}
                    onComplete={async (profile, nextAction = 'plan-ready') => {
                      await loadWorkspace();
                      setAthleteProfile(profile);
                      notify(profile?.name ? `Welcome, ${profile.name}!` : 'Profile ready.');
                      if (nextAction === 'paste') {
                        setPlanInitialMode('paste');
                        setActiveTab('studio');
                      } else if (nextAction === 'quick') {
                        setRepeatTitle('');
                        setQuickStartNonce((n) => n + 1);
                      }
                    }}
                  />
                </ErrorBoundary>
              ) : activeTab === 'log' ? (
                <ErrorBoundary>
                  <LogWorkout
                    key={`${resetNonce}-${logRound}`}
                    activeProgram={activeProgram}
                    allSessions={sessions}
                    editingSession={editingSession}
                    userMemory={userMemory}
                    athleteProfile={athleteProfile}
                    weightUnit={weightUnit}
                    distUnit={distUnit}
                    quickStartNonce={quickStartNonce}
                    repeatTitle={repeatTitle}
                    startDayId={startDayId}
                    onDayStarted={() => setStartDayId(null)}
                    onQuickStarted={() => setQuickStartNonce(0)}
                    onActiveWorkoutChange={setInActiveWorkout}
                    onEditSession={(session) => setEditingSession(session)}
                    onCancelEdit={() => {
                      setEditingSession(null);
                      setActiveTab('compare');
                    }}
                    onSessionSaved={async (savedId) => {
                      setEditingSession(null);
                      await loadWorkspace();
                      setSelectedSessionId(savedId);
                      setLogRound((n) => n + 1);
                      setActiveTab('compare');
                    }}
                    onGoToStudio={() => setActiveTab('studio')}
                    onMemoryChanged={loadWorkspace}
                    onNotify={notify}
                  />
                </ErrorBoundary>
              ) : null}
            </div>

            <div role="tabpanel" aria-labelledby="tab-studio" hidden={activeTab !== 'studio'}>
              {activeTab === 'studio' && (
                <ErrorBoundary>
                  <ProgramStudio
                    programs={programs}
                    activeProgram={activeProgram}
                    allSessions={sessions}
                    athleteProfile={athleteProfile}
                    userMemory={userMemory}
                    weightUnit={weightUnit}
                    initialMode={planInitialMode}
                    onInitialModeConsumed={() => setPlanInitialMode(null)}
                    onWeightUnitChange={async (nextUnit) => {
                      await setSetting('weightUnit', nextUnit);
                      setWeightUnit(nextUnit);
                    }}
                    onProgramSaved={async (opts) => {
                      await loadWorkspace();
                      if (opts?.goToLog) {
                        setEditingSession(null);
                        setStartDayId(opts.startDayId || null);
                        setActiveTab('log');
                      }
                    }}
                    onMemoryChanged={loadWorkspace}
                    onNotify={notify}
                  />
                </ErrorBoundary>
              )}
            </div>

            <div role="tabpanel" aria-labelledby="tab-compare" hidden={activeTab !== 'compare'}>
              {activeTab === 'compare' && (
                <ErrorBoundary>
                  <CompareAndGraphs
                    allSessions={sessions}
                    selectedSessionId={selectedSessionId}
                    athleteProfile={athleteProfile}
                    weightUnit={weightUnit}
                    distUnit={distUnit}
                    onGoToLog={() => setActiveTab('log')}
                    onGoToWrap={() => setActiveTab('recap')}
                    onNotify={notify}
                    onEditSession={(session) => {
                      setEditingSession(session);
                      setActiveTab('log');
                    }}
                    onRepeatSession={async (session) => {
                      if (!session) return;
                      const draftKey = `draft-freestyle-${toLocalDateString(new Date())}`;
                      if (draftHasWork(await db.drafts.get(draftKey))) {
                        notify('Finish or discard your quick workout on Today first.');
                        return;
                      }
                      const { stripWeekdayPrefix } = await import('./components/LogWorkout.jsx');
                      const repeatDraft = {
                        dayTitle: stripWeekdayPrefix(session.dayTitle) || 'Quick Workout',
                        items: (session.items || []).map((it, idx) => ({
                          ...it,
                          id: `ex-rep-${Date.now()}-${idx}`,
                          skipped: false,
                          completed: false,
                          touched: false,
                          orderIndex: idx,
                          rawQuickInput: '',
                          scoreInput: '',
                          scoreDisplay: '',
                          numericScore: null,
                          durationInput: '',
                          durationSec: null,
                          note: '',
                          prevMatch: { ...it, prevMatch: undefined, prevDate: session.localDate },
                          sets: (it.sets || []).map((st) => ({
                            ...st,
                            done: false,
                            edited: false,
                            completedAt: undefined,
                            actualRestSec: undefined,
                          })),
                        })),
                      };
                      await db.drafts.put({ key: draftKey, data: repeatDraft, updatedAt: Date.now() });
                      setEditingSession(null);
                      setRepeatTitle(repeatDraft.dayTitle);
                      setQuickStartNonce((n) => n + 1);
                      setActiveTab('log');
                      notify(`Loaded "${repeatDraft.dayTitle}" to do again.`);
                    }}
                    onDeleteSession={async (sessionId) => {
                      await db.sessions.delete(sessionId);
                      await loadWorkspace();
                      setSelectedSessionId(null);
                      notify('Session deleted.');
                    }}
                  />
                </ErrorBoundary>
              )}
            </div>

            <div role="tabpanel" aria-labelledby="tab-recap" hidden={activeTab !== 'recap'}>
              {activeTab === 'recap' && (
                <ErrorBoundary>
                  <RecapView
                    allSessions={sessions}
                    allPrograms={programs}
                    athleteProfile={athleteProfile}
                    weightUnit={weightUnit}
                    distUnit={distUnit}
                    lastBackupAt={lastBackupAt}
                    onBackupDone={async () => {
                      await loadWorkspace();
                      notify('Exported offline JSON backup.');
                    }}
                    onOpenSession={(sid) => {
                      setSelectedSessionId(sid);
                      setActiveTab('compare');
                    }}
                    onGoToLog={() => setActiveTab('log')}
                    onNotify={notify}
                  />
                </ErrorBoundary>
              )}
            </div>
          </Suspense>
        )}
      </main>

      {backupOpen && (
        <Suspense fallback={null}>
          <BackupDialog
            open={backupOpen}
            onClose={() => setBackupOpen(false)}
            weightUnit={weightUnit}
            distUnit={distUnit}
            athleteProfile={athleteProfile}
            lastBackupAt={lastBackupAt}
            storagePersisted={storagePersisted}
            onUnitsChange={({ weightUnit: w, distUnit: d }) => {
              setWeightUnit(w);
              setDistUnit(d);
            }}
            onDataChanged={async (opts) => {
              await loadWorkspace();
              if (opts?.reset) {
                setEditingSession(null);
                setSelectedSessionId(null);
                setResetNonce((n) => n + 1);
                setActiveTab('log');
              }
            }}
            onNotify={notify}
          />
        </Suspense>
      )}
    </div>
  );
}
