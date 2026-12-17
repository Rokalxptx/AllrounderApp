import { state, save, uid } from '../store.js';
import { esc, today, dkey, parseKey, addDays, startOfWeek, occursOn, DOW, MONTHS, REPEAT_LABELS, fmtDate, relDay, on } from '../util.js';
import { formSheet } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { editTodo, toggleTodo } from './todos.js';

let sel = today();
let mode = 'month';
let cursor = new Date();

const COLORS = { '': 'Standard', '#ef4444': 'Rot', '#f59e0b': 'Orange', '#10b981': 'Grün', '#0ea5e9': 'Blau', '#8b5cf6': 'Lila', '#ec4899': 'Pink' };

const eventsOn = k => state.events.filter(e => occursOn(e, k)).sort((a, b) => (a.allDay ? '00' : a.time || '99').localeCompare(b.allDay ? '00' : b.time || '99'));
const todosOn = k => state.todos.filter(t => t.due === k);

export function render(el) {
  const head = `<div class="page-head"><div><h1>Kalender</h1></div>
    <div class="row"><div class="seg">${[['month', 'Monat'], ['week', 'Woche']].map(([k, l]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <button class="btn" data-add>${icon('plus', 17)} Termin</button></div></div>`;
  el.innerHTML = head + (mode === 'month' ? monthView() : weekView());
  bind(el);
}

function monthView() {
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const first = startOfWeek(new Date(y, m, 1));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(first, i), k = dkey(d);
    if (i === 35 && d.getMonth() !== m) break;
    const evs = eventsOn(k), tds = todosOn(k).filter(t => !t.done);
    cells.push(`<button class="cal-day ${d.getMonth() !== m ? 'out' : ''} ${k === today() ? 'today' : ''} ${k === sel ? 'sel' : ''}" data-day="${k}">
      <span class="n">${d.getDate()}</span>
      <span class="dots">${evs.slice(0, 3).map(e => `<i class="dot" style="background:${esc(e.color || 'var(--accent)')}"></i>`).join('')}${tds.length ? '<i class="dot" style="background:var(--muted)"></i>' : ''}</span>
      ${evs.slice(0, 2).map(e => `<span class="lbl">${esc(e.title)}</span>`).join('')}
    </button>`);
  }
  return `<section class="card">
      <div class="card-head"><button class="icon-btn" data-nav="-1" aria-label="Zurück">${icon('left')}</button>
        <h2>${MONTHS[m]} ${y}</h2>
        <div class="row nowrap"><button class="btn plain sm" data-today>Heute</button><button class="icon-btn" data-nav="1" aria-label="Weiter">${icon('right')}</button></div></div>
      <div class="cal-grid">${DOW.map(d => `<div class="dow">${d}</div>`).join('')}${cells.join('')}</div>
    </section>
    <section class="card" style="margin-top:14px">${dayAgenda(sel)}</section>`;
}

function weekView() {
  const start = startOfWeek(cursor);
  const days = [...Array(7)].map((_, i) => dkey(addDays(start, i)));
  return `<section class="card" style="margin-bottom:14px">
      <div class="card-head"><button class="icon-btn" data-nav="-1" aria-label="Zurück">${icon('left')}</button>
      <h2>${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}</h2>
      <div class="row nowrap"><button class="btn plain sm" data-today>Heute</button><button class="icon-btn" data-nav="1" aria-label="Weiter">${icon('right')}</button></div></div></section>
    <div class="grid cols-2">${days.map(k => `<section class="card">${dayAgenda(k, true)}</section>`).join('')}</div>`;
}

function dayAgenda(k, compact = false) {
  const evs = eventsOn(k), tds = todosOn(k);
  const title = compact ? `${fmtDate(k, { weekday: 'long', day: 'numeric', month: 'short' })}` : `${relDay(k)}${relDay(k) !== fmtDate(k) ? ' · ' + fmtDate(k) : ''}`;
  return `<div class="card-head"><h2 style="${k === today() ? 'color:var(--accent)' : ''}">${esc(title)}</h2><button class="icon-btn" data-add="${k}" aria-label="Termin hinzufügen">${icon('plus', 18)}</button></div>
    ${!evs.length && !tds.length ? '<div class="empty">Nichts geplant</div>' : ''}
    <ul class="list">
      ${evs.map(e => `<li data-ev="${e.id}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')}"></span>
        <div class="grow"><div class="title">${esc(e.title)}</div>
        <div class="meta">${e.allDay ? 'Ganztägig' : esc(e.time || '') + (e.endTime ? '–' + esc(e.endTime) : '') + ' Uhr'}${e.repeat && e.repeat !== 'none' ? ' · ' + REPEAT_LABELS[e.repeat] : ''}${e.remind !== '' && e.remind != null && !e.allDay ? ' · Erinnerung' : ''}</div></div></li>`).join('')}
      ${tds.map(t => `<li class="${t.done ? 'done' : ''}"><input type="checkbox" class="check" data-todo="${t.id}" ${t.done ? 'checked' : ''}>
        <div class="grow" data-edittodo="${t.id}" style="cursor:pointer"><div class="title">${esc(t.title)}</div><div class="meta">Aufgabe</div></div></li>`).join('')}
    </ul>`;
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-mode]', (e, t) => { mode = t.dataset.mode; refresh(); });
  on(el, 'click', '[data-nav]', (e, t) => {
    const n = Number(t.dataset.nav);
    if (mode === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1);
    else cursor = addDays(cursor, 7 * n);
    refresh();
  });
  on(el, 'click', '[data-today]', () => { cursor = new Date(); sel = today(); refresh(); });
  on(el, 'click', '[data-day]', (e, t) => { sel = t.dataset.day; refresh(); });
  on(el, 'click', '[data-add]', (e, t) => editEvent(null, t.dataset.add || sel));
  on(el, 'click', '[data-ev]', (e, t) => editEvent(state.events.find(x => x.id === t.dataset.ev)));
  on(el, 'change', '[data-todo]', (e, t) => { toggleTodo(t.dataset.todo); refresh(); });
  on(el, 'click', '[data-edittodo]', (e, t) => editTodo(state.todos.find(x => x.id === t.dataset.edittodo)));
}

export function editEvent(ev, date = today(), preset = {}) {
  const isNew = !ev;
  const e = ev || { title: '', date, time: '', endTime: '', allDay: false, repeat: 'none', remind: '15', color: '', note: '', ...preset };
  formSheet(isNew ? 'Neuer Termin' : 'Termin bearbeiten', [
    { name: 'title', label: 'Titel', value: e.title, placeholder: 'z. B. Zahnarzt', autofocus: true, required: true },
    { name: 'date', label: 'Datum', type: 'date', value: e.date, required: true },
    { name: 'allDay', label: 'Ganztägig', type: 'checkbox', value: e.allDay },
    { type: 'row', fields: [
      { name: 'time', label: 'Beginn', type: 'time', value: e.time },
      { name: 'endTime', label: 'Ende', type: 'time', value: e.endTime },
    ] },
    { type: 'row', fields: [
      { name: 'repeat', label: 'Wiederholen', type: 'select', value: e.repeat || 'none', options: REPEAT_LABELS },
      { name: 'remind', label: 'Erinnerung', type: 'select', value: e.remind ?? '', options: { '': 'Keine', '0': 'Zum Beginn', '5': '5 Min. vorher', '15': '15 Min. vorher', '30': '30 Min. vorher', '60': '1 Std. vorher' } },
    ] },
    { name: 'color', label: 'Farbe', type: 'select', value: e.color || '', options: COLORS },
    { name: 'note', label: 'Notiz', type: 'textarea', value: e.note },
  ], data => {
    if (!data.title) return false;
    if (isNew) state.events.push({ id: uid(), ...data });
    else Object.assign(ev, data);
    save(); refresh();
  }, { onDelete: isNew ? null : () => { state.events = state.events.filter(x => x !== ev); save(); refresh(); } });
}
