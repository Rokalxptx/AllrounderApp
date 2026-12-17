import { state } from '../store.js';
import { esc, relDay, on, debounce } from '../util.js';
import { allRecipes, slotOf } from '../data/recipes.js';
import { icon, badge } from '../icons.js';
import { editEvent } from './calendar.js';
import { editTodo } from './todos.js';
import { editNote } from './notes.js';
import { openRecipe } from './meals.js';

let q = '';

function results(query) {
  const s = query.trim().toLowerCase();
  if (!s) return [];
  const has = (...f) => f.some(x => x && String(x).toLowerCase().includes(s));
  return [
    ...state.events.filter(e => has(e.title, e.note)).map(e => ({ type: 'ev', id: e.id, ico: ['calendar', ''], title: e.title, meta: relDay(e.date) })),
    ...state.todos.filter(t => has(t.title, t.note, t.category)).map(t => ({ type: 'todo', id: t.id, ico: ['check', 'green'], title: t.title, meta: t.due ? relDay(t.due) : 'Aufgabe' })),
    ...state.shopping.filter(i => has(i.name)).map(i => ({ type: 'shop', id: i.id, ico: ['cart', 'blue'], title: i.name, meta: i.done ? 'Im Wagen' : 'Einkaufsliste' })),
    ...state.notes.filter(n => has(n.title, n.body)).map(n => ({ type: 'note', id: n.id, ico: ['note', 'amber'], title: n.title || 'Notiz', meta: (n.body || '').slice(0, 60) })),
    ...allRecipes().filter(r => has(r.name, ...r.ingredients.map(i => i.name))).map(r => ({ type: 'recipe', id: r.id, ico: [slotOf(r).icon, slotOf(r).tone], title: r.name, meta: `${r.protein} g Protein` })),
    ...state.mail.messages.filter(m => has(m.subject, m.from, m.snippet)).map(m => ({ type: 'mail', id: m.id, ico: ['mail', 'violet'], title: m.subject, meta: m.from })),
  ].slice(0, 50);
}

function listHtml() {
  const r = results(q);
  if (!q.trim()) return '<div class="empty">Termine, Aufgaben, Einkauf, Notizen, Rezepte und Mails durchsuchen. Tipp: „/“ öffnet die Suche.</div>';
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
    const [type, id] = t.dataset.hit.split(':');
    if (type === 'ev') editEvent(state.events.find(x => x.id === id));
    else if (type === 'todo') editTodo(state.todos.find(x => x.id === id));
    else if (type === 'note') editNote(state.notes.find(x => x.id === id));
    else if (type === 'recipe') openRecipe(id);
    else if (type === 'shop') location.hash = '#/shopping';
    else if (type === 'mail') location.hash = '#/mail';
  });
}
