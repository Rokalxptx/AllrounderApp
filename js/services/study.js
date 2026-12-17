// Studium: Fächer mit Klausurtermin, Lernzeit und Noten
import { state, save } from '../store.js';
import { today, daysUntil, dkey, addDays, startOfWeek } from '../util.js';

export const ST = () => state.study;

export const upcomingExams = (days = 400) => ST().subjects
  .filter(s => s.examDate && s.examDate >= today() && daysUntil(s.examDate) <= days && s.grade == null)
  .sort((a, b) => (a.examDate + (a.examTime || '')).localeCompare(b.examDate + (b.examTime || '')));

export const examsOn = k => ST().subjects.filter(s => s.examDate === k);

export function logMinutes(id, min, k = today()) {
  const L = ST().log;
  L[k] ||= {};
  L[k][id] = Math.max(0, (L[k][id] || 0) + min);
  if (!L[k][id]) delete L[k][id];
  save();
}

export function weekMinutes(id) {
  const start = startOfWeek(new Date());
  let sum = 0;
  for (let i = 0; i < 7; i++) sum += ST().log[dkey(addDays(start, i))]?.[id] || 0;
  return sum;
}
export const totalMinutes = id => Object.values(ST().log).reduce((a, d) => a + (d[id] || 0), 0);
export const weekTotal = () => ST().subjects.reduce((a, s) => a + weekMinutes(s.id), 0);

// Notenschnitt, nach ECTS gewichtet (ohne ECTS zählt jedes Fach gleich)
export function average() {
  const g = ST().subjects.filter(s => s.grade != null && s.grade > 0);
  if (!g.length) return null;
  const w = s => s.ects > 0 ? s.ects : 1;
  const sumW = g.reduce((a, s) => a + w(s), 0);
  return { avg: g.reduce((a, s) => a + s.grade * w(s), 0) / sumW, ects: g.filter(s => s.grade <= 4).reduce((a, s) => a + (s.ects || 0), 0), n: g.length };
}

export const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}` : `${m} Min.`;

// Lernziel: wie viel bis zur Klausur pro Tag noch nötig ist (Prüfungstag zählt nicht mit)
export function plan(s) {
  if (!(s.goalHours > 0)) return null;
  const done = totalMinutes(s.id), goal = s.goalHours * 60, left = Math.max(0, goal - done);
  const days = s.examDate && s.examDate > today() ? daysUntil(s.examDate) : null;
  const todayMin = ST().log[today()]?.[s.id] || 0;
  const leftAtStart = Math.max(0, goal - (done - todayMin)); // Tagesziel bleibt über den Tag stabil
  return { done, goal, left, todayMin, pct: Math.min(1, done / goal), perDay: days && leftAtStart ? Math.max(5, Math.ceil(leftAtStart / days / 5) * 5) : null, days };
}
