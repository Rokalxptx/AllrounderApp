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
  if (diff < 0) return `vor ${-diff} Tagen`;
  if (diff < 7) return DOW_LONG[(parseKey(k).getDay() + 6) % 7];
  return fmtDate(k);
}

export function timeAgo(ts) {
  if (!ts) return 'nie';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return df({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}

// Prüft, ob ein (ggf. wiederkehrender) Eintrag an einem Tag stattfindet
export function occursOn(item, k, field = 'date') {
  const start = item[field];
  if (!start) return false;
  if (start === k) return true;
  if (!item.repeat || item.repeat === 'none' || k < start) return false;
  if (item.until && k > item.until) return false;
  const a = parseKey(start), b = parseKey(k);
  switch (item.repeat) {
    case 'daily': return true;
    case 'weekdays': { const wd = b.getDay(); return wd > 0 && wd < 6; }
    case 'weekly': return a.getDay() === b.getDay();
    case 'biweekly': return a.getDay() === b.getDay() && Math.round((b - a) / 864e5) % 14 === 0;
    case 'monthly': return a.getDate() === b.getDate();
    case 'yearly': return a.getDate() === b.getDate() && a.getMonth() === b.getMonth();
    default: return false;
  }
}

export const REPEAT_LABELS = { none: 'Nie', daily: 'Täglich', weekdays: 'Werktags', weekly: 'Wöchentlich', biweekly: 'Alle 2 Wochen', monthly: 'Monatlich', yearly: 'Jährlich' };

// Nächstes Fälligkeitsdatum für wiederkehrende Aufgaben
export function nextDate(k, repeat) {
  const d = parseKey(k);
  switch (repeat) {
    case 'daily': return dkey(addDays(d, 1));
    case 'weekdays': { let x = addDays(d, 1); while (x.getDay() === 0 || x.getDay() === 6) x = addDays(x, 1); return dkey(x); }
    case 'weekly': return dkey(addDays(d, 7));
    case 'biweekly': return dkey(addDays(d, 14));
    case 'monthly': { const x = new Date(d); x.setMonth(x.getMonth() + 1); return dkey(x); }
    case 'yearly': { const x = new Date(d); x.setFullYear(x.getFullYear() + 1); return dkey(x); }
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
  let d = parseKey(fromKey < item.date ? item.date : fromKey);
  for (let i = 0; i < maxDays; i++, d = addDays(d, 1)) { const k = dkey(d); if (occursOn(item, k)) return k; }
  return null;
}

export const daysUntil = k => Math.round((parseKey(k) - parseKey(today())) / 864e5);
