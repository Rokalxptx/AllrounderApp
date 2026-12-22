// Gewohnheiten: Wochenziel und Serien
import { dkey, addDays, startOfWeek, today } from '../util.js';

export const goalOf = h => Math.min(7, Math.max(1, Number(h.perWeek) || 7));
// Wie oft in der Woche, in der d liegt (Montag bis Sonntag)
export function weekCount(h, d = new Date()) {
  const s = startOfWeek(d); let n = 0;
  for (let i = 0; i < 7; i++) if (h.log?.[dkey(addDays(s, i))]) n++;
  return n;
}
// Jeden Tag: Tage in Folge. Mit Wochenziel: Wochen in Folge, in denen das Ziel geschafft wurde.
// Heute bzw. diese Woche zählt erst mit, wenn es geschafft ist, unterbricht die Serie vorher aber nicht.
export function streak(h, now = new Date()) {
  const goal = goalOf(h); let n = 0, d = now;
  if (goal === 7) {
    if (!h.log?.[dkey(d)]) d = addDays(d, -1);
    while (h.log?.[dkey(d)]) { n++; d = addDays(d, -1); }
    return { n, unit: n === 1 ? 'Tag' : 'Tage' };
  }
  if (weekCount(h, d) >= goal) n++;
  for (d = addDays(d, -7); weekCount(h, d) >= goal; d = addDays(d, -7)) n++;
  return { n, unit: n === 1 ? 'Woche' : 'Wochen' };
}
// Zählt die Gewohnheit heute noch? Nicht, wenn das Wochenziel schon ohne heute erreicht ist
export const dueToday = h => !!h.log?.[today()] || goalOf(h) === 7 || weekCount(h) < goalOf(h);
