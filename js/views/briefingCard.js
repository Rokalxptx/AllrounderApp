import { esc, timeAgo } from '../util.js';
import { icon, badge } from '../icons.js';
import { buildBriefing } from '../services/briefing.js';

export function briefingHtml({ compact = false } = {}) {
  const b = buildBriefing();
  const items = compact ? b.items.slice(0, 3) : b.items;
  return `<section class="card briefing ${b.tone ? 'brief-' + b.tone : ''}">
    <div class="card-head"><h2>${badge('note', b.tone === 'down' ? 'red' : 'green')}Börsen-Briefing</h2>
      <span class="chip ${b.open ? 'green' : ''}">${b.open ? 'US-Börse offen' : 'US-Börse geschlossen'}</span></div>
    <div class="brief-h ${b.tone}">${esc(b.headline)}</div>
    ${items.length ? `<ul class="brief-list">${items.map(x => `<li>${icon(x.icon, 16)}<span>${x.text}</span></li>`).join('')}</ul>` : '<div class="empty">Kurse werden geladen …</div>'}
    ${!compact && b.news.length ? `<div class="group-label">Das solltest du wissen</div>
      <ul class="brief-list">${b.news.map(n => `<li>${icon('external', 16)}<a href="${esc(n.url)}" target="_blank" rel="noopener">${n.sym ? `<b>${esc(n.sym)}:</b> ` : ''}${esc(n.headline)}</a></li>`).join('')}</ul>` : ''}
    <div class="row small muted" style="margin-top:10px">${b.updated ? `Stand ${timeAgo(b.updated)}` : ''}<span class="spacer"></span>${compact ? `<a href="#/stocks" style="font-weight:600;text-decoration:none">Ganzes Briefing ${icon('right', 14)}</a>` : ''}</div>
  </section>`;
}
