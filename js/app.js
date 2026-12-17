import { state, subscribe } from './store.js';
import { $, esc } from './util.js';
import { applySeason, applyMode } from './seasons.js';
import { icon } from './icons.js';
import * as dashboard from './views/dashboard.js';
import * as calendar from './views/calendar.js';
import * as todos from './views/todos.js';
import * as shopping from './views/shopping.js';
import * as meals from './views/meals.js';
import * as stocks from './views/stocks.js';
import * as mail from './views/mail.js';
import * as notes from './views/notes.js';
import * as habits from './views/habits.js';
import * as settings from './views/settings.js';
import * as more from './views/more.js';
import * as search from './views/search.js';
import { startStockScheduler } from './services/stocks.js';
import { startReminders } from './services/reminders.js';

const ROUTES = {
  '': { mod: dashboard, label: 'Start', ico: 'home', tab: true },
  calendar: { mod: calendar, label: 'Kalender', ico: 'calendar', tab: true },
  todos: { mod: todos, label: 'Aufgaben', ico: 'check', tab: true },
  shopping: { mod: shopping, label: 'Einkauf', ico: 'cart', tab: true },
  meals: { mod: meals, label: 'Essen', ico: 'utensils', tab: true },
  stocks: { mod: stocks, label: 'Aktien', ico: 'trend' },
  mail: { mod: mail, label: 'E-Mails', ico: 'mail' },
  notes: { mod: notes, label: 'Notizen', ico: 'note' },
  habits: { mod: habits, label: 'Gewohnheiten', ico: 'target' },
  search: { mod: search, label: 'Suche', ico: 'search' },
  settings: { mod: settings, label: 'Einstellungen', ico: 'settings' },
  more: { mod: more, label: 'Mehr', ico: 'grid', tabOnly: true },
};

let view = $('#view');
let current = null;

function routeName() {
  const h = location.hash.replace(/^#\/?/, '');
  const name = h.split('?')[0];
  return name in ROUTES ? name : '';
}

function renderNav() {
  const name = routeName();
  const moreActive = !ROUTES[name].tab;
  $('#tabbar').innerHTML = Object.entries(ROUTES).filter(([, r]) => r.tab || r.tabOnly).map(([k, r]) =>
    `<a href="#/${k}" class="${k === name || (k === 'more' && moreActive) ? 'active' : ''}">${icon(r.ico, 23)}${esc(r.label)}</a>`).join('');
  $('#nav').innerHTML = `<div class="brand">${icon('logo', 22)}Hub</div>` + Object.entries(ROUTES).filter(([, r]) => !r.tabOnly).map(([k, r]) =>
    `<a href="#/${k}" class="${k === name ? 'active' : ''}">${icon(r.ico, 19)}${esc(r.label)}</a>`).join('');
}

export function refresh() {
  const active = document.activeElement;
  const keepId = active && active.id && view.contains(active) ? active.id : null;
  const scroll = window.scrollY;
  current.mod.render(view);
  if (keepId) document.getElementById(keepId)?.focus();
  window.scrollTo(0, scroll);
}

function navigate() {
  const name = routeName();
  current = ROUTES[name];
  renderNav();
  // frisches Element, damit keine alten Event-Listener übrig bleiben
  const fresh = view.cloneNode(false);
  delete fresh.dataset.bound;
  view.replaceWith(fresh);
  view = fresh;
  current.mod.render(view);
  window.scrollTo(0, 0);
  document.title = name ? `${current.label} · Hub` : 'Hub';
}

window.addEventListener('hashchange', navigate);
subscribe(() => { applySeason(); applyMode(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyMode);

// Tastenkürzel: "/" öffnet die Suche
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName)) { e.preventDefault(); location.hash = '#/search'; }
});

applyMode();
applySeason();
navigate();
startStockScheduler(() => { if (current && (current.mod === stocks || current.mod === dashboard)) refresh(); });
startReminders();

// Tageswechsel: Ansicht und Saison aktualisieren
let lastDay = new Date().getDate();
setInterval(() => { const d = new Date().getDate(); if (d !== lastDay) { lastDay = d; applySeason(); refresh(); } }, 60_000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
