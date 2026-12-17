// Läuft per GitHub Action alle 2 Stunden (12× täglich) und schreibt data/markets.json.
// Keine API-Schlüssel nötig: Kurse und Schlagzeilen von Yahoo Finance (serverseitig, daher kein CORS-Problem).
import { readFile, writeFile } from 'node:fs/promises';

const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; HubMarkets/1.0)' };
const NAMES = { SPY: 'S&P 500', QQQ: 'Nasdaq 100', 'BTC-USD': 'Bitcoin', '^GDAXI': 'DAX' };
const watch = JSON.parse(await readFile('data/watchlist.json', 'utf8'));
const universe = JSON.parse(await readFile('data/universe.json', 'utf8'));
const NAME_DE = Object.fromEntries(universe.map(([s, n]) => [s, n]));
const symbols = [...new Set([...watch, ...universe.map(u => u[0])])];
let prev = {};
try { prev = JSON.parse(await readFile('data/markets.json', 'utf8')); } catch { /* erstes Mal */ }

async function quote(sym) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=1mo&interval=1d`, { headers: UA });
  if (!r.ok) throw new Error(`${sym}: ${r.status}`);
  const res = (await r.json()).chart?.result?.[0];
  const m = res?.meta;
  if (!m?.regularMarketPrice) throw new Error(`${sym}: keine Daten`);
  const closes = (res.indicators?.quote?.[0]?.close || []).filter(x => x != null);
  const price = m.regularMarketPrice;
  // Vortag: vorletzter Schlusskurs der 5-Tage-Reihe (sonst previousClose)
  const prevClose = closes.length >= 2 ? closes[closes.length - 2] : (m.previousClose ?? m.chartPreviousClose ?? price);
  const weekBase = closes.length >= 6 ? closes[closes.length - 6] : closes[0];
  const monthBase = closes[0];
  const change = price - prevClose;
  return {
    price, change, pct: prevClose ? change / prevClose * 100 : 0,
    weekPct: weekBase ? (price - weekBase) / weekBase * 100 : null,
    monthPct: monthBase ? (price - monthBase) / monthBase * 100 : null,
    spark: closes.slice(-22).map(x => Math.round(x * 100) / 100),
    currency: m.currency || 'USD',
    high52: m.fiftyTwoWeekHigh ?? null, low52: m.fiftyTwoWeekLow ?? null,
    name: NAMES[sym] || NAME_DE[sym] || m.shortName || sym, t: (m.regularMarketTime || Date.now() / 1000) * 1000,
  };
}

const decode = s => s.replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
async function rss(url, sym = null) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) return [];
  const xml = await r.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 8).map(([, it]) => {
    const g = tag => decode(it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`))?.[1] || '');
    return { id: g('link'), headline: g('title'), url: g('link'), source: g('source') || 'Yahoo Finance', datetime: Date.parse(g('pubDate')) || Date.now(), sym };
  }).filter(n => n.headline && n.url.startsWith('http'));
}

const quotes = { ...(prev.quotes || {}) };
for (let i = 0; i < symbols.length; i += 8) {
  await Promise.all(symbols.slice(i, i + 8).map(async s => { try { quotes[s] = await quote(s); } catch (e) { console.warn(e.message); } }));
}
const lists = await Promise.all([
  rss('https://finance.yahoo.com/news/rssindex'),
  ...[...new Set([...watch, 'GOOGL', 'AMZN', 'META', 'TSLA', 'SAP.DE', 'SIE.DE', 'ALV.DE', 'RHM.DE'])].filter(s => !/[-^=]/.test(s)).slice(0, 18).map(s => rss(`https://feeds.finance.yahoo.com/rss/2.0/headline?s=${s}&region=US&lang=en-US`, s)),
]);
const seen = new Set();
const news = lists.flat().filter(n => !seen.has(n.url) && seen.add(n.url)).sort((a, b) => b.datetime - a.datetime).slice(0, 60);

await writeFile('data/markets.json', JSON.stringify({ updated: Date.now(), source: 'yahoo', quotes, news: news.length ? news : prev.news || [] }, null, 1));
console.log(`${Object.keys(quotes).length} Kurse, ${news.length} News`);
