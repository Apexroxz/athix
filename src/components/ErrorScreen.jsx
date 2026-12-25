import { useState } from 'react';
import { ArrowsClockwise, DownloadSimple, Bug } from '@phosphor-icons/react';
import { downloadJsonBackupFile } from '../lib/db.js';

export default function ErrorScreen({ error, onRestart }) {
  const [saving, setSaving] = useState(false);

  async function handleSaveBackup() {
    setSaving(true);
    try {
      await downloadJsonBackupFile();
    } catch (err) {
      // Fallback: full page reload so the user can at least restart.
      window.location.reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        padding: '1rem',
        textAlign: 'center',
        background: 'var(--bg)',
        color: 'var(--text)',
      }}
    >
      <Bug size={48} weight="bold" style={{ color: 'var(--danger)', marginBlockEnd: '1rem' }} aria-hidden="true" />
      <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBlockEnd: '0.5rem' }}>
        Something went wrong
      </h1>
      <p style={{ marginBlockEnd: '1.5rem', maxWidth: '340px', lineHeight: 1.5, opacity: 0.85 }}>
        Athix hit an unexpected error and can't show your workout data right now. Your saved plans and
        workouts are still on this device — tap "Save Backup" to export them, then "Restart" to reload.
      </p>
      {error && (
        <details
          style={{
            marginBlockEnd: '1.5rem',
            textAlign: 'left',
            width: '100%',
            maxWidth: '340px',
            color: 'var(--muted)',
            fontSize: '0.85rem',
          }}
        >
          <summary style={{ cursor: 'pointer', fontWeight: 600, marginBlockEnd: '0.35rem' }}>
            Show error details
          </summary>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-all', background: 'var(--surface)', padding: '0.6rem', borderRadius: '8px' }}>{String(error)}</pre>
        </details>
      )}
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={onRestart}
          style={{ minBlockSize: '48px', padding: '0.55rem 1.25rem', fontSize: '0.95rem' }}
        >
          <ArrowsClockwise size={16} weight="bold" aria-hidden="true" />
          <span style={{ marginInlineStart: '0.4rem' }}>Restart</span>
        </button>
        <button
          type="button"
          className="btn"
          onClick={handleSaveBackup}
          disabled={saving}
          style={{ minBlockSize: '48px', padding: '0.55rem 1.25rem', fontSize: '0.95rem' }}
        >
          <DownloadSimple size={16} weight="bold" aria-hidden="true" />
          <span style={{ marginInlineStart: '0.4rem' }}>
            {saving ? 'Saving...' : 'Save Backup'}
          </span>
        </button>
      </div>
    </div>
  );
}
