// Kurzes Börsen-Briefing aus den vorhandenen Kursen, News und deinem Depot
import { state } from '../store.js';
import { fmtNum } from '../util.js';

const sign = n => (n >= 0 ? '+' : '−') + fmtNum(Math.abs(n), Math.abs(n) >= 10 ? 1 : 2);
const pctTxt = n => `${sign(n)}\u00a0%`;
const label = (sym, q) => (q?.name && q.name !== sym ? q.name.replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Common Stock|Sponsored ADR|SE|AG|Ltd\.?|plc|Holdings|Platforms|Class [A-C])\b\.?/gi, '').trim() || sym : sym);

// US-Börse (NYSE): Mo–Fr 15:30–22:00 Uhr deutscher Zeit
export function marketOpen(d = new Date()) {
  const p = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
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
    if (avg >= 1.5) { headline = 'Starker Tag an den Börsen'; tone = 'up'; }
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
    items.push({ icon: 'trend', text: `Stärkster Wert deiner Watchlist: <b>${label(best.k, best.q)}</b> <b class="${best.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(best.q.pct)}</b>. Schwächster: <b>${label(worst.k, worst.q)}</b> <b class="${worst.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(worst.q.pct)}</b>.` });
  }
  const big = wl.filter(x => Math.abs(x.q.pct) >= 3);
  if (big.length) items.push({ icon: 'flame', text: `Große Bewegung heute: ${big.map(x => `${label(x.k, x.q)} <b class="${x.q.pct >= 0 ? 'up' : 'down'}">${pctTxt(x.q.pct)}</b>`).join(', ')}.` });

  const near = wl.filter(x => x.q.high52 && x.q.price >= x.q.high52 * 0.97);
  const low = wl.filter(x => x.q.low52 && x.q.price <= x.q.low52 * 1.03);
  if (near.length) items.push({ icon: 'star', text: `Nahe am 52-Wochen-Hoch: ${near.map(x => label(x.k, x.q)).join(', ')}.` });
  if (low.length) items.push({ icon: 'target', text: `Nahe am 52-Wochen-Tief: ${low.map(x => label(x.k, x.q)).join(', ')}.` });

  const h = s.holdings || {};
  const pos = Object.entries(h).filter(([k, x]) => x.qty > 0 && Q[k]);
  if (pos.length) {
    const day = pos.reduce((a, [k, x]) => a + Q[k].change * x.qty, 0);
    const val = pos.reduce((a, [k, x]) => a + Q[k].price * x.qty, 0);
    const pl = pos.reduce((a, [k, x]) => a + (Q[k].price - x.price) * x.qty, 0);
    items.push({ icon: 'dumbbell', text: `Dein Depot heute: <b class="${day >= 0 ? 'up' : 'down'}">${sign(day)} $</b> (${pctTxt(val - day ? day / (val - day) * 100 : 0)}). Seit Kauf: <b class="${pl >= 0 ? 'up' : 'down'}">${sign(pl)} $</b>.` });
  }

  const btc = Q['BTC-USD'];
  if (btc) items.push({ icon: 'sparkle', text: `Bitcoin steht bei ${fmtNum(btc.price, 0)} $ (<b class="${btc.pct >= 0 ? 'up' : 'down'}">${pctTxt(btc.pct)}</b>${btc.weekPct != null ? `, Woche ${pctTxt(btc.weekPct)}` : ''}).` });

  // Top-News: zuerst Meldungen zu deinen Werten
  const news = [...(s.news || [])].sort((a, b) => (s.watchlist.includes(b.sym) - s.watchlist.includes(a.sym)) || b.datetime - a.datetime).slice(0, 3);

  return { headline, tone, items, news, open: marketOpen(), updated: s.lastUpdate };
}
