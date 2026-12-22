import test from 'node:test';
import assert from 'node:assert/strict';
import { occursOn, occurrenceStart, nextDate, nextOccurrence } from '../../js/util.js';
import { parseNatural } from '../../js/services/natural.js';
import { parseItem, splitItems } from '../../js/services/shopping.js';
import { parseExpense, guessCat, chargesIn } from '../../js/services/money.js';

test('Wiederholungen und mehrtägige Termine', () => {
  const m = { date: '2026-01-31', repeat: 'monthly' };
  assert.deepEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-04-29'].map(k => occursOn(m, k)), [true, true, true, false]);
  const w = { date: '2026-03-02', repeat: 'weekly', until: '2026-04-30', skip: ['2026-03-16'] };
  assert.deepEqual(['2026-03-09', '2026-03-16', '2026-03-30', '2026-05-04'].map(k => occursOn(w, k)), [true, false, true, false]);
  const u = { date: '2026-12-30', endDate: '2027-01-03', repeat: 'none' };
  assert.equal(occurrenceStart(u, '2027-01-02'), '2026-12-30'); assert.equal(occursOn(u, '2027-01-04'), false); assert.equal(occursOn(u, '2026-12-29'), false);
  const s = { date: '2026-06-06', endDate: '2026-06-07', repeat: 'weekly' };
  assert.equal(occurrenceStart(s, '2026-06-14'), '2026-06-13'); assert.equal(nextOccurrence(s, '2026-06-08'), '2026-06-13');
  assert.equal(occursOn({ date: '2026-10-19', repeat: 'biweekly' }, '2026-11-02'), true); // über die Zeitumstellung
});
test('Nächste Fälligkeit am Monatsende', () => {
  assert.equal(nextDate('2026-01-31', 'monthly'), '2026-02-28'); assert.equal(nextDate('2026-02-28', 'monthly', 31), '2026-03-31');
  assert.equal(nextDate('2028-02-29', 'yearly'), '2029-02-28'); assert.equal(nextDate('2026-12-31', 'monthly'), '2027-01-31');
});
test('Texteingabe', () => {
  const now = new Date(2026, 11, 22, 12, 0); // Dienstag
  const cases = {
    'Zahnarzt Freitag 15 Uhr': ['Zahnarzt', '2026-12-25', '15:00'],
    'Kapitel 3-4 lesen': ['Kapitel 3-4 lesen', null, null],
    'Lernen von 10 bis 12': ['Lernen', '2026-12-23', '10:00', '12:00'],
    'Meeting morgen 14-15 Uhr': ['Meeting', '2026-12-23', '14:00', '15:00'],
    'Kino heute Abend 8 Uhr': ['Kino', '2026-12-22', '20:00'],
    'Essen heute abend': ['Essen', '2026-12-22', '19:00'],
    'Sport morgen früh': ['Sport', '2026-12-23', '08:00'],
    'Treffen halb 8 abends': ['Treffen', '2026-12-22', '19:30'],
    'Anruf viertel nach 3': ['Anruf', '2026-12-23', '03:15'],
    'Präsentation nächste Woche Freitag': ['Präsentation', '2027-01-01', null],
    'Party ab 20 Uhr am Samstag': ['Party', '2026-12-26', '20:00'],
    'Friseur Fr 10 Uhr': ['Friseur', '2026-12-25', '10:00'],
    'Miete jeden Monat am 1.': ['Miete', '2027-01-01', null],
    'Miete jeden Monat am 31.': ['Miete', '2026-12-31', null],
    'Training jeden Dienstag 18 Uhr': ['Training', '2026-12-22', '18:00'],
    'Abgabe 31.01.': ['Abgabe', '2027-01-31', null],
    'Arzt 24.12. 9:30': ['Arzt', '2026-12-24', '09:30'],
    'Kuchen 1.5 Stunden backen': ['Kuchen 1.5 Stunden backen', null, null],
    'Um 9 joggen': ['Joggen', '2026-12-23', '09:00'],
    'Oma besuchen Sa': ['Oma besuchen', '2026-12-26', null],
    'So viel wie möglich lernen': ['So viel wie möglich lernen', null, null],
    'TÜV in 2 Wochen': ['TÜV', '2027-01-05', null],
  };
  for (const [txt, [title, date, time, end]] of Object.entries(cases)) {
    const p = parseNatural(txt, now); assert.deepEqual([p.title, p.date, p.time, p.endTime], [title, date, time, end ?? null], txt);
  }
});
test('Einkauf', () => {
  assert.deepEqual(splitItems('1,5 l Milch, Brot,Eier; 2x Skyr'), ['1,5 l Milch', 'Brot', 'Eier', '2x Skyr']);
  const p = t => Object.values(parseItem(t));
  assert.deepEqual(p('1,5 l Milch'), ['Milch', 1.5, 'l']); assert.deepEqual(p('2x Skyr'), ['Skyr', 2, '']); assert.deepEqual(p('Milch x2'), ['Milch', 2, '']);
  assert.deepEqual(p('Hack 500g'), ['Hack', 500, 'g']); assert.deepEqual(p('500g Hack'), ['Hack', 500, 'g']); assert.deepEqual(p('Lachs'), ['Lachs', null, '']); assert.deepEqual(p('2 Gurken'), ['Gurken', 2, '']);
});
test('Ausgaben', () => {
  const p = t => { const x = parseExpense(t); return [x.amount, x.note, x.cat]; };
  assert.deepEqual(p('2 Döner 14 €'), [14, '2 Döner', 'eat']); assert.deepEqual(p('1.234,50 € Laptop'), [1234.5, 'Laptop', 'other']);
  assert.deepEqual(p('12,50 Döner'), [12.5, 'Döner', 'eat']); assert.deepEqual(p('Rewe 34,20'), [34.2, 'Rewe', 'food']); assert.deepEqual(p('5€ Kaffee #freizeit'), [5, 'Kaffee', 'fun']);
  assert.deepEqual(p('Miete 1200'), [1200, 'Miete', 'home']);
  assert.equal(guessCat('Reise nach Barcelona'), 'other'); assert.equal(guessCat('Eis'), 'eat'); assert.equal(guessCat('dm Einkauf'), 'food');
  const sub = { start: '2026-01-31', cycle: 'monthly', amount: 5, paused: true, pausedAt: '2026-04-01' };
  assert.deepEqual([chargesIn(sub, '2026-02'), chargesIn(sub, '2026-03'), chargesIn(sub, '2026-04')], [['2026-02-28'], ['2026-03-31'], []]);
});
import { importIcs, exportIcs } from '../../js/services/ics.js';
import { state } from '../../js/store.js';
import { changeOne, changeAll, deleteFrom, moveBy, whenText, eventsOn, endHm } from '../../js/services/events.js';
import { streak } from '../../js/services/habits.js';

const ics = (...ev) => ['BEGIN:VCALENDAR', ...ev.flatMap(e => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const reset = () => { state.events = []; };
const pick = (...f) => state.events.map(e => f.map(x => e[x]));
test('ICS: mehrtägig, Ort, Erinnerung, Serien', () => {
  reset();
  importIcs(ics(
    ['UID:a', 'SUMMARY:Urlaub\\, Meer', 'DTSTART;VALUE=DATE:20270701', 'DTEND;VALUE=DATE:20270711', 'LOCATION:Kreta'],
    ['UID:b', 'SUMMARY:Vorlesung', 'DTSTART;TZID="Europe/Berlin":20270104T100000', 'DTEND;TZID="Europe/Berlin":20270104T113000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5', 'EXDATE;TZID=Europe/Berlin:20270111T100000', 'DESCRIPTION:Raum 3', 'BEGIN:VALARM', 'TRIGGER:-PT15M', 'DESCRIPTION:Reminder', 'END:VALARM'],
    ['UID:b', 'SUMMARY:Vorlesung (verlegt)', 'RECURRENCE-ID;TZID=Europe/Berlin:20270106T100000', 'DTSTART;TZID=Europe/Berlin:20270107T120000'],
    ['UID:c', 'SUMMARY:Nachtschicht', 'DTSTART:20270201T220000', 'DURATION:PT8H'],
  ));
  assert.deepEqual(pick('title', 'date', 'endDate', 'repeat', 'until', 'place', 'remind', 'note'), [
    ['Urlaub, Meer', '2027-07-01', '2027-07-10', 'none', '', 'Kreta', '', ''],
    ['Vorlesung', '2027-01-04', '', 'weekly', '2027-01-18', '', '15', 'Raum 3'],
    ['Vorlesung', '2027-01-06', '', 'weekly', '2027-01-18', '', '15', 'Raum 3'],
    ['Vorlesung (verlegt)', '2027-01-07', '', 'none', '', '', '', ''],
    ['Nachtschicht', '2027-02-01', '2027-02-02', 'none', '', '', '', '']]);
  const on = k => eventsOn(k).map(e => e.title);
  assert.deepEqual(['2027-01-04', '2027-01-06', '2027-01-07', '2027-01-11', '2027-01-13', '2027-01-18', '2027-01-20'].map(k => on(k).length), [1, 0, 1, 0, 1, 1, 0]);
  assert.equal(whenText(state.events[4], '2027-02-02'), 'Tag 2 von 2 · bis 06:00 Uhr');
});
test('ICS: erneuter Import aktualisiert, Export und Import passen zusammen', () => {
  reset();
  const v = t => ics(['UID:x', `SUMMARY:${t}`, 'DTSTART:20270201T100000', 'DTEND:20270201T110000']);
  assert.deepEqual(importIcs(v('Alt')), { added: 1, updated: 0, skipped: 0 });
  state.events[0].color = '#ef4444'; state.events[0].title = 'Selbst umbenannt';
  assert.equal(importIcs(v('Alt')).skipped, 1); assert.equal(state.events[0].title, 'Selbst umbenannt');
  assert.equal(importIcs(v('Neu')).updated, 1); assert.deepEqual(pick('title', 'color'), [['Neu', '#ef4444']]);
  reset();
  state.events.push({ id: 'k1', title: 'Übung mit sehr langem Titel, der die Zeile sprengt; und Umlauten äöü ÄÖÜ ß', date: '2027-03-01', endDate: '', time: '09:00', endTime: '10:00', allDay: false, place: 'Halle 2, Hof', repeat: 'weekly', until: '2027-05-31', skip: ['2027-03-08'], remind: '30', color: '', note: 'a\\nb\nc' },
    { id: 'k2', title: 'Reise', date: '2027-04-01', endDate: '2027-04-03', time: '', endTime: '', allDay: true, place: '', repeat: 'none', until: '', skip: [], remind: '', color: '', note: '' });
  const want = JSON.parse(JSON.stringify(state.events)), text = exportIcs();
  assert.ok(text.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  assert.deepEqual(importIcs(text), { added: 0, updated: 0, skipped: 2 });
  reset(); importIcs(text);
  assert.deepEqual(state.events.map(({ id, uidExt, src, ...e }) => e), want.map(({ id, ...e }) => e));
});
test('ICS: besondere Regeln werden zu einzelnen Terminen', () => {
  reset(); const y = new Date().getFullYear();
  importIcs(ics(['UID:s', 'SUMMARY:Stammtisch', `DTSTART;VALUE=DATE:${y}0101`, 'RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=4']));
  assert.ok(state.events.length === 4 && state.events.slice(1).every(e => { const d = new Date(e.date + 'T12:00'); return d.getDay() === 2 && d.getDate() > 7 && d.getDate() < 15; }));
});
test('Serien: nur einen, alle, ab hier', () => {
  const mk = () => { reset(); state.events.push({ id: 's', title: 'Training', date: '2027-01-05', time: '18:00', endTime: '19:00', repeat: 'weekly' }); return state.events[0]; };
  const n = k => eventsOn(k).length;
  let e = mk(); changeOne(e, '2027-01-12', { title: 'Training', date: '2027-01-13', time: '20:00' });
  assert.deepEqual([n('2027-01-05'), n('2027-01-12'), n('2027-01-13'), n('2027-01-19')], [1, 0, 1, 1]);
  e = mk(); e.skip = ['2027-01-19']; changeAll(e, '2027-01-12', { title: 'Neu', date: '2027-01-14', endDate: '' });
  assert.deepEqual([e.date, e.skip, n('2027-01-14'), n('2027-01-21'), n('2027-01-28')], ['2027-01-07', ['2027-01-21'], 1, 0, 1]);
  e = mk(); deleteFrom(e, '2027-01-19'); assert.deepEqual([n('2027-01-12'), n('2027-01-19')], [1, 0]);
  e = mk(); deleteFrom(e, '2027-01-05'); assert.equal(state.events.length, 0);
  e = mk(); moveBy(e, '2027-01-12', 1); assert.deepEqual([n('2027-01-12'), n('2027-01-13'), n('2027-01-19')], [0, 1, 1]);
  assert.equal(endHm({ date: '2027-01-01', time: '22:00', endTime: '02:00' }, '2027-01-01'), '24:00');
});
test('Gewohnheiten mit Wochenziel', () => {
  const log = Object.fromEntries(['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-14', '2026-12-16', '2026-12-20', '2026-12-21'].map(k => [k, true]));
  const now = new Date(2026, 11, 22, 12);
  assert.deepEqual(streak({ perWeek: 3, log }, now), { n: 2, unit: 'Wochen' }); assert.deepEqual(streak({ log }, now), { n: 2, unit: 'Tage' });
});
