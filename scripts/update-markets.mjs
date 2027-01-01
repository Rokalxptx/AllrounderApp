// Läuft per GitHub Action etwa alle 30 Minuten. Keine API-Schlüssel nötig:
// Kurse, Verläufe und Schlagzeilen kommen von Yahoo Finance (serverseitig, daher kein CORS-Problem).
//
// Schreibt:
//   data/markets.json          Kurse aller Werte + Tages-/Wochenverlauf + allgemeine News (jeder Lauf)
//   data/history/<SYM>.json    1 Jahr täglich + 5 Jahre wöchentlich (etwa einmal am Tag je Wert)
//   data/stocknews.json        Schlagzeilen je Wert (etwa alle 4 Stunden)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { isNoise } from '../js/services/newsrank.js';
import { series, dailySeries, splitsOf, tradeDay } from './lib/daily.mjs';

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; HubMarkets/2.0)' };
const NAMES = { SPY: 'S&P 500 (ETF)', QQQ: 'Nasdaq 100 (ETF)', 'BTC-USD': 'Bitcoin', '^GDAXI': 'DAX' };
const HISTORY_MAX_AGE = 20 * 3600e3;
const NEWS_MAX_AGE = 4 * 3600e3;
const DAY = 86400;

const watch = JSON.parse(await readFile('data/watchlist.json', 'utf8'));
const universe = JSON.parse(await readFile('data/universe.json', 'utf8'));
const META = Object.fromEntries(universe.map(([s, n, k, sec]) => [s, { name: n, kind: k, sector: sec }]));
const readJson = async (f, d) => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return d; } };

// ---------- Börsenwerte (Nasdaq-Screener: alle an US-Börsen gehandelten Aktien, auch ADRs wie TSMC) ----------
// Etwa alle 12 Stunden neu; damit erkennt die App automatisch alle Firmen über 1 Billion Dollar.
const CAPS_MAX_AGE = 12 * 3600e3, TRILLION = 1e12;
const SECTOR_DE = { Technology: 'Tech', Finance: 'Finanzen', 'Health Care': 'Gesundheit', 'Consumer Discretionary': 'Konsum', 'Consumer Staples': 'Konsum', Industrials: 'Industrie', Energy: 'Energie & Chemie', Utilities: 'Energie & Chemie', 'Basic Materials': 'Energie & Chemie', 'Real Estate': 'Immobilien', Telecommunications: 'Telekom & Medien' };
let caps = await readJson('data/marketcaps.json', { updated: 0, caps: {}, names: {} });
if (Date.now() - caps.updated > CAPS_MAX_AGE) {
  try {
    const r = await fetch('https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true', { headers: { ...UA, Accept: 'application/json, text/plain, */*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' } });
    const rows = r.ok ? (await r.json())?.data?.rows || [] : [];
    const next = { updated: Date.now(), caps: {}, names: {} };
    for (const row of rows) {
      const cap = parseFloat(String(row.marketCap || '').replace(/[^0-9.]/g, ''));
      if (!row.symbol || !(cap > 1e9)) continue; // nur Firmen über 1 Mrd. speichern
      const sym = row.symbol.trim().replace('/', '-');
      next.caps[sym] = Math.round(cap);
      if (cap >= TRILLION) {
        next.names[sym] = String(row.name || sym).replace(/\s+(Common Stock|Class [A-C]\b.*|American Depositary Shares.*|Ordinary Shares.*)$/i, '')
          .replace(/,?\s+(Inc\.?|Corporation|Corp\.?|PBC|Ltd\.?|plc|Company Ltd\.?|and Company|Platforms Inc\.?)$/i, '').replace(/\.com$/i, '').trim();
        next.sectors = next.sectors || {};
        next.sectors[sym] = SECTOR_DE[row.sector] || '';
      }
    }
    if (Object.keys(next.caps).length > 500) { caps = next; await writeFile('data/marketcaps.json', JSON.stringify(caps)); console.log('Börsenwerte', Object.keys(caps.caps).length); }
    else console.warn('Börsenwerte: Antwort unvollständig', r.status, rows.length);
  } catch (e) { console.warn('Börsenwerte', e.message); }
}
// Billionen-Firmen, die noch nicht im Verzeichnis stehen, kommen automatisch dazu
// (mehrere Aktiengattungen derselben Firma wie GOOG/GOOGL oder BRK-A/BRK-B nur einmal: bevorzugt die aus dem Verzeichnis)
const byName = new Map();
for (const [s, c] of Object.entries(caps.caps)) {
  if (c < TRILLION) continue;
  const key = (caps.names?.[s] || s).toLowerCase(), had = byName.get(key);
  if (!had || (META[s] && !META[had])) byName.set(key, s);
}
const giants = [...byName.values()];
for (const s of giants) if (!META[s]) META[s] = { name: caps.names?.[s] || s, kind: 'US', sector: caps.sectors?.[s] || '' };
const symbols = [...new Set([...watch, ...universe.map(u => u[0]), ...giants])];
const prev = await readJson('data/markets.json', {});
export const safeName = sym => sym.replace(/[^A-Za-z0-9.-]/g, '_');

// ---------- Hilfen ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function getJson(url, tries = 3) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: UA }).catch(e => ({ ok: false, status: 0, err: e }));
    if (r.ok) return r.json();
    if (i >= tries - 1 || ![0, 429, 500, 502, 503, 504].includes(r.status)) throw new Error(`${url.split('?')[0].split('/').pop()}: ${r.status}`);
    await sleep(1500 * (i + 1) ** 2);
  }
}
// auf 5 signifikante Stellen runden (spart Platz, für Charts völlig genug)
const r5 = v => {
  if (v == null || !Number.isFinite(v)) return null;
  const d = Math.max(0, 5 - Math.ceil(Math.log10(Math.abs(v) || 1)));
  return +v.toFixed(Math.min(d, 8));
};
const rd = (v, d = 3) => v == null || !Number.isFinite(v) ? null : +v.toFixed(d);
const pct = (a, b) => (a != null && b) ? rd((a - b) / b * 100) : null;
// gleichmäßig ausdünnen, erster und letzter Punkt bleiben erhalten
function thin(arr, max) {
  if (arr.length <= max) return arr;
  const out = [];
  for (let i = 0; i < max; i++) out.push(arr[Math.round(i * (arr.length - 1) / (max - 1))]);
  return out;
}
// letzter Schlusskurs zu oder vor einem Zeitpunkt
function closeAt(pts, ts) {
  let v = null;
  for (const [t, c] of pts) { if (t <= ts) v = c; else break; }
  return v;
}
const chart = (sym, q) => getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?${q}&includePrePost=false`)
  .then(j => { const res = j.chart?.result?.[0]; if (!res?.meta) throw new Error(`${sym}: keine Daten`); return res; });

// Börsen mit festen Handelszeiten: der Tagesverlauf ist die letzte zusammenhängende Sitzung.
// Krypto, Devisen und Futures handeln fast rund um die Uhr: dort die letzten 24 Stunden.
const SESSION_KINDS = new Set(['US', 'DE', 'ETF', 'IDX']);
function intraday(sym, pts) {
  if (!pts.length) return { day: null, week: null };
  const last = pts[pts.length - 1][0];
  let start = pts.length - 1;
  if (SESSION_KINDS.has(META[sym]?.kind || 'US')) {
    while (start > 0 && pts[start][0] - pts[start - 1][0] < 3 * 3600) start--;
  } else {
    while (start > 0 && pts[start - 1][0] >= last - DAY) start--;
  }
  const pack = (arr, max) => {
    const a = thin(arr, max), t0 = a[0][0];
    return { t0, t: a.map(([t]) => Math.round((t - t0) / 60)), c: a.map(([, c]) => r5(c)) };
  };
  return { day: pack(pts.slice(start), 40), week: pack(pts, 48) };
}

// ---------- Kurs + Kennzahlen + Verläufe je Wert ----------
async function quote(sym) {
  const daily = await chart(sym, 'range=1y&interval=1d&events=div,splits');
  const m = daily.meta;
  if (!m.regularMarketPrice) throw new Error(`${sym}: kein Kurs`);
  const price = m.regularMarketPrice;
  let intraPts = [];
  try { intraPts = series(await chart(sym, 'range=5d&interval=15m')); } catch (e) { console.warn('Intraday', e.message); }
  const pts = dailySeries(daily, intraPts, prev.quotes?.[sym]);
  const lastT = pts.length ? pts[pts.length - 1][0] : Math.floor(Date.now() / 1000);
  const prevClose = pts.length >= 2 ? pts[pts.length - 2][1] : (m.previousClose ?? m.chartPreviousClose ?? price);
  const change = price - prevClose;
  const nowY = new Date(lastT * 1000).getUTCFullYear();
  const ytdBase = closeAt(pts, Date.UTC(nowY, 0, 1) / 1000 - 1);
  const closes = pts.map(p => p[1]);
  const at = days => closeAt(pts, lastT - days * DAY) ?? closes[0];

  const intra = intraday(sym, intraPts);

  // Dividenden der letzten 12 Monate: [Tag (seit 1970), Betrag je Aktie]
  const divs = Object.values(daily.events?.dividends || {}).filter(d => d?.amount > 0 && d.date)
    .map(d => [tradeDay(d.date, daily), rd(d.amount, 6)]).sort((a, b) => a[0] - b[0]);
  const splits = splitsOf(daily);
  const hi = closes.length ? Math.max(...closes) : null, lo = closes.length ? Math.min(...closes) : null;
  return {
    price, change: rd(change, 6), pct: prevClose ? rd(change / prevClose * 100) : 0, prevClose: rd(prevClose, 6),
    weekPct: pct(price, at(7)), monthPct: pct(price, at(30)), sixMPct: pct(price, at(182)),
    ytdPct: pct(price, ytdBase), yearPct: pct(price, closes[0]),
    ...(divs.length ? { divs } : {}),
    ...(splits.length ? { splits } : {}),
    spark: closes.slice(-22).map(r5),
    sparkY: thin(closes, 40).map(r5),
    day: intra.day, week: intra.week,
    dayHigh: m.regularMarketDayHigh ?? null, dayLow: m.regularMarketDayLow ?? null,
    volume: m.regularMarketVolume ?? null,
    currency: m.currency || 'USD',
    exchange: m.fullExchangeName || m.exchangeName || null,
    high52: m.fiftyTwoWeekHigh ?? hi, low52: m.fiftyTwoWeekLow ?? lo,
    name: NAMES[sym] || META[sym]?.name || m.shortName || sym,
    marketCap: caps.caps[sym] ?? null,
    ...(universe.some(u => u[0] === sym) ? {} : { sector: META[sym]?.sector || '', auto: true }),
    longName: m.longName || m.shortName || null,
    t: (m.regularMarketTime || Date.now() / 1000) * 1000,
    _daily: { pts, meta: m },
  };
}

const HIST_V = 2; // Aufbau der Dateien; höher zählen, damit alle einmal neu geschrieben werden
async function history(sym, { pts: dailyPts, meta }) {
  const file = `data/history/${safeName(sym)}.json`;
  const old = await readJson(file, null);
  if (old && old.v === HIST_V && Date.now() - old.updated < HISTORY_MAX_AGE) return false;
  const wk = series(await chart(sym, 'range=5y&interval=1wk')), at = { meta };
  if (dailyPts.length < 5 && wk.length < 5) return false;
  const pack = (arr, max) => { const a = thin(arr, max); return { t: a.map(([t]) => tradeDay(t, at)), c: a.map(([, c]) => r5(c)) }; };
  await writeFile(file, JSON.stringify({ sym, v: HIST_V, updated: Date.now(), y1: pack(dailyPts, 260), y5: pack(wk, 140) }));
  return true;
}

// ---------- News ----------
const decode = s => s.replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
async function rss(url, sym = null, max = 8) {
  const r = await fetch(url, { headers: UA }).catch(() => null);
  if (!r?.ok) return [];
  const xml = await r.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, max).map(([, it]) => {
    const g = tag => decode(it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || '');
    return { id: g('link'), headline: g('title'), url: g('link'), source: g('source') || 'Yahoo Finance', datetime: Date.parse(g('pubDate')) || Date.now(), sym };
  }).filter(n => n.headline && n.url.startsWith('http'));
}
// Yahoo-Suche liefert News zu einem Wert inkl. Quelle und Vorschaubild
async function searchNews(sym, max = 6) {
  try {
    const j = await getJson(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(sym)}&quotesCount=0&newsCount=${max}&enableFuzzyQuery=false`, 2);
    return (j.news || []).filter(n => n.title && n.link?.startsWith('http')).slice(0, max).map(n => ({
      id: n.uuid || n.link, headline: n.title, url: n.link, source: n.publisher || 'Yahoo Finance',
      datetime: (n.providerPublishTime || Date.now() / 1000) * 1000, sym,
      image: n.thumbnail?.resolutions?.find(x => x.width <= 200)?.url || n.thumbnail?.resolutions?.[0]?.url || undefined,
    }));
  } catch { return []; }
}
// Deutsche Schlagzeilen über Google News (RSS, ohne Schlüssel). Titel enden mit „ - Quelle“.
async function googleNews(query, sym, max = 8) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=de&gl=DE&ceid=DE:de`;
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' } }).catch(() => null);
  if (!r?.ok) return [];
  const xml = await r.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, max * 2).map(([, it]) => {
    const g = tag => decode(it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || '');
    let title = g('title'); const src = g('source');
    if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
    return { id: g('link'), headline: title.trim(), url: g('link'), source: src || 'Google News', datetime: Date.parse(g('pubDate')) || Date.now(), sym, lang: 'de' };
  }).filter(n => n.headline && n.url.startsWith('http') && Date.now() - n.datetime < 14 * 864e5).slice(0, max);
}
// gleiche Meldung von mehreren Seiten (leicht anderer Titel) nur einmal
const normT = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 3).slice(0, 6).join(' ');
function dedupe(list) {
  const seenU = new Set(), seenT = new Set();
  return list.filter(n => { const t = normT(n.headline); if (seenU.has(n.url) || (t && seenT.has(t))) return false; seenU.add(n.url); seenT.add(t); return true; });
}
// passt die Meldung wirklich zu dem Wert? (Yahoo liefert sonst oft allgemeine Marktberichte)
const nameWords = sym => { const n = (META[sym]?.name || '').replace(/\(.*?\)|\b(Inc|Corp|AG|SE|plc|Co|Ltd|Group|Holding|Holdings|N\.V\.)\b\.?/gi, '').trim(); return [sym.replace(/\..*$/, ''), ...n.split(/[\s-]+/).filter(w => w.length >= 3).slice(0, 2)].map(w => w.toLowerCase()); };
const relevant = (n, sym) => { const h = n.headline.toLowerCase(); return nameWords(sym).some(w => w.length >= 2 && new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(h)); };
async function newsFor(sym) {
  let list = (await searchNews(sym, 8)).map(n => ({ ...n, lang: 'en' }));
  if (list.length < 3 && !/[\^=]/.test(sym)) list = [...list, ...(await rss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(sym)}&region=US&lang=en-US`, sym, 6)).map(n => ({ ...n, lang: 'en' }))];
  const en = list; list = list.filter(n => relevant(n, sym));
  // deutsche Meldungen zur Firma (bei ETFs, Devisen und Indizes nicht sinnvoll)
  const kind = META[sym]?.kind;
  if (!['ETF', 'FX', 'IDX'].includes(kind) && META[sym]?.name) {
    const name = META[sym].name.replace(/\(.*?\)/g, '').trim();
    const de = await googleNews(kind === 'CRYPTO' ? `${name} Kurs` : `"${name}" Aktie`, sym, 10);
    list = [...de.filter(n => relevant(n, sym)), ...list];
    await sleep(250);
  }
  // zu wenig Passendes gefunden: dann doch die allgemeinen Meldungen zeigen statt gar nichts
  if (list.length < 2) list = [...list, ...en.slice(0, 4)];
  // automatisch erzeugte Meldungen („über 20-Tage-Linie“) nur, wenn es sonst nichts gibt
  const good = list.filter(n => !isNoise(n.headline)); if (good.length) list = good;
  return dedupe(list.sort((a, b) => b.datetime - a.datetime)).slice(0, 10);
}

// gleichzeitig, aber höflich (max. n Anfragen parallel)
async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

// ---------- Lauf ----------
await mkdir('data/history', { recursive: true });
const quotes = { ...(prev.quotes || {}) };
let ok = 0, hist = 0, fail = [];
await pool(symbols, 6, async s => {
  try {
    const q = await quote(s);
    const daily = q._daily; delete q._daily;
    quotes[s] = q; ok++;
    try { if (await history(s, daily)) hist++; } catch (e) { console.warn('Historie', s, e.message); }
  } catch (e) { fail.push(s); console.warn(e.message); }
});
// nicht mehr beobachtete Werte entfernen
for (const k of Object.keys(quotes)) if (!symbols.includes(k)) delete quotes[k];

const general = await Promise.all([
  // deutsch: Börse & Märkte
  googleNews('Börse DAX Aktien', null, 20),
  rss('https://www.tagesschau.de/wirtschaft/finanzen/index~rss2.xml', null, 12).then(l => l.map(n => ({ ...n, source: 'tagesschau', lang: 'de' }))),
  rss('https://finance.yahoo.com/news/rssindex', null, 15),
  ...['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'SAP.DE', 'SIE.DE', 'ALV.DE', 'RHM.DE', 'BTC-USD']
    .map(s => rss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${s}&region=US&lang=en-US`, s, 5)
      // der Feed enthält viel Allgemeines: nur zuordnen, wenn die Firma wirklich vorkommt
      .then(l => l.map(n => (relevant(n, s) ? n : { ...n, sym: null })))),
]);
const seen = new Set();
const news = dedupe(general.flat().map(n => ({ lang: 'en', ...n })).filter(n => !seen.has(n.url) && seen.add(n.url)).sort((a, b) => b.datetime - a.datetime)).slice(0, 80);

await writeFile('data/markets.json', JSON.stringify({ updated: Date.now(), source: 'yahoo', quotes, news: news.length ? news : prev.news || [] }));

// News je Wert (seltener, damit das Repo klein bleibt)
const oldNews = await readJson('data/stocknews.json', { updated: 0, items: {} });
let newsCount = 0;
if (Date.now() - (oldNews.updated || 0) > NEWS_MAX_AGE || process.env.FORCE_NEWS) {
  const items = { ...(oldNews.items || {}) };
  const targets = symbols.filter(s => !/^EURUSD/.test(s));
  await pool(targets, 4, async s => { const l = await newsFor(s); if (l.length) { items[s] = l; newsCount++; } });
  for (const k of Object.keys(items)) if (!symbols.includes(k)) delete items[k];
  await writeFile('data/stocknews.json', JSON.stringify({ updated: Date.now(), items }));
}

// ---------- Quartalszahlen-Termine (Nasdaq-Kalender, nur US-Börsen) für die nächsten 6 Wochen ----------
const EARN_MAX_AGE = 12 * 3600e3;
const oldEarn = await readJson('data/earnings.json', { updated: 0, items: {} });
let earnCount = 0;
if (Date.now() - (oldEarn.updated || 0) > EARN_MAX_AGE || process.env.FORCE_EARN) {
  const want = new Set(symbols), items = {}, today = new Date();
  const days = [];
  for (let i = 0; i < 46; i++) { const d = new Date(today.getTime() + i * DAY * 1000); if (d.getUTCDay() % 6) days.push(d.toISOString().slice(0, 10)); }
  let okDays = 0;
  await pool(days, 3, async date => {
    try {
      const r = await fetch(`https://api.nasdaq.com/api/calendar/earnings?date=${date}`, { headers: { Accept: 'application/json, text/plain, */*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36' } });
      if (!r.ok) return;
      okDays++;
      for (const row of (await r.json())?.data?.rows || []) {
        const sym = String(row.symbol || '').trim().replace('/', '-');
        if (!want.has(sym) || items[sym]) continue;
        const raw = String(row.epsForecast || ''), v = parseFloat(raw.replace(/[^0-9.]/g, ''));
        items[sym] = { date, time: /after/.test(row.time) ? 'after' : /pre/.test(row.time) ? 'pre' : '', quarter: row.fiscalQuarterEnding || '', eps: Number.isFinite(v) ? (/\(|-/.test(raw) ? -v : v) : null };
        earnCount++;
      }
    } catch (e) { console.warn('Quartalszahlen', date, e.message); }
  });
  if (okDays >= days.length / 2) await writeFile('data/earnings.json', JSON.stringify({ updated: Date.now(), items }));
  else console.warn('Quartalszahlen: zu wenige Tage geladen', okDays);
}

console.log(`${ok}/${symbols.length} Kurse, ${hist} Historien neu, ${news.length} News, News je Wert: ${newsCount}, Quartalszahlen: ${earnCount}${fail.length ? `, fehlgeschlagen: ${fail.join(' ')}` : ''}`);

