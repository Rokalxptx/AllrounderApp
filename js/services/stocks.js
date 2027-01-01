// Aktienkurse & News über Finnhub (kostenloser API-Schlüssel nötig: finnhub.io)
import { dedupeNews } from './news.js';
import { state, save } from '../store.js';
import { dkey, addDays } from '../util.js';

export const REFRESH_MS = 2 * 60 * 60 * 1000; // alle 2 Stunden = 12× pro Tag
const BASE = 'https://finnhub.io/api/v1';

async function get(path, params) {
  const key = state.stocks.apiKey;
  const qs = new URLSearchParams({ ...params, token: key });
  const r = await fetch(`${BASE}${path}?${qs}`);
  if (r.status === 401) throw new Error('API-Schlüssel ungültig');
  if (r.status === 403) throw new Error('Kein Zugriff'); // Wert ist im kostenlosen Tarif nicht enthalten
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
// Ohne wechselnde Adresse und mit „no-cache“ fragt der Browser nur nach, ob es etwas Neues gibt,
// und lädt die 570 KB nicht jedes Mal komplett.
export async function loadFeed() {
  const r = await fetch('data/markets.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('Marktdaten nicht erreichbar');
  const next = await r.json();
  if (!next?.quotes) throw new Error('Marktdaten unvollständig');
  const s = state.stocks, same = feed && feed.updated === next.updated && s.feedUpdated === next.updated && Object.keys(s.quotes || {}).length;
  if (feed && next.updated < feed.updated) return feed; // Zwischenspeicher hatte noch den alten Stand
  feed = next;
  const booked = () => runPlans().then(n => { if (n) planHook?.(n); }).catch(e => console.warn('Sparplan', e));
  if (same) { booked(); return feed; }
  for (const [sym, q] of Object.entries(feed.quotes)) {
    const cur = s.quotes[sym];
    if (!cur || !s.apiKey || (q.t || 0) >= (cur.t || 0)) s.quotes[sym] = q;
    // neuerer Einzelkurs von Finnhub: Verläufe und Kennzahlen trotzdem aus den Marktdaten
    else s.quotes[sym] = { ...q, price: cur.price, change: cur.change, pct: cur.pct, prevClose: cur.prevClose ?? q.prevClose, dayHigh: cur.dayHigh ?? q.dayHigh, dayLow: cur.dayLow ?? q.dayLow, t: cur.t };
  }
  syncGiants();
  freezeEur();
  booked();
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
  earnP = fetch('data/earnings.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => null)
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
    await loadFeed().catch(e => console.warn('Marktdaten nicht geladen', e));
    const s = state.stocks;
    const quotes = {};
    await Promise.all(s.watchlist.filter(isFinnhubSymbol).map(async sym => {
      try {
        const q = await get('/quote', { symbol: sym });
        if (q && q.c) quotes[sym] = { ...(s.quotes[sym] || {}), price: q.c, change: q.d, pct: q.dp, dayHigh: q.h, dayLow: q.l, prevClose: q.pc, t: q.t * 1000 };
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
    save({ touch: false });
    alertHook?.();
  })().finally(() => { running = null; });
  return running;
}

export function startStockScheduler(onUpdate) {
  let lastFeed = 0;
  const tick = async () => {
    const s = state.stocks;
    if (Date.now() - lastFeed > 10 * 60 * 1000) {
      try {
        const before = feed?.updated;
        await Promise.all([loadFeed(), loadEarnings()]); lastFeed = Date.now();
        if (feed?.updated !== before) onUpdate?.(); // nichts Neues: auch nicht neu zeichnen
      } catch (e) { console.warn('Marktdaten nicht geladen', e); }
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

// Finnhub (kostenlos) kennt nur US-Aktien: keine Kryptos, Indizes, Devisen oder Werte von anderen Börsen wie SAP.DE
export const isFinnhubSymbol = sym => /^[A-Z]{1,5}$/.test(sym);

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
// Kurzer Anzeigename: "Apple Inc." → "Apple"
let nameSrc = null, nameMap = new Map();
export function shortName(sym, q) {
  const U = universeNow(); if (U !== nameSrc) { nameSrc = U; nameMap = new Map(U.map(x => [x.sym, x.name])); }
  const n = nameMap.get(sym) || q?.name || sym;
  return n.replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Common Stock|Sponsored ADR|Ltd\.?|plc|Holdings|Class [A-C])\b\.?/gi, '').trim() || sym;
}
export const POPULAR = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'SAP.DE', 'RHM.DE', 'EUNL.DE', 'SXR8.DE', 'BTC-USD', 'PLTR', 'ALV.DE', 'SIE.DE', 'VWRL.AS'];

// Dateiname wie im Skript scripts/update-markets.mjs
export const safeName = sym => sym.replace(/[^A-Za-z0-9.-]/g, '_');

// Langer Verlauf (1 Jahr täglich, 5 Jahre wöchentlich), wird erst beim Öffnen einer Aktie geladen
const hist = new Map();
export const historyNow = sym => hist.get(sym)?.data || null;
// schon versucht (auch ohne Erfolg)? Sonst wartet eine Ansicht ewig auf Werte ohne Verlauf
export const historyTried = sym => { const c = hist.get(sym); return !!c && !c.p; };
export function loadHistory(sym) {
  const c = hist.get(sym);
  // Erfolg 30 Min. merken, Fehlschlag 5 Min. (sonst würde jedes Neuzeichnen erneut laden)
  if (c && Date.now() - c.at < (c.data ? 30 : 5) * 60e3) return c.p || Promise.resolve(c.data);
  const entry = { at: Date.now(), data: c?.data || null };
  entry.p = fetch(`data/history/${safeName(sym)}.json`, { cache: 'no-cache' })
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
  return snP ||= fetch('data/stocknews.json', { cache: 'no-cache' })
    .then(r => (r.ok ? r.json() : null)).catch(() => null)
    .then(d => { if (d) { stockNews = d; snAt = Date.now(); } snP = null; return stockNews; });
}
// alle News zu einem Wert, neueste zuerst, ohne Doppelte
export function newsForSym(sym) {
  return dedupeNews([...(stockNewsNow()[sym] || []), ...(state.stocks.news || []).filter(n => n.sym === sym)])
    .sort((a, b) => b.datetime - a.datetime);
}

export const curSym = c => ({ USD: '$', EUR: '€', GBp: 'p', GBP: '£', CHF: 'CHF' }[c] || c || '$');
export const quoteCur = sym => state.stocks.quotes[sym]?.currency || (/\.(DE|F|AS|PA|MI)$/.test(sym) ? 'EUR' : 'USD');

// sinnvoll gerundeter Kurs für Eingabefelder (Dogecoin mit 0,13 statt 0,1312 wäre über 1 % daneben)
export const roundPx = v => { const a = Math.abs(v), d = a < 2 ? 5 : a < 10 ? 4 : 2; return +Number(v).toFixed(d); };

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
    a[hit === 'above' ? 'firedAbove' : 'firedBelow'] = true; a.at = Date.now(); changed = true;
    const f = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    notify(`Kursalarm ${q.name || sym}: ${hit === 'above' ? 'über' : 'unter'} ${f(a[hit])} ${curSym(quoteCur(sym))}`, `Aktuell ${f(q.price)} ${curSym(quoteCur(sym))}`);
  }
  if (changed) save();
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
  const r = (date && closeOn('EURUSD=X', date)) || state.stocks.quotes?.['EURUSD=X']?.price;
  return r ? Math.round(price / r * 1e6) / 1e6 : null;
}
// Schlusskurs an oder vor einem vergangenen Tag aus dem Verlauf (1 Jahr täglich, davor wöchentlich), sonst null
export function closeOn(sym, date) {
  const h = historyNow(sym), d = keyNum(date);
  if (!h || d >= dayNum()) return null;
  for (const o of [h.y1, h.y5]) {
    if (!o?.t?.length || d < o.t[0]) continue;
    let v = null; for (let i = 0; i < o.t.length && o.t[i] <= d; i++) v = o.c[i];
    if (v) return v;
  }
  return null;
}
// einmalig: ältere Einträge ohne Euro-Kurs bekommen den Euro-Kurs von jetzt (danach bleibt der Einstand fest wie beim Broker)
export function freezeEur() {
  const s = state.stocks; if (!s.quotes?.['EURUSD=X']?.price) return;
  // Käufe mit Datum brauchen den Wechselkurs von damals: erst den Verlauf laden, sonst bliebe der heutige für immer stehen
  if (!historyTried('EURUSD=X') && Object.entries(s.holdings || {}).some(([sym, h]) => quoteCur(sym) === 'USD' && h?.lots?.some(l => l.date && !(l.eur > 0)))) { loadHistory('EURUSD=X').then(freezeEur); return; }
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
    if (a.qty === 0) { setLots(sym, x.lots); n++; }
  }
  if (n) save({ touch: false });
}

// ---------- „Heute“: nur Kurse vom selben Tag zählen ----------
const dayKey = ms => dkey(new Date(ms));
// jüngster Kurstag der gegebenen Werte. Morgens vor US-Börsenstart zählt eine US-Aktie also noch nicht als „heute“
export function quoteDay(syms) {
  let t = 0; for (const x of syms) t = Math.max(t, state.stocks.quotes?.[x]?.t || 0);
  return t ? dayKey(t) : null;
}
export function dayWord(k) {
  if (!k || k >= dkey()) return 'heute';
  if (k === dkey(addDays(new Date(), -1))) return 'gestern';
  const d = new Date(k + 'T12:00');
  return `am ${Date.now() - d < 6.5 * 864e5 ? d.toLocaleDateString('de-DE', { weekday: 'long' }) : d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`;
}
// Veränderung einer Position am Tag k in der Währung des Werts. An dem Tag gekaufte Stücke zählen erst ab dem Kaufkurs.
export function dayChange(sym, k) {
  const q = state.stocks.quotes?.[sym], h = state.stocks.holdings?.[sym];
  if (!q || !(h?.qty > 0) || !q.t || dayKey(q.t) !== k) return 0;
  const bought = (h.lots || []).filter(l => l.qty > 0 && l.date === k && l.src !== 'screenshot' && l.price > 0);
  const n = Math.min(h.qty, bought.reduce((a, l) => a + l.qty, 0));
  if (!n) return q.change * h.qty;
  const avg = bought.reduce((a, l) => a + l.qty * l.price, 0) / bought.reduce((a, l) => a + l.qty, 0);
  return q.change * (h.qty - n) + (q.price - avg) * n;
}

// Depot über alle Positionen, in Euro umgerechnet (falls Kurs bekannt)
export function depot() {
  cleanDust();
  const s = state.stocks, Q = s.quotes || {}, h = s.holdings || {};
  const rate = !!Q['EURUSD=X']?.price;
  const conv = (v, cur) => toEur(v, cur) ?? v;
  const k = quoteDay(Object.keys(h).filter(x => h[x].qty > 0));
  const pos = Object.entries(h).filter(([, x]) => x.qty > 0).map(([sym, x]) => {
    const q = Q[sym], cur = quoteCur(sym);
    const px = q ? q.price : x.price;
    const cost = x.costE != null && x.qty > 0 ? x.costE : conv(x.price * x.qty, cur);
    return { sym, qty: x.qty, buy: x.price, buyE: cost / x.qty, cur, value: conv(px * x.qty, cur), cost, day: conv(dayChange(sym, k), cur) };
  }).sort((a, b) => b.value - a.value);
  const total = pos.reduce((a, p) => a + p.value, 0), cost = pos.reduce((a, p) => a + p.cost, 0), day = pos.reduce((a, p) => a + p.day, 0);
  const allEur = pos.every(p => p.cur === 'EUR');
  return { pos, total, cost, day, dayKey: k, dayTxt: dayWord(k), pl: total - cost, plPct: cost ? (total - cost) / cost * 100 : 0, dayPct: total - day ? day / (total - day) * 100 : 0, cur: rate || allEur ? '€' : pos.every(p => p.cur === 'USD') ? '$' : '' };
}


// ---------- Steuer: realisierte Gewinne & Sparerpauschbetrag ----------
const dayNum = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
const dayStr = n => new Date(n * 864e5).toISOString().slice(0, 10);
const keyNum = k => Math.floor(Date.parse(k + 'T12:00Z') / 864e5);
// Verkäufe mit Gewinn in Euro nach „zuerst gekauft, zuerst verkauft“ (so rechnen Finanzamt und Broker)
// liefert [{ date, eur, short }], short = Gewinn aus Stücken, die höchstens ein Jahr gehalten wurden; eur null = Kurs fehlt
export function fifoSales(sym, lots = lotsOf(sym)) {
  const open = [], out = [];
  const eurOf = l => (l.eur > 0 ? l.eur : eurAt(l.price, sym, l.date));
  for (const l of [...lots].sort((a, b) => (a.date || '').localeCompare(b.date || ''))) {
    if (l.qty > 0) { open.push({ n: l.qty, e: eurOf(l), date: l.date || '' }); continue; }
    if (!(l.qty < 0)) continue;
    const have = open.reduce((a, o) => a + o.n, 0), e = eurOf(l);
    let n = Math.min(-l.qty, have), eur = 0, short = 0, ok = e != null;
    if (!n) continue;
    if (isDust(have - n, have, l.price)) n = have;
    const limit = l.date ? `${Number(l.date.slice(0, 4)) - 1}${l.date.slice(4)}` : '';
    while (n > 1e-9 && open.length) {
      const o = open[0], x = Math.min(o.n, n);
      if (o.e == null) ok = false; else { const g = (e - o.e) * x; eur += g; if (!o.date || !limit || o.date >= limit) short += g; }
      o.n -= x; n -= x; if (o.n < 1e-9) open.shift();
    }
    out.push({ date: l.date || '', eur: ok ? eur : null, short: ok ? short : null });
  }
  return out;
}
// Steuerlich zählt die Art: Aktien, Aktien-ETFs (30 % steuerfrei), Geldmarkt voll. Krypto und Gold laufen nicht über den Freibetrag.
export function taxKind(sym) {
  const kind = universeNow().find(u => u.sym === sym)?.kind;
  if (kind === 'CRYPTO' || kind === 'CMD' || /-USD$|=F$/.test(sym) || sym === '4GLD.DE') return 'private';
  if (sym === 'XEON.DE') return 'full';
  return kind === 'ETF' ? 'fund' : 'stock';
}
// Alles, was den Sparerpauschbetrag eines Jahres verbraucht (Euro)
export function taxYear(year = new Date().getFullYear()) {
  const y = String(year), r = { stock: 0, fund: 0, div: 0, priv: 0, sales: 0, missing: false };
  for (const [sym, h] of Object.entries(state.stocks.holdings || {})) {
    const kind = taxKind(sym);
    if (h?.lots?.some(l => l.qty < 0)) for (const x of fifoSales(sym, h.lots)) {
      if ((x.date.slice(0, 4) || String(new Date().getFullYear())) !== y) continue;
      if (x.eur == null) { r.missing = true; continue; }
      r.sales++;
      if (kind === 'private') r.priv += x.short; else if (kind === 'stock') r.stock += x.eur; else r.fund += x.eur * (kind === 'fund' ? 0.7 : 1);
    }
    // Dividenden nur für Stücke, die du am Ex-Tag schon hattest
    for (const [d, v] of divsOf(sym)) {
      const k = dayStr(d); if (!k.startsWith(y) || d > dayNum()) continue;
      const e = toEur(v * heldBefore(sym, k), quoteCur(sym));
      if (e == null) r.missing = true; else r.div += e * (kind === 'fund' ? 0.7 : 1);
    }
  }
  // Aktienverluste dürfen nur Aktiengewinne ausgleichen, keine Dividenden (gilt nach dem BVerfG-Beschluss vom 17.11.2026 weiter bis Ende 2027)
  r.gain = (year <= 2027 ? Math.max(0, r.stock) : r.stock) + r.fund;
  r.used = Math.max(0, r.gain + r.div);
  return r;
}
// Stückzahl vor einem Tag. Käufe ohne Datum und aus Screenshots gelten als schon länger da (das echte Kaufdatum fehlt).
export function heldBefore(sym, k) {
  return Math.max(0, lotsOf(sym).reduce((a, l) => a + (!l.date || (l.src === 'screenshot' && l.qty > 0) || l.date < k ? l.qty : 0), 0));
}

// ---------- Aktiensplits ----------
// Der Kurs ist nach einem Split angepasst, deine Einträge nicht: aus 5 Stück zu 1.200 werden bei 10:1 aber 50 zu 120.
// Erkannt wird es am eingetragenen Kaufkurs: Passt er zum Kurs vor oder nach der Anpassung?
export function pendingSplit(sym) {
  const sp = state.stocks.quotes?.[sym]?.splits; if (!sp?.length) return null;
  for (const [d, f] of [...sp].reverse()) {
    if (Math.abs(Math.log(f)) < 0.3) continue;
    const ids = lotsOf(sym).filter(l => {
      if (!l.date || keyNum(l.date) >= d || !(l.price > 0)) return false;
      const c = closeOn(sym, l.date); if (!c) return false;
      const off = Math.log(l.price / c);
      return Math.abs(off - Math.log(f)) < Math.abs(off) && Math.abs(off - Math.log(f)) < 0.35;
    }).map(l => l.id);
    if (ids.length) return { sym, date: dayStr(d), factor: f, ids };
  }
  return null;
}
export function applySplit(p) {
  const r6 = v => Math.round(v * 1e6) / 1e6;
  setLots(p.sym, lotsOf(p.sym).map(l => p.ids.includes(l.id) ? { ...l, qty: r6(l.qty * p.factor), price: r6(l.price / p.factor), ...(l.eur > 0 ? { eur: r6(l.eur / p.factor) } : {}) } : l));
}

// ---------- Dividenden (Zahlungen der letzten 12 Monate aus den Marktdaten) ----------
export const divsOf = sym => state.stocks.quotes?.[sym]?.divs || [];
export function divTTM(sym) {
  const from = dayNum() - 365;
  return divsOf(sym).filter(([d]) => d > from).reduce((a, [, v]) => a + v, 0);
}
// Jahresbetrag, Rendite und voraussichtliche nächste Zahlungen für dein Depot
export function dividendInfo(days = 90) {
  const h = state.stocks.holdings || {}, today = dayNum();
  const pos = [], next = []; let total = 0, value = 0;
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
      const est = d + 365; // gleiches Datum wie vor einem Jahr (geschätzt)
      if (est >= today && est <= today + days) next.push({ sym, date: dayStr(est), eur: toEur(v * x.qty, cur), perShare: v, cur });
    }
  }
  pos.sort((a, b) => b.yearEur - a.yearEur); next.sort((a, b) => a.date.localeCompare(b.date));
  return { pos, next, total, yieldPct: value ? total / value * 100 : null };
}
// für den Kalender: geschätzte Ausschüttungen deiner Depotwerte an einem Tag
let divMemo = { key: '', by: null };
export function divOn(k) {
  const s = state.stocks, key = `${dkey()}|${s.feedUpdated}|${Object.entries(s.holdings || {}).map(([x, h]) => `${x}:${h?.qty}`).join()}`;
  if (divMemo.key !== key) { const by = {}; for (const e of dividendInfo(400).next) (by[e.date] ||= []).push(e); divMemo = { key, by }; }
  return divMemo.by[k] || [];
}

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
// Erster Handelstag ab einem Termin: { date, price }. Am Wochenende oder Feiertag wird am nächsten Handelstag gekauft,
// am Tag selbst erst, wenn es einen Kurs von diesem Tag gibt. null = noch warten.
export function fillOn(sym, date) {
  const o = historyNow(sym)?.y1, d = keyNum(date), q = state.stocks.quotes?.[sym];
  if (o?.t?.length && d >= o.t[0]) { const i = o.t.findIndex(t => t >= d); if (i >= 0 && o.t[i] < dayNum()) return { date: dayStr(o.t[i]), price: o.c[i] }; }
  if (q?.price && q.t && dayKey(q.t) >= date) return { date: dayKey(q.t), price: q.price };
  return null;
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
        const f = fillOn(p.sym, d), pxEur = f ? eurAt(f.price, p.sym, f.date) : null;
        if (!pxEur) break; // ohne Kurs (noch) nicht buchen
        const id = `sp-${p.id}-${d}`;
        if (!lots.some(l => l.id === id)) lots.push({ id, qty: Math.round(p.amount / pxEur * 1e6) / 1e6, price: f.price, eur: pxEur, date: f.date, plan: p.id });
        p.last = d; n++;
      }
      setLots(p.sym, lots);
      if (!state.stocks.watchlist.includes(p.sym)) state.stocks.watchlist.push(p.sym);
    }
    if (n) save();
    return n;
  } finally { planBusy = false; }
}
export const plansOf = sym => (state.stocks.plans || []).filter(p => p.sym === sym);
