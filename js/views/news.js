import { esc, timeAgo, on } from '../util.js';
import { icon } from '../icons.js';
import { refresh } from '../app.js';
import { tip, toast } from '../ui.js';
import { newsFeed, loadNews, NEWS_LABELS, isRead, markRead } from '../services/news.js';

let cat = 'top';
let n = 12;
let loading = false;

export function render(el) {
  const f = newsFeed();
  const cats = Object.keys(NEWS_LABELS).filter(k => f?.cats?.[k]?.length);
  if (cats.length && !cats.includes(cat)) cat = cats[0];
  const items = f?.cats?.[cat] || [];
  el.innerHTML = `
    <div class="page-head"><div><h1>Nachrichten</h1><p class="sub">${f?.updated ? `Stand ${timeAgo(f.updated)} · alle 2 Std. neu` : 'Lädt …'}</p></div>
      <button class="icon-btn lg" data-nrefresh aria-label="Aktualisieren">${loading ? '<span class="spin"></span>' : icon('refresh', 20)}</button></div>
    ${tip('news', 'Schlagzeilen von tagesschau, sportschau und heise. Tippe eine Meldung an, um sie beim Anbieter zu lesen. Gelesenes wird blasser.')}
    <div class="chips">${cats.map(k => `<button class="chip ${cat === k ? 'on' : ''}" data-cat="${k}">${esc(f.labels?.[k] || NEWS_LABELS[k])}</button>`).join('')}</div>
    <section class="card">
      ${items.length ? items.slice(0, n).map((x, i) => `
        <a class="news-item ${isRead(x.url) ? 'read' : ''} ${i === 0 ? 'lead' : ''}" href="${esc(x.url)}" target="_blank" rel="noopener" data-read="${esc(x.url)}">
          ${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
          <div style="min-width:0"><div class="h">${esc(x.title)}</div>
          <div class="small muted">${esc(x.source || '')}${x.datetime ? ` · ${timeAgo(x.datetime)}` : ''}</div></div>
        </a>`).join('') : `<div class="empty">${f ? 'In dieser Rubrik gibt es gerade keine Meldungen.' : 'Nachrichten werden geladen …'}</div>`}
      ${items.length > n ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn ghost sm" data-nmore>Weitere Meldungen</button></div>` : ''}
    </section>
    <p class="small muted" style="margin-top:10px">Quellen: tagesschau.de, sportschau.de, heise.de. Die Artikel öffnen sich beim jeweiligen Anbieter.</p>`;
  if (!f) loadNews().then(() => { if (location.hash.startsWith('#/news')) refresh(); });
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-cat]', (e, t) => { cat = t.dataset.cat; n = 12; refresh(); });
  on(el, 'click', '[data-nmore]', () => { n += 12; refresh(); });
  on(el, 'click', '[data-read]', (e, t) => { markRead(t.dataset.read); setTimeout(() => t.classList.add('read'), 300); });
  on(el, 'click', '[data-nrefresh]', async () => {
    loading = true; refresh();
    await loadNews(true);
    loading = false; refresh(); toast('Nachrichten aktualisiert');
  });
}
