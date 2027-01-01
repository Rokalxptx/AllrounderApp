import { levelOf, titleOf } from '../services/quizlevel.js';
import { dailyOpen } from './games.js';
import { state } from '../store.js';
import { badge, icon } from '../icons.js';
import { esc, daysUntil, today } from '../util.js';
import { monthSummary, eur } from '../services/money.js';
import { upcoming } from '../services/birthdays.js';
import { low } from '../services/pantry.js';
import { upcomingExams } from '../services/study.js';
import { tabList, setTabs, MAX_TABS, routeInfo, refresh } from '../app.js';
import { editTabs } from './settings.js';
import { longPress, actionMenu, toast } from '../ui.js';

// Alle Bereiche, in Gruppen. Was schon unten in der Leiste steht, wird hier ausgeblendet.
export function render(el) {
  const important = state.mail.messages.filter(m => m.score >= 2 && m.unread).length;
  const ms = monthSummary();
  const nx = upcomingExams()[0];
  const openGoals = state.goals.filter(g => !g.done && g.year === new Date().getFullYear()).length;
  const nb = upcoming(60)[0];
  const lowN = state.pantry.filter(low).length;
  const openTodos = state.todos.filter(t => !t.done).length;
  const shopOpen = state.shopping.filter(i => !i.done).length;
  const inDays = d => { const n = daysUntil(d); return n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} T.`; };
  const T = {
    calendar: ['calendar', 'red', 'Kalender', 'Termine & Feiertage'],
    todos: ['check', 'green', 'Aufgaben', openTodos ? `${openTodos} offen` : 'Alles erledigt'],
    shopping: ['cart', 'blue', 'Einkauf', shopOpen ? `${shopOpen} offen` : 'Liste ist leer'],
    pantry: ['pantry', 'orange', 'Vorrat', lowN ? `${lowN} nachkaufen` : 'Was du zu Hause hast'],
    notes: ['note', 'amber', 'Notizen', `${state.notes.length} Notizen`],
    birthdays: ['cake', 'pink', 'Geburtstage', nb ? `${esc(nb.b.name)} ${inDays(nb.date)}` : 'Nie vergessen'],
    mail: ['mail', 'blue', 'E-Mails', important ? `${important} wichtige neu` : 'Wichtige Mails'],
    meals: ['utensils', 'orange', 'Essen', 'Plan & 62 Rezepte'],
    fitness: ['dumbbell', 'indigo', 'Fitness', 'Training, Gewicht, Maße'],
    habits: ['habit', 'teal', 'Gewohnheiten', 'Wasser & Routinen'],
    money: ['wallet', 'green', 'Finanzen', ms.budget ? `${eur(ms.total, 0)} von ${eur(ms.budget, 0)}` : 'Ausgaben & Abos'],
    stocks: ['trend', 'teal', 'Aktien', 'Watchlist & Briefing'],
    study: ['grad', 'indigo', 'Studium', nx ? `${esc(nx.name)} ${inDays(nx.examDate)}` : 'Klausur-Arena & Noten'],
    goals: ['goal', 'green', 'Ziele', openGoals ? `${openGoals} offen` : 'Jahresziele'],
    focus: ['timer', 'red', 'Fokus-Timer', (state.focus?.sessions?.[today()] || 0) ? `${state.focus.sessions[today()]} Runden heute` : 'Konzentriert arbeiten'],
    review: ['chart', 'blue', 'Rückblick', 'Deine Woche in Zahlen'],
    media: ['tv', 'pink', 'Anime & Serien', (() => { const n = Object.keys(state.media?.seen || {}).length; return n ? `${n} bewertet · Tipps für dich` : 'Empfehlungen für dich'; })()],
    flags: ['globe', 'blue', 'Flaggen-Quiz', (() => { const n = Object.keys(state.flags?.st || {}).length, x = state.flags?.xp; return x ? `Level ${levelOf(x).level} · ${titleOf('flags', levelOf(x).level)}` : n ? `${n} Flaggen geübt` : '197 Länder, 6 Spielmodi'; })()],
    quiz: ['quiz', 'orange', 'Allgemeinwissen', (() => { const n = Object.keys(state.quiz?.seen || {}).length, x = state.quiz?.xp, d = state.quiz?.daily?.date === today(); return x ? `Level ${levelOf(x).level} · ${titleOf('quiz', levelOf(x).level)}${d ? '' : ' · Tagesquiz offen'}` : n ? `${n} Fragen beantwortet` : '394 Fragen + 62 Schätzfragen'; })()],
    games: ['gamepad', 'violet', 'Spiele', (() => { const g = state.games, x = g?.xp, open = dailyOpen(); return x ? `Level ${levelOf(x).level} · ${open ? `${open} Tagesrätsel offen` : 'Heute alles gelöst'}` : 'Wortjagd, Zielzahl, Denksport & mehr'; })()],
    journal: ['journal', 'amber', 'Tagebuch', (() => { const e = state.journal?.e || {}, n = Object.keys(e).length; return e[today()] ? 'Heute eingetragen' : n ? `${n} Einträge · heute noch offen` : 'Stimmung & ein paar Zeilen'; })()],
    news: ['news', 'red', 'News', 'Deutschland, Welt, Sport'],
    '': ['home', 'blue', 'Start', 'Deine Übersicht'],
    search: ['search', 'gray', 'Suche', 'Alles durchsuchen'],
    settings: ['settings', 'gray', 'Einstellungen', 'Design, Leiste, Backup'],
  };
  const GROUPS = [
    ['Alltag', ['', 'calendar', 'todos', 'shopping', 'pantry', 'notes', 'birthdays', 'mail']],
    ['Essen & Gesundheit', ['meals', 'fitness', 'habits', 'journal']],
    ['Lernen & Ziele', ['study', 'goals', 'focus', 'review']],
    ['Geld', ['money', 'stocks']],
    ['Freizeit', ['games', 'media', 'flags', 'quiz']],
    ['Info & Einstellungen', ['news', 'search', 'settings']],
  ];
  const art = document.documentElement.dataset.art !== 'off';
  const inBar = new Set(tabList());
  const tile = k => { const [ico, tone, t, s] = T[k]; return `<a class="tile" href="#/${k}">${art ? `<img class="world" src="img/worlds/${k || 'home'}.svg" alt="" width="68" height="68">` : badge(ico, tone).replace('class="ib', 'class="ib lg')}<b>${t}</b><span class="muted">${s}</span></a>`; };
  el.innerHTML = `<div class="page-head"><div><h1>Mehr</h1><p class="sub">Alle Bereiche deiner App</p></div><button class="btn ghost sm" data-edit-tabs>${icon('grid', 15)} Leiste anpassen</button></div>
    ${GROUPS.map(([g, keys]) => { const ks = keys.filter(k => !inBar.has(k)); return ks.length ? `<div class="group-label more-group">${g}</div><div class="tiles">${ks.map(tile).join('')}</div>` : ''; }).join('')}`;
  if (!el.dataset.bound) {
    el.dataset.bound = '1'; el.addEventListener('click', e => { if (e.target.closest('[data-edit-tabs]')) editTabs(); });
    // Langes Drücken auf eine Kachel: direkt in die Leiste unten
    longPress(el, '.tile', a => {
      const k = (a.getAttribute('href') || '').replace(/^#\/?/, ''), t = tabList(), lbl = a.querySelector('b')?.textContent || k;
      actionMenu(lbl, [['add', icon('plus', 18), t.length >= MAX_TABS ? `Zur Leiste (ersetzt „${routeInfo(t[t.length - 1]).label}“)` : 'Zur Leiste unten hinzufügen'], ['edit', icon('grid', 18), 'Leiste anpassen']], act => {
        if (act === 'edit') return editTabs();
        const before = [...t];
        if (t.length >= MAX_TABS) t.pop();
        t.push(k); setTabs(t); refresh();
        toast(`„${lbl}“ ist jetzt unten in der Leiste`, { action: 'Rückgängig', onAction: () => { setTabs(before); refresh(); } });
      });
    });
  }
}
