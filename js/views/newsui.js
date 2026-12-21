// Gemeinsame Darstellung für alle Meldungen (allgemeine News und Aktien-News)
import { esc, timeAgo, dkey } from '../util.js';
import { isRead } from '../services/news.js';

const titleOf = x => x.title || x.headline || '';
// Tagesgruppen: Heute, Gestern, Diese Woche, Älter
export function dayGroup(ts) {
  if (!ts) return 'Älter';
  const d = new Date(ts), k = dkey(d), now = new Date(), y = new Date(); y.setDate(now.getDate() - 1);
  if (k === dkey(now)) return 'Heute';
  if (k === dkey(y)) return 'Gestern';
  return Date.now() - ts < 7 * 864e5 ? 'Diese Woche' : 'Älter';
}
// eine Meldung; opts: lead (großes Bild + Anreißer), chip (z. B. Aktienname), teaser
export function newsItem(x, { lead = false, chip = '', teaser = false } = {}) {
  const t = titleOf(x), read = isRead(x.url);
  return `<a class="news-item ${read ? 'read' : ''} ${lead ? 'lead' : ''}" href="${esc(x.url)}" target="_blank" rel="noopener" data-read="${esc(x.url)}">
    ${x.image ? `<img src="${esc(x.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    <div class="ni-body"><div class="h">${esc(t)}</div>
      ${(lead || teaser) && x.teaser ? `<p class="ni-teaser">${esc(x.teaser)}</p>` : ''}
      <div class="small muted ni-meta">${chip ? `<span class="ni-chip">${esc(chip)}</span>` : ''}${x.lang === 'en' ? '<span class="ni-lang">EN</span>' : ''}<span>${esc(x.source || '')}${x.datetime ? ` · ${timeAgo(x.datetime)}` : ''}</span></div></div>
  </a>`;
}
// Liste mit Tageszwischenüberschriften; chipFn liefert optional den Namen der Aktie
export function newsGroups(items, { n = 20, chipFn = null, leadFirst = false, teasers = 0 } = {}) {
  let last = '', i = 0;
  return items.slice(0, n).map(x => {
    const g = dayGroup(x.datetime), head = g !== last ? `<div class="ni-day">${g}</div>` : '';
    last = g;
    const html = head + newsItem(x, { lead: leadFirst && i === 0 && !!x.image, chip: chipFn ? chipFn(x) : '', teaser: i < teasers });
    i++;
    return html;
  }).join('');
}
