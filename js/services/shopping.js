// Einkaufsliste: Kategorien erkennen, Duplikate zusammenführen
import { state, save, uid } from '../store.js';

export const CATEGORIES = ['Obst & Gemüse', 'Brot & Backwaren', 'Milchprodukte', 'Fleisch & Fisch', 'Tiefkühl', 'Vorrat', 'Gewürze', 'Getränke', 'Süßes & Snacks', 'Drogerie & Haushalt', 'Sonstiges'];
export const CAT_ICON = { 'Obst & Gemüse': ['leaf', 'green'], 'Brot & Backwaren': ['wheat', 'amber'], 'Milchprodukte': ['milk', 'blue'], 'Fleisch & Fisch': ['fish', 'red'], 'Tiefkühl': ['snow', 'blue'], 'Vorrat': ['box', 'amber'], 'Gewürze': ['sparkle', 'violet'], 'Getränke': ['cup', 'blue'], 'Süßes & Snacks': ['cookie', 'pink'], 'Drogerie & Haushalt': ['spray', 'violet'], 'Sonstiges': ['bag', 'gray'] };

const KEYWORDS = {
  'Obst & Gemüse': 'apfel banane birne beere erdbeer himbeer heidelbeer traube zitrone limette orange mandarine kiwi mango ananas avocado tomate gurke paprika zucchini aubergine brokkoli blumenkohl spinat salat rucola karotte möhre kartoffel süßkartoffel zwiebel knoblauch lauch porree sellerie pilz champignon kräuter petersilie schnittlauch basilikum ingwer kohl kürbis spargel radieschen obst gemüse',
  'Brot & Backwaren': 'brot brötchen toast wrap tortilla baguette croissant bagel semmel',
  'Milchprodukte': 'milch joghurt skyr quark käse feta mozzarella parmesan cheddar butter sahne frischkäse hüttenkäse ei eier tofu kefir buttermilch schmand',
  'Fleisch & Fisch': 'hähnchen huhn pute rind schwein hack steak wurst schinken salami lachs thunfisch fisch kabeljau garnele shrimp aufschnitt speck fleisch',
  'Tiefkühl': 'tk tiefkühl pizza eis gefroren',
  'Vorrat': 'reis nudeln pasta spaghetti mehl zucker haferflocken müsli linsen bohnen kichererbsen dose konserve öl olivenöl rapsöl speiseöl sonnenblumenöl essig sauce soße senf ketchup mayo honig marmelade nuss mandel erdnuss chia quinoa couscous protein brühe',
  'Gewürze': 'salz pfeffer paprikapulver curry zimt oregano kreuzkümmel gewürz chili',
  'Getränke': 'wasser saft cola limo kaffee tee bier wein sprudel getränk',
  'Süßes & Snacks': 'schokolade chips keks kekse gummibärchen riegel süß snack',
  'Drogerie & Haushalt': 'shampoo duschgel zahnpasta zahnbürste deo seife toilettenpapier klopapier küchenrolle spülmittel waschmittel müllbeutel taschentücher creme rasierer',
};

export function guessCategory(name) {
  const n = name.toLowerCase();
  if (/\b(tk|tiefkühl)\b|\(tk\)/.test(n)) return 'Tiefkühl';
  const tokens = n.split(/[^a-zäöüß]+/).filter(Boolean);
  const lists = Object.entries(KEYWORDS).map(([cat, words]) => [cat, words.split(' ')]);
  // Erst ganze Wörter („Reis“ ist kein „Ei“), dann längere Wortteile („Hähnchenbrust“)
  for (const [cat, words] of lists) if (words.some(w => tokens.includes(w))) return cat;
  for (const [cat, words] of lists) if (words.some(w => w.length >= 4 && n.includes(w))) return cat;
  return 'Sonstiges';
}

// Parst Eingaben wie "2 kg Kartoffeln", "500g Hack", "Milch x2"
export function parseItem(text) {
  let t = text.trim(), qty = null, unit = '';
  const U = 'kg|g|l|liter|ml|stk|stück|pck|packung|packungen|dose|dosen|bund|el|tl|flasche|flaschen|becher|glas|gläser|beutel|tüte|tüten|kasten|kästen|netz|tafel|tafeln';
  let m = t.match(new RegExp(`^(\\d+(?:[.,]\\d+)?)\\s*(?:[x×]|(${U})\\.?)?\\s+(.+)$`, 'i'));
  if (m) { qty = parseFloat(m[1].replace(',', '.')); unit = normUnit(m[2] || ''); t = m[3]; }
  else if ((m = t.match(/^(.+?)\s+(?:[x×]\s*(\d+)|(\d+)\s*[x×])$/i))) { t = m[1]; qty = Number(m[2] || m[3]); }
  else if ((m = t.match(new RegExp(`^(.+?)\\s+(\\d+(?:[.,]\\d+)?)\\s*(${U})$`, 'i')))) { t = m[1]; qty = parseFloat(m[2].replace(',', '.')); unit = normUnit(m[3]); }
  return { name: t.charAt(0).toUpperCase() + t.slice(1), qty, unit };
}

function normUnit(u) {
  u = u.toLowerCase();
  return { 'stück': 'Stk', stk: 'Stk', packung: 'Pck', packungen: 'Pck', pck: 'Pck', liter: 'l', glas: 'Glas', 'gläser': 'Glas', beutel: 'Beutel', 'tüte': 'Tüte', 'tüten': 'Tüte', kasten: 'Kasten', 'kästen': 'Kasten', netz: 'Netz', tafel: 'Tafel', tafeln: 'Tafel', dosen: 'Dose', dose: 'Dose', flaschen: 'Flasche', flasche: 'Flasche', el: 'EL', tl: 'TL', bund: 'Bund', becher: 'Becher' }[u] || u;
}

// Merkt sich, was du oft kaufst (für "Oft gekauft")
export function remember(name, category) {
  const h = (state.shopHistory ||= {});
  const k = name.trim().toLowerCase(); if (!k) return;
  const e = h[k] || { name: name.trim(), n: 0, category };
  e.n++; e.last = Date.now(); e.name = name.trim(); if (category) e.category = category;
  h[k] = e;
}

export function frequent(limit = 12) {
  const open = new Set(state.shopping.filter(i => !i.done).map(i => i.name.toLowerCase()));
  return Object.values(state.shopHistory || {}).filter(e => !open.has(e.name.toLowerCase()))
    .sort((a, b) => (b.n - a.n) || (b.last - a.last)).slice(0, limit);
}

export function addItem({ name, qty = null, unit = '', category }) {
  remember(name, category);
  const key = name.trim().toLowerCase();
  const existing = state.shopping.find(i => !i.done && i.name.toLowerCase() === key && (i.unit || '') === (unit || ''));
  if (existing) {
    if (qty != null) existing.qty = round((existing.qty || 0) + qty);
    return existing;
  }
  const item = { id: uid(), name: name.trim(), qty: qty != null ? round(qty) : null, unit: unit || '', category: category || guessCategory(name), done: false };
  state.shopping.push(item);
  return item;
}

export function addIngredients(list, factor = 1) {
  let n = 0;
  for (const ing of list) { addItem({ name: ing.name, qty: ing.qty * factor, unit: ing.unit, category: ing.cat }); n++; }
  save();
  return n;
}

// Eingabe mit mehreren Artikeln trennen. Das Komma in „1,5 l Milch“ gehört zur Zahl
export const splitItems = text => text.split(/;|\n|,(?!\d)|(?<!\d),/).map(x => x.trim()).filter(Boolean);

const round = n => Math.round(n * 100) / 100;
export const fmtQty = (qty, unit) => qty == null ? '' : `${String(qty).replace('.', ',')}${unit ? ' ' + unit : ''}`;
