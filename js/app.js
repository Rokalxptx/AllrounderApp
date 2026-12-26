import { state, subscribe, onOtherWindow } from './store.js';
import { $, esc, relDay } from './util.js';
import { applySeason, applyMode } from './seasons.js';
import { applyDesign } from './design.js';
import { addFromText, previewHtml } from './services/capture.js';
import { icon, badge } from './icons.js';
import { setUndoHook, openSheet, formSheet, toast, longPress, actionMenu } from './ui.js';
import { editTodo } from './views/todos.js';
import { editEvent } from './views/calendar.js';
import { editNote } from './views/notes.js';
import { addItem, parseItem, splitItems } from './services/shopping.js';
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
import { editTabs } from './views/settings.js';
import * as more from './views/more.js';
import * as review from './views/review.js';
import * as news from './views/news.js';
import * as fitness from './views/fitness.js';
import * as money from './views/money.js';
import * as birthdays from './views/birthdays.js';
import * as goals from './views/goals.js';
import * as pantry from './views/pantry.js';
import * as study from './views/study.js';
import { parseExpense, addExpense, eur, CATS } from './services/money.js';
import { loadNews } from './services/news.js';
import * as search from './views/search.js';
import * as focus from './views/focus.js';
import * as media from './views/media.js';
import * as flags from './views/flags.js';
import * as quiz from './views/quiz.js';
import * as games from './views/games.js';
import * as journal from './views/journal.js';
import { startStockScheduler, setAlertHook, checkAlerts, setPlanHook } from './services/stocks.js';
import { startReminders, notify } from './services/reminders.js';
import { startSync, isSetup as syncOn, syncNow } from './services/sync.js';
import { initPullToRefresh } from './ptr.js';
import { clearWeatherCache } from './services/weather.js';
import { loadFeed, loadEarnings } from './services/stocks.js';
import { depotScore } from './services/depotscore.js';
import { STATES } from './services/holidays.js';
import { setCity } from './services/weather.js';
import { today as todayKey } from './util.js';
import { dailySnapshot } from './services/snapshots.js';

const ROUTES = {
  '': { mod: dashboard, label: 'Start', ico: 'home' },
  calendar: { mod: calendar, label: 'Kalender', ico: 'calendar' },
  todos: { mod: todos, label: 'Aufgaben', ico: 'check' },
  shopping: { mod: shopping, label: 'Einkauf', ico: 'cart' },
  meals: { mod: meals, label: 'Essen', ico: 'utensils' },
  stocks: { mod: stocks, label: 'Aktien', ico: 'trend' },
  mail: { mod: mail, label: 'E-Mails', ico: 'mail' },
  notes: { mod: notes, label: 'Notizen', ico: 'note' },
  habits: { mod: habits, label: 'Gewohnheiten', ico: 'habit' },
  fitness: { mod: fitness, label: 'Fitness', ico: 'dumbbell' },
  news: { mod: news, label: 'News', ico: 'news' },
  study: { mod: study, label: 'Studium', ico: 'grad' },
  money: { mod: money, label: 'Finanzen', ico: 'wallet' },
  goals: { mod: goals, label: 'Ziele', ico: 'goal' },
  birthdays: { mod: birthdays, label: 'Geburtstage', ico: 'cake' },
  pantry: { mod: pantry, label: 'Vorrat', ico: 'pantry' },
  focus: { mod: focus, label: 'Fokus', ico: 'timer' },
  media: { mod: media, label: 'Anime', ico: 'tv' },
  games: { mod: games, label: 'Spiele', ico: 'gamepad' },
  journal: { mod: journal, label: 'Tagebuch', ico: 'journal' },
  flags: { mod: flags, label: 'Flaggen', ico: 'globe' },
  quiz: { mod: quiz, label: 'Quiz', ico: 'quiz' },
  review: { mod: review, label: 'Rückblick', ico: 'chart' },
  search: { mod: search, label: 'Suche', ico: 'search' },
  settings: { mod: settings, label: 'Einstellungen', ico: 'settings' },
  more: { mod: more, label: 'Mehr', ico: 'grid', tabOnly: true },
};

// Untere Leiste: bis zu 6 frei wählbare Bereiche (auch „Start“ ist optional) + Mehr
export const DEFAULT_TABS = ['calendar', 'todos', 'shopping', 'meals', 'stocks'];
export const MAX_TABS = 6;
export const TAB_CHOICES = () => Object.keys(ROUTES).filter(k => k !== 'more');
export function tabList() {
  const st = state.settings;
  const raw = st.tabs2 || ['', ...(st.tabs || DEFAULT_TABS)]; // ältere Einstellung: Start war immer vorne
  const t = [...new Set(raw)].filter(k => typeof k === 'string' && k in ROUTES && k !== 'more').slice(0, MAX_TABS);
  return t.length ? t : ['', ...DEFAULT_TABS];
}
export function setTabs(list) { state.settings.tabs2 = [...list]; delete state.settings.tabs; save(); }
const isTab = name => tabList().includes(name);
export const routeInfo = k => ROUTES[k];

let view = $('#view');
let current = null;

function routeName() {
  const h = location.hash.replace(/^#\/?/, '');
  const name = h.split('?')[0];
  return name in ROUTES ? name : '';
}

// Kleine Zähler an der Leiste: fällige Aufgaben, offene Einkäufe
function tabCount() {
  if (state.settings.tabBadges === false) return {};
  const k = todayKey();
  return { todos: state.todos.filter(t => !t.done && t.due && t.due <= k).length, shopping: state.shopping.filter(i => !i.done).length };
}

function renderNav() {
  const name = routeName();
  const moreActive = !isTab(name);
  const n = tabCount();
  $('#tabbar').innerHTML = [...tabList(), 'more'].map(k => [k, ROUTES[k]]).map(([k, r]) =>
    `<a href="#/${k}" class="${k === name || (k === 'more' && moreActive) ? 'active' : ''}"${k === name ? ' aria-current="page"' : ''}${n[k] ? ` aria-label="${esc(r.label)}, ${n[k]} offen"` : ''}>${icon(r.ico, 23)}${n[k] ? `<span class="tab-badge" aria-hidden="true">${n[k] > 99 ? '99+' : n[k]}</span>` : ''}${esc(r.label)}</a>`).join('');
  $('#nav').innerHTML = `<div class="brand">${icon('logo', 22)}Hub</div>` + Object.entries(ROUTES).filter(([, r]) => !r.tabOnly).map(([k, r]) =>
    `<a href="#/${k}" class="${k === name ? 'active' : ''}"${k === name ? ' aria-current="page"' : ''}>${icon(r.ico, 19)}${esc(r.label)}</a>`).join('');
}

// Unterseiten (aus „Mehr“) bekommen auf dem Handy einen Zurück-Knopf
function renderView() {
  try { current.mod.render(view); }
  catch (e) {
    // Ein Fehler in einem Bereich darf nicht die ganze App leer lassen
    setTimeout(() => { throw e; });
    view.innerHTML = `<div class="page-head"><div><h1>${esc(current.label)}</h1></div></div><section class="card empty empty-cta" role="alert">Dieser Bereich lässt sich gerade nicht anzeigen. Deine Daten sind noch da.
      <button class="btn sm" data-reload>Neu laden</button>${routeName() === 'settings' ? '' : '<a class="btn ghost sm" href="#/settings">Früheren Stand holen</a>'}</section>`;
    view.querySelector('[data-reload]').onclick = () => location.reload();
  }
  const name = routeName();
  if (!isTab(name) && name !== 'more' && (!location.hash.includes('?') || name === 'review') && matchMedia('(max-width: 899px)').matches) {
    view.insertAdjacentHTML('afterbegin', `<a class="back" href="#/more">${icon('left', 20)} Mehr</a>`);
  }
  markPressed(view);
}

// Umschalter und Filter: VoiceOver soll vorlesen, was gerade ausgewählt ist (sichtbar ist es nur an der Farbe)
function markPressed(root = document) {
  for (const g of root.querySelectorAll('.seg, .chips, .md-chips')) {
    const b = [...g.children].filter(x => x.tagName === 'BUTTON');
    if (g.classList.contains('seg') || b.some(x => x.classList.contains('on'))) for (const x of b) x.setAttribute('aria-pressed', x.classList.contains('on'));
  }
}
document.addEventListener('click', e => { if (e.target.closest?.('.seg, .chips, .md-chips, [data-tab]')) setTimeout(markPressed); });

export function refresh() {
  const active = document.activeElement;
  const keepId = active && active.id && view.contains(active) ? active.id : null;
  const scroll = window.scrollY;
  renderNav();
  renderView();
  if (keepId) {
    const n = document.getElementById(keepId);
    n?.focus();
    if (n && /^(text|search)$/.test(n.type)) { const l = n.value.length; try { n.setSelectionRange(l, l); } catch { /* */ } }
  }
  window.scrollTo(0, scroll);
}

// Neu zeichnen, weil im Hintergrund etwas geladen wurde (Kurse, News, Sync): nie mitten in einer Bewegung oder Eingabe,
// sonst springt die Seite beim Scrollen oder getippter Text geht verloren
let bgPending = null, touching = false, bgT = 0;
const typing = () => { const a = document.activeElement; return !!a && view.contains(a) && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select'); };
function flushBg() {
  if (!bgPending) return;
  clearTimeout(bgT);
  if (scrolling || touching || typing()) return; // der jeweilige Schluss-Handler meldet sich wieder
  bgT = setTimeout(() => { const ok = bgPending; if (!ok || scrolling || touching || typing()) return; bgPending = null; if (ok.has(routeName()) || ok.has('*')) refresh(); }, 60);
}
// names: Bereiche wie 'stocks' ('' = Start); ohne Angabe jede Seite
export function refreshBg(...names) { bgPending = new Set([...(bgPending || []), ...(names.length ? names : ['*'])]); flushBg(); }
addEventListener('touchstart', () => { touching = true; }, { passive: true });
for (const ev of ['touchend', 'touchcancel']) addEventListener(ev, e => { touching = e.touches.length > 0; if (!touching) flushBg(); }, { passive: true });
document.addEventListener('focusout', () => setTimeout(flushBg, 250));

// Verlauf innerhalb der App (volle Adresse, damit z. B. Liste → Aktie → Liste die Position behält)
const trail = [];
const scrollMemo = {};
const routeKey = () => location.hash || '#/';
// woher kam man auf die aktuelle Seite? (funktioniert auch beim ersten Zeichnen, bevor der Verlauf ergänzt ist)
// Seite ersetzen statt neu anlegen (z. B. nächste Aktie): Zurück führt dann weiter zur Liste
export function replaceRoute(h) { if (trail[trail.length - 1] === routeKey()) trail.pop(); location.replace(h); }
export const cameFrom = () => (trail[trail.length - 1] === routeKey() ? trail[trail.length - 2] : trail[trail.length - 1]) || null;
window.addEventListener('scroll', () => {
  const y = window.scrollY, show = y > 72 && !!miniText;
  scrollMemo[routeKey()] = y;
  if (show !== miniShown) { miniShown = show; $('#minihead').classList.toggle('show', show); }
  fabFollow(y);
}, { passive: true });
// Plus-Knopf: beim Runterscrollen aus dem Weg (er verdeckt sonst Tasten), beim Hochscrollen, oben und ganz unten wieder da
let fabY = 0, fabAway = false;
function fabFollow(y) {
  if (Math.abs(y - fabY) < 12 && y > 40) return;
  const away = y > fabY && y > 120 && y + innerHeight < document.documentElement.scrollHeight - 30;
  fabY = y;
  if (away !== fabAway) { fabAway = away; $('#fab').classList.toggle('away', away); }
}
let miniText = '', miniShown = false;
function miniTitle() {
  const h = view.querySelector('.page-head h1, .hero h1');
  const m = $('#minihead'); if (!m) return;
  m.textContent = miniText = h ? h.textContent.trim() : '';
  miniShown = window.scrollY > 72 && !!miniText;
  m.classList.toggle('show', miniShown);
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
  // Zurück zur vorherigen Seite (A → B → A): Scrollposition wiederherstellen, sonst oben starten
  const key = routeKey();
  const back = trail.length >= 2 && trail[trail.length - 2] === key;
  window.scrollTo(0, back ? (scrollMemo[key] || 0) : 0);
  if (back) trail.pop(); else trail.push(key);
  if (trail.length > 20) trail.shift();
  if (document.documentElement.dataset.motion !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    view.classList.add('enter'); setTimeout(() => view.classList.remove('enter'), 450);
  }
  miniTitle(); fabY = window.scrollY; fabAway = false; $('#fab').classList.remove('away');
  document.title = name ? `${current.label} · Hub` : 'Hub';
  try { localStorage.setItem('hub.last', name); } catch { /* */ }
}

window.addEventListener('hashchange', navigate);
subscribe(() => { applySeason(); applyMode(); applyDesign(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyMode);

// Schnell hinzufügen
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function quickAdd() {
  if (document.querySelector('.sheet-backdrop')) return;
  const opts = [['todo', 'check', 'green', 'Aufgabe'], ['event', 'calendar', 'red', 'Termin'], ['shop', 'cart', 'blue', 'Einkauf'], ['note', 'note', 'amber', 'Notiz'], ['expense', 'wallet', 'green', 'Ausgabe'], ['bday', 'cake', 'pink', 'Geburtstag']];
  let rec = null; // laufende Spracheingabe
  openSheet('Hinzufügen', `<form class="capture" data-cap>
      <div class="cap-row"><input id="cap-in" type="text" autocomplete="off" enterkeyhint="done" placeholder="Einfach eintippen … z. B. „Zahnarzt Freitag 15 Uhr“ oder „12 € Döner“" autofocus>${SR ? `<button type="button" class="mic" data-mic aria-label="Spracheingabe">${icon('mic', 20)}</button>` : ''}</div>
      <div class="chips recent-cap" id="cap-recent"></div>
      <div class="nl-preview" id="cap-prev"><span class="muted small">Datum, Uhrzeit und Wiederholung werden erkannt: „morgen“, „Freitag 15 Uhr“, „jeden Montag“, „in 3 Tagen“, „!!“, „#Kategorie“.</span></div>
      <div class="row nowrap cap-acts"><button type="submit" class="btn" style="flex:1" data-as="">Speichern</button><button type="button" class="btn ghost" data-as="todo">Aufgabe</button><button type="button" class="btn ghost" data-as="event">Termin</button><button type="button" class="btn ghost" data-as="shop">Einkauf</button></div>
    </form>
    <div class="group-label" style="margin-top:16px">Oder ausführlich</div>
    <div class="quick-grid">${opts.map(([k, ic, tone, l]) => `<button type="button" data-q="${k}"><span class="ib lg ${tone}">${icon(ic, 22)}</span>${l}</button>`).join('')}</div>`, {
    onMount(el, close) {
      const inp = el.querySelector('#cap-in'), prev = el.querySelector('#cap-prev'), hint = prev.innerHTML;
      // Mit €-Zeichen wird es eine Ausgabe
      const recBox = el.querySelector('#cap-recent');
      const showRecent = () => {
        const r = recentCaps();
        recBox.innerHTML = !inp.value.trim() && r.length ? `<span class="muted small">Zuletzt:</span>${r.map((x, i) => `<button type="button" class="chip" data-rc="${i}">${esc(x.length > 26 ? x.slice(0, 25) + '…' : x)}</button>`).join('')}` : '';
      };
      recBox.addEventListener('click', e => { const b = e.target.closest('[data-rc]'); if (!b) return; inp.value = recentCaps()[Number(b.dataset.rc)] || ''; inp.dispatchEvent(new Event('input')); inp.focus(); });
      showRecent();
      const isMoney = v => /€|\beuro?\b/i.test(v) && parseExpense(v);
      const mic = el.querySelector('[data-mic]');
      if (mic) {
        mic.onclick = () => {
          if (rec) { rec.stop(); return; }
          rec = new SR(); rec.lang = 'de-DE'; rec.interimResults = true; rec.maxAlternatives = 1;
          const before = inp.value ? inp.value.trim() + ' ' : '';
          rec.onresult = ev => { inp.value = before + [...ev.results].map(x => x[0].transcript).join(''); inp.dispatchEvent(new Event('input')); };
          rec.onend = () => { rec = null; mic.classList.remove('rec'); mic.setAttribute('aria-label', 'Spracheingabe'); inp.focus(); };
          rec.onerror = ev => { if (ev.error === 'not-allowed') toast('Mikrofon nicht erlaubt. In den Browser-Einstellungen freigeben.'); };
          try { rec.start(); mic.classList.add('rec'); mic.setAttribute('aria-label', 'Aufnahme stoppen'); } catch { rec = null; }
        };
      }
      inp.addEventListener('input', () => {
        showRecent();
        const v = inp.value.trim(), x = isMoney(v);
        prev.innerHTML = !v ? hint : x ? `<span class="nl-kind">Ausgabe</span> <b>${eur(x.amount)}</b> ${esc(x.note)} <span class="nl-chip">${esc(CATS[x.cat][0])}</span>` : previewHtml(inp.value);
      });
      const go = kind => {
        if (!inp.value.trim()) { inp.focus(); return; }
        rememberCap(inp.value.trim());
        if (kind === 'shop') {
          const parts = splitItems(inp.value); parts.forEach(p => addItem(parseItem(p))); save(); close(); refresh();
          toast(parts.length === 1 ? 'Steht auf der Einkaufsliste' : `${parts.length} Artikel auf der Einkaufsliste`, { action: 'Öffnen', onAction: () => { location.hash = '#/shopping'; } });
          return;
        }
        const x = !kind && isMoney(inp.value.trim());
        if (x) {
          const e = addExpense(x); close(); refresh();
          toast(`Ausgabe gespeichert · ${eur(x.amount)}`, { action: 'Öffnen', onAction: () => money.editExpense(e) });
          return;
        }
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
    onClose() { rec?.abort(); }, // Fenster zu: Mikrofon aus
  });
}

// Zuletzt eingegebene Texte beim Plus (nur auf diesem Gerät)
const RC = 'hub.recentCap';
function recentCaps() { try { return JSON.parse(localStorage.getItem(RC)) || []; } catch { return []; } }
function rememberCap(v) {
  if (!v) return;
  const list = [v, ...recentCaps().filter(x => x.toLowerCase() !== v.toLowerCase())].slice(0, 5);
  try { localStorage.setItem(RC, JSON.stringify(list)); } catch { /* */ }
}

export function quickAddType(k) {
        if (k === 'todo') editTodo(null);
        else if (k === 'event') editEvent(null);
        else if (k === 'note') editNote(null);
        else if (k === 'expense') money.editExpense(null);
        else if (k === 'bday') birthdays.editBday(null);
        else formSheet('Auf die Einkaufsliste', [{ name: 'text', label: 'Artikel (mehrere mit Komma trennen)', placeholder: 'z. B. 2 kg Kartoffeln, Milch', autofocus: true }], d => {
          const parts = splitItems(d.text);
          parts.forEach(p => addItem(parseItem(p)));
          save(); refresh(); if (parts.length) toast(`${parts.length} Artikel hinzugefügt`);
        }, { submitLabel: 'Hinzufügen' });
}
$('#fab').innerHTML = icon('plus', 26);
// Aktiven Tab nochmal antippen: sanft nach oben
$('#tabbar').addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return;
  if (a.getAttribute('href') === (location.hash || '#/') && window.scrollY > 0) { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
});
$('#fab').addEventListener('click', quickAdd);
// Beim Scrollen kurz anhalten: Schnee und andere Deko. Nur an der Deko-Ebene, damit der Browser nicht die ganze Seite neu berechnet
let scrolling = false;
{ let st = 0; addEventListener('scroll', () => {
  if (!scrolling) { scrolling = true; $('#season-layer').classList.add('still'); }
  clearTimeout(st); st = setTimeout(() => { scrolling = false; $('#season-layer').classList.remove('still'); flushBg(); }, 180);
}, { passive: true }); }
// Langes Drücken auf die Leiste: Bereich verschieben, entfernen oder Leiste anpassen
longPress($('#tabbar'), 'a', a => {
  const k = (a.getAttribute('href') || '').replace(/^#\/?/, '');
  if (k === 'more' || !(k in ROUTES)) return editTabs();
  const t = tabList(), i = t.indexOf(k);
  const acts = [];
  if (i > 0) acts.push(['left', icon('left', 18), 'Nach links']);
  if (i < t.length - 1) acts.push(['right', icon('right', 18), 'Nach rechts']);
  if (t.length > 1) acts.push(['rm', icon('trash', 18), 'Aus der Leiste entfernen', true]);
  acts.push(['edit', icon('grid', 18), 'Leiste anpassen']);
  actionMenu(ROUTES[k].label, acts, act => {
    if (act === 'edit') return editTabs();
    const before = [...t];
    if (act === 'left' || act === 'right') { const j = i + (act === 'left' ? -1 : 1); [t[i], t[j]] = [t[j], t[i]]; }
    if (act === 'rm') t.splice(i, 1);
    setTabs(t); refresh();
    if (act === 'rm') toast(`„${ROUTES[k].label}“ entfernt – du findest es unter „Mehr“`, { action: 'Rückgängig', onAction: () => { setTabs(before); refresh(); } });
  });
});
// Kurzes Vibrieren beim Abhaken (nur wo das Gerät es unterstützt)
document.addEventListener('change', e => { if (e.target.matches?.('input.check') && e.target.checked) navigator.vibrate?.(8); });

// Zeilen und Karten, die wie Tasten funktionieren, auch mit Enter und Leertaste öffnen
document.addEventListener('keydown', e => {
  if ((e.key !== 'Enter' && e.key !== ' ') || e.defaultPrevented || !e.target.matches?.('[role=button][tabindex], [role=link][tabindex]') || e.target.matches('a, button')) return;
  e.preventDefault(); e.target.click();
});

// Tastenkürzel: "/" Suche, "n" Neu, "g" + Buchstabe zum Wechseln
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); document.querySelector('.sheet-backdrop')?.click(); location.hash = '#/search'; setTimeout(() => document.getElementById('search-q')?.focus(), 80); return; }
  if (/input|textarea|select/i.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.documentElement.classList.contains('fq-playing')) return; // im Spiel gehören Ziffern und Buchstaben dem Spiel
  if (e.key === '/') { e.preventDefault(); location.hash = '#/search'; }
  else if (e.key === 'n') { e.preventDefault(); quickAdd(); }
  else if (/^[1-6]$/.test(e.key)) { const t = tabList()[Number(e.key) - 1]; if (t !== undefined) location.hash = '#/' + t; }
  else if (e.key === ',') { location.hash = '#/settings'; }
  else if (e.key === '?') { if (!document.querySelector('.sheet-backdrop')) shortcuts(); }
});

// Übersicht der Tastenkürzel (für Mac und PC)
function shortcuts() {
  const rows = [['N', 'Neu hinzufügen (Aufgabe, Termin …)'], ['/', 'Suche'], ['⌘K / Strg+K', 'Suche von überall'], ['1 – 6', tabList().map(k => ROUTES[k].label).join(', ')], [',', 'Einstellungen'], ['Esc', 'Fenster schließen'], ['?', 'Diese Übersicht']];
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
setPlanHook(n => { toast(n === 1 ? 'Sparplan ausgeführt: 1 Kauf eingetragen' : `Sparpläne ausgeführt: ${n} Käufe eingetragen`); refreshBg('stocks', ''); });
startStockScheduler(() => { try { depotScore(); } catch { /* */ } refreshBg('stocks', ''); });
startReminders();
// Nachrichten laden und alle 20 Min. prüfen
const newsTick = () => loadNews().then(() => { refreshBg('news', ''); });
newsTick(); setInterval(newsTick, 20 * 60 * 1000);
focus.startFocusTicker();
onOtherWindow(() => { applySeason(); applyMode(); applyDesign(); refreshBg(); });
// Tägliche Sicherung, und den Browser bitten, die Daten bei Platzmangel nicht zu löschen
setTimeout(() => { dailySnapshot(); navigator.storage?.persist?.().catch(() => {}); }, 4000);
startSync(() => { applySeason(); applyMode(); applyDesign(); refreshBg(); });

// Nach unten ziehen = alles neu laden
initPullToRefresh(async () => {
  clearWeatherCache();
  await Promise.allSettled([loadFeed(), loadEarnings(), loadNews(true), syncOn() ? syncNow() : null]);
  refresh();
  toast('Aktualisiert');
});

// Offline-Hinweis
const off = document.createElement('div'); off.className = 'offline-pill'; off.textContent = 'Offline · Daten sind lokal gespeichert'; document.body.appendChild(off);
const netState = () => document.body.classList.toggle('offline', !navigator.onLine);
addEventListener('online', () => { netState(); toast('Wieder online'); }); addEventListener('offline', netState); netState();
setUndoHook(() => { applySeason(); refresh(); });

// Tageswechsel: Ansicht und Saison aktualisieren
let lastDay = todayKey();
const tick = () => { if (state.settings.mode === 'time') applyMode(); const d = todayKey(); if (d !== lastDay) { lastDay = d; applySeason(); renderNav(); refreshBg(); dailySnapshot(); } };
setInterval(tick, 60_000);
// Beim Zurückkehren in die App (iPhone pausiert Timer im Hintergrund) sofort auf neuen Tag prüfen
addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
addEventListener('pageshow', tick);
// Speichern klappt nicht (Speicher voll): einmal deutlich Bescheid geben
let saveWarned = false;
addEventListener('hub:savefail', () => { if (saveWarned) return; saveWarned = true; toast('Speichern hat nicht geklappt: Der Speicher ist voll. Mach bitte ein Backup unter Einstellungen.'); });

// Service Worker + Hinweis auf neue Version
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // Die App startet aus dem Speicher (schnell). Kommt direkt nach dem Start eine neue Version, still neu laden, sonst fragen.
  const hadSw = !!navigator.serviceWorker.controller; let touched = false, reloaded = false;
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { touched = true; }, { once: true, passive: true });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSw || reloaded) return; reloaded = true;
    if (!touched && !document.hidden && performance.now() < 15000) location.reload();
    else toast('Neue Version verfügbar', { action: 'Neu laden', onAction: () => location.reload(), ms: 15000 });
  });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const look = () => reg.update().catch(() => {});
    setInterval(look, 60 * 60 * 1000);
    // iPhone holt die App oft nur aus dem Hintergrund zurück, ohne sie neu zu laden: dann auch nachsehen
    addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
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
const APP_VERSION = '2026.12.22h';
const newsItem = ([ic, tone, t, d]) => `<li>${badge(ic, tone)}<div><b>${t}</b><span class="small muted">${d}</span></div></li>`;
const WHATS_NEW = [
  ['sparkle', 'amber', 'Dein Jahr 2026', 'Unter Rückblick gibt es jetzt neben der Woche auch das ganze Jahr: Aufgaben, Ziele, Trainings, Stimmung, Lernzeit und Ausgaben. Rund um Silvester steht es auch auf der Startseite. Teilen geht ohne die Ausgaben.'],
  ['dumbbell', 'indigo', 'Fortschritt im Training', 'Tippe auf eine Übung und sieh, wie sich dein Gewicht entwickelt hat. Neue Bestwerte meldet die App nach dem Training. In den Finanzen zeigt ein Tipp auf eine Kategorie nur deren Buchungen.'],
  ['check', 'green', 'Aufgaben und Notizen', 'Überfälliges legst du mit „Alle auf heute“ auf einen Schlag um, und Titel haben mehr Platz. In Notizen machst du mit einer Taste aus einer Zeile eine Checkliste, Enter setzt sie fort.'],
  ['mic', 'violet', 'Schnelleingabe versteht mehr', '„Montagmorgen 9 Uhr“, „jeden Abend lesen“, „in 30 Minuten Wäsche“ und „Miete am 5.“ werden richtig erkannt. Beim Einkauf landet Apfelsaft bei den Getränken statt beim Obst, und die Liste merkt sich, wenn du einen Artikel selbst umsortierst. Auch Ausgaben werden besser einsortiert.'],
  ['dumbbell', 'blue', 'Training läuft weiter', 'Eingetippte Gewichte bleiben stehen, wenn du zwischendurch woanders hinwechselst oder die App neu startet. Der Fokus-Timer darf jetzt auch auf dem iPhone klingeln, solange die App offen ist.'],
  ['heart', 'green', 'Robuster', 'Ein beschädigter oder unvollständiger Eintrag, zum Beispiel aus einem alten Backup, lässt die App nicht mehr leer. Klappt ein Bereich nicht, zeigt er einen Hinweis und der Rest läuft weiter. „Rückgängig“ nimmt nur noch die eine Aktion zurück und lässt stehen, was du danach eingetragen hast.'],
  ['sun', 'amber', 'Besser lesbar', 'Schrift auf farbigem Grund ist in allen Farben, hell und dunkel, kräftiger. Kleine Tasten lassen sich leichter treffen, und VoiceOver liest bei jedem Kästchen vor, wozu es gehört.'],
  ['flag', 'red', 'Aktien: Wichtig für dich', 'Oben im Überblick steht jetzt nur, was deine Werte wirklich betrifft: ungewöhnliche Kurse, Quartalszahlen, Übernahmen und andere echte Ereignisse, Kursalarme, Sparpläne und Ausschüttungen. Ist nichts los, steht das auch da. Das Börsen-Briefing entfällt dafür, Vorschläge findest du unter „Entdecken“, und automatisch erzeugte Meldungen sind aus „Für mich“ verschwunden.'],
  ['trend', 'green', 'Aktien rechnen genauer', 'Nachts und morgens zeigte „heute“ oft die Veränderung von zwei Tagen, das stimmt jetzt. Der Depot-Verlauf zeigt deine echte Rendite ab dem ersten Kauf. Der Freibetrag rechnet wie das Finanzamt: älteste Käufe zuerst, Dividenden nur für Aktien, die du schon hattest. Börsenfeiertage und Aktiensplits kennt die App jetzt auch.'],
  ['repeat', 'violet', 'Sync repariert', 'Der Abgleich zwischen Geräten scheiterte, sobald viele Daten da waren. Er läuft jetzt und führt Änderungen von beiden Geräten zusammen, statt eine Seite zu überschreiben.'],
  ['download', 'green', 'Automatische Sicherungen', 'Einmal am Tag merkt sich die App deinen Stand. Unter Einstellungen > Backup holst du einen früheren Tag zurück. Schließt du ein Fenster aus Versehen, bringt „Weiter bearbeiten“ deine Eingaben wieder.'],
  ['calendar', 'red', 'Kalender: Serien, Urlaub, Ort', 'Bei wiederholten Terminen änderst oder löschst du nur einen, alle ab einem Tag oder die ganze Serie. Termine können mehrere Tage dauern, einen Ort haben (öffnet Karten) und an einem Tag enden. Der Import aus Google und Apple versteht jetzt auch Ausnahmen und mehrtägige Termine.'],
  ['habit', 'teal', 'Gewohnheiten mit Wochenziel', 'Zum Beispiel „Gym, 3-mal pro Woche“. Die Serie zählt dann Wochen statt Tage.'],
  ['wallet', 'green', 'Finanzen: Verlauf', 'Die letzten 6 Monate als Balken, antippen öffnet den Monat. Beträge wie „1.234,50“ und „2 Döner 14 €“ werden richtig gelesen, und pausierte Abos behalten ihre alten Abbuchungen.'],
  ['check', 'green', 'Aufgaben und Texteingabe', 'Wiederholte Aufgaben entstehen nicht mehr doppelt. „Halb 8“, „heute Abend“ oder „nächste Woche Freitag“ werden verstanden, und „Kapitel 3-4 lesen“ wird kein Termin mehr. Beim Plus geht Text auch direkt auf die Einkaufsliste.'],
  ['search', 'blue', 'Suche findet mehr', 'Mehrere Wörter in beliebiger Reihenfolge, dazu Tagebuch, Gewohnheiten und alle Bereiche.'],
  ['sudoku', 'blue', 'Neu: Sudoku', 'Jeden Tag ein neues Rätsel, dazu freie Rätsel in drei Stufen. Mit Notizen, und die Tipps erklären dir, warum eine Zahl passt. Alle Rätsel sind ohne Raten lösbar.'],
  ['tiles', 'orange', 'Neu: 2048', 'Wische gleiche Zahlen zusammen, bis du 2048 erreichst. Dein Stand bleibt gespeichert, und dreimal pro Spiel kannst du einen Zug zurücknehmen.'],
  ['gamepad', 'violet', 'Spiele merken sich deinen Stand', 'Den Denk-Test, freie Wortjagd und freie Zielzahl kannst du unterbrechen und später weiterspielen. Oben siehst du, wie viele Tagesrätsel du diese Woche jeden Tag gelöst hast. Am PC springt die App beim Tippen im Spiel nicht mehr in einen anderen Bereich.'],
  ['sparkle', 'amber', 'Flüssiger und schneller', 'Der Kartenstil „Glas“ ruckelt beim Scrollen nicht mehr, die App startet aus dem Speicher statt jede Datei neu abzufragen, und neue Kurse oder News laden erst nach, wenn du gerade nicht scrollst oder tippst.'],
  ['check', 'green', 'Anzeigefehler behoben', 'Farbflecken im Hintergrund laufen weicher aus, Prozentwerte bei Aktien werden nicht mehr abgeschnitten, Rot ist im Dunkelmodus besser lesbar, gewählte Tasten heben sich dort klarer ab, und mit großer Schrift läuft nichts mehr über den Rand. In den Suchfeldern springt der Cursor beim Tippen nicht mehr ans Ende.'],
  ['sparkle', 'violet', 'Alle Symbole neu gezeichnet', 'Jeder Bereich hat jetzt sein eigenes Symbol in zwei Tönen und seine eigene Farbe. In der Leiste unten ist das Symbol gefüllt, wo du gerade bist. Lieber dezenter? Einstellungen > Design > Symbol-Kacheln > Zart.'],
  ['sun', 'orange', 'Ruhigeres Design', 'Hinweise und Filter sind neutral statt rot, Schnee fällt nur noch oben im Bild, Meldungen verdecken den Plus-Knopf nicht mehr, und das Muster „Höhenlinien“ läuft ohne sichtbare Kanten durch.'],
  ['star', 'pink', 'Spiele: Paare, Zahlen merken, Fehler üben', 'Neu unter Spiele: „Paare“ (Flaggen-Memory, auch Flagge zum Namen), „Zahlen merken“ vorwärts und rückwärts, und bei Hauptstädten und Umrissen „Fehler üben“ mit genau den Ländern, die du verfehlt hast. Zeitrennen starten mit 3-2-1, Wortjagd zeigt deine Versuchs-Statistik und lässt sich teilen. Die Werkzeuge-Seite ist wieder raus.'],
  ['sparkle', 'violet', 'Eigenes Hintergrundfoto', 'Unter Einstellungen > Design > Hintergrund kannst du ein eigenes Foto wählen, abdunkeln und weichzeichnen. Dazu sechs neue Farben, drei neue Stile, Symbole in fein oder kräftig und Überschriften im Farbverlauf.'],
  ['heart', 'pink', 'Neu: Tagebuch', 'Unter Mehr: jeden Tag mit einem Tipp deine Stimmung festhalten, Stichworte wie Sport oder Freunde antippen und ein paar Zeilen schreiben. Mit „Jahr in Pixeln“, Auswertung nach Wochentag und was deine Stimmung hebt.'],
  ['grad', 'violet', '145 neue Quizfragen', 'Das Allgemeinwissen-Quiz hat jetzt 394 Fragen in allen 9 Kategorien und 62 Schätzfragen. Neue Fragen kommen zuerst dran, weil selten gestellte Vorrang haben.'],
  ['sparkle', 'violet', 'Spiele: Zurück klappt überall', 'Aus jedem Spiel kommst du per Zurück-Knopf oder Wischgeste zur Spiele-Übersicht. Die Seite bleibt nicht mehr in der Zielzahl hängen.'],
  ['edit', 'green', 'Wortjagd nur mit echten Wörtern', 'Rateversuche müssen jetzt echte deutsche Wörter sein (rund 4.000 inklusive Formen wie „liebt“ oder „Bäume“). Buchstabensalat wird abgelehnt und kostet keinen Versuch.'],
  ['sparkle', 'violet', 'Aktien: „Für mich“', 'Neuer Bereich auf der Aktien-Startseite: die wichtigsten Meldungen nur zu deinem Depot, sortiert nach Aktualität, Depotanteil und Kursbewegung. „Alle“ öffnet sie gefiltert unter News.'],
  ['sparkle', 'violet', 'Neue Seite „Spiele“', 'Unter „Mehr“: Tagesrätsel, Quiz und Denkspiele an einem Ort, mit eigenem Spiele-Level und Tages-Serie.'],
  ['edit', 'green', 'Wortjagd & Zielzahl', 'Jeden Tag ein neues Wort mit 5 Buchstaben (6 Versuche, 2 Tipps) und ein Rechenrätsel: aus 6 Zahlen die Zielzahl bauen.'],
  ['pin', 'blue', 'Hauptstädte & Länderumrisse', 'Alle 197 Hauptstädte (auswählen oder eintippen) und 182 echte Länderumrisse erkennen, nach Kontinent.'],
  ['plus', 'amber', 'Kopfrechnen & Denksport', 'Mathe in 3 Stufen mit Zahlenfeld, dazu Reihen, Regeln und „Was passt nicht?“ wie im IQ-Test, plus täglicher Denk-Test.'],
  ['wallet', 'green', 'Dividenden-Kalender', 'Im Depot: welche Ausschüttungen in den nächsten 12 Monaten kommen, Monat antippen für Details.'],
  ['news', 'blue', 'News neu gemacht', 'Alle Nachrichten an einem Ort: neue Rubriken „Börse“, „Meine Aktien“ (Meldungen zu Depot und Watchlist) und „Wissen“, Suche über alle News, kurze Anreißer, Gruppen nach Heute/Gestern und „Gelesene ausblenden“. Aktien-News kommen jetzt auch auf Deutsch, unpassende allgemeine Marktberichte und doppelte Meldungen werden aussortiert.'],
  ['flag', 'violet', 'Quiz flüssiger', 'In allen Spielmodi gleiten neue Fragen weich herein, der Zeitbalken läuft gleichmäßig statt in Sprüngen, die Flagge flackert beim Wechsel nicht mehr und nach einer richtigen Antwort geht es schneller weiter.'],
  ['sparkle', 'amber', 'Schneller', 'Leistung untersucht und verbessert: Speichern fast halb so groß (Kurse fremder Werte werden nicht mehr mitgespeichert, sie kommen eh frisch), Notizen und lange Aufgabenlisten öffnen deutlich schneller, die Aktien-Seite zeichnet beim Nachladen nur noch einmal neu.'],
  ['grid', 'blue', 'Muster im Hintergrund', 'Unter Einstellungen → Design gibt es jetzt „Muster“: eine Weltkarte aus Punkten, Höhenlinien wie auf einer Wanderkarte, Punkte, Raster, Linien, Wellen und Waben. Ganz zart, passt sich deiner Farbe und Hell/Dunkel an. Dazu drei neue fertige Stile: Atlas, Gipfel und Papier.'],
  ['calendar', 'violet', 'Tagesquiz', 'Im Allgemeinwissen-Quiz gibt es jetzt jeden Tag 5 neue Fragen (2 leicht, 2 mittel, 1 schwer). Für jeden Tag in Folge gibt es mehr Bonus-XP, die Serie siehst du an der Flamme. Unter Mehr steht jetzt dein Level bei den Quiz-Kacheln, und bei den Aktien wird ein veralteter Stand orange markiert.'],
  ['star', 'amber', 'Level-Farben', 'Die Level-Anzeige im Quiz wechselt jetzt alle 4 Level die Farbe: Stein, Bronze, Silber, Gold, Smaragd, Türkis, Saphir, Amethyst, Rubin, Feuer und ab Level 41 schimmernd in Regenbogenfarben (Legende).'],
  ['check', 'green', 'Fehlersuche und Feinschliff', 'Ganze App durchgeprüft. Neu: Zum Jahreswechsel kannst du offene Ziele mit einem Tipp ins neue Jahr übernehmen. An Neujahr heißt es jetzt „Frohes neues Jahr“ statt „Guten Rutsch“. Kauf per Betrag ohne Kurs wird abgefangen.'],
  ['star', 'amber', 'Level-System im Quiz', 'Flaggen-Quiz und Allgemeinwissen haben jetzt je ein eigenes Level (bis Level 50) mit Titeln vom Tourist bis zur Weltlegende und vom Neuling bis zur Legende. Jede richtige Antwort gibt XP, mehr bei schweren Fragen und Serien, dazu Bonus für fehlerfreie Runden und neue Bestwerte.'],
  ['trend', 'green', 'Kurse kommen jetzt zuverlässig', 'GitHub hat die geplanten Kurs-Updates oft stundenlang ausgelassen. Jetzt läuft ein Dauer-Durchgang, der alle 30 Minuten frische Kurse und News holt und sich selbst neu startet. Die App schaut alle 10 Minuten nach neuen Daten.'],
  ['wallet', 'green', 'Kauf per Betrag', 'Bei einer Aktie kannst du Käufe und Verkäufe jetzt auch als Euro-Betrag eintragen, zum Beispiel „für 500 € gekauft“. Die App rechnet die Stückzahl selbst aus, über den Kurs an dem Tag (bei Dollar-Aktien mit dem Wechselkurs von damals).'],
  ['grad', 'violet', 'Allgemeinwissen-Quiz', 'Neu unter Mehr → Freizeit: 249 Fragen plus 50 Schätzfragen in 9 Kategorien (Geografie, Geschichte, Wissenschaft, Natur, Sport, Kunst, Musik & Film, Technik, Sprache) und 3 Schwierigkeiten. Spielmodi Klassisch, Zeitrennen, Überleben, Schätzfragen (je näher, desto mehr Punkte) und Fehler üben. Selten gestellte Fragen kommen zuerst.'],
  ['flag', 'blue', 'Flaggen-Quiz verbessert', 'Nach einer falschen Antwort einfach antippen, dann geht es sofort weiter. Die nächste Flagge wird schon vorher geladen, die Suche im Lexikon ist flüssiger, und bei „Fehler üben“ verschwindet eine Flagge erst nach zweimal richtig.'],
  ['flag', 'blue', 'Flaggen-Quiz', 'Neu unter Mehr → Freizeit: alle 197 Länder der Welt (auf Wunsch plus Gebiete wie Grönland oder Hongkong). Sechs Spielmodi: Klassisch, Umgekehrt, Eintippen, Zeitrennen, Überleben und Fehler üben. Dazu Kontinente, ein schwerer Modus mit ähnlichen Flaggen, Bestwerte, Fortschritt und ein Lexikon mit allen Flaggen.'],
  ['chart', 'green', 'Depot-Verlauf für 1 Tag und 1 Woche', 'Im Depot gibt es beim Verlauf jetzt auch 1T und 1W, mit dem MSCI World zum Vergleich. 1T startet beim Schlusskurs vom Vortag und passt damit genau zu „Heute“.'],
  ['trend', 'green', 'Kurse öfter aktuell', 'Kurse und News werden jetzt alle 30 Minuten statt alle 2 Stunden geholt. GitHub lässt geplante Läufe manchmal ausfallen, deshalb kamen Updates teils nur alle 4 bis 7 Stunden. So kommt trotzdem mindestens etwa alle 1 bis 2 Stunden ein frischer Stand.'],
  ['check', 'green', 'Fehlerjagd', 'Die ganze App wurde auf Fehler durchsucht. Neu abgesichert: Ist der Speicher voll, räumt die App zwischengespeicherte News auf und sagt dir Bescheid, statt still nicht zu speichern. Eine falsche Datei beim Backup-Import wird abgelehnt, ohne deine Daten anzufassen. Nach Mitternacht springt die App beim Öffnen sofort auf den neuen Tag.'],
  ['sparkle', 'green', 'Feinschliff', 'Unten auf jeder Seite ist jetzt genug Platz, damit nichts mehr unter dem Plus-Knopf liegt. Die Winter-Deko liegt ohne Glas-Karten wieder hinter den Karten und mit Glas dezenter davor, so stört sie beim Lesen nicht. Die erste Anime-Kachel wird nicht mehr angeschnitten, und auf der Startseite steht jetzt „Alle News“.'],
  ['tv', 'violet', 'Weggeklickte Animes wiederfinden', 'Unter Anime & Serien → Merkliste siehst du jetzt alle Titel, die du bei den Empfehlungen weggeklickt hast, und kannst sie einzeln oder alle zurückholen. Unter „Für dich“ führt ein Link direkt dorthin. Außerdem heißt „Nachrichten“ jetzt kurz „News“.'],
  ['trend', 'green', 'Screenshot „Seit Kauf“ in € wird richtig gelesen', 'Die Pfeile ▲/▼ von Trade Republic wurden als Ziffer „4“ gelesen, dadurch wurden aus 201,56 € plötzlich 4.201,56 €. Das ist behoben, Logos werden nicht mehr als Name gelesen, und der Einstand wird genau aus Wert minus Gewinn übernommen.'],
  ['sparkle', 'pink', 'Neuer Farbwähler', 'Die eigene Farbe hat jetzt einen eigenen Farbwähler: 14 Farbfelder, Regler für Farbton, Kräftigkeit und Helligkeit, ein Feld für den Farbcode und eine Live-Vorschau. Abbrechen stellt die alte Farbe wieder her.'],
  ['sparkle', 'violet', 'Neue Design-Möglichkeiten', 'Unter Einstellungen → Design: Karten als Glas, Matt, Umriss oder Schwebend. Die Leiste unten schwebend, klassisch oder nur mit Symbolen. Kompakte Überschriften, die Farben Kirsche, Mitternacht, Mint und Abendrot, die Hintergründe Polarlicht und Tiefschwarz sowie die fertigen Stile Flink, Nacht und Polarlicht.'],
  ['sparkle', 'green', 'Flüssiger', 'Der Glas-Hintergrund steht jetzt still, damit das iPhone die Glasflächen nicht ständig neu berechnen muss. Die Deko fällt jetzt vor den Karten statt dahinter, so muss das Glas sie nicht mitberechnen. Am schnellsten läuft es mit den Karten „Matt“ oder dem Stil „Flink“.'],
  ['sparkle', 'violet', 'Treffendere Anime-Tipps', 'Die Empfehlungen achten jetzt stärker auf besondere Merkmale statt nur auf Genres, berücksichtigen deine persönliche Durchschnittsnote und lernen auch aus „Nicht interessiert“. Filme, OVAs und spätere Staffeln von Reihen, die du nicht kennst, tauchen nicht mehr auf. Neue Filter: Serien, Filme, Kurz, Läuft gerade, Top bewertet.'],
  ['tv', 'violet', 'Anime: Staffeln zusammen, Farben, schneller', 'Mehrere Staffeln einer Reihe (z. B. Attack on Titan 1–4) erscheinen unter „Gesehen“ als ein Anime mit Ø-Note und Staffel-Übersicht. Nach einer Bewertung fragt „Schnell bewerten“ direkt nach der nächsten Staffel. Bewertungen sind farbig: 1–3 rot, 4–6 gelb, 7–9 grün, 10 blau. Die Seite reagiert spürbar schneller.'],
  ['tv', 'violet', 'Anime & Serien', 'Neu unter „Mehr“: Tausende Animes und Serien. Bewerte, was du gesehen hast (am schnellsten mit „Schnell bewerten“), und die App schlägt dir passende Titel vor, inklusive Fortsetzungen. Mit Merkliste, Suche und Stöbern nach Genre.'],
  ['target', 'green', 'Depot-Check: deine Note von 1 bis 100', 'Unter Aktien → Überblick bewertet die App dein Depot nach festen Regeln: Streuung, Klumpenrisiko, Branchen- und Ländermix, Schwankung, Kosten, Entwicklung und Dividende. Dazu gibt es Vorschläge und du siehst, wie sich die Note damit verändern würde. Neu berechnet wird bei jeder Änderung und mit jedem Kurs-Update.'],
  ['trend', 'green', '„Seit Kauf“ in Euro wie bei Trade Republic', 'Gewinn und Verlust seit Kauf rechnet die App jetzt mit dem Euro-Einstand zum Kaufzeitpunkt. Dollar-Schwankungen verfälschen die Zahl nicht mehr. In der Aktie siehst du deinen Ø Kaufkurs in Euro.'],
  ['check', 'blue', 'Kaufkurse abgleichen', 'Weicht eine Zahl von deinem Broker ab, tippe im Depot auf „Kaufkurse abgleichen“ und trag den Ø Kaufkurs aus Trade Republic ein. Danach stimmt „Seit Kauf“ genau. Rückgängig geht auch.'],
  ['upload', 'green', 'Screenshot erkennt Tages-Prozente', 'Zeigt dein Screenshot nur die Veränderung von heute, merkt die App das und rechnet daraus keinen falschen Kaufkurs.'],
  ['sparkle', 'blue', 'Flüssiger', 'Zahlen werden schneller formatiert und Hintergrund-Animationen pausieren beim Scrollen. Das Depot baut sich schneller auf.'],
  ['grid', 'blue', 'Leiste unten nach deinem Geschmack', 'Halte einen Bereich in der unteren Leiste gedrückt, um ihn zu verschieben oder zu entfernen. Unter „Mehr“ holst du jeden Bereich per langem Drücken nach unten, auch Suche oder Einstellungen. Bis zu 6 Bereiche, selbst „Start“ ist optional.'],
  ['upload', 'green', 'Bessere Screenshot-Erkennung', 'Die Depot-Erkennung verzeiht jetzt mehr Lesefehler bei Beträgen, erkennt Werte aus deinem Depot auch mit Tippfehlern und merkt sich, welche Aktie du einem unbekannten Namen zugeordnet hast. Passt der Betrag einer unbekannten Zeile zu einer deiner Positionen, schlägt die App sie vor.'],
  ['repeat', 'green', 'Sparpläne', 'Öffne eine Aktie oder einen ETF und tippe unter „Mein Bestand“ auf „Sparplan anlegen“. Die App trägt dann jeden Monat automatisch einen Kauf zum Kurs des Tages ein, z. B. 100 € MSCI World am 2. Pausieren und ändern geht jederzeit.'],
  ['wallet', 'green', 'Dividenden', 'Im Aktien-Überblick siehst du, wie viel Dividende dein Depot ungefähr im Jahr und im Monat bringt, welche Werte am meisten zahlen und wann die nächsten Ausschüttungen kommen. Die Termine stehen auch im Kalender.'],
  ['check', 'blue', 'Steuer-Freibetrag', 'Ein Balken zeigt, wie viel von deinem Sparerpauschbetrag (1.000 €, verheiratet 2.000 €) dieses Jahr schon durch Verkaufsgewinne und Dividenden verbraucht ist.'],
  ['chart', 'violet', 'Depot gegen den Markt', 'Im Depot-Verlauf läuft jetzt gestrichelt der MSCI World mit. So siehst du sofort, ob du besser oder schlechter als der Weltmarkt liegst.'],
  ['grid', 'amber', 'Startseite sortieren', 'Halte eine Kartenüberschrift auf der Startseite gedrückt: Du kannst die Karte nach oben oder unten schieben oder ausblenden. Unter „Startseite anpassen“ sortierst du jetzt per Ziehen.'],
  ['calendar', 'pink', 'Deine Woche', 'Sonntags und montags zeigt die Startseite eine Karte mit deiner Woche: erledigte Aufgaben, Trainings, Ausgaben und wie sich dein Depot entwickelt hat.'],
  ['check', 'green', 'Verkaufte Positionen', 'Unter „Mein Depot“ siehst du jetzt, was deine Verkäufe gebracht haben: jede verkaufte Aktie mit realisiertem Gewinn oder Verlust und die Summe in Euro. Außerdem kannst du jeden Kauf und Verkauf direkt rückgängig machen, und Stückzahlen werden genau angezeigt (z. B. 5,3625 statt 5,36).'],
  ['chart', 'blue', 'Kurse in Dollar und Euro', 'Jeder Kurs steht jetzt in beiden Währungen da: US-Aktien zeigen unter dem Dollar-Kurs den Euro-Kurs, deutsche Werte und ETFs zusätzlich den Dollar-Kurs. Auch auf der Aktienseite und beim Wischen über den Chart. Umgerechnet wird mit dem aktuellen Euro/Dollar-Kurs.'],
  ['trash', 'green', 'Verkaufen mit einem Tipp', 'Beim Verkauf einer Aktie gibt es jetzt die Knöpfe 25 %, 50 %, 75 % und „Alles“, die die Anzahl genau ausfüllen. Bleibt nach einem Verkauf nur ein Mini-Rest (Rundung), zählt das als komplett verkauft und die Position verschwindet aus dem Depot. Alte Reste wie „1 € übrig“ werden automatisch aufgeräumt.'],
  ['calendar', 'violet', 'Quartalszahlen-Termine', 'Wann deine Aktien ihre Zahlen vorlegen, siehst du jetzt automatisch: als Karte im Aktien-Überblick, auf jeder Aktienseite, im Kalender und am Tag selbst im Briefing auf der Startseite. Gilt für Werte an US-Börsen.'],
  ['eye', 'blue', 'Depot verbergen', 'Ein Tipp auf das Auge in „Mein Depot“ blendet alle Beträge und Stückzahlen aus. Es bleiben nur Prozente sichtbar, praktisch, wenn du jemandem dein Depot zeigen willst. Nochmal tippen blendet alles wieder ein.'],
  ['star', 'amber', 'Billionen-Club', 'Alle Firmen mit über 1 Billion Dollar Börsenwert (z. B. Apple, NVIDIA, Microsoft, Alphabet, SpaceX, Anthropic) landen automatisch in deiner Watchlist. Wird eine Firma neu so groß, kommt sie von selbst dazu. Entfernst du eine, bleibt sie weg. Abschaltbar in der Watchlist.'],
  ['grid', 'blue', 'Watchlist nach Sektoren', 'Deine Watchlist ist jetzt nach Sektoren sortiert. Farbige Sektor-Kacheln zeigen auf einen Blick, wie Tech, Halbleiter, Banken & Co. laufen. Ein Tipp auf eine Kachel filtert die Liste.'],
  ['trend', 'green', 'Alle Firmen', 'Neu oben in der Watchlist: „Alle Firmen“ zeigt automatisch über 250 große Unternehmen aus Deutschland, Europa, den USA und Asien, ebenfalls nach Sektoren und filterbar.'],
  ['upload', 'blue', 'Depot per Screenshot', 'Mach in Trade Republic Screenshots deiner Depot-Übersicht und tipp in Aktien → Depot auf „Screenshot“. Mehrere Bilder auf einmal gehen auch (lange Depots einfach scrollen und weiter knipsen). Die App liest Namen, Beträge, Stückzahl und Rendite in % oder € direkt auf dem Handy aus (nichts wird hochgeladen) und zeigt alles zum Prüfen.'],
  ['grid', 'green', '29 neue ETFs', 'Vanguard FTSE All-World, S&P 500, Nasdaq 100, Europa, Schwellenländer, Small Caps, Dividenden, Indien, KI, Halbleiter, Rüstung, Uran, Xetra-Gold, Geldmarkt und mehr. Dazu Rocket Lab, CrowdStrike, Super Micro und Hims & Hers. Zu finden unter Entdecken → ETF und ETF Themen.'],
  ['wallet', 'green', 'Käufe und Verkäufe', 'Auf jeder Aktienseite trägst du einzelne Käufe und Verkäufe mit Datum ein. Durchschnittskurs, Gewinn und schon realisierter Gewinn werden automatisch berechnet.'],
  ['clock', 'blue', 'Seit deinem letzten Besuch', 'Die Aktien-Übersicht zeigt, was sich bei deinen Werten seit dem letzten Öffnen getan hat. Dazu: zuletzt angesehene Aktien, eigene Notizen und der Platz in der Branche.'],
  ['chart', 'blue', 'Aktie gegen den Markt', 'Im Chart jeder Aktie „Vergleich mit DAX/S&P 500“ antippen: Du siehst sofort, ob sie besser oder schlechter als der Markt lief. Dazu Durchschnittslinien (50 und 200 Tage).'],
  ['sparkle', 'amber', 'Was wäre wenn …', 'Auf jeder Aktienseite: Was wären 1.000 € (oder dein Betrag) heute wert, wenn du vor 1 Monat, 6 Monaten, 1 oder 5 Jahren gekauft hättest?'],
  ['grid', 'green', 'Watchlist als Kacheln', 'Ein Tipp oben in der Watchlist zeigt alle Werte als farbige Kacheln: je kräftiger, desto größer die Bewegung. Auf einer Aktie nach links/rechts wischen springt zur nächsten.'],
  ['trend', 'green', 'Aktien komplett neu', 'Jede Aktie hat jetzt eine eigene Seite: großer Chart von 1 Tag bis 5 Jahre (mit dem Finger über den Chart fahren zeigt jeden Kurs), Entwicklung, Kennzahlen, dein Bestand und News genau zu diesem Wert.'],
  ['star', 'amber', 'Watchlist einfacher', 'Vorschläge passend zu deinen Werten mit einem Tipp hinzufügen, Mini-Charts für Tag, Woche, Monat und Jahr, Bearbeiten-Modus zum Sortieren und Entfernen.'],
  ['compass', 'blue', 'Entdecken', 'Über 100 Aktien, ETFs und Krypto nach Branche, dazu die Gewinner und Verlierer des Tages.'],
  ['sparkle', 'pink', 'Deine eigene Farbe', 'Unter Einstellungen → Design → „Eigene Farbe“ jede beliebige Farbe wählen. Die ganze App passt sich an.'],
  ['calendar', 'blue', 'Schnellmenü für Termine', 'Einen Termin lange drücken (am PC: Rechtsklick): verschieben, duplizieren, teilen oder löschen.'],
  ['sparkle', 'violet', 'Glas-Stile', 'Unter Einstellungen → Design: Klar, Milchglas, Kristall oder Neon mit einem Tipp.'],
  ['moon', 'blue', 'Dunkel nach Uhrzeit', 'Hell oder dunkel → „Nach Uhrzeit“: z. B. ab 20 Uhr dunkel, ab 7 Uhr hell.'],
  ['check', 'green', 'Zähler an der Leiste', 'Aufgaben und Einkauf zeigen unten, wie viel noch offen ist.'],
  ['flame', 'pink', 'Gewohnheiten im Monatsblick', 'Jede Gewohnheit zeigt die letzten 30 Tage und deine Quote.'],
  ['settings', 'blue', 'Glas nach deinem Geschmack', 'Unter Einstellungen → Design stellst du mit Reglern ein, wie durchsichtig und verschwommen das Glas ist und wie stark der Hintergrund schimmert. Änderungen siehst du sofort.'],
  ['sparkle', 'violet', 'Glas-Optik', 'Karten, Leisten und Fenster sind jetzt aus mattem, durchscheinendem Glas über einem sanft schimmernden Farbhintergrund. Lässt sich unter Einstellungen → Design ausschalten.'],
  ['check', 'green', 'Schnellmenü für Aufgaben', 'Eine Aufgabe lange drücken (am Computer: Rechtsklick): verschieben, wichtig markieren, duplizieren oder löschen.'],
  ['calendar', 'blue', 'Kalender wischen', 'Im Kalender nach links oder rechts wischen, um Monat oder Woche zu wechseln.'],
  ['cart', 'blue', 'Einkaufs-Fortschritt', 'Ein Balken zeigt, wie viel schon im Wagen ist.'],
  ['calendar', 'blue', 'Datum mit einem Tipp', 'Beim Bearbeiten von Aufgaben und Terminen: Heute, Morgen, Wochenende oder Nächste Woche direkt antippen.'],
  ['search', 'violet', 'Zuletzt gesucht', 'Die Suche merkt sich deine letzten Suchbegriffe zum schnellen Wiederholen.'],
  ['sparkle', 'amber', 'Kleine Feier', 'Hast du alles vom Tag abgehakt, gibt es kurz Konfetti.'],
  ['check', 'green', 'Dein Tag zum Abhaken', 'Tipp oben auf Start auf den Ring „3 von 7“: Aufgaben, Essen, Wasser und Gewohnheiten von heute an einem Ort abhaken.'],
  ['sparkle', 'blue', 'Wischen zum Schließen', 'Fenster lassen sich wie bei iOS einfach nach unten wegwischen.'],
  ['repeat', 'violet', 'Rückgängig beim Abhaken', 'Aus Versehen abgehakt? In der Meldung unten auf „Rückgängig“ tippen.'],
  ['plus', 'amber', 'Zuletzt eingegeben', 'Beim Plus erscheinen deine letzten Eingaben als Vorschläge, z. B. „Gym 18 Uhr“, zum schnellen Wiederholen.'],
  ['sparkle', 'violet', 'Frischer Look', 'Schwebende Leiste unten, sanfte Seitenübergänge, ein mitlaufender Titel beim Scrollen und spürbares Feedback beim Tippen.'],
  ['mic', 'blue', 'Spracheingabe', 'Beim Plus aufs Mikrofon tippen und sprechen, z. B. „Zahnarzt Freitag 15 Uhr“.'],
  ['check', 'green', 'Tagesfortschritt & Morgen-Knopf', 'Oben auf Start siehst du, wie viel vom Tag geschafft ist. Fällige Aufgaben schiebst du mit „Morgen“ in einem Tipp.'],
  ['home', '', 'Kleine Helfer', 'Aktiven Tab nochmal antippen springt nach oben, beim Zurückgehen bleibt die Scrollposition. Am Computer öffnet Strg+K (Mac: ⌘K) die Suche.'],
  ['target', 'green', 'Lernziel pro Fach', 'Im Studium beim Fach ein Lernziel in Stunden eintragen: Die App rechnet aus, wie viel du bis zur Klausur pro Tag lernen solltest, und zeigt es im Briefing.'],
  ['utensils', 'amber', 'Protein-Lücke', 'Reicht dein Essensplan heute nicht fürs Proteinziel, schlägt die App passende Snacks vor.'],
  ['chart', 'green', 'Rückblick mit Lernzeit', 'Der Wochenrückblick zeigt jetzt auch Lernzeit und Fokus-Runden.'],
  ['grid', 'blue', 'Leiste selbst zusammenstellen', 'Unter Mehr → „Leiste anpassen“: z. B. Studium oder Finanzen statt Aktien in die untere Leiste holen. „Mehr“ ist jetzt nach Themen sortiert.'],
  ['clock', 'amber', 'Fokus-Timer fürs Studium', 'Wähle im Fokus-Timer ein Fach: Jede Fokus-Runde zählt automatisch als Lernzeit.'],
  ['wallet', 'green', 'Ausgaben mit einem Tipp', 'Was du öfter kaufst, erscheint unter dem Eingabefeld zum schnellen Wiederholen.'],
  ['grad', 'violet', 'Studium', 'Unter Mehr → Studium: deine Klausur-Arena mit einem Tipp starten, Klausuren mit Countdown, Lernzeit pro Fach und Notenschnitt.'],
  ['utensils', 'amber', '36 neue Rezepte', 'Jetzt 62 High-Protein-Gerichte, z. B. Burrito-Bowl, Protein-Pizza, Zucchini-Lasagne. Mit Filtern für vegetarisch, schnell, 40 g+ Protein und unter 450 kcal.'],
  ['wallet', 'green', 'Finanzen', 'Unter Mehr → Finanzen: Ausgaben in Sekunden erfassen („12,50 Döner“), Monatsbudget mit Betrag pro Tag und Kategorien. Geht auch direkt über das Plus mit „12 € …“.'],
  ['repeat', 'violet', 'Abos & Verträge', 'Netflix, Handy, Gym: Kosten pro Monat und Jahr, nächste Abbuchung, zählt automatisch ins Budget.'],
  ['cake', 'pink', 'Geburtstage', 'Mit Alter, Countdown, Kalender-Eintrag, Erinnerung am Vortag und einer Geschenk-Aufgabe per Tipp.'],
  ['flag', 'green', 'Jahresziele', 'Ziele wie „24 Bücher lesen“ hochzählen und sehen, ob du im Plan liegst.'],
  ['pantry', 'amber', 'Vorrat', 'Was du zu Hause hast, mit Mindestbestand und Haltbarkeit. Fehlendes landet per Tipp auf der Einkaufsliste, Eingekauftes füllt den Vorrat auf.'],
  ['sunrise', 'amber', 'Briefing erweitert', 'Zeigt jetzt auch Geburtstage, Abbuchungen und ablaufende Lebensmittel.'],
];
function whatsNew() {
  openSheet('Neu in deiner App', `<ul class="whatsnew">${WHATS_NEW.slice(0, 12).map(newsItem).join('')}</ul><details class="wn-old"><summary>Ältere Neuerungen</summary><ul class="whatsnew">${WHATS_NEW.slice(12).map(newsItem).join('')}</ul></details>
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
