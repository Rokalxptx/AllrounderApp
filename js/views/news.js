// News: allgemeine Schlagzeilen, Börse und Meldungen zu deinen Aktien an einem Ort
import { esc, timeAgo, on } from '../util.js';
import { icon } from '../icons.js';
import { refresh } from '../app.js';
import { tip, toast } from '../ui.js';
import { state, save } from '../store.js';
import { newsFeed, loadNews, NEWS_LABELS, markRead, isRead, dedupeNews } from '../services/news.js';
import { loadStockNews, stockNewsNow } from '../services/stocks.js';
import { newsGroups } from './newsui.js';

let cat = 'top', n = 15, loading = false, q = '';
const P = () => (state.settings.newsPrefs ||= { hideRead: false });
const ORDER = ['top', 'inland', 'ausland', 'wirtschaft', 'boerse', 'mine', 'tech', 'sport', 'wissen'];
const LABEL = { ...NEWS_LABELS, boerse: 'Börse', mine: 'Meine Aktien' };
const symName = sym => (state.stocks.quotes?.[sym]?.name || sym).replace(/\s*\((ETF|Acc|Dist)\)/g, '').replace(/,? (Inc|Corp|AG|SE|plc)\.?$/i, '');
const mySyms = () => [...new Set([...Object.keys(state.stocks.holdings || {}).filter(k => state.stocks.holdings[k]?.qty > 0), ...(state.stocks.watchlist || [])])];

// Meldungen einer Rubrik (einheitliches Format: title, url, source, datetime, image, teaser, sym, lang)
function itemsOf(k) {
  const f = newsFeed();
  if (k === 'boerse') return dedupeNews((state.stocks.news || []).map(x => ({ ...x, title: x.headline }))).sort((a, b) => b.datetime - a.datetime);
  if (k === 'mine') { const per = stockNewsNow(); return dedupeNews(mySyms().flatMap(s => (per[s] || []).map(x => ({ ...x, title: x.headline, sym: s })))).sort((a, b) => b.datetime - a.datetime); }
  return (f?.cats?.[k] || []).map(x => ({ ...x, lang: 'de' }));
}
function allItems() { return dedupeNews(ORDER.flatMap(k => itemsOf(k).map(x => ({ ...x, cat: k })))).sort((a, b) => (b.datetime || 0) - (a.datetime || 0)); }

export function render(el) {
  const f = newsFeed();
  const cats = ORDER.filter(k => itemsOf(k).length);
  if (cats.length && !cats.includes(cat)) cat = cats[0];
  const ql = q.trim().toLowerCase();
  let items = ql ? allItems().filter(x => `${x.title} ${x.teaser || ''} ${x.source || ''}`.toLowerCase().includes(ql)) : itemsOf(cat);
  const hidden = P().hideRead ? items.filter(x => isRead(x.url)).length : 0;
  if (P().hideRead) items = items.filter(x => !isRead(x.url));
  const chipFn = x => (x.sym && (cat === 'mine' || cat === 'boerse' || ql) ? symName(x.sym) : ql && x.cat ? LABEL[x.cat] : '');
  el.innerHTML = `
    <div class="page-head"><div><h1>News</h1><p class="sub">${f?.updated ? `Stand ${timeAgo(f.updated)} · alle 30 Min. neu` : 'Lädt …'}</p></div>
      <button class="icon-btn lg" data-nrefresh aria-label="Aktualisieren">${loading ? '<span class="spin"></span>' : icon('refresh', 20)}</button></div>
    ${tip('news2', 'Alle Nachrichten an einem Ort: Schlagzeilen, <b>Börse</b> und <b>Meine Aktien</b> (Meldungen zu deinem Depot und deiner Watchlist, auf Deutsch und Englisch). Oben kannst du alles durchsuchen.')}
    <div class="news-tools"><div class="searchbox">${icon('search', 18)}<input id="news-q" type="search" placeholder="In allen News suchen" value="${esc(q)}" autocomplete="off"></div>
      <button class="chip ${P().hideRead ? 'on' : ''}" data-nhide aria-pressed="${P().hideRead}">${icon(P().hideRead ? 'eyeoff' : 'eye', 14)} Gelesene</button></div>
    ${ql ? '' : `<div class="chips">${cats.map(k => `<button class="chip ${cat === k ? 'on' : ''}" data-cat="${k}">${esc(f?.labels?.[k] || LABEL[k])}</button>`).join('')}</div>`}
    <section class="card">
      ${items.length ? newsGroups(items, { n, chipFn, leadFirst: !ql, teasers: ql ? 0 : 3 }) : `<div class="empty">${ql ? 'Nichts gefunden.' : hidden ? 'Alles gelesen in dieser Rubrik.' : cat === 'mine' ? 'Zu deinen Aktien gibt es gerade keine Meldungen. Füge Werte zur Watchlist hinzu, dann erscheinen hier ihre News.' : f ? 'In dieser Rubrik gibt es gerade keine Meldungen.' : 'News werden geladen …'}</div>`}
      ${items.length > n ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn ghost sm" data-nmore>Weitere Meldungen</button></div>` : ''}
    </section>
    <p class="small muted" style="margin-top:10px">${hidden ? `${hidden} gelesene ausgeblendet · ` : ''}Quellen: tagesschau.de, sportschau.de, heise.de, Google News, Yahoo Finance. Artikel öffnen sich beim jeweiligen Anbieter.</p>`;
  if (!f) loadNews().then(() => { if (location.hash.startsWith('#/news')) refresh(); });
  if (!Object.keys(stockNewsNow()).length) loadStockNews().then(d => { if (d && location.hash.startsWith('#/news') && ['mine', 'boerse'].includes(cat)) refresh(); });
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-cat]', (e, t) => { cat = t.dataset.cat; n = 15; refresh(); scrollTo({ top: 0 }); });
  on(el, 'click', '[data-nmore]', () => { n += 15; refresh(); });
  on(el, 'click', '[data-nhide]', () => { P().hideRead = !P().hideRead; save({ touch: false }); refresh(); });
  on(el, 'input', '#news-q', (e, t) => { q = t.value; n = 15; const pos = t.selectionStart; refresh(); const i = el.querySelector('#news-q'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch { /* */ } } });
  on(el, 'click', '[data-read]', (e, t) => { markRead(t.dataset.read); setTimeout(() => t.classList.add('read'), 300); });
  on(el, 'click', '[data-nrefresh]', async () => {
    loading = true; refresh();
    await Promise.all([loadNews(true), loadStockNews()]);
    loading = false; refresh(); toast('News aktualisiert');
  });
}
// für die Startseite: Rubrik direkt öffnen
export const openNewsCat = k => { cat = k; n = 15; q = ''; };
