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

// Kurse & News aus data/markets.json (wird auf GitHub alle 2 Std. automatisch aktualisiert, kein Schlüssel nötig)
let alertHook = null;
export const setAlertHook = fn => { alertHook = fn; };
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
  if (!s.apiKey || !s.news?.length) s.news = feed.news || [];
  if (!s.apiKey) s.lastUpdate = feed.updated;
  s.feedUpdated = feed.updated;
  save({ touch: false });
  alertHook?.();
  return feed;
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
      try { await loadFeed(); lastFeed = Date.now(); onUpdate?.(); } catch (e) { console.warn('Marktdaten nicht geladen', e); }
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
let universe = null;
export async function getUniverse() {
  if (universe) return universe;
  try { universe = (await (await fetch('data/universe.json')).json()).map(([sym, name, kind]) => ({ sym, name, kind })); }
  catch { universe = []; }
  return universe;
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

// Depot über alle Positionen, in Euro umgerechnet (falls Kurs bekannt)
export function depot() {
  const s = state.stocks, Q = s.quotes || {}, h = s.holdings || {};
  const rate = !!Q['EURUSD=X']?.price;
  const conv = (v, cur) => toEur(v, cur) ?? v;
  const pos = Object.entries(h).filter(([, x]) => x.qty > 0).map(([sym, x]) => {
    const q = Q[sym], cur = quoteCur(sym);
    const px = q ? q.price : x.price;
    return { sym, qty: x.qty, buy: x.price, cur, value: conv(px * x.qty, cur), cost: conv(x.price * x.qty, cur), day: q ? conv(q.change * x.qty, cur) : 0 };
  }).sort((a, b) => b.value - a.value);
  const total = pos.reduce((a, p) => a + p.value, 0), cost = pos.reduce((a, p) => a + p.cost, 0), day = pos.reduce((a, p) => a + p.day, 0);
  const allEur = pos.every(p => p.cur === 'EUR');
  return { pos, total, cost, day, pl: total - cost, plPct: cost ? (total - cost) / cost * 100 : 0, dayPct: total - day ? day / (total - day) * 100 : 0, cur: rate || allEur ? '€' : pos.every(p => p.cur === 'USD') ? '$' : '' };
}
