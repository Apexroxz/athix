import Dexie from 'dexie';
import { draftHasWork } from './sessionSave.js';

export const db = new Dexie('AthixOfflineDB');

db.version(1).stores({
  programs: '++id, name, version, isActive, createdAt',
  sessions: '++id, localDate, timestamp, programId, dayId, modality, status',
  drafts: 'key, updatedAt',
  settings: 'key',
});

// v2 adds offline adaptive gym memory (learned aliases & modality overrides)
db.version(2).stores({
  programs: '++id, name, version, isActive, createdAt',
  sessions: '++id, localDate, timestamp, programId, dayId, modality, status',
  drafts: 'key, updatedAt',
  settings: 'key',
  memory: 'key',
});

// v3 documents optional sports-science & additive capture fields (sessionRpe,
// sRpeLoad, readiness, phaseTag, energySystem, plannedItemCount, breakReason on
// sessions; orderIndex/avgHr/swappedFrom/editOrigin/plannedTargets on items;
// rir/rpe/setType/holdSec/tempo/completedAt/actualRestSec/isFailure on sets).
// All indexes stay backwards-compatible with v1/v2 data.
db.version(3).stores({
  programs: '++id, name, version, isActive, createdAt',
  sessions: '++id, localDate, timestamp, programId, dayId, modality, status',
  drafts: 'key, updatedAt',
  settings: 'key',
  memory: 'key',
});

export async function loadUserMemory() {
  try {
    const [modRow, aliasRow, customRow] = await Promise.all([
      db.memory.get('modalities'),
      db.memory.get('aliases'),
      db.memory.get('customExercises'),
    ]);
    return {
      modalities: modRow?.value || {},
      aliases: aliasRow?.value || {},
      customExercises: Array.isArray(customRow?.value) ? customRow.value : [],
    };
  } catch {
    return { modalities: {}, aliases: {}, customExercises: [] };
  }
}

export async function rememberCustomExercises(items = []) {
  const valid = (items || [])
    .map((it) => {
      const name = String(it?.name || it?.canonicalName || '').trim();
      if (!name || name === 'Unnamed Movement') return null;
      const lower = name.toLowerCase();
      return {
        id: it.canonicalId || `custom-${lower.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
        name,
        category: it.category || it.itemModality || 'weightlifting',
        equipment: it.equipment || null,
        isCustom: true,
      };
    })
    .filter(Boolean);
  if (!valid.length) return [];

  const row = await db.memory.get('customExercises');
  const existing = Array.isArray(row?.value) ? row.value : [];
  const byLower = new Map(existing.map((e) => [e.name.toLowerCase(), e]));
  let changed = false;
  for (const entry of valid) {
    const key = entry.name.toLowerCase();
    if (!byLower.has(key)) {
      byLower.set(key, entry);
      changed = true;
    }
  }
  const next = Array.from(byLower.values());
  if (changed) {
    await db.memory.put({ key: 'customExercises', value: next });
  }
  return next;
}

export async function rememberModalityCorrection(phrase, modality) {
  const key = String(phrase || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!key || !modality) return;
  const row = await db.memory.get('modalities');
  const current = row?.value || {};
  await db.memory.put({ key: 'modalities', value: { ...current, [key]: modality } });
}

export async function rememberAliasMapping(rawPhrase, resolved) {
  const key = String(rawPhrase || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  if (!key || !resolved?.canonicalName) return;
  const row = await db.memory.get('aliases');
  const current = row?.value || {};
  await db.memory.put({
    key: 'aliases',
    value: {
      ...current,
      [key]: {
        canonicalName: resolved.canonicalName,
        canonicalId: resolved.canonicalId,
        category: resolved.category || null,
        equipment: resolved.equipment || null,
      },
    },
  });
}

/**
 * Formats a Date into YYYY-MM-DD in the user's LOCAL timezone
 * so late-night workouts never shift across UTC day/week boundaries.
 */
export function toLocalDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(localDateStr) {
  const [y, m, d] = localDateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export async function getSetting(key, fallback) {
  const row = await db.settings.get(key);
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  await db.settings.put({ key, value });
}

/** Removes day previews that a plan change made stale, never a workout in progress. */
async function clearUntouchedDrafts() {
  const drafts = await db.drafts.toArray();
  await db.drafts.bulkDelete(drafts.filter((d) => !draftHasWork(d)).map((d) => d.key));
}

/**
 * Non-destructive program save: archives any currently active program
 * and creates a new version. A workout in progress is kept.
 */
export async function saveNewProgramVersion({ name, rawText, days, optimizerNotes }) {
  const existing = await db.programs.where('name').equals(name).toArray();
  const nextVersion = existing.reduce((max, p) => Math.max(max, p.version || 1), 0) + 1;

  await db.transaction('rw', db.programs, db.drafts, async () => {
    const activeOnes = await db.programs.where('isActive').equals(1).toArray();
    for (const active of activeOnes) {
      await db.programs.update(active.id, { isActive: 0 });
    }
    await clearUntouchedDrafts();
    await db.programs.add({
      name,
      version: nextVersion,
      rawText,
      days,
      optimizerNotes: optimizerNotes || [],
      isActive: 1,
      createdAt: new Date().toISOString(),
      localDate: toLocalDateString(new Date()),
    });
  });
}

export async function updateProgramInPlace(programId, { name, rawText, days, optimizerNotes }) {
  await db.transaction('rw', db.programs, db.drafts, async () => {
    await db.programs.update(programId, {
      name,
      rawText,
      days,
      optimizerNotes: optimizerNotes || [],
      localDate: toLocalDateString(new Date()),
    });
    await clearUntouchedDrafts();
  });
}

export async function activateProgram(programId) {
  await db.transaction('rw', db.programs, async () => {
    const all = await db.programs.toArray();
    for (const p of all) {
      await db.programs.update(p.id, { isActive: p.id === programId ? 1 : 0 });
    }
  });
}

export async function deleteProgramVersion(programId) {
  await db.transaction('rw', db.programs, db.drafts, async () => {
    const all = await db.programs.toArray();
    const target = all.find((p) => p.id === programId);
    if (!target) return;
    await db.programs.delete(programId);
    const allDrafts = await db.drafts.toArray();
    const prefix = `draft-${programId}-`;
    for (const d of allDrafts) {
      if (d.key && d.key.startsWith(prefix) && !draftHasWork(d)) {
        await db.drafts.delete(d.key);
      }
    }
    if (target.isActive === 1) {
      const remaining = all.filter((p) => p.id !== programId).sort((a, b) => (b.id || 0) - (a.id || 0));
      if (remaining[0]) {
        await db.programs.update(remaining[0].id, { isActive: 1 });
      }
    }
  });
}

export async function exportAllDataJson() {
  const [programs, sessions, settings, memory] = await Promise.all([
    db.programs.toArray(),
    db.sessions.toArray(),
    db.settings.toArray(),
    db.memory.toArray(),
  ]);
  return JSON.stringify(
    {
      app: 'Athix',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      programs,
      sessions,
      settings,
      memory,
    },
    null,
    2
  );
}

/**
 * Export a UTF-8 text file cleanly on both browser PWAs and native Android/iOS Capacitor apps.
 * Native WebViews do not reliably download <a download="blob:"> links, so we write to cache and open the OS share sheet.
 */
export async function exportTextFile(filename, content, mimeType = 'text/plain') {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
        import('@capacitor/filesystem'),
        import('@capacitor/share'),
      ]);
      const result = await Filesystem.writeFile({
        path: filename,
        data: content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
        recursive: true,
      });
      await Share.share({
        title: filename,
        files: [result.uri],
        dialogTitle: 'Save or share export',
      });
      return 'shared';
    }
  } catch (err) {
    const msg = String(err?.message || err || '').toLowerCase();
    if (msg.includes('cancel')) return 'cancelled';
    throw err;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}

export async function downloadJsonBackupFile() {
  const json = await exportAllDataJson();
  const filename = `athix-backup-${toLocalDateString(new Date())}.json`;
  const outcome = await exportTextFile(filename, json, 'application/json');
  if (outcome === 'cancelled') return null;
  const nowIso = new Date().toISOString();
  await setSetting('lastBackupAt', nowIso);
  return nowIso;
}

export function validateBackupPayload(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file is not a valid JSON object.');
  }
  if (!Array.isArray(parsed.programs) || !Array.isArray(parsed.sessions)) {
    throw new Error('Invalid Athix backup: missing programs or sessions arrays.');
  }
  for (const p of parsed.programs) {
    if (!p || typeof p.name !== 'string' || !Array.isArray(p.days)) {
      throw new Error('Invalid Athix backup: malformed program entry.');
    }
  }
  for (const s of parsed.sessions) {
    if (!s || typeof s.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s.localDate) || !Array.isArray(s.items)) {
      throw new Error('Invalid Athix backup: malformed session entry.');
    }
  }
  return true;
}

export async function importAllDataJson(jsonString, { mode = 'replace' } = {}) {
  const parsed = JSON.parse(jsonString);
  validateBackupPayload(parsed);

  if (mode === 'merge') {
    let addedPrograms = 0;
    let addedSessions = 0;
    await db.transaction('rw', db.programs, db.sessions, db.settings, async () => {
      const existingPrograms = await db.programs.toArray();
      const existingProgKeys = new Set(existingPrograms.map((p) => `${p.name}::v${p.version || 1}`));
      for (const p of parsed.programs) {
        const key = `${p.name}::v${p.version || 1}`;
        if (!existingProgKeys.has(key)) {
          const { id: _id, ...rest } = p;
          await db.programs.add({ ...rest, isActive: existingPrograms.length === 0 ? rest.isActive : 0 });
          existingProgKeys.add(key);
          addedPrograms += 1;
        }
      }

      const existingSessions = await db.sessions.toArray();
      const existingSessKeys = new Set(
        existingSessions.map((s) => `${s.localDate}::${s.dayTitle}::${s.timestamp || 0}`)
      );
      for (const s of parsed.sessions) {
        const key = `${s.localDate}::${s.dayTitle}::${s.timestamp || 0}`;
        if (!existingSessKeys.has(key)) {
          const { id: _id, ...rest } = s;
          await db.sessions.add(rest);
          existingSessKeys.add(key);
          addedSessions += 1;
        }
      }
      await db.settings.put({ key: 'hasInitialized', value: true });
    });
    return { addedPrograms, addedSessions };
  }

  await db.transaction('rw', db.programs, db.sessions, db.settings, db.drafts, db.memory, async () => {
    await db.programs.clear();
    await db.sessions.clear();
    await db.drafts.clear();
    await db.memory.clear();
    if (parsed.programs.length) await db.programs.bulkAdd(parsed.programs);
    if (parsed.sessions.length) await db.sessions.bulkAdd(parsed.sessions);
    if (Array.isArray(parsed.settings) && parsed.settings.length) {
      await db.settings.bulkPut(parsed.settings);
    }
    if (Array.isArray(parsed.memory) && parsed.memory.length) {
      await db.memory.bulkPut(parsed.memory);
    }
    await db.settings.put({ key: 'hasInitialized', value: true });
  });
  return { addedPrograms: parsed.programs.length, addedSessions: parsed.sessions.length };
}

export function buildSessionsCsv(sessions = [], weightUnit = 'kg') {
  const rows = [
    ['Date', 'Day Title', 'Modality', 'Status', 'Movement / Block', 'Details', 'Volume (kg)', 'Distance (km)', 'Duration (min)', 'Notes'],
  ];
  for (const s of sessions) {
    for (const item of s.items || []) {
      const mod = item.itemModality || s.modality;
      const hasRecordedTime =
        (typeof item.durationInput === 'string' && item.durationInput.trim().length > 0) ||
        (Number(item.durationSec) > 0) ||
        (Number(item.durationMin) > 0 && item.durationRecorded !== false);
      const timeLabel = item.durationInput?.trim()
        ? item.durationInput.trim()
        : hasRecordedTime
        ? `${Number(item.durationMin).toFixed(1).replace(/\.0$/, '')}m`
        : '';

      let details = '';
      if (item.sets?.length) {
        details = item.sets
          .map((st) => {
            const base = `${weightUnit === 'lbs' ? (st.weightKg * 2.20462).toFixed(1) + 'lb' : st.weightKg + 'kg'}x${st.reps}`;
            const extra = [
              st.progressionTier ? st.progressionTier : '',
              st.holdSec > 0 ? `${st.holdSec}s` : '',
            ].filter(Boolean).join(' ');
            return extra ? `${base} (${extra})` : base;
          })
          .join(' | ');
      } else if (mod === 'running' || mod === 'cardio' || item.distanceKm != null) {
        const distPart = item.distanceKm != null ? `${item.distanceKm}km` : '';
        details = [distPart, timeLabel].filter(Boolean).join(' @ ');
      } else if (item.scoreDisplay) {
        const capPart = item.timeCapMin ? `Cap ${item.timeCapMin}m` : '';
        details = [item.scoreDisplay, capPart].filter(Boolean).join(' · ');
      } else if (item.roundsCompleted) {
        const comboPart = Array.isArray(item.combos) && item.combos.length > 0 ? ` [${item.combos.join(', ')}]` : '';
        details = `${item.roundsCompleted} rounds${comboPart}`;
      } else if (timeLabel) {
        details = timeLabel;
      }

      rows.push([
        s.localDate,
        s.dayTitle,
        mod,
        s.status,
        item.name,
        details,
        item.volumeKg ?? '',
        item.distanceKm ?? '',
        hasRecordedTime ? item.durationMin ?? '' : '',
        s.notes || '',
      ]);
    }
  }
  const csvSafeCell = (cell) => {
    const str = String(cell ?? '').replace(/"/g, '""');
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized}"`;
  };
  return rows.map((r) => r.map(csvSafeCell).join(',')).join('\n');
}

export async function exportSessionsCsv(weightUnit = 'kg') {
  const sessions = await db.sessions.orderBy('localDate').toArray();
  return buildSessionsCsv(sessions, weightUnit);
}
