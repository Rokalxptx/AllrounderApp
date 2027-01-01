import test from 'node:test';
import assert from 'node:assert/strict';
import { merge3, shared, withLocal, undoTo } from '../../js/services/syncmerge.js';

const T = (id, title, x = {}) => ({ id, title, done: false, ...x });
const base = { todos: [T('a', 'A'), T('b', 'B'), T('c', 'C')], habits: [{ id: 'h', log: { d1: true } }], water: { log: { d1: 3 } }, stocks: { watchlist: ['X', 'Y'] }, settings: { tabs2: ['a', 'b'] }, games: { xp: 10, sudoku: { grid: [1, 0, 0] } } };
const clone = x => JSON.parse(JSON.stringify(x));

test('Änderungen beider Geräte bleiben erhalten', () => {
  const l = clone(base), r = clone(base);
  l.todos.push(T('n1', 'vom Handy')); l.todos[0].done = true; l.habits[0].log.d2 = true; l.stocks.watchlist.push('L');
  r.todos.push(T('n2', 'vom PC')); r.todos[0].title = 'A neu'; r.habits[0].log.d3 = true; r.stocks.watchlist = ['Y', 'R'];
  for (const p of ['l', 'r']) {
    const m = merge3(base, l, r, p);
    assert.deepEqual(m.todos.map(x => x.id).sort(), ['a', 'b', 'c', 'n1', 'n2']);
    assert.deepEqual(m.todos.find(x => x.id === 'a'), T('a', 'A neu', { done: true }));
    assert.deepEqual(m.habits[0].log, { d1: true, d2: true, d3: true });
    assert.deepEqual([...m.stocks.watchlist].sort(), ['L', 'R', 'Y']);
  }
});
test('Gelöschtes bleibt gelöscht, außer es wurde drüben geändert', () => {
  const l = clone(base), r = clone(base);
  l.todos = l.todos.filter(x => x.id === 'a'); r.todos[1].title = 'B neu'; r.water.log.d2 = 1;
  assert.deepEqual(merge3(base, l, r).todos.map(x => x.id), ['a', 'b']);
});
test('Erstes Verbinden: nichts geht verloren, Einstellungen vom vorhandenen Gerät', () => {
  const l = { todos: [T('neu', 'x')], settings: { tabs2: ['z'] } };
  const m = merge3(undefined, l, base, 'r');
  assert.equal(m.todos.length, 4); assert.deepEqual(m.settings.tabs2, ['a', 'b']);
});
test('Spielstände werden nicht gemischt', () => {
  const l = clone(base), r = clone(base);
  l.games = { xp: 15, sudoku: { grid: [1, 2, 0], n: 1 } }; r.games = { xp: 30, sudoku: { grid: [1, 0, 3], m: 1 } };
  assert.deepEqual(merge3(base, l, r, 'l').games, { xp: 30, sudoku: { grid: [1, 2, 0], n: 1 } });
});
test('Kurse und Mails bleiben auf dem Gerät', () => {
  const st = { _updated: 5, todos: [], stocks: { quotes: { A: 1 }, watchlist: ['A'] }, mail: { messages: [1], rules: {} }, settings: { seenVersion: 'v', name: 'R' } };
  const s = shared(st);
  assert.deepEqual(s, { todos: [], stocks: { watchlist: ['A'] }, mail: { rules: {} }, settings: { name: 'R' } });
  assert.deepEqual(withLocal(s, st), st);
});

test('Rückgängig nimmt nur die eine Aktion zurück', () => {
  const st = todos => ({ todos, settings: { name: 'A' }, stocks: { quotes: { X: { price: 1 } } } });
  const a = { id: 'a', title: 'Eins' }, b = { id: 'b', title: 'Zwei' }, c = { id: 'c', title: 'Neu' };
  const now = st([{ ...b, title: 'Zwei geändert' }, c]); now.stocks.quotes.X.price = 2;
  const r = undoTo(st([a, b]), st([b]), now);
  assert.deepEqual(r.todos.map(x => x.title).sort(), ['Eins', 'Neu', 'Zwei geändert']);
  assert.equal(r.stocks.quotes.X.price, 2);
  // ohne spätere Änderung: genau der alte Stand, auch in der alten Reihenfolge
  assert.deepEqual(undoTo(st([a, b]), st([b]), st([b])), st([a, b]));
});
