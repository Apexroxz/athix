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

function defaultCardStyle() {
  return document.documentElement?.dataset?.theme === 'light' ? 'light' : 'dark';
}

function stylePalette(style) {
  if (style === 'light') {
    return {
      bg: '#ffffff',
      ink: '#0e1424',
      muted: '#545b6e',
      divider: 'rgba(14, 20, 36, 0.14)',
      brand: '#2f5bff',
      good: '#157a4b',
      pr: '#f5c518',
      footer: '#8b93a8',
      chipInactive: 'rgba(14, 20, 36, 0.08)',
    };
  }
  return {
    bg: '#0e1424',
    ink: '#ffffff',
    muted: '#c5cad8',
    divider: '#2a3248',
    brand: '#2f5bff',
    good: '#157a4b',
    pr: '#f5c518',
    footer: '#8b93a8',
    chipInactive: 'rgba(255, 255, 255, 0.08)',
  };
}

const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function sumRows(rows, key) {
  return Number(((rows || []).reduce((sum, r) => sum + (Number(r[key]) || 0), 0)).toFixed(2));
}

function cleanDelta(deltaText) {
  return String(deltaText || '')
    .replace(/\s*e1RM$/i, '')
    .replace(/\s*vol$/i, '')
    .replace(/\s*reps$/i, '')
    .replace(/\.0+$/, '')
    .trim();
}

/**
 * Hero text for the share card. Priority chain:
 * 1. Best PR from comparison rows ("Bench Press +5 kg")
 * 2. Total volume lifted (sum of row volumeKg)
 * 3. Total distance (sum of row distanceKm)
 * 4. "Workout N done" from the session id
 * Never a naked 0% or negative number.
 */
function computeShareHero({ session, rows }) {
  const prRow = (rows || []).find((r) => r.isPr);
  if (prRow) {
    const short = getShortExerciseName(prRow.name) || 'PR';
    const delta = cleanDelta(prRow.deltaText);
    return {
      text: delta ? `${short} ${delta}` : `PR · ${short}`,
      kind: 'pr',
      color: 'pr',
    };
  }
  const totalVolume = sumRows(rows, 'volumeKg');
  if (totalVolume > 0) {
    return {
      text: `${totalVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} kg lifted`,
      kind: 'volume',
      color: 'brand',
    };
  }
  const totalDistance = sumRows(rows, 'distanceKm');
  if (totalDistance > 0) {
    return {
      text: `${Number(totalDistance.toFixed(2))} km run`,
      kind: 'distance',
      color: 'brand',
    };
  }
  return {
    text: `Workout ${session?.id ?? 0} done`,
    kind: 'count',
    color: 'muted',
  };
}

function computeStats({ session, rows }) {
  const stats = [];
  const totalVolume = sumRows(rows, 'volumeKg');
  if (totalVolume > 0) {
    stats.push(['VOLUME LIFTED', `${totalVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} kg`]);
  }
  const totalDistance = sumRows(rows, 'distanceKm');
  if (totalDistance > 0) {
    stats.push(['DISTANCE', `${Number(totalDistance.toFixed(2))} km`]);
  }
  const durMin = Math.round(session?.metrics?.totalDurationMin || 0);
  if (durMin > 0) {
    stats.push(['ACTIVE TIME', `${durMin} min`]);
  }
  const totalRounds = Math.round(session?.metrics?.totalRounds || 0);
  if (totalRounds > 0) {
    stats.push(['ROUNDS', `${totalRounds} rds`]);
  }
  return stats.slice(0, 3);
}

function fitFont(ctx, text, maxWidth, fontFamily, maxSize, minSize) {
  let size = maxSize;
  ctx.font = `600 ${size}px ${fontFamily}`;
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 2;
    ctx.font = `600 ${size}px ${fontFamily}`;
  }
  return size;
}

function drawCard(ctx, { width, height, size, style, session, overall, rows, athleteProfile }) {
  const p = stylePalette(style);
  const story = size === 'story';
  const topPad = story ? 140 : 64;
  const fontDisplay = '"Barlow Condensed", system-ui, sans-serif';
  const fontSans = '"Barlow", system-ui, sans-serif';

  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, width, height);

  // Athix brand mark (A with rising crossbar)
  ctx.fillStyle = p.brand;
  ctx.beginPath();
  ctx.roundRect(72, topPad, 52, 52, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 38px ' + fontDisplay;
  ctx.fillText('A', 89, topPad + 39);
  ctx.fillStyle = '#f5c518';
  ctx.fillRect(85, topPad + 32, 26, 5);

  // Athix branding line
  ctx.fillStyle = p.ink;
  ctx.font = '700 40px ' + fontDisplay;
  const brandLine = athleteProfile?.name ? `ATHIX · ${athleteProfile.name.toUpperCase().slice(0, 18)}` : 'ATHIX';
  ctx.fillText(brandLine, 140, topPad + 40);

  // Session meta line
  const durMin = Math.round(session?.metrics?.totalDurationMin || 0);
  const isEstDur = Boolean(session?.metrics?.durationEstimated || (!session?.startedAt && !session?.finishedAt));
  const metaLine = durMin > 0
    ? `${session?.localDate} · ${durMin} min${isEstDur ? ' est.' : ''}`
    : `${session?.localDate || ''}`;
  ctx.fillStyle = p.muted;
  ctx.font = '600 28px ' + fontSans;
  ctx.fillText(metaLine, 72, topPad + 111);

  // One big hero — PR > total lifted > distance > workout count
  const hero = computeShareHero({ session, rows });
  let heroText = hero.text.slice(0, 30);
  let heroSize = story ? 104 : 88;
  ctx.font = `700 ${heroSize}px ` + fontDisplay;
  while (ctx.measureText(heroText).width > width - 144 && heroSize > 52) {
    heroSize -= 4;
    ctx.font = `700 ${heroSize}px ` + fontDisplay;
  }
  ctx.fillStyle = p[hero.color];
  ctx.fillText(heroText, 72, topPad + (story ? 300 : 195));

  // Sub-headline under the hero (never a negative/0% hero; small sub-line is informative)
  let subLine = 'Workout logged offline';
  if (overall?.direction === 'up') subLine = overall?.headline || 'Workout logged offline';
  else if (overall?.direction === 'baseline') subLine = 'Matched previous';
  ctx.fillStyle = p.muted;
  ctx.font = '600 28px ' + fontSans;
  ctx.fillText(subLine.slice(0, 44), 72, topPad + (story ? 410 : 285));

  const dividerY = topPad + (story ? 470 : 335);
  ctx.fillStyle = p.divider;
  ctx.fillRect(72, dividerY, width - 144, 3);

  // At most 3 stats below the hero
  const stats = computeStats({ session, rows });
  let y = dividerY + (story ? 110 : 85);
  for (const [label, value] of stats) {
    ctx.fillStyle = p.muted;
    ctx.font = '600 26px ' + fontSans;
    ctx.fillText(label, 72, y);
    ctx.fillStyle = p.ink;
    ctx.font = '700 46px ' + fontDisplay;
    ctx.textAlign = 'right';
    ctx.fillText(value, width - 72, y + 6);
    ctx.textAlign = 'left';
    y += story ? 120 : 96;
  }

  // Week strip anchored to the session date
  y += 16;
  ctx.fillStyle = p.muted;
  ctx.font = '600 22px ' + fontSans;
  ctx.fillText('WEEK', 72, y);
  const day = session?.localDate ? new Date(`${session.localDate}T00:00:00`) : new Date();
  const todayIdx = ((day.getDay() + 6) % 7);
  const monday = new Date(day);
  monday.setDate(day.getDate() - todayIdx);
  const fmtDay = (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  ctx.fillStyle = p.muted;
  ctx.font = '600 18px ' + fontSans;
  ctx.fillText(`${fmtDay(monday)} – ${fmtDay(new Date(monday.getTime() + 6 * 86400000))}`, 72, y + 26);
  const chipSize = 38;
  const chipGap = 10;
  const chipY = y + 44;
  for (let i = 0; i < 7; i++) {
    const x = 72 + i * (chipSize + chipGap);
    const active = i === todayIdx;
    ctx.beginPath();
    ctx.roundRect(x, chipY, chipSize, chipSize, 10);
    ctx.fillStyle = active ? p.brand : p.chipInactive;
    ctx.fill();
    ctx.fillStyle = active ? '#ffffff' : p.muted;
    ctx.font = '700 20px ' + fontDisplay;
    ctx.textAlign = 'center';
    ctx.fillText(WEEK_DAYS[i], x + chipSize / 2, chipY + chipSize / 2 + 7);
    ctx.textAlign = 'left';
  }

  // Short exercise names from the comparison rows
  const names = (rows || [])
    .filter((r) => !r.skipped)
    .map((r) => getShortExerciseName(r.name))
    .filter(Boolean);
  let nameLine = names.slice(0, 6).join(' · ');
  while (names.length > 1 && ctx.measureText(nameLine).width > width - 144) {
    names.pop();
    nameLine = names.join(' · ');
  }
  const nameSize = fitFont(ctx, nameLine, width - 144, fontSans, 22, 16);
  ctx.font = `600 ${nameSize}px ` + fontSans;
  ctx.fillStyle = p.muted;
  ctx.fillText(nameLine, 72, chipY + chipSize + 50);

  // Athix footer branding
  ctx.fillStyle = p.footer;
  ctx.font = '600 22px ' + fontSans;
  ctx.fillText('OFFLINE WORKOUT LOG · ATHIX', 72, height - 72);
}

export default function ShareCardButton({ session, overall, rows, athleteProfile, onNotify }) {
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStyle, setPreviewStyle] = useState(defaultCardStyle);
  const [previewConfig, setPreviewConfig] = useState(null); // { size, style }
  const [previewSrc, setPreviewSrc] = useState(null);
  const [previewBlob, setPreviewBlob] = useState(null);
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

  useEffect(() => {
    const dlg = wrapRef.current;
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (menuOpen && !dlg.open) dlg.showModal();
    if (!menuOpen && dlg.open) dlg.close();
  }, [menuOpen]);

  async function renderCardBlob({ size, style }) {
    const height = size === 'story' ? 1920 : 1080;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    drawCard(ctx, { width: 1080, height, size, style, session, overall, rows, athleteProfile });
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  async function openPreview(size) {
    if (!session) return;
    setMenuOpen(false);
    setBusy(true);
    try {
      const blob = await renderCardBlob({ size, style: previewStyle });
      setPreviewConfig({ size, style: previewStyle });
      setPreviewBlob(blob);
      setPreviewSrc(URL.createObjectURL(blob));
      setPreviewOpen(true);
    } finally {
      setBusy(false);
    }
  }

  function closePreview() {
    if (previewSrc) {
      URL.revokeObjectURL(previewSrc);
      setPreviewSrc(null);
    }
    setPreviewBlob(null);
    setPreviewConfig(null);
    setPreviewOpen(false);
  }

  async function handleStyleChange(nextStyle) {
    if (!previewConfig) return;
    setPreviewStyle(nextStyle);
    setBusy(true);
    try {
      const blob = await renderCardBlob({ size: previewConfig.size, style: nextStyle });
      if (previewSrc) URL.revokeObjectURL(previewSrc);
      setPreviewBlob(blob);
      setPreviewSrc(URL.createObjectURL(blob));
    } finally {
      setBusy(false);
    }
  }

  async function handleSharePreview() {
    if (!previewBlob || !previewConfig) return;
    setBusy(true);
    try {
      const suffix = previewConfig.size === 'story' ? '-story' : '';
      const filename = `athix-${session?.localDate || 'workout'}${suffix}.png`;
      const outcome = await shareOrDownloadPng(previewBlob, filename);
      if (outcome === 'shared') onNotify?.('Shared workout card.');
      else if (outcome === 'downloaded') onNotify?.(`Saved 1080×${previewConfig.size === 'story' ? 1920 : 1080} workout card.`);
      else if (outcome === 'error') onNotify?.('Could not share card on device.');
      closePreview();
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePreview() {
    if (!previewBlob || !previewConfig) return;
    try {
      const suffix = previewConfig.size === 'story' ? '-story' : '';
      const filename = `athix-${session?.localDate || 'workout'}${suffix}.png`;
      const url = URL.createObjectURL(previewBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      onNotify?.(`Saved 1080×${previewConfig.size === 'story' ? 1920 : 1080} workout card.`);
      closePreview();
    } catch {
      onNotify?.('Could not save card.');
    }
  }

  const toggleBtn = (active) => ({
    border: 'none',
    borderRadius: 0,
    padding: '0.22rem 0.72rem',
    fontSize: '0.78rem',
    fontWeight: 600,
    fontFamily: '"Barlow", system-ui, sans-serif',
    background: active ? 'var(--signal)' : 'transparent',
    color: active ? 'var(--signal-contrast)' : 'var(--muted)',
    cursor: 'pointer',
  });

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy}
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-label="Share workout summary card"
        title="Share summary card"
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
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => openPreview('story')}>
            Story Card (1080×1920)
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => openPreview('square')}>
            Square Card (1080×1080)
          </button>
        </div>
      </dialog>
      {previewOpen && (
        <dialog
          open
          className="app-dialog"
          aria-label="Preview workout card"
          onCancel={closePreview}
          style={{
            position: 'fixed',
            inset: 0,
            maxInlineSize: 'none',
            width: '100%',
            height: '100%',
            padding: 0,
            margin: 0,
            border: 'none',
            borderRadius: 0,
            background: 'transparent',
            display: 'grid',
            placeItems: 'center',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--border-strong)',
              borderRadius: 16,
              padding: '1rem 1rem 1.25rem',
              width: 'min(92vw, 560px)',
              maxHeight: 'min(90vh, 1000px)',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.8rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', width: '100%' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: 'var(--text)' }}>Card preview</h3>
              <div
                style={{
                  display: 'inline-flex',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 999,
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  style={toggleBtn(previewStyle === 'dark')}
                  onClick={() => handleStyleChange('dark')}
                >
                  Dark
                </button>
                <button
                  type="button"
                  style={toggleBtn(previewStyle === 'light')}
                  onClick={() => handleStyleChange('light')}
                >
                  Light
                </button>
              </div>
              <button type="button" onClick={closePreview} style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '1.35rem', lineHeight: 1, padding: 0 }}>
                ✕
              </button>
            </div>
            <img
              src={previewSrc}
              alt="Preview of workout share card"
              style={{
                display: 'block',
                width: 'auto',
                maxWidth: 'min(90vw, 500px)',
                maxHeight: 'min(72vh, 860px)',
                height: 'auto',
                objectFit: 'contain',
                borderRadius: 12,
                border: '1px solid var(--border-strong)',
                background: '#0000000d',
              }}
            />
            <div style={{ display: 'flex', gap: '0.5rem', width: '100%', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={closePreview}>
                Cancel
              </button>
              <button type="button" className="btn btn-ghost" onClick={handleSavePreview} disabled={busy}>
                Save image
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSharePreview} disabled={busy}>
                Share
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
