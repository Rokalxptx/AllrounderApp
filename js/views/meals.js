import { state, save } from '../store.js';
import { esc, today, dkey, addDays, parseKey, DOW_LONG, fmtDate, on } from '../util.js';
import { openSheet, toast } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { RECIPES, MEAL_SLOTS, recipeById, slotOf } from '../data/recipes.js';
import { weekKey, getWeek, regenerateWeek, swapMeal, dayTotals, addRecipeToList, addWeekToList, toggleFavorite, weekDates } from '../services/meals.js';
import { fmtQty } from '../services/shopping.js';

let offset = 0;   // Wochen-Versatz
let tab = 'plan';

export function render(el) {
  const wk = weekKey(addDays(new Date(), offset * 7));
  const plan = getWeek(wk);
  const dates = weekDates(wk);
  const k = today();
  const goal = state.meals.goalProtein;

  el.innerHTML = `
    <div class="page-head"><div><h1>Essensplan</h1><p class="sub">Proteinreich · ${state.meals.servings} Portion${state.meals.servings > 1 ? 'en' : ''}</p></div>
      <div class="seg">${[['plan', 'Woche'], ['recipes', 'Rezepte']].map(([t, l]) => `<button data-tab="${t}" class="${tab === t ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    ${tab === 'plan' ? `
      <section class="card" style="margin-bottom:14px">
        <div class="card-head"><button class="icon-btn" data-week="-1" aria-label="Vorherige Woche">${icon('left')}</button>
          <h2>${offset === 0 ? 'Diese Woche' : offset === 1 ? 'Nächste Woche' : offset === -1 ? 'Letzte Woche' : ''} <span class="muted small">${fmtDate(dates[0], { day: 'numeric', month: 'short' })} – ${fmtDate(dates[6], { day: 'numeric', month: 'short' })}</span></h2>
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
        return `<section class="card" ${d === k ? 'style="outline:2px solid var(--accent)"' : ''}>
          <div class="card-head"><h2>${DOW_LONG[i]} <span class="muted small">${fmtDate(d, { day: 'numeric', month: 'short' })}</span></h2>
            <span class="chip ${tot.protein >= goal ? 'green' : ''}">${tot.protein} g Protein</span></div>
          <div class="meal-day">${MEAL_SLOTS.map(s => { const r = recipeById(plan[i][s.key]); return r ? `
            <div class="meal" data-open="${r.id}">
              ${badge(s.icon, s.tone).replace('class="ib', 'class="ib lg')}
              <div class="grow" style="min-width:0"><div class="meta small muted">${s.label} · ${r.time} Min.</div><div class="title" style="font-weight:600">${esc(r.name)}</div>
                <div class="macro"><span><b>${r.protein}</b> g P</span><span>${r.kcal} kcal</span></div></div>
              <button class="icon-btn" data-swap="${i}:${s.key}" title="Tauschen" aria-label="Gericht tauschen">${icon('shuffle', 18)}</button>
            </div>` : ''; }).join('')}</div>
          <div class="small muted" style="margin-top:8px">${tot.kcal} kcal · ${tot.carbs} g KH · ${tot.fat} g Fett</div>
        </section>`; }).join('')}</div>`
    : recipesList()}`;
  bind(el, wk, dates);
}

function recipesList() {
  const favs = state.meals.favorites;
  const sorted = [...RECIPES].sort((a, b) => (favs.includes(b.id) - favs.includes(a.id)));
  return MEAL_SLOTS.map(s => `<div class="group-label">${s.label}</div>
    <div class="grid cols-2" style="margin-bottom:8px">${sorted.filter(r => r.type === s.key).map(r => `
      <div class="meal card" data-open="${r.id}" style="padding:10px">
        ${badge(s.icon, s.tone).replace('class="ib', 'class="ib lg')}
        <div class="grow"><div class="title" style="font-weight:600">${esc(r.name)} ${favs.includes(r.id) ? `<span style="color:var(--warn)">${icon('star', 14)}</span>` : ''}</div>
        <div class="macro"><span><b>${r.protein}</b> g Protein</span><span>${r.kcal} kcal</span><span>${r.time} Min.</span></div></div>
      </div>`).join('')}</div>`).join('');
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  const cur = () => { const wk = weekKey(addDays(new Date(), offset * 7)); return { wk, dates: weekDates(wk) }; };
  on(el, 'click', '[data-tab]', (e, t) => { tab = t.dataset.tab; refresh(); });
  on(el, 'click', '[data-week]', (e, t) => { offset += Number(t.dataset.week); refresh(); });
  on(el, 'click', '[data-open]', (e, t) => { if (!e.target.closest('[data-swap]')) openRecipe(t.dataset.open); });
  on(el, 'click', '[data-swap]', (e, t) => { const [d, s] = t.dataset.swap.split(':'); swapMeal(cur().wk, Number(d), s); refresh(); });
  on(el, 'click', '[data-regen]', () => { if (confirm('Wochenplan neu zusammenstellen?')) { regenerateWeek(cur().wk); refresh(); } });
  on(el, 'click', '[data-addweek]', () => { const n = addWeekToList(cur().wk); toast(`${n} Zutaten auf die Einkaufsliste gesetzt`); });
  on(el, 'click', '[data-addrest]', () => { const idx = (new Date().getDay() + 6) % 7; const n = addWeekToList(cur().wk, idx); toast(`${n} Zutaten ab heute hinzugefügt`); });
  on(el, 'change', '[data-servings]', (e, t) => { state.meals.servings = Math.max(1, Math.min(8, Number(t.value) || 1)); save(); refresh(); });
}

export function openRecipe(id) {
  const r = recipeById(id);
  const sv = state.meals.servings;
  const fav = state.meals.favorites.includes(id);
  openSheet(r.name, `
    <div class="row" style="margin-bottom:12px">
      <span class="chip green">${r.protein} g Protein</span><span class="chip">${r.kcal} kcal</span>
      <span class="chip">${r.carbs} g KH</span><span class="chip">${r.fat} g Fett</span><span class="chip">${r.time} Min.</span>
    </div>
    <div class="group-label">Zutaten für ${sv} Portion${sv > 1 ? 'en' : ''}</div>
    <ul class="list">${r.ingredients.map(i => `<li><span class="grow">${esc(i.name)}</span><span class="muted">${esc(fmtQty(Math.round(i.qty * sv * 100) / 100, i.unit))}</span></li>`).join('')}</ul>
    <div class="group-label">Zubereitung</div>
    <ol style="padding-left:20px;margin:6px 0">${r.steps.map(s => `<li style="margin-bottom:6px">${esc(s)}</li>`).join('')}</ol>
    <p class="small muted">Nährwerte pro Portion, ungefähre Angaben.</p>
    <div class="actions">
      <button class="btn ghost" data-fav>${icon('star', 17)} <span>${fav ? 'Favorit' : 'Als Favorit'}</span></button>
      <button class="btn" data-addlist>${icon('cart', 17)} Zutaten auf die Liste</button>
    </div>`, {
    onMount(el, close) {
      el.querySelector('[data-addlist]').onclick = () => { const n = addRecipeToList(id); toast(`${n} Zutaten hinzugefügt`); close(); };
      const fb = el.querySelector('[data-fav]'); fb.onclick = () => { const on2 = toggleFavorite(id); fb.querySelector('span').textContent = on2 ? 'Favorit' : 'Als Favorit'; };
    },
    onClose: () => { if (location.hash.startsWith('#/meals')) refresh(); },
  });
}
