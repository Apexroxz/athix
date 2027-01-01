import { useEffect, useRef, useState } from 'react';
import { db, toLocalDateString } from './db.js';
import { isItemCompleted } from './sessionModel.js';

/**
 * In-progress workout draft detection + autosave.
 * Extracted verbatim from LogWorkout so draft concerns live in one place.
 */
export function useDraftPersistence({
  editingSession,
  freestyleMode,
  selectedDay,
  activeProgram,
  sessionStarted,
  draftKey,
  items,
  notes,
  photos,
  status,
  effortZone,
  sessionRpe = null,
  phaseTag = null,
  readiness = null,
  sessionStartedAt,
  lastActivityAt = null,
  onDraftError = null,
}) {
  const [hasDraftEdits, setHasDraftEdits] = useState(false);
  const [resumeDraftInfo, setResumeDraftInfo] = useState(null);
  const draftSaveTimerRef = useRef(null);
  const skipDraftSaveRef = useRef(false);

  // Detect today's touched draft so the UI can offer to resume it.
  useEffect(() => {
    let cancelled = false;
    if (editingSession || sessionStarted || freestyleMode) return undefined;
    (async () => {
      const nowDate = new Date();
      const todayStr = toLocalDateString(nowDate);
      const yestDate = new Date(nowDate);
      yestDate.setDate(nowDate.getDate() - 1);
      const yesterdayStr = toLocalDateString(yestDate);
      const keysToCheck = [
        `draft-freestyle-${todayStr}`,
        ...(activeProgram?.days || []).map((d) => `draft-${activeProgram.id}-${d.id}-${todayStr}`),
        `draft-freestyle-${yesterdayStr}`,
        ...(activeProgram?.days || []).map((d) => `draft-${activeProgram.id}-${d.id}-${yesterdayStr}`),
      ];
      const checkDraft = async (k, d) => {
        const hasTouched =
          Boolean(d?.data?.hasEdits) ||
          d?.data?.items?.some((it) => it.touched || it.completed || it.skipped || (it.sets || []).some((s) => s.done));
        if (!cancelled && hasTouched) {
          const isFreestyle = k.startsWith('draft-freestyle-');
          const dateMatch = String(k).match(/(\d{4}-\d{2}-\d{2})$/);
          const draftDate = dateMatch ? dateMatch[1] : todayStr;
          const matchedDay = !isFreestyle && activeProgram
            ? (activeProgram.days || []).find((day) => k.startsWith(`draft-${activeProgram.id}-${day.id}-`))
            : null;
          const draftItems = d?.data?.items || [];
          const doneCnt = draftItems.filter((it) => isItemCompleted(it, matchedDay?.modality || 'weightlifting')).length;
          setResumeDraftInfo({
            key: k,
            draftDate,
            isFromPreviousDay: draftDate !== todayStr,
            isFreestyle,
            dayId: matchedDay?.id || null,
            title: isFreestyle ? 'Quick Workout' : (matchedDay?.title || 'Workout'),
            doneCount: doneCnt,
            totalCount: draftItems.length,
          });
          return true;
        }
        return false;
      };
      for (const k of keysToCheck) {
        const d = await db.drafts.get(k).catch(() => null);
        if (await checkDraft(k, d)) return;
      }
      // Fallback: never orphan a touched draft from an older date or program edit.
      const allDrafts = await db.drafts.toArray().catch(() => []);
      allDrafts.sort((a, b) => (b?.updatedAt || 0) - (a?.updatedAt || 0));
      for (const d of allDrafts) {
        if (d?.key && await checkDraft(d.key, d)) return;
      }
      if (!cancelled) setResumeDraftInfo(null);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeProgram?.id, sessionStarted, freestyleMode, editingSession]);

  // Debounced autosave of the active draft, flushed when the tab hides.
  useEffect(() => {
    if (editingSession || (!freestyleMode && !selectedDay) || items.length === 0 || skipDraftSaveRef.current) return;
    const flushDraft = () => {
      if (!skipDraftSaveRef.current) {
        db.drafts
          .put({
            key: draftKey,
            data: {
              items,
              notes,
              photos,
              status,
              effortZone,
              sessionRpe,
              phaseTag,
              readiness,
              startedAt: sessionStartedAt,
              lastActivityAt,
              hasEdits: hasDraftEdits,
            },
            updatedAt: Date.now(),
          })
          .catch((err) => {
            if (typeof onDraftError === 'function') {
              onDraftError(err);
            }
          });
      }
    };
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    // Flush immediately when session-level metadata changes so rapid reloads never lose RPE/phase/readiness.
    if (sessionRpe !== null || phaseTag !== null || readiness !== null) {
      flushDraft();
    } else {
      draftSaveTimerRef.current = setTimeout(flushDraft, 50);
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') flushDraft();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flushDraft);
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flushDraft);
    };
  }, [draftKey, items, notes, photos, status, effortZone, sessionRpe, phaseTag, readiness, sessionStartedAt, lastActivityAt, hasDraftEdits, selectedDay, freestyleMode, editingSession]);

  return { hasDraftEdits, setHasDraftEdits, resumeDraftInfo, setResumeDraftInfo, draftSaveTimerRef, skipDraftSaveRef };
}
