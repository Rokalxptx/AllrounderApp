// Geburtstage: {id, name, day, month, year|null, note}
import { state, save, uid } from '../store.js';
import { today, pad, daysUntil } from '../util.js';

export const B = () => state.birthdays;

// Nächster Geburtstag ab heute (29. Februar → 28. Februar in Nicht-Schaltjahren)
export function nextBday(b, from = today()) {
  const fy = Number(from.slice(0, 4));
  for (const y of [fy, fy + 1]) {
    const leap = new Date(y, 1, 29).getMonth() === 1;
    const day = b.month === 2 && b.day === 29 && !leap ? 28 : b.day;
    const k = `${y}-${pad(b.month)}-${pad(day)}`;
    if (k >= from) return k;
  }
  return null;
}

export const turning = b => b.year ? Number(nextBday(b).slice(0, 4)) - b.year : null;

export function upcoming(limitDays = 400) {
  return B().map(b => ({ b, date: nextBday(b) })).filter(x => x.date && daysUntil(x.date) <= limitDays)
    .sort((a, b) => a.date.localeCompare(b.date) || a.b.name.localeCompare(b.b.name));
}

export const bdaysOn = k => {
  const [y, m, d] = k.split('-').map(Number);
  const leap = new Date(y, 1, 29).getMonth() === 1;
  return B().filter(b => b.month === m && (b.day === d || (b.month === 2 && b.day === 29 && d === 28 && !leap)));
};

export function addBday({ name, day, month, year = null, note = '' }) {
  const b = { id: uid(), name, day, month, year, note };
  B().push(b); save();
  return b;
}

export const bdayLabel = b => `${b.day}. ${new Date(2000, b.month - 1, 1).toLocaleDateString('de-DE', { month: 'long' })}${b.year ? ' ' + b.year : ''}`;
