import { state } from '../store.js';
import { badge } from '../icons.js';
import { esc, daysUntil } from '../util.js';
import { monthSummary, eur } from '../services/money.js';
import { upcoming } from '../services/birthdays.js';
import { low } from '../services/pantry.js';
import { upcomingExams } from '../services/study.js';

export function render(el) {
  const important = state.mail.messages.filter(m => m.score >= 2 && m.unread).length;
  const ms = monthSummary();
  const nx = upcomingExams()[0];
  const openGoals = state.goals.filter(g => !g.done && g.year === new Date().getFullYear()).length;
  const nb = upcoming(60)[0];
  const lowN = state.pantry.filter(low).length;
  const tiles = [
    ['#/fitness', 'dumbbell', 'amber', 'Fitness', 'Training, Gewicht, Maße'],
    ['#/news', 'news', 'blue', 'Nachrichten', 'Deutschland, Welt, Sport'],
    ['#/study', 'grad', 'violet', 'Studium', nx ? `${esc(nx.name)} ${daysUntil(nx.examDate) === 0 ? 'heute' : `in ${daysUntil(nx.examDate)} T.`}` : 'Klausur-Arena & Noten'],
    ['#/money', 'wallet', 'green', 'Finanzen', ms.budget ? `${eur(ms.total, 0)} von ${eur(ms.budget, 0)}` : 'Ausgaben & Abos'],
    ['#/goals', 'flag', 'green', 'Ziele', openGoals ? `${openGoals} offen` : 'Jahresziele'],
    ['#/birthdays', 'cake', 'pink', 'Geburtstage', nb ? `${esc(nb.b.name)} ${daysUntil(nb.date) === 0 ? 'heute' : `in ${daysUntil(nb.date)} T.`}` : 'Nie vergessen'],
    ['#/pantry', 'pantry', 'amber', 'Vorrat', lowN ? `${lowN} nachkaufen` : 'Was du zu Hause hast'],
    ['#/mail', 'mail', 'violet', 'E-Mails', important ? `${important} wichtige neu` : 'Wichtige Mails'],
    ['#/notes', 'note', 'amber', 'Notizen', `${state.notes.length} Notizen`],
    ['#/habits', 'target', 'pink', 'Gewohnheiten', 'Wasser & Routinen'],
    ['#/focus', 'clock', 'amber', 'Fokus-Timer', 'Konzentriert arbeiten'],
    ['#/review', 'chart', 'green', 'Rückblick', 'Deine Woche in Zahlen'],
    ['#/search', 'search', 'blue', 'Suche', 'Alles durchsuchen'],
    ['#/settings', 'settings', 'gray', 'Einstellungen', 'Design, Backup, Wetter'],
  ];
  el.innerHTML = `<div class="page-head"><div><h1>Mehr</h1></div></div>
    <div class="tiles">${tiles.map(([href, ico, tone, t, s]) => `<a class="tile" href="${href}">${badge(ico, tone).replace('class="ib', 'class="ib lg')}<b>${t}</b><span class="muted">${s}</span></a>`).join('')}</div>`;
}
