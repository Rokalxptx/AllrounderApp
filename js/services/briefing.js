// Kurzes Börsen-Briefing aus den vorhandenen Kursen, News und deinem Depot
import { state } from '../store.js';
import { fmtNum, dkey, addDays } from '../util.js';
import { depot, privacyOn, myEarnings, earnTimeTxt } from './stocks.js';

const sign = n => (n >= 0 ? '+' : '−') + fmtNum(Math.abs(n), Math.abs(n) >= 10 ? 1 : 2);
const pctTxt = n => `${sign(n)}\u00a0%`;
const label = (sym, q) => (q?.name && q.name !== sym ? q.name.replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Common Stock|Sponsored ADR|SE|AG|Ltd\.?|plc|Holdings|Platforms|Class [A-C])\b\.?/gi, '').trim() || sym : sym);

// US-Börse (NYSE): Mo–Fr 15:30–22:00 Uhr deutscher Zeit
let BERLIN_FMT = null;
export function marketOpen(d = new Date()) {
  const p = (BERLIN_FMT ||= new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false })).formatToParts(d);
  const wd = p.find(x => x.type === 'weekday').value, h = Number(p.find(x => x.type === 'hour').value), m = Number(p.find(x => x.type === 'minute').value);
  const mins = h * 60 + m;
  return !['Sa', 'So'].includes(wd.replace('.', '')) && mins >= 930 && mins < 1320;
}

export function buildBriefing() {
  const s = state.stocks, Q = s.quotes || {};
  const idx = ['^GDAXI', 'SPY', 'QQQ'].map(k => ({ k, q: Q[k] })).filter(x => x.q);
  const avg = idx.length ? idx.reduce((a, x) => a + x.q.pct, 0) / idx.length : null;

  let headline = 'Märkte im Überblick', tone = '';
  if (avg != null) {
    // DAX und USA laufen auseinander: „Leichte Verluste“ neben einem DAX im Plus wäre irreführend
    const mixed = idx.some(x => x.q.pct > 0.1) && idx.some(x => x.q.pct < -0.1);
    if (mixed && Math.abs(avg) < 1.5) headline = 'Gemischtes Bild an den Börsen';
    else if (avg >= 1.5) { headline = 'Starker Tag an den Börsen'; tone = 'up'; }
    else if (avg >= 0.3) { headline = 'Freundlicher Handel'; tone = 'up'; }
    else if (avg > -0.3) { headline = 'Börsen treten auf der Stelle'; }
    else if (avg > -1.5) { headline = 'Leichte Verluste'; tone = 'down'; }
    else { headline = 'Schwacher Tag an den Börsen'; tone = 'down'; }
  }

  const items = [];
  if (idx.length) items.push({ icon: 'chart', text: idx.map(x => `${label(x.k, x.q)} <b class="${x.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(x.q.pct)}</b>`).join(' · ') });

  const spy = Q.SPY;
  if (spy?.weekPct != null) items.push({ icon: 'calendar', text: `Auf Wochensicht liegt der S&P 500 <b class="${spy.weekPct >= 0 ? 'up' : 'down'}">${pctTxt(spy.weekPct)}</b>.` });

  const wl = s.watchlist.map(k => ({ k, q: Q[k] })).filter(x => x.q && !['SPY', 'QQQ', '^GDAXI'].includes(x.k));
  if (wl.length >= 2) {
    const sorted = [...wl].sort((a, b) => b.q.pct - a.q.pct);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    items.push({ icon: 'trend', text: `${best.q.pct < 0 ? 'Am besten gehalten in deiner Watchlist' : 'Stärkster Wert deiner Watchlist'}: <b>${label(best.k, best.q)}</b> <b class="${best.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(best.q.pct)}</b>. ${worst.q.pct >= 0 ? 'Alle im Plus, am wenigsten' : best.q.pct < 0 ? 'Alle im Minus, am stärksten unten' : 'Schwächster'}: <b>${label(worst.k, worst.q)}</b> <b class="${worst.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(worst.q.pct)}</b>.` });
  }
  const big = wl.filter(x => Math.abs(x.q.pct) >= 3);
  if (big.length) items.push({ icon: 'flame', text: `Große Bewegung heute: ${big.map(x => `${label(x.k, x.q)} <b class="${x.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(x.q.pct)}</b>`).join(', ')}.` });

  const near = wl.filter(x => x.q.high52 && x.q.price >= x.q.high52 * 0.97);
  const low = wl.filter(x => x.q.low52 && x.q.price <= x.q.low52 * 1.03);
  if (near.length) items.push({ icon: 'star', text: `Nahe am 52-Wochen-Hoch: ${near.map(x => label(x.k, x.q)).join(', ')}.` });
  if (low.length) items.push({ icon: 'target', text: `Nahe am 52-Wochen-Tief: ${low.map(x => label(x.k, x.q)).join(', ')}.` });

  const d = depot();
  if (d.pos.length) items.push({ icon: 'briefcase', text: privacyOn()
    ? `Dein Depot heute: <b class="${d.day >= 0 ? 'up' : 'down'}">${pctTxt(d.dayPct)}</b>. Seit Kauf: <b class="${d.pl >= 0 ? 'up' : 'down'}">${pctTxt(d.plPct)}</b>.`
    : `Dein Depot heute: <b class="${d.day >= 0 ? 'up' : 'down'}">${sign(d.day)} ${d.cur}</b> (${pctTxt(d.dayPct)}). Seit Kauf: <b class="${d.pl >= 0 ? 'up' : 'down'}">${sign(d.pl)} ${d.cur}</b>.` });

  // Quartalszahlen deiner Werte heute oder morgen
  const k0 = dkey(new Date()), k1 = dkey(addDays(new Date(), 1));
  const earn = myEarnings(2).filter(e => e.date === k0 || e.date === k1);
  if (earn.length) items.push({ icon: 'calendar', text: `Quartalszahlen: ${earn.slice(0, 4).map(e => `<b>${label(e.sym, Q[e.sym])}</b> ${e.date === k0 ? 'heute' : 'morgen'}${e.time ? ` ${earnTimeTxt(e.time)}` : ''}`).join(', ')}.` });

  const btc = Q['BTC-USD'];
  if (btc) items.push({ icon: 'coin', text: `Bitcoin steht bei ${fmtNum(btc.price, 0)} $ (<b class="${btc.pct >= 0 ? 'up' : 'down'}">${pctTxt(btc.pct)}</b>${btc.weekPct != null ? `, Woche ${pctTxt(btc.weekPct)}` : ''}).` });

  // Top-News: zuerst Meldungen zu deinen Werten
  const news = [...(s.news || [])].sort((a, b) => (s.watchlist.includes(b.sym) - s.watchlist.includes(a.sym)) || b.datetime - a.datetime).slice(0, 3);

  return { headline, tone, items, news, open: marketOpen(), updated: s.lastUpdate };
}
