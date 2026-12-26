import { state, save, uid } from '../store.js';
import { esc, timeAgo, on } from '../util.js';
import { formSheet, redrawAround } from '../ui.js';
import { nextLine, toggleCheck } from '../services/checklist.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';

let q = '';

// Zeilen mit "- [ ]" bzw. "- [x]" werden zu abhakbaren Checklisten
function bodyHtml(n) {
  const lines = (n.body || '').split('\n');
  let shown = 0, chars = 0;
  return lines.map((l, i) => {
    if (shown > 12 || chars > 600) return '';
    shown++;
    if (l.length > 280) l = l.slice(0, 280) + ' …'; // Vorschau: lange Zeilen kürzen (die ganze Notiz steht im Editor)
    chars += l.length;
    const m = l.match(/^\s*[-*]?\s*\[( |x|X)\]\s*(.*)$/);
    if (m) return `<label class="ncheck ${m[1] !== ' ' ? 'done' : ''}" data-ncheck="${n.id}:${i}"><input type="checkbox" ${m[1] !== ' ' ? 'checked' : ''}><span>${esc(m[2])}</span></label>`;
    return l.trim() ? `<div>${esc(l)}</div>` : '<div style="height:6px"></div>';
  }).join('');
}

let limit = 40;
export function render(el) {
  const all = [...state.notes].sort((a, b) => (b.pinned - a.pinned) || b.updatedAt - a.updatedAt);
  const ql = q.trim().toLowerCase();
  const found = ql ? all.filter(n => (n.title + ' ' + n.body).toLowerCase().includes(ql)) : all;
  const cut = Math.max(0, found.length - limit), notes = cut ? found.slice(0, limit) : found;
  el.innerHTML = `
    <div class="page-head"><div><h1>Notizen</h1><p class="sub">${all.length} Notiz${all.length === 1 ? '' : 'en'}</p></div>
      <div class="row nowrap"><button class="btn ghost" data-newlist aria-label="Neue Checkliste">${icon('check', 17)}<span class="hide-sm"> Liste</span></button><button class="btn" data-new>${icon('plus', 17)} Notiz</button></div></div>
    ${all.length > 3 ? `<div class="searchbox">${icon('search', 18)}<input id="note-q" type="search" placeholder="Notizen durchsuchen" value="${esc(q)}" autocomplete="off"></div>` : ''}
    ${notes.length ? `<div class="notes">${notes.map(n => `
      <div class="card note" data-edit="${n.id}">
        <h3>${n.pinned ? `<span style="color:var(--accent-t)">${icon('pinned', 15)}</span> ` : ''}${esc(n.title || 'Ohne Titel')}</h3>
        <div class="small nbody">${bodyHtml(n)}</div>
        <div class="small muted" style="margin-top:6px">${timeAgo(n.updatedAt)}</div>
      </div>`).join('')}</div>${cut ? `<button class="btn ghost sm more-btn" data-more>${icon('arrowdown', 15)} ${cut} weitere Notizen</button>` : ''}` : `<section class="card"><div class="empty">${ql ? 'Nichts gefunden.' : 'Noch keine Notizen. Tipp: Mit „Liste“ legst du eine Checkliste an, z. B. zum Packen.'}</div></section>`}`;
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-new]', () => editNote(null));
  on(el, 'click', '[data-more]', () => { limit += 100; refresh(); });
  on(el, 'click', '[data-newlist]', () => editNote(null, { body: '- [ ] \n- [ ] \n- [ ] ' }));
  on(el, 'input', '#note-q', (e, t) => { q = t.value; limit = 40; redrawAround(el, render, t); });
  on(el, 'click', '[data-ncheck]', (e, t) => {
    e.preventDefault(); e.stopPropagation();
    const [id, idx] = t.dataset.ncheck.split(':');
    const n = state.notes.find(x => x.id === id); if (!n) return;
    const lines = n.body.split('\n');
    lines[idx] = lines[idx].replace(/\[( |x|X)\]/, m => m === '[ ]' ? '[x]' : '[ ]');
    n.body = lines.join('\n'); n.updatedAt = Date.now(); save(); refresh();
  });
  on(el, 'click', '[data-edit]', (e, t) => { if (e.target.closest('[data-ncheck]')) return; editNote(state.notes.find(n => n.id === t.dataset.edit)); });
}

export function editNote(note, preset = {}) {
  const isNew = !note;
  const n = note || { title: '', body: '', pinned: false, ...preset };
  formSheet(isNew ? 'Neue Notiz' : 'Notiz', [
    { name: 'title', label: 'Titel', value: n.title, autofocus: isNew },
    { name: 'body', label: 'Text', type: 'textarea', value: n.body },
    { name: 'pinned', label: 'Oben anheften', type: 'checkbox', value: n.pinned },
  ], data => {
    data.body = (data.body || '').replace(/^\s*-\s*\[ \]\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
    if (!data.title && !data.body) return;
    if (isNew) state.notes.push({ id: uid(), ...data, updatedAt: Date.now() });
    else Object.assign(note, data, { updatedAt: Date.now() });
    save(); refresh();
  }, { onDelete: isNew ? null : () => { state.notes = state.notes.filter(x => x.id !== note.id); refresh(); } });
  const ta = document.querySelector('.sheet textarea'); if (!ta) return;
  ta.style.minHeight = '220px';
  const put = r => { ta.value = r.text; ta.setSelectionRange(r.pos, r.pos); };
  // Taste „Checkliste“: Zeile zum Abhaken machen und zurück. Enter setzt die Liste fort, in einer leeren Zeile endet sie
  ta.closest('.field').insertAdjacentHTML('afterend', `<button type="button" class="btn ghost sm" data-mkcheck style="margin:-4px 0 12px">${icon('check', 15)} Zeile abhakbar machen</button>`);
  const btn = document.querySelector('.sheet [data-mkcheck]');
  btn.addEventListener('pointerdown', e => e.preventDefault()); // Tastatur bleibt offen
  btn.addEventListener('click', () => { put(toggleCheck(ta.value, ta.selectionStart)); ta.focus(); });
  ta.addEventListener('beforeinput', e => {
    if (e.inputType !== 'insertLineBreak' && e.inputType !== 'insertParagraph' || ta.selectionStart !== ta.selectionEnd) return;
    const r = nextLine(ta.value, ta.selectionStart); if (!r) return;
    e.preventDefault(); put(r);
  });
}
