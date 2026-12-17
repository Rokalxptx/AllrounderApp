import { state, save } from '../store.js';
import { esc, fmtNum, timeAgo, on } from '../util.js';
import { toast, formSheet, tip } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { refreshStocks, nextUpdateIn, INDICES, loadFeed } from '../services/stocks.js';
import { briefingHtml } from './briefingCard.js';

let symFilter = '';
let loading = false;
let newsN = 8;

export function render(el) {
  const s = state.stocks;
  const next = nextUpdateIn();
  const news = symFilter ? s.news.filter(n => n.sym === symFilter) : s.news;
  const h = s.holdings || {};
  const pos = Object.entries(h).filter(([sym, x]) => x.qty > 0 && s.watchlist.includes(sym)).map(([sym, x]) => {
    const q = s.quotes[sym];
    const value = q ? q.price * x.qty : x.price * x.qty;
    return { sym, ...x, value, cost: x.price * x.qty, day: q ? q.change * x.qty : 0 };
  });
  const total = pos.reduce((a, p) => a + p.value, 0), cost = pos.reduce((a, p) => a + p.cost, 0), day = pos.reduce((a, p) => a + p.day, 0);
  const pl = total - cost, plPct = cost ? pl / cost * 100 : 0;
  el.innerHTML = `
    <div class="page-head"><div><h1>Aktien & News</h1>
      <p class="sub">${s.lastUpdate ? `Stand ${timeAgo(s.lastUpdate)}` : 'Lädt …'} · neue Daten alle 2 Std.</p></div>
      <button class="btn" data-refresh ${loading ? 'disabled' : ''}>${loading ? 'Lädt …' : `${icon('refresh', 17)} Aktualisieren`}</button></div>
    ${tip('stocks', 'Tippe auf eine Aktie in der Watchlist, um Anzahl und Kaufkurs einzutragen. Dann siehst du oben dein Depot mit Gewinn und Verlust.')}
    <div style="margin-bottom:14px">${briefingHtml()}</div>
    <div class="ticker idx" style="margin-bottom:14px">${INDICES.filter(sym => s.quotes[sym]).map(sym => { const q = s.quotes[sym]; const up = q && q.pct >= 0; return `
      <div class="tick card"><div class="meta">${esc(q?.name || sym)}</div><div class="px">${q ? fmtNum(q.price, q.price > 1000 ? 0 : 2) : '–'}</div>
      <div class="small ${up ? 'up' : 'down'}">${q ? `${up ? '▲' : '▼'} ${fmtNum(Math.abs(q.pct))} %` : '&nbsp;'}</div>
      ${q?.weekPct != null ? `<div class="meta">Woche ${q.weekPct >= 0 ? '+' : '−'}${fmtNum(Math.abs(q.weekPct))} %</div>` : ''}</div>`; }).join('')}</div>
    ${pos.length ? `<section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>${badge('chart', 'green')}Mein Depot</h2><span class="muted small">in US-Dollar</span></div>
      <div class="kpis">
        <div><div class="meta">Wert</div><div class="kpi">${fmtNum(total)}</div></div>
        <div><div class="meta">Gewinn / Verlust</div><div class="kpi ${pl >= 0 ? 'up' : 'down'}">${pl >= 0 ? '+' : '−'}${fmtNum(Math.abs(pl))} <span class="small">(${fmtNum(Math.abs(plPct), 1)} %)</span></div></div>
        <div><div class="meta">Heute</div><div class="kpi ${day >= 0 ? 'up' : 'down'}">${day >= 0 ? '+' : '−'}${fmtNum(Math.abs(day))}</div></div>
      </div>
      <div class="alloc">${pos.map((p, i) => `<i style="width:${total ? p.value / total * 100 : 0}%;opacity:${1 - i * 0.12}" title="${esc(p.sym)}"></i>`).join('')}</div>
      <div class="row small muted" style="gap:12px;margin-top:6px">${pos.map(p => `<span>${esc(p.sym)} ${total ? fmtNum(p.value / total * 100, 0) : 0} %</span>`).join('')}</div>
    </section>` : ''}
    <section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>${badge('trend', 'green')}Watchlist</h2><span class="muted small">Tippen, um Bestand einzutragen</span></div>
      <div class="ticker">${s.watchlist.map(sym => { const q = s.quotes[sym]; const up = q && q.pct >= 0; return `
        <div class="tick" data-hold="${esc(sym)}" style="cursor:pointer">
          <button class="icon-btn" data-remove="${esc(sym)}" style="position:absolute;right:4px;top:4px" aria-label="${esc(sym)} entfernen">${icon('x', 14)}</button>
          <div class="sym">${esc(sym)}</div>
          <div class="meta" style="margin-top:-2px">${esc(q?.name && q.name !== sym ? q.name : '')}&nbsp;</div>
          <div class="px">${q ? fmtNum(q.price) : '<span class="small muted">beim nächsten Update</span>'}</div>
          <div class="small ${up ? 'up' : 'down'}">${q ? `${up ? '▲' : '▼'} ${fmtNum(Math.abs(q.change))} (${fmtNum(Math.abs(q.pct))} %)` : '&nbsp;'}</div>
          ${h[sym]?.qty ? (() => { const x = h[sym]; const v = q ? q.price : x.price; const g = (v - x.price) * x.qty; return `<div class="small muted" style="margin-top:4px">${fmtNum(x.qty, 0)} Stk · <span class="${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '+' : '−'}${fmtNum(Math.abs(g))}</span></div>`; })() : ''}
        </div>`; }).join('')}</div>
      <form class="quick-add" data-addsym style="margin:12px 0 0"><input id="sym-add" type="text" placeholder="Symbol hinzufügen, z. B. TSLA" autocomplete="off" autocapitalize="characters"><button class="btn ghost" aria-label="Hinzufügen">${icon('plus', 18)}</button></form>
      <p class="small muted" style="margin:8px 0 0">US-Symbole (z. B. AAPL, SAP, ASML). Kurse in US-Dollar.</p>
    </section>
    <section class="card">
      <div class="card-head"><h2>${badge('note', 'blue')}News</h2><span class="muted small">${news.length} Meldungen</span></div>
      <div class="chips"><button class="chip ${!symFilter ? 'on' : ''}" data-sym="">Alle</button>${s.watchlist.map(x => `<button class="chip ${symFilter === x ? 'on' : ''}" data-sym="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      ${news.length ? news.slice(0, newsN).map(n => `
        <a class="news-item" href="${esc(n.url)}" target="_blank" rel="noopener">
          ${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
          <div style="min-width:0"><div class="h">${esc(n.headline)}</div>
          <div class="small muted">${n.sym ? `<span class="chip" style="padding:1px 7px">${esc(n.sym)}</span> ` : ''}${esc(n.source || '')} · ${timeAgo(n.datetime)}</div></div>
        </a>`).join('') : `<div class="empty">${symFilter ? 'Zu diesem Symbol gibt es gerade keine Meldungen.' : 'News werden geladen …'}</div>`}
      ${news.length > newsN ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn ghost sm" data-morenews>Weitere ${Math.min(10, news.length - newsN)} Meldungen</button></div>` : ''}
    </section>
    <details class="card" style="margin-top:14px"><summary class="small muted" style="cursor:pointer">Eigene Datenquelle (optional)</summary>
      <p class="muted small">Ohne Einrichtung kommen Kurse und News automatisch alle 2 Stunden. Wer Kurse für beliebige eigene Symbole sofort möchte, kann zusätzlich einen kostenlosen <a href="https://finnhub.io/register" target="_blank" rel="noopener">Finnhub</a>-Schlüssel eintragen.</p>
      <form class="quick-add" data-key><input id="fh-key" type="password" placeholder="${s.apiKey ? 'Schlüssel gespeichert' : 'Finnhub API-Schlüssel'}" autocomplete="off"><button class="btn ghost">Speichern</button></form>
    </details>`;
  bind(el);
}

async function doRefresh() {
  loading = true; refresh();
  try { await refreshStocks(); toast('Kurse und News aktualisiert'); }
  catch (e) { toast(e.message); }
  loading = false;
  if (location.hash.startsWith('#/stocks')) refresh();
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-refresh]', doRefresh);
  on(el, 'submit', '[data-key]', e => {
    e.preventDefault();
    const v = el.querySelector('#fh-key').value.trim();
    if (!v) return;
    state.stocks.apiKey = v; save(); doRefresh();
  });
  on(el, 'submit', '[data-addsym]', e => {
    e.preventDefault();
    const v = el.querySelector('#sym-add').value.trim().toUpperCase();
    if (!v || state.stocks.watchlist.includes(v)) return;
    state.stocks.watchlist.push(v); save();
    if (state.stocks.apiKey) doRefresh(); else refresh();
  });
  on(el, 'click', '[data-hold]', (e, t) => {
    if (e.target.closest('[data-remove]')) return;
    const sym = t.dataset.hold; const s = state.stocks; s.holdings ||= {};
    const x = s.holdings[sym] || { qty: '', price: s.quotes[sym]?.price ? Math.round(s.quotes[sym].price * 100) / 100 : '' };
    formSheet(`${sym}: Mein Bestand`, [
      { type: 'row', fields: [
        { name: 'qty', label: 'Anzahl Aktien', type: 'number', value: x.qty, step: 'any' },
        { name: 'price', label: 'Kaufkurs (USD)', type: 'number', value: x.price, step: 'any' },
      ] },
    ], d => {
      if (!d.qty) delete s.holdings[sym]; else s.holdings[sym] = { qty: d.qty, price: d.price || 0 };
      save(); refresh();
    }, { submitLabel: 'Speichern', extra: '<p class="small muted" style="margin-top:0">Leer lassen oder 0, um die Position zu entfernen.</p>' });
  });
  on(el, 'click', '[data-remove]', (e, t) => {
    state.stocks.watchlist = state.stocks.watchlist.filter(x => x !== t.dataset.remove);
    delete state.stocks.quotes[t.dataset.remove];
    save(); refresh();
  });
  on(el, 'click', '[data-sym]', (e, t) => { symFilter = t.dataset.sym; newsN = 8; refresh(); });
  on(el, 'click', '[data-morenews]', () => { newsN += 10; refresh(); });
}
