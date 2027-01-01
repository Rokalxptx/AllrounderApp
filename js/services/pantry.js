// Vorrat: {id, name, qty, min, unit, category, expiry}
import { state, save, uid } from '../store.js';
import { daysUntil } from '../util.js';
import { guessCategory, addItem, convert, round } from './shopping.js';

export const P = () => state.pantry;
const normU = u => (u || '').replace(/^Stk$/i, '');
export const low = i => i.min != null && (i.qty ?? 0) <= i.min;
export const expiresIn = i => i.expiry ? daysUntil(i.expiry) : null;
export const expiringSoon = (days = 3) => P().filter(i => i.expiry && (i.qty ?? 1) > 0 && daysUntil(i.expiry) <= days).sort((a, b) => a.expiry.localeCompare(b.expiry));

export function addPantry({ name, qty = 1, min = null, unit = '', category, expiry = '' }) {
  const ex = P().find(i => i.name.toLowerCase() === name.toLowerCase() && (i.unit || '') === (unit || ''));
  if (ex) { ex.qty = round((ex.qty || 0) + (qty ?? 1)); if (expiry) ex.expiry = expiry; save(); return ex; }
  const i = { id: uid(), name, qty: qty ?? 1, min, unit, category: category || guessCategory(name), expiry };
  P().push(i); save();
  return i;
}

// Auf die Einkaufsliste: bis zum Mindestbestand auffüllen (mindestens 1)
export function restock(i) {
  const need = i.min != null ? Math.max(1, i.min - (i.qty || 0) + 1) : 1;
  const onList = state.shopping.find(s => !s.done && s.name.toLowerCase() === i.name.toLowerCase());
  if (onList) return false;
  addItem({ name: i.name, qty: need, unit: i.unit || '', category: i.category });
  save();
  return true;
}

// Wie viel ein Einkauf in der Einheit des Vorrats ist. Passt die Einheit nicht zusammen, zählt er als eins
function amountFor(i, item) {
  const n = item.qty ? convert(item.qty, normU(item.unit), normU(i.unit)) : null;
  return n ?? 1;
}
// Beim Abhaken im Einkauf: passenden Vorrat auffüllen
export function stockFromShopping(item) {
  const i = P().find(x => x.name.toLowerCase() === item.name.toLowerCase());
  if (!i) return null;
  i.qty = round((i.qty || 0) + amountFor(i, item));
  save();
  return i;
}
export function unstockFromShopping(item) {
  const i = P().find(x => x.name.toLowerCase() === item.name.toLowerCase());
  if (!i) return;
  i.qty = Math.max(0, round((i.qty || 0) - amountFor(i, item)));
  save();
}
