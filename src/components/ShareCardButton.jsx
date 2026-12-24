import { useEffect, useRef, useState } from 'react';
import { ShareNetwork } from '@phosphor-icons/react';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';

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
  story = false,
}) {
  if (!recap) return;
  try {
    const height = story ? 1920 : 1080;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#0e1424';
    ctx.fillRect(0, 0, 1080, height);

    const topPad = story ? 140 : 64;

    // Cobalt A-with-rising-crossbar mark
    ctx.fillStyle = '#2f5bff';
    ctx.beginPath();
    ctx.roundRect(72, topPad, 52, 52, 12);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 38px "Barlow Condensed", system-ui, sans-serif';
    ctx.fillText('A', 89, topPad + 39);
    ctx.fillStyle = '#f5c518';
    ctx.fillRect(85, topPad + 32, 26, 5);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Barlow Condensed", system-ui, sans-serif';
    const brand = athleteProfile?.name ? `ATHIX · ${athleteProfile.name.toUpperCase().slice(0, 18)}` : 'ATHIX';
    ctx.fillText(brand, 140, topPad + 40);

    ctx.fillStyle = '#c5cad8';
    ctx.font = '600 26px "Barlow", system-ui, sans-serif';
    ctx.fillText(`${periodType.toUpperCase()} WRAP · ${recap.bounds.label.toUpperCase()}`, 72, topPad + 111);

    const bestWin = recap.wins?.[0] || '';
    ctx.fillStyle = '#f5c518';
    ctx.font = '700 128px "Barlow Condensed", system-ui, sans-serif';
    ctx.fillText(`${recap.curr.sessionsCount} ${recap.curr.sessionsCount === 1 ? 'WORKOUT' : 'WORKOUTS'}`, 72, topPad + 256);

    let subY = topPad + 326;
    if (bestWin) {
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 34px "Barlow", system-ui, sans-serif';
      ctx.fillText(bestWin.slice(0, 48), 72, subY);
      subY += 48;
    }
    if (weekStreak > 0) {
      ctx.fillStyle = '#c5cad8';
      ctx.font = '600 30px "Barlow", system-ui, sans-serif';
      ctx.fillText(`${weekStreak}W STREAK`, 72, subY);
      subY += 36;
    }

    const dividerY = subY + 24;
    ctx.fillStyle = '#2a3248';
    ctx.fillRect(72, dividerY, 936, 3);

    const stats = [];
    if (recap.displayVolume > 0) stats.push(['VOLUME LIFTED', `${recap.displayVolume.toLocaleString()} ${weightUnit}`]);
    if (recap.displayDistance > 0) stats.push(['DISTANCE', `${recap.displayDistance} ${distUnit}`]);
    if (recap.curr.totalDurationMin > 0) {
      stats.push(['ACTIVE TIME', `${recap.curr.totalDurationMin} min${recap.curr.hasEstimatedDuration ? ' est.' : ''}`]);
    }
    if (recap.curr.totalRounds > 0) stats.push(['BOXING / ROUNDS', `${recap.curr.totalRounds} rds`]);

    let y = dividerY + (story ? 110 : 85);
    for (const [k, v] of stats) {
      ctx.fillStyle = '#c5cad8';
      ctx.font = '600 26px "Barlow", system-ui, sans-serif';
      ctx.fillText(k, 72, y);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 46px "Barlow Condensed", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(v, 1008, y + 6);
      ctx.textAlign = 'left';
      y += story ? 120 : 96;
    }

    ctx.fillStyle = '#8b93a8';
    ctx.font = '600 22px "Barlow", system-ui, sans-serif';
    ctx.fillText('OFFLINE WORKOUT LOG · ATHIX', 72, height - 72);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      const suffix = story ? '-story' : '';
      const outcome = await shareOrDownloadPng(blob, `athix-${periodType}-wrap${suffix}.png`);
      if (outcome === 'shared') onNotify?.('Shared wrap card.');
      else if (outcome === 'downloaded') onNotify?.(`Saved 1080×${height} wrap card.`);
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

  async function handleGenerateCard({ transparent = false, story = false } = {}) {
    if (!session) return;
    setMenuOpen(false);
    setBusy(true);
    try {
      const height = story ? 1920 : 1080;
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = height;
      const ctx = canvas.getContext('2d');

      if (transparent) {
        ctx.clearRect(0, 0, 1080, height);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 3;
      } else {
        ctx.fillStyle = '#0e1424';
        ctx.fillRect(0, 0, 1080, height);
      }

      const topPad = story ? 140 : 64;

      ctx.fillStyle = '#2f5bff';
      ctx.beginPath();
      ctx.roundRect(72, topPad, 52, 52, 12);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 38px "Barlow Condensed", system-ui, sans-serif';
      ctx.fillText('A', 89, topPad + 39);
      ctx.fillStyle = '#f5c518';
      ctx.fillRect(85, topPad + 32, 26, 5);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 40px "Barlow Condensed", system-ui, sans-serif';
      const brandLine = athleteProfile?.name
        ? `ATHIX · ${athleteProfile.name.toUpperCase().slice(0, 18)}`
        : 'ATHIX';
      ctx.fillText(brandLine, 140, topPad + 40);

      const durMin = Math.round(session.metrics?.totalDurationMin || 0);
      const isEstDur = Boolean(session.metrics?.durationEstimated || (!session.startedAt && !session.finishedAt));
      const metaLine = durMin > 0
        ? `${session.localDate} · ${durMin} min${isEstDur ? ' est.' : ''}`
        : `${session.localDate}`;
      ctx.fillStyle = '#c5cad8';
      ctx.font = '600 28px "Barlow", system-ui, sans-serif';
      ctx.fillText(metaLine, 72, topPad + 111);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 76px "Barlow Condensed", system-ui, sans-serif';
      ctx.fillText(session.dayTitle.toUpperCase().slice(0, 22), 72, topPad + 200);

      const prRow = (rows || []).find((r) => r.isPr);
      const winRow = prRow || (rows || []).find((r) => r.isImproved);
      const winHero = prRow
        ? `PR · ${getShortExerciseName(prRow.name).toUpperCase()}`
        : winRow
        ? `${winRow.deltaText || winRow.pctText || 'UP'} · ${getShortExerciseName(winRow.name).toUpperCase()}`
        : overall?.pctText && overall.pctText !== '—'
        ? overall.pctText
        : 'LOGGED';

      ctx.fillStyle = overall?.direction === 'down' && !winRow ? '#c9252d' : winRow || overall?.direction === 'up' ? '#157a4b' : '#2f5bff';
      ctx.font = '700 96px "Barlow Condensed", system-ui, sans-serif';
      ctx.fillText(winHero.slice(0, 24), 72, topPad + 336);

      const subHeadline = overall?.headline || 'Workout logged offline';
      ctx.fillStyle = transparent ? '#ffffff' : '#c5cad8';
      ctx.font = '600 30px "Barlow", system-ui, sans-serif';
      ctx.fillText(subHeadline.slice(0, 52), 72, topPad + 398);

      const dividerY = topPad + 448;
      ctx.fillStyle = transparent ? 'rgba(255,255,255,0.35)' : '#2a3248';
      ctx.fillRect(72, dividerY, 936, 3);

      const visibleRows = (rows || []).filter((r) => {
        const val = String(r.latestText || '').trim();
        return val && !/^0(\.0+)?\s*(kg|lbs|km|mi|min|reps)?$/i.test(val);
      });
      const maxRows = story ? 8 : 5;
      let y = dividerY + (story ? 92 : 75);
      for (const r of visibleRows.slice(0, maxRows)) {
        const shortName = getShortExerciseName(r.name);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 34px "Barlow", system-ui, sans-serif';
        ctx.fillText(shortName.slice(0, 28) + (r.isPr ? '  [PR]' : ''), 72, y);

        const rightLabel = (r.pctText && r.pctText !== '—' ? r.pctText : '') || r.deltaText || r.latestText || '';
        ctx.fillStyle = r.isImproved ? '#4ade80' : r.isDeclined ? '#fb7185' : '#c5cad8';
        ctx.font = '700 30px "Barlow Condensed", system-ui, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(rightLabel, 1008, y);
        ctx.textAlign = 'left';
        y += story ? 96 : 74;
      }

      ctx.fillStyle = transparent ? 'rgba(255,255,255,0.75)' : '#8b93a8';
      ctx.font = '600 22px "Barlow", system-ui, sans-serif';
      ctx.fillText('OFFLINE WORKOUT LOG · ATHIX', 72, height - 72);

      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const suffix = transparent ? '-sticker' : story ? '-story' : '';
        const outcome = await shareOrDownloadPng(blob, `athix-${session.localDate}${suffix}.png`);
        if (outcome === 'shared') onNotify?.(transparent ? 'Shared story sticker.' : `Shared 1080×${height} workout card.`);
        else if (outcome === 'downloaded') onNotify?.(transparent ? 'Saved story sticker.' : `Saved 1080×${height} workout card.`);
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
          <button type="button" className="btn btn-primary" onClick={() => handleGenerateCard({ transparent: false, story: true })}>
            Story Card (1080×1920)
          </button>
          <button type="button" className="btn" onClick={() => handleGenerateCard({ transparent: false, story: false })}>
            Square Card (1080×1080)
          </button>
          <button type="button" className="btn" onClick={() => handleGenerateCard({ transparent: true, story: true })}>
            Transparent Story Sticker
          </button>
        </div>
      </dialog>
    </>
  );
}
