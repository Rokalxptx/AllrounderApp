import { state, save } from '../store.js';
import { esc, on, relDay, fmtNum } from '../util.js';
import { formSheet, toast, tip } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { CATEGORIES, CAT_ICON, parseItem } from '../services/shopping.js';
import { P, low, expiresIn, addPantry, restock } from '../services/pantry.js';

let filter = 'all';
const qtyTxt = i => `${fmtNum(i.qty ?? 0, Number.isInteger(i.qty ?? 0) ? 0 : 1)}${i.unit ? ' ' + esc(i.unit) : ''}`;

export function render(el) {
  const all = P();
  const lows = all.filter(low), exp = all.filter(i => { const d = expiresIn(i); return d != null && d <= 3 && (i.qty ?? 1) > 0; });
  const shown = filter === 'low' ? lows : filter === 'exp' ? exp : all;
  const cats = CATEGORIES.filter(c => shown.some(i => i.category === c));
  const other = shown.filter(i => !CATEGORIES.includes(i.category));
  el.innerHTML = `<div class="page-head"><div><h1>Vorrat</h1><p class="sub">${all.length ? `${all.length} Artikel${lows.length ? ` · ${lows.length} nachkaufen` : ''}${exp.length ? ` · ${exp.length} bald ablaufend` : ''}` : 'Was du zu Hause hast'}</p></div>
      <a class="btn ghost sm" href="#/shopping">${icon('cart', 15)} Einkaufsliste</a></div>
    ${tip('pantry', 'Trag ein, was du zu Hause hast, z. B. <b>„3 Dosen Thunfisch“</b>. Mit − und + zählst du, was verbraucht ist. Unter einem <b>Mindestbestand</b> landet es per Tipp auf der Einkaufsliste. Abgehakte Einkäufe füllen den Vorrat automatisch auf.')}
    <form class="quick-add" data-padd><input id="pantry-quick" type="text" placeholder="z. B. „3 Dosen Thunfisch“ oder „Reis“" autocomplete="off"><button class="btn" aria-label="Hinzufügen">${icon('plus', 18)}</button></form>
    ${all.length ? `<div class="chips">${[['all', `Alle (${all.length})`], ['low', `Nachkaufen (${lows.length})`], ['exp', `Läuft ab (${exp.length})`]].map(([k, l]) => `<button class="chip ${filter === k ? 'on' : ''}" data-pfilter="${k}">${l}</button>`).join('')}</div>` : ''}
    ${lows.length && filter !== 'exp' ? `<button class="btn ghost" data-restock-all style="width:100%;justify-content:center;margin-bottom:12px">${icon('cart', 16)} ${lows.length === 1 ? '1 fehlenden Artikel' : `${lows.length} fehlende Artikel`} auf die Einkaufsliste</button>` : ''}
    ${shown.length ? [...cats.map(c => [c, shown.filter(i => i.category === c)]), ...(other.length ? [['Sonstiges', other]] : [])].map(([c, items]) => `<section class="card" style="margin-bottom:12px">
        <div class="card-head"><h2>${badge(...(CAT_ICON[c] || CAT_ICON.Sonstiges))}${esc(c)}</h2><span class="muted small">${items.length}</span></div>
        <ul class="list">${items.sort((a, b) => a.name.localeCompare(b.name, 'de')).map(row).join('')}</ul></section>`).join('')
      : `<section class="card"><div class="empty">${all.length ? 'Hier ist gerade nichts.' : 'Dein Vorrat ist noch leer. Fang mit den Dingen an, die du oft nachkaufst.'}</div></section>`}`;
  bind(el);
}

function row(i) {
  const d = expiresIn(i), isLow = low(i);
  const expTxt = d == null ? '' : d < 0 ? `<span class="chip red">abgelaufen</span>` : d <= 3 ? `<span class="chip amber">${d === 0 ? 'läuft heute ab' : `noch ${d} Tag${d === 1 ? '' : 'e'}`}</span>` : `<span class="meta">bis ${esc(relDay(i.expiry))}</span>`;
  return `<li class="${(i.qty ?? 0) <= 0 ? 'muted-row' : ''}">
    <div class="grow" data-pedit="${i.id}" style="cursor:pointer"><div class="title">${esc(i.name)}</div>
      <div class="meta row" style="gap:6px">${isLow ? `<span class="chip red">nachkaufen</span>` : ''}${expTxt}${i.min != null ? `<span>Mindestens ${fmtNum(i.min, 0)}</span>` : ''}</div></div>
    ${isLow ? `<button class="icon-btn" data-restock="${i.id}" aria-label="Auf die Einkaufsliste" title="Auf die Einkaufsliste">${icon('cart', 17)}</button>` : ''}
    <div class="stepper"><button class="icon-btn" data-pstep="${i.id}:-1" aria-label="Eins weniger">${icon('minus', 16)}</button><span class="qty">${qtyTxt(i)}</span><button class="icon-btn add" data-pstep="${i.id}:1" aria-label="Eins mehr">${icon('plus', 16)}</button></div></li>`;
}

export function editPantry(i) {
  const isNew = !i;
  formSheet(isNew ? 'Neu im Vorrat' : 'Vorrat bearbeiten', [
    { name: 'name', label: 'Artikel', value: i?.name || '', required: true, autofocus: isNew },
    { type: 'row', fields: [
      { name: 'qty', label: 'Menge', type: 'number', step: 'any', value: i?.qty ?? 1 },
      { name: 'unit', label: 'Einheit', value: i?.unit || '', placeholder: 'z. B. Dose' },
    ] },
    { type: 'row', fields: [
      { name: 'min', label: 'Mindestbestand', type: 'number', step: 'any', value: i?.min ?? '', placeholder: 'z. B. 1' },
      { name: 'expiry', label: 'Haltbar bis', type: 'date', value: i?.expiry || '' },
    ] },
    { name: 'category', label: 'Bereich', type: 'select', value: i?.category || 'Vorrat', options: Object.fromEntries(CATEGORIES.map(c => [c, c])) },
  ], d => {
    if (!d.name) return false;
    const data = { name: d.name, qty: d.qty ?? 0, unit: d.unit, min: d.min, expiry: d.expiry || '', category: d.category };
    if (isNew) addPantry(data); else { Object.assign(i, data); save(); }
    refresh();
  }, { onDelete: isNew ? null : () => { state.pantry = P().filter(x => x.id !== i.id); save(); refresh(); } });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-pfilter]', (e, t) => { filter = t.dataset.pfilter; refresh(); });
  on(el, 'click', '[data-pedit]', (e, t) => { const i = P().find(x => x.id === t.dataset.pedit); if (i) editPantry(i); });
  on(el, 'click', '[data-pstep]', (e, t) => {
    const [id, d] = t.dataset.pstep.split(':');
    const i = P().find(x => x.id === id); if (!i) return;
    const wasLow = low(i);
    i.qty = Math.max(0, Math.round(((i.qty || 0) + Number(d)) * 100) / 100);
    save(); refresh();
    if (!wasLow && low(i)) toast(`${i.name} wird knapp`, { action: 'Auf die Liste', onAction: () => { if (restock(i)) toast(`${i.name} steht auf der Einkaufsliste`); } });
  });
  on(el, 'click', '[data-restock]', (e, t) => {
    const i = P().find(x => x.id === t.dataset.restock); if (!i) return;
    toast(restock(i) ? `${i.name} steht jetzt auf der Einkaufsliste` : `${i.name} steht schon auf der Einkaufsliste`);
  });
  on(el, 'click', '[data-restock-all]', () => {
    const n = P().filter(low).filter(restock).length;
    toast(n ? `${n} Artikel auf die Einkaufsliste gesetzt` : 'Alles steht schon auf der Einkaufsliste', { action: n ? 'Ansehen' : '', onAction: () => { location.hash = '#/shopping'; } });
  });
  on(el, 'submit', '[data-padd]', e => {
    e.preventDefault();
    const inp = el.querySelector('#pantry-quick');
    const parts = inp.value.split(/[,;]\s*/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) { inp.focus(); return; }
    parts.forEach(p => { const it = parseItem(p); addPantry({ name: it.name, qty: it.qty ?? 1, unit: it.unit }); });
    refresh();
    toast(parts.length > 1 ? `${parts.length} Artikel im Vorrat` : 'Im Vorrat gespeichert');
    el.querySelector('#pantry-quick')?.focus();
  });
}
