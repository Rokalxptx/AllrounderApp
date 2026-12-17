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

let running = null;
export async function refreshStocks() {
  if (!state.stocks.apiKey) throw new Error('Kein API-Schlüssel hinterlegt');
  if (running) return running;
  running = (async () => {
    const s = state.stocks;
    const quotes = {};
    await Promise.all(s.watchlist.map(async sym => {
      try {
        const q = await get('/quote', { symbol: sym });
        if (q && q.c) quotes[sym] = { price: q.c, change: q.d, pct: q.dp, high: q.h, low: q.l, prev: q.pc, t: q.t * 1000 };
      } catch (e) { if (/Schlüssel/.test(e.message)) throw e; }
    }));
    const from = dkey(addDays(new Date(), -3)), to = dkey();
    const lists = await Promise.all([
      get('/news', { category: 'general' }).catch(() => []),
      ...s.watchlist.slice(0, 8).map(sym => get('/company-news', { symbol: sym, from, to })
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
  const tick = async () => {
    const s = state.stocks;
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
