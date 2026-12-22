// Aktien: Überblick · Watchlist · Entdecken · News, dazu eine eigene Seite je Wert (#/stocks?s=SYMBOL)
import { newsGroups } from './newsui.js';
import { markRead, dedupeNews } from '../services/news.js';
import { state, save } from '../store.js';
import { esc, fmtNum, timeAgo, on, dkey, relDay, fmtDate } from '../util.js';
import { toast, tip, longPress, actionMenu, openSheet } from '../ui.js';
import { refresh, cameFrom, replaceRoute, refreshBg } from '../app.js';
import { icon, badge } from '../icons.js';
import {
  refreshStocks, getUniverse, universeNow, giants, syncGiants, fmtCap, TRILLION, privacyOn, amt, curSym, quoteCur, depot, toEur, POPULAR,
  loadHistory, historyNow, historyTried, loadStockNews, stockNewsNow, newsForSym, lotsOf, setLots, isDust,
  loadEarnings, earningsNow, myEarnings, earnTimeTxt,
  taxYear, dividendInfo, divTTM, plansOf, nextPlanDate, eurAt, roundPx, dayWord, dayChange, quoteDay, pendingSplit, applySplit, heldBefore, feedInfo,
} from '../services/stocks.js';
import { briefingHtml } from './briefingCard.js';
import { marketStatus } from '../services/markethours.js';
import { depotSeries, benchSeries, seriesNeeds } from '../services/depotseries.js';
import { depotScore, scoreTrend, gradeTxt } from '../services/depotscore.js';

let loading = false;
let newsN = 10;
let query = '';
let symFilter = '';
let editMode = false;
let viewEl = null;
const drafts = {}; // angefangene Eingaben im Bestand-Formular (überleben ein Neuzeichnen)

const TABS = [['overview', 'Überblick'], ['watch', 'Watchlist'], ['discover', 'Entdecken'], ['news', 'News']];
const RANGES = [['d', '1T'], ['w', '1W'], ['m', '1M'], ['y', '1J']];
const RANGE_TXT = { d: 'heute', w: 'in 1 Woche', m: 'in 1 Monat', y: 'in 1 Jahr' };
const SORTS = [['own', 'Eigene Reihenfolge'], ['up', 'Gewinner zuerst'], ['down', 'Verlierer zuerst'], ['cap', 'Größte Firmen zuerst'], ['name', 'Name A–Z'], ['value', 'Mein Bestand zuerst']];
const CHART_RANGES = ['1T', '1W', '1M', '6M', '1J', '5J'];
const CHART_TXT = { '1T': 'heute', '1W': 'in 1 Woche', '1M': 'in 1 Monat', '6M': 'in 6 Monaten', '1J': 'in 1 Jahr', '5J': 'in 5 Jahren' };
const KIND = { US: 'Aktie', DE: 'Aktie', ETF: 'ETF', IDX: 'Index', CRYPTO: 'Krypto', FX: 'Devisen', CMD: 'Rohstoff' };
const NO_SUGGEST = new Set(['SAP', 'EURUSD=X']); // SAP doppelt (US-Version), Devisen sind keine Anlage
const INDEX_TILES = [['^GDAXI', 'DAX'], [['^GSPC', 'SPY'], 'S&P 500'], [['^NDX', 'QQQ'], 'Nasdaq 100'], ['^STOXX50E', 'Euro Stoxx 50'], ['BTC-USD', 'Bitcoin'], ['GC=F', 'Gold'], ['EURUSD=X', 'Euro/Dollar']];

const S = () => state.stocks;
const prefs = () => {
  const p = (S().view ||= {});
  p.tab ||= 'overview'; p.range ||= 'd'; p.layout ||= 'list'; p.depot ||= '1M'; p.sort ||= 'own'; p.chart ||= '1T'; p.cat ||= 'Beliebt'; p.src ||= 'mine'; p.sec ||= ''; if (p.group == null) p.group = true;
  if (!TABS.some(([k]) => k === p.tab)) p.tab = 'overview';
  if (!RANGES.some(([k]) => k === p.range)) p.range = 'd';
  return p;
};
let uniMap = null, uniSrc = null;
const uni = sym => { const U = universeNow(); if (U !== uniSrc) { uniSrc = U; uniMap = new Map(U.map(x => [x.sym, x])); } return uniMap.get(sym); };
const routeSym = () => { const m = location.hash.match(/[?&]s=([^&]+)/); return m ? decodeURIComponent(m[1]) : null; };
export const detailHref = sym => `#/stocks?s=${encodeURIComponent(sym)}`;

// Universum nachladen und dann einmal neu zeichnen (Namen, Branchen, Vorschläge)
// nachgeladene Daten (Verlauf, Termine, News, Werte-Liste) kommen oft kurz nacheinander: nur einmal neu zeichnen
let soonT = null;
const soonRefresh = () => { clearTimeout(soonT); soonT = setTimeout(() => { soonT = null; refreshBg('stocks'); }, 120); };
getUniverse().then(() => setTimeout(() => { if (location.hash.startsWith('#/stocks')) soonRefresh(); }, 0));

// ---------- Formatierung ----------
// Kurzer Anzeigename: "Apple Inc." → "Apple"
export const shortName = (sym, q) => {
  const n = uni(sym)?.name || q?.name || sym;
  return n.replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Common Stock|Sponsored ADR|Ltd\.?|plc|Holdings|Class [A-C])\b\.?/gi, '').trim() || sym;
};
const kindOf = sym => uni(sym)?.kind || (sym.startsWith('^') ? 'IDX' : /-USD$/.test(sym) ? 'CRYPTO' : /=X$/.test(sym) ? 'FX' : /=F$/.test(sym) ? 'CMD' : /\.DE$/.test(sym) ? 'DE' : 'US');
const sectorOf = sym => uni(sym)?.sector || '';
const isPoints = sym => sym.startsWith('^');
const exch = e => (['CCC', 'CCY'].includes(e) ? null : e); // Krypto/Devisen: keine echte Börse
const digits = v => Math.abs(v) >= 10000 ? 0 : Math.abs(v) < 2 ? 4 : 2;
const fmtPx = v => fmtNum(v, digits(v));
const unit = sym => isPoints(sym) ? 'Pkt.' : curSym(quoteCur(sym));
const QF = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 4 });
const fmtQty = n => QF.format(Math.abs(n));
const money = (v, sym) => `${fmtPx(v)}\u00a0${unit(sym)}`;
// derselbe Kurs in der anderen Währung (Dollar ↔ Euro) über den EUR/USD-Kurs
const altPx = (v, sym) => {
  const r = S().quotes['EURUSD=X']?.price, c = quoteCur(sym);
  if (!r || v == null || isPoints(sym) || sym.endsWith('=X')) return '';
  return c === 'USD' ? `≈\u00a0${fmtPx(v / r)}\u00a0€` : c === 'EUR' ? `≈\u00a0${fmtPx(v * r)}\u00a0$` : '';
};
const signPct = n => n == null || !Number.isFinite(n) ? '–' : `${n >= 0 ? '+' : '−'}${fmtNum(Math.abs(n))}\u00a0%`;
const signNum = (n, d = 2) => `${n >= 0 ? '+' : '−'}${fmtNum(Math.abs(n), d)}`;
const tone = n => n == null || !Number.isFinite(n) ? '' : n >= 0 ? 'up' : 'down';
const fmtBig = n => n == null ? '–' : n >= 1e9 ? `${fmtNum(n / 1e9, 1)}\u00a0Mrd.` : n >= 1e6 ? `${fmtNum(n / 1e6, 1)}\u00a0Mio.` : n >= 1e4 ? `${fmtNum(n / 1e3, 0)}\u00a0Tsd.` : fmtNum(n, 0);
const hue = sym => [...sym].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
// Farbe einer Depot-Position: gleichmäßig über den Farbkreis verteilt, damit sich auch Nachbarn unterscheiden
const posHue = sym => { const i = Object.keys(S().holdings || {}).sort().indexOf(sym); return i < 0 ? hue(sym) : Math.round((215 + i * 137.5) % 360); };
const pctOf = (q, r) => !q ? null : r === 'w' ? q.weekPct : r === 'm' ? q.monthPct : r === 'y' ? q.yearPct : q.pct;
const fmtTime = ms => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const DAY_F = [new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }), new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })];
const fmtDay = (ms, year = true) => DAY_F[year ? 0 : 1].format(new Date(ms));

function logo(sym, cls = '') {
  const t = sym.replace(/^\^/, '').replace(/[-.=].*$/, '').slice(0, sym.startsWith('^') ? 3 : 4);
  return `<span class="slogo ${cls}" style="--h:${hue(sym)}">${esc(t.length > 3 ? t.slice(0, 2) : t)}</span>`;
}

// Mini-Linie; base = gestrichelte Linie (z. B. Vortagesschluss)
function spark(vals, { w = 72, h = 28, up, base } = {}) {
  if (!vals || vals.length < 2) return `<svg class="spark" width="${w}" height="${h}" aria-hidden="true"></svg>`;
  const all = base != null ? [...vals, base] : vals;
  const min = Math.min(...all), max = Math.max(...all), r = max - min || 1;
  const y = v => (h - 2 - (v - min) / r * (h - 4)).toFixed(1);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${y(v)}`).join(' ');
  const pos = up ?? vals[vals.length - 1] >= vals[0];
  return `<svg class="spark ${pos ? 'up' : 'down'}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${base != null ? `<line x1="0" x2="${w}" y1="${y(base)}" y2="${y(base)}" class="spark-base" vector-effect="non-scaling-stroke"/>` : ''}<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
// Verlauf passend zum Zeitraum der Liste
function sparkFor(q, r) {
  if (!q) return null;
  if (r === 'd') return q.day?.c?.length > 1 ? q.day.c : null;
  if (r === 'w') return q.week?.c?.length > 1 ? q.week.c : q.spark?.slice(-6);
  if (r === 'y') return q.sparkY?.length > 1 ? q.sparkY : q.spark;
  return q.spark;
}
const sparkHtml = (q, r, o = {}) => spark(sparkFor(q, r), { ...o, up: (pctOf(q, r) ?? 0) >= 0, base: r === 'd' && q?.day?.c?.length > 1 ? q.prevClose : undefined });

// ---------- Bausteine ----------
function row(sym, r, { add = false, edit = false, i = 0, n = 0, reason = '' } = {}) {
  const s = S(), q = s.quotes[sym], hold = s.holdings?.[sym], p = pctOf(q, r);
  const al = s.alerts?.[sym], alert = al && ((al.above && !al.firedAbove) || (al.below && !al.firedBelow));
  const inList = s.watchlist.includes(sym);
  const sub = reason || [sym, q?.marketCap >= TRILLION ? fmtCap(q.marketCap) : '', hold?.qty && !privacyOn() ? `${fmtQty(hold.qty)} Stk` : ''].filter(Boolean).join(' · ');
  const tail = edit
    ? `<div class="srow-edit"><button class="icon-btn" data-mv="-1" data-sym="${esc(sym)}" ${i === 0 ? 'disabled' : ''} aria-label="Nach oben">${icon('arrowup', 17)}</button><button class="icon-btn" data-mv="1" data-sym="${esc(sym)}" ${i === n - 1 ? 'disabled' : ''} aria-label="Nach unten">${icon('arrowdown', 17)}</button><button class="icon-btn danger" data-rmw="${esc(sym)}" aria-label="${esc(shortName(sym, q))} entfernen">${icon('trash', 17)}</button></div>`
    : `${q ? sparkHtml(q, r) : ''}
    <div class="sval">${q ? `<b>${money(q.price, sym)}</b>${altPx(q.price, sym) ? `<span class="alt-px">${altPx(q.price, sym)}</span>` : ''}<span class="pill ${tone(p)}" data-cycle>${signPct(p)}</span>` : '<span class="small muted">Kurs folgt</span>'}</div>
    ${add ? (inList ? `<span class="added" title="In deiner Watchlist">${icon('check', 20)}</span>` : `<button class="icon-btn add-btn" data-add="${esc(sym)}" aria-label="${esc(shortName(sym, q))} zur Watchlist">${icon('plus', 18)}</button>`) : ''}`;
  return `<div class="srow" data-open="${esc(sym)}" role="link" tabindex="0">
    ${logo(sym)}
    <div class="sname"><b>${esc(shortName(sym, q))}</b><span class="muted small">${esc(sub)}${alert ? ` · ${icon('bell', 12)}` : ''}${s.notes?.[sym] ? ` · ${icon('note', 12)}` : ''}</span></div>
    ${tail}
  </div>`;
}

function sortedWatch(r, sort, base = S().watchlist) {
  const s = S(), list = [...base];
  const v = sym => pctOf(s.quotes[sym], r);
  const val = sym => { const h = s.holdings?.[sym], q = s.quotes[sym]; return h?.qty ? (toEur((q?.price ?? h.price) * h.qty, quoteCur(sym)) ?? (q?.price ?? h.price) * h.qty) : -1; };
  if (sort === 'up') list.sort((a, b) => (v(b) ?? -1e9) - (v(a) ?? -1e9));
  if (sort === 'down') list.sort((a, b) => (v(a) ?? 1e9) - (v(b) ?? 1e9));
  if (sort === 'name') list.sort((a, b) => shortName(a, s.quotes[a]).localeCompare(shortName(b, s.quotes[b]), 'de'));
  if (sort === 'value') list.sort((a, b) => val(b) - val(a));
  if (sort === 'cap') list.sort((a, b) => (s.quotes[b]?.marketCap || 0) - (s.quotes[a]?.marketCap || 0));
  return list;
}

// Zusammenfassung: wie viele im Plus/Minus, Durchschnitt
function breadth(list, r) {
  const vals = list.map(x => pctOf(S().quotes[x], r)).filter(v => v != null && Number.isFinite(v));
  const up = vals.filter(v => v > 0).length, down = vals.filter(v => v < 0).length;
  return { up, down, flat: vals.length - up - down, n: vals.length, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null };
}
function breadthHtml(list, r) {
  const b = breadth(list, r);
  if (!b.n) return '';
  return `<div class="breadth">
    <div class="breadth-bar" aria-hidden="true"><i class="up" style="flex:${b.up}"></i><i style="flex:${b.flat}"></i><i class="down" style="flex:${b.down}"></i></div>
    <div class="row small" style="justify-content:space-between;gap:8px"><span><b class="up">${b.up}</b> im Plus · <b class="down">${b.down}</b> im Minus</span><span class="muted">Schnitt <b class="${tone(b.avg)}">${signPct(b.avg)}</b> ${RANGE_TXT[r]}</span></div>
  </div>`;
}

// Gewinner und Verlierer über alle bekannten Werte
function marketMovers(n = 5) {
  const Q = S().quotes;
  const list = universeNow().filter(u => !['FX', 'IDX'].includes(u.kind) && !NO_SUGGEST.has(u.sym) && Q[u.sym]?.pct != null).map(u => u.sym);
  const sorted = list.sort((a, b) => Q[b].pct - Q[a].pct);
  return { up: sorted.slice(0, n).filter(x => Q[x].pct > 0), down: sorted.slice(-n).reverse().filter(x => Q[x].pct < 0) };
}

// Vorschläge: gleiche Branche wie deine Werte, dazu beliebte Titel und starke Kurse
function suggestions(n = 8) {
  const s = S(), inW = new Set(s.watchlist), hidden = new Set(s.hiddenSugg || []);
  const bySector = {};
  for (const sym of s.watchlist) { const sec = sectorOf(sym); if (sec && !['Index', 'Devisen'].includes(sec)) (bySector[sec] ||= []).push(sym); }
  const cands = universeNow().filter(u => !inW.has(u.sym) && !hidden.has(u.sym) && !NO_SUGGEST.has(u.sym) && !['FX', 'IDX'].includes(u.kind));
  const scored = cands.map(u => {
    const q = s.quotes[u.sym], pop = POPULAR.indexOf(u.sym), mates = bySector[u.sector] || [];
    let score = mates.length * 10 + (pop >= 0 ? 9 - pop / 2 : 0) + (q?.monthPct != null ? Math.max(-3, Math.min(4, q.monthPct / 4)) : -2);
    let reason = mates.length ? `${u.sector} wie ${shortName(mates[0], s.quotes[mates[0]])}` : pop >= 0 ? 'Beliebt' : q?.monthPct > 8 ? `${signPct(q.monthPct)} im Monat` : u.sector;
    return { sym: u.sym, sector: u.sector, score, reason };
  }).sort((a, b) => b.score - a.score);
  const out = [], perSec = {};
  for (const c of scored) {
    if ((perSec[c.sector] || 0) >= 3) continue;
    perSec[c.sector] = (perSec[c.sector] || 0) + 1;
    out.push(c);
    if (out.length >= n) break;
  }
  return out;
}
function suggestHtml(title = 'Vorschläge für dich') {
  const list = suggestions(8);
  if (!list.length) return '';
  const Q = S().quotes;
  return `<section class="card sugg-card"><div class="card-head"><h2>${badge('sparkle', 'amber')}${title}</h2><span class="muted small">Mit + hinzufügen</span></div>
    <div class="sugg">${list.map(c => { const q = Q[c.sym]; return `<div class="sugg-item" data-open="${esc(c.sym)}" role="link" tabindex="0">
      <button class="sugg-x" data-hide="${esc(c.sym)}" aria-label="Vorschlag ausblenden">${icon('x', 13)}</button>
      <div class="row" style="gap:8px;align-items:center">${logo(c.sym, 'sm')}<div class="sname"><b>${esc(shortName(c.sym, q))}</b><span class="muted small">${esc(c.reason)}</span></div></div>
      ${q ? `<div class="sugg-px"><b>${money(q.price, c.sym)}</b><span class="small ${tone(q.monthPct)}" title="Veränderung in 1 Monat">1M ${signPct(q.monthPct)}</span></div>${spark(q.spark, { w: 132, h: 30, up: (q.monthPct ?? 0) >= 0 })}` : '<div class="small muted" style="margin:10px 0">Kurs folgt</div>'}
      <button class="btn sm sugg-add" data-add="${esc(c.sym)}">${icon('plus', 15)} Watchlist</button>
    </div>`; }).join('')}</div></section>`;
}

function indexStrip() {
  const Q = S().quotes;
  const tiles = INDEX_TILES.map(([syms, label]) => { const sym = [].concat(syms).find(x => Q[x]); return sym ? [sym, label] : null; }).filter(Boolean);
  if (!tiles.length) return '';
  return `<div class="idx-strip">${tiles.map(([sym, label]) => { const q = Q[sym]; return `
    <div class="itile" data-open="${esc(sym)}" role="link" tabindex="0"><div class="meta">${esc(label)}</div>
      <div class="px">${fmtPx(q.price)}</div>
      <div class="row" style="justify-content:space-between;align-items:center;gap:6px"><span class="small ${tone(q.pct)}" style="font-weight:700">${signPct(q.pct)}</span>${sparkHtml(q, q.day?.c?.length > 1 ? 'd' : 'm', { w: 56, h: 22 })}</div></div>`; }).join('')}</div>`;
}

const DEPOT_RANGES = [['1T', 'day'], ['1W', 'week'], ['1M', 30], ['6M', 182], ['1J', 365]];
function depotChart(ser, range) {
  const w = 320, h = 70, v = ser.map(p => p.v), b = benchSeries(ser, range);
  const all = b ? [...v, ...b] : v, min = Math.min(...all), max = Math.max(...all), r = max - min || 1;
  const pts = a => a.map((x, i) => `${(i / (a.length - 1) * w).toFixed(1)},${(h - 2 - (x - min) / r * (h - 4)).toFixed(1)}`).join(' ');
  const up = v[v.length - 1] >= v[0];
  const dp = (v[v.length - 1] / v[0] - 1) * 100, bp = b ? (b[b.length - 1] / b[0] - 1) * 100 : null;
  return `<svg class="spark depot-spark ${up ? 'up' : 'down'}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    ${b ? `<polyline class="bench-line" points="${pts(b)}" fill="none" stroke-width="1.4" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : ''}
    <polyline points="${pts(v)}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
    ${b ? `<div class="bench-leg small"><span><i class="lg-dep ${up ? 'up' : 'down'}"></i>Dein Depot <b class="${tone(dp)}">${signPct(dp)}</b></span><span><i class="lg-bench2"></i>MSCI World <b class="${tone(bp)}">${signPct(bp)}</b></span>
      <span class="bench-verdict ${Math.abs(dp - bp) < 0.5 ? 'muted' : tone(dp - bp)}">${Math.abs(dp - bp) < 0.5 ? 'etwa gleich auf' : dp > bp ? `${fmtNum(dp - bp, 1)} Pkt. besser` : `${fmtNum(bp - dp, 1)} Pkt. schlechter`}</span></div>` : ''}`;
}
// Dividenden-Kalender: die nächsten 12 Monate (Termine wie im Vorjahr × aktuelle Stückzahl)
let divSel = null;
const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MON_L = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
function divCalendar(priv, Q) {
  const ev = dividendInfo(366).next, now = new Date(), months = [];
  for (let i = 0; i < 12; i++) {
    const dt = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const items = ev.filter(e => e.date.startsWith(key));
    months.push({ key, m: dt.getMonth(), y: dt.getFullYear(), items, sum: items.reduce((a, e) => a + (e.eur || 0), 0) });
  }
  if (!ev.length) return '';
  const max = Math.max(...months.map(x => x.sum), 0.01);
  if (!divSel || !months.some(x => x.key === divSel)) divSel = (months.find(x => x.items.length) || months[0]).key;
  const sel = months.find(x => x.key === divSel);
  return `<div data-dcal><div class="group-label">Kalender (12 Monate)</div>
    <div class="dcal" role="tablist">${months.map(x => `<button type="button" class="dcal-m${x.key === divSel ? ' on' : ''}${x.items.length ? '' : ' empty'}" data-divm="${x.key}" role="tab" aria-selected="${x.key === divSel}" aria-label="${MON_L[x.m]} ${x.y}${priv ? '' : `: ${fmtNum(x.sum)} €`}">
      <span class="dcal-bar"><i style="height:${x.sum ? Math.max(8, x.sum / max * 100) : 0}%"></i></span><span class="dcal-l">${MON[x.m]}</span></button>`).join('')}</div>
    <div class="dcal-sel"><div class="dcal-head"><b>${MON_L[sel.m]} ${sel.y}</b>${priv ? '' : `<b class="pos-tone">${sel.sum ? `+${fmtNum(sel.sum)}\u00a0€` : '–'}</b>`}</div>
      ${sel.items.length ? `<ul class="dcal-list">${sel.items.map(e => `<li data-open="${esc(e.sym)}" role="link" tabindex="0"><span class="dcal-d">ca. ${Number(e.date.slice(8))}.</span><span class="grow">${esc(shortName(e.sym, Q[e.sym]))}</span>${e.eur != null && !priv ? `<b>+${fmtNum(e.eur)}\u00a0€</b>` : ''}</li>`).join('')}</ul>` : '<p class="small muted" style="margin:4px 0 0">In diesem Monat erwartest du keine Ausschüttung.</p>'}</div></div>`;
}
// Dividenden deines Depots (Zahlungen der letzten 12 Monate hochgerechnet)
function dividendCard() {
  const d = dividendInfo(90), priv = privacyOn(), Q = S().quotes;
  const held = Object.values(S().holdings || {}).some(h => h.qty > 0);
  if (!held) return '';
  if (!d.pos.length) return Object.values(Q).some(q => q.divs) ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('wallet', 'green')}Dividenden</h2></div>
    <p class="small muted" style="margin:0">Deine Werte haben in den letzten 12 Monaten keine Dividende gezahlt. Thesaurierende ETFs (z. B. MSCI World „Acc“) legen Ausschüttungen automatisch wieder an.</p></section>` : '';
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('wallet', 'green')}Dividenden</h2><span class="small muted">geschätzt</span></div>
    <div class="hold-sum"><div><span class="meta">Pro Jahr</span><b>${amt(`${fmtNum(d.total)}\u00a0€`)}</b></div>
      <div><span class="meta">Pro Monat</span><b>${amt(`${fmtNum(d.total / 12)}\u00a0€`)}</b></div>
      <div><span class="meta">Rendite</span><b>${d.yieldPct != null ? `${fmtNum(d.yieldPct)}\u00a0%` : '–'}</b></div></div>
    ${divCalendar(priv, Q)}
    ${d.next.length ? `<div class="group-label">Nächste Ausschüttungen</div><ul class="list earn-list">${d.next.slice(0, 6).map(e => `<li data-open="${esc(e.sym)}" role="link" tabindex="0" style="cursor:pointer">
      <div class="earn-date"><b>${esc(earnDay(e.date))}</b><span>ca.</span></div>
      <div class="grow"><div class="title">${esc(shortName(e.sym, Q[e.sym]))}</div><div class="meta">${fmtNum(e.perShare, e.perShare >= 0.1 ? 2 : 4)}\u00a0${curSym(e.cur)} je Aktie</div></div>
      ${e.eur != null ? `<b class="pos-tone">${priv ? '' : `+${fmtNum(e.eur)}\u00a0€`}</b>` : ''}</li>`).join('')}</ul>` : ''}
    <div class="group-label">Nach Wert</div><div class="pos-list">${d.pos.slice(0, 8).map(p => `<div class="pos" data-open="${esc(p.sym)}" role="link" tabindex="0">
      <i class="dot" style="background:hsl(${posHue(p.sym)} 55% 52%)"></i>
      <div class="sname"><b>${esc(shortName(p.sym, Q[p.sym]))}</b><span class="muted small">${p.n}× im Jahr · ${p.yield != null ? `${fmtNum(p.yield)}\u00a0% Rendite` : ''}</span></div>
      <div class="sval"><b>${amt(`${fmtNum(p.yearEur)}\u00a0€`)}</b><span class="small muted">pro Jahr</span></div></div>`).join('')}</div>
    <p class="small muted" style="margin:8px 0 0">Hochgerechnet aus den Zahlungen der letzten 12 Monate und deiner aktuellen Stückzahl, vor Steuern. Termine sind geschätzt (gleiches Datum wie im Vorjahr).</p></section>`;
}
// Sparerpauschbetrag: 1.000 € (verheiratet 2.000 €) Kapitalerträge pro Jahr steuerfrei
// ---------- Depot-Check: Note 1–100 mit Vorschlägen (feste Regeln, keine KI) ----------
const scoreTone = v => (v >= 70 ? 'good' : v >= 45 ? 'mid' : 'bad');
const privTxt = t => (privacyOn() ? t.replace(/\d[\d.]*\s?€/g, '•••') : t);
function tipHtml(t, r) {
  return `<li class="ds-tip tone-${t.tone}"><div class="grow"><b>${esc(t.title)}</b><span class="small muted">${esc(privTxt(t.text))}</span>
    ${t.sim ? `<span class="ds-sim small">${privacyOn() ? '' : `${esc(privTxt(t.sim.label))}: `}Note <b>${r.score}</b> → <b class="${scoreTone(t.sim.to)}">${t.sim.to}</b></span>` : ''}</div>
    ${t.sym ? `<button type="button" class="btn plain sm" data-open="${esc(t.sym)}" aria-label="${esc(r.nameOf(t.sym))} ansehen">Ansehen</button>` : ''}</li>`;
}
function scoreCard({ compact = false } = {}) {
  const r = depotScore(); if (!r) return '';
  const tr = scoreTrend(), C = 2 * Math.PI * 34;
  const ring = `<svg class="ds-ring ${scoreTone(r.score)}" viewBox="0 0 80 80" role="img" aria-label="Note ${r.score} von 100"><circle cx="40" cy="40" r="34" class="bg"/><circle cx="40" cy="40" r="34" class="fg" stroke-dasharray="${(r.score / 100 * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 40 40)"/><text x="40" y="45" text-anchor="middle">${r.score}</text></svg>`;
  const head = `<div class="ds-head">${ring}<div><div class="ds-grade">${gradeTxt(r.score)}</div>
    <div class="small muted">${tr && tr.diff ? `<b class="${tr.diff > 0 ? 'up' : 'down'}">${tr.diff > 0 ? '+' : '−'}${Math.abs(tr.diff)}</b> seit ${timeAgo(tr.since)} · ` : ''}von 100 Punkten, ${r.dims.filter(d => d.v != null).length} Kriterien</div></div></div>`;
  if (compact) return `<section class="card ds-card" style="margin-bottom:14px" data-score role="button" tabindex="0"><div class="card-head"><h2>${badge('target', 'green')}Depot-Check</h2><span class="small muted">Details ›</span></div>${head}
    ${r.tips[0] && r.tips[0].key !== 'ok' ? `<p class="small" style="margin:10px 0 0"><b>Tipp:</b> ${esc(r.tips[0].title)}${r.tips[0].sim ? ` <span class="muted">(→ ${r.tips[0].sim.to} Punkte)</span>` : ''}</p>` : ''}</section>`;
  return `${head}
    <div class="ds-dims">${r.dims.map(d => `<details class="ds-dim"><summary><span class="ds-name">${esc(d.name)}</span><span class="ds-bar"><i class="${d.v == null ? '' : scoreTone(d.v)}" style="width:${d.v ?? 0}%"></i></span><b class="ds-v">${d.v ?? '–'}</b></summary>
      <div class="small"><b>${esc(d.val)}</b></div><div class="small muted">${esc(d.why)}</div></details>`).join('')}</div>
    <div class="group-label">Vorschläge</div>
    <ul class="ds-tips">${r.tips.map(t => tipHtml(t, r)).join('')}</ul>
    <p class="small muted" style="margin:10px 0 0">Wird bei jeder Änderung am Depot und mit jedem Kurs-Update (etwa alle 30 Minuten) neu berechnet. Feste Regeln, keine Anlageberatung. ETF-Kosten laut Anbietern, Länder- und Branchenanteile von ETFs grob geschätzt.</p>`;
}
function openScore() {
  if (!depotScore()) return;
  openSheet('Depot-Check', `<div class="ds-sheet">${scoreCard()}</div>`, {
    onMount(sh, close) { sh.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (!b) return; close(); openDetail(b.dataset.open); }); },
  });
}
function taxCard() {
  const s = S(), year = new Date().getFullYear(), r = taxYear(year);
  if (!r.sales && !r.div && !r.missing) return '';
  const limit = s.taxLimit || 1000, priv = privacyOn();
  const used = r.used, pct = Math.min(100, used / limit * 100);
  const gainPct = Math.max(0, Math.min(pct, r.gain / limit * 100));
  const lossKept = year <= 2027 && r.stock < 0;
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('check', 'blue')}Freibetrag ${year}</h2>
      <div class="seg sm tax-seg"><button data-taxlimit="1000" class="${limit === 1000 ? 'on' : ''}">1.000 €</button><button data-taxlimit="2000" class="${limit === 2000 ? 'on' : ''}">2.000 €</button></div></div>
    <div class="tax-bar" role="img" aria-label="${fmtNum(pct, 0)} Prozent verbraucht"><i class="tb-gain" style="width:${gainPct}%"></i><i class="tb-div" style="width:${Math.max(0, pct - gainPct)}%"></i></div>
    <div class="row small" style="justify-content:space-between;margin-top:6px"><span><b>${fmtNum(pct, 0)}\u00a0%</b> verbraucht</span><span class="muted">${priv ? '' : `noch ${fmtNum(Math.max(0, limit - used))}\u00a0€ frei`}</span></div>
    ${priv ? '' : `<div class="tax-legend small"><span><i class="tb-gain"></i>Verkäufe <b class="${tone(r.stock + r.fund)}">${signNum(r.stock + r.fund)}\u00a0€</b></span>${r.div ? `<span><i class="tb-div"></i>Dividenden (geschätzt) <b>+${fmtNum(r.div)}\u00a0€</b></span>` : ''}</div>`}
    ${lossKept ? `<p class="small muted" style="margin:8px 0 0">Verluste aus Aktien${priv ? '' : ` (${signNum(r.stock)}\u00a0€)`} gleichen nur Gewinne aus Aktien aus, keine Dividenden. Dein Broker merkt sie sich fürs nächste Mal.</p>` : ''}
    ${r.priv && !priv ? `<p class="small muted" style="margin:8px 0 0">Krypto und Gold zählen extra: <b class="${tone(r.priv)}">${signNum(r.priv)}\u00a0€</b> aus Verkäufen innerhalb eines Jahres (Freigrenze 1.000\u00a0€ im Jahr, nach einem Jahr Haltedauer steuerfrei).</p>` : ''}
    ${r.missing ? '<p class="small muted" style="margin:8px 0 0">Bei einem Wert fehlt der Euro-Kurs, er ist nicht mitgerechnet.</p>' : ''}
    <p class="small muted" style="margin:8px 0 0">${used >= limit ? 'Der Freibetrag ist ausgeschöpft: Auf weitere Gewinne fällt Abgeltungssteuer an (ca. 26,4 %). ' : ''}Geschätzt: älteste Käufe zuerst verkauft, bei Aktien-ETFs 30\u00a0% steuerfrei, ohne Gebühren, Vorabpauschale und Verluste aus Vorjahren. Dafür brauchst du einen Freistellungsauftrag bei deinem Broker.</p></section>`;
}
const dayLbl = k => { const w = dayWord(k).replace(/^am /, ''); return w[0].toUpperCase() + w.slice(1); };
// Aktiensplit erkannt: Stückzahl und Kaufkurs mit einem Tipp anpassen
function splitHint(syms) {
  const p = syms.map(pendingSplit).find(Boolean); if (!p) return '';
  const f = p.factor, r = f >= 1 ? `${fmtQty(f)}:1` : `1:${fmtQty(1 / f)}`;
  return `<div class="scan-hint small split-hint"><span><b>${esc(shortName(p.sym, S().quotes[p.sym]))}</b> hatte am ${fmtDay(new Date(p.date + 'T12:00').getTime())} einen Aktiensplit (${r}). Deine Einträge von davor passen noch nicht zum neuen Kurs.</span><button type="button" class="btn sm" data-split="${esc(p.sym)}">Anpassen</button></div>`;
}
function depotCard({ full = false } = {}) {
  const d = depot(), pf = prefs();
  const priv = privacyOn();
  const eyeBtn = `<button class="icon-btn ${priv ? 'on' : ''}" data-priv aria-pressed="${priv}" aria-label="${priv ? 'Beträge einblenden' : 'Beträge ausblenden'}" title="${priv ? 'Beträge einblenden' : 'Beträge ausblenden'}">${icon(priv ? 'eyeoff' : 'eye', 18)}</button>`;
  const scanBtn = `<div class="row" style="gap:6px">${eyeBtn}<button class="btn ghost sm" data-scan>${icon('upload', 15)} Screenshot</button></div>`;
  if (!d.pos.length) return `<section class="card depot-empty"><div class="card-head"><h2>${badge('briefcase', 'teal')}Mein Depot</h2>${scanBtn}</div>
    <p class="muted small" style="margin:0">Mach in deiner Broker-App (z. B. Trade Republic) einen Screenshot von deinem Depot und tippe auf „Screenshot“: Die App erkennt deine Positionen automatisch. Oder öffne eine Aktie und trag deine Käufe unter „Mein Bestand“ ein.</p>${full ? closedHtml() : ''}</section>`;
  const dr = DEPOT_RANGES.find(r => r[0] === pf.depot) || DEPOT_RANGES[0];
  const ser = depotSeries(dr[1]);
  const chg = ser ? (ser[ser.length - 1].v - ser[0].v) / ser[0].v * 100 : null;
  // erst später gekauft: der Verlauf beginnt mit dem ersten Kauf
  const late = ser && typeof dr[1] === 'number' && Date.now() - ser[0].t < (dr[1] - 5) * 864e5;
  const Q = S().quotes;
  return `<section class="card"><div class="card-head"><h2>${badge('briefcase', 'teal')}Mein Depot</h2>${scanBtn}</div>
    ${splitHint(d.pos.map(p => p.sym))}
    <div class="kpis">
      <div><div class="meta">Wert</div><div class="kpi">${amt(`${fmtNum(d.total, d.total >= 10000 ? 0 : 2)}\u00a0${d.cur}`)}</div></div>
      <div><div class="meta">Seit Kauf</div><div class="kpi ${tone(d.pl)}">${priv ? signPct(d.plPct) : `${signNum(d.pl)} <span class="small">(${signPct(d.plPct)})</span>`}</div></div>
      <div><div class="meta">${dayLbl(d.dayKey)}</div><div class="kpi ${tone(d.day)}">${priv ? signPct(d.dayPct) : `${signNum(d.day)} <span class="small">(${signPct(d.dayPct)})</span>`}</div></div>
    </div>
    <div class="depot-chart">
      <div class="row" style="justify-content:space-between;align-items:center;gap:8px"><span class="small muted">Verlauf ${chg != null ? `<b class="${tone(chg)}">${signPct(chg)}</b>` : ''}${late ? ` seit ${fmtDay(ser[1].t)}` : ''}</span>
        <div class="seg sm">${DEPOT_RANGES.map(([k]) => `<button data-depot="${k}" class="${dr[0] === k ? 'on' : ''}">${k}</button>`).join('')}</div></div>
      ${ser ? depotChart(ser, dr[1]) : ser === null ? `<p class="small muted" style="margin:10px 0 4px">Für diesen Zeitraum gibt es noch keinen Verlauf.</p>` : '<div class="skel" style="height:70px;width:100%;margin-top:6px;border-radius:10px"></div>'}
      ${ser && full ? '<p class="small muted" style="margin:6px 0 0">Rendite in Euro. Käufe und Verkäufe selbst verändern die Linie nicht.</p>' : ''}
    </div>
    <div class="alloc">${d.pos.map(p => `<i style="width:${d.total ? p.value / d.total * 100 : 0}%;background:hsl(${posHue(p.sym)} 55% 52%)" title="${esc(p.sym)}"></i>`).join('')}</div>
    ${full ? `<div class="pos-list">${d.pos.map(p => { const pl = p.cost ? (p.value - p.cost) / p.cost * 100 : null; return `<div class="pos" data-open="${esc(p.sym)}" role="link" tabindex="0">
        <i class="dot" style="background:hsl(${posHue(p.sym)} 55% 52%)"></i>
        <div class="sname"><b>${esc(shortName(p.sym, Q[p.sym]))}</b><span class="muted small">${priv ? '' : `${fmtQty(p.qty)} Stk · `}${d.total ? fmtNum(p.value / d.total * 100, 0) : 0}\u00a0% Anteil</span></div>
        <div class="sval">${priv ? `<b class="${tone(pl)}">${signPct(pl)}</b><span class="small muted">seit Kauf</span>` : `<b>${fmtNum(p.value)}\u00a0${d.cur}</b><span class="small ${tone(pl)}">${signPct(pl)}</span>`}</div></div>`; }).join('')}</div>`
    : `<div class="row small muted" style="gap:12px;margin-top:6px;flex-wrap:wrap">${d.pos.map(p => `<span data-open="${esc(p.sym)}" role="link" style="cursor:pointer"><i class="dot" style="background:hsl(${posHue(p.sym)} 55% 52%)"></i>${esc(shortName(p.sym, Q[p.sym]))} ${d.total ? fmtNum(p.value / d.total * 100, 0) : 0}\u00a0%</span>`).join('')}</div>`}
    ${full ? (r => r ? `<div class="fixall-row" data-score role="button" tabindex="0" style="cursor:pointer"><span class="small">${badge('target', 'green')} Depot-Check <b class="${scoreTone(r.score)}">${r.score}</b><span class="muted">/100 · ${gradeTxt(r.score)}</span></span><span class="small muted">Details ›</span></div>` : '')(depotScore()) : ''}
    ${full && !priv ? `<div class="fixall-row"><span class="small muted">Weicht „Seit Kauf“ von deinem Broker ab?</span><button type="button" class="btn plain sm" data-fixall>Kaufkurse abgleichen</button></div>` : ''}
    ${full ? closedHtml() : ''}
  </section>`;
}
// verkaufte Positionen: was du mit abgeschlossenen Verkäufen verdient (oder verloren) hast
function closedHtml() {
  const s = S(), Q = s.quotes, priv = privacyOn();
  const list = Object.entries(s.holdings || {}).filter(([, h]) => !(h.qty > 0) && h.realized && h.lots?.length)
    .map(([sym, h]) => {
      const cur = quoteCur(sym), eur = h.realizedE ?? toEur(h.realized, cur);
      const sells = h.lots.filter(l => l.qty < 0).map(l => l.date || '').sort();
      return { sym, cur, r: h.realized, eur, last: sells[sells.length - 1] || '' };
    }).sort((a, b) => b.last.localeCompare(a.last));
  if (!list.length) return '';
  const allEur = list.every(x => x.eur != null), tot = allEur ? list.reduce((a, x) => a + x.eur, 0) : null;
  return `<details class="closed"><summary><span>Verkaufte Positionen <span class="muted">(${list.length})</span></span>${tot != null ? `<b class="${tone(tot)}">${priv ? (tot >= 0 ? 'Gewinn' : 'Verlust') : `${signNum(tot)}\u00a0€`}</b>` : ''}</summary>
    ${list.map(x => `<div class="pos" data-open="${esc(x.sym)}" role="link" tabindex="0">
      <i class="dot" style="background:hsl(${posHue(x.sym)} 55% 52%)"></i>
      <div class="sname"><b>${esc(shortName(x.sym, Q[x.sym]))}</b><span class="muted small">${x.last ? `Verkauft am ${fmtDay(new Date(x.last + 'T12:00').getTime())}` : 'Verkauft'}</span></div>
      <div class="sval"><b class="${tone(x.r)}">${priv ? (x.r >= 0 ? 'Gewinn' : 'Verlust') : `${signNum(x.r)}\u00a0${curSym(x.cur)}`}</b>${!priv && x.cur !== 'EUR' && x.eur != null ? `<span class="small muted">≈ ${signNum(x.eur)}\u00a0€</span>` : ''}</div>
      <button type="button" class="icon-btn" data-delclosed="${esc(x.sym)}" aria-label="Aus der Liste löschen">${icon('trash', 15)}</button></div>`).join('')}
    <p class="small muted" style="margin:8px 0 0">Realisierter Gewinn = Verkaufspreis minus dein Durchschnitts-Kaufkurs, ohne Gebühren und Steuern.</p>
  </details>`;
}
// Kacheln: Farbe zeigt auf einen Blick, wie stark sich jeder Wert bewegt hat
// ---------- Sektoren ----------
const KIND_SEC = { ETF: 'ETF', CRYPTO: 'Krypto', IDX: 'Index', CMD: 'Rohstoffe', FX: 'Devisen' };
const secOf = sym => uni(sym)?.sector || S().quotes[sym]?.sector || KIND_SEC[kindOf(sym)] || 'Sonstige';
// automatische Liste: alle Firmen aus dem Verzeichnis (ohne ETFs, Indizes usw.)
const marketList = () => universeNow().filter(u => (u.kind === 'US' || u.kind === 'DE') && !NO_SUGGEST.has(u.sym)).map(u => u.sym);
function sectorStats(list, r) {
  const Q = S().quotes, by = new Map();
  for (const sym of list) {
    const sec = secOf(sym); if (!by.has(sec)) by.set(sec, []);
    by.get(sec).push(sym);
  }
  return [...by].map(([sec, syms]) => {
    const v = syms.map(x => pctOf(Q[x], r)).filter(x => x != null && Number.isFinite(x));
    return { sec, syms, n: syms.length, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, up: v.filter(x => x > 0).length };
  });
}
// Sektor-Kacheln: Farbe = durchschnittliche Entwicklung; Tipp filtert
function sectorTiles(stats, r, cur) {
  const scale = { d: 2, w: 4, m: 7, y: 20 }[r] || 2;
  const all = stats.reduce((a, x) => a + x.n, 0);
  return `<div class="heat sec-heat">
    <button type="button" class="htile sec-tile ${cur ? '' : 'on'}" data-sec="">
      <b>Alle</b><span class="hp">${all}</span><span class="hv">Werte</span></button>
    ${stats.map(x => { const a = x.avg == null ? 0 : Math.min(1, Math.abs(x.avg) / scale); return `<button type="button" class="htile sec-tile ${tone(x.avg)} ${a > 0.45 ? 'strong' : ''} ${cur === x.sec ? 'on' : ''}" style="--a:${Math.round(14 + a * 76)}%" data-sec="${esc(x.sec)}" aria-pressed="${cur === x.sec}">
      <b>${esc(x.sec)}</b><span class="hp">${signPct(x.avg)}</span><span class="hv">${x.up}/${x.n} im Plus</span></button>`; }).join('')}
  </div>`;
}
function secHead(st, r) {
  return `<div class="sec-head"><b>${esc(st.sec)}</b><span class="muted small sec-meta">${st.n} · ${st.up} im Plus</span><span class="spacer"></span><span class="pill ${tone(st.avg)}">Ø ${signPct(st.avg)}</span></div>`;
}

function heatmap(list, r) {
  const scale = { d: 3, w: 6, m: 10, y: 30 }[r] || 3, Q = S().quotes;
  return `<div class="heat">${list.map(sym => {
    const q = Q[sym], p = pctOf(q, r), a = p == null ? 0 : Math.min(1, Math.abs(p) / scale);
    return `<div class="htile ${tone(p)} ${a > 0.45 ? 'strong' : ''}" style="--a:${Math.round(14 + a * 76)}%" data-open="${esc(sym)}" role="link" tabindex="0">
      <b>${esc(shortName(sym, q))}</b><span class="hp">${signPct(p)}</span><span class="hv">${q ? money(q.price, sym) : 'Kurs folgt'}</span></div>`;
  }).join('')}</div>`;
}

function newsList(items, n, chip = true) {
  return items.length ? newsGroups(items.map(x => ({ ...x, title: x.headline })), { n, chipFn: chip ? (x => (x.sym ? shortName(x.sym, S().quotes[x.sym]) : '')) : null }) : '';
}
// alle Schlagzeilen: allgemeine + je Wert der Watchlist
function allNews() {
  const s = S(), per = stockNewsNow();
  const mine = [...new Set([...Object.keys(s.holdings || {}).filter(k => s.holdings[k]?.qty > 0), ...s.watchlist])];
  return dedupeNews([...mine.flatMap(sym => (per[sym] || []).map(n => ({ ...n, sym }))), ...(s.news || [])].map(n => ({ ...n, title: n.headline })))
    .sort((a, b) => b.datetime - a.datetime);
}

// „Für mich“: Meldungen zu deinen eigenen Aktien (Depot, sonst Watchlist), nach Wichtigkeit sortiert
const escRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function forMeNews() {
  const s = S(), per = stockNewsNow(), Q = s.quotes;
  let syms = Object.keys(s.holdings || {}).filter(k => s.holdings[k]?.qty > 0);
  const depotMode = syms.length > 0;
  if (!depotMode) syms = s.watchlist.slice();
  const val = sym => (depotMode ? toEur((Q[sym]?.price || 0) * s.holdings[sym].qty, quoteCur(sym)) || 0 : 1);
  const tot = syms.reduce((a, x) => a + val(x), 0) || 1;
  // allgemeine Börsen-News, in denen einer deiner Werte namentlich vorkommt
  const names = syms.map(x => [x, shortName(x, Q[x])]).filter(([, n]) => n && n.length >= 4).map(([x, n]) => [x, new RegExp(`(^|[^\\p{L}])${escRe(n)}($|[^\\p{L}])`, 'iu')]);
  const items = [];
  for (const sym of syms) for (const n of per[sym] || []) items.push({ ...n, sym });
  for (const n of s.news || []) {
    if (n.sym) { if (syms.includes(n.sym)) items.push(n); continue; }
    const hit = names.find(([, re]) => re.test(n.headline || ''));
    if (hit) items.push({ ...n, sym: hit[0] });
  }
  const now = Date.now();
  let list = dedupeNews(items.map(n => ({ ...n, title: n.headline }))).filter(n => n.datetime && now - n.datetime < 4 * 864e5);
  if (prefs().nlang === 'de') list = list.filter(n => n.lang === 'de');
  // Wichtigkeit: frisch, großer Depotanteil, starke Kursbewegung heute, deutsch bevorzugt
  const w = n => (1 / (1 + (now - n.datetime) / 36e6)) * (0.4 + val(n.sym) / tot) * (Math.abs(Q[n.sym]?.pct || 0) >= 3 ? 1.6 : 1) * (n.lang === 'de' ? 1.15 : 1);
  list.sort((a, b) => w(b) - w(a));
  return { list, depotMode, syms };
}
function forMeCard() {
  const s = S();
  if (!s.watchlist.length && !Object.values(s.holdings || {}).some(h => h?.qty > 0)) return '';
  const { list, depotMode } = forMeNews(), Q = s.quotes;
  const fresh = list.filter(n => Date.now() - n.datetime < 864e5).length;
  // je Aktie höchstens 2 Meldungen, damit nicht ein Wert alles füllt
  const cnt = {}, top = list.filter(n => (cnt[n.sym] = (cnt[n.sym] || 0) + 1) <= 2).slice(0, 5);
  const chip = x => shortName(x.sym, Q[x.sym]).replace(/\s*\(.*\)$/, '');
  return `<section class="card fm-card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('sparkle', 'violet')}Für mich</h2>${list.length ? `<button class="btn ghost sm" data-forme>Alle ${list.length}</button>` : ''}</div>
    <p class="small muted" style="margin:-4px 0 8px">${list.length ? `${fresh ? `${fresh} ${fresh === 1 ? 'neue Meldung' : 'neue Meldungen'} seit gestern` : 'Nichts Neues seit gestern'} zu ${depotMode ? 'deinem Depot' : 'deiner Watchlist'}, wichtigste zuerst` : `Zu ${depotMode ? 'deinen Aktien im Depot' : 'deiner Watchlist'} gibt es gerade keine aktuellen Meldungen.`}</p>
    ${top.length ? newsGroups(top, { n: 5, chipFn: chip, teasers: 1 }) : ''}</section>`;
}

// ---------- Seiten ----------
function head() {
  const s = S(), m = marketStatus();
  // während die Börse offen ist: Stand älter als 75 Min. = veraltet (sonst kommt alle 30 Min. ein Update)
  const stale = (m.xetra || m.us) && s.lastUpdate && Date.now() - new Date(s.lastUpdate).getTime() > 75 * 60e3;
  const one = (name, open, off, short, end) => `<span class="mkt ${open ? 'on' : ''}"></span>${name} ${open ? `offen${short ? ` bis ${end}` : ''}` : off ? 'zu (Feiertag)' : 'zu'}`;
  const st = m.weekend ? '<span class="mkt"></span>Wochenende, Börsen zu'
    : `${one('Xetra', m.xetra, m.xetraOff, m.xetraShort, '14 Uhr')} · ${one('USA', m.us, m.usOff, m.usShort, '19 Uhr')}`;
  return `<div class="page-head stk"><div><h1>Aktien</h1>
      <p class="sub">${st}${s.lastUpdate ? `<span class="sub-upd ${stale ? 'stale' : ''}" ${stale ? 'title="Die Kurse werden etwa alle 30 Minuten geholt. Tippe auf Aktualisieren, um nach neuen zu schauen."' : ''}>${stale ? icon('clock', 12) + ' ' : ''}Stand ${timeAgo(s.lastUpdate)}</span>` : ''}</p></div>
      <button class="icon-btn lg" data-refresh ${loading ? 'disabled' : ''} aria-label="Aktualisieren">${loading ? '<span class="spin"></span>' : icon('refresh', 20)}</button></div>`;
}

// ---------- Seit dem letzten Besuch ----------
let visitSnap;
function trackVisit() {
  const s = S();
  if (visitSnap === undefined) visitSnap = s.seen || null;
  const px = {};
  for (const sym of s.watchlist) if (s.quotes[sym]?.price) px[sym] = s.quotes[sym].price;
  if (!Object.keys(px).length) return;
  const same = s.seen && Object.keys(px).every(k => s.seen.px?.[k] === px[k]);
  if (!same) { s.seen = { t: Date.now(), px }; save({ touch: false }); }
}
function sinceCard() {
  const s = S(), v = visitSnap;
  if (!v?.px || Date.now() - v.t < 3 * 3600e3) return '';
  const rows = Object.entries(v.px).filter(([sym]) => s.watchlist.includes(sym) && s.quotes[sym]?.price)
    .map(([sym, old]) => ({ sym, p: (s.quotes[sym].price - old) / old * 100 })).filter(r => Math.abs(r.p) >= 0.05)
    .sort((a, b) => Math.abs(b.p) - Math.abs(a.p));
  if (!rows.length) return '';
  const when = new Date(v.t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const up = rows.filter(r => r.p > 0).length;
  return `<section class="card since" style="margin-bottom:14px"><div class="card-head"><h2>${badge('clock', 'blue')}Seit deinem letzten Besuch</h2><button class="icon-btn" data-since-x aria-label="Ausblenden">${icon('x', 16)}</button></div>
    <p class="small muted" style="margin:-4px 0 8px">Seit ${esc(when)} Uhr: ${up} von ${rows.length} Werten gestiegen.</p>
    <div class="since-grid">${rows.slice(0, 6).map(r => `<div class="since-i" data-open="${esc(r.sym)}" role="link" tabindex="0"><span>${esc(shortName(r.sym, s.quotes[r.sym]))}</span><b class="${tone(r.p)}">${signPct(r.p)}</b></div>`).join('')}</div></section>`;
}
// zuletzt angesehene Werte
function rememberView(sym) {
  const s = S(); const r = [sym, ...(s.recent || []).filter(x => x !== sym)].slice(0, 10);
  if ((s.recent || []).join() !== r.join()) { s.recent = r; save({ touch: false }); }
}
function recentHtml(exclude = '') {
  const s = S(), list = (s.recent || []).filter(x => x !== exclude).slice(0, 8);
  if (!list.length) return '';
  return `<div class="recent-row"><span class="meta">Zuletzt angesehen</span><div class="chips">${list.map(x => { const q = s.quotes[x]; return `<button class="chip" data-open="${esc(x)}">${esc(shortName(x, q))}${q ? ` <b class="${tone(q.pct)}">${signPct(q.pct)}</b>` : ''}</button>`; }).join('')}</div></div>`;
}
// Platz innerhalb der Branche
function sectorRank(sym) {
  const sec = sectorOf(sym), Q = S().quotes;
  if (!sec || ['Index', 'Devisen'].includes(sec)) return '';
  const peers = universeNow().filter(u => u.sector === sec && !NO_SUGGEST.has(u.sym) && Q[u.sym]?.yearPct != null).map(u => u.sym);
  if (peers.length < 3 || !peers.includes(sym)) return '';
  const rank = f => [...peers].sort((a, b) => Q[b][f] - Q[a][f]).indexOf(sym) + 1;
  const ry = rank('yearPct'), rm = rank('monthPct');
  const medal = r => r === 1 ? ' class="up"' : r === peers.length ? ' class="down"' : '';
  return `<p class="small sector-rank">${icon('flag', 14)} In ${esc(sec)} (${peers.length} Werte): <b${medal(ry)}>Platz ${ry}</b> im Jahr, <b${medal(rm)}>Platz ${rm}</b> im Monat.</p>`;
}

// ---------- Quartalszahlen ----------
const earnDay = k => (/^(Heute|Morgen|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag)$/.test(relDay(k)) ? relDay(k) : fmtDate(k, { weekday: 'short', day: 'numeric', month: 'short' }));
function earningsCard() {
  const list = myEarnings(45);
  if (!list.length) return '';
  const Q = S().quotes;
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('calendar', 'violet')}Quartalszahlen bald</h2><span class="small muted">deine Werte</span></div>
    <ul class="list earn-list">${list.slice(0, 8).map(e => `<li data-open="${esc(e.sym)}" role="link" tabindex="0" style="cursor:pointer">
      <div class="earn-date ${e.date === dkey() ? 'today' : ''}"><b>${esc(earnDay(e.date))}</b>${e.time ? `<span>${esc(e.time === 'pre' ? 'vorbörslich' : 'nachbörslich')}</span>` : ''}</div>
      <div class="grow"><div class="title">${esc(shortName(e.sym, Q[e.sym]))}</div><div class="meta">${esc(e.sym)}${e.eps != null ? ` · erwarteter Gewinn je Aktie ${fmtNum(e.eps, 2)} $` : ''}</div></div>
      ${Q[e.sym] ? `<span class="pill ${tone(Q[e.sym].pct)}">${signPct(Q[e.sym].pct)}</span>` : ''}</li>`).join('')}</ul>
    <p class="small muted" style="margin:8px 0 0">Termine von US-Börsen, automatisch aktualisiert. An solchen Tagen schwankt der Kurs oft stärker.</p></section>`;
}

function overview() {
  const s = S(), Q = s.quotes;
  const w = s.watchlist.filter(x => Q[x]);
  const byPct = [...w].sort((a, b) => (Q[b].pct ?? 0) - (Q[a].pct ?? 0));
  const top = byPct.filter(x => Q[x].pct > 0).slice(0, 3), flop = byPct.filter(x => Q[x].pct < 0).slice(-3).reverse();
  const mm = marketMovers(3), held = Object.values(s.holdings || {}).some(h => h?.qty > 0);
  return `${tip('stocks3', 'Neu: Tippe auf eine Aktie für die eigene Seite mit großem Chart (1 Tag bis 5 Jahre), Kennzahlen und News. Unter „Entdecken“ findest du über 300 Werte nach Branche.')}
    <div style="margin-bottom:14px">${indexStrip()}</div>
    ${recentHtml()}
    ${held ? `<div style="margin-bottom:14px">${depotCard()}</div>${scoreCard({ compact: true })}` : ''}
    ${sinceCard()}
    <div style="margin-bottom:14px">${briefingHtml()}</div>
    ${forMeCard()}
    ${w.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('star', 'amber')}Deine Watchlist heute</h2><button class="btn ghost sm" data-tab="watch">Alle ${s.watchlist.length}</button></div>
      ${breadthHtml(s.watchlist, 'd')}
      ${top.length ? `<div class="group-label">Vorne</div><div class="slist">${top.map(x => row(x, 'd')).join('')}</div>` : ''}
      ${flop.length ? `<div class="group-label">Hinten</div><div class="slist">${flop.map(x => row(x, 'd')).join('')}</div>` : ''}
    </section>` : ''}
    ${earningsCard()}
    ${held ? '' : `<div style="margin-bottom:14px">${depotCard()}</div>`}
    ${dividendCard()}
    ${taxCard()}
    <div style="margin-bottom:14px">${suggestHtml()}</div>
    ${mm.up.length || mm.down.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('trend', 'green')}Markt heute</h2><button class="btn ghost sm" data-tab="discover">Entdecken</button></div>
      ${mm.up.length ? `<div class="group-label">Größte Gewinner</div><div class="slist">${mm.up.map(x => row(x, 'd', { add: true })).join('')}</div>` : ''}
      ${mm.down.length ? `<div class="group-label">Größte Verlierer</div><div class="slist">${mm.down.map(x => row(x, 'd', { add: true })).join('')}</div>` : ''}
    </section>` : ''}
    <section class="card"><div class="card-head"><h2>${badge('news', 'red')}Schlagzeilen</h2><button class="btn ghost sm" data-tab="news">Alle</button></div>${newsList(allNews(), 4) || '<div class="empty">News werden geladen …</div>'}</section>`;
}

function searchResults() {
  const qq = query.trim().toLowerCase();
  if (!qq) return '';
  const U = universeNow();
  const score = u => (u.sym.toLowerCase() === qq ? 0 : u.name.toLowerCase().startsWith(qq) ? 1 : u.sym.toLowerCase().startsWith(qq) ? 2 : 3);
  const hits = U.filter(u => u.sym.toLowerCase().includes(qq) || u.name.toLowerCase().includes(qq) || u.sector.toLowerCase().includes(qq)).sort((a, b) => score(a) - score(b)).slice(0, 10);
  const exact = query.trim().toUpperCase();
  const custom = /^[A-Z0-9.^=-]{1,12}$/.test(exact) && !hits.some(h => h.sym === exact) && !S().watchlist.includes(exact) && S().apiKey && /^[A-Z]{1,5}$/.test(exact) ? `<button class="btn ghost sm" data-add="${esc(exact)}">${icon('plus', 16)} „${esc(exact)}“ als Symbol hinzufügen</button>` : '';
  return `<div class="sresults">${hits.length ? hits.map(h => row(h.sym, 'd', { add: true })).join('') : '<div class="empty">Nichts gefunden. Probier den Firmennamen oder das Börsenkürzel. Die App kennt rund 300 große Werte, ETFs und Kryptos.</div>'}
    ${custom ? `<div style="padding-top:8px">${custom}</div>` : ''}</div>`;
}

function watchTab() {
  const s = S(), pf = prefs(), market = pf.src === 'market' && !editMode;
  const base = market ? marketList() : s.watchlist;
  const stats = sectorStats(base, pf.range).sort((x, y) => (y.avg ?? -1e9) - (x.avg ?? -1e9));
  if (pf.sec && !stats.some(x => x.sec === pf.sec)) pf.sec = '';
  const list = sortedWatch(pf.range, market && pf.sort === 'own' ? 'up' : pf.sort, base).filter(x => !pf.sec || secOf(x) === pf.sec);
  const sortLabel = SORTS.find(([k]) => k === pf.sort)?.[1] || '';
  const empty = `<div class="empty-watch"><p style="margin:0 0 10px"><b>Deine Watchlist ist leer.</b><br><span class="muted small">Tippe auf einen beliebten Wert, um ihn hinzuzufügen, oder suche oben. Unter „Alle Firmen“ siehst du den ganzen Markt.</span></p>
    <div class="chips wrap">${POPULAR.slice(0, 12).map(x => `<button class="chip" data-add="${esc(x)}">${icon('plus', 13)} ${esc(shortName(x, s.quotes[x]))}</button>`).join('')}</div></div>`;
  const has = base.length > 0;
  const tiles = pf.layout === 'tiles';
  const body = syms => tiles ? heatmap(syms, pf.range) : `<div class="slist">${syms.map(x => row(x, pf.range, { add: market })).join('')}</div>`;
  // nach Sektor gruppiert (nur ohne Filter und ohne Bearbeiten-Modus)
  let content;
  if (!has) content = `<div class="slist">${empty}</div>`;
  else if (editMode) content = `<div class="slist">${s.watchlist.map((x, i, a) => row(x, pf.range, { edit: true, i, n: a.length })).join('')}</div>`;
  else if (pf.group && !pf.sec && stats.length > 1) content = stats.map(st => `<div class="sec-group">${secHead(st, pf.range)}${body(list.filter(x => secOf(x) === st.sec))}</div>`).join('');
  else content = body(list);
  return `<div class="searchbox" style="margin-bottom:12px">${icon('search', 18)}<input id="sym-q" type="search" value="${esc(query)}" placeholder="Aktie, ETF, Krypto oder Branche …" autocomplete="off" enterkeyhint="search">${query ? `<button class="icon-btn" data-clearq aria-label="Suche leeren">${icon('x', 16)}</button>` : ''}</div>
    <div id="sres">${searchResults()}</div>
    <div id="watch-main" ${query ? 'hidden' : ''}>
    ${editMode ? '' : `<div class="seg wl-src" style="margin-bottom:10px"><button data-src="mine" class="${market ? '' : 'on'}">Meine Watchlist</button><button data-src="market" class="${market ? 'on' : ''}">Alle Firmen (${marketList().length})</button></div>`}
    ${has && !editMode && stats.length > 1 ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('grid', 'blue')}Sektoren ${RANGE_TXT[pf.range]}</h2><span class="small muted">Tippen filtert</span></div>${sectorTiles(stats, pf.range, pf.sec)}</section>` : ''}
    <section class="card" style="margin-bottom:14px">
      ${has ? `<div class="wl-tools">
        <div class="seg sm">${RANGES.map(([k, l]) => `<button data-range="${k}" class="${pf.range === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <span class="spacer"></span>
        ${editMode ? '' : `<button class="icon-btn ${pf.group ? 'on' : ''}" data-group aria-pressed="${pf.group}" aria-label="${pf.group ? 'Nicht nach Sektor gruppieren' : 'Nach Sektor gruppieren'}">${icon('box', 18)}</button>`}
        ${editMode ? '' : `<button class="icon-btn" data-layout aria-label="${tiles ? 'Als Liste' : 'Als Kacheln'}">${icon(tiles ? 'note' : 'grid', 18)}</button>`}
        ${editMode ? '' : `<button class="btn plain sm" data-sortmenu aria-label="Sortieren: ${esc(sortLabel)}">${icon('shuffle', 15)} <span class="hide-xs">${esc(sortLabel.split(' ')[0])}</span></button>`}
        ${market ? '' : `<button class="btn ${editMode ? '' : 'plain'} sm" data-edit aria-label="Bearbeiten">${editMode ? 'Fertig' : `${icon('edit', 15)}<span class="hide-xs"> Bearbeiten</span>`}</button>`}
      </div>
      ${!market && !editMode && giants().length ? `<div class="giants"><button type="button" class="chip ${s.autoGiants === false ? '' : 'on'}" data-giants aria-pressed="${s.autoGiants !== false}">${icon(s.autoGiants === false ? 'plus' : 'check', 13)} Billionen-Club automatisch</button><span class="small muted">${giants().length} Firmen über 1 Bio. $ Börsenwert</span></div>` : ''}
      ${pf.sec && !editMode ? `<div class="sec-filter"><span class="chip on">${esc(pf.sec)}</span><button class="btn plain sm" data-sec="">${icon('x', 14)} Filter aufheben</button></div>` : ''}
      ${editMode ? '<p class="small muted" style="margin:0 0 6px">Reihenfolge mit den Pfeilen ändern, mit dem Papierkorb entfernen.</p>' : breadthHtml(list, pf.range)}` : ''}
      ${content}
      ${has && !editMode ? `<p class="small muted" style="margin:10px 0 0">${market ? 'Alle großen Firmen aus Deutschland, Europa, den USA und Asien, automatisch aktuell. Mit + kommt ein Wert in deine Watchlist.' : 'Tippe auf eine Aktie für Chart und News. Lange drücken öffnet das Schnellmenü, ein Tipp auf die Prozentzahl wechselt den Zeitraum.'}</p>` : ''}
    </section>
    ${editMode || market ? '' : `<div style="margin-bottom:14px">${suggestHtml()}</div>${depotCard({ full: true })}`}
    </div>`;
}

function categories() {
  const secs = [...new Set(universeNow().map(u => u.sector).filter(Boolean))].filter(x => x !== 'Devisen');
  return ['Beliebt', ...secs];
}
function discoverTab() {
  const pf = prefs(), cats = categories();
  if (!cats.includes(pf.cat)) pf.cat = 'Beliebt';
  const list = pf.cat === 'Beliebt' ? POPULAR : universeNow().filter(u => u.sector === pf.cat).map(u => u.sym);
  const mm = marketMovers(5);
  const Q = S().quotes;
  const week = universeNow().filter(u => !['FX', 'IDX'].includes(u.kind) && !NO_SUGGEST.has(u.sym) && Q[u.sym]?.weekPct != null).map(u => u.sym).sort((a, b) => Q[b].weekPct - Q[a].weekPct).slice(0, 5);
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('compass', 'blue')}Nach Branche</h2><button class="icon-btn" data-dlayout aria-label="${pf.dlayout === 'tiles' ? 'Als Liste' : 'Als Kacheln'}">${icon(pf.dlayout === 'tiles' ? 'note' : 'grid', 18)}</button></div>
      <div class="chips">${cats.map(c => `<button class="chip ${pf.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      ${pf.dlayout === 'tiles' ? heatmap(list, 'd') : `<div class="slist">${list.map(x => row(x, 'd', { add: true })).join('') || '<div class="empty">Wird geladen …</div>'}</div>`}
    </section>
    <div class="grid cols-2">
      <section class="card"><div class="card-head"><h2>${badge('arrowup', 'green')}Gewinner heute</h2></div><div class="slist">${mm.up.map(x => row(x, 'd', { add: true })).join('') || '<div class="empty">Heute noch keine.</div>'}</div></section>
      <section class="card"><div class="card-head"><h2>${badge('arrowdown', 'red')}Verlierer heute</h2></div><div class="slist">${mm.down.map(x => row(x, 'd', { add: true })).join('') || '<div class="empty">Heute noch keine.</div>'}</div></section>
    </div>
    ${week.length ? `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('flame', 'amber')}Stärkste Woche</h2></div><div class="slist">${week.map(x => row(x, 'w', { add: true })).join('')}</div></section>` : ''}`;
}

function newsTab() {
  const s = S(), news = allNews();
  const withNews = s.watchlist.filter(x => news.some(n => n.sym === x));
  if (symFilter && !['*', 'depot'].includes(symFilter) && !withNews.includes(symFilter)) symFilter = '';
  let shown = symFilter === '*' ? news.filter(n => s.watchlist.includes(n.sym)) : symFilter === 'depot' ? forMeNews().list.slice().sort((a, b) => b.datetime - a.datetime) : symFilter ? news.filter(n => n.sym === symFilter) : news;
  if (prefs().nlang === 'de') shown = shown.filter(n => n.lang === 'de');
  const hasDe = news.some(n => n.lang === 'de'), hasDepot = Object.values(s.holdings || {}).some(h => h?.qty > 0);
  return `<section class="card">
      <div class="chips"><button class="chip ${!symFilter ? 'on' : ''}" data-nsym="">Alle</button>${hasDepot ? `<button class="chip ${symFilter === 'depot' ? 'on' : ''}" data-nsym="depot">Für mich</button>` : ''}<button class="chip ${symFilter === '*' ? 'on' : ''}" data-nsym="*">Meine Watchlist</button>${withNews.map(x => `<button class="chip ${symFilter === x ? 'on' : ''}" data-nsym="${esc(x)}">${esc(shortName(x, s.quotes[x]))}</button>`).join('')}</div>
      ${hasDe ? `<div class="seg sm" style="margin:2px 0 6px"><button data-nlang="all" class="${prefs().nlang !== 'de' ? 'on' : ''}">Alle Sprachen</button><button data-nlang="de" class="${prefs().nlang === 'de' ? 'on' : ''}">Nur Deutsch</button></div>` : ''}
      ${newsList(shown, newsN) || `<div class="empty">${symFilter ? 'Dazu gibt es gerade keine Meldungen.' : 'News werden geladen …'}</div>`}
      ${shown.length > newsN ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn ghost sm" data-morenews>Weitere ${Math.min(10, shown.length - newsN)} Meldungen</button></div>` : ''}
    </section>
    <details class="card" style="margin-top:14px"><summary class="small muted" style="cursor:pointer">Eigene Datenquelle (optional)</summary>
      <p class="muted small">Ohne Einrichtung kommen Kurse und News automatisch etwa alle 30 Minuten. Wer Kurse für beliebige eigene Symbole sofort möchte, kann zusätzlich einen kostenlosen <a href="https://finnhub.io/register" target="_blank" rel="noopener">Finnhub</a>-Schlüssel eintragen.</p>
      <form class="quick-add" data-key><input id="fh-key" type="password" placeholder="${s.apiKey ? 'Schlüssel gespeichert' : 'Finnhub API-Schlüssel'}" autocomplete="off"><button class="btn ghost">Speichern</button></form>
    </details>`;
}

// ---------- Detailseite ----------
// Punkte für den großen Chart: [{t: ms, v}], base = Bezugswert für die Veränderung
function chartData(sym, range) {
  const q = S().quotes[sym], h = historyNow(sym);
  const fromMin = o => o?.c?.length > 1 ? o.c.map((v, i) => ({ t: (o.t0 + o.t[i] * 60) * 1000, v })) : null;
  const fromDays = o => o?.c?.length > 1 ? o.c.map((v, i) => ({ t: o.t[i] * 864e5, v })) : null;
  const withNow = pts => {
    if (pts && q?.price != null && q.t && q.t > pts[pts.length - 1].t + 3600e3) pts = [...pts, { t: q.t, v: q.price }];
    else if (pts && q?.price != null) pts = [...pts.slice(0, -1), { t: pts[pts.length - 1].t, v: q.price }];
    return pts;
  };
  const since = (pts, days) => { if (!pts) return null; const cut = pts[pts.length - 1].t - days * 864e5; let i = 0; for (let k = 0; k < pts.length; k++) if (pts[k].t <= cut) i = k; return pts.slice(i); };
  const noTime = vals => vals?.length > 1 ? vals.map(v => ({ t: null, v })) : null;
  let pts = null, base = null, fine = false;
  if (range === '1T') { pts = fromMin(q?.day); base = q?.prevClose ?? (q ? q.price - q.change : null); fine = true; }
  else if (range === '1W') { pts = fromMin(q?.week); fine = true; }
  else if (range === '1M') pts = since(withNow(fromDays(h?.y1)), 30) || noTime(q?.spark);
  else if (range === '6M') pts = since(withNow(fromDays(h?.y1)), 182) || noTime(q?.sparkY?.slice(-20));
  else if (range === '1J') pts = withNow(fromDays(h?.y1)) || noTime(q?.sparkY);
  else if (range === '5J') pts = withNow(fromDays(h?.y5));
  if (pts && q?.price != null && fine) pts = [...pts.slice(0, -1), { ...pts[pts.length - 1], v: q.price }];
  if (pts && base == null) base = pts[0].v;
  return { pts, base, fine };
}
let chartState = null;
const clampX = x => Math.min(90, Math.max(10, x));
const RANGE_FIELD = { '1T': 'pct', '1W': 'weekPct', '1M': 'monthPct', '6M': 'sixMPct', '1J': 'yearPct' };
// Vergleichswert: deutsche Werte mit dem DAX, US-Werte mit dem S&P 500, Krypto mit Bitcoin
export function benchOf(sym) {
  const Q = S().quotes, k = kindOf(sym);
  const spx = Q['^GSPC'] ? '^GSPC' : 'SPY';
  if (sym === '^GDAXI') return spx;
  if (sym === '^GSPC' || sym === 'SPY') return '^GDAXI';
  if (k === 'CRYPTO') return sym === 'BTC-USD' ? spx : 'BTC-USD';
  if (/\.(DE|F|AS|PA|MI)$/.test(sym) || sym === '^STOXX50E') return '^GDAXI';
  return spx;
}
const BENCH_NAME = { '^GDAXI': 'DAX', '^GSPC': 'S&P 500', SPY: 'S&P 500', 'BTC-USD': 'Bitcoin' };
// gleitender Durchschnitt über n Punkte, als Zeit → Wert
function smaMap(o, n) {
  const m = new Map();
  if (!o?.c || o.c.length < n) return m;
  let sum = 0;
  for (let i = 0; i < o.c.length; i++) { sum += o.c[i]; if (i >= n) sum -= o.c[i - n]; if (i >= n - 1) m.set(o.t[i] * 864e5, sum / n); }
  return m;
}
function maLines(sym, range, pts) {
  const h = historyNow(sym);
  if (!h || !['6M', '1J', '5J'].includes(range) || pts.some(p => p.t == null)) return [];
  const src = range === '5J' ? h.y5 : h.y1;
  const defs = range === '5J' ? [[10, 'Ø 10 Wochen', 'ma1'], [40, 'Ø 40 Wochen', 'ma2']] : [[50, 'Ø 50 Tage', 'ma1'], [200, 'Ø 200 Tage', 'ma2']];
  return defs.map(([n, label, cls]) => { const m = smaMap(src, n); return { label, cls, vals: pts.map(p => m.get(p.t) ?? null) }; })
    .filter(l => l.vals.filter(v => v != null).length > 2);
}
function chartHtml(sym, range) {
  const { pts, base, fine } = chartData(sym, range);
  const W = 600, H = 220, pf = prefs();
  if (!pts) {
    const waiting = ['1M', '6M', '1J', '5J'].includes(range) && !historyNow(sym);
    chartState = null;
    return `<div class="chart-empty">${waiting ? '<span class="skel" style="height:100%;width:100%;border-radius:12px"></span>' : `<span class="muted small">${range === '1T' ? 'Für heute gibt es noch keinen Tagesverlauf. Er kommt mit dem nächsten Update.' : 'Für diesen Zeitraum gibt es noch keine Daten.'}</span>`}</div>`;
  }
  const vals = pts.map(p => p.v);
  // Vergleich: beide Linien in Prozent ab Beginn des Zeitraums
  let bench = null, benchPct = null;
  if (pf.cmp && pts[0].t != null) {
    bench = benchOf(sym);
    const bd = bench !== sym ? chartData(bench, range) : null;
    if (bd?.pts && bd.pts[0].t != null) {
      let j = 0;
      const aligned = pts.map(p => { while (j + 1 < bd.pts.length && bd.pts[j + 1].t <= p.t) j++; return bd.pts[j].v; });
      const bb = range === '1T' ? bd.base : aligned[0];
      benchPct = aligned.map(v => (v - bb) / bb * 100);
    } else bench = null;
  }
  const cmp = !!benchPct;
  const main = cmp ? vals.map(v => (v - base) / base * 100) : vals;
  const mas = !cmp && pf.ma ? maLines(sym, range, pts) : [];
  const all = [...main, ...(benchPct || []), ...mas.flatMap(m => m.vals.filter(v => v != null))];
  if (range === '1T') all.push(cmp ? 0 : base);
  const lo = Math.min(...all), hi = Math.max(...all);
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.01 || 1;
  const y0 = lo - pad, y1 = hi + pad;
  const X = i => i / (pts.length - 1) * W, Y = v => H - (v - y0) / (y1 - y0) * H;
  const path = arr => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`; pen = true; }); return d; };
  const line = path(main);
  const last = vals[vals.length - 1], up = last >= base;
  chartState = { sym, range, pts, base, fine, benchPct, bench, X: i => X(i) / W * 100, Yi: i => Y(main[i]) / H * 100 };
  const iHi = vals.indexOf(Math.max(...vals)), iLo = vals.indexOf(Math.min(...vals));
  const lbl = (t, first) => t == null ? (first ? 'Anfang' : 'Heute') : range === '1T' ? fmtTime(t) : range === '1W' ? fmtDay(t, false) : fmtDay(t);
  const baseY = range === '1T' ? Y(cmp ? 0 : base) : cmp ? Y(0) : null;
  const legend = cmp ? `<div class="chart-legend small"><span><i class="lg-main"></i>${esc(shortName(sym, S().quotes[sym]))} <b class="${tone(main[main.length - 1])}">${signPct(main[main.length - 1])}</b></span><span><i class="lg-bench"></i>${esc(BENCH_NAME[bench] || bench)} <b class="${tone(benchPct[benchPct.length - 1])}">${signPct(benchPct[benchPct.length - 1])}</b></span></div>`
    : mas.length ? `<div class="chart-legend small">${mas.map(m => `<span><i class="lg-${m.cls}"></i>${m.label}</span>`).join('')}</div>` : '';
  return `<div class="chart ${up ? 'up' : 'down'}${cmp ? ' cmp' : ''}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="cg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity="${cmp ? '.12' : '.28'}"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <path d="${line}L${W},${H}L0,${H}Z" fill="url(#cg)"/>
      ${baseY != null ? `<line x1="0" x2="${W}" y1="${baseY.toFixed(1)}" y2="${baseY.toFixed(1)}" class="chart-base" vector-effect="non-scaling-stroke"/>` : ''}
      ${mas.map(m => `<path d="${path(m.vals)}" class="chart-ma ${m.cls}" fill="none" vector-effect="non-scaling-stroke"/>`).join('')}
      ${cmp ? `<path d="${path(benchPct)}" class="chart-bench" fill="none" vector-effect="non-scaling-stroke"/>` : ''}
      <path d="${line}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    ${cmp ? '' : `<span class="chart-mark hi" style="left:${clampX(chartState.X(iHi))}%;top:${Y(vals[iHi]) / H * 100}%">${fmtPx(vals[iHi])}</span>
    <span class="chart-mark lo" style="left:${clampX(chartState.X(iLo))}%;top:${Y(vals[iLo]) / H * 100}%">${fmtPx(vals[iLo])}</span>`}
    <i class="chart-x" hidden></i><i class="chart-dot" style="left:100%;top:${chartState.Yi(pts.length - 1)}%"></i>
  </div>
  <div class="chart-axis small muted"><span>${esc(lbl(pts[0].t, true))}</span>${range === '1T' && !cmp ? `<span>Vortag ${fmtPx(base)}</span>` : ''}<span>${esc(lbl(pts[pts.length - 1].t, false))}</span></div>
  ${legend}`;
}
const rangeTxt = (sym, range) => (range === '1T' && S().quotes[sym]?.t ? dayWord(quoteDay([sym])) : CHART_TXT[range]);
function readout(sym, range, i = null) {
  const q = S().quotes[sym], c = chartState?.sym === sym && chartState.range === range ? chartState : null;
  if (!q) return '';
  if (i == null || !c) {
    if (!c) { const p = q[RANGE_FIELD[range]]; return p == null ? '' : `<b class="${tone(p)}">${signPct(p)}</b> <span class="muted">${rangeTxt(sym, range)}</span>`; }
    const v = c.pts[c.pts.length - 1].v, b = c.base;
    const p = b ? (v - b) / b * 100 : null;
    return `<b class="${tone(p)}">${p == null ? '' : `${signNum(v - b, digits(v))} (${signPct(p)})`}</b> <span class="muted">${rangeTxt(sym, range)}</span>`;
  }
  const pt = c.pts[i], p = c.base ? (pt.v - c.base) / c.base * 100 : null;
  const when = pt.t == null ? '' : c.fine ? (range === '1T' ? `${fmtTime(pt.t)} Uhr` : `${fmtDay(pt.t, false)}, ${fmtTime(pt.t)}`) : fmtDay(pt.t);
  const bp = c.benchPct ? ` <span class="muted">· ${esc(BENCH_NAME[c.bench] || c.bench)}</span> <b class="${tone(c.benchPct[i])}">${signPct(c.benchPct[i])}</b>` : '';
  return `<b class="${tone(p)}">${signPct(p)}</b>${bp} <span class="muted">${esc(when)}</span>`;
}
function bindChart(el, sym) {
  const wrap = el.querySelector('.chart');
  if (!wrap || !chartState) return;
  const px = el.querySelector('#sd-px'), rd = el.querySelector('#sd-read'), cx = wrap.querySelector('.chart-x'), dot = wrap.querySelector('.chart-dot');
  const range = chartState.range;
  let lastI = -1;
  const show = e => {
    const c = chartState; if (!c) return;
    const r = wrap.getBoundingClientRect();
    const i = Math.max(0, Math.min(c.pts.length - 1, Math.round((e.clientX - r.left) / r.width * (c.pts.length - 1))));
    if (i === lastI) return; lastI = i;
    cx.hidden = false; cx.style.left = `${c.X(i)}%`;
    dot.style.left = `${c.X(i)}%`; dot.style.top = `${c.Yi(i)}%`;
    wrap.classList.add('scrub');
    px.textContent = money(c.pts[i].v, sym);
    const al = el.querySelector('#sd-alt'); if (al) al.textContent = altPx(c.pts[i].v, sym);
    rd.innerHTML = readout(sym, range, i);
  };
  const reset = () => {
    const c = chartState; if (!c) return; lastI = -1;
    cx.hidden = true; wrap.classList.remove('scrub');
    dot.style.left = '100%'; dot.style.top = `${c.Yi(c.pts.length - 1)}%`;
    px.textContent = money(S().quotes[sym]?.price ?? c.pts[c.pts.length - 1].v, sym);
    { const al = el.querySelector('#sd-alt'); if (al) al.textContent = altPx(S().quotes[sym]?.price ?? c.pts[c.pts.length - 1].v, sym); }
    rd.innerHTML = readout(sym, range);
  };
  wrap.addEventListener('pointerdown', show);
  wrap.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) show(e); });
  wrap.addEventListener('pointerleave', reset);
  wrap.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') reset(); });
  wrap.addEventListener('pointercancel', reset);
}

function perfGrid(sym) {
  const q = S().quotes[sym], h = historyNow(sym);
  const y5 = h?.y5?.c?.length > 1 && q ? (q.price - h.y5.c[0]) / h.y5.c[0] * 100 : null;
  const cells = [['1T', q?.pct], ['1W', q?.weekPct], ['1M', q?.monthPct], ['6M', q?.sixMPct], ['Seit Jan.', q?.ytdPct], ['1J', q?.yearPct], ['5J', y5]];
  return `<div class="perf">${cells.map(([l, v]) => `<div class="perf-c ${tone(v)}"><span class="meta">${l}</span><b>${signPct(v)}</b></div>`).join('')}</div>`;
}

// Risiko aus dem Jahresverlauf: Schwankung (annualisiert), größter Rückgang, 200-Tage-Linie
function riskStats(sym) {
  const h = historyNow(sym), q = S().quotes[sym];
  const c = h?.y1?.c, t = h?.y1?.t;
  if (!c || c.length < 30) return null;
  const rets = [];
  for (let i = 1; i < c.length; i++) if (c[i - 1] > 0 && c[i] > 0) rets.push(Math.log(c[i] / c[i - 1]));
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1));
  const perYear = rets.length / Math.max(0.25, (t[t.length - 1] - t[0]) / 365);
  let peak = c[0], dd = 0;
  for (const v of c) { peak = Math.max(peak, v); dd = Math.min(dd, (v - peak) / peak); }
  const n = Math.min(200, c.length), ma200 = c.slice(-n).reduce((a, b) => a + b, 0) / n;
  return { vol: sd * Math.sqrt(perYear) * 100, dd: dd * 100, ma200, maN: n, vsMa: q ? (q.price - ma200) / ma200 * 100 : null };
}
const volWord = v => v < 15 ? 'ruhig' : v < 30 ? 'normal' : v < 50 ? 'lebhaft' : 'sehr stark';

function statsHtml(sym) {
  const q = S().quotes[sym];
  if (!q) return '';
  const rng = q.high52 && q.low52 ? Math.min(100, Math.max(0, (q.price - q.low52) / (q.high52 - q.low52 || 1) * 100)) : null;
  const fromHi = q.high52 ? (q.price - q.high52) / q.high52 * 100 : null;
  const dayRng = q.dayHigh && q.dayLow && q.dayHigh > q.dayLow ? Math.min(100, Math.max(0, (q.price - q.dayLow) / (q.dayHigh - q.dayLow) * 100)) : null;
  const k = (l, v) => v == null || v === '' ? '' : `<div><span class="meta">${l}</span><b>${v}</b></div>`;
  const u = uni(sym), rs = riskStats(sym);
  return `${dayRng != null ? `<div class="meta">Tagesspanne</div>
      <div class="range52 day"><i style="left:${dayRng}%"></i></div>
      <div class="row small muted" style="justify-content:space-between;margin-bottom:10px"><span>Tief ${fmtPx(q.dayLow)}</span><span>Hoch ${fmtPx(q.dayHigh)}</span></div>` : ''}
    ${rng != null ? `<div class="meta">52-Wochen-Spanne</div>
      <div class="range52"><i style="left:${rng}%"></i></div>
      <div class="row small muted" style="justify-content:space-between;margin-bottom:10px"><span>Tief ${fmtPx(q.low52)}</span><span>Hoch ${fmtPx(q.high52)}</span></div>` : ''}
    <div class="stats">
      ${k('Börsenwert', q.marketCap ? esc(fmtCap(q.marketCap)) : null)}
      ${k('Quartalszahlen', earningsNow()[sym] ? `${esc(earnDay(earningsNow()[sym].date))}${earningsNow()[sym].time ? ` <span class="muted small" style="font-weight:500">${esc(earnTimeTxt(earningsNow()[sym].time))}</span>` : ''}` : null)}
      ${k('Vortag', q.prevClose != null ? money(q.prevClose, sym) : null)}
      ${divTTM(sym) ? k('Dividende (12 M.)', `${fmtNum(divTTM(sym), divTTM(sym) >= 0.1 ? 2 : 4)}\u00a0${unit(sym)} · ${fmtNum(divTTM(sym) / q.price * 100)}\u00a0%`) : ''}
      ${k('Abstand zum Hoch', fromHi != null ? `<span class="${tone(fromHi)}">${signPct(fromHi)}</span>` : null)}
      ${k('Volumen heute', q.volume ? fmtBig(q.volume) : null)}
      ${k('Börse', exch(q.exchange) ? esc(exch(q.exchange)) : null)}
      ${k('Währung', isPoints(sym) ? 'Punkte' : esc(q.currency || quoteCur(sym)))}
      ${k('Art', esc([KIND[kindOf(sym)] || '', u?.sector && !['ETF', 'ETF Themen', 'Krypto', 'Index', 'Rohstoffe', 'Devisen'].includes(u.sector) ? u.sector : ''].filter(Boolean).join(' · ')))}
      ${rs ? `${k('Schwankung (1 Jahr)', `${fmtNum(rs.vol, 0)}\u00a0% <span class="muted small" style="font-weight:500">${volWord(rs.vol)}</span>`)}
      ${k('Größter Rückgang (1 Jahr)', `<span class="down">${signPct(rs.dd)}</span>`)}
      ${k(`Ø ${rs.maN} Tage`, `${fmtPx(rs.ma200)} <span class="small ${tone(rs.vsMa)}">${signPct(rs.vsMa)}</span>`)}` : ''}
    </div>
    ${rs ? '<p class="small muted" style="margin:10px 0 0">Schwankung: wie stark der Kurs im letzten Jahr typischerweise hoch und runter ging (pro Jahr hochgerechnet). Größter Rückgang: tiefster Fall von einem Hoch aus.</p>' : ''}`;
}

let lotKind = 'buy', planEdit = null, fixBuy = null, sellAll = false;
// Kauf/Verkauf per Stückzahl oder per Euro-Betrag („für 500 € gekauft“)
const lotBy = () => S().lotBy === 'amt' ? 'amt' : 'qty';
const amtCur = sym => (eurAt(1, sym, null) != null ? '€' : unit(sym));
// Euro-Kurs je Stück zum Kurs und Datum (bei Kursen in anderen Währungen: der Kurs selbst)
const perShare = (price, sym, date) => eurAt(price, sym, date || null) ?? price;
function lotHint(sym, form) {
  const box = form?.querySelector('[data-lothint]'); if (!box) return;
  const f = new FormData(form), a = num(f.get('amt')), p = num(f.get('price'));
  const e = p ? perShare(p, sym, String(f.get('date') || '')) : null;
  box.textContent = a && e ? `≈ ${fmtQty(Math.round(a / e * 1e6) / 1e6)} Stück` : '';
}
// Ø Kaufkurs in Euro auf den Wert vom Broker setzen: alle Käufe werden im gleichen Verhältnis angepasst
function setAvgEur(sym, target) {
  const h = S().holdings?.[sym]; if (!h?.qty) return false;
  const cur = h.costE != null ? h.costE / h.qty : toEur(h.price, quoteCur(sym));
  if (!cur || !(target > 0)) return false;
  const f = target / cur;
  const lots = lotsOf(sym).map(l => l.qty > 0 ? { ...l, price: Math.round(l.price * f * 1e6) / 1e6, eur: Math.round((l.eur > 0 ? l.eur : eurAt(l.price, sym, l.date) || l.price) * f * 1e6) / 1e6 } : l);
  setLots(sym, lots);
  return true;
}
function fixAllBuys() {
  const d = depot(), Q = S().quotes;
  if (!d.pos.length) return;
  openSheet('Kaufkurse abgleichen', `<form id="fixall"><p class="small muted" style="margin-top:0">Trag den „Ø Kaufkurs“ aus Trade Republic ein (Position öffnen). Dann stimmen „Seit Kauf“ und Gewinn genau überein. Leer lassen = so lassen.</p>
    <ul class="list">${d.pos.map(p => `<li><div class="grow"><div class="title">${esc(shortName(p.sym, Q[p.sym]))}</div><div class="meta">${fmtQty(p.qty)} Stk · jetzt Ø ${fmtPx(p.buyE)} €</div></div>
      <input class="fix-in" name="${esc(p.sym)}" type="number" step="any" min="0" inputmode="decimal" placeholder="${fmtPx(p.buyE)}" aria-label="Ø Kaufkurs ${esc(shortName(p.sym, Q[p.sym]))} in Euro"></li>`).join('')}</ul>
    <div class="actions"><span class="spacer"></span><button class="btn">Übernehmen</button></div></form>`, {
    onMount(sh, close) {
      sh.querySelector('#fixall').addEventListener('submit', e => {
        e.preventDefault();
        const before = structuredClone(S().holdings); let n = 0;
        for (const inp of e.target.querySelectorAll('.fix-in')) { const v = num(inp.value); if (v && setAvgEur(inp.name, v)) n++; }
        close(); if (!n) return;
        save(); refresh();
        toast(`${n} Kaufkurs${n > 1 ? 'e' : ''} übernommen`, { action: 'Rückgängig', onAction: () => { S().holdings = before; save(); refresh(); } });
      });
    },
  });
}
const DAY_OPTS = [1, 2, 5, 8, 15, 16, 17, 20, 28];
function planBox(sym) {
  if (isPoints(sym) || sym.endsWith('=X')) return '';
  const p = plansOf(sym)[0], cur = quoteCur(sym), ed = planEdit === sym;
  if (!p && !ed) return `<div class="plan-box"><button type="button" class="btn ghost sm" data-planedit>${icon('repeat', 15)} Sparplan anlegen</button><span class="small muted">Monatlich automatisch kaufen</span></div>`;
  if (ed) return `<form class="plan-box plan-form" data-plan-form><b class="small">Sparplan</b>
      <div class="frow"><label class="field"><span>Betrag (€)</span><input name="amount" type="number" min="1" step="any" inputmode="decimal" value="${p?.amount ?? 50}" required></label>
      <label class="field"><span>Am Tag</span><select name="day">${[...new Set([...DAY_OPTS, p?.day].filter(Boolean))].sort((a, b) => a - b).map(d => `<option value="${d}" ${(p?.day ?? 2) === d ? 'selected' : ''}>${d}. des Monats</option>`).join('')}</select></label></div>
      <p class="small muted" style="margin:0 0 8px">Die App trägt jeden Monat an diesem Tag einen Kauf zum aktuellen Kurs ein${cur !== 'EUR' ? ', umgerechnet in Euro' : ''}. Ist die Börse zu, zählt der nächste Handelstag. Bei Trade Republic kannst du Sparpläne am 1., 2., 16. oder 17. ausführen lassen.</p>
      <div class="actions">${p ? '<button type="button" class="btn plain danger" data-plandel>Löschen</button>' : ''}<button type="button" class="btn plain" data-plancancel>Abbrechen</button><span class="spacer"></span><button class="btn">Speichern</button></div></form>`;
  const nx = nextPlanDate(p), n = lotsOf(sym).filter(l => l.plan === p.id).length;
  return `<div class="plan-box ${p.paused ? 'paused' : ''}"><div class="grow"><b>${icon('repeat', 15)} Sparplan: ${fmtNum(p.amount, p.amount % 1 ? 2 : 0)}\u00a0€ am ${p.day}. jeden Monats</b>
      <span class="small muted">${p.paused ? 'Pausiert' : nx ? `Nächste Ausführung ${fmtDay(new Date(nx + 'T12:00').getTime())}` : ''}${n ? ` · schon ${n}× ausgeführt` : ''}</span></div>
    <button type="button" class="btn plain sm" data-planpause>${p.paused ? 'Fortsetzen' : 'Pausieren'}</button><button type="button" class="icon-btn" data-planedit aria-label="Sparplan ändern">${icon('edit', 16)}</button></div>`;
}
function holdForm(sym) {
  const s = S(), q = s.quotes[sym], cur = unit(sym);
  const hold = s.holdings?.[sym] || {}, d = drafts[sym] || {};
  const val = (k, dflt) => esc(String(d[k] ?? dflt ?? ''));
  const lots = lotsOf(sym);
  if (!hold.qty && lotKind === 'sell') lotKind = 'buy';
  // alles in Euro wie beim Broker: Wert jetzt gegen Einstand (Euro-Kurs zum Kaufzeitpunkt)
  const qc = quoteCur(sym), inEur = qc === 'EUR' || qc === 'USD';
  const eur = hold.qty && q ? toEur(q.price * hold.qty, qc) : null;
  const costE = hold.qty ? (hold.costE ?? toEur(hold.price * hold.qty, qc)) : null;
  const g = hold.qty && q ? (inEur && eur != null && costE != null ? eur - costE : (q.price - hold.price) * hold.qty) : null;
  const gCur = inEur && eur != null && costE != null ? '€' : cur;
  const base = gCur === '€' ? costE : hold.price * hold.qty;
  const gp = g != null && base ? g / base * 100 : null;
  const dk = quoteDay([sym]), dayV = hold.qty && q ? dayChange(sym, dk) : null, dayE = dayV != null ? (toEur(dayV, qc) ?? dayV) : null;
  const avgE = costE != null && hold.qty ? costE / hold.qty : null;
  const fq = fmtQty, by = lotBy(), ac = amtCur(sym);
  // Beträge ausgeblendet: nur Prozente, keine Stückzahlen, Käufe oder Eingabefelder
  if (privacyOn()) return `${hold.qty && q ? `<div class="hold-sum"><div><span class="meta">Wert</span><b>${amt('')}</b></div>
        <div><span class="meta">Seit Kauf</span><b class="${tone(gp)}">${signPct(gp)}</b></div>
        <div><span class="meta">${dayLbl(quoteDay([sym]))}</span><b class="${tone(q.pct)}">${signPct(q.pct)}</b></div></div>` : ''}
      <p class="small muted priv-note">${icon('eyeoff', 14)} Beträge sind ausgeblendet. <button type="button" class="btn plain sm" data-priv>Einblenden</button></p>`;
  return `${splitHint([sym])}${g != null ? `<div class="hold-sum"><div><span class="meta">Wert</span><b>${gCur === '€' ? `${fmtNum(eur)}\u00a0€` : `${fmtNum(q.price * hold.qty)}\u00a0${cur}`}</b>${gCur === '€' && cur !== '€' ? `<span class="small muted">≈ ${fmtNum(q.price * hold.qty)}\u00a0${cur}</span>` : `<span class="small muted">${fq(hold.qty)} Stk</span>`}</div>
        <div><span class="meta">Seit Kauf</span><b class="${tone(g)}">${signNum(g)}\u00a0${gCur}</b><span class="small ${tone(gp)}">${signPct(gp)}</span></div>
        <div><span class="meta">${dayLbl(dk)}</span><b class="${tone(dayV)}">${signNum(dayE)}\u00a0${gCur === '€' ? '€' : cur}</b><span class="small muted">${signPct(q.pct)}</span></div></div>
      <div class="avg-row small"><span class="muted">Ø Kaufkurs <b>${avgE != null ? `${fmtPx(avgE)}\u00a0€` : `${fmtPx(hold.price)}\u00a0${cur}`}</b>${avgE != null && cur !== '€' ? ` (${fmtPx(hold.price)}\u00a0${cur})` : ''} · ${fq(hold.qty)} Stk</span>${avgE != null ? '<button type="button" class="btn plain sm" data-fixbuy>Anpassen</button>' : ''}</div>
      ${fixBuy === sym ? `<form class="fixbuy" data-fixbuy-form><label class="field"><span>Ø Kaufkurs laut deinem Broker (€)</span><input name="avg" type="number" step="any" min="0" inputmode="decimal" value="${avgE != null ? Math.round(avgE * 100) / 100 : ''}" required></label>
        <p class="small muted" style="margin:0 0 8px">In Trade Republic findest du ihn, wenn du die Position öffnest („Ø Kaufkurs“). Danach stimmen „Seit Kauf“ und Gewinn genau mit deinem Broker überein.</p>
        <div class="actions"><button type="button" class="btn plain" data-fixbuy-cancel>Abbrechen</button><span class="spacer"></span><button class="btn">Übernehmen</button></div></form>` : ''}` : ''}
      
      ${hold.realized ? `<p class="small" style="margin:-4px 0 10px">Schon realisiert (verkauft): <b class="${tone(hold.realizedE ?? hold.realized)}">${hold.realizedE != null ? `${signNum(hold.realizedE)}\u00a0€` : `${signNum(hold.realized)}\u00a0${cur}`}</b></p>` : ''}
      ${lots.length ? `<div class="lots">${[...lots].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(l => `<div class="lot">
          <span class="lot-k ${l.qty < 0 ? 'sell' : 'buy'}">${l.qty < 0 ? 'Verkauf' : l.plan ? 'Sparplan' : 'Kauf'}</span>
          <span class="lot-d">${l.date ? fmtDay(new Date(l.date + 'T12:00').getTime()) : 'ohne Datum'}</span>
          <span class="lot-v">${fq(l.qty)} × ${fmtPx(l.price)}\u00a0${cur}</span>
          <button type="button" class="icon-btn" data-dellot="${esc(l.id)}" aria-label="Eintrag löschen">${icon('trash', 15)}</button></div>`).join('')}</div>` : '<p class="small muted" style="margin:0 0 10px">Trag deine Käufe ein, dann rechnet die App Durchschnittskurs, Gewinn und Depotwert automatisch aus.</p>'}
      <form data-lot-form>
        <div class="seg sm" style="margin-bottom:8px"><button type="button" data-lotkind="buy" class="${lotKind === 'buy' ? 'on' : ''}">Kauf</button><button type="button" data-lotkind="sell" class="${lotKind === 'sell' ? 'on' : ''}" ${hold.qty ? '' : 'disabled'}>Verkauf</button></div>
        ${lotKind === 'sell' && hold.qty ? `<div class="chips sell-chips">${[25, 50, 75, 100].map(p => `<button type="button" class="chip" data-sellpct="${p}">${p === 100 ? 'Alles' : p + '\u00a0%'}</button>`).join('')}</div>` : ''}
        <div class="seg sm lot-by" style="margin-bottom:8px"><button type="button" data-lotby="qty" class="${by === 'qty' ? 'on' : ''}">Stückzahl</button><button type="button" data-lotby="amt" class="${by === 'amt' ? 'on' : ''}">Betrag in ${ac}</button></div>
        <div class="frow three">${by === 'amt' ? `<label class="field"><span>Betrag (${ac})</span><input name="amt" type="number" step="any" min="0" inputmode="decimal" value="${val('amt', '')}" placeholder="${lotKind === 'sell' && hold.qty && q ? fmtNum(perShare(q.price, sym) * hold.qty, 0) : '500'}"></label>` : `<label class="field"><span>Anzahl</span><input name="qty" type="number" step="any" min="0" inputmode="decimal" value="${val('qty', '')}" placeholder="${lotKind === 'sell' && hold.qty ? fq(hold.qty) : '0'}"></label>`}
          <label class="field"><span>Kurs (${cur})</span><input name="price" type="number" step="any" min="0" inputmode="decimal" value="${val('price', q ? roundPx(q.price) : '')}"></label>
          <label class="field"><span>Datum</span><input name="date" type="date" value="${val('date', dkey())}" max="${dkey()}"></label></div>
        ${by === 'amt' ? `<p class="small muted lot-hint" data-lothint aria-live="polite">${(() => { const a = num(d.amt), px = num(d.price ?? (q ? roundPx(q.price) : null)); return a && px ? `≈ ${fq(Math.round(a / perShare(px, sym, d.date) * 1e6) / 1e6)} Stück` : ''; })()}</p>` : ''}
        <div class="actions"><span class="spacer"></span><button class="btn">${lotKind === 'sell' ? 'Verkauf eintragen' : 'Kauf eintragen'}</button></div>
      </form>`;
}
function alarmForm(sym) {
  const s = S(), q = s.quotes[sym], cur = unit(sym), al = s.alerts?.[sym] || {}, d = drafts[sym] || {};
  const val = (k, dflt) => esc(String(d[k] ?? dflt ?? ''));
  return `<form data-hold-form>
      <div class="frow"><label class="field"><span>Über (${cur})</span><input name="above" type="number" step="any" min="0" inputmode="decimal" value="${val('above', al.above)}" placeholder="${q ? (roundPx(q.price * 1.05)) : ''}"></label>
        <label class="field"><span>Unter (${cur})</span><input name="below" type="number" step="any" min="0" inputmode="decimal" value="${val('below', al.below)}" placeholder="${q ? (roundPx(q.price * 0.95)) : ''}"></label></div>
      ${q ? `<div class="chips qa-chips">${[-10, -5, 5, 10].map(p => `<button type="button" class="chip" data-qa="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)}\u00a0%</button>`).join('')}</div>` : ''}
      ${al.firedAbove || al.firedBelow ? `<p class="small scan-hint" style="margin:6px 0">Schon ausgelöst: ${[al.firedAbove ? `über ${fmtPx(al.above)}` : '', al.firedBelow ? `unter ${fmtPx(al.below)}` : ''].filter(Boolean).join(' und ')}\u00a0${cur}. Trag eine neue Marke ein oder speichere erneut, um den Alarm wieder scharf zu stellen.</p>` : ''}
      <p class="small muted" style="margin:4px 0 0">Du bekommst eine Mitteilung, sobald der Kurs die Marke erreicht (beim nächsten Update, solange die App offen ist).</p>
      <div class="actions">${al.above || al.below ? '<button type="button" class="btn plain" data-clearalarm>Alarm löschen</button>' : ''}<span class="spacer"></span><button class="btn">Alarm speichern</button></div>
    </form>`;
}

function similar(sym) {
  const sec = sectorOf(sym);
  if (!sec || ['Devisen'].includes(sec)) return [];
  const Q = S().quotes;
  return universeNow().filter(u => u.sector === sec && u.sym !== sym && !NO_SUGGEST.has(u.sym))
    .map(u => u.sym).sort((a, b) => (POPULAR.includes(b) - POPULAR.includes(a)) || ((Q[b] ? 1 : 0) - (Q[a] ? 1 : 0))).slice(0, 6);
}

function detail(sym) {
  const s = S(), q = s.quotes[sym], pf = prefs();
  const inList = s.watchlist.includes(sym);
  let range = pf.chart;
  if (range === '1T' && !(q?.day?.c?.length > 1)) range = '1M';
  const from = cameFrom();
  const backLbl = !from || from.startsWith('#/stocks') ? 'Aktien' : 'Zurück';
  const news = newsForSym(sym);
  const sim = similar(sym);
  const u = uni(sym);
  const nav = stepNav(sym);
  const ma = ['6M', '1J', '5J'].includes(range);
  const chart = q ? chartHtml(sym, range) : ''; // zuerst, damit die Anzeige darüber die Chartdaten kennt
  return `<a class="back" href="#/stocks" data-back>${icon('left', 20)} ${backLbl}</a>
    <div class="sd-head">
      ${logo(sym, 'lg')}
      <div class="sd-title"><h1>${esc(shortName(sym, q))}</h1><span class="muted small">${esc([sym, exch(q?.exchange), KIND[kindOf(sym)], u?.sector && !['ETF', 'ETF Themen', 'Krypto', 'Index', 'Rohstoffe', 'Devisen'].includes(u.sector) ? u.sector : ''].filter(Boolean).join(' · '))}</span></div>
      ${nav.prev || nav.next ? `<div class="sd-nav"><button class="icon-btn" data-step="${esc(nav.prev || '')}" ${nav.prev ? '' : 'disabled'} aria-label="Vorheriger Wert">${icon('left', 18)}</button><button class="icon-btn" data-step="${esc(nav.next || '')}" ${nav.next ? '' : 'disabled'} aria-label="Nächster Wert">${icon('right', 18)}</button></div>` : ''}
      <button class="icon-btn lg star-btn ${inList ? 'on' : ''}" data-star aria-pressed="${inList}" aria-label="${inList ? 'Aus der Watchlist entfernen' : 'Zur Watchlist hinzufügen'}">${icon('star', 22)}</button>
    </div>
    ${q ? `<div class="sd-price"><span id="sd-px">${money(q.price, sym)}</span><span id="sd-alt" class="sd-alt">${altPx(q.price, sym)}</span></div>
      <div class="sd-sub"><span id="sd-read">${readout(sym, range)}</span></div>
      <div class="small muted" style="margin-top:2px">Stand ${new Date(q.t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr</div>`
    : `<p class="muted" style="margin:12px 0">Für dieses Symbol gibt es keinen Kurs. Es gehört nicht zu den rund 300 Werten, die die App automatisch lädt. US-Aktien kannst du mit einem kostenlosen Finnhub-Schlüssel ergänzen (Aktien, News, ganz unten).</p>`}
    ${q ? `<section class="card sd-chart" style="margin-top:12px">
      <div id="sd-chart-box">${chart}</div>
      <div class="seg full sm" style="margin-top:10px">${CHART_RANGES.map(r => `<button data-crange="${r}" class="${range === r ? 'on' : ''}">${r}</button>`).join('')}</div>
      <div class="chart-tools">
        <button class="chip ${pf.cmp ? 'on' : ''}" data-ctoggle="cmp" aria-pressed="${!!pf.cmp}">${icon('chart', 13)} Vergleich mit ${esc(BENCH_NAME[benchOf(sym)] || benchOf(sym))}</button>
        <button class="chip ${pf.ma && !pf.cmp ? 'on' : ''}" data-ctoggle="ma" aria-pressed="${!!pf.ma}" ${ma ? '' : 'hidden'}>${icon('trend', 13)} Durchschnittslinien</button>
      </div>
    </section>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('trend', 'green')}Entwicklung</h2></div><div id="sd-perf">${perfGrid(sym)}</div>${sectorRank(sym)}</section>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('chart', 'blue')}Kennzahlen</h2></div><div id="sd-stats">${statsHtml(sym)}</div></section>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('sparkle', 'amber')}Was wäre wenn …</h2></div><div id="sd-whatif">${whatIf(sym)}</div></section>` : ''}
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('wallet', 'green')}Mein Bestand</h2><div class="row" style="gap:6px">${s.holdings?.[sym]?.qty ? `<button class="icon-btn ${privacyOn() ? 'on' : ''}" data-priv aria-pressed="${privacyOn()}" aria-label="${privacyOn() ? 'Beträge einblenden' : 'Beträge ausblenden'}">${icon(privacyOn() ? 'eyeoff' : 'eye', 18)}</button>` : ''}${inList ? '' : `<button class="btn ghost sm" data-add="${esc(sym)}">${icon('plus', 15)} Watchlist</button>`}</div></div>${holdForm(sym)}${privacyOn() ? '' : planBox(sym)}</section>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('bell', 'amber')}Kursalarm</h2></div>${alarmForm(sym)}</section>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('note', 'pink')}Meine Notiz</h2><span class="muted small" id="sd-note-st"></span></div>
      <textarea id="sd-note" rows="3" placeholder="Warum beobachtest du die Aktie? Dein Plan, z. B. „Nachkaufen unter 300 €“ …">${esc(drafts[sym]?.note ?? s.notes?.[sym] ?? '')}</textarea></section>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('news', 'red')}News zu ${esc(shortName(sym, q))}</h2></div>
      <div id="sd-news">${newsList(news, 6, false) || `<div class="empty">${stockNewsNow() && Object.keys(stockNewsNow()).length ? 'Gerade keine aktuellen Meldungen.' : 'News werden geladen …'}</div>`}</div></section>
    ${sim.length ? `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('compass', 'amber')}Ähnliche Werte</h2><span class="muted small">${esc(sectorOf(sym))}</span></div>
      <div class="slist">${sim.map(x => row(x, 'd', { add: true })).join('')}</div></section>` : ''}`;
}

// Auf dem Kopf der Seite nach links/rechts wischen: nächster/vorheriger Wert
function bindSwipe(el) {
  const head = el.querySelector('.sd-head'); if (!head) return;
  let x0 = null, y0 = 0;
  const zone = [head, el.querySelector('.sd-price'), el.querySelector('.sd-sub')].filter(Boolean);
  zone.forEach(z => {
    z.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    z.addEventListener('touchend', e => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dy) > 45) return;
      const nav = stepNav(routeSym()), to = dx < 0 ? nav.next : nav.prev;
      if (to) { navigator.vibrate?.(6); replaceRoute(detailHref(to)); }
    });
  });
}
function redrawChart(el, sym) {
  const box = el.querySelector('#sd-chart-box'); if (!box) return;
  const r = el.querySelector('[data-crange].on')?.dataset.crange || prefs().chart;
  box.innerHTML = chartHtml(sym, r);
  el.querySelector('#sd-read').innerHTML = readout(sym, r);
  el.querySelector('#sd-px').textContent = money(S().quotes[sym].price, sym);
  { const al = el.querySelector('#sd-alt'); if (al) al.textContent = altPx(S().quotes[sym].price, sym); }
  const ma = el.querySelector('[data-ctoggle="ma"]'); if (ma) { ma.hidden = !['6M', '1J', '5J'].includes(r); ma.classList.toggle('on', !!prefs().ma && !prefs().cmp); }
  const cmp = el.querySelector('[data-ctoggle="cmp"]'); if (cmp) cmp.classList.toggle('on', !!prefs().cmp);
  bindChart(el, sym);
}

// Vorheriger/nächster Wert in der Reihenfolge der Watchlist
function stepNav(sym) {
  const pf = prefs(), list = sortedWatch(pf.range, pf.sort), i = list.indexOf(sym);
  if (i < 0) return {};
  return { prev: list[i - 1] || null, next: list[i + 1] || null };
}

// „Was wäre wenn“: Betrag vor x Monaten investiert → heute
let wiAmt = 1000, wiPer = '1J';
const WI = [['1M', 30, '1 Monat'], ['6M', 182, '6 Monaten'], ['1J', 365, '1 Jahr'], ['5J', 1826, '5 Jahren']];
function whatIf(sym) {
  const q = S().quotes[sym], h = historyNow(sym);
  if (!q) return '';
  const per = WI.find(w => w[0] === wiPer) || WI[2];
  const src = per[0] === '5J' ? h?.y5 : h?.y1;
  let then = null, when = null;
  if (src?.c?.length > 1) {
    const cut = src.t[src.t.length - 1] - per[1];
    for (let i = 0; i < src.t.length; i++) if (src.t[i] <= cut || i === 0) { then = src.c[i]; when = src.t[i] * 864e5; }
  } else if (per[0] === '1M' && q.monthPct != null) then = q.price / (1 + q.monthPct / 100);
  else if (per[0] === '1J' && q.yearPct != null) then = q.price / (1 + q.yearPct / 100);
  const cur = isPoints(sym) ? '€' : curSym(quoteCur(sym));
  const chips = `<div class="chips">${WI.map(([k, , l]) => `<button class="chip ${k === per[0] ? 'on' : ''}" data-wi="${k}">vor ${l}</button>`).join('')}</div>`;
  if (!then) return `${chips}<div class="empty">${h ? 'Für diesen Zeitraum fehlen Daten.' : 'Wird geladen …'}</div>`;
  const now = wiAmt * q.price / then, diff = now - wiAmt, pct = (q.price / then - 1) * 100;
  return `${chips}
    <div class="wi">
      <label class="field wi-amt"><span>Betrag (${cur})</span><input id="wi-amt" type="number" min="1" step="any" inputmode="decimal" value="${wiAmt}"></label>
      <div class="wi-res"><span class="meta">Heute wert</span><b class="${tone(diff)}" id="wi-now">${fmtNum(now)}\u00a0${cur}</b><span class="small ${tone(diff)}" id="wi-diff">${signNum(diff)}\u00a0${cur} (${signPct(pct)})</span></div>
    </div>
    <p class="small muted" style="margin:8px 0 0">Gekauft ${when ? `am ${fmtDay(when)} ` : ''}zu ${money(then, sym)}. Nur Kursentwicklung, ohne Dividenden, Gebühren und Währungsschwankungen.</p>`;
}

// Nachladen für die Detailseite (Historie, News) und nur die betroffenen Teile neu zeichnen
function loadDetailData(sym) {
  const el = viewEl;
  const stillHere = () => routeSym() === sym && viewEl === el && el.isConnected;
  const bench = benchOf(sym);
  if (quoteCur(sym) === 'USD' && !historyNow('EURUSD=X')) loadHistory('EURUSD=X');
  if (!historyNow(sym) || !historyNow(bench)) Promise.all([loadHistory(sym), loadHistory(bench)]).then(() => {
    if (!stillHere()) return;
    redrawChart(el, sym);
    const perf = el.querySelector('#sd-perf'); if (perf) perf.innerHTML = perfGrid(sym);
    const st = el.querySelector('#sd-stats'); if (st) st.innerHTML = statsHtml(sym);
    const wi = el.querySelector('#sd-whatif'); if (wi) wi.innerHTML = whatIf(sym);
    if (pendingSplit(sym) && !el.querySelector('[data-split]')) soonRefresh();
  });
  else { loadHistory(sym); loadHistory(bench); }
  if (!Object.keys(earningsNow()).length) loadEarnings().then(d => { if (stillHere() && d?.items?.[sym]) { const st = el.querySelector('#sd-stats'); if (st) st.innerHTML = statsHtml(sym); } });
  loadStockNews().then(() => {
    if (!stillHere()) return;
    const n = el.querySelector('#sd-news');
    if (n) n.innerHTML = newsList(newsForSym(sym), 6, false) || '<div class="empty">Gerade keine aktuellen Meldungen.</div>';
  });
}

export function render(el) {
  viewEl = el;
  const sym = routeSym();
  if (sym) {
    rememberView(sym);
    el.innerHTML = detail(sym);
    bind(el);
    bindChart(el, sym);
    bindSwipe(el);
    loadDetailData(sym);
    return;
  }
  const pf = prefs();
  const tabs = `<div class="seg full stabs" style="margin-bottom:14px">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${pf.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  trackVisit();
  const body = pf.tab === 'watch' ? watchTab() : pf.tab === 'discover' ? discoverTab() : pf.tab === 'news' ? newsTab() : overview();
  el.innerHTML = head() + tabs + body;
  bind(el);
  const need = ['overview', 'watch'].includes(pf.tab) ? seriesNeeds().filter(k => !historyNow(k) && !historyTried(k)) : [];
  if (need.length) Promise.all(need.map(loadHistory)).then(() => { if (viewEl === el && el.isConnected && !routeSym()) soonRefresh(); });
  if (!earningsNow() || !Object.keys(earningsNow()).length) loadEarnings().then(d => { if (d && Object.keys(d.items || {}).length && viewEl === el && el.isConnected && !routeSym() && prefs().tab === 'overview' && myEarnings(45).length) soonRefresh(); });
  if (!Object.keys(stockNewsNow()).length) loadStockNews().then(d => { if (d && Object.keys(d.items || {}).length && viewEl === el && el.isConnected && !routeSym() && ['news', 'overview'].includes(prefs().tab)) soonRefresh(); });
}

// ---------- Aktionen ----------
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
async function doRefresh() {
  loading = true; refresh();
  const before = feedInfo()?.updated;
  try {
    await Promise.all([refreshStocks(), loadStockNews()]);
    toast(S().apiKey || feedInfo()?.updated !== before ? 'Kurse und News aktualisiert' : `Schon aktuell (Stand ${timeAgo(before)}). Neue Kurse kommen etwa alle 30 Minuten.`);
  }
  catch (e) { toast(e.message); }
  loading = false;
  if (location.hash.startsWith('#/stocks')) refresh();
}

function addSym(sym) {
  const s = S();
  if (s.watchlist.includes(sym)) { toast('Schon in deiner Watchlist'); return; }
  s.watchlist.push(sym);
  if (s.giantsOff?.includes(sym)) s.giantsOff = s.giantsOff.filter(x => x !== sym);
  save();
  query = '';
  const name = shortName(sym, s.quotes[sym]);
  toast(`${name} zur Watchlist hinzugefügt${s.quotes[sym] ? '' : ' · Kurs folgt beim nächsten Update'}`, {
    action: 'Rückgängig', onAction: () => { s.watchlist = s.watchlist.filter(x => x !== sym); save(); refresh(); },
  });
  navigator.vibrate?.(8);
  refresh();
}
function removeSym(sym) {
  const s = S(), i = s.watchlist.indexOf(sym);
  if (i < 0) return;
  s.watchlist.splice(i, 1);
  // Billionen-Firma bewusst entfernt: nicht automatisch wieder hinzufügen
  const giant = s.quotes[sym]?.marketCap >= TRILLION;
  if (giant) s.giantsOff = [...new Set([...(s.giantsOff || []), sym])];
  save();
  toast(`${shortName(sym, s.quotes[sym])} aus der Watchlist entfernt`, {
    action: 'Rückgängig', onAction: () => { if (!s.watchlist.includes(sym)) s.watchlist.splice(Math.min(i, s.watchlist.length), 0, sym); if (giant) s.giantsOff = (s.giantsOff || []).filter(x => x !== sym); save(); refresh(); },
  });
  refresh();
}
function moveSym(sym, dir) {
  const s = S(), i = s.watchlist.indexOf(sym), j = i + dir;
  if (i < 0 || j < 0 || j >= s.watchlist.length) return;
  [s.watchlist[i], s.watchlist[j]] = [s.watchlist[j], s.watchlist[i]];
  prefs().sort = 'own';
  save({ touch: false }); refresh();
}

// Seite einer Aktie öffnen (auch aus der Suche)
export function openDetail(sym) { location.hash = detailHref(sym); }

function rowMenu(sym) {
  const s = S(), inList = s.watchlist.includes(sym);
  const acts = [['open', icon('chart', 20), 'Chart und Details öffnen']];
  if (inList) { acts.push(['top', icon('arrowup', 20), 'Ganz nach oben']); acts.push(['rm', icon('trash', 20), 'Aus der Watchlist entfernen', true]); }
  else acts.push(['add', icon('plus', 20), 'Zur Watchlist hinzufügen']);
  actionMenu(shortName(sym, s.quotes[sym]), acts, k => {
    if (k === 'open') openDetail(sym);
    if (k === 'add') addSym(sym);
    if (k === 'rm') removeSym(sym);
    if (k === 'top') { s.watchlist = [sym, ...s.watchlist.filter(x => x !== sym)]; prefs().sort = 'own'; save(); refresh(); toast('Ganz oben in der Watchlist'); }
  });
}

// ---------- Depot aus Screenshot ----------
// Am PC: Screenshot einfach mit Strg/Cmd+V auf der Aktienseite einfügen
document.addEventListener('paste', e => {
  if (!location.hash.startsWith('#/stocks') || e.target.closest?.('input, textarea')) return;
  const fs = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/'));
  if (!fs.length) return;
  // Im offenen Prüf-Fenster ergänzt Einfügen die Liste, sonst startet eine neue Erkennung
  if (addToReview?.(fs)) { e.preventDefault(); return; }
  if (document.querySelector('.sheet-backdrop')) return;
  e.preventDefault(); scanDepot(fs);
});
let addToReview = null;
function pickScreenshot(cb = scanDepot) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
  inp.onchange = () => { const fs = [...(inp.files || [])]; if (fs.length) cb(fs); };
  inp.click();
}
// Screenshots lesen; zeigt Fortschritt in einem eigenen Fenster und liefert die erkannten Positionen
async function readShots(files) {
  const { el, close } = openSheet('Depot erkennen', `<div class="scan">
      <p class="small muted" style="margin:0 0 10px">Die Texterkennung läuft nur auf deinem Gerät. Der Screenshot wird nirgendwohin hochgeladen.</p>
      <div class="scan-prog"><i style="width:3%"></i></div><p class="small" id="scan-st">Texterkennung wird geladen …</p></div>`);
  const st = el.querySelector('#scan-st'), bar = el.querySelector('.scan-prog i');
  try {
    const mod = await import('../services/depotscan.js');
    await getUniverse();
    const res = await mod.recognizeAll(files, m => { if (!el.isConnected) return; st.textContent = `${m.status} … ${Math.round(m.progress * 100)} %`; bar.style.width = `${Math.max(3, (m.status.startsWith('Text wird erkannt') ? 0.3 + m.progress * 0.7 : m.progress * 0.3) * 100)}%`; });
    if (!el.isConnected) return null;
    close();
    return { mod, parsed: mod.mergeParsed(res.map(r => mod.parseDepot(r))), text: res.map(r => r.text).join('\n----\n') };
  } catch (e) {
    if (el.isConnected) { st.textContent = e.message || 'Das hat nicht geklappt.'; bar.parentElement.remove(); }
    return null;
  }
}
export async function scanDepot(files) {
  const r = await readShots(Array.isArray(files) ? files : [files]);
  if (r) reviewScan(r.mod, r.parsed, r.text);
}
function reviewScan(mod, parsed, text) {
  const s = S(), U = universeNow();
  let mode = mod.guessPctMode ? mod.guessPctMode(parsed) : 'buy', replace = Object.keys(s.holdings || {}).length > 0;
  const autoDay = mode === 'day';
  const list = () => mod.toPositions(parsed, { pctMeans: mode });
  const cur = c => curSym(c);
  const body = () => {
    const pos = list(), found = pos.filter(p => p.sym), sum = pos.reduce((a, p) => a + (p.value || 0), 0);
    if (!pos.length) return `<p>Auf dem Bild habe ich keine Positionen gefunden.</p><p class="small muted">Am besten klappt es mit einem Screenshot der Depot-Übersicht, auf dem Name und Wert in Euro jeder Position zu sehen sind. Du kannst auch mehrere Screenshots nacheinander übernehmen.</p>
      <details class="small muted"><summary>Erkannter Text</summary><pre class="scan-raw">${esc(text.slice(0, 2000))}</pre></details>
      <div class="actions"><button type="button" class="btn ghost" data-more>Anderen Screenshot wählen</button><span class="spacer"></span><button class="btn" data-close>OK</button></div>`;
    const gainOnly = pos.length && pos.every(p => p.pctFromGain || p.pct == null);
    return `<p class="small muted" style="margin:0 0 8px">${found.length} von ${pos.length} Positionen erkannt${parsed.total ? ` · Depot laut Bild ${fmtNum(parsed.total)} €, erkannt ${fmtNum(sum)} €` : ''}. Prüf kurz Anzahl und Kaufkurs.</p>
      ${autoDay && mode === 'day' ? `<p class="small scan-hint">Die Prozente im Bild sind die <b>heutige</b> Veränderung, nicht „seit Kauf“. Daraus lässt sich dein Kaufkurs nicht berechnen. Übernimm das Depot und trag danach unter „Kaufkurse abgleichen“ den Ø Kaufkurs aus Trade Republic ein, oder stell in Trade Republic auf „Seit Kauf“ und mach einen neuen Screenshot.</p>` : ''}
      ${parsed.total && sum < parsed.total * 0.97 ? `<p class="small scan-hint">Es fehlen noch ${fmtNum(parsed.total - sum)} €. Hat dein Depot mehr Positionen? Scroll in Trade Republic weiter und füg einen zweiten Screenshot hinzu.</p>` : ''}
      <div class="row" style="gap:8px;margin-bottom:8px;flex-wrap:wrap">${gainOnly ? '' : `<div class="seg sm"><button type="button" data-pm="buy" class="${mode === 'buy' ? 'on' : ''}">% = seit Kauf</button><button type="button" data-pm="day" class="${mode === 'day' ? 'on' : ''}">% = heute</button></div>`}<span class="spacer"></span><button type="button" class="btn ghost sm" data-more>${icon('plus', 15)} Weiterer Screenshot</button></div>
      <div class="scan-list">${pos.map((p, i) => `<div class="scan-row ${p.sym ? '' : 'unknown'}" data-i="${i}">
        <label class="scan-check"><input type="checkbox" ${p.sym && p.qty ? 'checked' : ''} data-use></label>
        <div class="scan-main">
          ${p.sym ? `<b>${esc(shortName(p.sym, s.quotes[p.sym]))}</b>${p.guess ? `<span class="scan-guess small">Vermutet: „${esc(p.label)}“ passt zum Wert deiner Position</span>` : ''}<span class="muted small">${esc(p.sym)} · ${p.value != null ? `${fmtNum(p.value)} €` : ''}${p.gain != null ? ` · ${p.gain >= 0 ? '+' : '−'}${fmtNum(Math.abs(p.gain))} € (${signPct(p.pct)})` : p.pct != null ? ` · ${signPct(p.pct)}` : ''}</span>`
            : `<span class="small">Nicht erkannt: <b>${esc(p.label)}</b>${p.value != null ? ` · ${fmtNum(p.value)} €` : ''}</span><input list="scan-uni" data-pick placeholder="Aktie wählen …" autocomplete="off">`}
          <div class="scan-in"><label><span>Anzahl</span><input type="number" step="any" min="0" inputmode="decimal" data-qty value="${p.qty ?? ''}"></label>
            <label><span>Kaufkurs${p.sym ? ` (${cur(p.cur)})` : ''}</span><input type="number" step="any" min="0" inputmode="decimal" data-buy value="${p.buy ?? ''}"></label></div>
        </div></div>`).join('')}</div>
      <datalist id="scan-uni">${U.map(u => `<option value="${esc(u.name)} (${esc(u.sym)})"></option>`).join('')}</datalist>
      ${Object.keys(s.holdings || {}).length ? `<label class="row small" style="gap:8px;margin:12px 0 0;align-items:center"><input type="checkbox" data-replace ${replace ? 'checked' : ''}> Bisheriges Depot ersetzen (sonst werden die Positionen ergänzt)</label>` : ''}
      <div class="actions"><button type="button" class="btn plain" data-close>Abbrechen</button><span class="spacer"></span><button type="button" class="btn" data-apply>Ins Depot übernehmen</button></div>`;
  };
  openSheet('Depot prüfen', `<div class="scan-review">${body()}</div>`, {
    onMount(el, close) {
      const box = el.querySelector('.scan-review');
      const redraw = () => { box.innerHTML = body(); box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close)); };
      box.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
      let busy = false;
      const addMore = async fs => {
        if (busy) return; busy = true;
        box.innerHTML = `<div class="scan"><div class="scan-prog"><i style="width:3%"></i></div><p class="small" id="scan-st">Weiterer Screenshot wird gelesen …</p></div>`;
        const st = box.querySelector('#scan-st'), bar = box.querySelector('.scan-prog i');
        try {
          const res = await mod.recognizeAll(fs, m => { if (!box.isConnected) return; st.textContent = `${m.status} … ${Math.round(m.progress * 100)} %`; bar.style.width = `${Math.max(3, m.progress * 100)}%`; });
          const n0 = parsed.items.length;
          parsed = mod.mergeParsed([parsed, ...res.map(r => mod.parseDepot(r))]);
          text += '\n----\n' + res.map(r => r.text).join('\n----\n');
          busy = false; redraw();
          toast(parsed.items.length > n0 ? `${parsed.items.length - n0} weitere Position${parsed.items.length - n0 > 1 ? 'en' : ''} gefunden` : 'Keine neuen Positionen gefunden');
        } catch (err) { busy = false; redraw(); toast(err.message || 'Das hat nicht geklappt.'); }
      };
      addToReview = fs => { if (!box.isConnected) { addToReview = null; return false; } addMore(fs); return true; };
      box.addEventListener('click', e => {
        if (e.target.closest('[data-more]')) { pickScreenshot(addMore); return; }
        const pm = e.target.closest('[data-pm]');
        if (pm) { mode = pm.dataset.pm; redraw(); return; }
        if (!e.target.closest('[data-apply]')) return;
        const chosen = [];
        box.querySelectorAll('.scan-row').forEach(r => {
          if (!r.querySelector('[data-use]').checked) return;
          const p = list()[Number(r.dataset.i)];
          let sym = p.sym;
          const pick = r.querySelector('[data-pick]')?.value || '';
          if (!sym) sym = pick.match(/\(([^()]+)\)\s*$/)?.[1] || null;
          if (sym && (!p.sym || p.guess) && p.label) mod.learnAlias(p.label, sym); // fürs nächste Mal merken
          const qty = parseFloat(String(r.querySelector('[data-qty]').value).replace(',', '.'));
          const buy = parseFloat(String(r.querySelector('[data-buy]').value).replace(',', '.'));
          // Gewinn in € steht im Bild und Kaufkurs nicht geändert: Einstand in Euro genau übernehmen (Wert − Gewinn)
          const exactE = sym === p.sym && p.gain != null && p.value && Number.isFinite(buy) && Math.abs(buy - (p.buy ?? NaN)) < 0.005 && qty > 0 ? (p.value - p.gain) / qty : null;
          if (sym && qty > 0) chosen.push({ sym, qty, buy: Number.isFinite(buy) ? buy : (s.quotes[sym]?.price ?? 0), exactE });
        });
        if (!chosen.length) { toast('Keine Position ausgewählt'); return; }
        replace = !!box.querySelector('[data-replace]')?.checked;
        const before = JSON.parse(JSON.stringify(s.holdings || {})), beforeW = [...s.watchlist];
        if (replace) s.holdings = {};
        for (const c of chosen) {
          const e = c.exactE ?? eurAt(c.buy, c.sym, null);
          if (c.exactE != null && quoteCur(c.sym) === 'EUR') c.buy = Math.round(c.exactE * 10000) / 10000;
          const lot = { id: Math.random().toString(36).slice(2, 9), qty: c.qty, price: c.buy, date: dkey(), src: 'screenshot', ...(e ? { eur: e } : {}) };
          setLots(c.sym, replace ? [lot] : [...lotsOf(c.sym), lot]);
          if (!s.watchlist.includes(c.sym)) s.watchlist.push(c.sym);
        }
        save(); close(); refresh();
        toast(`${chosen.length} Position${chosen.length > 1 ? 'en' : ''} übernommen`, { action: 'Rückgängig', onAction: () => { s.holdings = before; s.watchlist = beforeW; save(); refresh(); } });
      });
      box.addEventListener('change', e => {
        const pk = e.target.closest('[data-pick]');
        if (!pk) return;
        const sym = pk.value.match(/\(([^()]+)\)\s*$/)?.[1], q = sym && s.quotes[sym], r = pk.closest('.scan-row'), p = list()[Number(r.dataset.i)];
        if (!q) return;
        const px = toEur(q.price, quoteCur(sym)) ?? q.price;
        if (p.value && !r.querySelector('[data-qty]').value) r.querySelector('[data-qty]').value = Math.round(p.value / px * 10000) / 10000;
        if (!r.querySelector('[data-buy]').value) r.querySelector('[data-buy]').value = roundPx(mode === 'buy' && p.pct != null ? q.price / (1 + p.pct / 100) : q.price);
        r.querySelector('[data-use]').checked = true;
      });
    },
  });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-refresh]', doRefresh);
  on(el, 'click', '[data-tab]', (e, t) => { prefs().tab = t.dataset.tab; editMode = false; save({ touch: false }); refresh(); scrollTo({ top: 0 }); });
  on(el, 'click', '[data-range]', (e, t) => { prefs().range = t.dataset.range; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-sortmenu]', () => {
    const cur = prefs().sort;
    actionMenu('Sortieren', SORTS.map(([k, l]) => [k, icon(k === cur ? 'check' : 'shuffle', 20), l]), k => { prefs().sort = k; save({ touch: false }); refresh(); });
  });
  on(el, 'click', '[data-scan]', e => { e.stopPropagation(); pickScreenshot(); });
  on(el, 'click', '[data-dlayout]', () => { const p = prefs(); p.dlayout = p.dlayout === 'tiles' ? 'list' : 'tiles'; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-since-x]', () => { visitSnap = null; refresh(); });
  let noteT = null;
  on(el, 'input', '#sd-note', (e, t) => {
    const sym = routeSym(); if (!sym) return;
    clearTimeout(noteT);
    (drafts[sym] ||= {}).note = t.value;
    const st = el.querySelector('#sd-note-st'); if (st) st.textContent = '…';
    noteT = setTimeout(() => { const s = S(); s.notes ||= {}; const v = t.value.trim(); if (v) s.notes[sym] = v; else delete s.notes[sym]; delete drafts[sym]?.note; save({ touch: false }); if (st) st.textContent = 'Gespeichert'; }, 500);
  });
  on(el, 'click', '[data-layout]', () => { const p = prefs(); p.layout = p.layout === 'tiles' ? 'list' : 'tiles'; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-depot]', (e, t) => { prefs().depot = t.dataset.depot; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-edit]', () => { editMode = !editMode; refresh(); });
  on(el, 'click', '[data-src]', (e, t) => { const p = prefs(); p.src = t.dataset.src; p.sec = ''; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-sec]', (e, t) => { const p = prefs(); p.sec = p.sec === t.dataset.sec ? '' : t.dataset.sec; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-priv]', e => {
    e.stopPropagation();
    const st = S(); st.privacy = !st.privacy; save({ touch: false }); refresh();
    toast(st.privacy ? 'Beträge ausgeblendet: nur noch Prozente sichtbar' : 'Beträge wieder sichtbar');
  });
  on(el, 'click', '[data-giants]', () => {
    const s = S(); s.autoGiants = s.autoGiants === false;
    if (s.autoGiants) { s.giantsOff = []; const add = syncGiants(); toast(add.length ? `${add.length} Billionen-Firma${add.length > 1 ? 'en' : ''} hinzugefügt` : 'Alle Billionen-Firmen sind schon dabei'); }
    else toast('Billionen-Firmen werden nicht mehr automatisch hinzugefügt');
    save(); refresh();
  });
  on(el, 'click', '[data-group]', () => { const p = prefs(); p.group = !p.group; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-mv]', (e, t) => { e.stopPropagation(); moveSym(t.dataset.sym, Number(t.dataset.mv)); });
  on(el, 'click', '[data-rmw]', (e, t) => { e.stopPropagation(); removeSym(t.dataset.rmw); });
  on(el, 'click', '[data-cycle]', e => {
    if (!el.querySelector('[data-range]')) return;
    e.stopPropagation();
    const p = prefs(); p.range = { d: 'w', w: 'm', m: 'y', y: 'd' }[p.range] || 'd'; save({ touch: false }); refresh();
  });
  on(el, 'click', '[data-add]', (e, t) => { e.stopPropagation(); e.preventDefault(); addSym(t.dataset.add); });
  on(el, 'click', '[data-hide]', (e, t) => {
    e.stopPropagation();
    const s = S(); s.hiddenSugg = [...new Set([...(s.hiddenSugg || []), t.dataset.hide])].slice(-60);
    save({ touch: false }); refresh();
    toast('Vorschlag ausgeblendet', { action: 'Rückgängig', onAction: () => { s.hiddenSugg = s.hiddenSugg.filter(x => x !== t.dataset.hide); save({ touch: false }); refresh(); } });
  });
  on(el, 'click', '[data-open]', (e, t) => {
    if (e.target.closest('[data-add],[data-hide],[data-mv],[data-rmw],[data-delclosed]') || (e.target.closest('[data-cycle]') && el.querySelector('[data-range]'))) return;
    if (editMode && t.closest('.slist') && el.querySelector('[data-edit]')) return;
    openDetail(t.dataset.open);
  });
  on(el, 'keydown', '[data-open]', (e, t) => { if (e.key === 'Enter' && e.target === t) openDetail(t.dataset.open); });
  longPress(el, '[data-open]', it => rowMenu(it.dataset.open));
  on(el, 'input', '#sym-q', (e, t) => {
    query = t.value;
    el.querySelector('#sres').innerHTML = searchResults();
    const main = el.querySelector('#watch-main'); if (main) main.hidden = !!query;
  });
  on(el, 'click', '[data-clearq]', () => { query = ''; refresh(); });
  on(el, 'submit', '[data-key]', e => {
    e.preventDefault();
    const v = el.querySelector('#fh-key').value.trim();
    if (!v) return;
    state.stocks.apiKey = v; save(); doRefresh();
  });
  on(el, 'click', '[data-forme]', () => { symFilter = Object.values(S().holdings || {}).some(h => h?.qty > 0) ? 'depot' : '*'; newsN = 10; prefs().tab = 'news'; save({ touch: false }); refresh(); scrollTo({ top: 0 }); });
  on(el, 'click', '[data-nsym]', (e, t) => { symFilter = t.dataset.nsym; newsN = 10; refresh(); });
  on(el, 'click', '[data-morenews]', () => { newsN += 10; refresh(); });
  on(el, 'click', '[data-nlang]', (e, t) => { prefs().nlang = t.dataset.nlang; newsN = 10; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-read]', (e, t) => { markRead(t.dataset.read); setTimeout(() => t.classList.add('read'), 300); });
  on(el, 'click', '[data-cat]', (e, t) => { prefs().cat = t.dataset.cat; save({ touch: false }); refresh(); });

  // Detailseite
  on(el, 'click', '[data-back]', e => { if (cameFrom()) { e.preventDefault(); history.back(); } });
  on(el, 'click', '[data-star]', () => { const sym = routeSym(); if (!sym) return; S().watchlist.includes(sym) ? removeSym(sym) : addSym(sym); });
  on(el, 'click', '[data-crange]', (e, t) => {
    const sym = routeSym(); if (!sym) return;
    const r = t.dataset.crange;
    prefs().chart = r; save({ touch: false });
    el.querySelectorAll('[data-crange]').forEach(b => b.classList.toggle('on', b === t));
    redrawChart(el, sym);
    if (['1M', '6M', '1J', '5J'].includes(r) && !historyNow(sym)) loadDetailData(sym);
  });
  on(el, 'click', '[data-ctoggle]', (e, t) => {
    const sym = routeSym(); if (!sym) return;
    const p = prefs(), k = t.dataset.ctoggle;
    p[k] = !p[k]; if (k === 'cmp' && p.cmp) p.ma = false; if (k === 'ma' && p.ma) p.cmp = false;
    save({ touch: false });
    redrawChart(el, sym);
    if (p.cmp && !historyNow(benchOf(sym))) loadDetailData(sym);
  });
  on(el, 'click', '[data-step]', (e, t) => { if (t.dataset.step) replaceRoute(detailHref(t.dataset.step)); });
  on(el, 'click', '[data-wi]', (e, t) => { const sym = routeSym(); if (!sym) return; wiPer = t.dataset.wi; el.querySelector('#sd-whatif').innerHTML = whatIf(sym); });
  on(el, 'input', '#wi-amt', (e, t) => {
    const sym = routeSym(), v = parseFloat(String(t.value).replace(',', '.'));
    if (!sym || !(v > 0)) return;
    wiAmt = v;
    const tmp = document.createElement('div'); tmp.innerHTML = whatIf(sym);
    for (const id of ['wi-now', 'wi-diff']) { const a = el.querySelector('#' + id), b = tmp.querySelector('#' + id); if (a && b) { a.outerHTML = b.outerHTML; } }
  });
  on(el, 'click', '[data-qa]', (e, t) => {
    const sym = routeSym(), q = S().quotes[sym]; if (!q) return;
    const p = Number(t.dataset.qa), name = p > 0 ? 'above' : 'below';
    const v = roundPx(q.price * (1 + p / 100));
    const inp = el.querySelector(`[data-hold-form] input[name=${name}]`); inp.value = v;
    (drafts[sym] ||= {})[name] = String(v);
    inp.classList.add('flash'); setTimeout(() => inp.classList.remove('flash'), 600);
  });
  on(el, 'input', '[data-hold-form] input, [data-lot-form] input', (e, t) => { const sym = routeSym(); if (sym) (drafts[sym] ||= {})[t.name] = t.value; });
  on(el, 'submit', '[data-hold-form]', e => {
    e.preventDefault();
    const sym = routeSym(); if (!sym) return;
    const s = S(), f = new FormData(e.target);
    const above = num(f.get('above')), below = num(f.get('below'));
    const px = s.quotes[sym]?.price;
    if (px && above && px >= above) { toast(`Der Kurs liegt schon über ${fmtPx(above)} ${unit(sym)}`); return; }
    if (px && below && px <= below) { toast(`Der Kurs liegt schon unter ${fmtPx(below)} ${unit(sym)}`); return; }
    s.alerts ||= {};
    if (above || below) s.alerts[sym] = { above, below }; else delete s.alerts[sym];
    if ((above || below) && !s.watchlist.includes(sym)) s.watchlist.push(sym);
    for (const k of ['above', 'below']) delete drafts[sym]?.[k];
    save(); refresh(); toast(above || below ? 'Kursalarm gespeichert' : 'Kursalarm entfernt');
  });
  on(el, 'click', '[data-clearalarm]', () => { const sym = routeSym(); if (!sym) return; delete S().alerts?.[sym]; for (const k of ['above', 'below']) delete drafts[sym]?.[k]; save(); refresh(); toast('Kursalarm entfernt'); });
  on(el, 'click', '[data-sellpct]', (e, t) => {
    const sym = routeSym(), have = S().holdings?.[sym]?.qty || 0; if (!have) return;
    const p = Number(t.dataset.sellpct);
    const v = p === 100 ? have : Math.round(have * p / 100 * 1e4) / 1e4;
    const form = el.querySelector('[data-lot-form]'), inp = form.querySelector('input[name=qty], input[name=amt]');
    if (inp.name === 'amt') { const fd = new FormData(form), px = num(fd.get('price')) ?? S().quotes[sym]?.price ?? 0; const a = Math.round(perShare(px, sym, String(fd.get('date') || '')) * v * 100) / 100; inp.value = a; (drafts[sym] ||= {}).amt = String(a); sellAll = p === 100; lotHint(sym, form); }
    else { inp.value = v; (drafts[sym] ||= {}).qty = String(v); }
    el.querySelectorAll('[data-sellpct]').forEach(b => b.classList.toggle('on', b === t));
    inp.classList.add('flash'); setTimeout(() => inp.classList.remove('flash'), 600);
  });
  on(el, 'click', '[data-lotkind]', (e, t) => { lotKind = t.dataset.lotkind; sellAll = false; refresh(); });
  on(el, 'click', '[data-lotby]', (e, t) => { S().lotBy = t.dataset.lotby; sellAll = false; save({ touch: false }); refresh(); el.querySelector('[data-lot-form] input[name=qty], [data-lot-form] input[name=amt]')?.focus(); });
  on(el, 'input', '[data-lot-form] input', (e, t) => { if (t.name === 'amt') sellAll = false; const sym = routeSym(); if (sym && lotBy() === 'amt') lotHint(sym, t.form); });
  on(el, 'submit', '[data-lot-form]', e => {
    e.preventDefault();
    const sym = routeSym(); if (!sym) return;
    const s = S(), f = new FormData(e.target);
    const price = num(f.get('price')), date = String(f.get('date') || ''), byAmt = lotBy() === 'amt';
    const have = s.holdings?.[sym]?.qty || 0;
    let qty = num(f.get('qty'));
    if (byAmt) {
      // Betrag → Stückzahl über den Euro-Kurs je Stück an dem Tag
      const a = num(f.get('amt')), e = price ? perShare(price, sym, date) : null;
      if (!a || !price) { toast('Bitte Betrag und Kurs eintragen'); return; }
      qty = lotKind === 'sell' && sellAll ? have : Math.round(a / e * 1e6) / 1e6;
    }
    if (!qty || price == null) { toast('Bitte Anzahl und Kurs eintragen'); return; }
    if (lotKind === 'sell') {
      // leicht über dem Bestand (Rundung) oder winziger Rest danach → komplett verkaufen
      if (qty > have * 1.005 + 1e-9) { toast(byAmt ? `Du hast nur ${fmtQty(have)} Stück (≈ ${fmtNum(perShare(price, sym, date) * have)} ${amtCur(sym)})` : `Du hast nur ${fmtQty(have)} Stück`); return; }
      if (date) { const then = heldBefore(sym, dkey(new Date(new Date(date + 'T12:00').getTime() + 864e5))); if (Math.min(qty, have) > then * 1.005 + 1e-9) { toast(`Am ${fmtDay(new Date(date + 'T12:00').getTime())} hattest du laut deinen Einträgen erst ${fmtQty(then)} Stück`); return; } }
      if (qty >= have || isDust(have - qty, have, price)) qty = have;
      qty = -qty;
    }
    const prev = s.holdings?.[sym] ? structuredClone(s.holdings[sym]) : null;
    setLots(sym, [...lotsOf(sym), { id: Math.random().toString(36).slice(2, 9), qty, price, date, ...(eurAt(price, sym, date) ? { eur: eurAt(price, sym, date) } : {}) }]);
    if (!s.watchlist.includes(sym)) s.watchlist.push(sym);
    for (const k of ['qty', 'amt', 'price', 'date']) delete drafts[sym]?.[k];
    lotKind = 'buy'; sellAll = false;
    const gone = qty < 0 && !(s.holdings?.[sym]?.qty > 0);
    save(); refresh(); navigator.vibrate?.(8);
    toast(qty > 0 ? (byAmt ? `Kauf eingetragen: ${fmtQty(qty)} Stück` : 'Kauf eingetragen') : gone ? 'Alles verkauft – Position ist aus dem Depot raus' : 'Verkauf eingetragen', { action: 'Rückgängig', onAction: () => {
      const H = S().holdings; if (prev) H[sym] = prev; else delete H[sym]; save(); refresh(); } });
  });
  on(el, 'click', '[data-fixbuy]', () => { fixBuy = routeSym(); refresh(); el.querySelector('[data-fixbuy-form] input')?.focus(); });
  on(el, 'click', '[data-fixbuy-cancel]', () => { fixBuy = null; refresh(); });
  on(el, 'submit', '[data-fixbuy-form]', e => {
    e.preventDefault();
    const sym = routeSym(), v = num(new FormData(e.target).get('avg'));
    if (!v) { toast('Bitte Kaufkurs eintragen'); return; }
    const before = structuredClone(S().holdings[sym]);
    if (!setAvgEur(sym, v)) { toast('Das hat nicht geklappt'); return; }
    fixBuy = null; save(); refresh();
    toast('Ø Kaufkurs übernommen', { action: 'Rückgängig', onAction: () => { S().holdings[sym] = before; save(); refresh(); } });
  });
  on(el, 'click', '[data-fixall]', () => fixAllBuys());
  on(el, 'click', '[data-split]', (e, t) => {
    const p = pendingSplit(t.dataset.split); if (!p) return;
    const before = structuredClone(S().holdings[p.sym]);
    applySplit(p); save(); refresh();
    toast('Stückzahl und Kaufkurs angepasst', { action: 'Rückgängig', onAction: () => { S().holdings[p.sym] = before; save(); refresh(); } });
  });
  on(el, 'click', '[data-score]', () => openScore());
  on(el, 'click', '[data-divm]', (e, t) => { divSel = t.dataset.divm; const box = t.closest('[data-dcal]'); if (box) box.outerHTML = divCalendar(privacyOn(), S().quotes); });
  on(el, 'keydown', '[data-score]', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openScore(); } });
  on(el, 'click', '[data-taxlimit]', (e, t) => { S().taxLimit = Number(t.dataset.taxlimit); save(); refresh(); });
  on(el, 'click', '[data-planedit]', () => { planEdit = routeSym(); refresh(); });
  on(el, 'click', '[data-plancancel]', () => { planEdit = null; refresh(); });
  on(el, 'click', '[data-planpause]', () => { const p = plansOf(routeSym())[0]; if (!p) return; p.paused = !p.paused; if (!p.paused) p.last = new Date().toLocaleDateString('sv-SE'); save(); refresh(); toast(p.paused ? 'Sparplan pausiert' : 'Sparplan läuft wieder'); });
  on(el, 'click', '[data-plandel]', () => {
    const s = S(), sym = routeSym(), p = plansOf(sym)[0]; if (!p) return;
    s.plans = s.plans.filter(x => x !== p); planEdit = null; save(); refresh();
    toast('Sparplan gelöscht (bisherige Käufe bleiben)', { action: 'Rückgängig', onAction: () => { S().plans.push(p); save(); refresh(); } });
  });
  on(el, 'submit', '[data-plan-form]', e => {
    e.preventDefault();
    const s = S(), sym = routeSym(), f = new FormData(e.target);
    const amount = num(f.get('amount')), day = Number(f.get('day'));
    if (!amount || !day) { toast('Bitte Betrag eintragen'); return; }
    s.plans ||= [];
    const today = new Date().toLocaleDateString('sv-SE');
    let p = plansOf(sym)[0];
    if (p) Object.assign(p, { amount, day });
    else { p = { id: Math.random().toString(36).slice(2, 8), sym, amount, day, start: today, last: today }; s.plans.push(p); }
    if (!s.watchlist.includes(sym)) s.watchlist.push(sym);
    planEdit = null; save(); refresh();
    toast(`Sparplan gespeichert: ${fmtNum(amount, amount % 1 ? 2 : 0)} € am ${day}.`);
  });
  on(el, 'click', '[data-delclosed]', (e, t) => {
    e.stopPropagation();
    const s = S(), sym = t.dataset.delclosed, h = s.holdings?.[sym]; if (!h) return;
    delete s.holdings[sym]; save(); refresh();
    toast('Aus „Verkaufte Positionen“ gelöscht', { action: 'Rückgängig', onAction: () => { S().holdings[sym] = h; save(); refresh(); } });
  });
  on(el, 'click', '[data-dellot]', (e, t) => {
    const sym = routeSym(); if (!sym) return;
    const before = lotsOf(sym);
    setLots(sym, before.filter(l => l.id !== t.dataset.dellot));
    save(); refresh();
    toast('Eintrag gelöscht', { action: 'Rückgängig', onAction: () => { setLots(sym, before); save(); refresh(); } });
  });
}
