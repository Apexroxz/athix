import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, DownloadSimple, ShareNetwork, X } from '@phosphor-icons/react';
import { useDialogOpenSync } from '../lib/useDialogOpenSync.js';
import { getShortExerciseName } from '../lib/exerciseCatalog.js';
import { buildShareCardData } from '../lib/shareCardModel.js';
import { buildDays } from './WeekSquares.jsx';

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
      if (mode === 'save') {
        try {
          await Filesystem.writeFile({ path: `Athix/${filename}`, data: base64Data, directory: Directory.Documents, recursive: true });
          onNotify?.('Saved in Documents, in the Athix folder.');
          return;
        } catch {
          // This phone won't allow it directly, so the share sheet below offers "Save" instead.
        }
      }
      const saved = await Filesystem.writeFile({ path: filename, data: base64Data, directory: Directory.Cache });
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, url: saved.uri, dialogTitle: 'Share Athix Card' });
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError' || /cancel/i.test(String(err?.message || ''))) return;
    onNotify?.('Could not share the picture. Please try again.');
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
  // The same mark as in the app header, drawn on its 100-unit grid.
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.52, 0.52);
  ctx.fillStyle = p.brand;
  ctx.beginPath();
  ctx.roundRect(0, 0, 100, 100, 22);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fill(new window.Path2D('M14 80 41 18h18l27 62H68L50 36 32 80Z'));
  ctx.fillStyle = '#f5c518';
  ctx.fill(new window.Path2D('M36 68 64 52v13L36 81Z'));
  ctx.restore();

  ctx.fillStyle = p.ink;
  ctx.font = `700 36px ${fontDisplay}`;
  const label = athleteName ? `ATHIX · ${athleteName.toUpperCase().slice(0, 16)}` : 'ATHIX';
  ctx.fillText(label, x + 68, y + 39);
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

  // The workout card: one giant number, then the exercises fill the rest. No empty middle.
  let y = safeTop + (story ? 150 : 124);
  fitFont(ctx, data.title, contentW, fontDisplay, story ? 76 : 60, 40, 700);
  ctx.fillStyle = p.ink;
  ctx.fillText(data.title, padX, y);

  const list = data.exercises.slice(0, story ? 6 : 4);
  const meta = [data.durationLabel, data.volumeLabel ? `${data.volumeLabel} lifted` : null].filter(Boolean).join('   ');
  const listBottom = safeBottom - 74;
  const rowH = story ? 112 : 78;
  const listTop = listBottom - list.length * rowH;

  const unitSize = story ? 60 : 44;
  const room = listTop - y - unitSize - (meta ? 60 : 0) - (story ? 110 : 70);
  const numSize = fitFont(ctx, data.hero.value, contentW, fontDisplay, Math.max(120, Math.min(story ? 460 : 300, room / 0.74)), 90, 700);
  const capH = numSize * 0.7;
  const blockH = capH + unitSize + 28 + (meta ? 60 : 0);
  y += Math.max(36, (listTop - y - blockH) / 2) + capH;
  ctx.fillStyle = p.pr;
  ctx.fillText(data.hero.value, padX - numSize * 0.03, y);
  y += unitSize + 20;
  fitFont(ctx, data.hero.unit, contentW, fontDisplay, unitSize, 32, 700);
  ctx.fillStyle = p.ink;
  ctx.fillText(data.hero.unit, padX, y);
  if (meta) {
    ctx.fillStyle = p.muted;
    ctx.font = `400 ${story ? 36 : 30}px ${fontSans}`;
    ctx.fillText(meta, padX, y + (story ? 60 : 48));
  }

  list.forEach((ex, i) => {
    const ry = listTop + i * rowH + rowH * 0.64;
    ctx.fillStyle = ex.color;
    ctx.beginPath();
    ctx.roundRect(padX, ry - (story ? 44 : 34), 12, story ? 56 : 42, 6);
    ctx.fill();
    const value = ex.isPR ? `${ex.bestLabel}  New best` : ex.bestLabel;
    fitFont(ctx, value, contentW * 0.5, fontDisplay, story ? 48 : 38, 24, 700);
    ctx.fillStyle = ex.isPR ? p.pr : p.ink;
    ctx.textAlign = 'right';
    ctx.fillText(value, padX + contentW, ry);
    const used = ctx.measureText(value).width;
    ctx.textAlign = 'left';
    ctx.fillStyle = p.ink;
    fitFont(ctx, ex.name, contentW - used - 72, fontSans, story ? 40 : 32, 22, 600);
    ctx.fillText(ex.name, padX + 36, ry, contentW - used - 60);
  });

  drawFooter(ctx, { x: padX, y: safeBottom, width: contentW, p, fontSans, signature: data.signature, dateLabel: data.dateLabel });
}

async function renderShareBlob(opts) {
  const size = opts.size || 'story';
  const width = 1080;
  const height = size === 'story' ? 1920 : 1080;
  await document.fonts?.ready;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  drawRedesignedCard(ctx, { width, height, ...opts });
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

/** The week or month as a picture, always on ink like the Wrap page. */
export async function generateWrapPosterCard({
  periodType, recap, weekStreak = 0, weightUnit, distUnit = 'km', athleteProfile, allSessions = [], size = 'story', mode = 'share', onNotify,
}) {
  try {
    await document.fonts?.ready;
    const story = size === 'story';
    const width = 1080;
    const height = story ? 1920 : 1080;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const padX = story ? 84 : 68;
    const contentW = width - padX * 2;
    const safeTop = story ? 270 : 68;
    const safeBottom = story ? height - 270 : height - 64;
    const fontDisplay = '"Barlow Condensed", system-ui, sans-serif';
    const fontSans = '"Barlow", system-ui, sans-serif';
    const p = { ...stylePalette('dark', false), bg: '#0E1424' };

    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);
    drawBrandHeader(ctx, { x: padX, y: safeTop, p, fontDisplay, athleteName: athleteProfile?.name || '' });

    const count = Number(recap?.curr?.sessionsCount) || 0;
    const numSize = story ? 440 : 280;
    let y = safeTop + 52 + (story ? 60 : 36) + numSize * 0.72;
    ctx.fillStyle = '#F5C518';
    ctx.font = `700 ${numSize}px ${fontDisplay}`;
    ctx.fillText(String(count), padX - 10, y);
    const numW = ctx.measureText(String(count)).width;
    const words = [
      count === 1 ? 'workout' : 'workouts',
      periodType === 'week' ? 'this week' : 'this month',
      weekStreak > 1 ? `${weekStreak}-week streak` : null,
    ].filter(Boolean);
    const wordSize = story ? 76 : 56;
    words.forEach((w, i) => {
      ctx.fillStyle = i === 2 ? p.muted : '#FFFFFF';
      fitFont(ctx, w, contentW - numW - 40, fontDisplay, wordSize, 30, 700);
      ctx.fillText(w, padX + numW + 30, y - (words.length - 1 - i) * wordSize * 1.08);
    });

    // Real days, in the colour of what was trained.
    const days = buildDays(recap.bounds.startStr, recap.bounds.endStr, allSessions);
    const isWeek = days.length <= 7;
    const lead = isWeek ? 0 : (new Date(`${recap.bounds.startStr}T12:00:00`).getDay() + 6) % 7;
    const gap = isWeek ? 16 : 12;
    const sq = (contentW - gap * 6) / 7;
    const sqH = isWeek ? sq : Math.min(sq, story ? 84 : 44);
    y += story ? 84 : 48;
    days.forEach((d, i) => {
      const cell = i + lead;
      const x = padX + (cell % 7) * (sq + gap);
      const top = y + Math.floor(cell / 7) * (sqH + gap);
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x, top, sq, sqH, 18);
      ctx.clip();
      const colors = d.colors.length > 0 ? d.colors : ['#2A3248'];
      colors.forEach((c, k) => {
        ctx.fillStyle = c;
        ctx.fillRect(x + (sq / colors.length) * k, top, sq / colors.length + 1, sqH);
      });
      ctx.restore();
      ctx.fillStyle = d.colors[0] === '#F5C518' ? '#0E1424' : d.colors.length ? '#FFFFFF' : '#C5CAD8';
      ctx.font = `700 ${isWeek ? 44 : 30}px ${fontDisplay}`;
      ctx.textAlign = 'center';
      ctx.fillText(isWeek ? d.letter : String(d.dayNum), x + sq / 2, top + sqH / 2 + (isWeek ? 15 : 10));
      ctx.textAlign = 'left';
    });
    y += Math.ceil((days.length + lead) / 7) * (sqH + gap);

    const min = Math.round(Number(recap?.curr?.totalDurationMin) || 0);
    const lines = [
      ...(recap.records || []).slice(0, story ? 4 : 2).map((r) => [r.name, r.value, true]),
      recap.displayVolume > 0 ? ['Lifted', `${Math.round(recap.displayVolume).toLocaleString()} ${weightUnit}`] : null,
      recap.displayDistance > 0 ? ['Distance', `${recap.displayDistance} ${distUnit}`] : null,
      recap.curr.totalRounds > 0 ? ['Boxing', `${recap.curr.totalRounds} rounds`] : null,
      min > 0 ? ['Time', min >= 60 ? `${(min / 60).toFixed(1)} hours` : `${min} min`] : null,
    ].filter(Boolean);
    const listBottom = safeBottom - 74;
    const space = listBottom - y - 20;
    const maxRows = Math.max(0, Math.floor(space / (story ? 92 : 64)));
    const shown = lines.slice(0, Math.min(lines.length, maxRows));
    const rowH = shown.length ? Math.min(story ? 132 : 88, space / shown.length) : 0;
    const top = y + 20 + (space - rowH * shown.length) / 2;
    shown.forEach(([k, v, isRecord], i) => {
      const ry = top + rowH * i + rowH * 0.62;
      fitFont(ctx, v, contentW * 0.5, fontDisplay, story ? 56 : 42, 26, 700);
      ctx.fillStyle = isRecord ? '#F5C518' : '#FFFFFF';
      ctx.textAlign = 'right';
      ctx.fillText(v, padX + contentW, ry);
      const used = ctx.measureText(v).width;
      ctx.textAlign = 'left';
      const label = isRecord ? `New best: ${k}` : k;
      ctx.fillStyle = isRecord ? '#FFFFFF' : p.muted;
      fitFont(ctx, label, contentW - used - 30, fontSans, story ? 40 : 32, 22, 600);
      ctx.fillText(label, padX, ry, contentW - used - 24);
    });

    drawFooter(ctx, { x: padX, y: safeBottom, width: contentW, p, fontSans, signature: 'Same work. Better you.', dateLabel: recap.bounds.label || '' });

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      await saveOrShareBlob(blob, `athix-${periodType}-${recap.bounds.startStr}-${size}.png`, 'My Athix wrap', 'Same work. Better you.', onNotify, mode);
    }
  } catch {
    onNotify?.('Could not make the picture. Please try again.');
  }
}

function cardTypeLabel(t) {
  if (t === 'today') return 'Workout';
  if (t === 'pr') return 'New best';
  if (t === 'week') return 'My week';
  return t;
}

function SessionSummaryCard({
  session,
  rows = [],
  athleteProfile,
  allSessions = [],
  weekStreak = 0,
  weightUnit = 'kg',
  distUnit = 'km',
  onNotify,
}) {
  const data = useMemo(
    () => buildShareCardData({ session, rows, allSessions, weekStreak, weightUnit, distUnit }),
    [session, rows, allSessions, weekStreak, weightUnit, distUnit]
  );
  const [cardType, setCardType] = useState('today');
  const [style, setStyle] = useState(defaultCardStyle);
  const [photoImg, setPhotoImg] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [previewSrc, setPreviewSrc] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef(null);
  const bwKg = Number(session?.bodyweightKg) || Number(athleteProfile?.bodyweightKg) || 0;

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
          `athix-${activeType}-${session?.localDate || 'session'}.png`,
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

  return (
    <div style={{ display: 'grid', gap: '0.75rem' }}>
      <div className="seg-row" role="group" aria-label="What to show">
        {data.availableTypes.map((t) => (
          <button key={t} type="button" className={`seg-btn ${activeType === t ? 'active' : ''}`} aria-pressed={activeType === t} onClick={() => setCardType(t)}>
            {cardTypeLabel(t)}
          </button>
        ))}
      </div>

      {previewSrc && (
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <img
            src={previewSrc}
            alt={`${cardTypeLabel(activeType)} share card preview`}
            style={{
              display: 'block',
              width: '100%',
              maxWidth: '240px',
              aspectRatio: '9 / 16',
              borderRadius: 14,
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

      {!photoImg && (
        <div className="seg-row" role="group" aria-label="Card colour">
          {[['dark', 'Dark'], ['light', 'Light'], ['blue', 'Blue']].map(([st, label]) => (
            <button key={st} type="button" className={`seg-btn ${style === st ? 'active' : ''}`} aria-pressed={style === st} onClick={() => setStyle(st)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-primary btn-main" disabled={busy} onClick={() => handleExport('share')}>
        <ShareNetwork size={20} weight="bold" aria-hidden="true" />
        Share
      </button>
      <div className="btn-grid-2">
        <button type="button" className="btn" disabled={busy} onClick={() => handleExport('save')}>
          <DownloadSimple size={18} weight="bold" aria-hidden="true" />
          Save picture
        </button>
        {photoImg ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (photoUrl) URL.revokeObjectURL(photoUrl);
              setPhotoUrl('');
              setPhotoImg(null);
            }}
          >
            <X size={18} aria-hidden="true" />
            Remove photo
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
            <Camera size={18} weight="bold" aria-hidden="true" />
            Add photo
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
        className="btn btn-ink"
        onClick={() => setOpen(true)}
      >
        <ShareNetwork size={18} weight="bold" aria-hidden="true" />
        {label}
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
          <h3 className="sheet-title">Share card</h3>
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
