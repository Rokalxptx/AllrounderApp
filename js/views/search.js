import { state } from '../store.js';
import { esc, relDay, on, debounce } from '../util.js';
import { allRecipes, slotOf } from '../data/recipes.js';
import { icon, badge } from '../icons.js';
import { editEvent } from './calendar.js';
import { editTodo } from './todos.js';
import { editNote } from './notes.js';
import { openRecipe } from './meals.js';
import { openDetail } from './stocks.js';
import { getUniverse } from '../services/stocks.js';

let q = '';
let uni = [];
getUniverse().then(u => { uni = u; });

// Seiten und Einstellungen direkt finden
const PAGES = [
  ['Design und Farben', 'design farbe theme dunkel hell schrift textgröße größe ecken hintergrund stil', '#/settings', 'sparkle'],
  ['Backup und Sync', 'backup sichern export import sync synchronisieren gerät', '#/settings', 'download'],
  ['Wetter-Ort', 'wetter stadt ort standort', '#/settings', 'cloudsun'],
  ['Mitteilungen', 'mitteilung benachrichtigung erinnerung push', '#/settings', 'bell'],
  ['Proteinziel und Kalorien', 'protein kalorien ziel ernährung portionen', '#/settings', 'dumbbell'],
  ['Fitness und Training', 'fitness training sport gym trainingsplan workout übung gewicht körper maße abnehmen muskel', '#/fitness', 'dumbbell'],
  ['Nachrichten', 'nachrichten news tagesschau schlagzeilen sport politik welt', '#/news', 'news'],
  ['Wochenrückblick', 'rückblick statistik woche zahlen', '#/review', 'chart'],
  ['Fokus-Timer', 'fokus timer pomodoro konzentration', '#/focus', 'clock'],
  ['Gewohnheiten und Wasser', 'gewohnheit habit wasser trinken', '#/habits', 'target'],
  ['Aktien und Watchlist', 'aktien börse watchlist depot kurs', '#/stocks', 'trend'],
];

function results(query) {
  const s = query.trim().toLowerCase();
  if (!s) return [];
  const has = (...f) => f.some(x => x && String(x).toLowerCase().includes(s));
  const st = state.stocks;
  const stockHits = [...new Set([...st.watchlist, ...uni.map(u => u.sym)])].map(sym => ({ sym, name: uni.find(u => u.sym === sym)?.name || st.quotes[sym]?.name || sym }))
    .filter(x => has(x.sym, x.name)).slice(0, 6);
  return [
    ...PAGES.filter(([l, kw]) => has(l, kw)).map(([l, , h, ic]) => ({ type: 'page', id: h, ico: [ic, 'gray'], title: l, meta: 'Öffnen' })),
    ...state.events.filter(e => has(e.title, e.note)).map(e => ({ type: 'ev', id: e.id, ico: ['calendar', ''], title: e.title, meta: relDay(e.date) })),
    ...state.todos.filter(t => has(t.title, t.note, t.category)).map(t => ({ type: 'todo', id: t.id, ico: ['check', 'green'], title: t.title, meta: t.due ? relDay(t.due) : 'Aufgabe' })),
    ...state.shopping.filter(i => has(i.name)).map(i => ({ type: 'shop', id: i.id, ico: ['cart', 'blue'], title: i.name, meta: i.done ? 'Im Wagen' : 'Einkaufsliste' })),
    ...state.notes.filter(n => has(n.title, n.body)).map(n => ({ type: 'note', id: n.id, ico: ['note', 'amber'], title: n.title || 'Notiz', meta: (n.body || '').slice(0, 60) })),
    ...allRecipes().filter(r => has(r.name, ...r.ingredients.map(i => i.name))).map(r => ({ type: 'recipe', id: r.id, ico: [slotOf(r).icon, slotOf(r).tone], title: r.name, meta: `${r.protein} g Protein` })),
    ...stockHits.map(x => { const qq = st.quotes[x.sym]; return { type: 'stock', id: x.sym, ico: ['trend', 'green'], title: x.name, meta: `${x.sym}${qq ? ` · ${qq.pct >= 0 ? '+' : '−'}${Math.abs(qq.pct).toFixed(2).replace('.', ',')} %` : ''}${st.watchlist.includes(x.sym) ? ' · Watchlist' : ''}` }; }),
    ...state.mail.messages.filter(m => has(m.subject, m.from, m.snippet)).map(m => ({ type: 'mail', id: m.id, ico: ['mail', 'violet'], title: m.subject, meta: m.from })),
  ].slice(0, 50);
}

function listHtml() {
  const r = results(q);
  if (!q.trim()) return '<div class="empty">Termine, Aufgaben, Einkauf, Notizen, Rezepte, Aktien, Mails und Einstellungen durchsuchen. Tipp: „/“ öffnet die Suche.</div>';
  if (!r.length) return '<div class="empty">Nichts gefunden.</div>';
  return `<ul class="list">${r.map(x => `<li data-hit="${x.type}:${x.id}" style="cursor:pointer">${badge(...x.ico)}<div class="grow"><div class="title">${esc(x.title)}</div><div class="meta title">${esc(x.meta || '')}</div></div></li>`).join('')}</ul>`;
}

export function render(el) {
  el.innerHTML = `<div class="page-head"><div><h1>Suche</h1></div></div>
    <div class="searchbox">${icon('search', 17)}<input id="search-q" type="search" placeholder="Suchen …" value="${esc(q)}" autocomplete="off"></div>
    <section class="card" id="search-results">${listHtml()}</section>`;
  const input = el.querySelector('#search-q');
  setTimeout(() => input.focus(), 50);
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'input', '#search-q', debounce((e, t) => { q = t.value; el.querySelector('#search-results').innerHTML = listHtml(); }, 120));
  on(el, 'click', '[data-hit]', (e, t) => {
    const i = t.dataset.hit.indexOf(':'); const type = t.dataset.hit.slice(0, i), id = t.dataset.hit.slice(i + 1);
    if (type === 'page') { location.hash = id; return; }
    if (type === 'stock') { openDetail(id); return; }
    if (type === 'ev') editEvent(state.events.find(x => x.id === id));
    else if (type === 'todo') editTodo(state.todos.find(x => x.id === id));
    else if (type === 'note') editNote(state.notes.find(x => x.id === id));
    else if (type === 'recipe') openRecipe(id);
    else if (type === 'shop') location.hash = '#/shopping';
    else if (type === 'mail') location.hash = '#/mail';
  });
}
