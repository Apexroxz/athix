import { getModalityMeta } from '../lib/modalities.js';
import { getSportColor } from '../lib/shareCardModel.js';
import { toLocalDateString } from '../lib/db.js';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function sportsOf(session) {
  const mods = (session.items || []).filter((it) => !it.skipped).map((it) => it.itemModality || session.modality);
  return mods.length > 0 ? mods : [session.modality || 'weightlifting'];
}

/** Every day from start to end, with the sports trained on it. */
export function buildDays(startStr, endStr, sessions = []) {
  const byDate = new Map();
  for (const s of sessions) {
    if (s.status === 'skipped' || s.localDate < startStr || s.localDate > endStr) continue;
    const colors = byDate.get(s.localDate) || new Map();
    for (const m of sportsOf(s)) colors.set(getSportColor(m), getModalityMeta(m).shortLabel);
    byDate.set(s.localDate, colors);
  }
  const days = [];
  for (const d = new Date(`${startStr}T12:00:00`); toLocalDateString(d) <= endStr; d.setDate(d.getDate() + 1)) {
    const date = toLocalDateString(d);
    const found = byDate.get(date);
    days.push({
      date,
      letter: LETTERS[(d.getDay() + 6) % 7],
      dayNum: d.getDate(),
      name: d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }),
      colors: found ? [...found.keys()] : [],
      sports: found ? [...new Set(found.values())] : [],
    });
  }
  return days;
}

/** One square per day in the colour of the sport. A day with two sports is split. */
export default function WeekSquares({ startStr, endStr, sessions, onSelect }) {
  const days = buildDays(startStr, endStr, sessions);
  const isWeek = days.length <= 7;
  const today = toLocalDateString(new Date());
  const lead = isWeek ? 0 : (new Date(`${startStr}T12:00:00`).getDay() + 6) % 7;
  return (
    <div className="day-squares">
      {!isWeek && LETTERS.map((l, i) => <span key={`h${i}`} className="day-letter" aria-hidden="true">{l}</span>)}
      {Array.from({ length: lead }, (_, i) => <span key={`p${i}`} />)}
      {days.map((d) => {
        const n = d.colors.length;
        const background = n === 0
          ? undefined
          : n === 1
          ? d.colors[0]
          : `linear-gradient(135deg, ${d.colors.map((c, i) => `${c} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`;
        return (
          <button
            key={d.date}
            type="button"
            className={`day-square ${n ? 'is-on' : ''} ${d.date === today ? 'is-today' : ''}`}
            style={{ background, color: n === 1 && d.colors[0] === '#F5C518' ? '#0E1424' : undefined }}
            aria-label={`${d.name}: ${n ? d.sports.join(' and ') : d.date > today ? 'nothing yet' : 'rest day'}`}
            onClick={() => onSelect?.(d.date)}
          >
            {isWeek ? d.letter : d.dayNum}
          </button>
        );
      })}
    </div>
  );
}
