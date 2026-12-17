// Proteinreiche Rezepte. Nährwerte pro Portion (ca.). Mengen pro Portion.
// cat = Kategorie für die Einkaufsliste
import { state } from '../store.js';
const I = (name, qty, unit, cat) => ({ name, qty, unit, cat });

export const RECIPES = [
  // Frühstück
  { id: 'skyr-bowl', type: 'breakfast', name: 'Skyr-Bowl mit Beeren & Nüssen', emoji: '🫐', time: 5, kcal: 420, protein: 38, carbs: 40, fat: 12,
    ingredients: [I('Skyr', 300, 'g', 'Milchprodukte'), I('Beeren (TK)', 100, 'g', 'Tiefkühl'), I('Haferflocken', 30, 'g', 'Vorrat'), I('Walnüsse', 15, 'g', 'Vorrat'), I('Honig', 1, 'TL', 'Vorrat')],
    steps: ['Skyr in eine Schüssel geben.', 'Beeren, Haferflocken und gehackte Walnüsse darauf verteilen.', 'Mit Honig beträufeln.'] },
  { id: 'omelett', type: 'breakfast', name: 'Spinat-Feta-Omelett', emoji: '🍳', time: 10, kcal: 390, protein: 32, carbs: 6, fat: 26,
    ingredients: [I('Eier', 3, 'Stk', 'Milchprodukte'), I('Babyspinat', 50, 'g', 'Obst & Gemüse'), I('Feta', 40, 'g', 'Milchprodukte'), I('Kirschtomaten', 80, 'g', 'Obst & Gemüse')],
    steps: ['Eier verquirlen, salzen und pfeffern.', 'Spinat in einer Pfanne kurz anbraten.', 'Eier dazugeben, Feta darüber bröseln und bei mittlerer Hitze stocken lassen.', 'Mit halbierten Tomaten servieren.'] },
  { id: 'overnight-oats', type: 'breakfast', name: 'Protein Overnight Oats', emoji: '🥣', time: 5, kcal: 480, protein: 40, carbs: 55, fat: 10,
    ingredients: [I('Haferflocken', 60, 'g', 'Vorrat'), I('Proteinpulver (Vanille)', 30, 'g', 'Vorrat'), I('Milch', 200, 'ml', 'Milchprodukte'), I('Chiasamen', 10, 'g', 'Vorrat'), I('Banane', 1, 'Stk', 'Obst & Gemüse')],
    steps: ['Haferflocken, Proteinpulver, Chiasamen und Milch verrühren.', 'Über Nacht in den Kühlschrank stellen.', 'Morgens mit Bananenscheiben toppen.'] },
  { id: 'quark-toast', type: 'breakfast', name: 'Vollkorntoast mit Kräuterquark & Lachs', emoji: '🥪', time: 5, kcal: 410, protein: 36, carbs: 34, fat: 13,
    ingredients: [I('Vollkornbrot', 2, 'Scheiben', 'Brot & Backwaren'), I('Magerquark', 150, 'g', 'Milchprodukte'), I('Räucherlachs', 60, 'g', 'Fleisch & Fisch'), I('Schnittlauch', 0.25, 'Bund', 'Obst & Gemüse'), I('Gurke', 0.25, 'Stk', 'Obst & Gemüse')],
    steps: ['Quark mit gehacktem Schnittlauch, Salz und Pfeffer verrühren.', 'Brot toasten und mit Quark bestreichen.', 'Mit Lachs und Gurkenscheiben belegen.'] },
  { id: 'protein-pancakes', type: 'breakfast', name: 'Protein-Pancakes', emoji: '🥞', time: 15, kcal: 450, protein: 37, carbs: 45, fat: 12,
    ingredients: [I('Haferflocken', 50, 'g', 'Vorrat'), I('Eier', 2, 'Stk', 'Milchprodukte'), I('Magerquark', 100, 'g', 'Milchprodukte'), I('Banane', 1, 'Stk', 'Obst & Gemüse'), I('Backpulver', 0.5, 'TL', 'Vorrat')],
    steps: ['Alle Zutaten fein pürieren.', 'In einer beschichteten Pfanne kleine Pancakes ausbacken.', 'Nach Wunsch mit Beeren servieren.'] },
  { id: 'rührei-wrap', type: 'breakfast', name: 'Rührei-Wrap mit Putenbrust', emoji: '🌯', time: 10, kcal: 470, protein: 42, carbs: 30, fat: 19,
    ingredients: [I('Vollkorn-Wraps', 1, 'Stk', 'Brot & Backwaren'), I('Eier', 2, 'Stk', 'Milchprodukte'), I('Putenbrustaufschnitt', 60, 'g', 'Fleisch & Fisch'), I('Paprika', 0.5, 'Stk', 'Obst & Gemüse'), I('Hüttenkäse', 50, 'g', 'Milchprodukte')],
    steps: ['Paprika würfeln und anbraten.', 'Eier dazugeben und zu Rührei stocken lassen.', 'Wrap mit Hüttenkäse, Putenbrust und Rührei füllen, einrollen.'] },
  { id: 'cottage-bowl', type: 'breakfast', name: 'Hüttenkäse-Bowl herzhaft', emoji: '🥗', time: 5, kcal: 330, protein: 34, carbs: 14, fat: 15,
    ingredients: [I('Hüttenkäse', 250, 'g', 'Milchprodukte'), I('Kirschtomaten', 100, 'g', 'Obst & Gemüse'), I('Avocado', 0.5, 'Stk', 'Obst & Gemüse'), I('Kürbiskerne', 10, 'g', 'Vorrat')],
    steps: ['Hüttenkäse in eine Schale geben.', 'Tomaten halbieren, Avocado würfeln und darauf geben.', 'Mit Kürbiskernen, Salz und Pfeffer abschmecken.'] },

  // Mittag
  { id: 'chicken-bowl', type: 'lunch', name: 'Hähnchen-Reis-Bowl', emoji: '🍗', time: 25, kcal: 620, protein: 52, carbs: 65, fat: 15,
    ingredients: [I('Hähnchenbrust', 180, 'g', 'Fleisch & Fisch'), I('Basmatireis', 70, 'g', 'Vorrat'), I('Brokkoli', 150, 'g', 'Obst & Gemüse'), I('Sojasauce', 1, 'EL', 'Vorrat'), I('Sesam', 1, 'TL', 'Vorrat')],
    steps: ['Reis nach Packung kochen.', 'Hähnchen würfeln, scharf anbraten, mit Sojasauce ablöschen.', 'Brokkoli dämpfen.', 'Alles in eine Bowl geben, mit Sesam bestreuen.'] },
  { id: 'thunfisch-salat', type: 'lunch', name: 'Thunfisch-Kichererbsen-Salat', emoji: '🐟', time: 10, kcal: 520, protein: 48, carbs: 38, fat: 17,
    ingredients: [I('Thunfisch (Dose, natur)', 1, 'Dose', 'Vorrat'), I('Kichererbsen (Dose)', 0.5, 'Dose', 'Vorrat'), I('Gurke', 0.5, 'Stk', 'Obst & Gemüse'), I('Rote Zwiebel', 0.5, 'Stk', 'Obst & Gemüse'), I('Olivenöl', 1, 'EL', 'Vorrat'), I('Zitrone', 0.5, 'Stk', 'Obst & Gemüse')],
    steps: ['Kichererbsen abspülen, Gemüse klein schneiden.', 'Mit abgetropftem Thunfisch mischen.', 'Mit Olivenöl, Zitronensaft, Salz und Pfeffer anmachen.'] },
  { id: 'linsen-curry', type: 'lunch', name: 'Rote-Linsen-Curry mit Hähnchen', emoji: '🍛', time: 30, kcal: 640, protein: 50, carbs: 60, fat: 18,
    ingredients: [I('Rote Linsen', 70, 'g', 'Vorrat'), I('Hähnchenbrust', 120, 'g', 'Fleisch & Fisch'), I('Kokosmilch (light)', 100, 'ml', 'Vorrat'), I('Gehackte Tomaten (Dose)', 0.5, 'Dose', 'Vorrat'), I('Currypaste', 1, 'EL', 'Vorrat'), I('Zwiebel', 1, 'Stk', 'Obst & Gemüse')],
    steps: ['Zwiebel und Hähnchen anbraten, Currypaste kurz mitrösten.', 'Linsen, Tomaten, Kokosmilch und 150 ml Wasser dazugeben.', '15 Minuten köcheln lassen, abschmecken.'] },
  { id: 'putengeschnetzeltes', type: 'lunch', name: 'Putengeschnetzeltes mit Vollkornnudeln', emoji: '🍝', time: 25, kcal: 610, protein: 55, carbs: 62, fat: 13,
    ingredients: [I('Putenbrust', 170, 'g', 'Fleisch & Fisch'), I('Vollkornnudeln', 75, 'g', 'Vorrat'), I('Champignons', 150, 'g', 'Obst & Gemüse'), I('Frischkäse light', 50, 'g', 'Milchprodukte'), I('Zwiebel', 0.5, 'Stk', 'Obst & Gemüse')],
    steps: ['Nudeln kochen.', 'Pute in Streifen schneiden und anbraten, herausnehmen.', 'Zwiebel und Pilze braten, Frischkäse mit etwas Nudelwasser einrühren.', 'Pute zurückgeben, mit Nudeln servieren.'] },
  { id: 'lachs-quinoa', type: 'lunch', name: 'Lachs mit Quinoa & Spinat', emoji: '🍣', time: 25, kcal: 650, protein: 45, carbs: 48, fat: 28,
    ingredients: [I('Lachsfilet', 150, 'g', 'Fleisch & Fisch'), I('Quinoa', 60, 'g', 'Vorrat'), I('Babyspinat', 80, 'g', 'Obst & Gemüse'), I('Zitrone', 0.5, 'Stk', 'Obst & Gemüse'), I('Knoblauch', 1, 'Zehe', 'Obst & Gemüse')],
    steps: ['Quinoa kochen.', 'Lachs auf der Hautseite knusprig braten.', 'Spinat mit Knoblauch kurz zusammenfallen lassen.', 'Mit Zitrone servieren.'] },
  { id: 'chili', type: 'lunch', name: 'Chili con Carne (mager)', emoji: '🌶️', time: 35, kcal: 590, protein: 48, carbs: 52, fat: 17,
    ingredients: [I('Rinderhack (mager)', 150, 'g', 'Fleisch & Fisch'), I('Kidneybohnen (Dose)', 0.5, 'Dose', 'Vorrat'), I('Mais (Dose)', 0.25, 'Dose', 'Vorrat'), I('Gehackte Tomaten (Dose)', 0.5, 'Dose', 'Vorrat'), I('Paprika', 1, 'Stk', 'Obst & Gemüse'), I('Zwiebel', 0.5, 'Stk', 'Obst & Gemüse')],
    steps: ['Hack krümelig anbraten, Zwiebel und Paprika dazugeben.', 'Tomaten, Bohnen und Mais zufügen.', 'Mit Chili, Kreuzkümmel, Salz würzen und 20 Minuten köcheln.'] },
  { id: 'tofu-stirfry', type: 'lunch', name: 'Tofu-Gemüse-Pfanne mit Edamame', emoji: '🥢', time: 20, kcal: 560, protein: 40, carbs: 50, fat: 20,
    ingredients: [I('Tofu natur', 200, 'g', 'Milchprodukte'), I('Edamame (TK)', 100, 'g', 'Tiefkühl'), I('Paprika', 1, 'Stk', 'Obst & Gemüse'), I('Basmatireis', 60, 'g', 'Vorrat'), I('Sojasauce', 1.5, 'EL', 'Vorrat')],
    steps: ['Reis kochen.', 'Tofu würfeln und knusprig braten.', 'Paprika und Edamame dazugeben, mit Sojasauce ablöschen.', 'Mit Reis servieren.'] },

  // Abend
  { id: 'steak-salat', type: 'dinner', name: 'Rindersteak auf Rucola-Salat', emoji: '🥩', time: 20, kcal: 520, protein: 48, carbs: 12, fat: 30,
    ingredients: [I('Rinderhüftsteak', 180, 'g', 'Fleisch & Fisch'), I('Rucola', 60, 'g', 'Obst & Gemüse'), I('Kirschtomaten', 100, 'g', 'Obst & Gemüse'), I('Parmesan', 15, 'g', 'Milchprodukte'), I('Balsamico', 1, 'EL', 'Vorrat')],
    steps: ['Steak scharf von beiden Seiten braten, ruhen lassen.', 'Rucola und Tomaten mit Balsamico anmachen.', 'Steak in Streifen schneiden, auf dem Salat mit Parmesan anrichten.'] },
  { id: 'ofen-haehnchen', type: 'dinner', name: 'Ofenhähnchen mit Süßkartoffel', emoji: '🍠', time: 40, kcal: 600, protein: 50, carbs: 55, fat: 16,
    ingredients: [I('Hähnchenbrust', 170, 'g', 'Fleisch & Fisch'), I('Süßkartoffel', 250, 'g', 'Obst & Gemüse'), I('Zucchini', 0.5, 'Stk', 'Obst & Gemüse'), I('Olivenöl', 1, 'EL', 'Vorrat'), I('Paprikapulver', 1, 'TL', 'Gewürze')],
    steps: ['Ofen auf 200 °C vorheizen.', 'Süßkartoffel und Zucchini würfeln, mit Öl und Gewürzen mischen.', 'Hähnchen würzen, alles 25–30 Minuten backen.'] },
  { id: 'garnelen-zoodles', type: 'dinner', name: 'Garnelen mit Zucchini-Nudeln', emoji: '🍤', time: 15, kcal: 380, protein: 40, carbs: 14, fat: 17,
    ingredients: [I('Garnelen (TK)', 200, 'g', 'Tiefkühl'), I('Zucchini', 2, 'Stk', 'Obst & Gemüse'), I('Knoblauch', 2, 'Zehe', 'Obst & Gemüse'), I('Kirschtomaten', 100, 'g', 'Obst & Gemüse'), I('Olivenöl', 1, 'EL', 'Vorrat')],
    steps: ['Zucchini spiralisieren.', 'Garnelen mit Knoblauch in Öl braten.', 'Tomaten und Zucchini-Nudeln 2–3 Minuten mitbraten, würzen.'] },
  { id: 'kabeljau', type: 'dinner', name: 'Kabeljau mit Ofengemüse', emoji: '🐠', time: 30, kcal: 420, protein: 42, carbs: 30, fat: 13,
    ingredients: [I('Kabeljaufilet', 200, 'g', 'Fleisch & Fisch'), I('Kartoffeln', 200, 'g', 'Obst & Gemüse'), I('Paprika', 1, 'Stk', 'Obst & Gemüse'), I('Olivenöl', 1, 'EL', 'Vorrat'), I('Zitrone', 0.5, 'Stk', 'Obst & Gemüse')],
    steps: ['Kartoffeln und Paprika würfeln, 15 Minuten bei 200 °C backen.', 'Kabeljau dazulegen, mit Zitrone und Salz würzen.', 'Weitere 12–15 Minuten garen.'] },
  { id: 'burger-bowl', type: 'dinner', name: 'Burger-Bowl ohne Brötchen', emoji: '🍔', time: 20, kcal: 540, protein: 46, carbs: 18, fat: 31,
    ingredients: [I('Rinderhack (mager)', 170, 'g', 'Fleisch & Fisch'), I('Eisbergsalat', 0.25, 'Kopf', 'Obst & Gemüse'), I('Gewürzgurken', 2, 'Stk', 'Vorrat'), I('Cheddar', 20, 'g', 'Milchprodukte'), I('Tomate', 1, 'Stk', 'Obst & Gemüse'), I('Joghurt 1,5 %', 50, 'g', 'Milchprodukte')],
    steps: ['Hack zu Patties formen und braten.', 'Salat, Tomate und Gurken schneiden.', 'Joghurt mit Senf und etwas Ketchup als Sauce verrühren.', 'Alles in einer Schüssel anrichten.'] },
  { id: 'feta-haehnchen', type: 'dinner', name: 'Griechische Hähnchenpfanne', emoji: '🫒', time: 20, kcal: 510, protein: 50, carbs: 15, fat: 26,
    ingredients: [I('Hähnchenbrust', 180, 'g', 'Fleisch & Fisch'), I('Feta', 40, 'g', 'Milchprodukte'), I('Paprika', 1, 'Stk', 'Obst & Gemüse'), I('Oliven', 30, 'g', 'Vorrat'), I('Zwiebel', 0.5, 'Stk', 'Obst & Gemüse'), I('Oregano', 1, 'TL', 'Gewürze')],
    steps: ['Hähnchen in Streifen braten.', 'Paprika und Zwiebel mitbraten.', 'Oliven und Oregano dazugeben, mit Feta bestreuen.'] },
  { id: 'eier-shakshuka', type: 'dinner', name: 'Shakshuka mit Bohnen', emoji: '🍅', time: 25, kcal: 460, protein: 30, carbs: 35, fat: 21,
    ingredients: [I('Eier', 3, 'Stk', 'Milchprodukte'), I('Gehackte Tomaten (Dose)', 1, 'Dose', 'Vorrat'), I('Weiße Bohnen (Dose)', 0.5, 'Dose', 'Vorrat'), I('Paprika', 1, 'Stk', 'Obst & Gemüse'), I('Zwiebel', 0.5, 'Stk', 'Obst & Gemüse'), I('Kreuzkümmel', 1, 'TL', 'Gewürze')],
    steps: ['Zwiebel und Paprika anbraten, Gewürze kurz mitrösten.', 'Tomaten und Bohnen dazugeben, 10 Minuten köcheln.', 'Mulden formen, Eier hineinschlagen und abgedeckt stocken lassen.'] },
  { id: 'lachs-brokkoli', type: 'dinner', name: 'Teriyaki-Lachs mit Brokkoli', emoji: '🥦', time: 20, kcal: 480, protein: 38, carbs: 18, fat: 27,
    ingredients: [I('Lachsfilet', 150, 'g', 'Fleisch & Fisch'), I('Brokkoli', 200, 'g', 'Obst & Gemüse'), I('Teriyakisauce', 2, 'EL', 'Vorrat'), I('Sesam', 1, 'TL', 'Vorrat')],
    steps: ['Lachs braten und mit Teriyakisauce glasieren.', 'Brokkoli dämpfen.', 'Mit Sesam bestreut servieren.'] },

  // Snacks
  { id: 'shake', type: 'snack', name: 'Protein-Shake Banane-Erdnuss', emoji: '🥤', time: 3, kcal: 360, protein: 35, carbs: 32, fat: 10,
    ingredients: [I('Proteinpulver (Vanille)', 30, 'g', 'Vorrat'), I('Milch', 300, 'ml', 'Milchprodukte'), I('Banane', 1, 'Stk', 'Obst & Gemüse'), I('Erdnussmus', 10, 'g', 'Vorrat')],
    steps: ['Alles im Mixer pürieren.'] },
  { id: 'quark-snack', type: 'snack', name: 'Magerquark mit Apfel & Zimt', emoji: '🍎', time: 3, kcal: 230, protein: 25, carbs: 26, fat: 1,
    ingredients: [I('Magerquark', 200, 'g', 'Milchprodukte'), I('Apfel', 1, 'Stk', 'Obst & Gemüse'), I('Zimt', 0.5, 'TL', 'Gewürze')],
    steps: ['Apfel würfeln, mit Quark und Zimt verrühren.'] },
  { id: 'eier-snack', type: 'snack', name: 'Gekochte Eier & Gemüsesticks', emoji: '🥚', time: 10, kcal: 210, protein: 14, carbs: 8, fat: 13,
    ingredients: [I('Eier', 2, 'Stk', 'Milchprodukte'), I('Karotten', 1, 'Stk', 'Obst & Gemüse'), I('Gurke', 0.25, 'Stk', 'Obst & Gemüse')],
    steps: ['Eier 9 Minuten kochen.', 'Gemüse in Sticks schneiden.'] },
  { id: 'edamame-snack', type: 'snack', name: 'Edamame mit Meersalz', emoji: '🫛', time: 5, kcal: 190, protein: 17, carbs: 13, fat: 8,
    ingredients: [I('Edamame (TK)', 150, 'g', 'Tiefkühl')],
    steps: ['Edamame 4 Minuten kochen, mit Meersalz bestreuen.'] },
];

export const MEAL_SLOTS = [
  { key: 'breakfast', label: 'Frühstück', icon: 'sunrise', tone: 'amber' },
  { key: 'lunch', label: 'Mittag', icon: 'sun', tone: 'blue' },
  { key: 'dinner', label: 'Abend', icon: 'moon', tone: 'violet' },
  { key: 'snack', label: 'Snack', icon: 'apple', tone: 'green' },
];

export const allRecipes = () => [...RECIPES, ...(state.meals.custom || [])];
export const recipeById = id => allRecipes().find(r => r.id === id);
export const slotOf = r => MEAL_SLOTS.find(s => s.key === r.type);
