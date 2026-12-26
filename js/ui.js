import { icon } from './icons.js';
import { $, esc } from './util.js';
import { state, save, replaceState } from './store.js';
import { undoTo } from './services/syncmerge.js';

let toastTimer;
// toast('Text') oder toast('Gelöscht', { action: 'Rückgängig', onAction })
export function toast(msg, { action, onAction, ms } = {}) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { t.classList.remove('show'); onAction?.(); };
  t.classList.toggle('has-action', !!action);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms || (action ? 5000 : 2200));
}

// Führt eine Änderung aus und bietet "Rückgängig" an
let undoHook = null;
export const setUndoHook = fn => { undoHook = fn; };
export function withUndo(label, fn) {
  const snap = JSON.stringify(state);
  fn();
  const after = JSON.stringify(state);
  save();
  toast(label, { action: 'Rückgängig', onAction: () => {
    replaceState(undoTo(JSON.parse(snap), JSON.parse(after), JSON.parse(JSON.stringify(state))), { touch: true });
    undoHook?.();
  } });
}

// Eigener Bestätigungs-Dialog (statt window.confirm)
export function ask(message, { ok = 'OK', danger = false, title = 'Bist du sicher?' } = {}) {
  return new Promise(res => {
    let answered = false;
    openSheet(title, `<p class="muted" style="margin:0 0 6px">${esc(message)}</p>
      <div class="actions"><button type="button" class="btn ghost" data-no>Abbrechen</button><button type="button" class="btn ${danger ? 'danger solid' : ''}" data-yes>${esc(ok)}</button></div>`, {
      onMount(el, close) {
        el.querySelector('[data-no]').onclick = () => close();
        el.querySelector('[data-yes]').onclick = () => { answered = true; close(); res(true); };
      },
      onClose: () => { if (!answered) res(false); },
    });
  });
}

// Offene Fenster. Der Rest der Seite ist so lange nicht bedienbar (Tab-Taste, Vorlesefunktion)
const sheets = [];
const setInert = on => { for (const q of ['.shell', '#tabbar', '#fab']) { const e = $(q); if (e) e.inert = on; } };
// Zurück-Geste oder Seitenwechsel: Fenster der alten Seite schließen
addEventListener('hashchange', () => { for (const s of [...sheets]) if (s.hash !== location.hash) s.close(); });

// Öffnet ein Bottom-Sheet. body: HTML-String. Gibt {el, close} zurück.
export function openSheet(title, body, { onMount, onClose } = {}) {
  const root = $('#sheet-root');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div><h2>${esc(title)}</h2>${body}</div>`;
  const before = document.activeElement;
  const entry = { hash: location.hash, close: () => close() };
  const close = () => {
    const i = sheets.indexOf(entry); if (i < 0) return; // schon zu
    sheets.splice(i, 1);
    wrap.remove(); document.removeEventListener('keydown', onKey);
    if (!sheets.length) { setInert(false); if (before?.isConnected && before !== document.body) before.focus({ preventScroll: true }); }
    onClose?.();
  };
  const onKey = e => { if (e.key === 'Escape' && sheets.at(-1) === entry) close(); };
  sheets.push(entry); setInert(true);
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey);
  root.appendChild(wrap);
  const el = wrap.querySelector('.sheet');
  el.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  // Nach unten wischen schließt das Fenster (wie bei iOS)
  let sy = null, sx = 0, dy = 0, t0 = 0, drag = false;
  el.addEventListener('touchstart', e => {
    if (el.scrollTop > 0 || e.touches.length > 1 || e.target.closest('input[type=range], textarea, select, [data-swipe]')) { sy = null; return; }
    sy = e.touches[0].clientY; sx = e.touches[0].clientX; dy = 0; t0 = Date.now(); drag = false;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (sy == null) return;
    const y = e.touches[0].clientY - sy, x = e.touches[0].clientX - sx;
    if (!drag) { if (y > 8 && y > Math.abs(x) * 1.3 && el.scrollTop <= 0) { drag = true; el.style.transition = 'none'; } else if (Math.abs(x) > 8 || y < -8) { sy = null; return; } else return; }
    dy = Math.max(0, y); el.style.transform = `translateY(${dy}px)`; wrap.style.background = `rgba(0,0,0,${Math.max(0, .35 - dy / 900)})`;
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  el.addEventListener('touchend', () => {
    if (sy == null || !drag) { sy = null; return; }
    const fast = dy / Math.max(1, Date.now() - t0) > 0.6;
    el.style.transition = 'transform .2s ease-out';
    if (dy > 110 || (fast && dy > 40)) { el.style.transform = 'translateY(100%)'; setTimeout(close, 180); }
    else { el.style.transform = ''; wrap.style.background = ''; }
    sy = null; drag = false;
  });
  // vom System abgebrochen (z. B. Anruf, Wischgeste vom Rand): zurück an den Platz
  el.addEventListener('touchcancel', () => { if (drag) { el.style.transition = 'transform .2s ease-out'; el.style.transform = ''; wrap.style.background = ''; } sy = null; drag = false; });
  onMount?.(el, close);
  const first = el.querySelector('input[autofocus], textarea[autofocus]');
  if (first && matchMedia('(min-width: 700px)').matches) first.focus();
  return { el, close };
}

// Alle Eingaben eines Formulars als Liste (auch Radios und Zusatzfelder), um sie später wiederherzustellen
const formValues = form => [...form.elements].map(e => (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value));

// Formular-Sheet: fields = [{name, label, type, value, options, placeholder}]
// Geht das Fenster ohne Speichern zu, lassen sich getippte Eingaben zurückholen (draft)
export function formSheet(title, fields, onSubmit, opts = {}) {
  const { submitLabel = 'Speichern', onDelete, extra = '', draft = null } = opts;
  let start = '', done = false, formEl = null;
  const html = `<form>${fields.map(fieldHtml).join('')}${extra}
    <div class="actions">
      ${onDelete || opts.onDeleteAsk ? '<button type="button" class="btn danger" data-del>Löschen</button><span class="spacer"></span>' : ''}
      <button type="button" class="btn ghost" data-close>Abbrechen</button>
      <button type="submit" class="btn">${esc(submitLabel)}</button>
    </div></form>`;
  return openSheet(title, html, {
    onMount(el, close) {
      const form = formEl = el.querySelector('form');
      start = JSON.stringify(formValues(form));
      if (draft) [...form.elements].forEach((e, i) => { if (e.type === 'checkbox' || e.type === 'radio') e.checked = draft[i]; else if (e.type !== 'submit' && e.type !== 'button') e.value = draft[i]; });
      paintWhen(form); form.addEventListener('change', () => paintWhen(form));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const data = {};
        for (const f of flatFields(fields)) {
          const input = form.elements[f.name];
          if (!input) continue;
          data[f.name] = f.type === 'checkbox' ? input.checked : f.type === 'number' ? (input.value === '' ? null : Number(input.value)) : input.value.trim();
        }
        if (onSubmit(data, form) !== false) { done = true; close(); }
      });
      el.querySelector('[data-del]')?.addEventListener('click', () => { done = true; close(); if (opts.onDeleteAsk) opts.onDeleteAsk(); else withUndo('Gelöscht', onDelete); });
      markQuickDates(el);
    },
    onClose() {
      const now = formValues(formEl);
      if (done || JSON.stringify(now) === start) return;
      toast('Nicht gespeichert', { action: 'Weiter bearbeiten', ms: 7000, onAction: () => formSheet(title, fields, onSubmit, { ...opts, draft: now }) });
    },
  });
}


// when: { field: Name, not | is: Wert } zeigt ein Feld nur, wenn das andere Feld passt
const whenOk = (form, box) => { const i = form.elements[box.dataset.when], v = i?.type === 'checkbox' ? String(i.checked) : i?.value; return 'not' in box.dataset ? v !== box.dataset.not : v === box.dataset.is; };
const paintWhen = form => form.querySelectorAll('[data-when]').forEach(b => { b.hidden = !whenOk(form, b); });

function fieldHtml(f) {
  if (f.when) return `<div data-when="${f.when.field}" ${'not' in f.when ? `data-not="${esc(f.when.not)}"` : `data-is="${esc(f.when.is)}"`}>${fieldHtml({ ...f, when: null })}</div>`;
  const v = f.value ?? '';
  const label = `<span>${esc(f.label)}</span>`;
  if (f.type === 'select') {
    return `<label class="field">${label}<select name="${f.name}">${Object.entries(f.options).map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  }
  if (f.type === 'textarea') return `<label class="field">${label}<textarea name="${f.name}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea></label>`;
  if (f.type === 'checkbox') return `<label class="field row nowrap"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> <span style="margin:0">${esc(f.label)}</span></label>`;
  if (f.type === 'qdates') return `<div class="qdates chips" data-qfor="${f.for}">${quickDates(!f.required).map(([k, l]) => `<button type="button" class="chip" data-qd="${k}">${l}</button>`).join('')}</div>`;
  if (f.type === 'row') return `<div class="row nowrap" style="gap:10px">${f.fields.map(x => `<div style="flex:1">${fieldHtml(x)}</div>`).join('')}</div>`;
  return `<label class="field">${label}<input type="${f.type || 'text'}" name="${f.name}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}" ${f.autofocus ? 'autofocus' : ''} ${f.step ? `step="${f.step}"` : ''} ${f.type === 'number' ? 'inputmode="decimal"' : ''} ${f.required ? 'required' : ''}></label>`;
}

// Schnell-Datum: Heute, Morgen, Wochenende, Nächste Woche (+ Ohne)
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function quickDates(clearable) {
  const d = n => { const x = new Date(); x.setDate(x.getDate() + n); return ymd(x); };
  const dow = new Date().getDay(); // 0 = So
  const sat = dow === 6 ? 0 : dow === 0 ? 6 : 6 - dow;
  const mon = dow === 0 ? 1 : 8 - dow;
  return [[d(0), 'Heute'], [d(1), 'Morgen'], [d(sat), dow === 6 || dow === 0 ? 'Nächstes WE' : 'Wochenende'], [d(mon), 'Nächste Woche'], ...(clearable ? [['', 'Kein Datum']] : [])];
}
function markQd(box) {
  const inp = box.closest('form')?.elements[box.dataset.qfor];
  if (!inp) return;
  box.querySelectorAll('[data-qd]').forEach(b => b.classList.toggle('on', b.dataset.qd === inp.value && (inp.value !== '' || b.dataset.qd === '')));
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-qd]'); if (!b) return;
  const box = b.closest('[data-qfor]'); const inp = box?.closest('form')?.elements[box.dataset.qfor];
  if (!inp) return;
  inp.value = b.dataset.qd; inp.dispatchEvent(new Event('change', { bubbles: true })); markQd(box);
});
document.addEventListener('change', e => { const f = e.target.form; if (f) f.querySelectorAll('[data-qfor]').forEach(markQd); });
export const markQuickDates = el => el.querySelectorAll('[data-qfor]').forEach(markQd);

// flache Feldliste (Zeilen auflösen) für formSheet-Datenauswertung
export function flatFields(fields) {
  return fields.flatMap(f => f.type === 'row' ? f.fields : [f]);
}

// Suche beim Tippen: alles um das Eingabefeld herum neu zeichnen, das Feld selbst bleibt stehen
// (sonst springt der Cursor ans Ende, Akzente gehen verloren und die iPhone-Tastatur flackert)
export function redrawAround(el, render, input) {
  const next = el.cloneNode(false); // data-bound wird mitkopiert: keine doppelten Listener
  render(next);
  let a = input, b = next.querySelector('#' + input.id);
  if (!b) return;
  while (a !== el) {
    const pa = a.parentNode, pb = b.parentNode;
    for (const x of [...pa.childNodes]) if (x !== a && !x.classList?.contains('back')) x.remove();
    let before = true;
    for (const x of [...pb.childNodes]) { if (x === b) before = false; else if (before) pa.insertBefore(x, a); else pa.append(x); }
    a = pa; b = pb;
  }
}

// ---------- Tipps (einmalig, wegklickbar) ----------
export function tip(id, html) {
  const seen = state.settings.tipsSeen || [];
  if (seen.includes(id) || state.settings.tipsOff) return '';
  return `<div class="tip" data-tip="${esc(id)}"><span class="tip-i">${icon('bulb', 18)}</span><div class="grow small">${html}</div><button type="button" class="icon-btn" data-tip-close="${esc(id)}" aria-label="Tipp schließen">${icon('x', 15)}</button></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tip-close]');
  if (!b) return;
  (state.settings.tipsSeen ||= []).push(b.dataset.tipClose);
  save();
  b.closest('.tip')?.remove();
});

// ---------- Wischgesten auf Listeneinträgen ----------
// <li data-swipe="typ:id"> ; registerSwipe('typ', { right: id => …, left: id => …, rightLabel, leftLabel })
const swipeHandlers = {};
export const registerSwipe = (type, h) => { swipeHandlers[type] = h; };
let sw = null;
document.addEventListener('touchstart', e => {
  const li = e.target.closest('[data-swipe]');
  if (!li || e.target.closest('input,button,select,textarea,a')) return;
  sw = { li, x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, locked: null };
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (!sw) return;
  const dx = e.touches[0].clientX - sw.x, dy = e.touches[0].clientY - sw.y;
  if (sw.locked == null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) sw.locked = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
  if (sw.locked !== 'x') return;
  sw.dx = Math.max(-140, Math.min(140, dx));
  sw.li.style.transform = `translateX(${sw.dx}px)`;
  sw.li.classList.toggle('sw-right', sw.dx > 60);
  sw.li.classList.toggle('sw-left', sw.dx < -60);
}, { passive: true });
const endSwipe = cancelled => {
  if (!sw) return;
  const { li, dx } = sw; sw = null;
  li.style.transition = 'transform .18s'; li.style.transform = '';
  setTimeout(() => { li.style.transition = ''; li.classList.remove('sw-right', 'sw-left'); }, 200);
  if (cancelled) return;
  const [type, id] = li.dataset.swipe.split(':');
  const h = swipeHandlers[type];
  if (!h) return;
  if (dx > 80) h.right?.(id); else if (dx < -80) h.left?.(id);
};
document.addEventListener('touchend', () => endSwipe(false));
document.addEventListener('touchcancel', () => endSwipe(true));

// Lange drücken (Touch) oder Rechtsklick auf ein Element → fn(element)
export function longPress(root, selector, fn) {
  let t = null, xy = null, fired = false;
  root.addEventListener('touchstart', e => {
    const it = e.target.closest(selector); fired = false;
    if (!it || e.target.closest('input, button:not([data-ev])') || e.touches.length > 1) return;
    xy = [e.touches[0].clientX, e.touches[0].clientY];
    t = setTimeout(() => { fired = true; navigator.vibrate?.(10); fn(it); }, 480);
  }, { passive: true });
  root.addEventListener('touchmove', e => { if (t && Math.hypot(e.touches[0].clientX - xy[0], e.touches[0].clientY - xy[1]) > 10) { clearTimeout(t); t = null; } }, { passive: true });
  root.addEventListener('touchend', e => { clearTimeout(t); t = null; if (fired && e.cancelable) e.preventDefault(); });
  root.addEventListener('touchcancel', () => { clearTimeout(t); t = null; });
  root.addEventListener('click', e => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
  root.addEventListener('contextmenu', e => { const it = e.target.closest(selector); if (!it || e.target.closest('input')) return; e.preventDefault(); fn(it); });
}

// Einfaches Aktionsmenü als Fenster: acts = [[key, icon-svg, label, danger?]]
export function actionMenu(title, acts, onPick) {
  const { el, close } = openSheet(title.length > 40 ? title.slice(0, 39) + '…' : title, `<div class="menu-list">${acts.map(([k, ic, l, danger]) => `<button type="button" data-act="${k}" class="${danger ? 'danger' : ''}">${ic}<span>${esc(l)}</span></button>`).join('')}</div>`);
  el.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; close(); onPick(b.dataset.act); });
}
