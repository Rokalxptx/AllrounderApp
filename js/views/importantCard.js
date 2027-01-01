// Karte „Wichtig für dich“ (Aktien-Überblick und, gekürzt, Startseite)
import { state } from '../store.js';
import { esc, timeAgo } from '../util.js';
import { icon, badge } from '../icons.js';
import { shortName, loadHistory, historyNow, historyTried } from '../services/stocks.js';
import { refreshBg } from '../app.js';
import { important, marketMood } from '../services/important.js';

export const importantItems = max => important({ name: sym => shortName(sym, state.stocks.quotes?.[sym]), max });

// Verläufe (für „üblich am Tag“) einmal nachladen, ohne den Start zu bremsen. News je Wert (über 400 KB) lädt nur der Aktien-Bereich.
let asked = false;
function ensureData() {
  const s = state.stocks; if (asked || !Object.keys(s.quotes || {}).length) return;
  const held = Object.keys(s.holdings || {}).filter(k => s.holdings[k]?.qty > 0);
  const need = [...new Set([...held, ...(s.watchlist || [])])].slice(0, 25).filter(k => !historyNow(k) && !historyTried(k));
  asked = true;
  if (need.length) setTimeout(() => Promise.all(need.map(loadHistory)).then(() => refreshBg('stocks', '')), 1200);
}
function item(x) {
  const inner = `${badge(x.icon, x.tone)}<span class="imp-t"><b>${esc(x.title)}</b><span class="small muted">${esc(x.text)}</span></span>`;
  if (x.url) return `<li><a class="imp" href="${esc(x.url)}" target="_blank" rel="noopener"${x.id ? ` data-read="${esc(x.id)}"` : ''}>${inner}${icon('external', 15)}</a></li>`;
  if (x.sym) return `<li><a class="imp" href="#/stocks?s=${encodeURIComponent(x.sym)}">${inner}${icon('right', 15)}</a></li>`;
  return `<li><div class="imp">${inner}</div></li>`;
}
export function importantHtml({ compact = false } = {}) {
  ensureData();
  const s = state.stocks, any = Object.keys(s.quotes || {}).length, list = importantItems(compact ? 3 : 5), mood = marketMood();
  const mine = (s.watchlist || []).length || Object.values(s.holdings || {}).some(h => h?.qty > 0);
  const empty = !any ? 'Kurse werden geladen …' : mine ? 'Gerade nichts, was du wissen musst: keine auffälligen Kurse, keine Termine, keine großen Meldungen.' : 'Trag dein Depot ein oder merk dir Aktien, dann steht hier, was dafür gerade zählt.';
  return `<section class="card imp-card"${compact ? ' data-card="stocks"' : ' style="margin-bottom:14px"'}>
    <div class="card-head"><h2>${badge('flag', 'red')}${compact ? 'Aktien: wichtig' : 'Wichtig für dich'}</h2>${compact ? '<a href="#/stocks">Öffnen</a>' : ''}</div>
    ${list.length ? `<ul class="imp-list">${list.map(item).join('')}</ul>` : `<div class="empty">${empty}</div>`}
    ${mood ? `<div class="small muted imp-foot">${esc(mood)}${s.lastUpdate ? ` · Stand ${timeAgo(s.lastUpdate)}` : ''}</div>` : ''}
  </section>`;
}
