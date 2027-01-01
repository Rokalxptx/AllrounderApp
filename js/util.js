// Hilfsfunktionen: Datum, Escaping, DOM

export const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pad = n => String(n).padStart(2, '0');
export const dkey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const today = () => dkey();
export const startOfWeek = d => { const x = new Date(d); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); x.setHours(0, 0, 0, 0); return x; };

export const DOW = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const DOW_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const DF = new Map();
const df = opts => { const key = JSON.stringify(opts); return DF.get(key) || (DF.set(key, new Intl.DateTimeFormat('de-DE', opts)), DF.get(key)); };
export const fmtDate = (k, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => df(opts).format(parseKey(k));

export function relDay(k) {
  const diff = Math.round((parseKey(k) - parseKey(today())) / 864e5);
  if (diff === 0) return 'Heute';
  if (diff === 1) return 'Morgen';
  if (diff === -1) return 'Gestern';
  if (diff < 0) return diff > -14 ? `vor ${-diff} Tagen` : fmtDate(k, { day: 'numeric', month: 'short', ...(k.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
  if (diff < 7) return DOW_LONG[(parseKey(k).getDay() + 6) % 7];
  return k.slice(0, 4) === today().slice(0, 4) || diff < 200 ? fmtDate(k) : fmtDate(k, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(ts) {
  if (!ts) return 'nie';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return df({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}

const lastDay = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const dayDiff = (a, b) => Math.round((b - a) / 864e5); // Tage zwischen zwei Mitternächten (Zeitumstellung gerundet)

// Beginnt ein (ggf. wiederkehrender) Eintrag an diesem Tag? Der 31. rückt in kurzen Monaten auf den letzten Tag.
function startsOn(item, k, field = 'date') {
  const start = item[field];
  if (!start || k < start || item.skip?.includes(k)) return false;
  if (start === k) return true;
  if (!item.repeat || item.repeat === 'none') return false;
  if (item.until && k > item.until) return false;
  const a = parseKey(start), b = parseKey(k);
  const sameDom = b.getDate() === Math.min(a.getDate(), lastDay(b));
  switch (item.repeat) {
    case 'daily': return true;
    case 'weekdays': { const wd = b.getDay(); return wd > 0 && wd < 6; }
    case 'weekly': return a.getDay() === b.getDay();
    case 'biweekly': return dayDiff(a, b) % 14 === 0;
    case 'monthly': return sameDom;
    case 'yearly': return sameDom && a.getMonth() === b.getMonth();
    default: return false;
  }
}
// Wie viele Tage ein Termin über den ersten hinausgeht (0 = eintägig)
export const spanOf = item => item.endDate && item.date && item.endDate > item.date ? Math.min(366, dayDiff(parseKey(item.date), parseKey(item.endDate))) : 0;
// Erster Tag des Termins, der an Tag k läuft, sonst null
export function occurrenceStart(item, k, field = 'date') {
  const span = field === 'date' ? spanOf(item) : 0;
  if (!span) return startsOn(item, k, field) ? k : null;
  if (!item.repeat || item.repeat === 'none') return k >= item.date && k <= item.endDate ? item.date : null;
  for (let i = 0, d = parseKey(k); i <= span; i++, d = addDays(d, -1)) { const s = dkey(d); if (startsOn(item, s)) return s; }
  return null;
}
// Prüft, ob ein (ggf. wiederkehrender oder mehrtägiger) Eintrag an einem Tag stattfindet
export const occursOn = (item, k, field = 'date') => occurrenceStart(item, k, field) !== null;

export const REPEAT_LABELS = { none: 'Nie', daily: 'Täglich', weekdays: 'Werktags', weekly: 'Wöchentlich', biweekly: 'Alle 2 Wochen', monthly: 'Monatlich', yearly: 'Jährlich' };

// Nächstes Fälligkeitsdatum für wiederkehrende Aufgaben. day: ursprünglicher Tag im Monat (31. → 28. → wieder 31.)
export function nextDate(k, repeat, day = parseKey(k).getDate()) {
  const d = parseKey(k);
  const months = n => { const x = new Date(d.getFullYear(), d.getMonth() + n, 1); x.setDate(Math.min(day, lastDay(x))); return dkey(x); };
  switch (repeat) {
    case 'daily': return dkey(addDays(d, 1));
    case 'weekdays': { let x = addDays(d, 1); while (x.getDay() === 0 || x.getDay() === 6) x = addDays(x, 1); return dkey(x); }
    case 'weekly': return dkey(addDays(d, 7));
    case 'biweekly': return dkey(addDays(d, 14));
    case 'monthly': return months(1);
    case 'yearly': return months(12);
    default: return null;
  }
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Event-Delegation: on(root, 'click', '[data-act]', fn)
export function on(root, type, sel, fn) {
  root.addEventListener(type, e => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(e, t);
  });
}

export function debounce(fn, ms = 250) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Zahlenformate einmal anlegen und wiederverwenden (toLocaleString legt sonst bei jedem Aufruf ein neues an – das bremst große Listen)
const NF = new Map();
const nf = d => NF.get(d) || (NF.set(d, new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })), NF.get(d));
export const fmtNum = (n, d = 2) => n == null || isNaN(n) ? '–' : nf(d).format(Number(n));

// Nächstes Datum (ab fromKey, inklusive), an dem ein Eintrag stattfindet
export function nextOccurrence(item, fromKey = today(), maxDays = 400) {
  if (!item.repeat || item.repeat === 'none') return item.date >= fromKey ? item.date : null;
  if (item.until && item.until < fromKey) return null;
  let d = parseKey(fromKey < item.date ? item.date : fromKey);
  for (let i = 0; i < maxDays; i++, d = addDays(d, 1)) { const k = dkey(d); if (startsOn(item, k)) return k; }
  return null;
}

export const daysUntil = k => Math.round((parseKey(k) - parseKey(today())) / 864e5);
