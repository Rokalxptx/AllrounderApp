// Ausgaben, Monatsbudget und Abos. Alles bleibt lokal auf dem Gerät.
import { state, save, uid } from '../store.js';
import { dkey, parseKey, today, fmtNum, pad } from '../util.js';

export const M = () => state.money;

export const CATS = {
  food: ['Lebensmittel', 'cart', 'green'],
  eat: ['Essen gehen', 'utensils', 'amber'],
  transport: ['Mobilität', 'car', 'blue'],
  fun: ['Freizeit', 'star', 'violet'],
  shop: ['Shopping', 'bag', 'pink'],
  home: ['Wohnen', 'home', 'gray'],
  health: ['Gesundheit & Sport', 'heart', 'red'],
  gift: ['Geschenke', 'gift', 'pink'],
  subs: ['Abos & Verträge', 'repeat', 'violet'],
  other: ['Sonstiges', 'box', 'gray'],
};

const KEYWORDS = {
  food: ['rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland', 'supermarkt', 'einkauf', 'lebensmittel', 'bäcker', 'baecker', 'markt', 'obst', 'gemüse', 'dm', 'rossmann'],
  eat: ['döner', 'doener', 'pizza', 'burger', 'restaurant', 'essen', 'mensa', 'kantine', 'café', 'cafe', 'kaffee', 'lieferando', 'imbiss', 'sushi', 'mcdonald', 'bar', 'kneipe', 'eis'],
  transport: ['tanken', 'benzin', 'diesel', 'sprit', 'bahn', 'db', 'ticket', 'bus', 'taxi', 'uber', 'parken', 'parkhaus', 'parkschein', 'auto', 'werkstatt', 'deutschlandticket', 'flug'],
  fun: ['kino', 'konzert', 'spiel', 'game', 'steam', 'playstation', 'buch', 'museum', 'party', 'urlaub', 'hotel', 'festival', 'freizeit', 'bücher', 'buchladen', 'weihnachtsmarkt', 'flohmarkt', 'jahrmarkt'],
  shop: ['amazon', 'zalando', 'kleidung', 'schuhe', 'shirt', 'hose', 'jacke', 'zara', 'h&m', 'elektronik', 'mediamarkt', 'saturn', 'ikea', 'baumarkt', 'handyhülle', 'ladekabel'],
  home: ['miete', 'strom', 'gas', 'heizung', 'internet', 'wlan', 'möbel', 'nebenkosten', 'versicherung', 'rundfunk', 'gez'],
  health: ['apotheke', 'arzt', 'medikament', 'gym', 'fitness', 'studio', 'protein', 'sport', 'physio', 'zahnarzt', 'brille'],
  gift: ['geschenk', 'geburtstag', 'weihnachten', 'blumen'],
  subs: ['netflix', 'spotify', 'disney', 'prime', 'abo', 'handy', 'vertrag', 'icloud', 'youtube', 'dazn', 'sky'],
};

// Das erste Wort mit Treffer zählt („Rewe Geburtstag“). In zusammengesetzten Wörtern der hintere Teil, dann der längere („Geburtstagsessen“, „Mediamarkt“).
// Kurze Wörter nur als ganzes Wort („Eis“ steckt auch in „Reise“, „Bar“ in „Barcelona“)
export function guessCat(text) {
  for (const t of String(text).toLowerCase().split(/[^a-zäöüßé&]+/).filter(Boolean)) {
    let best = null;
    for (const [cat, words] of Object.entries(KEYWORDS)) for (const w of words) {
      const i = w.length > 4 ? t.lastIndexOf(w) : t === w ? 0 : -1;
      if (i >= 0 && (!best || i + w.length > best.end || i + w.length === best.end && w.length > best.len)) best = { cat, end: i + w.length, len: w.length };
    }
    if (best) return best.cat;
  }
  return 'other';
}

// "12,50 Döner", "Rewe 34,20 €", "5€ Kaffee #freizeit"
export function parseExpense(text) {
  let s = String(text || '').trim();
  let cat = null;
  const tag = s.match(/#([\wäöüß&]+)/i);
  if (tag) {
    const t = tag[1].toLowerCase();
    cat = Object.entries(CATS).find(([k, [l]]) => k === t || l.toLowerCase().startsWith(t))?.[0] || null;
    s = s.replace(tag[0], ' ');
  }
  // Die Zahl mit € zählt zuerst: „2 Döner 14 €“ sind 14 €. „1.234,50“ hat einen Tausenderpunkt.
  const N = '(\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d{1,6}(?:[.,]\\d{1,2})?)(?!\\d)';
  const m = s.match(new RegExp(`€\\s*${N}`, 'i')) || s.match(new RegExp(`${N}\\s*(?:€|eur(?:o)?\\b)`, 'i')) || s.match(/(\d{1,6}[.,]\d{2})(?!\d)/) || s.match(new RegExp(N, 'i'));
  if (!m) return null;
  const raw = /^\d{1,3}(\.\d{3})+(,|$)/.test(m[1]) ? m[1].replace(/\./g, '') : m[1];
  const amount = Math.round(Number(raw.replace(',', '.')) * 100) / 100;
  if (!(amount > 0)) return null;
  const note = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/€/g, '').replace(/\s+/g, ' ').trim();
  return { amount, note, cat: cat || guessCat(note) };
}

export const eur = (n, d = 2) => `${fmtNum(n, d)}\u00a0€`;
export const ymOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const ymLabel = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }); };
export const ymShift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return ymOf(new Date(y, m - 1 + n, 1)); };
const daysIn = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };

export function addExpense({ amount, note = '', cat = 'other', date = today() }) {
  const x = { id: uid(), amount, note, cat, date };
  M().expenses.push(x);
  save();
  return x;
}

export const monthExpenses = ym => M().expenses.filter(x => x.date.startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date));

// ---------- Abos ----------
export const CYCLES = { weekly: 'Wöchentlich', monthly: 'Monatlich', quarterly: 'Vierteljährlich', yearly: 'Jährlich' };
const PER_MONTH = { weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };
export const monthlyOf = s => s.amount * (PER_MONTH[s.cycle] || 1);

// Abbuchungstag n-mal weiterschieben (Monatsende wird sauber behandelt: 31. → 30./28.)
function step(start, cycle, n) {
  const d = parseKey(start);
  if (cycle === 'weekly') { d.setDate(d.getDate() + 7 * n); return dkey(d); }
  const months = cycle === 'yearly' ? 12 * n : cycle === 'quarterly' ? 3 * n : n;
  const day = d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + months, 1);
  t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  return dkey(t);
}

export function chargesIn(sub, ym) {
  if (!sub.start || sub.paused && !sub.pausedAt) return [];
  const end = `${ym}-${pad(daysIn(ym))}`, from = `${ym}-01`;
  const out = [];
  for (let i = 0; i < 2000; i++) {
    const k = step(sub.start, sub.cycle, i);
    if (k > end) break;
    if (sub.end && k > sub.end || sub.paused && k >= sub.pausedAt) break; // Abgebuchtes vor der Pause bleibt stehen
    if (k >= from) out.push(k);
  }
  return out;
}

export function nextCharge(sub, from = today()) {
  if (!sub.start || sub.paused) return null;
  for (let i = 0; i < 2000; i++) {
    const k = step(sub.start, sub.cycle, i);
    if (sub.end && k > sub.end) return null;
    if (k >= from) return k;
  }
  return null;
}

export function subsTotal() {
  const active = M().subs.filter(s => !s.paused && !(s.end && s.end < today())); // Beendetes kostet nichts mehr
  const month = active.reduce((a, s) => a + monthlyOf(s), 0);
  return { month, year: month * 12, count: active.length };
}

// Monatssumme: eigene Ausgaben + bereits abgebuchte Abos. Abos, die diesen Monat noch kommen, gelten als verplant.
export function monthSummary(ym = ymOf()) {
  const ex = monthExpenses(ym);
  const t = today();
  const subCharges = M().subs.flatMap(s => chargesIn(s, ym).map(date => ({ sub: s, date }))).sort((a, b) => a.date.localeCompare(b.date));
  const charged = subCharges.filter(c => c.date <= t);
  const pendingSubs = subCharges.filter(c => c.date > t).reduce((a, c) => a + c.sub.amount, 0);
  const byCat = {};
  for (const x of ex) byCat[x.cat] = (byCat[x.cat] || 0) + x.amount;
  const subSum = charged.reduce((a, c) => a + c.sub.amount, 0);
  if (subSum) byCat.subs = (byCat.subs || 0) + subSum;
  const total = Object.values(byCat).reduce((a, b) => a + b, 0);
  const budget = M().budget || null;
  const isNow = ym === ymOf();
  const dayNo = new Date().getDate(), dim = daysIn(ym);
  const left = budget ? budget - total - pendingSubs : null;
  const perDay = isNow && budget ? Math.max(0, left) / Math.max(1, dim - dayNo + 1) : null;
  return { ym, ex, subCharges, charged, byCat, total, budget, left, perDay, pendingSubs, isNow, dayNo, dim };
}

// Summen der letzten n Monate (ältester zuerst)
export const monthTotals = (n = 6, until = ymOf()) => [...Array(n)].map((_, i) => { const ym = ymShift(until, i - n + 1); return { ym, total: monthSummary(ym).total }; });

export function weekSpend(keys) {
  return keys.map(k => M().expenses.filter(x => x.date === k).reduce((a, x) => a + x.amount, 0));
}

// Häufige Ausgaben (letzte 90 Tage) für Ein-Tipp-Erfassung
export function frequentExpenses(limit = 6) {
  const since = dkey(new Date(Date.now() - 90 * 864e5));
  const m = new Map();
  for (const x of M().expenses) {
    if (!x.note || x.date < since) continue;
    const k = x.note.toLowerCase();
    const e = m.get(k) || { n: 0, last: '' };
    e.n++;
    if (x.date >= e.last) Object.assign(e, { last: x.date, note: x.note, amount: x.amount, cat: x.cat });
    m.set(k, e);
  }
  return [...m.values()].filter(e => e.n >= 2).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).slice(0, limit);
}
