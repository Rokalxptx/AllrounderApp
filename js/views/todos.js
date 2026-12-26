import { state, save, uid } from '../store.js';
import { esc, today, dkey, parseKey, addDays, relDay, nextDate, REPEAT_LABELS, on } from '../util.js';
import { formSheet, openSheet, toast, withUndo, tip, registerSwipe } from '../ui.js';
import { refresh } from '../app.js';
import { parseNatural } from '../services/natural.js';
import { previewHtml } from '../services/capture.js';
import { icon, badge } from '../icons.js';

let filter = 'today';
let cat = '';
const PRIO = { 0: 'Keine', 1: 'Niedrig', 2: 'Mittel', 3: 'Hoch' };

export function categories() {
  return [...new Set(state.todos.map(t => t.category).filter(Boolean))].sort();
}

// "Zahnarzt anrufen morgen !hoch #Gesundheit" → versteht auch Wochentage, "in 3 Tagen", "jeden Montag"
export function parseQuick(text) {
  const p = parseNatural(text);
  return { title: p.title, due: p.date, priority: p.priority, category: p.category, repeat: p.repeat };
}

// Lange drücken (oder Rechtsklick): Schnellmenü
const ymdIn = n => dkey(addDays(new Date(), n));
export function todoMenu(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  navigator.vibrate?.(10);
  const dow = new Date().getDay();
  const sat = dow === 6 ? 7 : (6 - dow + 7) % 7 || 7, mon = dow === 0 ? 1 : 8 - dow;
  const acts = [
    ['today', 'calendar', 'Heute'], ['tomorrow', 'sunrise', 'Morgen'], ['weekend', 'sun', 'Am Wochenende'], ['week', 'right', 'Nächste Woche'],
    ['prio', 'flag', t.priority === 3 ? 'Priorität entfernen' : 'Wichtig markieren'], ['dup', 'repeat', 'Duplizieren'], ['edit', 'note', 'Bearbeiten'], ['del', 'trash', 'Löschen'],
  ];
  const { el, close } = openSheet(t.title.length > 40 ? t.title.slice(0, 39) + '…' : t.title, `<div class="menu-list">${acts.map(([k, ic, l]) => `<button type="button" data-act="${k}" class="${k === 'del' ? 'danger' : ''}">${icon(ic, 18)}<span>${l}</span></button>`).join('')}</div>`);
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act; close();
    const prev = { due: t.due, priority: t.priority, base: t.base };
    const undo = msg => toast(msg, { action: 'Rückgängig', onAction: () => { Object.assign(t, prev); save(); refresh(); } });
    if (a === 'today') { moveTodo(t, today()); undo('Auf heute gelegt'); }
    else if (a === 'tomorrow') { moveTodo(t, ymdIn(1)); undo('Auf morgen verschoben'); }
    else if (a === 'weekend') { moveTodo(t, ymdIn(sat)); undo('Aufs Wochenende verschoben'); }
    else if (a === 'week') { moveTodo(t, ymdIn(mon)); undo('Auf nächste Woche verschoben'); }
    else if (a === 'prio') { t.priority = t.priority === 3 ? 0 : 3; undo(t.priority === 3 ? 'Als wichtig markiert' : 'Priorität entfernt'); }
    else if (a === 'dup') { const { rid, nextId, ...copy } = t; state.todos.push({ ...copy, id: uid(), done: false, doneAt: null, createdAt: Date.now(), subtasks: (t.subtasks || []).map(x => ({ ...x, id: uid(), done: false })) }); toast('Dupliziert'); }
    else if (a === 'edit') { editTodo(t); return; }
    else if (a === 'del') { withUndo('Aufgabe gelöscht', () => { state.todos = state.todos.filter(x => x.id !== id); }); refresh(); return; }
    save(); refresh();
  });
}

export function snoozeTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  const prev = { due: t.due, base: t.base };
  moveTodo(t, dkey(addDays(new Date(), 1)));
  save(); refresh();
  toast(`„${t.title.length > 28 ? t.title.slice(0, 27) + '…' : t.title}“ auf morgen verschoben`, { action: 'Rückgängig', onAction: () => { Object.assign(t, prev); save(); refresh(); } });
}

// Verschieben merkt sich den eigentlichen Termin: „jeden Montag“ bleibt Montag, auch wenn man einmal auf Dienstag schiebt
function moveTodo(t, due) {
  if (t.repeat && t.repeat !== 'none' && t.due) t.base ||= t.due;
  t.due = due;
}
// Nächste Fälligkeit nach heute (Überfälliges holt nicht jeden verpassten Tag einzeln nach)
function nextDue(t) {
  const k = today(), from = t.base || t.due || k, day = t.dom || parseKey(from).getDate();
  let next = from;
  do next = nextDate(next, t.repeat, day); while (next <= k || next <= (t.due || k));
  return { next, day };
}

export function toggleTodo(id) {
  const t = state.todos.find(x => x.id === id);
  if (!t) return;
  t.done = !t.done;
  t.doneAt = t.done ? Date.now() : null;
  const undo = { action: 'Rückgängig', onAction: () => { if (state.todos.find(x => x.id === id)?.done) toggleTodo(id); refresh(); } };
  if (t.repeat && t.repeat !== 'none') {
    if (t.done) {
      // Feste Kennung je Termin: Haken weg und wieder dran (oder auf zwei Geräten) legt nichts doppelt an
      const { next, day } = nextDue(t), root = t.rid || t.id;
      t.nextId = `${root}~${next}`;
      if (!state.todos.some(x => x.id === t.nextId)) {
        const { base, nextId, ...rest } = t;
        state.todos.push({ ...rest, id: nextId, rid: root, dom: day, done: false, doneAt: null, due: next, subtasks: (t.subtasks || []).map(s => ({ ...s, id: uid(), done: false })), createdAt: Date.now() });
      }
      toast(`Erledigt. Nächstes Mal: ${relDay(next)}`, undo);
    } else if (t.nextId) {
      state.todos = state.todos.filter(x => x.id !== t.nextId || x.done);
      delete t.nextId;
    }
  } else if (t.done) {
    const k = today();
    const left = state.todos.filter(x => !x.done && (!x.due || x.due <= k)).length;
    if (!left) toast('Alles erledigt für heute. Stark!', undo);
    else toast(`Erledigt: ${t.title.length > 30 ? t.title.slice(0, 29) + '…' : t.title}`, undo);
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

let limit = 80;
export function render(el) {
  const k = today();
  if (cat && !categories().includes(cat)) cat = ''; // letzte Aufgabe der Kategorie ist weg: nicht im leeren Filter festhängen
  let items = visible();
  if (filter === 'upcoming') items = [...items].sort((a, b) => a.due.localeCompare(b.due) || (b.priority || 0) - (a.priority || 0) || a.createdAt - b.createdAt);
  else if (filter !== 'done') items = [...items].sort((a, b) => (b.priority || 0) - (a.priority || 0) || (a.due || '9').localeCompare(b.due || '9') || a.createdAt - b.createdAt);
  const cats = categories();
  // Gruppieren nach Fälligkeit
  const groups = {};
  // sehr lange Listen: erst einen Teil zeigen, Rest auf Tipp (Seite bleibt flüssig)
  const total = items.length, cut = total > limit ? items.length - limit : 0;
  if (cut) items = items.slice(0, limit);
  for (const t of items) {
    const g = filter === 'done' ? 'Erledigt' : !t.due ? 'Ohne Datum' : t.due < k ? 'Überfällig' : relDay(t.due);
    (groups[g] ||= []).push(t);
  }
  // Überfällig zuerst, dann nach Datum, ohne Datum zuletzt
  const rank = g => (g === 'Überfällig' ? '0' : groups[g][0].due || '9');
  const gk = filter === 'done' ? Object.keys(groups) : Object.keys(groups).sort((a, b) => rank(a).localeCompare(rank(b)));

  el.innerHTML = `
    <div class="page-head"><div><h1>Aufgaben</h1><p class="sub">${state.todos.filter(t => !t.done).length} offen</p></div>
      <button class="btn" data-new>${icon('plus', 17)} Neu</button></div>
    ${tip('todos', 'Schnell eingeben: <b>„morgen“</b>, <b>„Freitag“</b>, <b>„in 3 Tagen“</b> oder <b>„24.12.“</b> setzt das Datum, <b>„jeden Montag“</b> wiederholt, <b>!!</b> die Priorität, <b>#Kategorie</b> die Kategorie. Auf dem iPhone: nach rechts wischen = erledigt, nach links = löschen, lange drücken = Schnellmenü.')}
    <form class="quick-add" data-quick><input id="todo-quick" type="text" placeholder="Schnell hinzufügen … z. B. „Steuer machen morgen !! #Finanzen“" autocomplete="off"><button class="btn" aria-label="Hinzufügen">${icon('plus', 18)}</button></form>
    <div class="nl-preview inline" id="todo-prev"></div>
    <div class="chips">${[['today', 'Heute'], ['upcoming', 'Geplant'], ['all', 'Alle offenen'], ['done', 'Erledigt']].map(([k2, l]) => `<button class="chip ${filter === k2 ? 'on' : ''}" data-filter="${k2}">${l}</button>`).join('')}</div>
    ${cats.length ? `<div class="chips"><button class="chip ${!cat ? 'on' : ''}" data-cat="">Alle Kategorien</button>${cats.map(c => `<button class="chip ${cat === c ? 'on' : ''}" data-cat="${esc(c)}">#${esc(c)}</button>`).join('')}</div>` : ''}
    <section class="card">
      ${items.length ? gk.map(g => `<div class="group-label ${g === 'Überfällig' ? 'late' : ''}">${esc(g)}${g === 'Überfällig' && groups[g].length > 1 ? `<button class="snooze" data-lateall>Alle auf heute</button>` : ''}</div>
        <ul class="list">${groups[g].map(itemHtml).join('')}</ul>`).join('')
        : filter === 'done' ? '<div class="empty">Noch nichts erledigt.</div>' : `<div class="empty empty-cta">${filter === 'today' ? 'Für heute ist nichts offen.' : 'Keine Aufgaben hier.'}<button class="btn ghost sm" data-new>${icon('plus', 15)} Aufgabe anlegen</button></div>`}
      ${cut ? `<button class="btn ghost sm more-btn" data-more>${icon('arrowdown', 15)} ${cut} weitere anzeigen</button>` : ''}
    </section>
    ${filter === 'done' && items.length ? '<div class="row" style="margin-top:12px"><button class="btn danger sm" data-clear>Erledigte löschen</button></div>' : ''}`;
  bind(el);
}

function itemHtml(t) {
  const subs = t.subtasks || [];
  const sd = subs.filter(s => s.done).length;
  return `<li class="${t.done ? 'done' : ''}" style="align-items:flex-start" data-swipe="todo:${t.id}">
    <input type="checkbox" class="check" data-toggle="${t.id}" ${t.done ? 'checked' : ''} style="margin-top:2px" aria-label="${esc(t.title)}">
    <div class="grow" data-edit="${t.id}" style="cursor:pointer">
      <div class="title">${esc(t.title)}</div>
      <div class="meta row" style="gap:6px;margin-top:2px">
        ${t.priority ? `<span class="meta-ico prio p${t.priority}">${icon('flag', 13)} ${PRIO[t.priority]}</span>` : ''}
        ${t.due ? `<span class="meta-ico">${icon('calendar', 13)} ${esc(relDay(t.due))}</span>` : ''}
        ${t.note ? `<span class="meta-ico">${icon('note', 13)} Notiz</span>` : ''}
        ${t.repeat && t.repeat !== 'none' ? `<span class="meta-ico">${icon('repeat', 13)} ${REPEAT_LABELS[t.repeat]}</span>` : ''}
        ${subs.length ? `<span class="meta-ico">${icon('check', 13)} ${sd}/${subs.length}</span>` : ''}
        ${t.category ? `<span class="meta-ico">${icon('tag', 13)} ${esc(t.category)}</span>` : ''}
      </div>
      ${subs.length && !t.done ? `<ul class="list" style="margin-top:4px">${subs.map(s => `<li style="padding:5px 0;border:0" class="${s.done ? 'done' : ''}"><input type="checkbox" class="check" style="width:18px;height:18px" data-sub="${t.id}:${s.id}" ${s.done ? 'checked' : ''} aria-label="${esc(s.title)}"><span class="title small">${esc(s.title)}</span></li>`).join('')}</ul>` : ''}
    </div>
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
  on(el, 'click', '[data-filter]', (e, t) => { filter = t.dataset.filter; limit = 80; refresh(); });
  on(el, 'click', '[data-cat]', (e, t) => { cat = t.dataset.cat; limit = 80; refresh(); });
  on(el, 'click', '[data-more]', () => { limit += 200; refresh(); });
  on(el, 'change', '[data-toggle]', (e, t) => { toggleTodo(t.dataset.toggle); setTimeout(refresh, 200); });
  on(el, 'change', '[data-sub]', (e, t) => {
    const [tid, sid] = t.dataset.sub.split(':');
    const s = state.todos.find(x => x.id === tid)?.subtasks.find(x => x.id === sid);
    if (s) { s.done = !s.done; save(); refresh(); }
  });
  // Lange drücken = Menü
  let lpT = null, lpXY = null, lpFired = false;
  el.addEventListener('touchstart', e => {
    const li = e.target.closest('[data-swipe^="todo:"]'); lpFired = false;
    if (!li || e.target.closest('input, button')) return;
    lpXY = [e.touches[0].clientX, e.touches[0].clientY];
    lpT = setTimeout(() => { lpFired = true; todoMenu(li.dataset.swipe.slice(5)); }, 480);
  }, { passive: true });
  el.addEventListener('touchmove', e => { if (lpT && lpXY && Math.hypot(e.touches[0].clientX - lpXY[0], e.touches[0].clientY - lpXY[1]) > 10) { clearTimeout(lpT); lpT = null; } }, { passive: true });
  el.addEventListener('touchcancel', () => { clearTimeout(lpT); lpT = null; });
  el.addEventListener('touchend', e => { clearTimeout(lpT); lpT = null; if (lpFired && e.cancelable) e.preventDefault(); });
  el.addEventListener('click', e => { if (lpFired) { e.stopPropagation(); e.preventDefault(); lpFired = false; } }, true);
  el.addEventListener('contextmenu', e => { const li = e.target.closest('[data-swipe^="todo:"]'); if (!li || e.target.closest('input')) return; e.preventDefault(); todoMenu(li.dataset.swipe.slice(5)); });
  on(el, 'click', '[data-lateall]', () => {
    const k = today(), late = state.todos.filter(t => !t.done && t.due && t.due < k && (!cat || t.category === cat));
    withUndo(`${late.length} Aufgaben auf heute verschoben`, () => late.forEach(t => moveTodo(t, k))); refresh();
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
    { type: 'qdates', for: 'due' },
    { type: 'row', fields: [
      { name: 'category', label: 'Kategorie', value: t.category || '', placeholder: 'z. B. Haushalt' },
      { name: 'repeat', label: 'Wiederholen', type: 'select', value: t.repeat || 'none', options: REPEAT_LABELS },
    ] },
    { name: 'subtasks', label: 'Unteraufgaben (eine pro Zeile)', type: 'textarea', value: subsText, placeholder: 'Unterlagen sammeln\nFormular ausfüllen' },
    { name: 'note', label: 'Notiz', type: 'textarea', value: t.note || '' },
  ], data => {
    if (!data.title) return false;
    const old = [...(t.subtasks || [])];
    data.subtasks = data.subtasks.split('\n').map(x => x.trim()).filter(Boolean).map(line => {
      const done = /^\[x\]\s*/i.test(line); const title = line.replace(/^\[x\]\s*/i, '');
      const i = old.findIndex(s => s.title === title), prev = i >= 0 ? old.splice(i, 1)[0] : null; // zwei gleiche Zeilen: jede behält ihre eigene Kennung
      return { id: prev?.id || uid(), title, done };
    });
    data.priority = Number(data.priority) || 0;
    data.due = data.due || null;
    if (data.repeat !== 'none' && !data.due) data.due = today();
    if (isNew) state.todos.push({ id: uid(), done: false, createdAt: Date.now(), ...data });
    else { if (data.due !== todo.due || data.repeat !== todo.repeat) { delete todo.base; delete todo.dom; } Object.assign(todo, data); }
    save(); refresh();
  }, { onDelete: isNew ? null : () => { state.todos = state.todos.filter(x => x.id !== todo.id); refresh(); } });
}

registerSwipe('todo', {
  right: id => { toggleTodo(id); refresh(); },
  left: id => { withUndo('Aufgabe gelöscht', () => { state.todos = state.todos.filter(t => t.id !== id); }); refresh(); },
});
