// Wochen-Essensplan
import { state, save } from '../store.js';
import { allRecipes, recipeById, MEAL_SLOTS } from '../data/recipes.js';
import { dkey, startOfWeek, addDays } from '../util.js';
import { addIngredients } from './shopping.js';

export const weekKey = (d = new Date()) => dkey(startOfWeek(d));

function seeded(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}

function pick(type, rnd, used, exclude) {
  const favs = state.meals.favorites;
  let pool = allRecipes().filter(r => r.type === type && r.id !== exclude);
  const fresh = pool.filter(r => !used.has(r.id));
  if (fresh.length) pool = fresh;
  // Favoriten doppelt gewichten
  const weighted = pool.flatMap(r => favs.includes(r.id) ? [r, r] : [r]);
  const r = weighted[Math.floor(rnd() * weighted.length)];
  used.add(r.id);
  return r.id;
}

export function generateWeek(wk, salt = '') {
  const rnd = seeded(wk + salt);
  const plan = {};
  const used = { breakfast: new Set(), lunch: new Set(), dinner: new Set(), snack: new Set() };
  for (let d = 0; d < 7; d++) {
    plan[d] = {};
    for (const s of MEAL_SLOTS) plan[d][s.key] = pick(s.key, rnd, used[s.key]);
  }
  return plan;
}

export function getWeek(wk = weekKey()) {
  const have = state.meals.plans[wk];
  if (have) {
    // Ein gelöschtes eigenes Rezept hinterließ eine Lücke, die sich nicht mehr füllen ließ: neues Gericht einsetzen
    let fixed = false;
    for (let d = 0; d < 7; d++) for (const s of MEAL_SLOTS) {
      const day = (have[d] ||= {});
      if (!recipeById(day[s.key])) { day[s.key] = pick(s.key, seeded(wk + d + s.key), new Set(Object.values(have).map(p => p?.[s.key])), day[s.key]); fixed = true; }
    }
    if (fixed) save();
    return have;
  }
  const plan = state.meals.plans[wk] = generateWeek(wk);
  // Alte Pläne aufräumen (nur 8 Wochen behalten). Eine sehr alte Woche fliegt dabei gleich wieder raus, deshalb hier zurückgeben
  const keys = Object.keys(state.meals.plans).sort();
  while (keys.length > 8) delete state.meals.plans[keys.shift()];
  save();
  return plan;
}

export function regenerateWeek(wk) {
  state.meals.plans[wk] = generateWeek(wk, String(Date.now()));
  save();
}

export function swapMeal(wk, day, slot) {
  const plan = getWeek(wk);
  const current = plan[day][slot];
  const used = new Set(Object.values(plan).map(p => p[slot]));
  plan[day][slot] = pick(slot, Math.random, used, current);
  save();
}

export function todaysMeals() {
  const plan = getWeek();
  const idx = (new Date().getDay() + 6) % 7;
  return MEAL_SLOTS.map(s => ({ slot: s, recipe: recipeById(plan[idx][s.key]) })).filter(x => x.recipe);
}

export function dayTotals(dayPlan) {
  return MEAL_SLOTS.reduce((t, s) => {
    const r = recipeById(dayPlan[s.key]);
    if (r) { t.kcal += r.kcal; t.protein += r.protein; t.carbs += r.carbs; t.fat += r.fat; }
    return t;
  }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
}

export function addRecipeToList(id, servings = state.meals.servings) {
  const r = recipeById(id);
  return addIngredients(r.ingredients, servings);
}

export function addWeekToList(wk, fromDay = 0) {
  const plan = getWeek(wk);
  const all = [];
  for (let d = fromDay; d < 7; d++) for (const s of MEAL_SLOTS) {
    const r = recipeById(plan[d][s.key]);
    if (r) all.push(...r.ingredients);
  }
  return addIngredients(all, state.meals.servings);
}

export function toggleFavorite(id) {
  const f = state.meals.favorites;
  const i = f.indexOf(id);
  if (i >= 0) f.splice(i, 1); else f.push(id);
  save();
  return i < 0;
}

// Gegessen abhaken & Protein-Bilanz
export function toggleEaten(k, slot) {
  const e = (state.meals.eaten[k] ||= {});
  e[slot] = !e[slot];
  // nur 60 Tage aufheben
  const keys = Object.keys(state.meals.eaten).sort();
  while (keys.length > 60) delete state.meals.eaten[keys.shift()];
  save();
}
export const isEaten = (k, slot) => !!state.meals.eaten[k]?.[slot];

export function dayBalance(k) {
  const plan = getWeek(weekKey(new Date(k + 'T12:00')));
  const idx = (new Date(k + 'T12:00').getDay() + 6) % 7;
  let protein = 0, kcal = 0, planned = 0;
  for (const s of MEAL_SLOTS) {
    const r = recipeById(plan[idx][s.key]);
    if (!r) continue;
    planned += r.protein;
    if (isEaten(k, s.key)) { protein += r.protein * 1; kcal += r.kcal; }
  }
  for (const x of state.meals.extra[k] || []) { protein += x.protein || 0; kcal += x.kcal || 0; }
  return { protein: Math.round(protein), kcal: Math.round(kcal), planned };
}

export function addExtra(k, entry) {
  (state.meals.extra[k] ||= []).push(entry);
  const keys = Object.keys(state.meals.extra).sort();
  while (keys.length > 60) delete state.meals.extra[keys.shift()];
  save();
}

export const weekDates = wk => [...Array(7)].map((_, i) => dkey(addDays(new Date(wk + 'T00:00'), i)));
