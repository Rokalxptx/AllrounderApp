// Einfacher lokaler Speicher (localStorage). Alle Daten bleiben auf dem Gerät.
const KEY = 'hub.v1';

const defaults = () => ({
  version: 1,
  events: [],        // {id, title, date, endDate, time, endTime, allDay, place, repeat, until, skip:['YYYY-MM-DD'], remind, color, note}
  todos: [],         // {id, title, done, due, priority, category, subtasks:[{id,title,done}], repeat, createdAt, doneAt}
  shopping: [],      // {id, name, qty, unit, category, done}
  meals: { plans: {}, favorites: [], servings: 1, goalProtein: 140, goalKcal: 2400, custom: [], eaten: {}, extra: {} },
  stocks: { watchlist: ['AAPL', 'MSFT', 'NVDA', 'SAP'], quotes: {}, news: [], lastUpdate: null, apiKey: '', holdings: {} },
  mail: { clientId: '', rules: { vip: [], keywords: ['Rechnung', 'Termin', 'dringend', 'Frist', 'Bestellung'], ignore: ['newsletter', 'noreply@marketing'] }, messages: [], lastUpdate: null },
  notes: [],         // {id, title, body, pinned, updatedAt}
  habits: [],        // {id, name, icon, perWeek: 1–7, log: {'YYYY-MM-DD': true}}
  water: { goal: 8, log: {} },
  fitness: { workouts: [], plan: {}, sessions: [], body: [], goalWeight: null },
  money: { budget: null, expenses: [], subs: [] }, // expenses: {id, amount, note, cat, date}; subs: {id, name, amount, cycle, start, end, paused, note}
  birthdays: [],     // {id, name, day, month, year, note}
  goals: [],         // {id, title, year, kind, target, unit, progress, done, doneAt, log}
  study: { links: [{ id: 'arena', name: 'Klausur-Arena TWIE25B', url: 'https://claude.ai/artifact/81oacFeMRwJjh7Ja6o8Wv4' }], subjects: [], log: {} }, // subjects: {id, name, examDate, examTime, room, ects, grade}
  media: { seen: {}, list: [], hidden: [], kind: 'a', tab: 'for' }, // seen: {'a123': {r: 1–10, st: done|watching|dropped, d}}
  pantry: [],        // {id, name, qty, min, unit, category, expiry}
  flags: { best: {}, st: {}, wrong: [], opt: {} },
  quiz: { best: {}, seen: {}, wrong: [], wr: {}, opt: {} }, // Allgemeinwissen-Quiz // Flaggen-Quiz: Bestwerte, Statistik je Land [richtig, falsch], Fehlerliste
  settings: { mode: 'auto', seasonal: true, seasonOverride: 'auto', city: '', lat: null, lon: null, name: 'Robin', notifications: false },
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return deepMerge(defaults(), JSON.parse(raw));
  } catch (e) {
    console.warn('Speicher konnte nicht gelesen werden', e);
    try { localStorage.setItem(KEY + '.defekt', localStorage.getItem(KEY)); } catch { /* */ }
    return defaults();
  }
}

function deepMerge(base, over) {
  if (Array.isArray(base) || Array.isArray(over)) return over ?? base;
  if (typeof base !== 'object' || base === null) return over ?? base;
  const out = { ...base };
  for (const k of Object.keys(over || {})) {
    out[k] = (k in base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k]))
      ? deepMerge(base[k], over[k]) : over[k];
  }
  return out;
}

export const state = load();
const listeners = new Set();
let saveTimer = null;

// Kurse aller ~300 Werte kommen bei jedem Start frisch aus markets.json. Gespeichert werden die
// Verlaufsdaten (Mini-Charts, Tag, Woche) nur für eigene Werte, das macht das Speichern ~5× schneller.
const HEAVY = ['spark', 'sparkY', 'day', 'week'];
function slimState() {
  const st = state.stocks; if (!st?.quotes) return state;
  const keep = new Set([...(st.watchlist || []), ...Object.keys(st.holdings || {}), '^GDAXI', 'SPY', 'QQQ', 'BTC-USD', 'EURUSD=X']);
  const quotes = {};
  for (const [sym, q] of Object.entries(st.quotes)) {
    if (keep.has(sym) || !q || typeof q !== 'object') { quotes[sym] = q; continue; }
    const o = {}; for (const k in q) if (!HEAVY.includes(k)) o[k] = q[k]; quotes[sym] = o;
  }
  return { ...state, stocks: { ...st, quotes } };
}
// Schreiben, wenn der Browser gerade Luft hat (sonst ruckelt es bei schnellem Tippen), spätestens beim Verlassen der App
let dirty = false;
function writeNow() {
  clearTimeout(saveTimer); saveTimer = null;
  if (!dirty) return; dirty = false;
  try { localStorage.setItem(KEY, JSON.stringify(slimState())); }
  catch (e) {
    console.warn('Speichern fehlgeschlagen', e);
    // Meist ist der Speicher voll: zwischengespeicherte Kurse/News sind entbehrlich, dann nochmal versuchen
    try {
      const slim = { ...state, stocks: { ...state.stocks, news: [] }, mail: { ...state.mail, messages: (state.mail?.messages || []).slice(0, 30) } };
      localStorage.setItem(KEY, JSON.stringify(slim));
    } catch (e2) { if (typeof dispatchEvent === 'function') dispatchEvent(new CustomEvent('hub:savefail')); }
  }
}
const idle = typeof requestIdleCallback === 'function' ? fn => requestIdleCallback(fn, { timeout: 200 }) : fn => fn();
export function save({ touch = true } = {}) {
  if (touch) state._updated = Date.now();
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => idle(writeNow), 100);
  listeners.forEach(fn => fn({ touch }));
}
export const flushSave = writeNow;
if (typeof addEventListener === 'function') {
  addEventListener('pagehide', writeNow);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') writeNow(); });
}

export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function exportData() {
  return JSON.stringify(state, null, 2);
}

// Neuen Stand übernehmen, ohne Objekte auszutauschen: Ein offenes Fenster hält noch den alten Termin
// oder die alte Aufgabe fest und würde sonst ins Leere speichern.
function patchInto(cur, next) {
  if (Array.isArray(cur)) {
    const old = new Map(cur.filter(x => x && typeof x === 'object' && x.id != null).map(x => [x.id, x]));
    const list = next.map(x => { const o = x && typeof x === 'object' && x.id != null ? old.get(x.id) : null; return o ? patchInto(o, x) : x; });
    cur.length = 0; for (const x of list) cur.push(x);
    return cur;
  }
  for (const k of Object.keys(cur)) if (!(k in next)) delete cur[k];
  for (const [k, v] of Object.entries(next)) {
    const c = cur[k];
    cur[k] = c && v && c !== v && typeof c === 'object' && typeof v === 'object' && Array.isArray(c) === Array.isArray(v) ? patchInto(c, v) : v;
  }
  return cur;
}

export function importData(json) {
  const data = JSON.parse(json);
  if (typeof data !== 'object' || !data || Array.isArray(data)) throw new Error('Ungültige Datei');
  // Muss nach einem Backup dieser App aussehen
  if (!['todos', 'events', 'settings', 'notes', 'shopping', 'stocks'].some(k => k in data)) throw new Error('Das ist kein Backup dieser App');
  patchInto(state, deepMerge(defaults(), data));
  save();
}

export function resetAll() {
  patchInto(state, defaults());
  save();
}

// Ersetzt den kompletten Zustand (z. B. nach Sync oder Rückgängig)
export function replaceState(data, opts = { touch: false }) {
  patchInto(state, deepMerge(defaults(), data));
  save(opts);
}

// App in zwei Fenstern offen: Änderungen aus dem anderen übernehmen, sonst überschreibt das ältere Fenster das neuere
let onOther = null;
export const onOtherWindow = fn => { onOther = fn; };
if (typeof addEventListener === 'function') addEventListener('storage', e => {
  if (e.key !== KEY || !e.newValue || dirty) return;
  try {
    const data = JSON.parse(e.newValue), quotes = state.stocks.quotes;
    patchInto(state, deepMerge(defaults(), { ...data, stocks: { ...data.stocks, quotes: { ...data.stocks?.quotes, ...quotes } } }));
    onOther?.();
  } catch { /* unvollständig gespeichert: beim nächsten Mal */ }
});
