// Fitness: Trainingspläne, Einheiten, Körperwerte
import { state, save, uid } from '../store.js';
import { dkey, today, addDays } from '../util.js';

const E = (name, sets, reps) => ({ name, sets, reps: String(reps) });

export const PRESETS = {
  gk3: { label: '3× Ganzkörper', sub: 'Mo, Mi, Fr · ideal zum Start', plan: { 1: 'A', 3: 'B', 5: 'A' }, workouts: {
    A: ['Ganzkörper A', [E('Kniebeugen', 3, 8), E('Bankdrücken', 3, 8), E('Rudern am Kabel', 3, 10), E('Schulterdrücken', 3, 10), E('Plank', 3, '45 s')]],
    B: ['Ganzkörper B', [E('Kreuzheben', 3, 5), E('Klimmzüge oder Latziehen', 3, '8–10'), E('Ausfallschritte', 3, 10), E('Dips', 3, 10), E('Beinheben', 3, 12)]] } },
  ou4: { label: '4× Ober-/Unterkörper', sub: 'Mo, Di, Do, Fr · für Fortgeschrittene', plan: { 1: 'O1', 2: 'U1', 4: 'O2', 5: 'U2' }, workouts: {
    O1: ['Oberkörper 1', [E('Bankdrücken', 4, 6), E('Rudern mit Langhantel', 4, 8), E('Schulterdrücken', 3, 10), E('Latziehen', 3, 10), E('Bizepscurls', 3, 12)]],
    U1: ['Unterkörper 1', [E('Kniebeugen', 4, 6), E('Rumänisches Kreuzheben', 3, 8), E('Beinpresse', 3, 12), E('Wadenheben', 4, 15)]],
    O2: ['Oberkörper 2', [E('Schrägbankdrücken', 4, 8), E('Klimmzüge', 4, '6–10'), E('Seitheben', 3, 15), E('Kabelrudern', 3, 12), E('Trizepsdrücken', 3, 12)]],
    U2: ['Unterkörper 2', [E('Kreuzheben', 3, 5), E('Bulgarian Split Squats', 3, 10), E('Beinbeuger', 3, 12), E('Hip Thrust', 3, 10)]] } },
  ppl: { label: 'Push / Pull / Beine', sub: 'Mo, Mi, Fr · klassischer Split', plan: { 1: 'P', 3: 'Z', 5: 'L' }, workouts: {
    P: ['Push', [E('Bankdrücken', 4, 8), E('Schulterdrücken', 3, 10), E('Schrägbank Kurzhantel', 3, 10), E('Seitheben', 3, 15), E('Trizepsdrücken', 3, 12)]],
    Z: ['Pull', [E('Klimmzüge oder Latziehen', 4, '8–10'), E('Rudern mit Langhantel', 4, 8), E('Face Pulls', 3, 15), E('Bizepscurls', 3, 12)]],
    L: ['Beine', [E('Kniebeugen', 4, 8), E('Rumänisches Kreuzheben', 3, 10), E('Beinpresse', 3, 12), E('Wadenheben', 4, 15)]] } },
  home: { label: 'Zuhause ohne Geräte', sub: 'Mo, Mi, Fr · nur mit Körpergewicht', plan: { 1: 'H', 3: 'H', 5: 'H' }, workouts: {
    H: ['Ganzkörper zuhause', [E('Liegestütze', 3, '10–15'), E('Kniebeugen', 3, 20), E('Ausfallschritte', 3, 12), E('Glute Bridge', 3, 15), E('Plank', 3, '45 s'), E('Burpees', 3, 10)]] } },
};

export const F = () => (state.fitness ||= { workouts: [], plan: {}, sessions: [], body: [], goalWeight: null });

export function applyPreset(key) {
  const p = PRESETS[key], f = F();
  const ids = {};
  f.workouts = Object.entries(p.workouts).map(([k, [name, ex]]) => { ids[k] = uid(); return { id: ids[k], name, exercises: ex.map(x => ({ ...x })) }; });
  f.plan = Object.fromEntries(Object.entries(p.plan).map(([d, k]) => [d, ids[k]]));
  f.preset = key;
  save();
}

export const workoutById = id => F().workouts.find(w => w.id === id);
export const plannedFor = (d = new Date()) => workoutById(F().plan[d.getDay()]);
export const sessionOn = k => F().sessions.find(s => s.date === k);

// Letztes Gewicht je Übung (für die Vorgabe beim nächsten Training)
export function lastWeight(name) {
  return exerciseHistory(name).at(-1)?.v ?? null; // nach Datum: der Sync kann die Reihenfolge der Einheiten ändern
}

// Verlauf einer Übung: [{ date, v }], ältester zuerst
export const exerciseHistory = name => [...F().sessions].sort((a, b) => a.date.localeCompare(b.date)).filter(s => s.weights?.[name] > 0).map(s => ({ date: s.date, v: s.weights[name] }));
// Übungen mit mindestens zwei Einträgen, zuletzt trainierte zuerst
export function exerciseProgress() {
  const names = [...new Set([...F().sessions].sort((a, b) => b.date.localeCompare(a.date)).flatMap(s => Object.keys(s.weights || {})))];
  return names.map(name => ({ name, h: exerciseHistory(name) })).filter(x => x.h.length > 1)
    .map(({ name, h }) => ({ name, n: h.length, now: h.at(-1).v, first: h[0].v, best: Math.max(...h.map(p => p.v)) }));
}
// Welche Gewichte sind neue Bestwerte (mehr als an allen anderen Tagen)?
export const newRecords = (weights, k = today()) => Object.entries(weights).filter(([name, v]) => { const old = exerciseHistory(name).filter(p => p.date !== k); return old.length && v > Math.max(...old.map(p => p.v)); }).map(([name]) => name);

export function finishSession(w, weights = {}, k = today()) {
  const f = F();
  f.sessions = f.sessions.filter(s => s.date !== k);
  f.sessions.push({ id: uid(), date: k, workoutId: w?.id || null, name: w?.name || 'Training', weights, at: Date.now() });
  f.sessions.sort((a, b) => a.date.localeCompare(b.date));
  save();
}

// Angefangenes Training: getippte Gewichte bleiben, auch wenn man zwischendurch woanders hinwechselt oder die App neu startet
const DRAFT = 'hub.training';
export function draft(k = today()) {
  try { const d = JSON.parse(localStorage.getItem(DRAFT)); return d?.date === k && workoutById(d.id) ? d : null; } catch { return null; }
}
export function saveDraft(id, w = {}, k = today()) { try { localStorage.setItem(DRAFT, JSON.stringify({ date: k, id, w })); } catch { /* Speicher voll */ } }
export function clearDraft() { localStorage.removeItem(DRAFT); }

export function undoSession(k = today()) { const f = F(); f.sessions = f.sessions.filter(s => s.date !== k); save(); }

export function weekSessions(ref = new Date()) {
  const d = new Date(ref); const mon = addDays(d, -((d.getDay() + 6) % 7));
  const keys = [...Array(7)].map((_, i) => dkey(addDays(mon, i)));
  return keys.map(k => ({ k, s: sessionOn(k) }));
}

// Wochen in Folge mit mindestens einem Training
export function weekStreak() {
  let n = 0;
  for (let w = 0; w < 104; w++) {
    const has = weekSessions(addDays(new Date(), -7 * w)).some(x => x.s);
    if (has) n++; else if (w > 0) break; // diese Woche darf noch leer sein
  }
  return n;
}

export const latestBody = () => bodySorted().at(-1) || null;
// Letztes Gewicht, auch wenn danach nur Maße eingetragen wurden
export const latestWeight = () => bodySorted().filter(b => b.weight != null).at(-1) || null;
export const bodySorted = () => [...F().body].sort((a, b) => a.date.localeCompare(b.date));
export function addBody(entry) {
  const f = F();
  f.body = f.body.filter(b => b.date !== entry.date);
  f.body.push(entry);
  save();
}

// Wert vor etwa n Tagen (nächster Eintrag davor)
export function bodyAgo(field, days) {
  const cut = dkey(addDays(new Date(), -days));
  const list = bodySorted().filter(b => b[field] != null);
  return [...list].reverse().find(b => b.date <= cut) || list[0] || null;
}

export const parseExercises = text => text.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const m = l.match(/^(.*?)\s+(\d+)\s*[x×]\s*(.+)$/i);
  return m ? { name: m[1].trim(), sets: Number(m[2]), reps: m[3].trim() } : { name: l, sets: 3, reps: '10' };
});
export const exercisesText = ex => ex.map(x => `${x.name} ${x.sets}x${x.reps}`).join('\n');
