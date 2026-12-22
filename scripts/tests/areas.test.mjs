// Rechenlogik der einzelnen Bereiche: Texteingabe, Einkauf, Ausgaben, Essensplan, Wetter, Ziele, Abos, Geburtstage
import test from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
const { state, importData, heal } = await import('../../js/store.js');
const { dkey, addDays } = await import('../../js/util.js');
const { parseNatural } = await import('../../js/services/natural.js');
const { guessCategory, addItem, frequent, learnCategory, convert, splitItems } = await import('../../js/services/shopping.js');
const { guessCat, chargesIn, nextCharge, monthSummary, subsTotal } = await import('../../js/services/money.js');
const { getWeek, weekKey, dayBalance, generateWeek } = await import('../../js/services/meals.js');
const { yearStats, reviewYears } = await import('../../js/services/yearreview.js');
const { recipeById } = await import('../../js/data/recipes.js');
const { findDate } = await import('../../js/services/gmail.js');
const { fromToday } = await import('../../js/services/weather.js');
const { nextBday } = await import('../../js/services/birthdays.js');
const { holidaysOf } = await import('../../js/services/holidays.js');
const { bump } = await import('../../js/services/goals.js');
const { average } = await import('../../js/services/study.js');
const { stockFromShopping, unstockFromShopping, restock } = await import('../../js/services/pantry.js');

test('Texteingabe: Tageszeiten, Zeitspannen, „am 5.“', () => {
  const now = new Date(2026, 11, 22, 21, 30); // Dienstag
  const cases = {
    'Montag morgen Arzt': ['Arzt', '2026-12-28', '08:00', 'none'],
    'Montagmorgen Meeting': ['Meeting', '2026-12-28', '08:00', 'none'],
    'Montagmorgen 9 Uhr Meeting': ['Meeting', '2026-12-28', '09:00', 'none'],
    'Freitagabend Kino': ['Kino', '2026-12-25', '19:00', 'none'],
    'Freitagabend 8 Uhr Kino': ['Kino', '2026-12-25', '20:00', 'none'],
    'jeden Morgen joggen': ['Joggen', '2026-12-23', '08:00', 'daily'],
    'jeden Abend lesen': ['Lesen', '2026-12-23', '19:00', 'daily'],
    'jeden Montagabend Chor': ['Chor', '2026-12-28', '19:00', 'weekly'],
    'heute morgen Müll': ['Müll', '2026-12-22', '08:00', 'none'],
    'morgen Müll': ['Müll', '2026-12-23', null, 'none'],
    'Wäsche in 30 Minuten': ['Wäsche', '2026-12-22', '22:00', 'none'],
    'in 3 Stunden Pizza': ['Pizza', '2026-12-23', '00:30', 'none'],
    'in einer halben Stunde anrufen': ['Anrufen', '2026-12-22', '22:00', 'none'],
    'in einer Stunde anrufen': ['Anrufen', '2026-12-22', '22:30', 'none'],
    'Miete am 5.': ['Miete', '2027-01-05', null, 'none'],
    'Rechnung am 31. zahlen': ['Rechnung zahlen', '2026-12-31', null, 'none'],
    'Essen am 3. Advent': ['Essen am 3. Advent', null, null, 'none'],
    'Termin 31.4.': ['Termin 31.4.', null, null, 'none'],
    'Schalttag 29.2.': ['Schalttag', '2028-02-29', null, 'none'],
    'Sa Party': ['Party', '2026-12-26', null, 'none'],
    'Kino am Fr': ['Kino', '2026-12-25', null, 'none'],
    'So geht das': ['So geht das', null, null, 'none'],
  };
  for (const [txt, want] of Object.entries(cases)) { const p = parseNatural(txt, now); assert.deepEqual([p.title, p.date, p.time, p.repeat], want, txt); }
});
test('Einkauf: bei zusammengesetzten Wörtern zählt der hintere Teil', () => {
  const want = {
    'Getränke': 'Apfelsaft Orangensaft Eistee Mineralwasser Pfefferminztee', 'Süßes & Snacks': 'Kartoffelchips Butterkeks Paprikachips Schokoriegel',
    'Vorrat': 'Tomatensauce Erdnussbutter Milchreis Kokosmilch Weinessig Reis Tomatenmark Nudeln Olivenöl', 'Brot & Backwaren': 'Knoblauchbaguette Apfelkuchen Käsebrötchen',
    'Obst & Gemüse': 'Wassermelone Kirschen Äpfel Tomaten Süßkartoffeln', 'Drogerie & Haushalt': 'Spülmaschinentabs Zahncreme Backpapier', 'Milchprodukte': 'Hafermilch Eier Hüttenkäse Kräuterquark',
    'Tiefkühl': 'Vanilleeis Fischstäbchen', 'Fleisch & Fisch': 'Hähnchenbrust Hackfleisch', 'Gewürze': 'Paprikapulver',
  };
  for (const [cat, list] of Object.entries(want)) for (const n of list.split(' ')) assert.equal(guessCategory(n), cat, n);
});
test('Einkauf: gleiche Artikel werden zusammengezählt, Vorrat zählt mit', () => {
  state.shopping = []; state.shopHistory = {}; state.pantry = [{ id: 'p', name: 'Milch', qty: 1, min: 2, unit: 'l', category: 'Milchprodukte' }];
  addItem({ name: 'Milch', qty: 1, unit: 'l' }); addItem({ name: 'milch', qty: 0.5, unit: 'l' }); addItem({ name: 'Milch', qty: 1, unit: 'Pck' });
  assert.deepEqual(state.shopping.map(i => [i.qty, i.unit]), [[1.5, 'l'], [1, 'Pck']]); assert.equal(frequent().length, 0);
  assert.equal(restock(state.pantry[0]), false); state.shopping = []; assert.equal(restock(state.pantry[0]), true); assert.equal(state.shopping[0].qty, 2);
  stockFromShopping(state.shopping[0]); assert.equal(state.pantry[0].qty, 3); unstockFromShopping(state.shopping[0]); assert.equal(state.pantry[0].qty, 1);
});
test('Ausgaben: Kategorie aus dem Text', () => {
  const want = { 'MediaMarkt Kabel': 'shop', Weihnachtsmarkt: 'fun', Geburtstagsessen: 'eat', 'Handyhülle': 'shop', Handyvertrag: 'subs', Parkhaus: 'transport', Supermarkt: 'food', 'Rewe Geburtstag': 'food', 'Geschenk Buch': 'gift', Autoversicherung: 'home', Reise: 'other', Barcelona: 'other', 'H&M': 'shop', Fitnessstudio: 'health', dm: 'food', Buchladen: 'fun' };
  for (const [t, c] of Object.entries(want)) assert.equal(guessCat(t), c, t);
});
test('Abos: Monatsende, Pause, Ende', () => {
  const s = { start: '2026-01-31', cycle: 'monthly', amount: 10 };
  assert.deepEqual(['2026-02', '2026-03', '2026-04'].flatMap(m => chargesIn(s, m)), ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual(chargesIn({ ...s, paused: true, pausedAt: '2026-03-15' }, '2026-03'), []); assert.deepEqual(chargesIn({ ...s, paused: true, pausedAt: '2026-04-01' }, '2026-03'), ['2026-03-31']);
  assert.equal(nextCharge({ ...s, end: '2026-05-01' }, '2026-05-01'), null); assert.equal(nextCharge({ start: '2024-02-29', cycle: 'yearly' }, '2026-01-01'), '2026-02-28');
  assert.equal(chargesIn({ start: '2016-01-04', cycle: 'weekly' }, '2026-02').length, 4);
  state.money.expenses = [{ id: '1', amount: 20, cat: 'food', date: '2025-03-02' }, { id: '2', amount: 5, cat: 'eat', date: '2025-04-01' }]; state.money.subs = [{ id: 's', start: '2025-01-15', cycle: 'monthly', amount: 10 }];
  assert.equal(monthSummary('2025-03').total, 30);
  state.money.subs.push({ id: 'e', start: '2025-01-15', end: '2025-06-01', cycle: 'monthly', amount: 99 }, { id: 'p', start: '2025-01-15', cycle: 'monthly', amount: 50, paused: true });
  assert.deepEqual([subsTotal().month, subsTotal().count], [10, 1], 'beendete und pausierte Abos kosten nichts');
});
test('Essensplan: auch sehr alte Wochen lassen sich öffnen', () => {
  state.meals.plans = {}; for (let i = 0; i < 8; i++) getWeek(weekKey(addDays(new Date(), 7 * i)));
  const old = weekKey(addDays(new Date(), -70)), plan = getWeek(old);
  assert.ok(plan?.[0]?.lunch); assert.ok(dayBalance(old).planned > 0); assert.ok(Object.keys(state.meals.plans).length <= 8);
  assert.ok(state.meals.plans[weekKey()], 'die laufende Woche bleibt');
  assert.deepEqual(generateWeek('2026-12-21'), generateWeek('2026-12-21'));
});
test('Wetter: ein alter Stand gilt nicht als heute', () => {
  const w = off => ({ data: { daily: { time: [0, 1, 2].map(i => dkey(addDays(new Date(), off + i))), weather_code: [1, 2, 3], temperature_2m_max: [1, 2, 3], temperature_2m_min: [0, 0, 0] } } });
  assert.deepEqual(fromToday(w(-1)).weather_code, [2, 3]); assert.deepEqual(fromToday(w(-9)).time, []);
});
test('Geburtstage, Feiertage, Ziele, Noten', () => {
  assert.equal(nextBday({ day: 29, month: 2 }, '2027-01-01'), '2027-02-28'); assert.equal(nextBday({ day: 24, month: 12 }, '2026-12-25'), '2027-12-24');
  const h = holidaysOf(2027, 'SN'); assert.equal(h['2027-03-26'].name, 'Karfreitag'); assert.equal(h['2027-11-17'].name, 'Buß- und Bettag');
  const g = { kind: 'count', target: 2, progress: 1.5, log: [] }; assert.equal(bump(g, 0.5), true); assert.equal(bump(g, -1), false); assert.deepEqual([g.progress, g.done, g.doneAt], [1, false, null]);
  state.study.subjects = [{ id: 'a', grade: 1, ects: 10 }, { id: 'b', grade: 5, ects: 5 }, { id: 'c', grade: null, ects: 5 }]; const a = average(); assert.deepEqual([a.n, a.ects, Math.round(a.avg * 100)], [2, 10, 233]);
});

test('Beschädigte und sehr alte Daten werden ergänzt statt die App leer zu lassen', () => {
  const before = JSON.stringify(state);
  importData(JSON.stringify({
    todos: 'kaputt', events: null, money: { expenses: {}, subs: [null, { name: 'Handy', amount: '9.99' }] }, water: [], settings: { name: 'Test' },
    pantry: [{ id: 'p1', name: 'Reis' }], notes: [{ title: 'Alt' }, 5], habits: [{ id: 'h', name: 'Lesen' }],
  }));
  assert.deepEqual(state.todos, []); assert.deepEqual(state.events, []); assert.deepEqual(state.money.expenses, []);
  assert.equal(state.money.subs.length, 1); assert.equal(state.money.subs[0].amount, 9.99); assert.equal(state.money.subs[0].cycle, 'monthly');
  assert.equal(state.water.goal, 8);
  assert.equal(state.pantry[0].min, undefined, 'kein Mindestbestand bleibt kein Mindestbestand');
  assert.equal(state.notes.length, 1); assert.ok(state.notes[0].id); assert.equal(state.notes[0].body, '');
  assert.deepEqual(state.habits[0].log, {});
  assert.throws(() => importData('[]')); assert.throws(() => importData('{"foo":1}'));
  const good = {
    events: [{ id: 'e', title: 'Arzt', date: '2026-01-02', repeat: 'none' }], shopping: [], habits: [{ id: 'h', name: 'Lesen', log: { '2026-01-02': true }, perWeek: 3 }],
    todos: [{ id: 't', title: 'Müll', done: false }], money: { expenses: [{ id: 'x', amount: 4.5, note: 'Döner', cat: 'eat', date: '2026-01-02' }], subs: [] },
  };
  assert.deepEqual(heal(structuredClone(good)), good, 'vollständige Daten bleiben unverändert');
  importData(before);
});

test('Kalender-Import rechnet fremde Zeitzonen um', async () => {
  const { importIcs } = await import('../../js/services/ics.js');
  const ev = (uid, dt) => `BEGIN:VEVENT\nUID:${uid}\nSUMMARY:${uid}\n${dt}\nEND:VEVENT\n`;
  state.events = [];
  importIcs(`BEGIN:VCALENDAR\n${ev('ny', 'DTSTART;TZID=America/New_York:20260701T200000')}${ev('hier', `DTSTART;TZID=${Intl.DateTimeFormat().resolvedOptions().timeZone}:20260329T093000`)}${ev('outlook', 'DTSTART;TZID=W. Europe Standard Time:20260701T200000')}END:VCALENDAR`);
  const at = t => { const e = state.events.find(x => x.title === t); return new Date(`${e.date}T${e.time}`).getTime(); };
  assert.equal(at('ny'), Date.UTC(2026, 6, 2, 0, 0));
  assert.equal(at('hier'), new Date('2026-03-29T09:30').getTime());
  assert.equal(at('outlook'), new Date('2026-07-01T20:00').getTime(), 'unbekannte Zone: Uhrzeit wie angegeben');
  state.events = [];
  importIcs(`BEGIN:VCALENDAR\n${ev('serie', 'DTSTART;TZID=Asia/Tokyo:20260706T020000\nRRULE:FREQ=WEEKLY;BYDAY=MO')}END:VCALENDAR`);
  assert.equal(state.events.length, 1); assert.equal(state.events[0].date, '2026-07-05'); assert.equal(state.events[0].repeat, 'weekly');
});

test('Fitness: angefangenes Training bleibt, letztes Gewicht auch nach reinem Maß-Eintrag', async () => {
  const f = await import('../../js/services/fitness.js');
  f.applyPreset('gk3'); const w = state.fitness.workouts[0];
  f.saveDraft(w.id, { Kniebeugen: '82.5' });
  assert.equal(f.draft().w.Kniebeugen, '82.5'); assert.equal(f.draft('2020-01-01'), null, 'gilt nur für heute');
  f.clearDraft(); assert.equal(f.draft(), null);
  state.fitness.body = [{ date: '2026-01-01', weight: 80 }, { date: '2026-02-01', waist: 85 }];
  assert.equal(f.latestWeight().weight, 80);
});

test('Quiz: abgebrochene Runden setzen keinen unschlagbaren Bestwert', async () => {
  globalThis.addEventListener ||= () => {}; globalThis.document ||= { addEventListener() {}, documentElement: {} };
  const { beatsBest } = await import('../../js/services/quizlevel.js');
  assert.equal(beatsBest(undefined, 100, { total: 1, round: 10 }), false);
  assert.equal(beatsBest(undefined, 70, { total: 10, round: 10 }), true);
  assert.equal(beatsBest({ v: 80, n: 10 }, 70, { total: 10, round: 10 }), false);
  assert.equal(beatsBest({ v: 100, n: 1 }, 70, { total: 10, round: 10 }), true, 'alter Abbruch wird ersetzt');
  assert.equal(beatsBest({ v: 5, n: 9 }, 6, { total: 7 }), true, 'Zeitrennen: jede Runde zählt');
});

test('Einkauf: von Hand gewählter Bereich gilt beim nächsten Mal', () => {
  state.shopping = []; state.shopHistory = {};
  assert.notEqual(addItem({ name: 'Hafermilch' }).category, 'Getränke');
  learnCategory('Hafermilch', 'Getränke'); state.shopping = [];
  assert.equal(addItem({ name: 'hafermilch' }).category, 'Getränke');
});

test('Einkauf und Vorrat: Gramm und Kilo zählen richtig zusammen', () => {
  assert.equal(convert(500, 'g', 'kg'), 0.5); assert.equal(convert(1, 'l', 'ml'), 1000); assert.equal(convert(1, 'kg', 'l'), null); assert.equal(convert(2, '', undefined), 2);
  state.shopping = []; state.shopHistory = {};
  addItem({ name: 'Reis', qty: 1, unit: 'kg' }); addItem({ name: 'Reis', qty: 250, unit: 'g' }); addItem({ name: 'Reis', qty: 2, unit: 'Pck' });
  assert.deepEqual(state.shopping.map(i => [i.qty, i.unit]), [[1.25, 'kg'], [2, 'Pck']]);
  state.pantry = [{ id: 'r', name: 'Reis', qty: 0.1, unit: 'kg' }];
  stockFromShopping({ name: 'Reis', qty: 200, unit: 'g' }); assert.equal(state.pantry[0].qty, 0.3);
  unstockFromShopping({ name: 'Reis', qty: 200, unit: 'g' }); assert.equal(state.pantry[0].qty, 0.1);
});

test('Einkauf: Komma trennt Artikel, aber keine Zahlen', () => {
  assert.deepEqual(splitItems('1,5 l Milch, Brot,2 Eier;Käse\n0,5 kg Mehl'), ['1,5 l Milch', 'Brot', '2 Eier', 'Käse', '0,5 kg Mehl']);
});

test('Kein Lookbehind im Code: iPhones vor iOS 16.4 könnten die App sonst nicht starten', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  for (const f of readdirSync(new URL('../../js/', import.meta.url), { recursive: true }).filter(x => x.endsWith('.js'))) {
    for (const line of readFileSync(new URL(`../../js/${f}`, import.meta.url), 'utf8').split('\n')) if (!line.trim().startsWith('//')) assert.ok(!/\(\?<[=!]/.test(line), `${f}: ${line.slice(0, 80)}`);
  }
});

test('Essensplan: gelöschtes eigenes Rezept hinterlässt keine Lücke', () => {
  state.meals.plans = {}; const wk = weekKey(), plan = getWeek(wk), before = structuredClone(plan);
  plan[2].lunch = 'c_weg';
  assert.ok(recipeById(getWeek(wk)[2].lunch), 'neues Gericht'); assert.equal(getWeek(wk)[2].lunch, getWeek(wk)[2].lunch);
  for (const d of [0, 1, 3, 4, 5, 6]) assert.deepEqual(plan[d], before[d]);
});

test('Datum in E-Mails: Vergangenes und halbe Jahreszahlen sind kein Termin', () => {
  const y = new Date().getFullYear() + 1;
  assert.equal(findDate(`Treffen am 24.12.${y} um 10`), `${y}-12-24`); assert.equal(findDate(`am 3.2.${String(y).slice(2)}`), `${y}-02-03`);
  assert.equal(findDate('Rechnung vom 03.01.2020'), null); assert.equal(findDate('Nr. 24.12.202'), null); assert.equal(findDate(`31.4.${y}`), null);
});

test('Jahresrückblick zählt nur das gewählte Jahr', () => {
  const at = k => new Date(`${k}T12:00:00`).getTime();
  Object.assign(state, {
    todos: [{ id: 1, done: true, doneAt: at('2025-03-04') }, { id: 2, done: true, doneAt: at('2025-03-09') }, { id: 5, done: true, doneAt: at('2025-07-09') }, { id: 3, done: true, doneAt: at('2024-12-31') }, { id: 4, done: false }],
    goals: [{ id: 1, title: 'A', year: 2025, done: true }, { id: 2, title: 'B', year: 2025, done: false }, { id: 3, title: 'C', year: 2024, done: true }],
    habits: [{ id: 1, name: 'Lesen', log: { '2025-01-01': true, '2025-01-02': true, '2024-01-01': true } }],
    journal: { e: { '2024-12-31': { m: 1 }, '2025-01-01': { m: 4 }, '2025-01-02': { m: 5, t: ['Sport'] }, '2025-01-03': { m: 5 }, '2025-02-01': { m: 3 }, '2025-02-03': { m: 3 }, '2025-02-05': { m: 4 } } },
    water: { goal: 8, log: { '2025-01-01': 8, '2024-01-01': 4 } }, focus: { sessions: { '2025-05-05': 3 } }, study: { subjects: [], links: [], log: { '2025-05-05': { x: 30, y: 45 } } },
    fitness: { sessions: [{ date: '2025-06-01' }], body: [{ date: '2025-01-01', weight: 80 }, { date: '2025-09-01', weight: 78 }] },
    money: { budget: null, subs: [], expenses: [{ id: 1, amount: 20, cat: 'fun', date: '2025-02-02' }, { id: 2, amount: 10, cat: 'food', date: '2025-03-02' }, { id: 3, amount: 99, cat: 'food', date: '2024-03-02' }] },
  });
  const y = yearStats(2025);
  assert.equal(y.todos.n, 3); assert.equal(y.todos.top, 2); assert.deepEqual(y.goals, { n: 2, done: ['A'] });
  assert.deepEqual(y.habits, { n: 2, best: { name: 'Lesen', n: 2 } });
  assert.equal(y.journal.mood, 4); assert.equal(y.journal.best, 0); assert.equal(y.journal.streak, 3);
  assert.equal(y.water, 2); assert.equal(y.study, 75); assert.equal(y.focus, 3); assert.deepEqual(y.weight, { from: 80, to: 78 });
  assert.equal(y.money.n, 30); assert.equal(y.money.avg, 15); assert.equal(y.money.topCat.key, 'fun');
  assert.deepEqual(reviewYears().slice(0, 2), [2024, 2025]);
});

test('Checkliste: Enter setzt fort, leere Zeile beendet, Taste schaltet um', async () => {
  const { nextLine, toggleCheck } = await import('../../js/services/checklist.js');
  assert.deepEqual(nextLine('- [x] Milch', 11), { text: '- [x] Milch\n- [ ] ', pos: 18 });
  assert.deepEqual(nextLine('- [ ] A\n- [ ] \nB', 14), { text: '- [ ] A\n\nB', pos: 8 });
  assert.equal(nextLine('Text', 4), null); assert.equal(nextLine('- [ ] A', 0), null);
  assert.deepEqual(toggleCheck('A\nBrot', 6), { text: 'A\n- [ ] Brot', pos: 12 });
  assert.deepEqual(toggleCheck('A\n- [ ] Brot', 12), { text: 'A\nBrot', pos: 6 });
});

test('Training: Verlauf und Bestwerte je Übung', async () => {
  const { exerciseProgress, newRecords, lastWeight } = await import('../../js/services/fitness.js');
  state.fitness = { workouts: [], plan: {}, body: [], goalWeight: null, sessions: [
    { date: '2026-01-05', weights: { Bank: 45, Rudern: 30 } }, { date: '2026-01-01', weights: { Bank: 41.25 } }, { date: '2026-01-09', weights: { Bank: 42.5 } }] };
  assert.deepEqual(exerciseProgress(), [{ name: 'Bank', n: 3, now: 42.5, first: 41.25, best: 45 }]);
  state.fitness.sessions.reverse(); assert.equal(lastWeight('Bank'), 42.5); assert.equal(lastWeight('Rudern'), 30); assert.equal(lastWeight('X'), null);
  assert.deepEqual(newRecords({ Bank: 45, Rudern: 32.5, Neu: 10 }, '2026-01-12'), ['Rudern']);
});
