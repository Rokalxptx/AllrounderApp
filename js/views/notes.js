import { state, save, uid } from '../store.js';
import { esc, timeAgo, on } from '../util.js';
import { formSheet } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';

export function render(el) {
  const notes = [...state.notes].sort((a, b) => (b.pinned - a.pinned) || b.updatedAt - a.updatedAt);
  el.innerHTML = `
    <div class="page-head"><div><h1>Notizen</h1><p class="sub">${notes.length} Notiz${notes.length === 1 ? '' : 'en'}</p></div>
      <button class="btn" data-new>${icon('plus', 17)} Notiz</button></div>
    ${notes.length ? `<div class="notes">${notes.map(n => `
      <div class="card note" data-edit="${n.id}">
        <h3>${n.pinned ? `<span style="color:var(--accent)">${icon('pinned', 15)}</span> ` : ''}${esc(n.title || 'Ohne Titel')}</h3>
        <div class="small">${esc((n.body || '').slice(0, 400))}</div>
        <div class="small muted" style="margin-top:6px">${timeAgo(n.updatedAt)}</div>
      </div>`).join('')}</div>` : '<section class="card"><div class="empty">Noch keine Notizen.</div></section>'}`;
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-new]', () => editNote(null));
  on(el, 'click', '[data-edit]', (e, t) => editNote(state.notes.find(n => n.id === t.dataset.edit)));
}

export function editNote(note) {
  const isNew = !note;
  const n = note || { title: '', body: '', pinned: false };
  formSheet(isNew ? 'Neue Notiz' : 'Notiz', [
    { name: 'title', label: 'Titel', value: n.title, autofocus: isNew },
    { name: 'body', label: 'Text', type: 'textarea', value: n.body },
    { name: 'pinned', label: 'Oben anheften', type: 'checkbox', value: n.pinned },
  ], data => {
    if (!data.title && !data.body) return;
    if (isNew) state.notes.push({ id: uid(), ...data, updatedAt: Date.now() });
    else Object.assign(note, data, { updatedAt: Date.now() });
    save(); refresh();
  }, { onDelete: isNew ? null : () => { state.notes = state.notes.filter(x => x !== note); save(); refresh(); } });
  setTimeout(() => { const ta = document.querySelector('.sheet textarea'); if (ta) ta.style.minHeight = '220px'; });
}
