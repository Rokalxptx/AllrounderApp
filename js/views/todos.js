import { state, save, uid } from '../store.js';
import { esc, today, dkey, addDays, relDay, nextDate, REPEAT_LABELS, on } from '../util.js';
import { formSheet, toast, withUndo, tip, registerSwipe } from '../ui.js';
import { refresh } from '../app.js';
import { parseNatural } from '../services/natural.js';
import { previewHtml } from '../services/capture.js';
import { icon, badge } from '../icons.js';

let filter = 'today';
let cat = '';
const PRIO = { 0: 'Keine', 1: 'Niedrig', 2: 'Mittel', 3: 'Hoch' };
const PRIO_CHIP = { 1: '', 2: 'amber', 3: 'red' };

export function categories() {
  return [...new Set(state.todos.map(t => t.category).filter(Boolean))].sort();
}

// "Zahnarzt anrufen morgen !hoch #Gesundheit" → versteht auch Wochentage, "in 3 Tagen", "jeden Montag"
export function parseQuick(text) {
  const p = parseNatural(text);
  return { title: p.title, due: p.date, priority: p.priority, category: p.category, repeat: p.repeat };
}

export function snoozeTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  const prev = t.due;
  t.due = dkey(addDays(new Date(), 1));
  save(); refresh();
  toast(`„${t.title.length > 28 ? t.title.slice(0, 27) + '…' : t.title}“ auf morgen verschoben`, { action: 'Rückgängig', onAction: () => { t.due = prev; save(); refresh(); } });
}

export function toggleTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
  if (t.done && t.repeat && t.repeat !== 'none') {
    const next = nextDate(t.due || today(), t.repeat);
    state.todos.push({ ...t, id: uid(), done: false, doneAt: null, due: next, subtasks: (t.subtasks || []).map(s => ({ ...s, id: uid(), done: false })), createdAt: Date.now() });
    toast(`Nächste Wiederholung: ${relDay(next)}`);
  } else if (t.done) {
    const k = today();
    const left = state.todos.filter(x => !x.done && (!x.due || x.due <= k)).length;
    if (!left) toast('Alles erledigt für heute. Stark!');
    else toast(`Erledigt: ${t.title.length > 30 ? t.title.slice(0, 29) + '…' : t.title}`, { action: 'Rückgängig', onAction: () => { t.done = false; t.doneAt = null; save(); refresh(); } });
  }
  save();
}

function visible() {
  const k = today();
  let list = state.todos;
  if (cat) list = list.filter(t => t.category === cat);
  switch (filter) {
    case 'today': return list.filter(t => !t.done && (!t.due || t.due <= k));
    case 'upcoming': return list.filter(t => !t.done && t.due && t.due > k);
    case 'all': return list.filter(t => !t.done);
    case 'done': return list.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  }
  return list;
}

export function render(el) {
  const k = today();
  let items = visible();
  if (filter !== 'done') items = items.sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.due || '9').localeCompare(b.due || '9') || a.createdAt - b.createdAt);
  const cats = categories();
  // Gruppieren nach Fälligkeit
  const groups = {};
  for (const t of items) {
    const g = filter === 'done' ? 'Erledigt' : !t.due ? 'Ohne Datum' : t.due < k ? 'Überfällig' : relDay(t.due);
    (groups[g] ||= []).push(t);
  }
  const order = ['Überfällig', 'Heute'];
  const gk = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 9) - (order.indexOf(b) + 1 || 9));

  el.innerHTML = `
    <div class="page-head"><div><h1>Aufgaben</h1><p class="sub">${state.todos.filter(t => !t.done).length} offen</p></div>
      <button class="btn" data-new>${icon('plus', 17)} Neu</button></div>
    ${tip('todos', 'Schnell eingeben: <b>„morgen“</b>, <b>„Freitag“</b>, <b>„in 3 Tagen“</b> oder <b>„24.12.“</b> setzt das Datum, <b>„jeden Montag“</b> wiederholt, <b>!!</b> die Priorität, <b>#Kategorie</b> die Kategorie. Auf dem iPhone: nach rechts wischen = erledigt, nach links = löschen.')}
    <form class="quick-add" data-quick><input id="todo-quick" type="text" placeholder="Schnell hinzufügen … z. B. „Steuer machen morgen !! #Finanzen“" autocomplete="off"><button class="btn" aria-label="Hinzufügen">${icon('plus', 18)}</button></form>
    <div class="nl-preview inline" id="todo-prev"></div>
    <div class="chips">${[['today', 'Heute'], ['upcoming', 'Geplant'], ['all', 'Alle offenen'], ['done', 'Erledigt']].map(([k2, l]) => `<button class="chip ${filter === k2 ? 'on' : ''}" data-filter="${k2}">${l}</button>`).join('')}</div>
    ${cats.length ? `<div class="chips"><button class="chip ${!cat ? 'on' : ''}" data-cat="">Alle Kategorien</button>${cats.map(c => `<button class="chip ${cat === c ? 'on' : ''}" data-cat="${esc(c)}">#${esc(c)}</button>`).join('')}</div>` : ''}
    <section class="card">
      ${items.length ? gk.map(g => `<div class="group-label" style="${g === 'Überfällig' ? 'color:var(--bad)' : ''}">${esc(g)}</div>
        <ul class="list">${groups[g].map(itemHtml).join('')}</ul>`).join('')
        : filter === 'done' ? '<div class="empty">Noch nichts erledigt.</div>' : `<div class="empty empty-cta">${filter === 'today' ? 'Für heute ist nichts offen.' : 'Keine Aufgaben hier.'}<button class="btn ghost sm" data-new>${icon('plus', 15)} Aufgabe anlegen</button></div>`}
    </section>
    ${filter === 'done' && items.length ? '<div class="row" style="margin-top:12px"><button class="btn danger sm" data-clear>Erledigte löschen</button></div>' : ''}`;
  bind(el);
}

function itemHtml(t) {
  const subs = t.subtasks || [];
  const sd = subs.filter(s => s.done).length;
  return `<li class="${t.done ? 'done' : ''}" style="align-items:flex-start" data-swipe="todo:${t.id}">
    <input type="checkbox" class="check" data-toggle="${t.id}" ${t.done ? 'checked' : ''} style="margin-top:2px">
    <div class="grow" data-edit="${t.id}" style="cursor:pointer">
      <div class="title">${esc(t.title)}</div>
      <div class="meta row" style="gap:6px;margin-top:2px">
        ${t.due ? `<span class="meta-ico">${icon('calendar', 13)} ${esc(relDay(t.due))}</span>` : ''}
        ${t.repeat && t.repeat !== 'none' ? `<span class="meta-ico">${icon('repeat', 13)} ${REPEAT_LABELS[t.repeat]}</span>` : ''}
        ${subs.length ? `<span class="meta-ico">${icon('check', 13)} ${sd}/${subs.length}</span>` : ''}
        ${t.category ? `<span class="meta-ico">${icon('tag', 13)} ${esc(t.category)}</span>` : ''}
      </div>
      ${subs.length && !t.done ? `<ul class="list" style="margin-top:4px">${subs.map(s => `<li style="padding:5px 0;border:0" class="${s.done ? 'done' : ''}"><input type="checkbox" class="check" style="width:18px;height:18px" data-sub="${t.id}:${s.id}" ${s.done ? 'checked' : ''}><span class="title small">${esc(s.title)}</span></li>`).join('')}</ul>` : ''}
    </div>
    ${t.priority ? `<span class="chip ${PRIO_CHIP[t.priority]}">${PRIO[t.priority]}</span>` : ''}
    ${!t.done && t.due && t.due <= today() ? `<button class="snooze" data-later="${t.id}" aria-label="Auf morgen verschieben">Morgen</button>` : ''}
  </li>`;
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'input', '#todo-quick', (e, t) => { const pv = el.querySelector('#todo-prev'); if (pv) pv.innerHTML = t.value.trim() ? previewHtml(t.value, 'todo') : ''; });
  on(el, 'submit', '[data-quick]', e => {
    e.preventDefault();
    const input = el.querySelector('#todo-quick');
    if (!input.value.trim()) return;
    const p = parseQuick(input.value);
    if (!p.title) return;
    if (!p.due && filter === 'today') p.due = null;
    state.todos.push({ id: uid(), done: false, subtasks: [], createdAt: Date.now(), ...p });
    input.value = '';
    save(); refresh();
    el.querySelector('#todo-quick')?.focus();
  });
  on(el, 'click', '[data-filter]', (e, t) => { filter = t.dataset.filter; refresh(); });
  on(el, 'click', '[data-cat]', (e, t) => { cat = t.dataset.cat; refresh(); });
  on(el, 'change', '[data-toggle]', (e, t) => { toggleTodo(t.dataset.toggle); setTimeout(refresh, 200); });
  on(el, 'change', '[data-sub]', (e, t) => {
    const [tid, sid] = t.dataset.sub.split(':');
    const s = state.todos.find(x => x.id === tid)?.subtasks.find(x => x.id === sid);
    if (s) { s.done = !s.done; save(); refresh(); }
  });
  on(el, 'click', '[data-later]', (e, t) => { e.stopPropagation(); snoozeTodo(t.dataset.later); });
  on(el, 'click', '[data-edit]', (e, t) => editTodo(state.todos.find(x => x.id === t.dataset.edit)));
  on(el, 'click', '[data-new]', () => editTodo(null));
  on(el, 'click', '[data-clear]', () => { withUndo('Erledigte gelöscht', () => { state.todos = state.todos.filter(t => !t.done); }); refresh(); });
}

export function editTodo(todo, preset = {}) {
  const isNew = !todo;
  const t = todo || { title: '', due: '', priority: 0, category: '', repeat: 'none', subtasks: [], note: '', ...preset };
  const subsText = (t.subtasks || []).map(s => (s.done ? '[x] ' : '') + s.title).join('\n');
  formSheet(isNew ? 'Neue Aufgabe' : 'Aufgabe bearbeiten', [
    { name: 'title', label: 'Titel', value: t.title, autofocus: true, required: true },
    { type: 'row', fields: [
      { name: 'due', label: 'Fällig am', type: 'date', value: t.due || '' },
      { name: 'priority', label: 'Priorität', type: 'select', value: t.priority || 0, options: PRIO },
    ] },
    { type: 'row', fields: [
      { name: 'category', label: 'Kategorie', value: t.category || '', placeholder: 'z. B. Haushalt' },
      { name: 'repeat', label: 'Wiederholen', type: 'select', value: t.repeat || 'none', options: REPEAT_LABELS },
    ] },
    { name: 'subtasks', label: 'Unteraufgaben (eine pro Zeile)', type: 'textarea', value: subsText, placeholder: 'Unterlagen sammeln\nFormular ausfüllen' },
    { name: 'note', label: 'Notiz', type: 'textarea', value: t.note || '' },
  ], data => {
    if (!data.title) return false;
    const old = t.subtasks || [];
    data.subtasks = data.subtasks.split('\n').map(x => x.trim()).filter(Boolean).map(line => {
      const done = /^\[x\]\s*/i.test(line); const title = line.replace(/^\[x\]\s*/i, '');
      const prev = old.find(s => s.title === title);
      return { id: prev?.id || uid(), title, done };
    });
    data.priority = Number(data.priority) || 0;
    data.due = data.due || null;
    if (data.repeat !== 'none' && !data.due) data.due = today();
    if (isNew) state.todos.push({ id: uid(), done: false, createdAt: Date.now(), ...data });
    else Object.assign(todo, data);
    save(); refresh();
  }, { onDelete: isNew ? null : () => { state.todos = state.todos.filter(x => x.id !== todo.id); refresh(); } });
  // Schnellwahl fürs Datum
  const di = document.querySelector('.sheet input[name=due]');
  if (di) {
    const nextMon = (() => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return dkey(d); })();
    const opts = [['Heute', today()], ['Morgen', dkey(addDays(new Date(), 1))], ['Nächste Woche', nextMon], ['Kein Datum', '']];
    const box = document.createElement('div');
    box.className = 'chips'; box.style.margin = '-4px 0 10px';
    box.innerHTML = opts.map(([l, v]) => `<button type="button" class="chip" data-d="${v}">${l}</button>`).join('');
    box.addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) di.value = b.dataset.d; });
    di.closest('.row').after(box);
  }
}

registerSwipe('todo', {
  right: id => { toggleTodo(id); refresh(); },
  left: id => { withUndo('Aufgabe gelöscht', () => { state.todos = state.todos.filter(t => t.id !== id); }); refresh(); },
});
