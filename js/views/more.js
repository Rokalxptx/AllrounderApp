import { state } from '../store.js';

export function render(el) {
  const important = state.mail.messages.filter(m => m.score >= 2 && m.unread).length;
  const tiles = [
    ['#/stocks', '📈', 'Aktien & News', 'Watchlist, Kurse'],
    ['#/mail', '✉️', 'E-Mails', important ? `${important} wichtige neu` : 'Wichtige Mails'],
    ['#/notes', '📝', 'Notizen', `${state.notes.length} Notizen`],
    ['#/habits', '💧', 'Gewohnheiten', 'Wasser & Routinen'],
    ['#/search', '🔍', 'Suche', 'Alles durchsuchen'],
    ['#/settings', '⚙️', 'Einstellungen', 'Design, Backup, Wetter'],
  ];
  el.innerHTML = `<div class="page-head"><div><h1>Mehr</h1></div></div>
    <div class="tiles">${tiles.map(([href, ico, t, s]) => `<a class="tile" href="${href}"><span class="ico">${ico}</span><b>${t}</b><span class="muted">${s}</span></a>`).join('')}</div>`;
}
