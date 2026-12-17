import { state } from '../store.js';
import { badge } from '../icons.js';

export function render(el) {
  const important = state.mail.messages.filter(m => m.score >= 2 && m.unread).length;
  const tiles = [
    ['#/fitness', 'dumbbell', 'amber', 'Fitness', 'Training, Gewicht, Maße'],
    ['#/news', 'news', 'blue', 'Nachrichten', 'Deutschland, Welt, Sport'],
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
