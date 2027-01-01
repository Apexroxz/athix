import { APP_VERSION } from '../lib/version.js';
import { useEffect, useRef, useState } from 'react';
import { DownloadSimple, UploadSimple, Trash, X } from '@phosphor-icons/react';
import {
  db,
  downloadJsonBackupFile,
  exportSessionsCsv,
  exportTextFile,
  importAllDataJson,
  getSetting,
  setSetting,
} from '../lib/db.js';
import { toLocalDateString } from '../lib/db.js';
import { importHevyOrStrongCsv } from '../lib/csvImporter.js';
import { convertWeightFromKg, convertWeightToKg } from '../lib/modalities.js';
import {
  getHapticsEnabled,
  getSoundEnabled,
  setHapticsEnabled,
  setSoundEnabled,
} from '../lib/gymUtilities.js';
import { getWeeklyWrapNotifEnabled, syncWeeklyWrapNotification } from '../lib/notifications.js';
import { buildMesocyclePlan, computeMafTargetHr, getFocusDefaults } from '../lib/sportsScience.js';
import { checkStaticUpdate } from '../lib/nativeDevice.js';

const FOCUS_OPTIONS = ['Strength', 'Hybrid', 'Boxing / Combat', 'Running', 'CrossFit'];

export default function BackupDialog({
  open,
  onClose,
  weightUnit,
  distUnit,
  athleteProfile,
  lastBackupAt,
  storagePersisted,
  onUnitsChange,
  onDataChanged,
  onNotify,
}) {
  const dialogRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [importMode, setImportMode] = useState('merge');
  const [confirmClear, setConfirmClear] = useState(false);
  const [resetTyped, setResetTyped] = useState('');
  const [pendingReplaceJson, setPendingReplaceJson] = useState(null);
  const [soundOn, setSoundOn] = useState(() => getSoundEnabled());
  const [hapticsOn, setHapticsOn] = useState(() => getHapticsEnabled());
  const [weeklyWrapNotif, setWeeklyWrapNotif] = useState(() => getWeeklyWrapNotifEnabled());
  const [effortScale, setEffortScale] = useState(() => {
    try {
      return localStorage.getItem('athix_effort_scale') === 'rpe' ? 'rpe' : 'rir';
    } catch {
      return 'rir';
    }
  });
  const [mafCategory, setMafCategory] = useState(() => {
    try {
      return localStorage.getItem('athix_maf_category') || 'c';
    } catch {
      return 'c';
    }
  });
  const [mesoWeeks, setMesoWeeks] = useState(5);
  const [profName, setProfName] = useState(athleteProfile?.name || '');
  const [profBw, setProfBw] = useState(
    athleteProfile?.bodyweightKg ? String(convertWeightFromKg(athleteProfile.bodyweightKg, weightUnit)) : ''
  );
  const [profAge, setProfAge] = useState(athleteProfile?.age ? String(athleteProfile.age) : '');
  const [bwLog, setBwLog] = useState([]);
  const [bwInput, setBwInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [profFocuses, setProfFocuses] = useState(() =>
    Array.isArray(athleteProfile?.focuses) && athleteProfile.focuses.length
      ? athleteProfile.focuses
      : athleteProfile?.focus
      ? [athleteProfile.focus]
      : ['Strength']
  );

  useEffect(() => {
    setSoundOn(getSoundEnabled());
    setHapticsOn(getHapticsEnabled());
    setWeeklyWrapNotif(getWeeklyWrapNotifEnabled());
    setProfName(athleteProfile?.name || '');
    setProfBw(athleteProfile?.bodyweightKg ? String(convertWeightFromKg(athleteProfile.bodyweightKg, weightUnit)) : '');
    setProfAge(athleteProfile?.age ? String(athleteProfile.age) : '');
    if (open) {
      getSetting('bodyweightLog', []).then((rows) => {
        setBwLog(Array.isArray(rows) ? rows : []);
      }).catch(() => {});
    }
    setProfFocuses(
      Array.isArray(athleteProfile?.focuses) && athleteProfile.focuses.length
        ? athleteProfile.focuses
        : athleteProfile?.focus
        ? [athleteProfile.focus]
        : ['Strength']
    );
  }, [athleteProfile, weightUnit, open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) {
      dlg.close();
      setConfirmClear(false);
    }
  }, [open]);

  const savedFocuses = Array.isArray(athleteProfile?.focuses) && athleteProfile.focuses.length
    ? athleteProfile.focuses
    : athleteProfile?.focus
    ? [athleteProfile.focus]
    : ['Strength'];
  const savedBwStr = athleteProfile?.bodyweightKg
    ? String(convertWeightFromKg(athleteProfile.bodyweightKg, weightUnit))
    : '';
  const savedAgeStr = athleteProfile?.age ? String(athleteProfile.age) : '';

  const profBwNum = Number(profBw);
  const profAgeNum = Number(profAge);
  const isProfileValid =
    profName.trim().length > 0 &&
    Number.isFinite(profBwNum) &&
    profBwNum >= 25 &&
    profBwNum <= 350 &&
    Number.isFinite(profAgeNum) &&
    profAgeNum >= 12 &&
    profAgeNum <= 99 &&
    profFocuses.length > 0;
  const isProfileDirty =
    profName.trim() !== (athleteProfile?.name || '') ||
    profBw.trim() !== savedBwStr ||
    profAge.trim() !== savedAgeStr ||
    profFocuses.length !== savedFocuses.length ||
    profFocuses.some((f) => !savedFocuses.includes(f));

  async function handleExportJson() {
    const savedAt = await downloadJsonBackupFile();
    if (!savedAt) return;
    await onDataChanged();
    onNotify('Saved offline backup file.');
  }

  async function handleExportCsv() {
    const csv = await exportSessionsCsv(weightUnit);
    const outcome = await exportTextFile(`athix-workouts-${toLocalDateString(new Date())}.csv`, csv, 'text/csv');
    if (outcome !== 'cancelled') {
      onNotify('Saved workout spreadsheet (CSV).');
    }
  }

  async function handleImportJson(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      if (importMode === 'replace') {
        setPendingReplaceJson(text);
        return;
      }
      const summary = await importAllDataJson(text, { mode: 'merge' });
      await onDataChanged();
      onNotify(`Merged ${summary.addedPrograms} plan(s) and ${summary.addedSessions} workout(s).`);
      onClose();
    } catch (err) {
      onNotify(err.message || 'Could not read that backup file.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function confirmReplaceRestore() {
    if (!pendingReplaceJson) return;
    setBusy(true);
    try {
      await importAllDataJson(pendingReplaceJson, { mode: 'replace' });
      setPendingReplaceJson(null);
      await onDataChanged();
      onNotify('Replaced local data from backup.');
      onClose();
    } catch (err) {
      onNotify(err.message || 'Could not restore that backup file.');
      setPendingReplaceJson(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleImportCsv(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const res = await importHevyOrStrongCsv(text, weightUnit);
      await onDataChanged();
      onNotify(`Imported ${res.added} workout(s) from CSV (${res.totalFound} found).`);
      onClose();
    } catch (err) {
      onNotify(err.message || 'Failed to import CSV.');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleClearAll() {
    if (!confirmClear) {
      setConfirmClear(true);
      setResetTyped('');
      return;
    }
    if (resetTyped.trim().toUpperCase() !== 'RESET') {
      onNotify('Type RESET to confirm erasing all device data.');
      return;
    }
    await db.transaction('rw', db.programs, db.sessions, db.drafts, db.settings, db.memory, async () => {
      await db.programs.clear();
      await db.sessions.clear();
      await db.drafts.clear();
      await db.memory.clear();
      await db.settings.delete('lastBackupAt');
      await db.settings.delete('athleteProfile');
    });
    setConfirmClear(false);
    setResetTyped('');
    await onDataChanged({ reset: true });
    onNotify('Cleared all local data.');
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      aria-labelledby="backup-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-header">
        <h2 id="backup-dialog-title" className="sheet-title" style={{ fontSize: '1.08rem' }}>
          Settings &amp; Backups
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close settings">
          <X size={16} aria-hidden="true" />
          <span>Close</span>
        </button>
      </div>

      <div className="bento-card" style={{ marginBlockEnd: '1rem', padding: '0.85rem' }}>
        <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>1 · Profile</div>
        <div className="grid-2" style={{ gap: '0.5rem', marginBlockEnd: '0.5rem' }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="settings-prof-name" className="field-label">Name</label>
            <input
              id="settings-prof-name"
              type="text"
              value={profName}
              onChange={(e) => setProfName(e.target.value)}
              placeholder="Your Name"
            />
          </div>
          <div>
            <label htmlFor="settings-prof-bw" className="field-label">Bodyweight ({weightUnit})</label>
            <input
              id="settings-prof-bw"
              type="number"
              value={profBw}
              onChange={(e) => setProfBw(e.target.value)}
              placeholder={weightUnit}
            />
          </div>
          <div>
            <label htmlFor="settings-prof-age" className="field-label">Age</label>
            <input
              id="settings-prof-age"
              type="number"
              value={profAge}
              onChange={(e) => setProfAge(e.target.value)}
              placeholder="Age"
            />
          </div>
        </div>
        <div style={{ marginBlockEnd: '0.6rem' }}>
          <span className="field-label" style={{ marginBlockEnd: '0.35rem' }}>Training Focus</span>
          <div className="day-strip" style={{ flexWrap: 'wrap', marginBlockEnd: 0 }}>
            {FOCUS_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                className={`seg-btn ${profFocuses.includes(opt) ? 'active' : ''}`}
                onClick={() => {
                  setProfFocuses((prev) => (prev.includes(opt) ? prev.filter((f) => f !== opt) : [...prev, opt]));
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <span className="small muted">
            {profFocuses.length === 0
              ? 'Select at least 1 focus'
              : Number(profAge) >= 12
              ? `Est. Max HR: ${Math.round(208 - 0.7 * Number(profAge))} bpm`
              : 'Used for ×BW strength & HR zones'}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!isProfileValid || !isProfileDirty}
            onClick={async () => {
              const nextFocus = profFocuses[0] || 'Strength';
              const focusChanged = nextFocus !== (athleteProfile?.focus || savedFocuses[0]);
              await setSetting('athleteProfile', {
                name: profName.trim(),
                bodyweightKg: convertWeightToKg(profBwNum, weightUnit),
                age: Math.round(profAgeNum),
                focus: nextFocus,
                focuses: profFocuses,
                onboarded: true,
              });
              if (focusChanged) {
                const defs = getFocusDefaults(profFocuses);
                try {
                  localStorage.setItem('athix_rest_preset_sec', String(defs.defaultRestSec));
                  localStorage.setItem('athix_effort_scale', defs.defaultEffortScale);
                } catch { /* ignore */ }
                setEffortScale(defs.defaultEffortScale);
                onNotify(`Saved profile — defaults updated (${defs.defaultRestSec}s rest · ${defs.defaultEffortScale.toUpperCase()}).`);
              } else {
                onNotify('Saved Athlete Profile.');
              }
              await onDataChanged();
            }}
          >
            Save Profile
          </button>
        </div>
      </div>

      <div className="field-label" style={{ marginBlockEnd: '0.4rem' }}>Bodyweight check-ins</div>
      <div className="bento-card" style={{ marginBlockEnd: '1rem', display: 'grid', gap: '0.5rem' }}>
        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
          <input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="25"
            max="350"
            aria-label={`Today's bodyweight in ${weightUnit}`}
            placeholder={`Weight (${weightUnit})`}
            value={bwInput}
            onChange={(e) => setBwInput(e.target.value)}
            style={{ flex: 1, minWidth: 0 }}
          />
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="40"
            max="200"
            aria-label="Optional waist in cm"
            placeholder="Waist cm"
            value={waistInput}
            onChange={(e) => setWaistInput(e.target.value)}
            style={{ width: '92px', flexShrink: 0 }}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!(Number(bwInput) >= 25 && Number(bwInput) <= 350)}
            onClick={async () => {
              const kg = convertWeightToKg(Number(bwInput), weightUnit);
              const waistCm = Number(waistInput) >= 40 && Number(waistInput) <= 200 ? Number(waistInput) : null;
              const today = toLocalDateString(new Date());
              const next = [...bwLog.filter((r) => r.date !== today), { date: today, weightKg: kg, ...(waistCm ? { waistCm } : {}) }]
                .sort((a, b) => a.date.localeCompare(b.date));
              setBwLog(next);
              setBwInput('');
              setWaistInput('');
              await setSetting('bodyweightLog', next);
              onNotify(`Logged bodyweight: ${Number(bwInput)} ${weightUnit}${waistCm ? ` · ${waistCm}cm waist` : ''}.`);
            }}
          >
            Log
          </button>
        </div>
        {bwLog.length >= 2 && (() => {
          const pts = bwLog.slice(-14).map((r) => convertWeightFromKg(r.weightKg, weightUnit));
          const min = Math.min(...pts);
          const max = Math.max(...pts);
          const span = max - min || 1;
          const w = 260;
          const h = 38;
          const pad = 4;
          const coords = pts.map((v, i) => {
            const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
            const y = h - pad - ((v - min) / span) * (h - pad * 2);
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          }).join(' ');
          return (
            <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: '38px' }} aria-label="Bodyweight trend sparkline">
              <polyline fill="none" stroke="var(--signal)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" points={coords} />
            </svg>
          );
        })()}
        {bwLog.length > 0 ? (
          <div style={{ display: 'grid', gap: '0.25rem' }}>
            {bwLog.slice(-4).reverse().map((row, idx, arr) => {
              const disp = convertWeightFromKg(row.weightKg, weightUnit);
              const prevRow = arr[idx + 1];
              const diff = prevRow ? Number((disp - convertWeightFromKg(prevRow.weightKg, weightUnit)).toFixed(1)) : null;
              return (
                <div key={row.date} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span className="muted">{row.date}</span>
                  <span className="num">
                    <strong>{disp} {weightUnit}</strong>
                    {row.waistCm ? <span className="small muted"> · {row.waistCm}cm</span> : null}
                    {diff !== null && diff !== 0 && (
                      <span className="small muted"> ({diff > 0 ? `+${diff}` : diff})</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="small muted">No check-ins yet. Saved locally in your backups.</div>
        )}
      </div>

      <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>2 · Units</div>
      <div className="grid-2" style={{ marginBlockEnd: '1rem' }}>
        <div>
          <label htmlFor="weight-unit-select" className="field-label">
            Weight Display Unit
          </label>
          <select
            id="weight-unit-select"
            value={weightUnit}
            onChange={(e) => {
              const nextUnit = e.target.value;
              onUnitsChange({ weightUnit: nextUnit, distUnit });
              setSetting('weightUnit', nextUnit).catch(() => {});
            }}
          >
            <option value="kg">Kilograms (kg)</option>
            <option value="lbs">Pounds (lbs)</option>
          </select>
        </div>

        <div>
          <label htmlFor="dist-unit-select" className="field-label">
            Distance Display Unit
          </label>
          <select
            id="dist-unit-select"
            value={distUnit}
            onChange={(e) => {
              const nextDist = e.target.value;
              onUnitsChange({ weightUnit, distUnit: nextDist });
              setSetting('distUnit', nextDist).catch(() => {});
            }}
          >
            <option value="km">Kilometers (km)</option>
            <option value="mi">Miles (mi)</option>
          </select>
        </div>
      </div>

      <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>3 · Training Effort &amp; Aerobic HR (est.)</div>
      <div className="btn-grid-2" style={{ marginBlockEnd: '0.6rem' }}>
        <button
          type="button"
          className={`seg-btn ${effortScale === 'rir' ? 'active' : ''}`}
          aria-pressed={effortScale === 'rir'}
          onClick={() => {
            setEffortScale('rir');
            try { localStorage.setItem('athix_effort_scale', 'rir'); } catch { /* ignore */ }
          }}
        >
          RIR (0–4 left)
        </button>
        <button
          type="button"
          className={`seg-btn ${effortScale === 'rpe' ? 'active' : ''}`}
          aria-pressed={effortScale === 'rpe'}
          onClick={() => {
            setEffortScale('rpe');
            try { localStorage.setItem('athix_effort_scale', 'rpe'); } catch { /* ignore */ }
          }}
        >
          RPE (6–10)
        </button>
      </div>
      {(() => {
        const maf = computeMafTargetHr(profAge || athleteProfile?.age, mafCategory);
        return (
          <div style={{ marginBlockEnd: '1rem', display: 'grid', gap: '0.4rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <span className="small muted">MAF 180 Aerobic HR (est.)</span>
              <span className="small num" style={{ fontWeight: 600 }}>
                {maf ? `${maf.zoneLow}–${maf.zoneHigh} bpm` : 'Enter age above'}
              </span>
            </div>
            <select
              aria-label="MAF 180 fitness category"
              value={mafCategory}
              onChange={(e) => {
                setMafCategory(e.target.value);
                try { localStorage.setItem('athix_maf_category', e.target.value); } catch { /* ignore */ }
              }}
            >
              <option value="a">Recovering from illness / regular meds (−10)</option>
              <option value="b">Injured, inconsistent, or returning (−5)</option>
              <option value="c">Consistent up to 2 years (0)</option>
              <option value="d">Consistent &gt;2 years, progressing (+5)</option>
            </select>
            <div style={{ marginBlockStart: '0.45rem', padding: '0.65rem', borderRadius: '12px', background: 'var(--surface-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBlockEnd: '0.4rem' }}>
                <span className="small" style={{ fontWeight: 600 }}>Mesocycle guide (est.)</span>
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  {[4, 5, 6].map((w) => (
                    <button
                      key={w}
                      type="button"
                      className={`seg-btn ${mesoWeeks === w ? 'active' : ''}`}
                      style={{ minHeight: '44px', minWidth: '48px', padding: '0 0.55rem', fontSize: '0.8rem' }}
                      onClick={() => setMesoWeeks(w)}
                    >
                      {w} wk
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'grid', gap: '0.2rem' }}>
                {buildMesocyclePlan({ weeks: mesoWeeks }).map((wk) => (
                  <div key={wk.week} className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span>
                      <strong>Wk {wk.week}</strong> · {wk.phase}
                    </span>
                    <span className="muted num">
                      {wk.setsPerMuscle} sets/muscle · {wk.targetRir} RIR
                    </span>
                  </div>
                ))}
              </div>
              <p className="small muted" style={{ margin: '0.4rem 0 0' }}>
                {getFocusDefaults(profFocuses).mesocycleNote}
              </p>
            </div>
          </div>
        );
      })()}

      <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>4 · Sound &amp; Haptics</div>
      <div className="btn-grid-2" style={{ marginBlockEnd: '1rem' }}>
        <button
          type="button"
          className={`seg-btn ${soundOn ? 'active' : ''}`}
          aria-pressed={soundOn}
          onClick={() => {
            const next = !soundOn;
            setSoundOn(next);
            setSoundEnabled(next);
          }}
        >
          Sound: {soundOn ? 'On' : 'Off'}
        </button>
        <button
          type="button"
          className={`seg-btn ${hapticsOn ? 'active' : ''}`}
          aria-pressed={hapticsOn}
          onClick={() => {
            const next = !hapticsOn;
            setHapticsOn(next);
            setHapticsEnabled(next);
          }}
        >
          Haptics: {hapticsOn ? 'On' : 'Off'}
        </button>
      </div>

      <div className="field-label" style={{ marginBlockEnd: '0.45rem' }}>5 · Notifications</div>
      <div style={{ marginBlockEnd: '1rem' }}>
        <button
          type="button"
          className={`seg-btn ${weeklyWrapNotif ? 'active' : ''}`}
          aria-pressed={weeklyWrapNotif}
          style={{ width: '100%', justifyContent: 'space-between', display: 'flex', alignItems: 'center' }}
          onClick={async () => {
            const next = !weeklyWrapNotif;
            const ok = await syncWeeklyWrapNotification(next);
            setWeeklyWrapNotif(next && ok);
            if (next && !ok) {
              onNotify('Notification permission denied.');
            } else {
              onNotify(next ? 'Weekly wrap reminder enabled.' : 'Weekly wrap reminder off.');
            }
          }}
        >
          <span>Weekly wrap reminder</span>
          <span>{weeklyWrapNotif ? 'On' : 'Off'}</span>
        </button>
      </div>

      <div className="field-label" style={{ marginBlockEnd: '0.35rem' }}>6 · Backup &amp; Data</div>
      <p className="small muted" style={{ marginBlockEnd: '0.85rem' }}>
        Saved locally on your device (
        {storagePersisted ? 'protected storage active' : 'add to Home Screen for best protection'}).{' '}
        {lastBackupAt
          ? (() => {
              const days = Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / 86400000);
              const rel = days <= 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
              return `Last backup: ${rel} (${new Date(lastBackupAt).toLocaleDateString()}).`;
            })()
          : 'No backup saved yet.'}
      </p>

      <div style={{ marginBlockEnd: '0.75rem' }}>
        <label htmlFor="import-mode-select" className="field-label">
          When Importing a Backup
        </label>
        <select
          id="import-mode-select"
          value={importMode}
          onChange={(e) => setImportMode(e.target.value)}
        >
          <option value="merge">Merge with existing workouts (Safe)</option>
          <option value="replace">Replace all local data</option>
        </select>
      </div>

      <div className="btn-grid-2" style={{ marginBlockEnd: '0.75rem' }}>
        <button type="button" className="btn btn-primary" style={{ whiteSpace: 'nowrap' }} onClick={handleExportJson}>
          <DownloadSimple size={16} weight="bold" aria-hidden="true" />
          Save Backup
        </button>
        <button type="button" className="btn" style={{ whiteSpace: 'nowrap' }} onClick={handleExportCsv}>
          <DownloadSimple size={16} weight="bold" aria-hidden="true" />
          Spreadsheet (CSV)
        </button>
        <label className="btn" style={{ cursor: 'pointer', gridColumn: '1 / -1' }}>
          <UploadSimple size={16} weight="bold" aria-hidden="true" />
          {busy ? 'Restoring...' : 'Restore Backup'}
          <input type="file" accept=".json,application/json" hidden onChange={handleImportJson} />
        </label>
        <label className="btn" style={{ cursor: 'pointer', gridColumn: '1 / -1' }}>
          <UploadSimple size={16} weight="bold" aria-hidden="true" />
          Import from Another App (CSV)
          <input type="file" accept=".csv,text/csv" hidden onChange={handleImportCsv} />
        </label>
      </div>

      {pendingReplaceJson && (
        <div className="bento-card" role="alertdialog" style={{ marginBlockEnd: '0.85rem', padding: '0.85rem' }}>
          <div style={{ fontWeight: 700, marginBlockEnd: '0.25rem' }}>Replace all local data?</div>
          <p className="small muted" style={{ marginBlockEnd: '0.6rem' }}>
            This will overwrite your current workouts and plans with the backup file.
          </p>
          <div className="toolbar">
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={confirmReplaceRestore}>
              Yes, Replace All
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setPendingReplaceJson(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div style={{ paddingBlockStart: '0.85rem' }}>
        {confirmClear && (
          <div style={{ marginBlockEnd: '0.55rem' }}>
            <label htmlFor="reset-confirm-input" className="field-label">
              Type RESET to erase all local data
            </label>
            <input
              id="reset-confirm-input"
              type="text"
              value={resetTyped}
              onChange={(e) => setResetTyped(e.target.value)}
              placeholder="RESET"
            />
          </div>
        )}
        <button
          type="button"
          className="btn btn-danger"
          style={{ width: '100%' }}
          disabled={confirmClear && resetTyped.trim().toUpperCase() !== 'RESET'}
          onClick={handleClearAll}
        >
          <Trash size={16} weight="bold" aria-hidden="true" />
          {confirmClear ? 'Confirm Erase All Data' : 'Reset All Local Data'}
        </button>
        {confirmClear && (
          <button
            type="button"
            className="text-link"
            style={{ marginInline: 'auto', display: 'block', marginBlockStart: '0.45rem' }}
            onClick={() => {
              setConfirmClear(false);
              setResetTyped('');
            }}
          >
            Cancel reset
          </button>
        )}
      </div>
      <div style={{ paddingBlockStart: '0.75rem', borderBlockStart: '1px solid var(--border)', marginBlockStart: '0.75rem', display: 'grid', gap: '0.5rem' }}>
        <div className="bento-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Health Connect (optional)</div>
            <div className="small muted">
              Off by default. Will sync sleep, resting HR &amp; HRV for smarter recovery context.
            </div>
          </div>
          <span className="small muted" style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>Soon</span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          style={{ width: '100%' }}
          onClick={async () => {
            try {
              const info = await checkStaticUpdate(APP_VERSION);
              if (info.updateAvailable) {
                onNotify(`Athix v${info.latest} is available — download from athix-d800d.web.app/download.html`);
              } else {
                onNotify(`You are on the latest version (v${APP_VERSION}).`);
              }
            } catch {
              onNotify('Could not check updates offline. Connect to internet and try again.');
            }
          }}
        >
          Check for updates (v{APP_VERSION})
        </button>
      </div>
      <div className="small muted" style={{ textAlign: 'center', marginBlockStart: '0.85rem', paddingBlockStart: '0.75rem', borderBlockStart: '1px solid var(--border)' }}>
        <strong style={{ color: 'var(--text)' }}>Athix</strong> · Same work. Better you. · Log it. Beat it.
      </div>
    </dialog>
  );
}
