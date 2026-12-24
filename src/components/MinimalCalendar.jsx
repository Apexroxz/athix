import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretLeft, CaretRight, X } from '@phosphor-icons/react';
import { parseLocalDate, toLocalDateString } from '../lib/db.js';
import { getModalityMeta } from '../lib/modalities.js';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function formatFriendlyDate(localDateStr) {
  const todayStr = toLocalDateString(new Date());
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterdayStr = toLocalDateString(y);

  if (localDateStr === todayStr) {
    return `Today · ${parseLocalDate(localDateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  if (localDateStr === yesterdayStr) {
    return `Yesterday · ${parseLocalDate(localDateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  return parseLocalDate(localDateStr).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Clean minimalist month calendar modal replacing ugly native <input type="date">.
 * Shows workout dots on days with logged sessions.
 */
export function CalendarDialog({ open, value, allSessions, onSelect, onClose }) {
  const dialogRef = useRef(null);
  const initialDate = value ? parseLocalDate(value) : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    if (open && value) {
      const d = parseLocalDate(value);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
    }
  }, [open, value]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    if (!open && dlg.open) dlg.close();
  }, [open]);

  const sessionDays = useMemo(() => {
    const map = new Map();
    for (const s of allSessions || []) {
      if (!map.has(s.localDate)) map.set(s.localDate, s.modality);
    }
    return map;
  }, [allSessions]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list = [];
    for (let i = 0; i < startOffset; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = toLocalDateString(new Date(viewYear, viewMonth, d));
      list.push({ day: d, dateStr, modality: sessionDays.get(dateStr) || null });
    }
    return list;
  }, [viewYear, viewMonth, sessionDays]);

  const monthTitle = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const todayStr = toLocalDateString(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterdayStr = toLocalDateString(yestDate);

  function shiftMonth(delta) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog"
      style={{ maxInlineSize: '360px' }}
      aria-labelledby="cal-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-header" style={{ marginBlockEnd: '0.75rem' }}>
        <h2 id="cal-dialog-title" className="sheet-title" style={{ fontSize: '1.02rem' }}>
          Select Date
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close calendar">
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="toolbar" style={{ marginBlockEnd: '0.85rem', gap: '0.4rem' }}>
        <button
          type="button"
          className={`seg-btn ${value === todayStr ? 'active' : ''}`}
          onClick={() => {
            onSelect(todayStr);
            onClose();
          }}
        >
          Today
        </button>
        <button
          type="button"
          className={`seg-btn ${value === yesterdayStr ? 'active' : ''}`}
          onClick={() => {
            onSelect(yesterdayStr);
            onClose();
          }}
        >
          Yesterday
        </button>
      </div>

      <div className="cal-nav">
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
          <CaretLeft size={16} weight="bold" aria-hidden="true" />
        </button>
        <strong className="small">{monthTitle}</strong>
        <button type="button" className="btn btn-ghost btn-sm" aria-label="Next month" onClick={() => shiftMonth(1)}>
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </button>
      </div>

      <div className="cal-grid" role="grid" aria-label={monthTitle}>
        {WEEKDAYS.map((w, i) => (
          <div key={`wd-${i}`} className="cal-weekday">
            {w}
          </div>
        ))}
        {cells.map((cell, idx) => {
          if (!cell) return <div key={`empty-${idx}`} />;
          const isSelected = cell.dateStr === value;
          const isToday = cell.dateStr === todayStr;
          const dotColor = cell.modality ? getModalityMeta(cell.modality).color : null;
          return (
            <button
              key={cell.dateStr}
              type="button"
              className={`cal-day ${isSelected ? 'selected' : ''} ${isToday ? 'is-today' : ''}`}
              aria-label={`${cell.dateStr}${cell.modality ? ` (${cell.modality} logged)` : ''}`}
              aria-pressed={isSelected}
              onClick={() => {
                onSelect(cell.dateStr);
                onClose();
              }}
            >
              <span>{cell.day}</span>
              {dotColor && <span className="cal-dot" style={{ background: isSelected ? 'var(--accent-contrast)' : dotColor }} />}
            </button>
          );
        })}
      </div>
    </dialog>
  );
}

/**
 * Minimalist 7-day (or month) consistency strip for Wrap.
 */
export function ConsistencyStrip({ startStr, endStr, allSessions, selectedDate, onSelectDate }) {
  const sessionMap = useMemo(() => {
    const map = new Map();
    for (const s of allSessions || []) {
      if (s.localDate >= startStr && s.localDate <= endStr) {
        if (!map.has(s.localDate)) map.set(s.localDate, new Set());
        const set = map.get(s.localDate);
        const itemMods = (s.items || []).map((it) => it.itemModality).filter(Boolean);
        if (itemMods.length > 0) {
          itemMods.forEach((m) => set.add(m === 'hypertrophy' ? 'weightlifting' : m));
        } else if (s.modality) {
          set.add(s.modality === 'hypertrophy' ? 'weightlifting' : s.modality);
        }
      }
    }
    return map;
  }, [startStr, endStr, allSessions]);

  const days = useMemo(() => {
    const list = [];
    const cur = parseLocalDate(startStr);
    const end = parseLocalDate(endStr);
    while (cur <= end && list.length < 31) {
      const dateStr = toLocalDateString(cur);
      const mods = sessionMap.has(dateStr) ? Array.from(sessionMap.get(dateStr)) : [];
      list.push({
        dateStr,
        label: cur.toLocaleDateString(undefined, { weekday: 'narrow' }),
        dayNum: cur.getDate(),
        modalities: mods,
      });
      cur.setDate(cur.getDate() + 1);
    }
    return list;
  }, [startStr, endStr, sessionMap]);

  const activeDays = days.filter((d) => d.modalities.length > 0).length;
  const isWeekly = days.length <= 7;
  const leadingEmptyCount = isWeekly ? 0 : (parseLocalDate(startStr).getDay() + 6) % 7;

  const legendModalities = useMemo(() => {
    const seen = new Set();
    for (const d of days) {
      for (const m of d.modalities) seen.add(m);
    }
    if (seen.size === 0) return ['weightlifting', 'boxing', 'crossfit', 'running'];
    return Array.from(seen);
  }, [days]);

  return (
    <div className="consistency-block">
      <div className="consistency-head">
        <span className="small muted">Training Consistency</span>
        <span className="small num muted">
          {activeDays} / {days.length} days active
        </span>
      </div>
      <div className={isWeekly ? 'week-dots' : 'month-dots'}>
        {!isWeekly &&
          WEEKDAYS.map((w, i) => (
            <div key={`wk-${i}`} className="cal-weekday">
              {w}
            </div>
          ))}
        {!isWeekly &&
          Array.from({ length: leadingEmptyCount }, (_, i) => <div key={`pad-${i}`} />)}
        {days.map((d) => {
          const isSelected = selectedDate === d.dateStr;
          const modNames = d.modalities.map((m) => getModalityMeta(m).shortLabel).join(', ');
          return (
            <button
              key={d.dateStr}
              type="button"
              className={`dot-cell dot-btn ${isSelected ? 'selected' : ''}`}
              aria-pressed={isSelected}
              aria-label={`${d.dateStr}${modNames ? ` · ${modNames}` : ' · Rest day'}`}
              title={`${d.dateStr}${modNames ? ` · ${modNames}` : ''}`}
              onClick={() => onSelectDate?.(isSelected ? null : d.dateStr)}
            >
              {isWeekly && <span className="dot-label">{d.label}</span>}
              <span className={`dot-pill ${d.modalities.length > 0 ? 'filled' : ''}`} style={{ flexDirection: 'column', gap: '2px' }}>
                <span>{d.dayNum}</span>
                {d.modalities.length > 0 && (
                  <span style={{ display: 'inline-flex', gap: '2px', alignItems: 'center', justifyContent: 'center' }} aria-hidden="true">
                    {d.modalities.slice(0, 4).map((m) => (
                      <span
                        key={m}
                        style={{
                          width: '5px',
                          height: '5px',
                          borderRadius: '999px',
                          background: getModalityMeta(m).color,
                        }}
                      />
                    ))}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', marginBlockStart: '0.65rem' }} aria-label="Discipline legend">
        {legendModalities.map((m) => {
          const meta = getModalityMeta(m);
          return (
            <span key={m} className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <span style={{ width: '7px', height: '7px', borderRadius: '999px', background: meta.color }} aria-hidden="true" />
              {meta.shortLabel}
            </span>
          );
        })}
      </div>
    </div>
  );
}
