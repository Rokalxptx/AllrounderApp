import { state, save } from '../store.js';
import { esc, fmtNum, timeAgo, on } from '../util.js';
import { toast, openSheet, tip, withUndo } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { refreshStocks, INDICES, getUniverse, curSym, quoteCur, depot } from '../services/stocks.js';
import { briefingHtml } from './briefingCard.js';
import { marketOpen } from '../services/briefing.js';

let symFilter = '';
let loading = false;
let newsN = 8;
let query = '';
let universe = [];
getUniverse().then(u => { universe = u; });

const TABS = [['overview', 'Überblick'], ['watch', 'Watchlist'], ['news', 'News']];
const RANGES = [['d', '1T'], ['w', '1W'], ['m', '1M']];
const SORTS = [['own', 'Eigene'], ['up', 'Gewinner'], ['down', 'Verlierer'], ['name', 'Name']];
const KIND = { US: 'Aktie USA', DE: 'Aktie Deutschland', ETF: 'ETF', IDX: 'Index', CRYPTO: 'Krypto', FX: 'Devisen', CMD: 'Rohstoff' };

const S = () => state.stocks;
const prefs = () => (S().view ||= { tab: 'overview', range: 'd', sort: 'own' });

// Kurzer Anzeigename: "Apple Inc." → "Apple"
export const shortName = (sym, q) => {
  const u = universe.find(x => x.sym === sym);
  const n = u?.name || q?.name || sym;
  return n.replace(/,?\s+(Inc\.?|Corporation|Corp\.?|Common Stock|Sponsored ADR|Ltd\.?|plc|Holdings|Class [A-C])\b\.?/gi, '').trim() || sym;
};
const kindOf = sym => universe.find(x => x.sym === sym)?.kind || (sym.startsWith('^') ? 'IDX' : /-USD$/.test(sym) ? 'CRYPTO' : /\.DE$/.test(sym) ? 'DE' : 'US');
const pctOf = (q, r) => r === 'w' ? q.weekPct : r === 'm' ? q.monthPct : q.pct;
const signPct = n => n == null ? '–' : `${n >= 0 ? '+' : '−'}${fmtNum(Math.abs(n))}\u00a0%`;
const money = (v, sym, d) => `${fmtNum(v, d ?? (v >= 10000 ? 0 : 2))}${sym.startsWith('^') ? ' Pkt.' : `\u00a0${curSym(quoteCur(sym))}`}`;
const hue = sym => [...sym].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

function logo(sym) {
  const t = sym.replace(/^\^/, '').replace(/[-.=].*$/, '').slice(0, sym.startsWith('^') ? 3 : 4);
  return `<span class="slogo" style="--h:${hue(sym)}">${esc(t.length > 3 ? t.slice(0, 2) : t)}</span>`;
}

// Echte Schlusskurse der letzten Wochen als Mini-Linie
function spark(vals, { w = 72, h = 28, up } = {}) {
  if (!vals || vals.length < 2) return `<svg class="spark" width="${w}" height="${h}"></svg>`;
  const min = Math.min(...vals), max = Math.max(...vals), r = max - min || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * w).toFixed(1)},${(h - 2 - (v - min) / r * (h - 4)).toFixed(1)}`).join(' ');
  const pos = up ?? vals[vals.length - 1] >= vals[0];
  return `<svg class="spark ${pos ? 'up' : 'down'}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
const sparkFor = (q, r) => q?.spark ? (r === 'w' ? q.spark.slice(-6) : q.spark) : null;

function row(sym, r, { add = false } = {}) {
  const s = S(), q = s.quotes[sym], hold = s.holdings?.[sym], p = q ? pctOf(q, r) : null;
  const alert = s.alerts?.[sym] && (s.alerts[sym].above || s.alerts[sym].below);
  return `<div class="srow" data-open="${esc(sym)}" role="button" tabindex="0">
    ${logo(sym)}
    <div class="sname"><b>${esc(shortName(sym, q))}</b><span class="muted small">${esc(sym)}${hold?.qty ? ` · ${fmtNum(hold.qty, hold.qty % 1 ? 2 : 0)} Stk` : ''}${alert ? ` · ${icon('bell', 12)}` : ''}</span></div>
    ${q ? spark(sparkFor(q, r)) : ''}
    <div class="sval">${q ? `<b>${money(q.price, sym)}</b><span class="pill ${p == null ? '' : p >= 0 ? 'up' : 'down'}" data-cycle>${signPct(p)}</span>` : '<span class="small muted">beim nächsten Update</span>'}</div>
    ${add ? `<button class="icon-btn" data-add="${esc(sym)}" aria-label="${esc(sym)} hinzufügen">${icon('plus', 18)}</button>` : ''}
  </div>`;
}

function sortedWatch(r, sort) {
  const s = S(), list = [...s.watchlist];
  const v = sym => { const q = s.quotes[sym]; return q ? pctOf(q, r) ?? -999 : -999; };
  if (sort === 'up') list.sort((a, b) => v(b) - v(a));
  if (sort === 'down') list.sort((a, b) => (v(a) === -999 ? 999 : v(a)) - (v(b) === -999 ? 999 : v(b)));
  if (sort === 'name') list.sort((a, b) => shortName(a, s.quotes[a]).localeCompare(shortName(b, s.quotes[b]), 'de'));
  return list;
}

function searchResults() {
  const s = S(), qq = query.trim().toLowerCase();
  if (!qq) return '';
  const hits = universe.filter(u => u.sym.toLowerCase().includes(qq) || u.name.toLowerCase().includes(qq)).slice(0, 8);
  const exact = query.trim().toUpperCase();
  const custom = /^[A-Z0-9.^=-]{1,12}$/.test(exact) && !hits.some(h => h.sym === exact) ? `<button class="btn ghost sm" data-add="${esc(exact)}">${icon('plus', 16)} „${esc(exact)}“ als Symbol hinzufügen</button>` : '';
  return `<div class="sresults">${hits.length ? hits.map(h => s.watchlist.includes(h.sym)
    ? `<div class="srow" data-open="${esc(h.sym)}">${logo(h.sym)}<div class="sname"><b>${esc(h.name)}</b><span class="muted small">${esc(h.sym)} · ${esc(KIND[h.kind] || h.kind)}</span></div><span class="small muted">in Watchlist</span></div>`
    : row(h.sym, prefs().range, { add: true })).join('') : '<div class="empty">Nichts gefunden.</div>'}
    ${custom ? `<div style="padding-top:8px">${custom}</div>` : ''}</div>`;
}

function depotCard() {
  const d = depot();
  if (!d.pos.length) return `<section class="card depot-empty"><div class="card-head"><h2>${badge('chart', 'green')}Mein Depot</h2></div>
    <p class="muted small" style="margin:0">Öffne eine Aktie in der Watchlist und trage unter „Mein Bestand“ Anzahl und Kaufkurs ein. Dann siehst du hier Wert, Gewinn und Tagesänderung in Euro.</p></section>`;
  return `<section class="card"><div class="card-head"><h2>${badge('chart', 'green')}Mein Depot</h2><span class="muted small">${d.cur === '€' ? 'in Euro' : d.cur === '$' ? 'in US-Dollar' : 'Euro-Umrechnung folgt'}</span></div>
    <div class="kpis">
      <div><div class="meta">Wert</div><div class="kpi">${fmtNum(d.total, d.total >= 10000 ? 0 : 2)}\u00a0${d.cur}</div></div>
      <div><div class="meta">Seit Kauf</div><div class="kpi ${d.pl >= 0 ? 'up' : 'down'}">${d.pl >= 0 ? '+' : '−'}${fmtNum(Math.abs(d.pl))} <span class="small">(${signPct(d.plPct)})</span></div></div>
      <div><div class="meta">Heute</div><div class="kpi ${d.day >= 0 ? 'up' : 'down'}">${d.day >= 0 ? '+' : '−'}${fmtNum(Math.abs(d.day))} <span class="small">(${signPct(d.dayPct)})</span></div></div>
    </div>
    <div class="alloc">${d.pos.map(p => `<i style="width:${d.total ? p.value / d.total * 100 : 0}%;background:hsl(${hue(p.sym)} 55% 52%)" title="${esc(p.sym)}"></i>`).join('')}</div>
    <div class="row small muted" style="gap:12px;margin-top:6px;flex-wrap:wrap">${d.pos.map(p => `<span data-open="${esc(p.sym)}" style="cursor:pointer"><i class="dot" style="background:hsl(${hue(p.sym)} 55% 52%)"></i>${esc(shortName(p.sym, S().quotes[p.sym]))} ${d.total ? fmtNum(p.value / d.total * 100, 0) : 0}\u00a0%</span>`).join('')}</div>
  </section>`;
}

function indexTiles() {
  const s = S();
  return `<div class="ticker idx">${INDICES.filter(sym => s.quotes[sym]).map(sym => { const q = s.quotes[sym]; const up = q.pct >= 0; return `
    <div class="tick card" data-open="${esc(sym)}" role="button" tabindex="0"><div class="meta">${esc(q.name || sym)}</div>
      <div class="px">${fmtNum(q.price, q.price > 1000 ? 0 : 2)}</div>
      <div class="row" style="justify-content:space-between;align-items:center"><span class="small ${up ? 'up' : 'down'}">${up ? '▲' : '▼'} ${fmtNum(Math.abs(q.pct))}\u00a0%</span>${spark(q.spark, { w: 54, h: 20 })}</div></div>`; }).join('')}</div>`;
}

function newsList(items, n) {
  return items.length ? items.slice(0, n).map(x => `
    <a class="news-item" href="${esc(x.url)}" target="_blank" rel="noopener">
      ${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      <div style="min-width:0"><div class="h">${esc(x.headline)}</div>
      <div class="small muted">${x.sym ? `<span class="chip" style="padding:1px 7px">${esc(x.sym)}</span> ` : ''}${esc(x.source || '')} · ${timeAgo(x.datetime)}</div></div>
    </a>`).join('') : '';
}

export function render(el) {
  const s = S(), pf = prefs();
  const open = marketOpen();
  const head = `<div class="page-head"><div><h1>Aktien</h1>
      <p class="sub"><span class="mkt ${open ? 'on' : ''}"></span>US-Börse ${open ? 'offen' : 'geschlossen'} · ${s.lastUpdate ? `Stand ${timeAgo(s.lastUpdate)}` : 'Lädt …'}</p></div>
      <button class="icon-btn lg" data-refresh ${loading ? 'disabled' : ''} aria-label="Aktualisieren">${loading ? '<span class="spin"></span>' : icon('refresh', 20)}</button></div>
    <div class="seg full" style="margin-bottom:14px">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${pf.tab === k ? 'on' : ''}">${l}${k === 'watch' ? ` <span class="muted small">${s.watchlist.length}</span>` : ''}</button>`).join('')}</div>`;

  let body = '';
  if (pf.tab === 'overview') {
    const movers = sortedWatch('d', 'up').filter(x => s.quotes[x] && !INDICES.includes(x));
    const top = [...movers.slice(0, 2), ...movers.slice(-2).reverse()].filter((x, i, a) => a.indexOf(x) === i);
    body = `${tip('stocks2', 'Tippe auf eine Aktie oder einen Index, um Details, deinen Bestand und Kursalarme zu sehen.')}
      <div style="margin-bottom:14px">${briefingHtml()}</div>
      <div style="margin-bottom:14px">${indexTiles()}</div>
      <div style="margin-bottom:14px">${depotCard()}</div>
      ${top.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('trend', 'green')}Bewegung heute</h2><button class="btn ghost sm" data-tab="watch">Alle</button></div>
        <div class="slist">${top.map(x => row(x, 'd')).join('')}</div></section>` : ''}
      <section class="card"><div class="card-head"><h2>${badge('note', 'blue')}Schlagzeilen</h2><button class="btn ghost sm" data-tab="news">Alle</button></div>${newsList(s.news, 4) || '<div class="empty">News werden geladen …</div>'}</section>`;
  } else if (pf.tab === 'watch') {
    body = `<div class="searchbox" style="margin-bottom:12px">${icon('search', 18)}<input id="sym-q" type="search" value="${esc(query)}" placeholder="Aktie, ETF oder Krypto suchen …" autocomplete="off" enterkeyhint="search">${query ? `<button class="icon-btn" data-clearq aria-label="Suche leeren">${icon('x', 16)}</button>` : ''}</div>
      <div id="sres">${searchResults()}</div>
      <section class="card" ${query ? 'hidden' : ''}>
        <div class="row" style="justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap">
          <div class="seg sm">${RANGES.map(([k, l]) => `<button data-range="${k}" class="${pf.range === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="seg sm">${SORTS.map(([k, l]) => `<button data-sort="${k}" class="${pf.sort === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="slist">${s.watchlist.length ? sortedWatch(pf.range, pf.sort).map(x => row(x, pf.range)).join('') : '<div class="empty">Deine Watchlist ist leer. Suche oben nach einer Aktie.</div>'}</div>
        <p class="small muted" style="margin:10px 0 0">Tippe auf die Prozentzahl, um zwischen Tag, Woche und Monat zu wechseln. Kurse aktualisieren sich alle 2 Stunden automatisch.</p>
      </section>
      ${!query ? `<div style="margin-top:14px">${depotCard()}</div>` : ''}`;
  } else {
    const syms = [...new Set(s.news.map(n => n.sym).filter(Boolean))];
    const news = symFilter ? s.news.filter(n => n.sym === symFilter) : s.news;
    body = `<section class="card">
      <div class="chips"><button class="chip ${!symFilter ? 'on' : ''}" data-sym="">Alle</button>${syms.map(x => `<button class="chip ${symFilter === x ? 'on' : ''}" data-sym="${esc(x)}">${esc(shortName(x, s.quotes[x]))}</button>`).join('')}</div>
      ${newsList(news, newsN) || `<div class="empty">${symFilter ? 'Zu diesem Wert gibt es gerade keine Meldungen.' : 'News werden geladen …'}</div>`}
      ${news.length > newsN ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn ghost sm" data-morenews>Weitere ${Math.min(10, news.length - newsN)} Meldungen</button></div>` : ''}
    </section>
    <details class="card" style="margin-top:14px"><summary class="small muted" style="cursor:pointer">Eigene Datenquelle (optional)</summary>
      <p class="muted small">Ohne Einrichtung kommen Kurse und News automatisch alle 2 Stunden. Wer Kurse für beliebige eigene Symbole sofort möchte, kann zusätzlich einen kostenlosen <a href="https://finnhub.io/register" target="_blank" rel="noopener">Finnhub</a>-Schlüssel eintragen.</p>
      <form class="quick-add" data-key><input id="fh-key" type="password" placeholder="${s.apiKey ? 'Schlüssel gespeichert' : 'Finnhub API-Schlüssel'}" autocomplete="off"><button class="btn ghost">Speichern</button></form>
    </details>`;
  }
  el.innerHTML = head + body;
  bind(el);
}

async function doRefresh() {
  loading = true; refresh();
  try { await refreshStocks(); toast('Kurse und News aktualisiert'); }
  catch (e) { toast(e.message); }
  loading = false;
  if (location.hash.startsWith('#/stocks')) refresh();
}

function addSym(sym) {
  const s = S();
  if (!s.watchlist.includes(sym)) s.watchlist.push(sym);
  save();
  query = '';
  toast(`${shortName(sym, s.quotes[sym])} zur Watchlist hinzugefügt${s.quotes[sym] ? '' : ' · Kurs folgt beim nächsten Update'}`);
  refresh();
}

// Detailansicht einer Aktie: Kennzahlen, Bestand, Kursalarm, News
export function openDetail(sym) {
  const s = S(), q = s.quotes[sym], cur = sym.startsWith('^') ? 'Pkt.' : curSym(quoteCur(sym));
  const inList = s.watchlist.includes(sym);
  const hold = s.holdings?.[sym] || {};
  const al = s.alerts?.[sym] || {};
  const news = s.news.filter(n => n.sym === sym).slice(0, 3);
  const range = q?.high52 && q?.low52 ? Math.min(100, Math.max(0, (q.price - q.low52) / (q.high52 - q.low52 || 1) * 100)) : null;
  const stat = (l, v) => `<div><div class="meta">${l}</div><div class="${v == null ? '' : v >= 0 ? 'up' : 'down'}" style="font-weight:600">${signPct(v)}</div></div>`;
  const g = hold.qty && q ? (q.price - hold.price) * hold.qty : null;
  const body = `
    <div class="row" style="gap:10px;align-items:center;margin:-4px 0 8px">${logo(sym)}<span class="muted small">${esc(sym)} · ${esc(KIND[kindOf(sym)] || kindOf(sym))}</span></div>
    ${q ? `<div class="row" style="align-items:baseline;gap:10px"><span style="font-size:30px;font-weight:700;letter-spacing:-.02em">${fmtNum(q.price, q.price > 1000 ? 0 : 2)}\u00a0${cur}</span>
      <span class="pill ${q.pct >= 0 ? 'up' : 'down'}">${q.change >= 0 ? '+' : '−'}${fmtNum(Math.abs(q.change))} (${signPct(q.pct)})</span></div>
      <div class="detail-spark">${spark(q.spark, { w: 320, h: 80 })}<div class="row small muted" style="justify-content:space-between"><span>vor 1 Monat</span><span>heute</span></div></div>
      <div class="kpis three">${stat('Heute', q.pct)}${stat('Woche', q.weekPct)}${stat('Monat', q.monthPct)}</div>
      ${range != null ? `<div class="meta" style="margin-top:12px">52-Wochen-Spanne</div>
        <div class="range52"><i style="left:${range}%"></i></div>
        <div class="row small muted" style="justify-content:space-between"><span>Tief ${fmtNum(q.low52)}</span><span>Hoch ${fmtNum(q.high52)}</span></div>` : ''}`
    : '<p class="muted">Für dieses Symbol gibt es noch keinen Kurs. Er kommt mit dem nächsten automatischen Update.</p>'}
    <form data-hold-form style="margin-top:16px">
      <h3 class="small" style="margin:0 0 6px">Mein Bestand</h3>
      <div class="frow"><label class="field"><span>Anzahl</span><input name="qty" type="number" step="any" inputmode="decimal" value="${hold.qty ?? ''}" placeholder="0"></label>
        <label class="field"><span>Kaufkurs (${cur})</span><input name="price" type="number" step="any" inputmode="decimal" value="${hold.price ?? (q ? Math.round(q.price * 100) / 100 : '')}"></label></div>
      ${g != null ? `<p class="small" style="margin:4px 0 0">Wert ${fmtNum(q.price * hold.qty)}\u00a0${cur} · <span class="${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '+' : '−'}${fmtNum(Math.abs(g))}\u00a0${cur} seit Kauf</span></p>` : ''}
      <h3 class="small" style="margin:14px 0 6px">${icon('bell', 14)} Kursalarm</h3>
      <div class="frow"><label class="field"><span>Über (${cur})</span><input name="above" type="number" step="any" inputmode="decimal" value="${al.above ?? ''}" placeholder="${q ? fmtNum(q.price * 1.05).replace(/\./g, '') : ''}"></label>
        <label class="field"><span>Unter (${cur})</span><input name="below" type="number" step="any" inputmode="decimal" value="${al.below ?? ''}" placeholder="${q ? fmtNum(q.price * 0.95).replace(/\./g, '') : ''}"></label></div>
      <p class="small muted" style="margin:4px 0 0">Du bekommst eine Mitteilung, sobald der Kurs die Marke erreicht (beim nächsten Update, solange die App offen ist).</p>
      <div class="actions">
        ${inList ? `<button type="button" class="btn ghost" data-top>${icon('arrowup', 16)} Nach oben</button><button type="button" class="btn danger" data-rm>Entfernen</button>` : `<button type="button" class="btn ghost" data-addw>${icon('plus', 16)} Zur Watchlist</button>`}
        <span class="spacer"></span><button class="btn">Speichern</button>
      </div>
    </form>
    ${news.length ? `<h3 class="small" style="margin:18px 0 0">News</h3>${newsList(news, 3)}` : ''}`;
  openSheet(shortName(sym, q), body, {
    onMount(el, close) {
      const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
      el.querySelector('[data-hold-form]').addEventListener('submit', e => {
        e.preventDefault();
        const f = new FormData(e.target);
        const qty = num(f.get('qty')), price = num(f.get('price')), above = num(f.get('above')), below = num(f.get('below'));
        s.holdings ||= {}; s.alerts ||= {};
        if (qty > 0) s.holdings[sym] = { qty, price: price || 0 }; else delete s.holdings[sym];
        if (above || below) s.alerts[sym] = { above, below }; else delete s.alerts[sym];
        if ((qty > 0 || above || below) && !s.watchlist.includes(sym)) s.watchlist.push(sym);
        save(); close(); refresh(); toast('Gespeichert');
      });
      el.querySelector('[data-top]')?.addEventListener('click', () => {
        s.watchlist = [sym, ...s.watchlist.filter(x => x !== sym)]; prefs().sort = 'own';
        save(); close(); refresh(); toast('Ganz oben in der Watchlist');
      });
      el.querySelector('[data-rm]')?.addEventListener('click', () => {
        close();
        withUndo(`${shortName(sym, q)} entfernt`, () => { s.watchlist = s.watchlist.filter(x => x !== sym); });
        refresh();
      });
      el.querySelector('[data-addw]')?.addEventListener('click', () => { close(); addSym(sym); });
    },
  });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-refresh]', doRefresh);
  on(el, 'click', '[data-tab]', (e, t) => { prefs().tab = t.dataset.tab; save({ touch: false }); refresh(); scrollTo({ top: 0 }); });
  on(el, 'click', '[data-range]', (e, t) => { prefs().range = t.dataset.range; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-sort]', (e, t) => { prefs().sort = t.dataset.sort; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-cycle]', e => {
    e.stopPropagation();
    if (!el.querySelector('[data-range]')) return;
    const p = prefs(); p.range = { d: 'w', w: 'm', m: 'd' }[p.range]; save({ touch: false }); refresh();
  });
  on(el, 'click', '[data-add]', (e, t) => { e.stopPropagation(); addSym(t.dataset.add); });
  on(el, 'click', '[data-open]', (e, t) => { if (e.target.closest('[data-add]') || (e.target.closest('[data-cycle]') && el.querySelector('[data-range]'))) return; openDetail(t.dataset.open); });
  on(el, 'keydown', '[data-open]', (e, t) => { if (e.key === 'Enter') openDetail(t.dataset.open); });
  on(el, 'input', '#sym-q', (e, t) => {
    query = t.value;
    el.querySelector('#sres').innerHTML = searchResults();
    const list = el.querySelector('#sres + section'); if (list) list.hidden = !!query;
  });
  on(el, 'click', '[data-clearq]', () => { query = ''; refresh(); });
  on(el, 'submit', '[data-key]', e => {
    e.preventDefault();
    const v = el.querySelector('#fh-key').value.trim();
    if (!v) return;
    state.stocks.apiKey = v; save(); doRefresh();
  });
  on(el, 'click', '[data-sym]', (e, t) => { symFilter = t.dataset.sym; newsN = 8; refresh(); });
  on(el, 'click', '[data-morenews]', () => { newsN += 10; refresh(); });
}
