import { useEffect, useRef, useState } from 'react';
import { ShareNetwork } from '@phosphor-icons/react';
import { computeSessionEffortScore } from '../lib/analytics.js';

export async function shareOrDownloadPng(blob, filename) {
  let isNative = false;
  try {
    const { Capacitor } = await import('@capacitor/core');
    isNative = Capacitor.isNativePlatform();
    if (isNative) {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const res = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
      });
      await Share.share({
        title: filename,
        files: [res.uri],
        dialogTitle: 'Share workout card',
      });
      return 'shared';
    }
  } catch (err) {
    if (String(err?.message || '').toLowerCase().includes('cancel')) return 'cancelled';
    if (isNative) return 'error';
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export async function generateWrapPosterCard({
  periodType,
  recap,
  weekStreak,
  weightUnit,
  distUnit,
  athleteProfile,
  onNotify,
}) {
  if (!recap) return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0e1424';
    ctx.fillRect(0, 0, 1080, 1080);

    // Cobalt A-with-rising-crossbar mark
    ctx.fillStyle = '#2f5bff';
    ctx.beginPath();
    ctx.roundRect(72, 64, 52, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px "Barlow Condensed", system-ui, sans-serif';
    ctx.fillText('A', 89, 103);
    ctx.fillStyle = '#f5c518';
    ctx.fillRect(85, 96, 26, 5);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Barlow Condensed", system-ui, sans-serif';
    const brand = athleteProfile?.name ? `ATHIX · ${athleteProfile.name.toUpperCase().slice(0, 18)}` : 'ATHIX';
    ctx.fillText(brand, 140, 104);

    ctx.fillStyle = '#c5cad8';
    ctx.font = '600 26px "Barlow", system-ui, sans-serif';
    ctx.fillText(`${periodType.toUpperCase()} WRAP · ${recap.bounds.label.toUpperCase()}`, 72, 175);

    ctx.fillStyle = '#f5c518';
    ctx.font = '700 132px "Barlow Condensed", system-ui, sans-serif';
    ctx.fillText(`${recap.curr.sessionsCount} WORKOUTS`, 72, 320);

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 36px "Barlow", system-ui, sans-serif';
    ctx.fillText(`${weekStreak}W STREAK  ·  EFFORT ${recap.avgEffortScore || 0}/100`, 72, 392);

    ctx.fillStyle = '#2a3248';
    ctx.fillRect(72, 445, 936, 3);

    const stats = [
      ['VOLUME LIFTED', `${recap.displayVolume.toLocaleString()} ${weightUnit}`],
      ['DISTANCE', `${recap.displayDistance} ${distUnit}`],
      ['ACTIVE TIME', `${recap.curr.totalDurationMin} min`],
      ['BOXING / ROUNDS', `${recap.curr.totalRounds} rds`],
    ];
    let y = 530;
    for (const [k, v] of stats) {
      ctx.fillStyle = '#9e9a90';
      ctx.font = '600 26px "JetBrains Mono", monospace';
      ctx.fillText(k, 72, y);
      ctx.fillStyle = '#f2efe9';
      ctx.font = '800 46px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(v, 1008, y + 6);
      ctx.textAlign = 'left';
      y += 96;
    }

    ctx.fillStyle = '#5c5951';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.fillText('OFFLINE WORKOUT LOG · ATHIX', 72, 1008);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      const outcome = await shareOrDownloadPng(blob, `athix-${periodType}-wrap.png`);
      if (outcome === 'shared') onNotify?.('Shared wrap card.');
      else if (outcome === 'downloaded') onNotify?.('Saved 1080×1080 wrap card.');
      else if (outcome === 'error') onNotify?.('Could not share wrap card on device.');
    }
  } catch {
    onNotify?.('Could not generate wrap card.');
  }
}

export default function ShareCardButton({ session, overall, rows, athleteProfile, onNotify }) {
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  async function handleGenerateCard(transparent = false) {
    if (!session) return;
    setMenuOpen(false);
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');

      if (transparent) {
        ctx.clearRect(0, 0, 1080, 1080);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 3;
      } else {
        ctx.fillStyle = '#0e1424';
        ctx.fillRect(0, 0, 1080, 1080);
      }

      ctx.fillStyle = '#2f5bff';
      ctx.beginPath();
      ctx.roundRect(72, 64, 52, 52, 12);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 38px "Barlow Condensed", system-ui, sans-serif';
      ctx.fillText('A', 89, 103);
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(85, 96, 26, 5);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 40px "Barlow Condensed", system-ui, sans-serif';
      const brandLine = athleteProfile?.name
        ? `ATHIX · ${athleteProfile.name.toUpperCase().slice(0, 18)}`
        : 'ATHIX';
      ctx.fillText(brandLine, 140, 104);

      const effort = computeSessionEffortScore(session);
      ctx.fillStyle = '#c5cad8';
      ctx.font = '600 28px "Barlow", system-ui, sans-serif';
      ctx.fillText(`${session.localDate}  ·  EFFORT ${effort}/100`, 72, 175);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 76px "Barlow Condensed", system-ui, sans-serif';
      ctx.fillText(session.dayTitle.toUpperCase().slice(0, 22), 72, 264);

      const pctStr = overall?.pctText || 'LOGGED';
      ctx.fillStyle = overall?.direction === 'down' ? '#c9252d' : overall?.direction === 'up' ? '#157a4b' : '#2f5bff';
      ctx.font = '700 144px "Barlow Condensed", system-ui, sans-serif';
      ctx.fillText(pctStr, 72, 434);

      ctx.fillStyle = transparent ? '#ffffff' : '#c5cad8';
      ctx.font = '600 30px "Barlow", system-ui, sans-serif';
      ctx.fillText(overall?.headline || 'Workout logged offline', 72, 492);

      ctx.fillStyle = transparent ? 'rgba(255,255,255,0.35)' : '#2a3248';
      ctx.fillRect(72, 540, 936, 3);

      const topRows = (rows || []).slice(0, 5);
      let y = 615;
      for (const r of topRows) {
        ctx.fillStyle = '#f2efe9';
        ctx.font = '700 34px "Space Grotesk", system-ui, sans-serif';
        ctx.fillText(r.name.slice(0, 28) + (r.isPr ? '  [PR]' : ''), 72, y);

        ctx.fillStyle = r.isImproved ? '#4ade80' : r.isDeclined ? '#fb7185' : '#f2efe9';
        ctx.font = '700 30px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(r.pctText || r.deltaText || '', 1008, y);
        ctx.textAlign = 'left';
        y += 74;
      }

      ctx.fillStyle = transparent ? 'rgba(255,255,255,0.75)' : '#5c5951';
      ctx.font = '600 22px "Barlow", system-ui, sans-serif';
      ctx.fillText('OFFLINE WORKOUT LOG · ATHIX', 72, 1008);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const suffix = transparent ? '-sticker' : '';
        const outcome = await shareOrDownloadPng(blob, `athix-${session.localDate}${suffix}.png`);
        if (outcome === 'shared') onNotify?.(transparent ? 'Shared transparent story sticker.' : 'Shared 1080×1080 workout card.');
        else if (outcome === 'downloaded') onNotify?.(transparent ? 'Saved transparent story sticker.' : 'Saved 1080×1080 workout card.');
        else if (outcome === 'error') onNotify?.('Could not share card on device.');
      }
    } catch {
      onNotify?.('Could not generate share card.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const dlg = wrapRef.current;
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (menuOpen && !dlg.open) dlg.showModal();
    if (!menuOpen && dlg.open) dlg.close();
  }, [menuOpen]);

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy}
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-label="Share workout summary card"
        title="Share summary card or sticker"
      >
        <ShareNetwork size={15} weight="duotone" aria-hidden="true" />
        <span>Share</span>
      </button>
      <dialog
        ref={wrapRef}
        className="app-dialog"
        aria-label="Share workout card"
        onCancel={(e) => {
          e.preventDefault();
          setMenuOpen(false);
        }}
      >
        <div className="dialog-header">
          <h3 className="sheet-title" style={{ fontSize: '1.08rem' }}>Share Workout</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMenuOpen(false)}>
            Close
          </button>
        </div>
        <div style={{ display: 'grid', gap: '0.6rem' }}>
          <button type="button" className="btn btn-primary" onClick={() => handleGenerateCard(false)}>
            Story Card (Dark)
          </button>
          <button type="button" className="btn" onClick={() => handleGenerateCard(true)}>
            Transparent Sticker
          </button>
        </div>
      </dialog>
    </>
  );
}
