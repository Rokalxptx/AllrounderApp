import { state } from '../store.js';
import { esc, relDay, fmtDate, nextOccurrence, on, debounce } from '../util.js';
import { allRecipes, slotOf } from '../data/recipes.js';
import { icon, badge } from '../icons.js';
import { openEvent } from './calendar.js';
import { editTodo } from './todos.js';
import { editNote } from './notes.js';
import { openRecipe } from './meals.js';
import { openDetail } from './stocks.js';
import { getUniverse } from '../services/stocks.js';
import { editBday } from './birthdays.js';
import { editGoal } from './goals.js';
import { editPantry } from './pantry.js';
import { editExpense } from './money.js';
import { bdayLabel } from '../services/birthdays.js';
import { openSection } from './settings.js';
import { eur, CATS } from '../services/money.js';

let q = '';
let uni = [];
getUniverse().then(u => { uni = u; });

// Seiten und Einstellungen direkt finden
const PAGES = [
  ['Design und Farben', 'design farbe theme dunkel hell schrift textgröße größe ecken hintergrund stil', 'set:Design', 'sparkle'],
  ['Backup und Sync', 'backup sichern export import sync synchronisieren gerät', 'set:Backup', 'download'],
  ['Wetter-Ort', 'wetter stadt ort standort', 'set:Wetter', 'cloudsun'],
  ['Mitteilungen', 'mitteilung benachrichtigung erinnerung push', 'set:Mitteilungen', 'bell'],
  ['Proteinziel und Kalorien', 'protein kalorien ziel ernährung portionen', 'set:Ernährung', 'dumbbell'],
  ['Fitness und Training', 'fitness training sport gym trainingsplan workout übung gewicht körper maße abnehmen muskel', '#/fitness', 'dumbbell'],
  ['Flaggen-Quiz', 'flaggen flagge quiz länder land spiel lernen geografie erdkunde', '#/flags', 'flag'],
  ['Allgemeinwissen-Quiz', 'quiz allgemeinwissen wissen fragen spiel geschichte geografie wissenschaft', '#/quiz', 'grad'],
  ['News', 'nachrichten news tagesschau schlagzeilen sport politik welt', '#/news', 'news'],
  ['Studium und Klausur-Arena', 'studium uni hochschule klausur klausuren prüfung arena lernen noten ects modul fach semester', '#/study', 'grad'],
  ['Finanzen und Budget', 'geld ausgaben budget finanzen kosten konto sparen euro', '#/money', 'wallet'],
  ['Abos und Verträge', 'abo abos vertrag verträge netflix spotify handy kündigen fixkosten', '#/money', 'repeat'],
  ['Geburtstage', 'geburtstag geburtstage geschenk jahrestag', '#/birthdays', 'cake'],
  ['Jahresziele', 'ziel ziele vorsatz vorsätze jahr', '#/goals', 'flag'],
  ['Vorrat', 'vorrat vorräte zuhause kühlschrank haltbar mhd ablauf', '#/pantry', 'pantry'],
  ['Wochenrückblick', 'rückblick statistik woche zahlen', '#/review', 'chart'],
  ['Jahresrückblick', 'rückblick statistik jahr zahlen', `#/review?y=${new Date().getFullYear() - (new Date().getMonth() === 0 ? 1 : 0)}`, 'sparkle'],
  ['Fokus-Timer', 'fokus timer pomodoro konzentration', '#/focus', 'clock'],
  ['Gewohnheiten und Wasser', 'gewohnheit habit wasser trinken', '#/habits', 'target'],
  ['Kalender', 'kalender termin termine monat woche', '#/calendar', 'calendar'],
  ['Aufgaben', 'aufgaben aufgabe todo to-do erledigen', '#/todos', 'check'],
  ['Einkaufsliste', 'einkauf einkaufen einkaufsliste supermarkt', '#/shopping', 'cart'],
  ['Essensplan und Rezepte', 'essen kochen rezept rezepte mahlzeit plan', '#/meals', 'utensils'],
  ['Notizen', 'notiz notizen zettel', '#/notes', 'note'],
  ['E-Mails', 'mail mails email e-mail gmail postfach', '#/mail', 'mail'],
  ['Tagebuch', 'tagebuch stimmung tag journal', '#/journal', 'journal'],
  ['Anime und Serien', 'anime serie serien film filme merkliste', '#/media', 'tv'],
  ['Spiele', 'spiele spiel tagesrätsel wortjagd zielzahl hauptstädte umrisse kopfrechnen denk-test paare memory zahlen merken', '#/games', 'gamepad'],
  ['Sudoku', 'sudoku rätsel zahlen spiel', '#/games', 'sudoku'],
  ['2048', '2048 kacheln zahlen spiel', '#/games', 'tiles'],
  ['Sicherungen', 'sicherung sicherungen wiederherstellen zurücksetzen alter stand', 'set:Backup', 'download'],
  ['Aktien und Watchlist', 'aktien börse watchlist depot kurs', '#/stocks', 'trend'],
];

function results(query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  // Alle Wörter müssen vorkommen, egal in welchem Feld und in welcher Reihenfolge
  const has = (...f) => { const all = f.filter(Boolean).join(' ').toLowerCase(); return words.every(w => all.includes(w)); };
  const st = state.stocks;
  const stockHits = [...new Set([...st.watchlist, ...uni.map(u => u.sym)])].map(sym => ({ sym, name: uni.find(u => u.sym === sym)?.name || st.quotes[sym]?.name || sym }))
    .filter(x => has(x.sym, x.name)).slice(0, 6);
  return [
    ...PAGES.filter(([l, kw]) => has(l, kw)).map(([l, , h, ic]) => ({ type: 'page', id: h, ico: [ic, 'gray'], title: l, meta: 'Öffnen' })),
    ...state.events.filter(e => has(e.title, e.note, e.place)).map(e => ({ e, d: nextOccurrence(e) || e.date })).sort((a, b) => b.d.localeCompare(a.d)).map(({ e, d }) => ({ type: 'ev', id: e.id, ico: ['calendar', ''], title: e.title, meta: `${relDay(d)}${e.repeat && e.repeat !== 'none' ? ' · Serie' : ''}${e.place ? ` · ${e.place}` : ''}` })),
    ...state.todos.filter(t => has(t.title, t.note, t.category)).map(t => ({ type: 'todo', id: t.id, ico: ['check', 'green'], title: t.title, meta: t.due ? relDay(t.due) : 'Aufgabe' })),
    ...state.shopping.filter(i => has(i.name)).map(i => ({ type: 'shop', id: i.id, ico: ['cart', 'blue'], title: i.name, meta: i.done ? 'Im Wagen' : 'Einkaufsliste' })),
    ...state.notes.filter(n => has(n.title, n.body)).map(n => ({ type: 'note', id: n.id, ico: ['note', 'amber'], title: n.title || 'Notiz', meta: (n.body || '').slice(0, 60) })),
    ...Object.entries(state.journal?.e || {}).filter(([, e]) => has(e.x, ...(e.t || []))).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 10).map(([k, e]) => ({ type: 'page', id: `#/journal?d=${k}`, ico: ['journal', 'amber'], title: `Tagebuch · ${fmtDate(k, { day: 'numeric', month: 'long', year: 'numeric' })}`, meta: (e.x || (e.t || []).join(', ')).slice(0, 70) })),
    ...state.habits.filter(h => has(h.name)).map(h => ({ type: 'page', id: '#/habits', ico: ['habit', 'teal'], title: h.name, meta: 'Gewohnheit' })),
    ...allRecipes().filter(r => has(r.name, ...r.ingredients.map(i => i.name))).map(r => ({ type: 'recipe', id: r.id, ico: [slotOf(r).icon, slotOf(r).tone], title: r.name, meta: `${r.protein} g Protein` })),
    ...stockHits.map(x => { const qq = st.quotes[x.sym]; return { type: 'stock', id: x.sym, ico: ['trend', 'green'], title: x.name, meta: `${x.sym}${qq ? ` · ${qq.pct >= 0 ? '+' : '−'}${Math.abs(qq.pct).toFixed(2).replace('.', ',')} %` : ''}${st.watchlist.includes(x.sym) ? ' · Watchlist' : ''}` }; }),
    ...state.study.subjects.filter(s => has(s.name, s.room)).map(s => ({ type: 'page', id: '#/study', ico: ['grad', 'violet'], title: s.name, meta: s.examDate ? `Klausur ${relDay(s.examDate)}` : 'Fach' })),
    ...state.birthdays.filter(b => has(b.name, b.note)).map(b => ({ type: 'bday', id: b.id, ico: ['cake', 'pink'], title: b.name, meta: `Geburtstag · ${bdayLabel(b)}` })),
    ...state.goals.filter(g => has(g.title)).map(g => ({ type: 'goal', id: g.id, ico: ['flag', 'green'], title: g.title, meta: `Ziel ${g.year}${g.done ? ' · erreicht' : ''}` })),
    ...state.pantry.filter(i => has(i.name)).map(i => ({ type: 'pantry', id: i.id, ico: ['pantry', 'amber'], title: i.name, meta: `Vorrat · ${String(i.qty ?? 0).replace('.', ',')}${i.unit ? ' ' + i.unit : ''}` })),
    ...state.money.subs.filter(x => has(x.name, x.note)).map(x => ({ type: 'page', id: '#/money', ico: ['repeat', 'violet'], title: x.name, meta: `Abo · ${eur(x.amount)}` })),
    ...state.money.expenses.filter(x => has(x.note)).slice(-10).reverse().map(x => ({ type: 'exp', id: x.id, ico: ['wallet', 'green'], title: x.note, meta: `${eur(x.amount)} · ${CATS[x.cat]?.[0] || ''} · ${relDay(x.date)}` })),
    ...state.mail.messages.filter(m => has(m.subject, m.from, m.snippet)).map(m => ({ type: 'mail', id: m.id, ico: ['mail', 'violet'], title: m.subject, meta: m.from })),
  ].slice(0, 50);
}

// Zuletzt gesucht (nur auf diesem Gerät)
const RS = 'hub.recentSearch';
function recent() { try { return JSON.parse(localStorage.getItem(RS)) || []; } catch { return []; } }
function remember(v) {
  v = v.trim(); if (v.length < 2) return;
  try { localStorage.setItem(RS, JSON.stringify([v, ...recent().filter(x => x.toLowerCase() !== v.toLowerCase())].slice(0, 6))); } catch { /* */ }
}

// Ohne Suchwort: Bereiche, die oft gesucht und nicht in der Leiste sind
const JUMP = `<div class="group-label">Schnell hin</div><div class="chips" style="flex-wrap:wrap">${['Notizen', 'Finanzen und Budget', 'Fitness und Training', 'Geburtstage', 'Vorrat', 'Tagebuch', 'Wochenrückblick', 'Backup und Sync', 'Design und Farben'].map(n => { const p = PAGES.find(x => x[0] === n); return `<button class="chip" data-hit="page:${p[2]}">${icon(p[3], 13)} ${n}</button>`; }).join('')}</div>`;

function listHtml() {
  const r = results(q);
  if (!q.trim() && recent().length) return `<div class="group-label" style="margin-top:0">Zuletzt gesucht</div><div class="chips">${recent().map((x, i) => `<button class="chip" data-rs="${i}">${icon('search', 13)} ${esc(x)}</button>`).join('')}<button class="chip" data-rs-clear>Leeren</button></div>${JUMP}`;
  if (!q.trim()) return `<div class="empty">Durchsucht Termine, Aufgaben, Einkauf, Notizen, Rezepte, Ausgaben, Aktien, Einstellungen und alles andere.${matchMedia('(hover: hover)').matches ? ' Tipp: „/“ öffnet die Suche.' : ''}</div>${JUMP}`;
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
  on(el, 'click', '[data-rs]', (e, t) => { q = recent()[Number(t.dataset.rs)] || ''; const i = el.querySelector('#search-q'); i.value = q; el.querySelector('#search-results').innerHTML = listHtml(); i.focus(); });
  on(el, 'click', '[data-rs-clear]', () => { localStorage.removeItem(RS); el.querySelector('#search-results').innerHTML = listHtml(); });
  on(el, 'keydown', '#search-q', e => { if (e.key === 'Enter' && q.trim()) { remember(q); el.querySelector('[data-hit]')?.click(); } });
  on(el, 'click', '[data-hit]', (e, t) => {
    remember(q);
    const i = t.dataset.hit.indexOf(':'); const type = t.dataset.hit.slice(0, i), id = t.dataset.hit.slice(i + 1);
    if (type === 'page') { if (id.startsWith('set:')) openSection(id.slice(4)); else location.hash = id; return; }
    if (type === 'stock') { openDetail(id); return; }
    if (type === 'ev') { const e = state.events.find(x => x.id === id); if (e) openEvent(id, nextOccurrence(e) || e.date); }
    else if (type === 'todo') editTodo(state.todos.find(x => x.id === id));
    else if (type === 'note') editNote(state.notes.find(x => x.id === id));
    else if (type === 'recipe') openRecipe(id);
    else if (type === 'shop') location.hash = '#/shopping';
    else if (type === 'mail') location.hash = '#/mail';
    else if (type === 'bday') editBday(state.birthdays.find(x => x.id === id));
    else if (type === 'goal') editGoal(state.goals.find(x => x.id === id));
    else if (type === 'pantry') editPantry(state.pantry.find(x => x.id === id));
    else if (type === 'exp') editExpense(state.money.expenses.find(x => x.id === id));
  });
}
