import { state, save, uid } from '../store.js';
import { esc, today, addDays, DOW_LONG, fmtDate, on } from '../util.js';
import { openSheet, formSheet, toast, withUndo, tip, redrawAround } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { allRecipes, MEAL_SLOTS, recipeById, slotOf } from '../data/recipes.js';
import { weekKey, getWeek, regenerateWeek, swapMeal, dayTotals, addRecipeToList, addWeekToList, toggleFavorite, weekDates, toggleEaten, isEaten, dayBalance, addExtra } from '../services/meals.js';
import { fmtQty, parseItem, guessCategory } from '../services/shopping.js';
import { openCookMode } from './cookmode.js';

let offset = 0;   // Wochen-Versatz
let tab = 'today';
let rq = '';      // Rezeptsuche
let rf = 'all';   // Rezeptfilter
const RFILTERS = { all: ['Alle', () => true], veg: ['Vegetarisch', r => r.veg], quick: ['Schnell (bis 15 Min.)', r => r.time <= 15], high: ['40 g+ Protein', r => r.protein >= 40], light: ['Unter 450 kcal', r => r.kcal < 450], fav: ['Favoriten', r => state.meals.favorites.includes(r.id)] };

const slotBadge = s => badge(s.icon, s.tone).replace('class="ib', 'class="ib lg');

export function render(el) {
  el.innerHTML = `
    <div class="page-head"><div><h1>Essen</h1><p class="sub">Proteinreich · Ziel ${state.meals.goalProtein} g Protein am Tag</p></div></div>
    ${tip('meals', '<b>Heute</b>: abhaken, was du gegessen hast. <b>Wochenplan</b>: mit dem Misch-Symbol ein Gericht tauschen, mit einem Tipp alle Zutaten auf die Einkaufsliste. <b>Rezepte</b>: eigene Rezepte anlegen.')}
    <div class="seg" style="margin-bottom:14px">${[['today', 'Heute'], ['plan', 'Wochenplan'], ['recipes', 'Rezepte']].map(([t, l]) => `<button data-tab="${t}" class="${tab === t ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${tab === 'today' ? todayView() : tab === 'plan' ? planView() : recipesView()}`;
  bind(el);
}

// ---------- Heute: abhaken & Bilanz ----------
function ring(value, goal, label, sub) {
  const pct = Math.min(1, goal ? value / goal : 0);
  const r = 42, c = 2 * Math.PI * r;
  return `<div class="ring"><svg viewBox="0 0 100 100" width="112" height="112"><circle cx="50" cy="50" r="${r}" class="ring-bg"/>
    <circle cx="50" cy="50" r="${r}" class="ring-fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}"/></svg>
    <div class="ring-t"><b>${value}</b><span>${esc(label)}</span></div><div class="meta" style="text-align:center">${esc(sub)}</div></div>`;
}

function todayView() {
  const k = today();
  const plan = getWeek();
  const idx = (new Date().getDay() + 6) % 7;
  const bal = dayBalance(k);
  const extras = state.meals.extra[k] || [];
  return `
    <section class="card" style="margin-bottom:14px">
      <div class="rings">
        ${ring(bal.protein, state.meals.goalProtein, 'g Protein', `Ziel ${state.meals.goalProtein} g`)}
        ${ring(bal.kcal, state.meals.goalKcal, 'kcal', `Ziel ${state.meals.goalKcal} kcal`)}
      </div>
      <p class="small muted" style="text-align:center;margin:10px 0 0">Hake ab, was du gegessen hast. ${bal.protein >= state.meals.goalProtein ? '<b style="color:var(--good-t)">Proteinziel erreicht.</b>' : `Noch ${Math.max(0, state.meals.goalProtein - bal.protein)} g bis zum Ziel.`}</p>
      ${gapHint(plan[idx], k, bal)}
    </section>
    <section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>${badge('utensils', 'orange')}Mahlzeiten heute</h2><span class="muted small">${DOW_LONG[idx]}</span></div>
      <div class="meal-day">${MEAL_SLOTS.map(s => { const r = recipeById(plan[idx][s.key]); if (!r) return ''; const done = isEaten(k, s.key); return `
        <div class="meal ${done ? 'eaten' : ''}" data-open="${r.id}">
          ${slotBadge(s)}
          <div class="grow"><div class="meta small muted">${s.label}</div><div class="title" style="font-weight:600">${esc(r.name)}</div>
            <div class="macro"><span><b>${r.protein}</b> g Protein</span><span>${r.kcal} kcal</span></div></div>
          <input type="checkbox" class="check big" data-eat="${s.key}" ${done ? 'checked' : ''} aria-label="${s.label} gegessen">
        </div>`; }).join('')}</div>
    </section>
    <section class="card">
      <div class="card-head"><h2>${badge('plus', 'green')}Extra gegessen</h2><button class="btn ghost sm" data-extra>${icon('plus', 15)} Eintrag</button></div>
      <div class="row" style="gap:6px;margin-bottom:${extras.length ? 8 : 0}px">
        ${[['Protein-Shake', 25, 120], ['Skyr (250 g)', 27, 160], ['2 Eier', 13, 150], ['Proteinriegel', 20, 200]].map(([n, p, kc]) => `<button class="chip" style="border:0;cursor:pointer" data-preset="${esc(n)}|${p}|${kc}">+ ${esc(n)}</button>`).join('')}
      </div>
      ${extras.length ? `<ul class="list">${extras.map((x, i) => `<li><div class="grow"><div class="title">${esc(x.name)}</div><div class="meta">${x.protein} g Protein · ${x.kcal || 0} kcal</div></div>
        <button class="icon-btn" data-delextra="${i}" aria-label="Entfernen">${icon('x', 16)}</button></li>`).join('')}</ul>` : ''}
    </section>`;
}

// ---------- Wochenplan ----------
function planView() {
  const wk = weekKey(addDays(new Date(), offset * 7));
  const plan = getWeek(wk);
  const dates = weekDates(wk);
  const k = today();
  const goal = state.meals.goalProtein;
  return `
    <section class="card" style="margin-bottom:14px">
      <div class="card-head"><button class="icon-btn" data-week="-1" aria-label="Vorherige Woche">${icon('left')}</button>
        <h2>${offset === 0 ? 'Diese Woche' : offset === 1 ? 'Nächste Woche' : offset === -1 ? 'Letzte Woche' : 'Woche'} <span class="muted small">${fmtDate(dates[0], { day: 'numeric', month: 'short' })} – ${fmtDate(dates[6], { day: 'numeric', month: 'short' })}</span></h2>
        <button class="icon-btn" data-week="1" aria-label="Nächste Woche">${icon('right')}</button></div>
      <div class="row">
        <button class="btn" data-addweek>${icon('cart', 17)} Ganze Woche auf die Liste</button>
        ${offset === 0 ? '<button class="btn ghost" data-addrest>Nur ab heute</button>' : ''}
        <button class="btn ghost" data-regen>${icon('shuffle', 17)} Neu mischen</button>
        <span class="spacer"></span>
        <label class="row nowrap small muted">Portionen <input type="number" min="1" max="8" value="${state.meals.servings}" data-servings style="width:64px;padding:6px 8px"></label>
      </div>
    </section>
    <div class="grid cols-2">${dates.map((d, i) => {
      const tot = dayTotals(plan[i]);
      return `<section class="card ${d === k ? 'is-today' : ''}">
        <div class="card-head"><h2>${DOW_LONG[i]} <span class="muted small">${fmtDate(d, { day: 'numeric', month: 'short' })}</span></h2>
          <span class="chip ${tot.protein >= goal ? 'green' : ''}">${tot.protein} g Protein</span></div>
        <div class="meal-day">${MEAL_SLOTS.map(s => { const r = recipeById(plan[i][s.key]); return r ? `
          <div class="meal" data-open="${r.id}">
            ${slotBadge(s)}
            <div class="grow"><div class="meta small muted">${s.label} · ${r.time} Min.</div><div class="title" style="font-weight:600">${esc(r.name)}</div>
              <div class="macro"><span><b>${r.protein}</b> g P</span><span>${r.kcal} kcal</span></div></div>
            <button class="icon-btn" data-swap="${i}:${s.key}" title="Tauschen" aria-label="Gericht tauschen">${icon('shuffle', 18)}</button>
          </div>` : ''; }).join('')}</div>
        <div class="small muted" style="margin-top:8px">${tot.kcal} kcal · ${tot.carbs} g KH · ${tot.fat} g Fett</div>
      </section>`; }).join('')}</div>`;
}

// Reicht der Plan heute nicht fürs Proteinziel, passende Snacks vorschlagen
function gapHint(day, k, bal) {
  const planned = MEAL_SLOTS.reduce((a, sl) => a + (isEaten(k, sl.key) ? 0 : recipeById(day[sl.key])?.protein || 0), 0);
  const gap = state.meals.goalProtein - bal.protein - planned;
  if (gap < 10) return '';
  const ids = new Set(Object.values(day));
  const sug = allRecipes().filter(r => r.type === 'snack' && !ids.has(r.id)).sort((a, b) => Math.abs(a.protein - gap) - Math.abs(b.protein - gap)).slice(0, 3);
  return `<div class="gap-hint"><span class="small">Mit deinem Plan fehlen heute noch <b>${gap} g</b> Protein. Passt dazu:</span>
    <div class="chips" style="margin:6px 0 0">${sug.map(r => `<button class="chip" data-open="${r.id}">${esc(r.name)} · ${r.protein} g</button>`).join('')}</div></div>`;
}

// ---------- Rezepte ----------
function recipesView() {
  const favs = state.meals.favorites;
  const q = rq.trim().toLowerCase();
  const list = allRecipes()
    .filter(r => !q || r.name.toLowerCase().includes(q) || r.ingredients.some(i => i.name.toLowerCase().includes(q)))
    .filter(RFILTERS[rf][1])
    .sort((a, b) => (favs.includes(b.id) - favs.includes(a.id)) || b.protein - a.protein);
  return `
    <div class="row nowrap" style="margin-bottom:12px">
      <div class="searchbox" style="flex:1;margin:0">${icon('search', 17)}<input id="recipe-q" type="search" placeholder="Rezept oder Zutat suchen …" value="${esc(rq)}" autocomplete="off"></div>
      <button class="btn" data-newrecipe>${icon('plus', 17)} Eigenes</button>
    </div>
    <div class="chips">${Object.entries(RFILTERS).map(([k, [l, f]]) => `<button class="chip ${rf === k ? 'on' : ''}" data-rf="${k}">${l} <span style="opacity:.7">${allRecipes().filter(f).length}</span></button>`).join('')}</div>
    ${MEAL_SLOTS.map(s => { const rs = list.filter(r => r.type === s.key); return rs.length ? `<div class="group-label">${s.label}</div>
    <div class="grid cols-2" style="margin-bottom:8px">${rs.map(r => `
      <div class="meal card" data-open="${r.id}" style="padding:10px">
        ${slotBadge(s)}
        <div class="grow"><div class="title" style="font-weight:600">${esc(r.name)} ${favs.includes(r.id) ? `<span style="color:var(--warn-t)">${icon('star', 14)}</span>` : ''}${r.custom ? ' <span class="chip" style="padding:1px 7px">Eigenes</span>' : ''}</div>
        <div class="macro"><span><b>${r.protein}</b> g Protein</span><span>${r.kcal} kcal</span><span>${r.time} Min.</span></div></div>
      </div>`).join('')}</div>` : ''; }).join('') || '<div class="empty">Kein Rezept gefunden.</div>'}`;
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  const cur = () => weekKey(addDays(new Date(), offset * 7));
  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; refresh(); });
  on(el, 'click', '[data-week]', (e, t) => { offset += Number(t.dataset.week); refresh(); });
  on(el, 'click', '[data-open]', (e, t) => { if (!e.target.closest('[data-swap],[data-eat]')) openRecipe(t.dataset.open); });
  on(el, 'click', '[data-swap]', (e, t) => { const [d, s] = t.dataset.swap.split(':'); swapMeal(cur(), Number(d), s); refresh(); });
  on(el, 'click', '[data-regen]', () => { withUndo('Wochenplan neu gemischt', () => regenerateWeek(cur())); refresh(); });
  on(el, 'click', '[data-addweek]', () => { const n = addWeekToList(cur()); toast(`${n} Zutaten auf die Einkaufsliste gesetzt`); });
  on(el, 'click', '[data-addrest]', () => { const idx = (new Date().getDay() + 6) % 7; const n = addWeekToList(cur(), idx); toast(`${n} Zutaten ab heute hinzugefügt`); });
  on(el, 'change', '[data-servings]', (e, t) => { state.meals.servings = Math.max(1, Math.min(8, Number(t.value) || 1)); save(); refresh(); });
  on(el, 'change', '[data-eat]', (e, t) => { toggleEaten(today(), t.dataset.eat); refresh(); });
  on(el, 'click', '[data-preset]', (e, t) => { const [name, p, kc] = t.dataset.preset.split('|'); addExtra(today(), { name, protein: Number(p), kcal: Number(kc) }); refresh(); });
  on(el, 'click', '[data-delextra]', (e, t) => { withUndo('Entfernt', () => state.meals.extra[today()].splice(Number(t.dataset.delextra), 1)); refresh(); });
  on(el, 'click', '[data-extra]', () => formSheet('Extra gegessen', [
    { name: 'name', label: 'Was?', placeholder: 'z. B. Hähnchen-Wrap', autofocus: true, required: true },
    { type: 'row', fields: [{ name: 'protein', label: 'Protein (g)', type: 'number', value: '' }, { name: 'kcal', label: 'Kalorien', type: 'number', value: '' }] },
  ], d => { if (!d.name) return false; addExtra(today(), { name: d.name, protein: d.protein || 0, kcal: d.kcal || 0 }); refresh(); }, { submitLabel: 'Hinzufügen' }));
  on(el, 'input', '#recipe-q', (e, t) => { rq = t.value; redrawAround(el, render, t); });
  on(el, 'click', '[data-rf]', (e, t) => { rf = t.dataset.rf; refresh(); });
  on(el, 'click', '[data-newrecipe]', () => editRecipe(null));
}

export function openRecipe(id) {
  const r = recipeById(id);
  if (!r) return;
  const sv = state.meals.servings;
  const fav = state.meals.favorites.includes(id);
  const s = slotOf(r);
  openSheet(r.name, `
    <div class="row" style="margin-bottom:12px">
      <span class="chip green">${r.protein} g Protein</span><span class="chip gray">${r.kcal} kcal</span>
      <span class="chip gray">${r.carbs} g KH</span><span class="chip gray">${r.fat} g Fett</span><span class="chip gray">${r.time} Min.</span>${r.veg ? '<span class="chip green">Vegetarisch</span>' : ''}
    </div>
    <div class="group-label">Zutaten für ${sv} Portion${sv > 1 ? 'en' : ''}</div>
    <ul class="list">${r.ingredients.map(i => `<li><span class="grow">${esc(i.name)}</span><span class="muted">${esc(fmtQty(Math.round(i.qty * sv * 100) / 100, i.unit))}</span></li>`).join('')}</ul>
    ${r.steps.length ? `<div class="group-label">Zubereitung</div>
    <ol style="padding-left:20px;margin:6px 0">${r.steps.map(x => `<li style="margin-bottom:6px">${esc(x)}</li>`).join('')}</ol>` : ''}
    ${r.steps.length ? `<button class="btn cook-btn" data-cook>${icon('utensils', 17)} Kochmodus starten</button>` : ''}
    <p class="small muted">Nährwerte pro Portion, ungefähre Angaben.</p>
    <div class="actions">
      ${r.custom ? `<button class="btn plain" data-editr>Bearbeiten</button><span class="spacer"></span>` : ''}
      <button class="btn ghost" data-fav>${icon('star', 17)} <span>${fav ? 'Favorit' : 'Als Favorit'}</span></button>
      <button class="btn ghost" data-plan>${icon('calendar', 17)} Heute als ${esc(s.label)}</button>
      <button class="btn" data-addlist>${icon('cart', 17)} Zutaten auf die Liste</button>
    </div>`, {
    onMount(el, close) {
      el.querySelector('[data-addlist]').onclick = () => { const n = addRecipeToList(id); toast(`${n} Zutaten hinzugefügt`); close(); };
      const fb = el.querySelector('[data-fav]'); fb.onclick = () => { const on2 = toggleFavorite(id); fb.querySelector('span').textContent = on2 ? 'Favorit' : 'Als Favorit'; };
      el.querySelector('[data-plan]').onclick = () => {
        const plan = getWeek(); const idx = (new Date().getDay() + 6) % 7;
        plan[idx][r.type] = r.id; save(); toast(`Für heute eingeplant`); close();
      };
      el.querySelector('[data-editr]')?.addEventListener('click', () => { close(); editRecipe(r); });
      el.querySelector('[data-cook]')?.addEventListener('click', () => { close(); openCookMode(r, sv); });
    },
    onClose: () => { if (/^#\/(meals)?$/.test(location.hash) || location.hash === '') refresh(); },
  });
}

function editRecipe(r) {
  const isNew = !r;
  const x = r || { name: '', type: 'lunch', time: 20, kcal: '', protein: '', carbs: '', fat: '', ingredients: [], steps: [] };
  formSheet(isNew ? 'Eigenes Rezept' : 'Rezept bearbeiten', [
    { name: 'name', label: 'Name', value: x.name, autofocus: true, required: true },
    { type: 'row', fields: [
      { name: 'type', label: 'Mahlzeit', type: 'select', value: x.type, options: Object.fromEntries(MEAL_SLOTS.map(s => [s.key, s.label])) },
      { name: 'time', label: 'Zeit (Min.)', type: 'number', value: x.time },
    ] },
    { type: 'row', fields: [
      { name: 'protein', label: 'Protein (g)', type: 'number', value: x.protein },
      { name: 'kcal', label: 'Kalorien', type: 'number', value: x.kcal },
    ] },
    { type: 'row', fields: [
      { name: 'carbs', label: 'Kohlenhydrate (g)', type: 'number', value: x.carbs },
      { name: 'fat', label: 'Fett (g)', type: 'number', value: x.fat },
    ] },
    { name: 'ingredients', label: 'Zutaten pro Portion (eine pro Zeile)', type: 'textarea', value: x.ingredients.map(i => `${i.qty ?? ''} ${i.unit || ''} ${i.name}`.replace(/\s+/g, ' ').trim()).join('\n'), placeholder: '200 g Hähnchenbrust\n1 Stk Paprika\nReis' },
    { name: 'steps', label: 'Zubereitung (ein Schritt pro Zeile)', type: 'textarea', value: x.steps.join('\n') },
  ], d => {
    if (!d.name) return false;
    const data = {
      name: d.name, type: d.type, time: d.time || 0, protein: d.protein || 0, kcal: d.kcal || 0, carbs: d.carbs || 0, fat: d.fat || 0,
      ingredients: d.ingredients.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const p = parseItem(l); return { name: p.name, qty: p.qty ?? 1, unit: p.qty == null ? 'Stk' : p.unit, cat: guessCategory(p.name) }; }),
      steps: d.steps.split('\n').map(l => l.trim()).filter(Boolean),
      custom: true,
    };
    if (isNew) state.meals.custom.push({ id: 'c_' + uid(), ...data });
    else Object.assign(r, data);
    save(); refresh(); toast(isNew ? 'Rezept gespeichert, es kommt jetzt auch im Wochenplan vor' : 'Rezept gespeichert');
  }, { onDelete: isNew ? null : () => { state.meals.custom = state.meals.custom.filter(c => c !== r); save(); refresh(); } });
}
