import { save } from '../store.js';
import { esc, on, daysUntil, pad, dkey, addDays, parseKey, today } from '../util.js';
import { formSheet, toast, tip } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { B, upcoming, turning, addBday, bdayLabel } from '../services/birthdays.js';
import { addFromText } from '../services/capture.js';

export function render(el) {
  const list = upcoming();
  const soon = list.filter(x => daysUntil(x.date) <= 30), later = list.filter(x => daysUntil(x.date) > 30);
  const row = ({ b, date }) => {
    const n = daysUntil(date), age = turning(b);
    return `<li data-bday="${b.id}" style="cursor:pointer">
      <div class="bday-d ${n === 0 ? 'today' : ''}"><b>${Number(date.slice(8))}</b><span>${esc(new Date(date + 'T12:00').toLocaleDateString('de-DE', { month: 'short' }).replace('.', ''))}</span></div>
      <div class="grow"><div class="title">${esc(b.name)}</div><div class="meta">${n === 0 ? '<b>Heute!</b>' : n === 1 ? '<b>Morgen</b>' : `in ${n} Tagen`}${age ? ` · wird ${age}` : ''}${b.note ? ` · ${esc(b.note)}` : ''}</div></div>
      ${n <= 14 ? `<button class="icon-btn" data-gifttodo="${b.id}" title="Aufgabe: Geschenk besorgen" aria-label="Geschenk-Aufgabe anlegen">${icon('gift', 18)}</button>` : ''}</li>`;
  };
  el.innerHTML = `<div class="page-head"><div><h1>Geburtstage</h1><p class="sub">${B().length ? `${B().length} gespeichert${soon.length ? ` · ${soon.length} in den nächsten 30 Tagen` : ''}` : 'Nie wieder einen vergessen'}</p></div>
      <button class="btn sm" data-bnew>${icon('plus', 15)} Neu</button></div>
    ${tip('bdays', 'Geburtstage erscheinen im Kalender, im Briefing und als Countdown auf der Startseite. Am Tag selbst und am Vortag bekommst du eine Erinnerung, wenn Mitteilungen an sind.')}
    ${list.length ? `${soon.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('cake', 'pink')}Demnächst</h2></div><ul class="list">${soon.map(row).join('')}</ul></section>` : ''}
      ${later.length ? `<section class="card"><div class="card-head"><h2>${badge('calendar')}Später im Jahr</h2></div><ul class="list">${later.map(row).join('')}</ul></section>` : ''}`
      : `<section class="card"><div class="empty empty-cta">Noch keine Geburtstage eingetragen.<button class="btn ghost sm" data-bnew>Ersten Geburtstag hinzufügen</button></div></section>`}`;
  bind(el);
}

export function editBday(b) {
  const isNew = !b;
  const val = b ? `${b.year || 2000}-${pad(b.month)}-${pad(b.day)}` : '';
  formSheet(isNew ? 'Neuer Geburtstag' : 'Geburtstag bearbeiten', [
    { name: 'name', label: 'Name', value: b?.name || '', placeholder: 'z. B. Mama', required: true, autofocus: isNew },
    { name: 'date', label: 'Geburtstag', type: 'date', value: val, required: true },
    { name: 'noyear', label: 'Geburtsjahr unbekannt', type: 'checkbox', value: b ? !b.year : false },
    { name: 'note', label: 'Notiz (z. B. Geschenkidee)', value: b?.note || '' },
  ], d => {
    if (!d.name || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) { toast('Name und Datum ausfüllen'); return false; }
    const [y, m, dd] = d.date.split('-').map(Number);
    const year = d.noyear || y > new Date().getFullYear() ? null : y;
    if (isNew) addBday({ name: d.name, day: dd, month: m, year, note: d.note });
    else { Object.assign(b, { name: d.name, day: dd, month: m, year, note: d.note }); save(); }
    refresh();
    if (isNew) toast(`Gespeichert: ${d.name}, ${bdayLabel({ day: dd, month: m, year })}`);
  }, { onDelete: isNew ? null : () => { const i = B().findIndex(x => x.id === b.id); if (i >= 0) B().splice(i, 1); save(); refresh(); } });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-bnew]', () => editBday(null));
  on(el, 'click', '[data-gifttodo]', (e, t) => {
    e.stopPropagation();
    const b = B().find(x => x.id === t.dataset.gifttodo); if (!b) return;
    const date = upcoming().find(x => x.b.id === b.id)?.date;
    const r = addFromText(`Geschenk für ${b.name} besorgen`, 'todo');
    if (r && date) { r.item.due = daysUntil(date) >= 2 ? dkey(addDays(parseKey(date), -2)) : today(); save(); }
    toast(`Aufgabe angelegt: Geschenk für ${b.name}`, { action: 'Aufgaben', onAction: () => { location.hash = '#/todos'; } });
  });
  on(el, 'click', '[data-bday]', (e, t) => { if (e.target.closest('[data-gifttodo]')) return; const b = B().find(x => x.id === t.dataset.bday); if (b) editBday(b); });
}
