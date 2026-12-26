// Einkaufsliste: Kategorien erkennen, Duplikate zusammenführen
import { state, save, uid } from '../store.js';

export const CATEGORIES = ['Obst & Gemüse', 'Brot & Backwaren', 'Milchprodukte', 'Fleisch & Fisch', 'Tiefkühl', 'Vorrat', 'Gewürze', 'Getränke', 'Süßes & Snacks', 'Drogerie & Haushalt', 'Sonstiges'];
export const CAT_ICON = { 'Obst & Gemüse': ['leaf', 'green'], 'Brot & Backwaren': ['wheat', 'amber'], 'Milchprodukte': ['milk', 'blue'], 'Fleisch & Fisch': ['fish', 'red'], 'Tiefkühl': ['snow', 'blue'], 'Vorrat': ['box', 'amber'], 'Gewürze': ['sparkle', 'violet'], 'Getränke': ['cup', 'blue'], 'Süßes & Snacks': ['cookie', 'pink'], 'Drogerie & Haushalt': ['spray', 'violet'], 'Sonstiges': ['bag', 'gray'] };

const KEYWORDS = {
  'Obst & Gemüse': 'apfel banane birne beere erdbeer himbeer heidelbeer traube zitrone limette orange mandarine kiwi mango ananas avocado tomate gurke paprika zucchini aubergine brokkoli blumenkohl melone kirsche kirschen pflaume pfirsich äpfel mais spinat salat rucola karotte möhre kartoffel süßkartoffel zwiebel knoblauch lauch porree sellerie pilz champignon kräuter petersilie schnittlauch basilikum ingwer kohl kürbis spargel radieschen obst gemüse',
  'Brot & Backwaren': 'brot brötchen toast wrap tortilla baguette croissant bagel semmel kuchen zimtschnecke laugen',
  'Milchprodukte': 'milch joghurt skyr quark käse feta mozzarella parmesan cheddar butter sahne frischkäse hüttenkäse ei eier tofu kefir buttermilch schmand',
  'Fleisch & Fisch': 'hähnchen huhn pute rind schwein hack steak wurst schinken salami lachs thunfisch fisch kabeljau garnele shrimp aufschnitt speck fleisch',
  'Tiefkühl': 'tk tiefkühl pizza eis gefroren fischstäbchen pommes',
  'Vorrat': 'reis nudeln pasta spaghetti mehl zucker haferflocken müsli linsen bohnen kichererbsen dose konserve öl olivenöl rapsöl speiseöl sonnenblumenöl essig sauce soße senf ketchup mayo honig marmelade nuss mandel erdnuss chia quinoa couscous protein brühe erdnussbutter kokosmilch milchreis tomatenmark apfelmus backpulver hefe suppe',
  'Gewürze': 'salz pfeffer paprikapulver curry zimt oregano kreuzkümmel gewürz chili',
  'Getränke': 'wasser saft cola limo kaffee tee bier wein sprudel getränk energy schorle',
  'Süßes & Snacks': 'schokolade chips keks kekse gummibärchen riegel süß snack',
  'Drogerie & Haushalt': 'shampoo duschgel zahnpasta zahnbürste deo seife toilettenpapier klopapier küchenrolle spülmittel waschmittel müllbeutel taschentücher creme rasierer spülmaschinentabs backpapier alufolie folie filter schwamm katzenfutter hundefutter windeln',
};

export function guessCategory(name) {
  const n = name.toLowerCase();
  if (/\b(tk|tiefkühl)\b|\(tk\)/.test(n)) return 'Tiefkühl';
  const tokens = n.split(/[^a-zäöüß]+/).filter(Boolean);
  const lists = Object.entries(KEYWORDS).map(([cat, words]) => [cat, words.split(' ')]);
  // Erst ganze Wörter („Reis“ ist kein „Ei“), dann längere Wortteile („Hähnchenbrust“)
  for (const [cat, words] of lists) if (words.some(w => tokens.includes(w))) return cat;
  // Im Deutschen zählt der hintere Teil: „Apfelsaft“ ist Saft, „Kartoffelchips“ sind Chips. Kurze Wörter nur ganz am Ende („Eistee“)
  let best = null;
  for (const [cat, words] of lists) for (const w of words) for (const t of tokens) {
    const i = w.length >= 4 ? t.lastIndexOf(w) : w.length === 3 && t.endsWith(w) ? t.length - 3 : -1;
    if (i >= 0 && (!best || i + w.length > best.end || i + w.length === best.end && w.length > best.len)) best = { cat, end: i + w.length, len: w.length };
  }
  return best?.cat || 'Sonstiges';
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

// Von Hand umsortiert („Hafermilch“ zu Getränken): gilt beim nächsten Mal wieder
export function learnCategory(name, category) {
  const k = name.trim().toLowerCase(); if (!k) return;
  const h = (state.shopHistory ||= {});
  (h[k] ||= { name: name.trim(), n: 1, last: Date.now() }).category = category;
}

export function frequent(limit = 12) {
  const open = new Set(state.shopping.filter(i => !i.done).map(i => i.name.toLowerCase()));
  return Object.values(state.shopHistory || {}).filter(e => !open.has(e.name.toLowerCase()))
    .sort((a, b) => (b.n - a.n) || (b.last - a.last)).slice(0, limit);
}

export function addItem({ name, qty = null, unit = '', category }) {
  category ||= state.shopHistory?.[name.trim().toLowerCase()]?.category; // selbst einsortiert: das merkt sich die Liste
  remember(name, category);
  const key = name.trim().toLowerCase();
  const existing = state.shopping.find(i => !i.done && i.name.toLowerCase() === key && convert(1, unit, i.unit) != null);
  if (existing) {
    if (qty != null) existing.qty = round((existing.qty || 0) + convert(qty, unit, existing.unit));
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
export const splitItems = text => text.replace(/(\d),(?=\d)/g, '$1\u0001').split(/[;,\n]/).map(x => x.replaceAll('\u0001', ',').trim()).filter(Boolean);

// Menge in eine andere Einheit umrechnen („500 g“ sind 0,5 kg). null = passt nicht zusammen
const BASE = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000] };
export function convert(qty, from, to) {
  if ((from || '') === (to || '')) return qty;
  const a = BASE[from], b = BASE[to];
  return a && b && a[0] === b[0] ? qty * a[1] / b[1] : null;
}

export const round = n => Math.round(n * 100) / 100;
export const fmtQty = (qty, unit) => qty == null ? '' : `${String(qty).replace('.', ',')}${unit ? ' ' + unit : ''}`;
