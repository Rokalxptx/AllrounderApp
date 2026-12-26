import { save } from '../store.js';
import { esc, on, fmtNum } from '../util.js';
import { formSheet, toast, tip, openSheet } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { G, yearProgress, pct, pace, addGoal, bump, toggleGoal, goalYears } from '../services/goals.js';

let thisYear = new Date().getFullYear(), year = thisYear;
const nowYear = () => new Date().getFullYear();
const n = v => fmtNum(v, Number.isInteger(v) ? 0 : 1);

export function render(el) {
  const y = new Date().getFullYear();
  if (y !== thisYear) { if (year === thisYear) year = y; thisYear = y; } // Silvester bei offener App
  const years = goalYears();
  if (!years.includes(year)) year = new Date().getFullYear();
  const all = G().filter(g => g.year === year);
  const open = all.filter(g => !g.done), done = all.filter(g => g.done);
  const yp = yearProgress(year);
  const carry = year >= nowYear() ? G().filter(g => g.year === year - 1 && !g.done && !G().some(x => x.year === year && x.title === g.title)) : [];
  const avg = all.length ? all.reduce((a, g) => a + pct(g), 0) / all.length : 0;
  const nowY = new Date().getFullYear();
  const yearChips = [...new Set([...years, ...(new Date().getMonth() >= 10 ? [nowY + 1] : [])])];
  el.innerHTML = `<div class="page-head"><div><h1>Ziele ${year}</h1><p class="sub">${year === nowY ? `Das Jahr ist zu ${Math.round(yp * 100)} % vorbei` : year > nowY ? 'Plane dein nächstes Jahr' : 'Rückblick'}</p></div>
      <button class="btn sm" data-gnew>${icon('plus', 15)} Neues Ziel</button></div>
    ${yearChips.length > 1 ? `<div class="chips">${yearChips.map(y => `<button class="chip ${y === year ? 'on' : ''}" data-gyear="${y}">${y}</button>`).join('')}</div>` : ''}
    ${tip('goals', 'Ziele mit Zahl (z. B. <b>„24 Bücher lesen“</b> oder <b>„100 Trainings“</b>) zählst du mit + hoch. Der Strich in der Leiste zeigt, wo du jetzt stehen müsstest, um das Ziel bis Jahresende zu schaffen.')}
    ${all.length ? `<div class="kpi-tiles" style="margin-bottom:14px">
      <div class="card"><div class="meta">Geschafft</div><div class="kpi">${done.length} / ${all.length}</div><span class="small muted">Ziele</span></div>
      <div class="card"><div class="meta">Fortschritt</div><div class="kpi">${Math.round(avg * 100)} %</div><span class="small muted">im Schnitt</span></div></div>` : ''}
    ${open.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('goal', 'green')}Offen</h2></div><ul class="list goal-list">${open.map(g => goalRow(g, yp)).join('')}</ul></section>` : ''}
    ${done.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('check', 'green')}Erreicht</h2></div><ul class="list goal-list">${done.map(g => goalRow(g, yp)).join('')}</ul></section>` : ''}
    ${carry.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('repeat', 'amber')}Aus ${year - 1} offen</h2></div>
      <p class="small muted" style="margin:-4px 0 10px">${carry.map(g => esc(g.title)).join(' · ')}</p>
      <button class="btn" data-gcarry>${icon('plus', 15)} ${carry.length === 1 ? 'Ziel' : `${carry.length} Ziele`} nach ${year} übernehmen</button></section>` : ''}
    ${!all.length ? `<section class="card"><div class="empty empty-cta">Noch keine Ziele für ${year}. Was möchtest du dieses Jahr schaffen?
      <div class="chips" style="margin:0;flex-wrap:wrap">${['12 Bücher lesen', '100 Trainings', '500 km laufen', 'Führerschein machen', '1000 € sparen'].map(x => `<button class="chip" data-gidea="${esc(x)}">${icon('plus', 13)} ${esc(x)}</button>`).join('')}</div></div></section>` : ''}`;
  bind(el);
}

function goalRow(g, yp) {
  const p = pct(g), pc = pace(g);
  if (g.kind === 'check') return `<li><input type="checkbox" class="check" data-gcheck="${g.id}" ${g.done ? 'checked' : ''} aria-label="${esc(g.title)}"><div class="grow" data-gedit="${g.id}" style="cursor:pointer"><div class="title">${esc(g.title)}</div>${g.done && g.doneAt ? `<div class="meta">geschafft am ${new Date(g.doneAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}</div>` : ''}</div></li>`;
  return `<li class="goal"><div class="grow" data-gedit="${g.id}" style="cursor:pointer">
      <div class="row nowrap"><span class="grow title">${esc(g.title)}</span><b>${n(g.progress || 0)} / ${n(g.target)}${g.unit ? ' ' + esc(g.unit) : ''}</b></div>
      <div class="bar goal-bar ${g.done ? 'done' : ''}"><i style="width:${p * 100}%"></i>${!g.done && g.year === new Date().getFullYear() ? `<em style="left:${yp * 100}%"></em>` : ''}</div>
      <div class="meta">${g.done ? 'Erreicht!' : pc === 'ahead' ? '<span class="up">Im Plan</span>' : pc === 'behind' ? `<span class="down">${n(Math.max(0, Math.ceil(g.target * yp - (g.progress || 0))))} hinter dem Plan</span>` : `${Math.round(p * 100)} %`}</div></div>
    <div class="stepper"><button class="icon-btn" data-gstep="${g.id}:-1" aria-label="Eins weniger">${icon('minus', 16)}</button><button class="icon-btn add" data-gstep="${g.id}:1" aria-label="Eins mehr">${icon('plus', 16)}</button></div></li>`;
}

function parseIdea(t) {
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(\S+)?/);
  return m ? { title: t, target: Number(m[1].replace(',', '.')), unit: m[2] || '' } : { title: t, target: null, unit: '' };
}

export function editGoal(g, preset) {
  const isNew = !g;
  const nowY = new Date().getFullYear();
  formSheet(isNew ? 'Neues Ziel' : 'Ziel bearbeiten', [
    { name: 'title', label: 'Ziel', value: g?.title || preset?.title || '', placeholder: 'z. B. 24 Bücher lesen', required: true, autofocus: isNew && !preset },
    { type: 'row', fields: [
      { name: 'target', label: 'Zielwert (optional)', type: 'number', step: 'any', value: g?.target ?? preset?.target ?? '', placeholder: 'z. B. 24' },
      { name: 'unit', label: 'Einheit', value: g?.unit ?? preset?.unit ?? '', placeholder: 'z. B. Bücher' },
    ] },
    ...(g?.kind === 'count' ? [{ name: 'progress', label: 'Aktueller Stand', type: 'number', step: 'any', value: g.progress ?? 0 }] : []),
    { name: 'year', label: 'Jahr', type: 'select', value: g?.year || year, options: Object.fromEntries([...new Set([g?.year || year, nowY - 1, nowY, nowY + 1])].sort().map(y => [y, String(y)])) },
  ], d => {
    if (!d.title) return false;
    const target = d.target > 0 ? d.target : null;
    if (isNew) { addGoal({ title: d.title, target, unit: d.unit, year: Number(d.year) }); year = Number(d.year); }
    else {
      Object.assign(g, { title: d.title, target, unit: d.unit, year: Number(d.year), kind: target ? 'count' : 'check' });
      if (target && d.progress != null) { g.progress = Math.max(0, d.progress); g.done = g.progress >= target; g.doneAt = g.done ? (g.doneAt || Date.now()) : null; }
      save();
    }
    refresh();
  }, { submitLabel: isNew ? 'Ziel anlegen' : 'Speichern', onDelete: isNew ? null : () => { const i = G().findIndex(x => x.id === g.id); if (i >= 0) G().splice(i, 1); save(); refresh(); },
    extra: '<p class="small muted">Ohne Zielwert wird es ein Ziel zum Abhaken, z. B. „Führerschein machen“.</p>' });
}

function celebrate(g) {
  openSheet('Ziel erreicht', `<div class="celebrate">${badge('goal', 'green').replace('class="ib', 'class="ib lg')}<h2>${esc(g.title)}</h2><p class="muted">Stark gemacht. Dieses Ziel ist geschafft.</p><button class="btn" data-close style="margin-top:8px">Weiter</button></div>`, {
    onMount(el, close) { el.querySelector('[data-close]').onclick = close; },
  });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-gnew]', () => editGoal(null));
  on(el, 'click', '[data-gcarry]', () => {
    const list = G().filter(g => g.year === year - 1 && !g.done && !G().some(x => x.year === year && x.title === g.title));
    for (const g of list) addGoal({ title: g.title, year, target: g.target, unit: g.unit });
    toast(`${list.length === 1 ? 'Ziel' : `${list.length} Ziele`} übernommen, Fortschritt startet bei 0`); refresh();
  });
  on(el, 'click', '[data-gidea]', (e, t) => editGoal(null, parseIdea(t.dataset.gidea)));
  on(el, 'click', '[data-gyear]', (e, t) => { year = Number(t.dataset.gyear); refresh(); });
  on(el, 'click', '[data-gedit]', (e, t) => { const g = G().find(x => x.id === t.dataset.gedit); if (g) editGoal(g); });
  on(el, 'click', '[data-gstep]', (e, t) => {
    const [id, d] = t.dataset.gstep.split(':');
    const g = G().find(x => x.id === id); if (!g) return;
    const reached = bump(g, Number(d));
    refresh();
    if (reached) celebrate(g);
  });
  on(el, 'change', '[data-gcheck]', (e, t) => {
    const g = G().find(x => x.id === t.dataset.gcheck); if (!g) return;
    const nowDone = toggleGoal(g);
    setTimeout(refresh, 200);
    if (nowDone) toast(`Geschafft: ${g.title}`);
  });
}
