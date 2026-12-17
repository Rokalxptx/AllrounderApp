import { state, save } from '../store.js';
import { esc, fmtNum, timeAgo, on } from '../util.js';
import { toast } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { refreshStocks, nextUpdateIn } from '../services/stocks.js';

let symFilter = '';
let loading = false;

export function render(el) {
  const s = state.stocks;
  const next = nextUpdateIn();
  const news = symFilter ? s.news.filter(n => n.sym === symFilter) : s.news;
  el.innerHTML = `
    <div class="page-head"><div><h1>Aktien & News</h1>
      <p class="sub">${s.lastUpdate ? `Aktualisiert ${timeAgo(s.lastUpdate)} · nächstes Update in ${Math.round(next / 60000)} Min.` : 'Noch nicht geladen'} · automatisch alle 2 Std.</p></div>
      ${s.apiKey ? `<button class="btn" data-refresh ${loading ? 'disabled' : ''}>${loading ? 'Lädt …' : `${icon('refresh', 17)} Aktualisieren`}</button>` : ''}</div>
    ${!s.apiKey ? `
      <section class="card" style="margin-bottom:14px">
        <h2>Einmalig einrichten</h2>
        <p class="muted small">Kurse und News kommen von <a href="https://finnhub.io/register" target="_blank" rel="noopener">Finnhub</a>. Dort kostenlos registrieren, den API-Schlüssel kopieren und hier einfügen. Der Schlüssel bleibt nur auf diesem Gerät.</p>
        <form class="quick-add" data-key><input id="fh-key" type="password" placeholder="Finnhub API-Schlüssel" autocomplete="off"><button class="btn">Speichern</button></form>
      </section>` : ''}
    <section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>Watchlist</h2></div>
      <div class="ticker">${s.watchlist.map(sym => { const q = s.quotes[sym]; const up = q && q.pct >= 0; return `
        <div class="tick">
          <button class="icon-btn" data-remove="${esc(sym)}" style="position:absolute;right:4px;top:4px" aria-label="${esc(sym)} entfernen">${icon('x', 14)}</button>
          <div class="sym">${esc(sym)}</div>
          <div class="px">${q ? fmtNum(q.price) : '–'}</div>
          <div class="small ${up ? 'up' : 'down'}">${q ? `${up ? '▲' : '▼'} ${fmtNum(Math.abs(q.change))} (${fmtNum(Math.abs(q.pct))} %)` : '&nbsp;'}</div>
        </div>`; }).join('')}</div>
      <form class="quick-add" data-addsym style="margin:12px 0 0"><input id="sym-add" type="text" placeholder="Symbol hinzufügen, z. B. TSLA" autocomplete="off" autocapitalize="characters"><button class="btn ghost" aria-label="Hinzufügen">${icon('plus', 18)}</button></form>
      <p class="small muted" style="margin:8px 0 0">US-Symbole (z. B. AAPL, SAP, ASML). Kurse in US-Dollar.</p>
    </section>
    <section class="card">
      <div class="card-head"><h2>News</h2></div>
      <div class="chips"><button class="chip ${!symFilter ? 'on' : ''}" data-sym="">Alle</button>${s.watchlist.map(x => `<button class="chip ${symFilter === x ? 'on' : ''}" data-sym="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      ${news.length ? news.slice(0, 40).map(n => `
        <a class="news-item" href="${esc(n.url)}" target="_blank" rel="noopener">
          ${n.image ? `<img src="${esc(n.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
          <div style="min-width:0"><div class="h">${esc(n.headline)}</div>
          <div class="small muted">${n.sym ? `<span class="chip" style="padding:1px 7px">${esc(n.sym)}</span> ` : ''}${esc(n.source || '')} · ${timeAgo(n.datetime)}</div></div>
        </a>`).join('') : '<div class="empty">Noch keine News geladen.</div>'}
    </section>`;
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
  on(el, 'click', '[data-remove]', (e, t) => {
    state.stocks.watchlist = state.stocks.watchlist.filter(x => x !== t.dataset.remove);
    delete state.stocks.quotes[t.dataset.remove];
    save(); refresh();
  });
  on(el, 'click', '[data-sym]', (e, t) => { symFilter = t.dataset.sym; refresh(); });
}
