// Jahresziele: {id, title, year, kind:'count'|'check', target, unit, progress, done, doneAt, log:[{date, delta}]}
import { state, save, uid } from '../store.js';
import { today } from '../util.js';

export const G = () => state.goals;

export function yearProgress(year = new Date().getFullYear()) {
  const now = new Date(), start = new Date(year, 0, 1), end = new Date(year + 1, 0, 1);
  if (now < start) return 0;
  if (now >= end) return 1;
  return (now - start) / (end - start);
}

export const pct = g => g.kind === 'check' ? (g.done ? 1 : 0) : Math.min(1, (g.progress || 0) / (g.target || 1));

// Liegt das Ziel im Plan? Vergleich mit dem Anteil des Jahres, der schon vorbei ist.
export function pace(g) {
  if (g.kind === 'check' || g.done) return null;
  const yp = yearProgress(g.year), p = pct(g);
  if (yp <= 0) return null;
  if (p >= 1) return 'done';
  return p >= yp - 0.05 ? 'ahead' : 'behind';
}

export function addGoal(d) {
  const g = { id: uid(), title: d.title, year: d.year || new Date().getFullYear(), kind: d.target ? 'count' : 'check', target: d.target || null, unit: d.unit || '', progress: 0, done: false, doneAt: null, log: [] };
  G().push(g); save();
  return g;
}

export function bump(g, delta) {
  if (g.kind !== 'count') return;
  g.progress = Math.max(0, Math.round(((g.progress || 0) + delta) * 100) / 100);
  g.log.push({ date: today(), delta });
  if (g.log.length > 500) g.log = g.log.slice(-500);
  const wasDone = g.done;
  g.done = g.progress >= g.target;
  g.doneAt = g.done ? (g.doneAt || Date.now()) : null;
  save();
  return !wasDone && g.done;
}

export function toggleGoal(g) {
  g.done = !g.done; g.doneAt = g.done ? Date.now() : null;
  if (g.kind === 'count' && g.done && g.progress < g.target) g.progress = g.target;
  save();
  return g.done;
}

export const goalYears = () => [...new Set([new Date().getFullYear(), ...G().map(g => g.year)])].sort();
