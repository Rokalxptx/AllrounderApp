// Erinnerungen für Termine und Aufgaben (solange die App geöffnet ist)
import { state } from '../store.js';
import { today, parseKey, occurrenceStart } from '../util.js';
import { toast } from '../ui.js';
import { bdaysOn, turning } from './birthdays.js';
import { dkey, addDays } from '../util.js';

// Schon Gemeldetes merken, auch über einen Neustart der App hinweg (nur die letzten Einträge)
const FK = 'hub.fired';
const fired = new Set((() => { try { return JSON.parse(localStorage.getItem(FK)) || []; } catch { return []; } })());
const mark = id => { fired.add(id); try { localStorage.setItem(FK, JSON.stringify([...fired].slice(-60))); } catch { /* */ } };

export function notify(title, body) {
  if (state.settings.notifications && 'Notification' in window && Notification.permission === 'granted') {
    try {
      navigator.serviceWorker?.ready.then(reg => reg.showNotification(title, { body, icon: 'icons/icon-192.png' }))
        .catch(() => new Notification(title, { body }));
      return;
    } catch { /* weiter zum Toast */ }
  }
  toast(`${title}${body ? ' · ' + body : ''}`);
}

function check() {
  const k = today();
  const now = new Date();
  // heute und morgen: ein Termin um 0:10 Uhr meldet sich schon vor Mitternacht
  for (const day of [k, dkey(addDays(now, 1))]) for (const ev of state.events) {
    if (ev.allDay || !ev.time || ev.remind == null || ev.remind === '' || occurrenceStart(ev, day) !== day) continue;
    const [h, m] = ev.time.split(':').map(Number);
    const at = parseKey(day); at.setHours(h, m + 1);
    const left = Math.floor((at - now) / 6e4), id = `${ev.id}@${day}@${ev.time}`;
    if (left < 0 || left > Number(ev.remind) || fired.has(id)) continue;
    mark(id);
    notify(ev.title, `${left ? `in ${left} Min. (${ev.time} Uhr)` : `jetzt (${ev.time} Uhr)`}${ev.place ? ` · ${ev.place}` : ''}`);
  }
  // Geburtstage: einmal am Tag ab 8 Uhr (heute und morgen)
  if (now.getHours() >= 8 && localStorage.getItem('hub.bdayNote') !== k) {
    const tom = dkey(addDays(now, 1));
    const t = bdaysOn(k), m = bdaysOn(tom);
    if (t.length || m.length) {
      localStorage.setItem('hub.bdayNote', k);
      for (const b of t) notify(`${b.name} hat heute Geburtstag`, turning(b) ? `wird ${turning(b)}` : 'Nicht vergessen zu gratulieren');
      for (const b of m) notify(`Morgen: Geburtstag von ${b.name}`, turning(b) ? `wird ${turning(b)}` : 'Geschenk schon besorgt?');
    }
  }
  // Wasser-Erinnerung alle 2 Std. zwischen 9 und 21 Uhr
  const w = state.water;
  if (w.remind && now.getHours() >= 9 && now.getHours() <= 21 && now.getMinutes() === 0 && now.getHours() % 2 === 1) {
    const id = `water@${k}@${now.getHours()}`;
    if (!fired.has(id) && (w.log[k] || 0) < w.goal) { mark(id); notify('Zeit für ein Glas Wasser', `${w.log[k] || 0} von ${w.goal} Gläsern`); }
  }
}

export function startReminders() {
  check();
  setInterval(check, 30_000);
}

export async function requestNotifications() {
  if (!('Notification' in window)) throw new Error('Mitteilungen werden hier nicht unterstützt. Auf dem iPhone: erst zum Home-Bildschirm hinzufügen.');
  const p = await Notification.requestPermission();
  if (p !== 'granted') throw new Error('Mitteilungen wurden nicht erlaubt');
  state.settings.notifications = true;
}
