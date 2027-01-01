import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, DownloadSimple, ShareNetwork, X } from '@phosphor-icons/react';
import { useDialogOpenSync } from '../lib/useDialogOpenSync.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { buildShareCardData } from '../lib/shareCardModel.js';
import { convertWeightFromKg } from '../lib/modalities.js';

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function saveOrShareBlob(blob, filename, title, text, onNotify, mode = 'share') {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const base64Data = await blobToBase64(blob);
      const saved = await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Cache,
      });
      if (mode === 'save') {
        onNotify?.('Saved image to device.');
        return;
      }
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, url: saved.uri, dialogTitle: 'Share Athix Card' });
      onNotify?.('Ready to share.');
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
    onNotify?.('Could not share image. Try saving it instead.');
    return;
  }

  const file = new File([blob], filename, { type: 'image/png' });
  if (mode === 'share' && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title, text, files: [file] });
      onNotify?.('Shared.');
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  onNotify?.('Saved image.');
}

function defaultCardStyle() {
  return document.documentElement?.dataset?.theme === 'light' ? 'light' : 'dark';
}

function stylePalette(style, hasPhoto = false) {
  if (hasPhoto) {
    return {
      bg: '#0e1424',
      ink: '#ffffff',
      muted: 'rgba(255, 255, 255, 0.82)',
      divider: 'rgba(255, 255, 255, 0.24)',
      brand: '#3b6bff',
      pr: '#f5c518',
      footer: 'rgba(255, 255, 255, 0.78)',
      chipInactive: 'rgba(255, 255, 255, 0.16)',
      barTrack: 'rgba(255, 255, 255, 0.18)',
      cardBg: 'rgba(14, 20, 36, 0.56)',
    };
  }
  if (style === 'light') {
    return {
      bg: '#f2f4f8',
      ink: '#0e1424',
      muted: '#525b70',
      divider: 'rgba(14, 20, 36, 0.14)',
      brand: '#2f5bff',
      pr: '#2f5bff',
      footer: '#667085',
      chipInactive: 'rgba(14, 20, 36, 0.08)',
      barTrack: 'rgba(14, 20, 36, 0.10)',
      cardBg: 'rgba(14, 20, 36, 0.04)',
    };
  }
  if (style === 'blue') {
    return {
      bg: '#2452ff',
      ink: '#ffffff',
      muted: 'rgba(255, 255, 255, 0.86)',
      divider: 'rgba(255, 255, 255, 0.26)',
      brand: '#0e1424',
      pr: '#f5c518',
      footer: 'rgba(255, 255, 255, 0.8)',
      chipInactive: 'rgba(255, 255, 255, 0.18)',
      barTrack: 'rgba(255, 255, 255, 0.16)',
      cardBg: 'rgba(255, 255, 255, 0.10)',
    };
  }
  return {
    bg: '#111726',
    ink: '#ffffff',
    muted: '#b9c2d6',
    divider: '#28324a',
    brand: '#3b6bff',
    pr: '#f5c518',
    footer: '#8c96ad',
    chipInactive: 'rgba(255, 255, 255, 0.09)',
    barTrack: 'rgba(255, 255, 255, 0.10)',
    cardBg: 'rgba(255, 255, 255, 0.04)',
  };
}

function fitFont(ctx, text, maxWidth, fontFamily, maxSize, minSize, weight = 700) {
  let size = maxSize;
  ctx.font = `${weight} ${size}px ${fontFamily}`;
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${fontFamily}`;
  }
  return size;
}

function drawCoverPhoto(ctx, img, width, height) {
  const ir = img.width / Math.max(1, img.height);
  const cr = width / height;
  let dw = width;
  let dh = height;
  let dx = 0;
  let dy = 0;
  if (ir > cr) {
    dw = height * ir;
    dx = (width - dw) / 2;
  } else {
    dh = width / ir;
    dy = (height - dh) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  // Dark readability scrim so foreground type is crisp on any photo
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, 'rgba(10, 14, 24, 0.58)');
  grad.addColorStop(0.45, 'rgba(10, 14, 24, 0.68)');
  grad.addColorStop(1, 'rgba(10, 14, 24, 0.86)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawBrandHeader(ctx, { x, y, p, fontDisplay, athleteName }) {
  ctx.fillStyle = p.brand;
  ctx.beginPath();
  ctx.roundRect(x, y, 52, 52, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 38px ${fontDisplay}`;
  ctx.fillText('A', x + 17, y + 39);
  ctx.fillStyle = '#f5c518';
  ctx.fillRect(x + 13, y + 32, 26, 5);

  ctx.fillStyle = p.ink;
  ctx.font = `700 36px ${fontDisplay}`;
  const label = athleteName ? `ATHIX · ${athleteName.toUpperCase().slice(0, 16)}` : 'ATHIX';
  ctx.fillText(label, x + 68, y + 39);
}

function drawSessionTrace(ctx, { x, y, width, height, trace, trackColor }) {
  if (!trace || trace.length < 2) return false;
  ctx.fillStyle = trackColor;
  ctx.beginPath();
  ctx.roundRect(x, y + height - 6, width, 6, 3);
  ctx.fill();

  const barW = Math.max(8, Math.min(22, Math.floor((width * 0.55) / trace.length)));
  const usableW = width - barW;
  for (const bar of trace) {
    const bx = x + Math.round(bar.pos * usableW);
    const bh = Math.max(24, Math.round(height * bar.heightRatio));
    const by = y + height - bh;
    ctx.fillStyle = bar.color;
    ctx.beginPath();
    ctx.roundRect(bx, by, barW, bh, 5);
    ctx.fill();
  }
  return true;
}

function drawFooter(ctx, { x, y, width, p, fontSans, signature, dateLabel }) {
  ctx.strokeStyle = p.divider;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - 34);
  ctx.lineTo(x + width, y - 34);
  ctx.stroke();

  ctx.fillStyle = p.footer;
  ctx.font = `600 28px ${fontSans}`;
  ctx.fillText(signature, x, y + 4);
  if (dateLabel) {
    ctx.textAlign = 'right';
    ctx.fillText(dateLabel, x + width, y + 4);
    ctx.textAlign = 'left';
  }
}

function drawRedesignedCard(ctx, {
  width,
  height,
  size,
  style,
  cardType,
  data,
  athleteProfile,
  photoImg,
  weightUnit = 'kg',
  bwKg = 0,
  showBwRatio = false,
}) {
  const story = size === 'story';
  // Story safe zone: NOTHING important in top 250px or bottom 250px
  const padX = story ? 84 : 68;
  const contentW = width - padX * 2;
  const safeTop = story ? 270 : 68;
  const safeBottom = story ? height - 270 : height - 64;
  const fontDisplay = '"Barlow Condensed", system-ui, sans-serif';
  const fontSans = '"Barlow", system-ui, sans-serif';
  const hasPhoto = Boolean(photoImg);
  const p = stylePalette(style, hasPhoto);

  if (hasPhoto) {
    drawCoverPhoto(ctx, photoImg, width, height);
  } else {
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);
  }

  drawBrandHeader(ctx, {
    x: padX,
    y: safeTop,
    p,
    fontDisplay,
    athleteName: athleteProfile?.name || '',
  });

  if (cardType === 'pr' && data.hasRealPR && data.prRow) {
    const shortName = getShortExerciseName(data.prRow.name) || 'Lift';
    const topSet = data.topExercises.find((e) => e.isPR)?.bestLabel || '';

    ctx.fillStyle = p.pr;
    ctx.font = `700 30px ${fontSans}`;
    ctx.fillText('NEW BEST', padX, safeTop + 130);

    fitFont(ctx, shortName.toUpperCase(), contentW, fontDisplay, story ? 104 : 76, 48, 700);
    ctx.fillStyle = p.ink;
    ctx.fillText(shortName.toUpperCase(), padX, safeTop + (story ? 235 : 210));

    if (topSet) {
      fitFont(ctx, topSet, contentW, fontDisplay, story ? 132 : 96, 56, 700);
      ctx.fillStyle = p.pr;
      ctx.fillText(topSet, padX, safeTop + (story ? 385 : 320));
    }

    const stats = [];
    if (data.durationLabel) stats.push(['DURATION', data.durationLabel]);
    if (data.volumeLabel) stats.push(['LIFTED', data.volumeLabel]);
    if (showBwRatio && bwKg > 0 && Number(data.prRow?.est1RMKg) > 0) {
      const ratio = (Number(data.prRow.est1RMKg) / bwKg).toFixed(2);
      if (Number(ratio) > 0) stats.push(['BW RATIO', `${ratio}×`]);
    }
    if (data.weekStreak) stats.push(['STREAK', `${data.weekStreak} wk`]);

    let sy = story ? safeBottom - 360 : safeBottom - 260;
    for (const [k, v] of stats.slice(0, 3)) {
      ctx.fillStyle = p.muted;
      ctx.font = `600 26px ${fontSans}`;
      ctx.fillText(k, padX, sy);
      ctx.fillStyle = p.ink;
      ctx.font = `700 40px ${fontDisplay}`;
      ctx.textAlign = 'right';
      ctx.fillText(v, padX + contentW, sy + 2);
      ctx.textAlign = 'left';
      sy += 68;
    }

    drawFooter(ctx, {
      x: padX,
      y: safeBottom,
      width: contentW,
      p,
      fontSans,
      signature: data.signature,
      dateLabel: data.dateLabel,
    });
    return;
  }

  if (cardType === 'week') {
    ctx.fillStyle = p.pr;
    ctx.font = `700 30px ${fontSans}`;
    ctx.fillText('MY WEEK', padX, safeTop + 130);

    const weekHero = data.weekActiveCount === 1 ? '1 day trained.' : `${data.weekActiveCount} days trained.`;
    fitFont(ctx, weekHero.toUpperCase(), contentW, fontDisplay, story ? 112 : 84, 52, 700);
    ctx.fillStyle = p.ink;
    ctx.fillText(weekHero.toUpperCase(), padX, safeTop + (story ? 245 : 220));

    // 7 day squares (Mon–Sun)
    const gap = 16;
    const sqW = Math.floor((contentW - gap * 6) / 7);
    const sqH = story ? 140 : 108;
    const sqY = safeTop + (story ? 360 : 300);

    data.weekDays.forEach((d, i) => {
      const sx = padX + i * (sqW + gap);
      ctx.fillStyle = d.active ? d.color || p.brand : p.chipInactive;
      ctx.beginPath();
      ctx.roundRect(sx, sqY, sqW, sqH, 16);
      ctx.fill();

      ctx.fillStyle = d.active ? '#ffffff' : p.muted;
      ctx.font = `700 ${story ? 32 : 26}px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.fillText(d.label, sx + sqW / 2, sqY + sqH / 2 + 11);
      ctx.textAlign = 'left';
    });

    if (data.weekStreak) {
      ctx.fillStyle = p.muted;
      ctx.font = `600 32px ${fontSans}`;
      ctx.fillText(`${data.weekStreak}-week streak`, padX, sqY + sqH + 74);
    }

    drawFooter(ctx, {
      x: padX,
      y: safeBottom,
      width: contentW,
      p,
      fontSans,
      signature: data.signature,
      dateLabel: data.dateLabel,
    });
    return;
  }

  // Default: "Today's Work" card
  ctx.fillStyle = p.muted;
  ctx.font = `700 28px ${fontSans}`;
  ctx.fillText("TODAY'S WORK", padX, safeTop + 118);

  fitFont(ctx, data.title.toUpperCase(), contentW, fontDisplay, story ? 96 : 72, 46, 700);
  ctx.fillStyle = p.ink;
  ctx.fillText(data.title.toUpperCase(), padX, safeTop + (story ? 212 : 190));

  // Hero line ("14 sets. Showed up." / "5 km · 5:24/km" / "6 rounds. Showed up.")
  fitFont(ctx, data.heroLine, contentW, fontDisplay, story ? 104 : 74, 44, 700);
  ctx.fillStyle = p.pr;
  ctx.fillText(data.heroLine, padX, safeTop + (story ? 326 : 276));

  let curY = safeTop + (story ? 395 : 326);

  // Meta row: duration & volume (only if > 0; never show 0)
  const metaBits = [];
  if (data.durationLabel) metaBits.push(data.durationLabel);
  if (data.volumeLabel) metaBits.push(data.volumeLabel);
  if (metaBits.length > 0) {
    ctx.fillStyle = p.muted;
    ctx.font = `600 ${story ? 34 : 28}px ${fontSans}`;
    ctx.fillText(metaBits.join('  ·  '), padX, curY);
    curY += story ? 72 : 54;
  }

  // Session trace (hidden automatically if < 2 valid distinct timestamps)
  if (data.trace.length >= 2) {
    const traceH = story ? 140 : 96;
    drawSessionTrace(ctx, {
      x: padX,
      y: curY,
      width: contentW,
      height: traceH,
      trace: data.trace,
      trackColor: p.barTrack,
    });
    curY += traceH + (story ? 74 : 46);
  } else {
    curY += story ? 40 : 20;
  }

  // Up to 3 top exercises with best set
  if (data.topExercises.length > 0) {
    const rowH = story ? 116 : 86;
    const blockH = data.topExercises.length * rowH + 28;
    const maxBlockY = safeBottom - 80 - blockH;
    const listY = Math.min(curY, Math.max(curY, maxBlockY));

    ctx.fillStyle = p.cardBg;
    ctx.beginPath();
    ctx.roundRect(padX, listY, contentW, blockH, 22);
    ctx.fill();

    data.topExercises.forEach((ex, i) => {
      const ry = listY + 72 + i * rowH;
      // Sport accent bar
      ctx.fillStyle = ex.color;
      ctx.beginPath();
      ctx.roundRect(padX + 26, ry - 34, 8, 42, 4);
      ctx.fill();

      ctx.fillStyle = p.ink;
      fitFont(ctx, ex.name, contentW * 0.56, fontSans, story ? 36 : 30, 24, 700);
      ctx.fillText(ex.name, padX + 52, ry);

      ctx.fillStyle = ex.isPR ? p.pr : p.muted;
      const rightText = ex.isPR ? `${ex.bestLabel}  PR` : ex.bestLabel;
      fitFont(ctx, rightText, contentW * 0.36, fontDisplay, story ? 38 : 32, 24, 700);
      ctx.textAlign = 'right';
      ctx.fillText(rightText, padX + contentW - 26, ry + 1);
      ctx.textAlign = 'left';
    });
  }

  drawFooter(ctx, {
    x: padX,
    y: safeBottom,
    width: contentW,
    p,
    fontSans,
    signature: data.signature,
    dateLabel: data.dateLabel,
  });

  // Unused param lint guard
  void weightUnit;
}

async function renderShareBlob(opts) {
  const size = opts.size || 'story';
  const width = 1080;
  const height = size === 'story' ? 1920 : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawRedesignedCard(ctx, { width, height, ...opts });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

export async function generateWrapPosterCard({
  periodType,
  recap,
  weightUnit,
  athleteProfile,
  allSessions = [],
  size = 'story',
  onNotify,
}) {
  try {
    const width = 1080;
    const height = size === 'story' ? 1920 : 1080;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const story = size === 'story';
    const padX = story ? 84 : 68;
    const contentW = width - padX * 2;
    const safeTop = story ? 270 : 68;
    const safeBottom = story ? height - 270 : height - 64;
    const fontDisplay = '"Barlow Condensed", system-ui, sans-serif';
    const fontSans = '"Barlow", system-ui, sans-serif';
    const p = stylePalette(defaultCardStyle(), false);

    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);
    drawBrandHeader(ctx, { x: padX, y: safeTop, p, fontDisplay, athleteName: athleteProfile?.name || '' });

    const heading = periodType === 'week' ? 'WEEKLY WRAP' : 'MONTHLY WRAP';
    ctx.fillStyle = p.pr;
    ctx.font = `700 30px ${fontSans}`;
    ctx.fillText(heading, padX, safeTop + 130);

    const sessionsCount = Number(recap?.curr?.sessionsCount) || 0;
    const headline = `${sessionsCount} ${sessionsCount === 1 ? 'workout' : 'workouts'}. Showed up.`;
    fitFont(ctx, headline.toUpperCase(), contentW, fontDisplay, story ? 104 : 78, 48, 700);
    ctx.fillStyle = p.ink;
    ctx.fillText(headline.toUpperCase(), padX, safeTop + (story ? 235 : 210));

    // Training day squares
    const days = [...new Set((allSessions || []).filter((s) => s.status === 'completed' && s.localDate).map((s) => s.localDate))].slice(-28);
    if (days.length > 0) {
      const cols = 7;
      const gap = 14;
      const sq = Math.min(72, Math.floor((contentW - gap * (cols - 1)) / cols));
      const sy0 = safeTop + (story ? 310 : 265);
      for (let i = 0; i < 28; i += 1) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        ctx.fillStyle = i < days.length ? p.brand : p.chipInactive;
        ctx.beginPath();
        ctx.roundRect(padX + c * (sq + gap), sy0 + r * (sq + gap), sq, sq, 12);
        ctx.fill();
      }
    }

    const stats = [];
    const vol = Number(recap?.displayVolume) || 0;
    if (vol > 0) stats.push(['VOLUME', `${vol.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${weightUnit}`]);
    const durMin = Math.round(Number(recap?.curr?.totalDurationMin) || 0);
    if (durMin > 0) stats.push(['ACTIVE TIME', durMin >= 60 ? `${(durMin / 60).toFixed(1)} h` : `${durMin} min`]);

    let sy = safeBottom - 210;
    for (const [k, v] of stats.slice(0, 2)) {
      ctx.fillStyle = p.muted;
      ctx.font = `600 28px ${fontSans}`;
      ctx.fillText(k, padX, sy);
      ctx.fillStyle = p.ink;
      ctx.font = `700 44px ${fontDisplay}`;
      ctx.textAlign = 'right';
      ctx.fillText(v, padX + contentW, sy + 2);
      ctx.textAlign = 'left';
      sy += 74;
    }

    drawFooter(ctx, {
      x: padX,
      y: safeBottom,
      width: contentW,
      p,
      fontSans,
      signature: 'Same work. Better you.',
      dateLabel: recap?.bounds?.label || '',
    });

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      await saveOrShareBlob(blob, `athix-${periodType}-wrap-${size}.png`, `Athix ${heading}`, 'Same work. Better you.', onNotify, 'share');
    }
  } catch {
    onNotify?.('Could not generate wrap card.');
  }
}

function toggleBtn(active) {
  return {
    padding: '0.32rem 0.7rem',
    border: 'none',
    cursor: 'pointer',
    fontSize: '0.78rem',
    fontWeight: 600,
    background: active ? 'var(--accent)' : 'transparent',
    color: active ? 'var(--accent-contrast)' : 'var(--muted)',
  };
}

function cardTypeLabel(t) {
  if (t === 'today') return "Today's Work";
  if (t === 'pr') return 'New Best';
  if (t === 'week') return 'My Week';
  return t;
}

/**
 * Inline live card preview shown at the top of the saved session summary (`CompareAndGraphs`).
 * Includes Share / Save / Add photo / card type switcher.
 */
export function SessionSummaryCard({
  session,
  rows = [],
  athleteProfile,
  allSessions = [],
  weekStreak = 0,
  weightUnit = 'kg',
  distUnit = 'km',
  defaultExpanded = true,
  onNotify,
}) {
  const data = useMemo(
    () => buildShareCardData({ session, rows, allSessions, weekStreak, weightUnit, distUnit }),
    [session, rows, allSessions, weekStreak, weightUnit, distUnit]
  );
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [cardType, setCardType] = useState('today');
  const [style, setStyle] = useState(defaultCardStyle);
  const [photoImg, setPhotoImg] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [previewSrc, setPreviewSrc] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);
  const bwKg = Number(session?.bodyweightKg) || Number(athleteProfile?.bodyweightKg) || 0;

  useEffect(() => {
    setExpanded(defaultExpanded);
  }, [session?.id, defaultExpanded]);

  const activeType = data.availableTypes.includes(cardType) ? cardType : 'today';

  useEffect(() => {
    let active = true;
    let lastUrl = '';
    renderShareBlob({
      size: 'story',
      style,
      cardType: activeType,
      data,
      athleteProfile,
      photoImg,
      weightUnit,
      bwKg,
      showBwRatio: bwKg > 0,
    }).then((blob) => {
      if (!active || !blob) return;
      lastUrl = URL.createObjectURL(blob);
      setPreviewSrc(lastUrl);
    });
    return () => {
      active = false;
      if (lastUrl) URL.revokeObjectURL(lastUrl);
    };
  }, [style, activeType, data, athleteProfile, photoImg, weightUnit, bwKg]);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, [photoUrl]);

  const handlePhotoPick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(url);
      setPhotoImg(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      onNotify?.('Could not load photo.');
    };
    img.src = url;
    e.target.value = '';
  };

  const handleExport = async (mode) => {
    setBusy(true);
    try {
      const blob = await renderShareBlob({
        size: 'story',
        style,
        cardType: activeType,
        data,
        athleteProfile,
        photoImg,
        weightUnit,
        bwKg,
        showBwRatio: bwKg > 0,
      });
      if (blob) {
        await saveOrShareBlob(
          blob,
          `athix-${activeType}-${data.dateLabel || 'session'}.png`,
          `Athix — ${data.title}`,
          data.signature,
          onNotify,
          mode
        );
      }
    } finally {
      setBusy(false);
    }
  };

  if (!session) return null;

  if (!expanded) {
    return (
      <div className="bento-card" style={{ marginBlockEnd: '0.85rem', paddingBlock: '0.6rem' }}>
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setExpanded(true)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'transparent',
            border: 0,
            padding: '0.15rem 0',
            color: 'inherit',
            cursor: 'pointer',
            fontWeight: 650,
            fontSize: '0.94rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
            <ShareNetwork size={16} weight="duotone" aria-hidden="true" />
            <span>Share card</span>
          </span>
          <span className="small muted">{data.heroLine} ▾</span>
        </button>
      </div>
    );
  }

  return (
    <div className="bento-card" style={{ marginBlockEnd: '0.9rem', display: 'grid', gap: '0.65rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
          {data.availableTypes.map((t) => (
            <button
              key={t}
              type="button"
              className={activeType === t ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
              style={{ minBlockSize: '36px', padding: '0.2rem 0.65rem', fontSize: '0.8rem' }}
              onClick={() => setCardType(t)}
            >
              {cardTypeLabel(t)}
            </button>
          ))}
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
          {!photoImg && (
            <div style={{ display: 'inline-flex', border: '1px solid var(--border-strong)', borderRadius: 999, overflow: 'hidden' }}>
              {['dark', 'light', 'blue'].map((st) => (
                <button key={st} type="button" style={toggleBtn(style === st)} onClick={() => setStyle(st)}>
                  {st[0].toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label="Hide share card"
            onClick={() => setExpanded(false)}
            style={{ minBlockSize: '34px', padding: '0.15rem 0.45rem', fontSize: '0.8rem' }}
          >
            Hide
          </button>
        </div>
      </div>

      {previewSrc && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <img
            src={previewSrc}
            alt={`${cardTypeLabel(activeType)} share card preview`}
            style={{
              display: 'block',
              width: '100%',
              maxWidth: '280px',
              borderRadius: 12,
              border: '1px solid var(--border-strong)',
            }}
          />
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePhotoPick}
        style={{ display: 'none' }}
        aria-label="Choose background photo"
      />

      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => handleExport('share')}>
          <ShareNetwork size={15} weight="duotone" aria-hidden="true" />
          <span>Share</span>
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => handleExport('save')}>
          <DownloadSimple size={15} weight="bold" aria-hidden="true" />
          <span>Save</span>
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileInputRef.current?.click()}>
          <Camera size={15} weight="duotone" aria-hidden="true" />
          <span>{photoImg ? 'Change photo' : 'Add photo'}</span>
        </button>
        {photoImg && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              if (photoUrl) URL.revokeObjectURL(photoUrl);
              setPhotoUrl('');
              setPhotoImg(null);
            }}
          >
            <X size={14} aria-hidden="true" />
            <span>Remove</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default function ShareCardButton({
  session,
  rows = [],
  athleteProfile,
  allSessions = [],
  weekStreak = 0,
  weightUnit = 'kg',
  distUnit = 'km',
  label = 'Share',
  onNotify,
}) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef(null);
  useDialogOpenSync(dialogRef, open);

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setOpen(true)}
        aria-label="Share workout summary card"
      >
        <ShareNetwork size={15} weight="duotone" aria-hidden="true" />
        <span>{label}</span>
      </button>
      <dialog
        ref={dialogRef}
        className="app-dialog"
        aria-label="Share workout card"
        onCancel={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
      >
        <div className="dialog-header">
          <h3 className="sheet-title" style={{ fontSize: '1.05rem' }}>Share card</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        {open && (
          <SessionSummaryCard
            session={session}
            rows={rows}
            athleteProfile={athleteProfile}
            allSessions={allSessions}
            weekStreak={weekStreak}
            weightUnit={weightUnit}
            distUnit={distUnit}
            onNotify={onNotify}
          />
        )}
      </dialog>
    </>
  );
}

// Re-export helper for external tests/checks if needed
export { convertWeightFromKg };
