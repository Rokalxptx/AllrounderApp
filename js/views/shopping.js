import { state, save } from '../store.js';
import { esc, on } from '../util.js';
import { formSheet, toast, withUndo, tip, registerSwipe } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { CATEGORIES, CAT_ICON, addItem, learnCategory, parseItem, splitItems, fmtQty, frequent } from '../services/shopping.js';
import { stockFromShopping, unstockFromShopping } from '../services/pantry.js';

// Abhaken füllt passenden Vorrat auf, Zurücknehmen zieht wieder ab
function setDone(i, done) {
  if (i.done === done) return;
  i.done = done;
  if (done) stockFromShopping(i); else unstockFromShopping(i);
  save();
}

// Beim Einkaufen: Bildschirm an lassen
let awake = null;
async function toggleAwake() {
  try {
    if (awake) { await awake.release(); awake = null; }
    else { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; if (location.hash.startsWith('#/shopping')) refresh(); }); }
  } catch { toast('Bildschirm-an wird hier nicht unterstützt'); awake = null; }
  refresh();
}
addEventListener('hashchange', () => { if (awake && !location.hash.startsWith('#/shopping')) { awake.release(); awake = null; } });

export function render(el) {
  const open = state.shopping.filter(i => !i.done);
  const done = state.shopping.filter(i => i.done);
  const byCat = {};
  // unbekannte Bereiche (z. B. aus älteren Versionen) landen unter „Sonstiges“, damit nichts verschwindet
  for (const i of open) (byCat[CATEGORIES.includes(i.category) ? i.category : 'Sonstiges'] ||= []).push(i);
  const cats = CATEGORIES.filter(c => byCat[c]);
  const freq = frequent(12);

  el.innerHTML = `
    <div class="page-head shop-head"><div><h1>Einkaufsliste</h1><p class="sub">${open.length} Artikel offen${done.length ? ` · ${done.length} im Wagen` : ''}</p></div>
      <div class="row shop-acts">${'wakeLock' in navigator ? `<button class="btn ${awake ? '' : 'ghost'} sm" data-awake aria-pressed="${!!awake}">${icon('sun', 15)} ${awake ? 'Bildschirm bleibt an' : 'Bildschirm an lassen'}</button>` : ''}<a class="btn ghost sm" href="#/pantry">${icon('pantry', 15)} Vorrat</a><button class="btn ghost sm" data-share>${icon('share', 15)} Teilen</button></div></div>
    ${open.length + done.length ? `<div class="cart-bar" role="progressbar" aria-label="Im Wagen" aria-valuenow="${done.length}" aria-valuemax="${open.length + done.length}"><i style="width:${Math.round(done.length / (open.length + done.length) * 100)}%"></i></div>` : ''}
    ${tip('shopping', 'Mehrere Artikel auf einmal mit Komma: <b>„Milch, 2 kg Kartoffeln, Brot“</b>. Die Liste sortiert sich selbst nach Supermarkt-Bereichen. Abhaken legt den Artikel „in den Wagen“.')}
    <form class="quick-add" data-quick><input id="shop-quick" type="text" placeholder="z. B. „2 kg Kartoffeln“ oder „Milch“" autocomplete="off" list="shop-suggest"><button class="btn" aria-label="Hinzufügen">${icon('plus', 18)}</button></form>
    ${freq.length ? `<div class="group-label" style="margin:2px 0 6px">Oft gekauft · antippen zum Hinzufügen</div><div class="chips">${freq.map(f => `<button class="chip" data-again="${esc(f.name)}">${icon('plus', 13)} ${esc(f.name)}</button>`).join('')}</div>` : ''}
    <datalist id="shop-suggest">${[...new Set([...state.shopping.map(i => i.name), ...Object.values(state.shopHistory || {}).map(e => e.name)])].slice(0, 150).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    ${open.length ? cats.map(c => `<section class="card" style="margin-bottom:12px">
        <div class="card-head"><h2>${badge(...CAT_ICON[c])}${esc(c)}</h2><span class="muted small">${byCat[c].length}</span></div>
        <ul class="list">${byCat[c].sort((a, b) => a.name.localeCompare(b.name, 'de')).map(itemHtml).join('')}</ul>
      </section>`).join('') : '<section class="card"><div class="empty">Die Liste ist leer. Tipp: Im Essensplan kannst du Zutaten mit einem Tipp hinzufügen.</div></section>'}
    ${done.length ? `<section class="card" style="margin-top:12px">
      <div class="card-head"><h2 class="muted">Im Wagen (${done.length})</h2><button class="btn danger sm" data-clear>Entfernen</button></div>
      <ul class="list">${done.map(itemHtml).join('')}</ul></section>` : ''}`;
  bind(el);
}

function itemHtml(i) {
  return `<li class="${i.done ? 'done' : ''}" data-swipe="shop:${i.id}">
    <input type="checkbox" class="check" data-toggle="${i.id}" ${i.done ? 'checked' : ''} aria-label="${esc(i.name)}">
    <div class="grow" data-edit="${i.id}" style="cursor:pointer"><span class="title">${esc(i.name)}</span></div>
    ${i.qty != null ? `<span class="muted small">${esc(fmtQty(i.qty, i.unit))}</span>` : ''}
  </li>`;
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'submit', '[data-quick]', e => {
    e.preventDefault();
    const input = el.querySelector('#shop-quick');
    const v = input.value.trim();
    if (!v) return;
    // mehrere Artikel mit Komma trennen
    splitItems(v).forEach(part => addItem(parseItem(part)));
    input.value = '';
    save(); refresh();
    el.querySelector('#shop-quick')?.focus();
  });
  on(el, 'click', '[data-awake]', toggleAwake);
  on(el, 'click', '[data-again]', (e, t) => { const h = Object.values(state.shopHistory || {}).find(x => x.name === t.dataset.again); addItem({ name: t.dataset.again, category: h?.category }); save(); refresh(); toast(`${t.dataset.again} hinzugefügt`); });
  on(el, 'change', '[data-toggle]', (e, t) => {
    const i = state.shopping.find(x => x.id === t.dataset.toggle);
    if (i) setDone(i, !i.done); setTimeout(refresh, 180);
  });
  on(el, 'click', '[data-clear]', () => { withUndo('Aus der Liste entfernt', () => { state.shopping = state.shopping.filter(i => !i.done); }); refresh(); });
  on(el, 'click', '[data-edit]', (e, t) => editItem(state.shopping.find(x => x.id === t.dataset.edit)));
  on(el, 'click', '[data-share]', async () => {
    const open = state.shopping.filter(i => !i.done);
    const text = 'Einkaufsliste:\n' + CATEGORIES.flatMap(c => open.filter(i => (CATEGORIES.includes(i.category) ? i.category : 'Sonstiges') === c).map(i => `• ${i.name}${i.qty != null ? ' (' + fmtQty(i.qty, i.unit) + ')' : ''}`)).join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('In die Zwischenablage kopiert'); }
    } catch { /* abgebrochen */ }
  });
}

function editItem(i) {
  formSheet('Artikel bearbeiten', [
    { name: 'name', label: 'Name', value: i.name, required: true },
    { type: 'row', fields: [
      { name: 'qty', label: 'Menge', type: 'number', value: i.qty ?? '', step: 'any' },
      { name: 'unit', label: 'Einheit', value: i.unit, placeholder: 'g, Stk, …' },
    ] },
    { name: 'category', label: 'Kategorie', type: 'select', value: i.category, options: Object.fromEntries(CATEGORIES.map(c => [c, c])) },
  ], data => { if (data.category !== i.category) learnCategory(data.name, data.category); Object.assign(i, data); save(); refresh(); },
  { onDelete: () => { state.shopping = state.shopping.filter(x => x !== i); save(); refresh(); } });
}

registerSwipe('shop', {
  right: id => { const i = state.shopping.find(x => x.id === id); if (i) { setDone(i, !i.done); refresh(); } },
  left: id => { withUndo('Artikel entfernt', () => { state.shopping = state.shopping.filter(x => x.id !== id); }); refresh(); },
});
