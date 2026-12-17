import { state, subscribe } from './store.js';
import { $, esc, relDay } from './util.js';
import { applySeason, applyMode } from './seasons.js';
import { applyDesign } from './design.js';
import { addFromText, previewHtml } from './services/capture.js';
import { icon, badge } from './icons.js';
import { setUndoHook, openSheet, formSheet, toast } from './ui.js';
import { editTodo } from './views/todos.js';
import { editEvent } from './views/calendar.js';
import { editNote } from './views/notes.js';
import { addItem, parseItem } from './services/shopping.js';
import { save } from './store.js';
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
import * as review from './views/review.js';
import * as news from './views/news.js';
import * as fitness from './views/fitness.js';
import { loadNews } from './services/news.js';
import * as search from './views/search.js';
import * as focus from './views/focus.js';
import { startStockScheduler, setAlertHook, checkAlerts } from './services/stocks.js';
import { startReminders, notify } from './services/reminders.js';
import { startSync, isSetup as syncOn, syncNow } from './services/sync.js';
import { initPullToRefresh } from './ptr.js';
import { clearWeatherCache } from './services/weather.js';
import { loadFeed } from './services/stocks.js';
import { STATES } from './services/holidays.js';
import { setCity } from './services/weather.js';
import { today as todayKey } from './util.js';

const ROUTES = {
  '': { mod: dashboard, label: 'Start', ico: 'home', tab: true },
  calendar: { mod: calendar, label: 'Kalender', ico: 'calendar', tab: true },
  todos: { mod: todos, label: 'Aufgaben', ico: 'check', tab: true },
  shopping: { mod: shopping, label: 'Einkauf', ico: 'cart', tab: true },
  meals: { mod: meals, label: 'Essen', ico: 'utensils', tab: true },
  stocks: { mod: stocks, label: 'Aktien', ico: 'trend', tab: true },
  mail: { mod: mail, label: 'E-Mails', ico: 'mail' },
  notes: { mod: notes, label: 'Notizen', ico: 'note' },
  habits: { mod: habits, label: 'Gewohnheiten', ico: 'target' },
  fitness: { mod: fitness, label: 'Fitness', ico: 'dumbbell' },
  news: { mod: news, label: 'Nachrichten', ico: 'news' },
  focus: { mod: focus, label: 'Fokus', ico: 'clock' },
  review: { mod: review, label: 'Rückblick', ico: 'chart' },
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

// Unterseiten (aus „Mehr“) bekommen auf dem Handy einen Zurück-Knopf
function renderView() {
  current.mod.render(view);
  const name = routeName();
  if (!current.tab && name !== 'more' && matchMedia('(max-width: 899px)').matches) {
    view.insertAdjacentHTML('afterbegin', `<a class="back" href="#/more">${icon('left', 20)} Mehr</a>`);
  }
}

export function refresh() {
  const active = document.activeElement;
  const keepId = active && active.id && view.contains(active) ? active.id : null;
  const scroll = window.scrollY;
  renderView();
  if (keepId) {
    const n = document.getElementById(keepId);
    n?.focus();
    if (n && /^(text|search)$/.test(n.type)) { const l = n.value.length; try { n.setSelectionRange(l, l); } catch { /* */ } }
  }
  window.scrollTo(0, scroll);
}

function navigate() {
  const name = routeName();
  current = ROUTES[name];
  renderNav();
  // frisches Element, damit keine alten Event-Listener übrig bleiben
  const fresh = view.cloneNode(false);
  for (const k of Object.keys(fresh.dataset)) delete fresh.dataset[k];
  view.replaceWith(fresh);
  view = fresh;
  renderView();
  window.scrollTo(0, 0);
  document.title = name ? `${current.label} · Hub` : 'Hub';
  try { localStorage.setItem('hub.last', name); } catch { /* */ }
}

window.addEventListener('hashchange', navigate);
subscribe(() => { applySeason(); applyMode(); applyDesign(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyMode);

// Schnell hinzufügen
function quickAdd() {
  if (document.querySelector('.sheet-backdrop')) return;
  const opts = [['todo', 'check', 'green', 'Aufgabe'], ['event', 'calendar', '', 'Termin'], ['shop', 'cart', 'blue', 'Einkauf'], ['note', 'note', 'amber', 'Notiz']];
  openSheet('Hinzufügen', `<form class="capture" data-cap>
      <input id="cap-in" type="text" autocomplete="off" enterkeyhint="done" placeholder="Einfach eintippen … z. B. „Zahnarzt Freitag 15 Uhr“" autofocus>
      <div class="nl-preview" id="cap-prev"><span class="muted small">Datum, Uhrzeit und Wiederholung werden erkannt: „morgen“, „Freitag 15 Uhr“, „jeden Montag“, „in 3 Tagen“, „!!“, „#Kategorie“.</span></div>
      <div class="row nowrap" style="gap:8px;margin-top:10px"><button type="submit" class="btn" style="flex:1" data-as="">Speichern</button><button type="button" class="btn ghost" data-as="todo">Als Aufgabe</button><button type="button" class="btn ghost" data-as="event">Als Termin</button></div>
    </form>
    <div class="group-label" style="margin-top:16px">Oder ausführlich</div>
    <div class="quick-grid">${opts.map(([k, ic, tone, l]) => `<button type="button" data-q="${k}"><span class="ib lg ${tone}">${icon(ic, 22)}</span>${l}</button>`).join('')}</div>`, {
    onMount(el, close) {
      const inp = el.querySelector('#cap-in'), prev = el.querySelector('#cap-prev'), hint = prev.innerHTML;
      inp.addEventListener('input', () => { prev.innerHTML = inp.value.trim() ? previewHtml(inp.value) : hint; });
      const go = kind => {
        if (!inp.value.trim()) { inp.focus(); return; }
        const r = addFromText(inp.value, kind || undefined);
        if (!r) return;
        close(); refresh();
        const when = r.p.date ? ` · ${relDay(r.p.date)}${r.p.time ? ' ' + r.p.time : ''}` : '';
        toast(`${r.kind === 'event' ? 'Termin' : 'Aufgabe'} gespeichert${when}`, { action: 'Öffnen', onAction: () => r.kind === 'event' ? editEvent(r.item) : editTodo(r.item) });
      };
      el.querySelector('[data-cap]').addEventListener('submit', e => { e.preventDefault(); go(''); });
      el.querySelectorAll('[data-as]').forEach(b => { if (b.type === 'button') b.onclick = () => go(b.dataset.as); });
      el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
        close();
        quickAddType(b.dataset.q);
      });
      if (!matchMedia('(min-width: 700px)').matches) setTimeout(() => inp.focus(), 250);
    },
  });
}

export function quickAddType(k) {
        if (k === 'todo') editTodo(null);
        else if (k === 'event') editEvent(null);
        else if (k === 'note') editNote(null);
        else formSheet('Auf die Einkaufsliste', [{ name: 'text', label: 'Artikel (mehrere mit Komma trennen)', placeholder: 'z. B. 2 kg Kartoffeln, Milch', autofocus: true }], d => {
          const parts = d.text.split(/[,;]\s*/).filter(Boolean);
          parts.forEach(p => addItem(parseItem(p)));
          save(); refresh(); if (parts.length) toast(`${parts.length} Artikel hinzugefügt`);
        }, { submitLabel: 'Hinzufügen' });
}
$('#fab').innerHTML = icon('plus', 26);
$('#fab').addEventListener('click', quickAdd);

// Tastenkürzel: "/" Suche, "n" Neu, "g" + Buchstabe zum Wechseln
document.addEventListener('keydown', e => {
  if (/input|textarea|select/i.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); location.hash = '#/search'; }
  else if (e.key === 'n') { e.preventDefault(); quickAdd(); }
  else if (/^[1-6]$/.test(e.key)) { location.hash = '#/' + ['', 'calendar', 'todos', 'shopping', 'meals', 'stocks'][Number(e.key) - 1]; }
  else if (e.key === ',') { location.hash = '#/settings'; }
  else if (e.key === '?') { if (!document.querySelector('.sheet-backdrop')) shortcuts(); }
});

// Übersicht der Tastenkürzel (für Mac und PC)
function shortcuts() {
  const rows = [['N', 'Neu hinzufügen (Aufgabe, Termin …)'], ['/', 'Suche'], ['1 – 6', 'Start, Kalender, Aufgaben, Einkauf, Essen, Aktien'], [',', 'Einstellungen'], ['Esc', 'Fenster schließen'], ['?', 'Diese Übersicht']];
  openSheet('Tastenkürzel', `<ul class="list">${rows.map(([k, d]) => `<li><kbd>${k}</kbd><span class="grow">${d}</span></li>`).join('')}</ul>`);
}

// Startseite: gewählte oder zuletzt geöffnete Seite
if (!location.hash || location.hash === '#/' || location.hash === '#') {
  const sp = state.settings.startPage;
  const target = sp === 'last' ? localStorage.getItem('hub.last') : sp;
  if (target && ROUTES[target]) history.replaceState(null, '', '#/' + target);
}
applyMode();
applyDesign();
applySeason();
navigate();
setAlertHook(() => checkAlerts(notify));
startStockScheduler(() => { if (current && (current.mod === stocks || current.mod === dashboard)) refresh(); });
startReminders();
// Nachrichten laden und alle 20 Min. prüfen
const newsTick = () => loadNews().then(() => { if (current && (current.mod === news || current.mod === dashboard)) refresh(); });
newsTick(); setInterval(newsTick, 20 * 60 * 1000);
focus.startFocusTicker();
startSync(() => { applySeason(); applyMode(); applyDesign(); refresh(); });

// Nach unten ziehen = alles neu laden
initPullToRefresh(async () => {
  clearWeatherCache();
  await Promise.allSettled([loadFeed(), loadNews(true), syncOn() ? syncNow() : null]);
  refresh();
  toast('Aktualisiert');
});

// Offline-Hinweis
const off = document.createElement('div'); off.className = 'offline-pill'; off.textContent = 'Offline · Daten sind lokal gespeichert'; document.body.appendChild(off);
const netState = () => document.body.classList.toggle('offline', !navigator.onLine);
addEventListener('online', () => { netState(); toast('Wieder online'); }); addEventListener('offline', netState); netState();
setUndoHook(() => { applySeason(); refresh(); });

// Tageswechsel: Ansicht und Saison aktualisieren
let lastDay = new Date().getDate();
setInterval(() => { const d = new Date().getDate(); if (d !== lastDay) { lastDay = d; applySeason(); refresh(); } }, 60_000);

// Service Worker + Hinweis auf neue Version
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Neue Version verfügbar', { action: 'Neu laden', onAction: () => location.reload(), ms: 15000 });
      });
    });
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch(() => {});
}

// App-Symbol: Zahl der offenen Aufgaben für heute
function updateBadge() {
  if (!('setAppBadge' in navigator)) return;
  const t = todayKey();
  const n = state.todos.filter(x => !x.done && (!x.due || x.due <= t)).length;
  (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
}
subscribe(updateBadge);
updateBadge();

// Was ist neu (einmal nach einem Update)
const APP_VERSION = '2026.12.17c';
const WHATS_NEW = [
  ['sunrise', 'amber', 'Dein Tag auf einen Blick', 'Oben auf der Startseite: Wetter, Termine, Aufgaben, Training, Börse und Schlagzeilen. Abends als Ausblick auf morgen.'],
  ['dumbbell', 'amber', 'Fitness', 'Unter Mehr → Fitness: fertigen Trainingsplan wählen, Trainings abhaken, Gewichte mitschreiben.'],
  ['scale', 'blue', 'Gewicht und Maße', 'Im Fitness-Bereich unter „Körper“: Verlauf als Diagramm und das passende Proteinziel zu deinem Gewicht.'],
  ['news', 'blue', 'Nachrichten', 'Schlagzeilen aus Deutschland, Welt, Wirtschaft, Tech und Sport, alle 2 Stunden neu.'],
  ['utensils', 'amber', 'Kochmodus', 'Im Rezept „Kochmodus starten“: Schritt für Schritt, der Bildschirm bleibt an.'],
  ['chart', 'green', 'Wochenrückblick', 'Unter Mehr → Rückblick: deine Woche in Zahlen, jetzt auch mit Trainings.'],
];
function whatsNew() {
  openSheet('Neu in deiner App', `<ul class="whatsnew">${WHATS_NEW.map(([ic, tone, t, d]) => `<li>${badge(ic, tone)}<div><b>${t}</b><span class="small muted">${d}</span></div></li>`).join('')}</ul>
    <div class="actions"><button class="btn" data-close style="flex:1">Alles klar</button></div>`);
}
export const showWhatsNew = whatsNew;
if (state.settings.onboarded && state.settings.seenVersion !== APP_VERSION) setTimeout(whatsNew, 900);
state.settings.seenVersion = APP_VERSION; save({ touch: false });

// Einrichtung beim ersten Start
if (!state.settings.onboarded) setTimeout(onboarding, 400);
function onboarding() {
  formSheet('Willkommen bei Hub', [
    { name: 'name', label: 'Wie heißt du?', value: state.settings.name || '' },
    { name: 'city', label: 'Deine Stadt (für das Wetter)', placeholder: 'z. B. München', value: state.settings.city || '' },
    { type: 'row', fields: [
      { name: 'goalProtein', label: 'Proteinziel (g/Tag)', type: 'number', value: state.meals.goalProtein },
      { name: 'region', label: 'Bundesland', type: 'select', value: state.settings.region || '', options: STATES },
    ] },
  ], async d => {
    state.settings.name = d.name; state.settings.region = d.region; state.settings.onboarded = true;
    if (d.goalProtein) state.meals.goalProtein = d.goalProtein;
    save();
    if (d.city) { try { await setCity(d.city); } catch (e) { toast(e.message); } }
    refresh();
  }, { submitLabel: 'Los geht’s', extra: '<p class="small muted" style="margin-top:0">Alles lässt sich später in den Einstellungen ändern. Deine Daten bleiben auf deinem Gerät.</p>' });
  state.settings.onboarded = true; save();
}
