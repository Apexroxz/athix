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

    // One square per training day motif
    const sqCount = Math.min(14, Math.max(0, Number(recap.curr.sessionsCount) || 0));
    if (sqCount > 0) {
      const sqSize = 18;
      const sqGap = 8;
      for (let i = 0; i < sqCount; i += 1) {
        ctx.fillStyle = '#2f5bff';
        ctx.fillRect(72 + i * (sqSize + sqGap), height - 122, sqSize, sqSize);
      }
    }
    ctx.fillStyle = '#8b93a8';
    ctx.font = '600 22px "Barlow", system-ui, sans-serif';
    ctx.fillText('SAME WORK. BETTER YOU. · ATHIX', 72, height - 68);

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
      bg: '#eef0f5',
      ink: '#0e1424',
      muted: '#545b6e',
      divider: 'rgba(14, 20, 36, 0.14)',
      brand: '#2f5bff',
      good: '#157a4b',
      pr: '#2f5bff',
      footer: '#667085',
      chipInactive: 'rgba(14, 20, 36, 0.08)',
      barInactive: 'rgba(14, 20, 36, 0.16)',
    };
  }
  if (style === 'blue') {
    return {
      bg: '#2f5bff',
      ink: '#ffffff',
      muted: '#dbe4ff',
      divider: 'rgba(255, 255, 255, 0.24)',
      brand: '#0e1424',
      good: '#f5c518',
      pr: '#f5c518',
      footer: 'rgba(255, 255, 255, 0.72)',
      chipInactive: 'rgba(255, 255, 255, 0.18)',
      barInactive: 'rgba(255, 255, 255, 0.28)',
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
    barInactive: 'rgba(255, 255, 255, 0.2)',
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

function detectCardOptions({ session, rows, allSessions, weekStreak }) {
  const completed = (allSessions || []).filter((s) => s.status === 'completed');
  const totalWorkouts = completed.length || (session ? 1 : 0);
  const prRow = (rows || []).find((r) => r.isPr);
  const isRoundMilestone = [10, 25, 50, 100].includes(totalWorkouts);
  const hasFirstBwLift = Boolean(
    (session?.items || []).some((it) => it.isBodyweight && !it.skipped) &&
      completed.filter((s) => s.id !== session?.id).every((s) => !(s.items || []).some((it) => it.isBodyweight && !it.skipped))
  );
  const options = [];
  if (prRow) options.push('pr');
  if (weekStreak >= 1 || totalWorkouts >= 1) options.push('consistency');
  if (isRoundMilestone || hasFirstBwLift || totalWorkouts >= 1) options.push('milestone');
  const defaultType = prRow ? 'pr' : isRoundMilestone || hasFirstBwLift ? 'milestone' : 'consistency';
  return { options: [...new Set(options)], defaultType, prRow, totalWorkouts, isRoundMilestone, hasFirstBwLift };
}

function drawCard(ctx, { width, height, size, style, cardType, showBwRatio, session, overall, rows, athleteProfile, allSessions, weekStreak }) {
  const p = stylePalette(style);
  const story = size === 'story';
  const topPad = story ? 130 : 64;
  const fontDisplay = '"Barlow Condensed", system-ui, sans-serif';
  const fontSans = '"Barlow", system-ui, sans-serif';
  const completed = (allSessions || []).filter((s) => s.status === 'completed');
  const totalWorkouts = completed.length || 1;
  const prRow = (rows || []).find((r) => r.isPr);
  const totalVolume = sumRows(rows, 'volumeKg');
  const bwKg = Number(session?.bodyweightKg) || Number(athleteProfile?.bodyweightKg) || 0;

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

  ctx.fillStyle = p.ink;
  ctx.font = '700 40px ' + fontDisplay;
  const brandLine = athleteProfile?.name ? `ATHIX · ${athleteProfile.name.toUpperCase().slice(0, 18)}` : 'ATHIX';
  ctx.fillText(brandLine, 140, topPad + 40);

  if (cardType === 'pr' && prRow) {
    const shortName = getShortExerciseName(prRow.name) || 'Lift';
    ctx.fillStyle = p.pr;
    ctx.font = '700 30px ' + fontSans;
    ctx.fillText('NEW PERSONAL BEST', 72, topPad + 126);

    ctx.fillStyle = p.ink;
    ctx.font = `700 ${story ? 96 : 74}px ` + fontDisplay;
    ctx.fillText(shortName.toUpperCase().slice(0, 22), 72, topPad + (story ? 235 : 196));

    const matchItem = (session?.items || []).find((it) => (it.name || '').toLowerCase() === (prRow.rawName || prRow.name || '').toLowerCase());
    const topSet = (matchItem?.sets || []).filter((s) => !s.isWarmup).sort((a, b) => (Number(b.weightKg) || 0) - (Number(a.weightKg) || 0))[0];
    const isLevelUp = /^level up:/i.test(String(prRow.deltaText || ''));
    const heroVal = isLevelUp
      ? String(prRow.deltaText).replace(/^level up:\s*/i, '').toUpperCase().slice(0, 20)
      : prRow.modality === 'running' && prRow.latestText
      ? String(prRow.latestText).toUpperCase().slice(0, 18)
      : prRow.modality === 'boxing' && matchItem?.roundsCompleted
      ? `${matchItem.roundsCompleted} × ${matchItem.roundMin || 3}M`
      : prRow.modality === 'crossfit' && (matchItem?.scoreDisplay || matchItem?.scoreInput)
      ? `${matchItem.scoreDisplay || matchItem.scoreInput} ${matchItem.scaling || 'Rx'}`.toUpperCase()
      : topSet && (Number(topSet.weightKg) > 0 || Number(topSet.reps) > 0)
      ? `${Math.max(0, Number(topSet.weightKg) || 0)} × ${topSet.reps ?? 0}`
      : cleanDelta(prRow.deltaText) || 'NEW BEST';
    ctx.fillStyle = p.pr;
    ctx.font = `700 ${story ? (heroVal.length > 10 ? 98 : 148) : (heroVal.length > 10 ? 78 : 112)}px ` + fontDisplay;
    ctx.fillText(heroVal, 72, topPad + (story ? 390 : 300));

    const deltaClean = cleanDelta(prRow.deltaText);
    if (deltaClean && !deltaClean.startsWith('-') && deltaClean !== '0') {
      ctx.fillStyle = p.muted;
      ctx.font = '600 32px ' + fontSans;
      ctx.fillText(`${deltaClean} best`, 72, topPad + (story ? 458 : 352));
    }

    // 6-session bars
    const liftPts = [];
    for (const s of [...completed].sort((a, b) => a.localDate.localeCompare(b.localDate))) {
      const m = (s.items || []).find((it) => !it.skipped && (it.name || '').toLowerCase() === (prRow.rawName || prRow.name || '').toLowerCase());
      if (m && (m.est1RMKg || m.topWeightKg)) liftPts.push(Number(m.est1RMKg || m.topWeightKg));
    }
    const recent6 = liftPts.slice(-6);
    if (recent6.length >= 2) {
      const barY = topPad + (story ? 530 : 400);
      const barH = story ? 180 : 120;
      const maxV = Math.max(...recent6, 1);
      const bw = 96;
      const gap = 22;
      recent6.forEach((v, idx) => {
        const h = Math.max(24, Math.round((v / maxV) * barH));
        ctx.fillStyle = idx === recent6.length - 1 ? p.pr : p.barInactive;
        ctx.beginPath();
        ctx.roundRect(72 + idx * (bw + gap), barY + (barH - h), bw, h, 10);
        ctx.fill();
      });
    }

    const stats = [];
    if (showBwRatio && bwKg > 0 && topSet && Number(topSet.weightKg) > 0) {
      const ratio = (Number(topSet.weightKg) / bwKg).toFixed(2);
      if (Number(ratio) > 0) stats.push(['BW RATIO', `${ratio}×`]);
    }
    if (totalVolume > 0) stats.push(['LIFTED TODAY', `${totalVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} kg`]);
    if (weekStreak > 0) stats.push(['WEEK STREAK', `${weekStreak} wk`]);

    let y = height - (story ? 430 : 280);
    ctx.fillStyle = p.divider;
    ctx.fillRect(72, y - 56, width - 144, 3);
    for (const [label, val] of stats.slice(0, 3)) {
      ctx.fillStyle = p.muted;
      ctx.font = '600 24px ' + fontSans;
      ctx.fillText(label, 72, y);
      ctx.fillStyle = p.ink;
      ctx.font = '700 48px ' + fontDisplay;
      ctx.textAlign = 'right';
      ctx.fillText(val, width - 72, y + 6);
      ctx.textAlign = 'left';
      y += story ? 105 : 74;
    }
  } else if (cardType === 'milestone') {
    const isRound = [10, 25, 50, 100].includes(totalWorkouts);
    const hasFirstBw = Boolean(
      (session?.items || []).some((it) => it.isBodyweight && !it.skipped) &&
        completed.filter((s) => s.id !== session?.id).every((s) => !(s.items || []).some((it) => it.isBodyweight && !it.skipped))
    );
    ctx.fillStyle = p.pr;
    ctx.font = '700 30px ' + fontSans;
    ctx.fillText('MILESTONE', 72, topPad + 130);
    ctx.fillStyle = p.ink;
    ctx.font = `700 ${story ? 140 : 108}px ` + fontDisplay;
    ctx.fillText(isRound ? `WORKOUT ${totalWorkouts}` : hasFirstBw ? 'FIRST BW LIFT' : `WORKOUT ${totalWorkouts}`, 72, topPad + (story ? 310 : 255));
    ctx.fillStyle = p.muted;
    ctx.font = '600 32px ' + fontSans;
    ctx.fillText(session?.localDate || '', 72, topPad + (story ? 385 : 320));
    const stats = [];
    if (totalVolume > 0) stats.push(['LIFTED TODAY', `${totalVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} kg`]);
    if (weekStreak > 0) stats.push(['WEEK STREAK', `${weekStreak} wk`]);
    const prCount = (rows || []).filter((r) => r.isPr).length;
    if (prCount > 0) stats.push(['NEW BESTS', `${prCount}`]);
    let y = height - (story ? 430 : 280);
    ctx.fillStyle = p.divider;
    ctx.fillRect(72, y - 56, width - 144, 3);
    for (const [label, val] of stats.slice(0, 3)) {
      ctx.fillStyle = p.muted;
      ctx.font = '600 24px ' + fontSans;
      ctx.fillText(label, 72, y);
      ctx.fillStyle = p.ink;
      ctx.font = '700 48px ' + fontDisplay;
      ctx.textAlign = 'right';
      ctx.fillText(val, width - 72, y + 6);
      ctx.textAlign = 'left';
      y += story ? 105 : 74;
    }
  } else {
    // Consistency card: "I SHOWED UP"
    ctx.fillStyle = p.pr;
    ctx.font = '700 30px ' + fontSans;
    ctx.fillText('I SHOWED UP', 72, topPad + 130);
    const streakVal = Math.max(1, weekStreak || 1);
    ctx.fillStyle = p.ink;
    ctx.font = `700 ${story ? 160 : 120}px ` + fontDisplay;
    ctx.fillText(`${streakVal} ${streakVal === 1 ? 'WEEK' : 'WEEKS'}`, 72, topPad + (story ? 310 : 250));
    ctx.fillStyle = p.muted;
    ctx.font = '600 32px ' + fontSans;
    ctx.fillText('in a row', 72, topPad + (story ? 372 : 300));

    // 4-week grid of training days
    const trainedDates = new Set(completed.map((s) => s.localDate));
    const anchor = session?.localDate ? new Date(`${session.localDate}T00:00:00`) : new Date();
    const gridY = topPad + (story ? 450 : 350);
    const cell = story ? 76 : 52;
    const gap = 14;
    const startDate = new Date(anchor);
    startDate.setDate(anchor.getDate() - 27);
    for (let i = 0; i < 28; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const col = i % 7;
      const row = Math.floor(i / 7);
      ctx.fillStyle = trainedDates.has(ds) ? p.pr : p.chipInactive;
      ctx.beginPath();
      ctx.roundRect(72 + col * (cell + gap), gridY + row * (cell + gap), cell, cell, 12);
      ctx.fill();
    }

    const stats = [];
    if (totalWorkouts > 0) stats.push(['WORKOUTS', `${totalWorkouts}`]);
    if (totalVolume > 0) stats.push(['LIFTED TODAY', `${totalVolume.toLocaleString(undefined, { maximumFractionDigits: 0 })} kg`]);
    const prCount = (rows || []).filter((r) => r.isPr).length;
    if (prCount > 0) stats.push(['NEW BESTS', `${prCount}`]);
    let y = height - (story ? 430 : 280);
    ctx.fillStyle = p.divider;
    ctx.fillRect(72, y - 56, width - 144, 3);
    for (const [label, val] of stats.slice(0, 3)) {
      ctx.fillStyle = p.muted;
      ctx.font = '600 24px ' + fontSans;
      ctx.fillText(label, 72, y);
      ctx.fillStyle = p.ink;
      ctx.font = '700 48px ' + fontDisplay;
      ctx.textAlign = 'right';
      ctx.fillText(val, width - 72, y + 6);
      ctx.textAlign = 'left';
      y += story ? 105 : 74;
    }
  }

  // Short exercise names footer line
  const names = (rows || [])
    .filter((r) => !r.skipped)
    .map((r) => getShortExerciseName(r.name))
    .filter(Boolean);
  let nameLine = names.slice(0, 5).join(' · ');
  const nameSize = fitFont(ctx, nameLine, width - 144, fontSans, 24, 16);
  ctx.font = `600 ${nameSize}px ` + fontSans;
  ctx.fillStyle = p.muted;
  ctx.fillText(nameLine, 72, height - 118);

  // One square per training day motif + Athix signature footer
  const sqY = height - 102;
  ctx.fillStyle = p.accent || '#2f5bff';
  ctx.fillRect(72, sqY, 14, 14);
  ctx.fillStyle = p.footer;
  ctx.font = '600 22px ' + fontSans;
  ctx.fillText('SAME WORK. BETTER YOU. · ATHIX', 72, height - 64);
}

export default function ShareCardButton({
  session,
  overall,
  rows,
  athleteProfile,
  allSessions = [],
  weekStreak = 0,
  onNotify,
  label = 'Share this win',
}) {
  const cardMeta = detectCardOptions({ session, rows, allSessions, weekStreak });
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewStyle, setPreviewStyle] = useState(defaultCardStyle);
  const [previewCardType, setPreviewCardType] = useState(cardMeta.defaultType);
  const [showBwRatio, setShowBwRatio] = useState(true);
  const [previewConfig, setPreviewConfig] = useState(null);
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

  async function renderCardBlob({ size, style, cardType = previewCardType, bwRatio = showBwRatio }) {
    const height = size === 'story' ? 1920 : 1080;
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    drawCard(ctx, {
      width: 1080,
      height,
      size,
      style,
      cardType,
      showBwRatio: bwRatio,
      session,
      overall,
      rows,
      athleteProfile,
      allSessions,
      weekStreak,
    });
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }

  async function openPreview(size) {
    if (!session) return;
    setMenuOpen(false);
    setBusy(true);
    const initialType = cardMeta.defaultType;
    setPreviewCardType(initialType);
    try {
      const blob = await renderCardBlob({ size, style: previewStyle, cardType: initialType, bwRatio: showBwRatio });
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

  async function rerenderPreview(next = {}) {
    if (!previewConfig) return;
    const nextStyle = next.style ?? previewStyle;
    const nextType = next.cardType ?? previewCardType;
    const nextRatio = next.bwRatio ?? showBwRatio;
    setPreviewStyle(nextStyle);
    setPreviewCardType(nextType);
    setShowBwRatio(nextRatio);
    setBusy(true);
    try {
      const blob = await renderCardBlob({ size: previewConfig.size, style: nextStyle, cardType: nextType, bwRatio: nextRatio });
      if (previewSrc) URL.revokeObjectURL(previewSrc);
      setPreviewBlob(blob);
      setPreviewSrc(URL.createObjectURL(blob));
    } finally {
      setBusy(false);
    }
  }

  async function handleStyleChange(nextStyle) {
    await rerenderPreview({ style: nextStyle });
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
        <span>{label}</span>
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
                <button
                  type="button"
                  style={toggleBtn(previewStyle === 'blue')}
                  onClick={() => handleStyleChange('blue')}
                >
                  Blue
                </button>
              </div>
              <button type="button" onClick={closePreview} style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: '1.35rem', lineHeight: 1, padding: 0 }}>
                ✕
              </button>
            </div>
            <div style={{ display: 'flex', gap: '0.4rem', width: '100%', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {cardMeta.options.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={previewCardType === t ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                    onClick={() => rerenderPreview({ cardType: t })}
                  >
                    {t === 'pr' ? 'Personal Best' : t === 'milestone' ? 'Milestone' : 'Consistency'}
                  </button>
                ))}
              </div>
              {previewCardType === 'pr' && (
                <button
                  type="button"
                  className={showBwRatio ? 'btn btn-primary btn-sm' : 'btn btn-ghost btn-sm'}
                  onClick={() => rerenderPreview({ bwRatio: !showBwRatio })}
                >
                  {showBwRatio ? 'BW ratio: On' : 'BW ratio: Off'}
                </button>
              )}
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
