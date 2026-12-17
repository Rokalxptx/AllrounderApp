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
  food: ['rewe', 'edeka', 'aldi', 'lidl', 'netto', 'penny', 'kaufland', 'supermarkt', 'einkauf', 'lebensmittel', 'bäcker', 'baecker', 'markt', 'obst', 'gemüse', 'dm ', 'rossmann'],
  eat: ['döner', 'doener', 'pizza', 'burger', 'restaurant', 'essen', 'mensa', 'kantine', 'café', 'cafe', 'kaffee', 'lieferando', 'imbiss', 'sushi', 'mcdonald', 'bar', 'kneipe', 'eis'],
  transport: ['tanken', 'benzin', 'diesel', 'sprit', 'bahn', 'db ', 'ticket', 'bus', 'taxi', 'uber', 'parken', 'auto', 'werkstatt', 'deutschlandticket', 'flug'],
  fun: ['kino', 'konzert', 'spiel', 'game', 'steam', 'playstation', 'buch', 'museum', 'party', 'urlaub', 'hotel', 'festival', 'freizeit'],
  shop: ['amazon', 'zalando', 'kleidung', 'schuhe', 'shirt', 'hose', 'jacke', 'zara', 'h&m', 'elektronik', 'mediamarkt', 'saturn', 'ikea'],
  home: ['miete', 'strom', 'gas', 'heizung', 'internet', 'wlan', 'möbel', 'nebenkosten', 'versicherung', 'rundfunk', 'gez'],
  health: ['apotheke', 'arzt', 'medikament', 'gym', 'fitness', 'studio', 'protein', 'sport', 'physio', 'zahnarzt', 'brille'],
  gift: ['geschenk', 'geburtstag', 'weihnachten', 'blumen'],
  subs: ['netflix', 'spotify', 'disney', 'prime', 'abo', 'handy', 'vertrag', 'icloud', 'youtube', 'dazn', 'sky'],
};

export function guessCat(text) {
  const s = ` ${String(text).toLowerCase()} `;
  for (const [k, words] of Object.entries(KEYWORDS)) if (words.some(w => s.includes(w))) return k;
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
  const m = s.match(/(\d{1,6}(?:[.,]\d{1,2})?)\s*(?:€|eur(?:o)?\b)?/i);
  if (!m) return null;
  const amount = Math.round(Number(m[1].replace(',', '.')) * 100) / 100;
  if (!(amount > 0)) return null;
  const note = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).replace(/€/g, '').replace(/\s+/g, ' ').trim();
  return { amount, note, cat: cat || guessCat(note) };
}

export const eur = (n, d = 2) => `${fmtNum(n, d)} €`;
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
  if (!sub.start || sub.paused) return [];
  const end = `${ym}-${pad(daysIn(ym))}`, from = `${ym}-01`;
  const out = [];
  for (let i = 0; i < 2000; i++) {
    const k = step(sub.start, sub.cycle, i);
    if (k > end) break;
    if (sub.end && k > sub.end) break;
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
  const active = M().subs.filter(s => !s.paused);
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
