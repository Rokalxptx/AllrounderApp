// Aktienkurse & News über Finnhub (kostenloser API-Schlüssel nötig: finnhub.io)
import { state, save } from '../store.js';
import { dkey, addDays } from '../util.js';

export const REFRESH_MS = 2 * 60 * 60 * 1000; // alle 2 Stunden = 12× pro Tag
const BASE = 'https://finnhub.io/api/v1';

async function get(path, params) {
  const key = state.stocks.apiKey;
  const qs = new URLSearchParams({ ...params, token: key });
  const r = await fetch(`${BASE}${path}?${qs}`);
  if (r.status === 401 || r.status === 403) throw new Error('API-Schlüssel ungültig');
  if (r.status === 429) throw new Error('Zu viele Anfragen, bitte später erneut');
  if (!r.ok) throw new Error(`Fehler ${r.status}`);
  return r.json();
}

// Kurse & News aus data/markets.json (wird auf GitHub alle 30 Min. automatisch aktualisiert, kein Schlüssel nötig)
let alertHook = null;
export const setAlertHook = fn => { alertHook = fn; };
let planHook = null;
export const setPlanHook = fn => { planHook = fn; };
export const INDICES = ['^GDAXI', 'SPY', 'QQQ', 'BTC-USD'];
let feed = null;
export const feedInfo = () => feed;
export async function loadFeed() {
  const r = await fetch(`data/markets.json?t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('Marktdaten nicht erreichbar');
  feed = await r.json();
  const s = state.stocks;
  for (const [sym, q] of Object.entries(feed.quotes || {})) {
    const cur = s.quotes[sym];
    if (!cur || !s.apiKey || (q.t || 0) > (cur.t || 0)) s.quotes[sym] = q;
  }
  syncGiants();
  freezeEur();
  runPlans().then(n => { if (n) planHook?.(n); });
  if (!s.apiKey || !s.news?.length) s.news = feed.news || [];
  if (!s.apiKey) s.lastUpdate = feed.updated;
  s.feedUpdated = feed.updated;
  save({ touch: false });
  alertHook?.();
  return feed;
}

// ---------- Billionen-Club: alle Firmen ab 1 Billion Dollar Börsenwert automatisch in der Watchlist ----------
// ---------- Quartalszahlen-Termine (data/earnings.json, alle 12 Std. vom Datenskript) ----------
let earn = null, earnAt = 0, earnP = null;
export const earningsNow = () => earn?.items || {};
export function loadEarnings() {
  if (earnP) return earnP;
  if (earn && Date.now() - earnAt < 30 * 60e3) return Promise.resolve(earn);
  earnP = fetch(`data/earnings.json?t=${Math.floor(Date.now() / 1800e3)}`).then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(d => { if (d) earn = d; earnAt = Date.now(); earnP = null; return earn; });
  return earnP;
}
// Deine Werte (Watchlist und Depot) mit Terminen ab heute, nach Datum sortiert
export function myEarnings(days = 21) {
  const s = state.stocks, mine = new Set([...(s.watchlist || []), ...Object.keys(s.holdings || {})]), E = earningsNow();
  const lk = d => d.toLocaleDateString('sv-SE'); // JJJJ-MM-TT in Ortszeit
  const from = lk(new Date()), to = lk(new Date(Date.now() + days * 864e5));
  return [...mine].filter(sym => E[sym] && E[sym].date >= from && E[sym].date <= to).map(sym => ({ sym, ...E[sym] })).sort((a, b) => a.date.localeCompare(b.date) || (a.time === 'pre' ? -1 : 1));
}
export const earnTimeTxt = t => (t === 'pre' ? 'vor Börsenöffnung' : t === 'after' ? 'nach Börsenschluss' : '');

// Beträge im Depot ausblenden (zum Zeigen): nur noch Prozente sichtbar
export const privacyOn = () => !!state.stocks.privacy;
export const amt = html => (privacyOn() ? '<span class="masked" aria-label="ausgeblendet">•••••</span>' : html);

export const TRILLION = 1e12;
export const giants = () => Object.entries(state.stocks.quotes || {}).filter(([, q]) => q?.marketCap >= TRILLION).sort((a, b) => b[1].marketCap - a[1].marketCap).map(([sym]) => sym);
export function syncGiants() {
  const s = state.stocks;
  if (s.autoGiants === false) return [];
  const off = new Set(s.giantsOff || []), added = [];
  for (const sym of giants()) if (!s.watchlist.includes(sym) && !off.has(sym)) { s.watchlist.push(sym); added.push(sym); }
  return added;
}
const CAP_F = [];
export function fmtCap(v) {
  if (!(v > 0)) return '';
  const f = (x, d) => (CAP_F[d] ||= new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d })).format(x);
  return v >= 1e12 ? `${f(v / 1e12, 2)} Bio. $` : v >= 1e9 ? `${f(v / 1e9, v >= 1e11 ? 0 : 1)} Mrd. $` : `${f(v / 1e6, 0)} Mio. $`;
}

let running = null;
export async function refreshStocks() {
  if (!state.stocks.apiKey) { await loadFeed(); return; }
  if (running) return running;
  running = (async () => {
    const s = state.stocks;
    const quotes = {};
    await Promise.all(s.watchlist.filter(isFinnhubSymbol).map(async sym => {
      try {
        const q = await get('/quote', { symbol: sym });
        if (q && q.c) quotes[sym] = { ...(s.quotes[sym] || {}), price: q.c, change: q.d, pct: q.dp, high: q.h, low: q.l, prev: q.pc, t: q.t * 1000 };
      } catch (e) { if (/Schlüssel/.test(e.message)) throw e; }
    }));
    const from = dkey(addDays(new Date(), -3)), to = dkey();
    const lists = await Promise.all([
      get('/news', { category: 'general' }).catch(() => []),
      ...s.watchlist.filter(isFinnhubSymbol).slice(0, 8).map(sym => get('/company-news', { symbol: sym, from, to })
        .then(arr => (arr || []).slice(0, 6).map(n => ({ ...n, sym }))).catch(() => [])),
    ]);
    const seen = new Set();
    const news = lists.flat().filter(n => n && n.headline && !seen.has(n.url) && seen.add(n.url))
      .map(n => ({ id: n.id || n.url, headline: n.headline, summary: n.summary, url: n.url, image: n.image, source: n.source, datetime: n.datetime * 1000, sym: n.sym || null }))
      .sort((a, b) => b.datetime - a.datetime).slice(0, 60);
    s.quotes = { ...s.quotes, ...quotes };
    if (news.length) s.news = news;
    s.lastUpdate = Date.now();
    save();
  })().finally(() => { running = null; });
  return running;
}

export function startStockScheduler(onUpdate) {
  let lastFeed = 0;
  const tick = async () => {
    const s = state.stocks;
    if (Date.now() - lastFeed > 20 * 60 * 1000) {
      try { await Promise.all([loadFeed(), loadEarnings()]); lastFeed = Date.now(); onUpdate?.(); } catch (e) { console.warn('Marktdaten nicht geladen', e); }
    }
    if (!s.apiKey) return;
    if (s.lastUpdate && Date.now() - s.lastUpdate < REFRESH_MS) return;
    try { await refreshStocks(); onUpdate?.(); } catch (e) { console.warn('Aktien-Update fehlgeschlagen', e); }
  };
  tick();
  setInterval(tick, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

export function nextUpdateIn() {
  const s = state.stocks;
  if (!s.lastUpdate) return 0;
  return Math.max(0, s.lastUpdate + REFRESH_MS - Date.now());
}

// Finnhub kennt BTC nicht als Aktie: diese Symbole nicht dort abfragen
export const isFinnhubSymbol = sym => !/[-^]/.test(sym);

// ---------- Hilfen: Währung, Universum, Alarme ----------
let universe = null, uniPromise = null;
export const universeNow = () => universe || [];
export function getUniverse() {
  if (universe) return Promise.resolve(universe);
  return uniPromise ||= fetch('data/universe.json').then(r => r.json())
    .then(a => (universe = a.map(([sym, name, kind, sector]) => ({ sym, name, kind, sector: sector || '' }))))
    .catch(() => { uniPromise = null; return []; });
}
// Beliebte Werte für Vorschläge und die leere Watchlist
export const POPULAR = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'SAP.DE', 'RHM.DE', 'EUNL.DE', 'SXR8.DE', 'BTC-USD', 'PLTR', 'ALV.DE', 'SIE.DE', 'VWRL.AS'];

// Dateiname wie im Skript scripts/update-markets.mjs
export const safeName = sym => sym.replace(/[^A-Za-z0-9.-]/g, '_');

// Langer Verlauf (1 Jahr täglich, 5 Jahre wöchentlich), wird erst beim Öffnen einer Aktie geladen
const hist = new Map();
export const historyNow = sym => hist.get(sym)?.data || null;
export function loadHistory(sym) {
  const c = hist.get(sym);
  // Erfolg 30 Min. merken, Fehlschlag 5 Min. (sonst würde jedes Neuzeichnen erneut laden)
  if (c && Date.now() - c.at < (c.data ? 30 : 5) * 60e3) return c.p || Promise.resolve(c.data);
  const entry = { at: Date.now(), data: c?.data || null };
  entry.p = fetch(`data/history/${safeName(sym)}.json?t=${Math.floor(Date.now() / 1800e3)}`)
    .then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(d => { entry.data = d || entry.data; entry.p = null; return entry.data; });
  hist.set(sym, entry);
  return entry.p;
}

// Schlagzeilen je Wert (data/stocknews.json, wird alle paar Stunden erneuert)
let stockNews = null, snAt = 0, snP = null, snTry = 0;
export const stockNewsNow = () => stockNews?.items || {};
export function loadStockNews() {
  if (stockNews && Date.now() - snAt < 20 * 60e3) return Promise.resolve(stockNews);
  if (!snP && Date.now() - snTry < 60e3) return Promise.resolve(stockNews); // nicht bei jedem Neuzeichnen erneut versuchen
  snTry = Date.now();
  return snP ||= fetch(`data/stocknews.json?t=${Math.floor(Date.now() / 600e3)}`)
    .then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(d => { if (d) { stockNews = d; snAt = Date.now(); } snP = null; return stockNews; });
}
// alle News zu einem Wert, neueste zuerst, ohne Doppelte
export function newsForSym(sym) {
  const seen = new Set();
  return [...(stockNewsNow()[sym] || []), ...(state.stocks.news || []).filter(n => n.sym === sym)]
    .filter(n => n?.url && !seen.has(n.url) && seen.add(n.url)).sort((a, b) => b.datetime - a.datetime);
}

export const curSym = c => ({ USD: '$', EUR: '€', GBp: 'p', GBP: '£', CHF: 'CHF' }[c] || c || '$');
export const quoteCur = sym => state.stocks.quotes[sym]?.currency || (/\.(DE|F|AS|PA|MI)$/.test(sym) ? 'EUR' : 'USD');

// Betrag in Euro umrechnen (über den EUR/USD-Kurs aus den Marktdaten)
export function toEur(v, cur) {
  if (cur === 'EUR') return v;
  const r = state.stocks.quotes['EURUSD=X']?.price;
  if (cur === 'USD' && r) return v / r;
  return null;
}

export function checkAlerts(notify) {
  const s = state.stocks; const A = s.alerts || {};
  let changed = false;
  for (const [sym, a] of Object.entries(A)) {
    const q = s.quotes[sym]; if (!q) continue;
    const hit = (a.above && q.price >= a.above && !a.firedAbove) ? 'above' : (a.below && q.price <= a.below && !a.firedBelow) ? 'below' : null;
    if (!hit) continue;
    a[hit === 'above' ? 'firedAbove' : 'firedBelow'] = true; changed = true;
    const f = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    notify(`Kursalarm ${q.name || sym}: ${hit === 'above' ? 'über' : 'unter'} ${f(a[hit])} ${curSym(quoteCur(sym))}`, `Aktuell ${f(q.price)} ${curSym(quoteCur(sym))}`);
  }
  if (changed) save({ touch: false });
}

// Rest unter 0,5 % der Position oder unter 2 (€/$) Wert gilt als „nichts mehr da“
export const isDust = (rest, before, price) => rest > 1e-9 && (rest < before * 0.005 || rest * (price || 0) < 2);
// Käufe und Verkäufe einer Aktie zusammenrechnen (Durchschnittskosten-Methode)
// lots: [{ id, qty, price, date }] mit qty < 0 für Verkäufe
export function aggLots(lots = []) {
  const sorted = [...lots].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  // parallel in Euro (eur = Kurs je Stück in Euro zum Kaufzeitpunkt), damit Währungsschwankungen den Einstand nicht verfälschen
  let qty = 0, cost = 0, realized = 0, costE = 0, realizedE = 0, eurOk = true; const byYear = {}, byYearE = {};
  for (const l of sorted) {
    if (l.qty > 0) { qty += l.qty; cost += l.qty * l.price; if (l.eur > 0) costE += l.qty * l.eur; else eurOk = false; }
    else if (l.qty < 0 && qty > 0) {
      const sell = Math.min(-l.qty, qty), avg = cost / qty, avgE = costE / qty, r0 = realized, rE0 = realizedE;
      const sellE = l.eur > 0 ? l.eur : null;
      realized += (l.price - avg) * sell; cost -= avg * sell;
      if (sellE != null) realizedE += (sellE - avgE) * sell; else eurOk = false;
      costE -= avgE * sell; qty -= sell;
      // Kleinst-Rest nach einem Verkauf (Rundung, z. B. 5,3625 gekauft, 5,36 verkauft) = alles verkauft
      if (isDust(qty, qty + sell, l.price)) { realized += (l.price - avg) * qty; if (sellE != null) realizedE += (sellE - avgE) * qty; qty = 0; cost = 0; costE = 0; }
      const y = (l.date || '').slice(0, 4) || String(new Date().getFullYear());
      byYear[y] = (byYear[y] || 0) + realized - r0;
      byYearE[y] = (byYearE[y] || 0) + realizedE - rE0;
    }
  }
  if (qty < 1e-9) { qty = 0; cost = 0; costE = 0; }
  return { qty, price: qty ? cost / qty : 0, cost, realized, byYear, costE: eurOk ? costE : null, realizedE: eurOk ? realizedE : null, byYearE: eurOk ? byYearE : null };
}
// Euro-Kurs je Stück für einen Kauf/Verkauf: an dem Tag (Devisenkurs aus dem Verlauf), sonst aktuell
export function eurAt(price, sym, date) {
  const cur = quoteCur(sym);
  if (cur === 'EUR') return price;
  if (cur !== 'USD') return null;
  let r = state.stocks.quotes?.['EURUSD=X']?.price;
  const h = historyNow('EURUSD=X')?.y1;
  if (date && h?.t?.length) {
    const d = Math.floor(new Date(date + 'T12:00Z').getTime() / 864e5);
    if (d >= h.t[0] && d < h.t[h.t.length - 1]) { let v = null; for (let i = 0; i < h.t.length && h.t[i] <= d; i++) v = h.c[i]; if (v) r = v; }
  }
  return r ? Math.round(price / r * 1e6) / 1e6 : null;
}
// einmalig: ältere Einträge ohne Euro-Kurs bekommen den Euro-Kurs von jetzt (danach bleibt der Einstand fest wie beim Broker)
export function freezeEur() {
  const s = state.stocks; if (!s.quotes?.['EURUSD=X']?.price) return;
  let n = 0;
  for (const [sym, h] of Object.entries(s.holdings || {})) {
    if (!h) continue;
    if (!h.lots && h.qty > 0) h.lots = [{ id: 'alt', qty: h.qty, price: h.price, date: '' }];
    let k = 0;
    for (const l of h.lots || []) if (!(l.eur > 0)) { const e = eurAt(l.price, sym, l.date); if (e) { l.eur = e; k++; } }
    if (k) { setLots(sym, h.lots); n += k; }
  }
  if (n) save({ touch: false });
}
export function setLots(sym, lots) {
  const s = state.stocks; s.holdings ||= {};
  if (!lots.length) { delete s.holdings[sym]; return; }
  const a = aggLots(lots);
  s.holdings[sym] = { qty: a.qty, price: a.price, lots, realized: a.realized, ...(a.costE != null ? { costE: a.costE, realizedE: a.realizedE } : {}) };
}
// alte Einträge (nur Anzahl + Kaufkurs) als einen Kauf ohne Datum behandeln
export const lotsOf = sym => { const h = state.stocks.holdings?.[sym]; return h?.lots ? h.lots : h?.qty > 0 ? [{ id: 'alt', qty: h.qty, price: h.price, date: '' }] : []; };

// einmal pro Start: alte Positionen mit Kleinst-Rest nach Verkauf (z. B. „Amazon 1 €“) auf 0 setzen
let dustDone = false;
export function cleanDust() {
  if (dustDone) return; dustDone = true;
  const h = state.stocks.holdings || {}; let n = 0;
  for (const [sym, x] of Object.entries(h)) {
    if (!x?.lots?.length || !(x.qty > 0)) continue;
    const a = aggLots(x.lots);
    if (a.qty === 0) { h[sym] = { qty: 0, price: 0, lots: x.lots, realized: a.realized }; n++; }
  }
  if (n) save({ touch: false });
}

// Depot über alle Positionen, in Euro umgerechnet (falls Kurs bekannt)
export function depot() {
  cleanDust();
  const s = state.stocks, Q = s.quotes || {}, h = s.holdings || {};
  const rate = !!Q['EURUSD=X']?.price;
  const conv = (v, cur) => toEur(v, cur) ?? v;
  const pos = Object.entries(h).filter(([, x]) => x.qty > 0).map(([sym, x]) => {
    const q = Q[sym], cur = quoteCur(sym);
    const px = q ? q.price : x.price;
    const cost = x.costE != null && x.qty > 0 ? x.costE : conv(x.price * x.qty, cur);
    return { sym, qty: x.qty, buy: x.price, buyE: cost / x.qty, cur, value: conv(px * x.qty, cur), cost, day: q ? conv(q.change * x.qty, cur) : 0 };
  }).sort((a, b) => b.value - a.value);
  const total = pos.reduce((a, p) => a + p.value, 0), cost = pos.reduce((a, p) => a + p.cost, 0), day = pos.reduce((a, p) => a + p.day, 0);
  const allEur = pos.every(p => p.cur === 'EUR');
  return { pos, total, cost, day, pl: total - cost, plPct: cost ? (total - cost) / cost * 100 : 0, dayPct: total - day ? day / (total - day) * 100 : 0, cur: rate || allEur ? '€' : pos.every(p => p.cur === 'USD') ? '$' : '' };
}


// ---------- Steuer: realisierte Gewinne & Sparerpauschbetrag ----------
const dayNum = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const dayStr = n => new Date(n * 864e5).toISOString().slice(0, 10);
// realisierte Gewinne/Verluste eines Jahres in Euro (Verkäufe mit Datum in diesem Jahr)
export function realizedYear(year = new Date().getFullYear()) {
  let sum = 0, missing = false; const items = [];
  for (const [sym, h] of Object.entries(state.stocks.holdings || {})) {
    if (!h?.lots?.some(l => l.qty < 0)) continue;
    const ag = aggLots(h.lots), v = ag.byYear[String(year)];
    if (!v) continue;
    const e = ag.byYearE ? ag.byYearE[String(year)] ?? 0 : toEur(v, quoteCur(sym));
    if (e == null) { missing = true; continue; }
    sum += e; items.push({ sym, eur: e });
  }
  return { sum, items, missing };
}

// ---------- Dividenden (Zahlungen der letzten 12 Monate aus den Marktdaten) ----------
export const divsOf = sym => state.stocks.quotes?.[sym]?.divs || [];
export function divTTM(sym) {
  const from = dayNum() - 365;
  return divsOf(sym).filter(([d]) => d > from).reduce((a, [, v]) => a + v, 0);
}
// Jahresbetrag, Rendite und voraussichtliche nächste Zahlungen für dein Depot
export function dividendInfo(days = 90) {
  const h = state.stocks.holdings || {}, today = dayNum(), year = String(new Date().getFullYear());
  const pos = [], next = []; let total = 0, thisYear = 0, value = 0;
  for (const [sym, x] of Object.entries(h)) {
    if (!(x.qty > 0)) continue;
    const q = state.stocks.quotes?.[sym], cur = quoteCur(sym);
    if (q) value += toEur(q.price * x.qty, cur) ?? 0;
    const ttm = divTTM(sym);
    if (!ttm) continue;
    const yearEur = toEur(ttm * x.qty, cur);
    if (yearEur == null) continue;
    total += yearEur;
    pos.push({ sym, perShare: ttm, cur, yearEur, yield: q?.price ? ttm / q.price * 100 : null, n: divsOf(sym).filter(([d]) => d > today - 365).length });
    for (const [d, v] of divsOf(sym)) {
      if (dayStr(d).startsWith(year)) thisYear += toEur(v * x.qty, cur) ?? 0;
      const est = d + 365; // gleiches Datum wie vor einem Jahr (geschätzt)
      if (est >= today && est <= today + days) next.push({ sym, date: dayStr(est), eur: toEur(v * x.qty, cur), perShare: v, cur });
    }
  }
  pos.sort((a, b) => b.yearEur - a.yearEur); next.sort((a, b) => a.date.localeCompare(b.date));
  return { pos, next, total, thisYear, yieldPct: value ? total / value * 100 : null };
}
// für den Kalender: geschätzte Ausschüttungen deiner Depotwerte an einem Tag
export const divOn = k => dividendInfo(400).next.filter(e => e.date === k);

// ---------- Sparpläne ----------
// state.stocks.plans = [{ id, sym, amount (€), day (1–28), start: 'JJJJ-MM-TT', last: 'JJJJ-MM-TT', paused }]
const pad = n => String(n).padStart(2, '0');
// alle Ausführungstermine eines Plans zwischen zwei Tagen (Strings JJJJ-MM-TT)
export function planDates(p, from, to) {
  const out = []; let [y, m] = from.split('-').map(Number);
  for (let i = 0; i < 400; i++) {
    const d = `${y}-${pad(m)}-${pad(p.day)}`;
    if (d > to) break;
    if (d >= from) out.push(d);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}
export function nextPlanDate(p) {
  const t = new Date().toLocaleDateString('sv-SE');
  const from = p.last && p.last >= t ? dayStr(dayNum(new Date(p.last + 'T12:00')) + 1) : t;
  return planDates(p, from > p.start ? from : p.start, '2999-12-31')[0];
}
// Schlusskurs an oder vor einem Tag aus dem 1-Jahres-Verlauf, sonst aktueller Kurs
function priceOn(sym, date) {
  const h = historyNow(sym), want = dayNum(new Date(date + 'T12:00'));
  if (h?.y1?.t?.length && want >= h.y1.t[0] && want < dayNum()) {
    let v = null; for (let i = 0; i < h.y1.t.length && h.y1.t[i] <= want; i++) v = h.y1.c[i];
    if (v != null) return v;
  }
  return state.stocks.quotes?.[sym]?.price ?? null;
}
// fällige Sparplan-Käufe als Kauf eintragen; gibt die Anzahl neuer Käufe zurück
let planBusy = false;
export async function runPlans() {
  const plans = (state.stocks.plans || []).filter(p => !p.paused);
  if (!plans.length || planBusy) return 0;
  planBusy = true;
  try {
    const t = new Date().toLocaleDateString('sv-SE'); let n = 0;
    for (const p of plans) {
      const from = p.last ? dayStr(dayNum(new Date(p.last + 'T12:00')) + 1) : p.start;
      const due = planDates(p, from > p.start ? from : p.start, t);
      if (!due.length) continue;
      if (due[0] < t) await Promise.all([loadHistory(p.sym), quoteCur(p.sym) === 'USD' ? loadHistory('EURUSD=X') : null]);
      const lots = [...lotsOf(p.sym)];
      for (const d of due) {
        const px = priceOn(p.sym, d), pxEur = px != null ? eurAt(px, p.sym, d) : null;
        if (!pxEur) break; // ohne Kurs (noch) nicht buchen
        lots.push({ id: `sp-${p.id}-${d}`, qty: Math.round(p.amount / pxEur * 1e6) / 1e6, price: px, eur: pxEur, date: d, plan: p.id });
        p.last = d; n++;
      }
      setLots(p.sym, lots);
      if (!state.stocks.watchlist.includes(p.sym)) state.stocks.watchlist.push(p.sym);
    }
    if (n) save({ touch: false });
    return n;
  } finally { planBusy = false; }
}
export const plansOf = sym => (state.stocks.plans || []).filter(p => p.sym === sym);
