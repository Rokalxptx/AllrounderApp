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
