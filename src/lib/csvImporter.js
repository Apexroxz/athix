import { resolveMovementName } from './exerciseCatalog.js';
import { computeSessionSummary } from './analytics.js';
import { detectModalityFromText } from './workoutParser.js';
import { db } from './db.js';

/**
 * Parses a single RFC-4180 CSV line supporting quoted commas and escaped double quotes.
 */
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeDateStr(raw) {
  const s = String(raw || '').trim();
  const iso = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return null;
}

/**
 * Parses Strong or Hevy CSV workout exports into Athix session objects.
 */
export function parseHevyOrStrongCsv(csvText, defaultWeightUnit = 'kg') {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('CSV file has no workout rows.');
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
  const col = (...candidates) => {
    for (const c of candidates) {
      const idx = headers.findIndex((h) => h === c || h.includes(c));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const dateIdx = col('start_time', 'date');
  const titleIdx = col('title', 'workout name', 'category');
  const exIdx = col('exercise_title', 'exercise name', 'exercise');
  const setTypeIdx = col('set_type', 'set order');
  const weightIdx = col('weight_kg', 'weight_lbs', 'weight');
  const weightUnitIdx = col('weight unit', 'weight_unit');
  const repsIdx = col('reps');
  const distIdx = col('distance_km', 'distance_miles', 'distance');
  const distUnitIdx = col('distance unit', 'distance_unit');
  const secIdx = col('duration_seconds', 'seconds');
  const timeStrIdx = col('time');
  const notesIdx = col('exercise_notes', 'notes');
  const workoutNotesIdx = col('description', 'workout notes');

  if (dateIdx === -1 || exIdx === -1) {
    throw new Error('Unrecognized CSV format. Expected Hevy, Strong, or FitNotes export columns (Date, Exercise).');
  }

  const isFitNotes = headers.includes('category') && headers.includes('exercise') && !headers.includes('workout name');

  const headerWeightIsLbs =
    weightIdx !== -1 &&
    (headers[weightIdx].includes('lb') || (!headers[weightIdx].includes('kg') && defaultWeightUnit === 'lbs'));
  const headerDistIsMi = distIdx !== -1 && headers[distIdx].includes('mile');

  const parseClockToSec = (raw) => {
    const str = String(raw || '').trim();
    if (!str) return 0;
    const parts = str.split(':').map(Number);
    if (parts.some(Number.isNaN)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return Number(str) || 0;
  };

  const sessionsMap = new Map();

  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvLine(lines[i]);
    const localDate = normalizeDateStr(row[dateIdx]);
    const rawEx = row[exIdx];
    if (!localDate || !rawEx) continue;

    const title = isFitNotes
      ? `FitNotes${row[titleIdx] ? ` · ${row[titleIdx]}` : ''}`
      : (titleIdx !== -1 && row[titleIdx]) || 'Imported Workout';
    const sessionKey = isFitNotes ? `${localDate}::FitNotes` : `${localDate}::${title}`;
    if (!sessionsMap.has(sessionKey)) {
      sessionsMap.set(sessionKey, {
        localDate,
        timestamp: new Date(`${localDate}T12:00:00`).getTime() + i,
        dayTitle: title,
        notes: workoutNotesIdx !== -1 ? row[workoutNotesIdx] || '' : '',
        itemsMap: new Map(),
      });
    }

    const sess = sessionsMap.get(sessionKey);
    const cleanedEx = rawEx.replace(/\s*\((?:barbell|dumbbell|cable|machine|bodyweight|smith\s*machine|kettlebell)\)\s*$/i, '').trim();
    const resolved = resolveMovementName(cleanedEx || rawEx);
    const itemKey = resolved.canonicalId || resolved.canonicalName.toLowerCase();
    if (!sess.itemsMap.has(itemKey)) {
      const mod =
        resolved.category === 'cardio' || resolved.category === 'running'
          ? resolved.category
          : detectModalityFromText(rawEx);
      sess.itemsMap.set(itemKey, {
        id: `csv-${itemKey}`,
        name: resolved.canonicalName,
        canonicalId: resolved.canonicalId,
        itemModality: mod,
        isBodyweight: resolved.equipment === 'body only',
        note: notesIdx !== -1 ? row[notesIdx] || '' : '',
        sets: [],
        distanceKm: 0,
        durationSec: 0,
      });
    }

    const item = sess.itemsMap.get(itemKey);
    const rawSetType = setTypeIdx !== -1 ? String(row[setTypeIdx] || '').toLowerCase() : '';
    const isWarmup = rawSetType === 'w' || rawSetType.includes('warm');
    const rowWeightUnit = weightUnitIdx !== -1 ? String(row[weightUnitIdx] || '').toLowerCase() : '';
    const weightIsLbs = rowWeightUnit ? rowWeightUnit.includes('lb') : headerWeightIsLbs;
    const rowDistUnit = distUnitIdx !== -1 ? String(row[distUnitIdx] || '').toLowerCase() : '';
    const distIsMi = rowDistUnit ? rowDistUnit.includes('mi') : headerDistIsMi;

    const rawWeight = weightIdx !== -1 ? Number(row[weightIdx]) || 0 : 0;
    const weightKg = weightIsLbs ? Number((rawWeight / 2.20462).toFixed(2)) : rawWeight;
    const reps = repsIdx !== -1 ? Number(row[repsIdx]) || 0 : 0;
    const rawDist = distIdx !== -1 ? Number(row[distIdx]) || 0 : 0;
    const secs = secIdx !== -1 ? Number(row[secIdx]) || 0 : timeStrIdx !== -1 ? parseClockToSec(row[timeStrIdx]) : 0;

    if (rawDist > 0) {
      item.distanceKm += distIsMi ? rawDist * 1.60934 : rawDist;
    }
    if (secs > 0) {
      item.durationSec += secs;
    }
    if (reps > 0 || weightKg > 0) {
      item.sets.push({ weightKg, reps, isWarmup, done: true });
    }
  }

  const sessions = [];
  for (const s of sessionsMap.values()) {
    const rawItems = [...s.itemsMap.values()].filter(
      (it) => it.sets.length > 0 || it.distanceKm > 0 || it.durationSec > 0
    );
    if (!rawItems.length) continue;
    const { items, metrics } = computeSessionSummary(rawItems);
    sessions.push({
      localDate: s.localDate,
      timestamp: s.timestamp,
      programId: null,
      programVersion: null,
      dayId: 'imported-csv',
      dayTitle: s.dayTitle,
      modality: items[0]?.itemModality || 'weightlifting',
      status: 'completed',
      effortZone: '',
      notes: s.notes,
      items,
      metrics,
    });
  }

  return sessions;
}

export async function importHevyOrStrongCsv(csvText, defaultWeightUnit = 'kg') {
  const parsed = parseHevyOrStrongCsv(csvText, defaultWeightUnit);
  if (!parsed.length) {
    throw new Error('No valid workouts found in that CSV.');
  }

  let added = 0;
  await db.transaction('rw', db.sessions, async () => {
    const existing = await db.sessions.toArray();
    const existingKeys = new Set(existing.map((s) => `${s.localDate}::${s.dayTitle}`));
    for (const sess of parsed) {
      const key = `${sess.localDate}::${sess.dayTitle}`;
      if (!existingKeys.has(key)) {
        await db.sessions.add(sess);
        existingKeys.add(key);
        added += 1;
      }
    }
  });

  return { totalFound: parsed.length, added };
}
