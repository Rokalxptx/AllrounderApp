// Übungskatalog zum Aussuchen, nach Muskelgruppen sortiert
export const GROUPS = {
  brust: 'Brust', ruecken: 'Rücken', schulter: 'Schulter', hschulter: 'Hintere Schulter', bizeps: 'Bizeps', trizeps: 'Trizeps',
  beine: 'Beine', po: 'Po und Beinrückseite', waden: 'Waden', bauch: 'Bauch und Rumpf', cardio: 'Ganzkörper und Ausdauer',
};
const FREE = 'Ohne Geräte', LH = 'Langhantel', KH = 'Kurzhanteln', KB = 'Kabelzug', MA = 'Maschine', ST = 'Klimmzugstange', KE = 'Kettlebell', BA = 'Barren', HB = 'Kurzhantelbank';

// [Name, Gerät, Sätze, Wiederholungen, weitere Suchwörter]
const RAW = {
  brust: [
    ['Bankdrücken', LH, 4, '8', 'bench press'], ['Schrägbankdrücken', LH, 4, '8', 'incline bench'], ['Negativbankdrücken', LH, 3, '10', 'decline'],
    ['Kurzhantel-Bankdrücken', KH, 3, '10', 'dumbbell press'], ['Schrägbank Kurzhantel', KH, 3, '10', 'incline dumbbell'], ['Fliegende', KH, 3, '12', 'flys butterfly'],
    ['Brustpresse', MA, 3, '10', 'chest press'], ['Butterfly', MA, 3, '12', 'pec deck'], ['Cable Crossover', KB, 3, '12', 'kabelzug fliegende'],
    ['Dips', BA, 3, '10', 'trizeps'], ['Liegestütze', FREE, 3, '10–15', 'push-ups pushups'], ['Erhöhte Liegestütze', FREE, 3, '10', 'füße hoch decline'], ['Enge Liegestütze', FREE, 3, '10', 'diamond trizeps'],
  ],
  ruecken: [
    ['Klimmzüge', ST, 4, '6–10', 'pull-ups pullups'], ['Klimmzüge im Untergriff', ST, 3, '6–10', 'chin-ups bizeps'], ['Latziehen', KB, 3, '10', 'lat pulldown'], ['Latziehen eng', KB, 3, '10', 'close grip'],
    ['Rudern mit Langhantel', LH, 4, '8', 'barbell row'], ['Einarmiges Kurzhantelrudern', KH, 3, '10', 'dumbbell row'], ['Kabelrudern', KB, 3, '12', 'rudern am kabel seated row'],
    ['T-Bar-Rudern', LH, 3, '10', 't-bar row'], ['Rudermaschine für den Rücken', MA, 3, '10', 'row machine'], ['Brustgestütztes Rudern', HB, 3, '10', 'chest supported'],
    ['Überzüge am Kabel', KB, 3, '12', 'pullover lat'], ['Kreuzheben', LH, 3, '5', 'deadlift'], ['Shrugs', KH, 3, '12', 'nacken trapez schulterheben'],
    ['Rückenstrecker', MA, 3, '12', 'hyperextensions'], ['Superman', FREE, 3, '15', 'unterer rücken'], ['Umgekehrtes Rudern', ST, 3, '10', 'inverted row'],
  ],
  schulter: [
    ['Schulterdrücken', LH, 3, '10', 'overhead press military'], ['Kurzhantel-Schulterdrücken', KH, 3, '10', 'dumbbell shoulder press'], ['Arnold Press', KH, 3, '10', 'arnold'], ['Schulterpresse', MA, 3, '10', 'shoulder press'],
    ['Seitheben', KH, 3, '15', 'lateral raise'], ['Seitheben am Kabel', KB, 3, '15', 'cable lateral raise'], ['Seitheben an der Maschine', MA, 3, '15', 'lateral raise'], ['Frontheben', KH, 3, '12', 'front raise'],
    ['Pike-Liegestütze', FREE, 3, '8–12', 'pike push-ups'], ['Handstand an der Wand', FREE, 3, '30 s', 'handstand'],
  ],
  hschulter: [
    ['Face Pulls', KB, 3, '15', ''], ['Reverse Butterfly', MA, 3, '15', 'rear delt'], ['Vorgebeugtes Seitheben', KH, 3, '15', 'reverse flys rear delt'], ['Reverse Flys am Kabel', KB, 3, '15', 'rear delt'], ['Y-Heben in Bauchlage', FREE, 3, '12', 'y raise'],
  ],
  bizeps: [
    ['Bizepscurls', KH, 3, '12', 'biceps curls'], ['Langhantelcurls', LH, 3, '10', 'barbell curl'], ['SZ-Curls', LH, 3, '10', 'ez curl'], ['Hammercurls', KH, 3, '12', 'hammer'], ['Schrägbankcurls', KH, 3, '10', 'incline curl'],
    ['Konzentrationscurls', KH, 3, '12', 'concentration'], ['Scottcurls', MA, 3, '10', 'preacher curl'], ['Kabelcurls', KB, 3, '12', 'cable curl'], ['Hammercurls am Seil', KB, 3, '12', 'rope'],
  ],
  trizeps: [
    ['Trizepsdrücken', KB, 3, '12', 'pushdown'], ['Trizepsdrücken am Seil', KB, 3, '12', 'rope pushdown'], ['Überkopf-Trizepsdrücken', KH, 3, '12', 'overhead extension'], ['Überkopf-Trizeps am Kabel', KB, 3, '12', 'overhead extension'],
    ['Stirndrücken', LH, 3, '10', 'skull crusher french press'], ['Enges Bankdrücken', LH, 3, '8', 'close grip bench'], ['Trizeps-Kickbacks', KH, 3, '15', 'kickback'], ['Trizeps-Dips an der Bank', FREE, 3, '12', 'bench dips stuhl'],
  ],
  beine: [
    ['Kniebeugen', 'Langhantel oder Körpergewicht', 4, '8', 'squats'], ['Frontkniebeugen', LH, 3, '8', 'front squat'], ['Goblet Squats', KH, 3, '12', 'kniebeugen kettlebell'], ['Hackenschmidt-Kniebeugen', MA, 3, '10', 'hack squat'],
    ['Beinpresse', MA, 3, '12', 'leg press'], ['Beinstrecker', MA, 3, '12', 'leg extension'], ['Bulgarian Split Squats', KH, 3, '10', 'kniebeugen einbeinig'], ['Ausfallschritte', FREE, 3, '12', 'lunges'], ['Gehende Ausfallschritte', KH, 3, '12', 'walking lunges'],
    ['Step-ups', KH, 3, '10', 'aufsteiger'], ['Adduktorenmaschine', MA, 3, '15', 'innenseite'], ['Wandsitzen', FREE, 3, '45 s', 'wall sit'], ['Sprungkniebeugen', FREE, 3, '12', 'jump squats'], ['Seitliche Ausfallschritte', FREE, 3, '12', 'side lunges'],
  ],
  po: [
    ['Rumänisches Kreuzheben', LH, 3, '8', 'romanian deadlift rdl'], ['Kurzhantel-Kreuzheben', KH, 3, '10', 'dumbbell deadlift rdl'], ['Sumo-Kreuzheben', LH, 3, '6', 'sumo deadlift'], ['Einbeiniges Kreuzheben', KH, 3, '10', 'single leg rdl'],
    ['Hip Thrust', LH, 3, '10', 'hüftheben'], ['Beinbeuger', MA, 3, '12', 'leg curl'], ['Beinbeuger sitzend', MA, 3, '12', 'seated leg curl'], ['Good Mornings', LH, 3, '10', ''], ['Abduktorenmaschine', MA, 3, '15', 'außenseite'],
    ['Kickbacks am Kabel', KB, 3, '12', 'glute kickback'], ['Glute Bridge', FREE, 3, '15', 'beckenheben'], ['Einbeinige Glute Bridge', FREE, 3, '12', 'beckenheben'], ['Kettlebell Swings', KE, 3, '15', ''],
  ],
  waden: [
    ['Wadenheben', 'Maschine oder Körpergewicht', 4, '15', 'calf raise stehend'], ['Wadenheben sitzend', MA, 4, '15', 'seated calf raise'], ['Wadenheben an der Beinpresse', MA, 4, '15', 'calf press'], ['Einbeiniges Wadenheben', FREE, 3, '15', 'calf raise'],
  ],
  bauch: [
    ['Plank', FREE, 3, '45 s', 'unterarmstütz'], ['Seitstütz', FREE, 3, '30 s', 'side plank'], ['Crunches', FREE, 3, '20', 'sit-ups'], ['Bicycle Crunches', FREE, 3, '20', 'fahrrad'], ['Crunches am Kabel', KB, 3, '15', 'cable crunch'],
    ['Beinheben', FREE, 3, '12', 'leg raise'], ['Hängendes Beinheben', ST, 3, '10', 'hanging leg raise'], ['Russian Twists', FREE, 3, '20', ''], ['Ab Wheel', 'Bauchroller', 3, '10', 'rollout'], ['Dead Bug', FREE, 3, '10', ''],
    ['Bird Dog', FREE, 3, '10', ''], ['Hollow Hold', FREE, 3, '30 s', ''], ['Pallof Press', KB, 3, '12', ''], ['Holzhacker am Kabel', KB, 3, '12', 'woodchopper'],
  ],
  cardio: [
    ['Burpees', FREE, 3, '10', ''], ['Mountain Climbers', FREE, 3, '30 s', 'bergsteiger'], ['Hampelmänner', FREE, 3, '45 s', 'jumping jacks'], ['Seilspringen', 'Springseil', 3, '60 s', 'jump rope'], ['High Knees', FREE, 3, '30 s', 'kniehebelauf'],
    ['Thruster', KH, 3, '10', ''], ['Farmers Walk', KH, 3, '40 s', 'griffkraft unterarme'], ['Laufband', MA, 1, '20 min', 'joggen laufen treadmill'], ['Crosstrainer', MA, 1, '20 min', 'ellipse'], ['Fahrrad-Ergometer', MA, 1, '20 min', 'bike'], ['Rudergerät', MA, 1, '10 min', 'rowing ergometer'],
  ],
};
export const EXERCISES = Object.entries(RAW).flatMap(([group, list]) => list.map(([name, gear, sets, reps, words]) => ({ name, gear, sets, reps, words, group, free: gear === FREE || gear.endsWith('Körpergewicht') })));

// Andere Schreibweisen aus den fertigen Plänen
const ALIAS = { 'rudern am kabel': 'kabelrudern' };
const key = n => { const k = n.trim().toLowerCase(); return ALIAS[k] || k; };
const BY_NAME = new Map(EXERCISES.map(x => [key(x.name), x]));
export const sameExercise = (a, b) => key(a) === key(b);
export const findExercise = name => BY_NAME.get(key(name));

const ALL = Object.keys(GROUPS), UPPER = ['brust', 'ruecken', 'schulter', 'hschulter', 'bizeps', 'trizeps'], LOWER = ['beine', 'po', 'waden', 'bauch'];
const DAYS = [
  [/ganzk|full ?body/, ALL], [/oberk|upper/, UPPER], [/unterk|lower|bein|\bleg/, LOWER],
  [/push|drück/, ['brust', 'schulter', 'trizeps']], [/pull|zieh/, ['ruecken', 'hschulter', 'bizeps']],
  [/brust|chest/, ['brust']], [/rücken|\bback/, ['ruecken']], [/schulter|shoulder/, ['schulter', 'hschulter']], [/\barm/, ['bizeps', 'trizeps']],
  [/bizeps/, ['bizeps']], [/trizeps/, ['trizeps']], [/\bpo\b|glute/, ['po']], [/wade/, ['waden']], [/bauch|core|rumpf/, ['bauch']], [/cardio|ausdauer|hiit/, ['cardio']],
];
// Welche Muskelgruppen passen zu diesem Trainingstag? Erst nach dem Namen, sonst nach den Übungen, die schon drin sind
export function groupsFor(name, exercises = []) {
  const n = name.toLowerCase();
  let hit = DAYS.filter(([re]) => re.test(n)).flatMap(([, g]) => g);
  if (!hit.length) hit = exercises.map(x => musclesOf(x.name).main);
  const out = ALL.filter(g => hit.includes(g));
  return out.length ? out : ALL;
}

// Kurze Namen für die farbigen Schilder
export const MUSCLES = { ...GROUPS, po: 'Po und Beinbeuger', bauch: 'Bauch', cardio: 'Ganzkörper' };
// Was außer der Hauptmuskelgruppe noch mitarbeitet
const ALSO = new Map([
  ['Trizeps, Schulter', ['Bankdrücken', 'Schrägbankdrücken', 'Negativbankdrücken', 'Kurzhantel-Bankdrücken', 'Schrägbank Kurzhantel', 'Brustpresse', 'Dips', 'Liegestütze', 'Erhöhte Liegestütze', 'Enge Liegestütze']],
  ['Schulter', ['Fliegende', 'Butterfly', 'Cable Crossover']],
  ['Bizeps', ['Klimmzüge', 'Klimmzüge im Untergriff', 'Latziehen', 'Latziehen eng']],
  ['Bizeps, hintere Schulter', ['Rudern mit Langhantel', 'Einarmiges Kurzhantelrudern', 'Kabelrudern', 'T-Bar-Rudern', 'Rudermaschine für den Rücken', 'Brustgestütztes Rudern', 'Umgekehrtes Rudern']],
  ['Trizeps', ['Überzüge am Kabel', 'Schulterdrücken', 'Kurzhantel-Schulterdrücken', 'Arnold Press', 'Schulterpresse']],
  ['Po, Beine', ['Kreuzheben']], ['Nacken', ['Shrugs']], ['Po, Beinbeuger', ['Rückenstrecker']], ['Po', ['Superman']],
  ['Trizeps, Rumpf', ['Pike-Liegestütze', 'Handstand an der Wand']],
  ['oberer Rücken', ['Face Pulls', 'Reverse Butterfly', 'Vorgebeugtes Seitheben', 'Reverse Flys am Kabel', 'Y-Heben in Bauchlage']],
  ['Unterarme', ['Hammercurls', 'Hammercurls am Seil']],
  ['Brust, Schulter', ['Enges Bankdrücken', 'Trizeps-Dips an der Bank']],
  ['Po, Rumpf', ['Kniebeugen', 'Frontkniebeugen', 'Goblet Squats']],
  ['Po, Beinbeuger', ['Hackenschmidt-Kniebeugen', 'Beinpresse', 'Bulgarian Split Squats', 'Ausfallschritte', 'Gehende Ausfallschritte', 'Step-ups', 'Seitliche Ausfallschritte']],
  ['Po, Waden', ['Sprungkniebeugen']],
  ['unterer Rücken', ['Rumänisches Kreuzheben', 'Kurzhantel-Kreuzheben', 'Einbeiniges Kreuzheben', 'Good Mornings']],
  ['Beine, unterer Rücken', ['Sumo-Kreuzheben']], ['Beine', ['Hip Thrust']], ['Rumpf, Schulter', ['Kettlebell Swings']],
  ['Schulter', ['Plank', 'Seitstütz', 'Mountain Climbers']], ['Hüftbeuger', ['Beinheben', 'Hängendes Beinheben']], ['Rücken, Schulter', ['Ab Wheel']], ['Rücken, Po', ['Bird Dog']],
  ['Brust, Beine', ['Burpees']], ['Waden', ['Hampelmänner', 'Seilspringen', 'High Knees']], ['Beine, Schulter', ['Thruster']], ['Unterarme, Rumpf', ['Farmers Walk']], ['Beine', ['Laufband', 'Crosstrainer', 'Fahrrad-Ergometer']], ['Rücken, Beine', ['Rudergerät']],
].flatMap(([also, names]) => names.map(n => [n, also])));

// Eigene Übungen: am Namen erkennen, was trainiert wird
const GUESS = [
  [/trizeps|kickback|skull/, 'trizeps'], [/beinbeuge|leg curl|kreuzheb|deadlift|hip|\bpo\b|glute/, 'po'], [/wade|calf/, 'waden'], [/bizeps|curl/, 'bizeps'], [/reverse|hintere schulter|rear/, 'hschulter'],
  [/klimm|latz|ruder|row|rücken|pull/, 'ruecken'], [/schulter|seitheb|shoulder|overhead/, 'schulter'], [/bank|brust|liegest|bench|chest|push|flieg|fly/, 'brust'], [/bein(?!heb)|knie|squat|ausfall|lunge|leg/, 'beine'],
  [/bauch|crunch|plank|sit.?up|beinheb|rumpf|core|twist/, 'bauch'], [/lauf|jogg|rad|cardio|seil|burpee|schwimm|sprint/, 'cardio'],
];
// { main: Muskelgruppe oder null, also: Text oder '' }
export function musclesOf(name) {
  const x = findExercise(name);
  if (x) return { main: x.group, also: ALSO.get(x.name) || '' };
  const n = name.toLowerCase();
  return { main: GUESS.find(([re]) => re.test(n))?.[1] || null, also: '' };
}
// Muskelgruppen eines Trainings mit Anzahl der Übungen: [['brust', 2], …]
export function muscleCount(exercises) {
  const n = {};
  for (const x of exercises) { const m = musclesOf(x.name).main; if (m) n[m] = (n[m] || 0) + 1; }
  return ALL.filter(g => n[g]).map(g => [g, n[g]]);
}
