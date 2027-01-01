// Jahresrückblick: rechnet aus den gespeicherten Einträgen eines Jahres zusammen, was sich zu erzählen lohnt
import { state } from '../store.js';
import { dkey, addDays, parseKey } from '../util.js';
import { monthSummary, CATS } from './money.js';

const sum = a => a.reduce((x, y) => x + y, 0);
const years = () => {
  const y = new Set(), add = k => { const n = Number(String(k).slice(0, 4)); if (n > 2000 && n <= new Date().getFullYear()) y.add(n); };
  for (const t of state.todos) if (t.done && t.doneAt) y.add(new Date(t.doneAt).getFullYear());
  Object.keys(state.journal?.e || {}).forEach(add);
  state.money.expenses.forEach(x => add(x.date));
  (state.fitness?.sessions || []).forEach(x => add(x.date));
  state.habits.forEach(h => Object.keys(h.log || {}).forEach(add));
  return y;
};
// Jahre, zu denen es etwas zu erzählen gibt (das laufende ist immer dabei)
export const reviewYears = () => [...new Set([...years(), new Date().getFullYear()])].filter(y => y <= new Date().getFullYear()).sort();

// Index des größten Werts. Null, wenn es erst einen Monat gibt: dann ist „die meisten im …“ keine Aussage
const topOf = a => (a.filter(v => v > 0).length > 1 ? a.indexOf(Math.max(...a)) : null);

export function yearStats(year) {
  const inYear = k => String(k).startsWith(`${year}-`), month = k => Number(k.slice(5, 7)) - 1;
  const perMonth = list => { const m = Array(12).fill(0); for (const k of list) m[month(k)]++; return m; };

  const todos = perMonth(state.todos.filter(t => t.done && t.doneAt).map(t => dkey(new Date(t.doneAt))).filter(inYear));
  const trainings = perMonth((state.fitness?.sessions || []).map(x => x.date).filter(inYear));

  // Ausgaben mit Abos, nur bis heute
  const now = new Date(), months = year === now.getFullYear() ? now.getMonth() + 1 : 12;
  const ms = Array.from({ length: months }, (_, i) => monthSummary(`${year}-${String(i + 1).padStart(2, '0')}`));
  const spend = Array.from({ length: 12 }, (_, i) => ms[i]?.total || 0), cats = {};
  for (const m of ms) for (const [k, v] of Object.entries(m.byCat)) { const c = CATS[k] ? k : 'other'; cats[c] = (cats[c] || 0) + v; }
  const topCat = Object.entries(cats).sort((a, b) => b[1] - a[1])[0] || null;
  const used = spend.filter(v => v > 0).length;

  // Tagebuch: Stimmung im Schnitt, bester Monat (ab 3 Einträgen), längste Serie, häufigstes Stichwort
  const entries = Object.entries(state.journal?.e || {}).filter(([k, e]) => inYear(k) && e).sort((a, b) => a[0].localeCompare(b[0]));
  const moods = entries.filter(([, e]) => e.m), mm = Array.from({ length: 12 }, () => []), tags = {};
  for (const [k, e] of moods) mm[month(k)].push(e.m);
  for (const [, e] of entries) for (const t of e.t || []) tags[t] = (tags[t] || 0) + 1;
  const best = mm.map((a, i) => [i, a.length >= 3 ? sum(a) / a.length : 0]).sort((a, b) => b[1] - a[1])[0];
  let run = 0, streak = 0, last = '';
  for (const [k] of entries) { run = last && dkey(addDays(parseKey(last), 1)) === k ? run + 1 : 1; streak = Math.max(streak, run); last = k; }
  const topTag = Object.entries(tags).sort((a, b) => b[1] - a[1])[0] || null;

  const habits = state.habits.map(h => ({ name: h.name, n: Object.entries(h.log || {}).filter(([k, v]) => v && inYear(k)).length })).filter(h => h.n).sort((a, b) => b.n - a.n);
  const goals = state.goals.filter(g => g.year === year);
  const logSum = (log, f = v => v) => sum(Object.entries(log || {}).filter(([k]) => inYear(k)).map(([, v]) => Number(f(v)) || 0));
  const weights = (state.fitness?.body || []).filter(b => b.weight != null && inYear(b.date)).sort((a, b) => a.date.localeCompare(b.date));
  const seen = Object.values(state.media?.seen || {}).filter(x => x?.d && inYear(x.d) && x.st !== 'dropped');

  return {
    year,
    todos: { n: sum(todos), months: todos, top: topOf(todos) },
    trainings: { n: sum(trainings), months: trainings, top: topOf(trainings) },
    money: { n: sum(spend), months: spend, top: topOf(spend), avg: used ? sum(spend) / used : 0, topCat: topCat && { key: topCat[0], name: CATS[topCat[0]][0], sum: topCat[1] } },
    journal: { n: entries.length, mood: moods.length ? sum(moods.map(([, e]) => e.m)) / moods.length : null, best: mm.filter(a => a.length >= 3).length > 1 ? best[0] : null, streak, topTag: topTag && { name: topTag[0], n: topTag[1] } },
    habits: { n: sum(habits.map(h => h.n)), best: habits[0] || null },
    goals: { n: goals.length, done: goals.filter(g => g.done).map(g => g.title) },
    water: Math.round(logSum(state.water?.log) / 4),
    study: logSum(state.study?.log, v => sum(Object.values(v || {}).map(Number))),
    focus: logSum(state.focus?.sessions),
    weight: weights.length > 1 ? { from: weights[0].weight, to: weights.at(-1).weight } : null,
    media: seen.length,
  };
}
