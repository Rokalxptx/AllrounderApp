import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { isNoise, newsEvent } from '../../js/services/newsrank.js';

mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T19:00:00Z') });
globalThis.localStorage ||= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.addEventListener ||= () => {};
globalThis.document ||= { addEventListener() {}, visibilityState: 'visible' };
const { state } = await import('../../js/store.js');
const { important } = await import('../../js/services/important.js');
const t = Date.now();
const q = (price, pct, o = {}) => ({ price, pct, change: price - price / (1 + pct / 100), prevClose: price / (1 + pct / 100), currency: 'EUR', t, high52: price * 1.5, low52: price * 0.5, ...o });
const set = o => Object.assign(state.stocks, { quotes: {}, holdings: {}, watchlist: [], alerts: {}, plans: [], news: [], privacy: false }, o);
const kinds = () => important().map(x => x.kind);

test('Füllstoff und echte Ereignisse in Schlagzeilen (echte Beispiele vom 22.12.2026)', () => {
  for (const h of ['Apple-Aktie bei 319,25 Euro – 0,38 % gestiegen', 'Apple Aktie News: Apple reagiert am Dienstagnachmittag positiv', 'Microsoft-Aktie über 20-Tage-Linie',
    'Dow Jones 30 Industrial-Wert Apple-Aktie: So viel Gewinn hätte eine Investition in Apple von vor einem Jahr abgeworfen', 'Meta Platforms Inc (META) CFDs: Live-Kurs und Spezifikationen',
    'Managed AI-SOC Operations Services Market Forecast to Grow from $8.52 Billion (2026) to $26.38 Billion by 2032']) assert.ok(isNoise(h), h);
  const ev = (h, n) => newsEvent(h, n)?.label ?? null;
  assert.equal(ev('SAP agrees to buy Pigment for $3 billion', ['SAP']), 'Übernahme');
  assert.equal(ev('Nvidia: Ratingagentur stuft den Chipriesen runter', ['NVIDIA']), 'Abstufung');
  assert.equal(ev('Meta Aktie: Kläger zieht wegen Muse vor Gericht', ['Meta']), 'Recht');
  // nur am Rande erwähnt, Frage oder kein Ereignis
  assert.equal(ev('NEC Software Solutions India completes acquisition of A5E Consulting to enhance SAP Services', ['SAP']), null);
  assert.equal(ev('Nächster KI-Coup? SAP-Aktie im Fokus wegen Übernahmeplänen', ['SAP']), null);
  assert.equal(ev('Allianz Aktie: Tewes-Kampelmann übernimmt die Finanzen', ['Allianz']), null);
  assert.equal(ev('Apple (AAPL): iPhone, Wearables, and Mac Sales Beat Expectations Ahead of Major Launch Cycle', ['Apple']), null);
  assert.equal(ev('Tesla: Der nächste Schritt', ['Tesla']), null);
});

test('Wichtig für dich: ruhiger Tag bleibt leer, Auffälliges steht oben', () => {
  set({ quotes: { 'SAP.DE': q(200, 0.8) }, holdings: { 'SAP.DE': { qty: 2, price: 200, lots: [{ id: '1', qty: 2, price: 200, date: '2026-05-04' }] } } });
  assert.deepEqual(kinds(), []);
  set({ quotes: { 'SAP.DE': q(200, -6), 'BMW.DE': q(80, 4.5) }, watchlist: ['BMW.DE'], holdings: { 'SAP.DE': { qty: 2, price: 250, lots: [{ id: '1', qty: 2, price: 250, date: '2026-05-04' }] } } });
  const l = important();
  assert.equal(l[0].sym, 'SAP.DE'); assert.match(l[0].text, /in deinem Depot/);
  assert.ok(!l.some(x => x.sym === 'BMW.DE'), 'Watchlist braucht eine stärkere Bewegung');
  state.stocks.privacy = true;
  assert.ok(!important().some(x => /€/.test(x.text + x.title)), 'verborgene Beträge bleiben verborgen');
});

test('Wichtig für dich: Alarm, Sparplan, Freibetrag', () => {
  set({ quotes: { 'SAP.DE': q(200, 0.1) }, alerts: { 'SAP.DE': { above: 199, firedAbove: true, at: t - 3600e3 } }, plans: [{ id: 'p', sym: 'SAP.DE', amount: 50, day: 23, start: '2026-01-01', last: '2026-11-23' }],
    holdings: { 'SAP.DE': { qty: 2, price: 100, lots: [{ id: '1', qty: 2, price: 100, date: '2026-05-04' }] } } });
  assert.deepEqual(kinds(), ['alarm', 'tax', 'plan']);
  state.stocks.alerts['SAP.DE'].at = t - 3 * 864e5;
  assert.deepEqual(kinds(), ['tax', 'plan']);
  state.stocks.alerts = { 'SAP.DE': { above: 203 } };
  assert.equal(important()[0].kind, 'alarm');
  assert.ok(important({ max: 1 }).length === 1);
});
