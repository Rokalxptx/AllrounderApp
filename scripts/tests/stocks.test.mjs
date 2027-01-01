import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { dailySeries, splitsOf, tradeDay } from '../lib/daily.mjs';
import { usHoliday, usShort, xetraHoliday, marketStatus } from '../../js/services/markethours.js';

const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} statt ${b}`);
const at = s => Date.parse(s) / 1000;
const yahoo = (rows, price, now, off = 3600) => ({ timestamp: rows.map(r => at(r[0])), indicators: { quote: [{ close: rows.map(r => r[1]) }] }, meta: { regularMarketPrice: price, regularMarketTime: at(now), gmtoffset: off } });

test('Tagesreihe: fehlender Schlusskurs vom Vortag (SAP am 22.12.2026)', () => {
  const rows = [['2026-12-17T08:00Z', 183.34], ['2026-12-18T08:00Z', 187.2], ['2026-12-21T08:00Z', null]];
  // morgens vor Börsenstart: der letzte Kurs ist der von gestern, der Vortag ist Freitag
  let p = dailySeries(yahoo(rows, 190.16, '2026-12-21T16:39Z')).map(x => x[1]);
  assert.deepEqual(p, [183.34, 187.2, 190.16]);
  // kurz nach Börsenstart: Vortag ist Montag, aus dem gespeicherten Stand oder den Viertelstunden
  const open = yahoo([...rows, ['2026-12-22T08:00Z', 188.6]], 188.68, '2026-12-22T08:01Z');
  const intra = [[at('2026-12-21T16:15Z'), 189.9], [at('2026-12-22T08:00Z'), 188.6]];
  assert.deepEqual(dailySeries(open, intra, { price: 190.16, t: Date.parse('2026-12-21T16:39Z') }).map(x => x[1]), [183.34, 187.2, 190.16, 188.68]);
  assert.deepEqual(dailySeries(open, intra).map(x => x[1]), [183.34, 187.2, 189.9, 188.68]);
  // normaler Tag bleibt unverändert, alte Lücken auch
  assert.deepEqual(dailySeries(yahoo([['2026-12-21T08:00Z', 5], ['2026-12-22T08:00Z', 6]], 7, '2026-12-22T12:00Z')).map(x => x[1]), [5, 7]);
  assert.deepEqual(splitsOf({ events: { splits: { a: { date: 86400 * 20000, numerator: 10, denominator: 1 } } } }), [[20000, 10]]);
  // US-Handelstag beginnt um 14:30 Uhr UTC und bleibt der 22.12., Devisen starten im Sommer um 23 Uhr UTC am Vortag
  assert.equal(tradeDay(at('2026-12-22T14:30Z'), { meta: { gmtoffset: -18000 } }), at('2026-12-22T00:00Z') / 86400);
  assert.equal(tradeDay(at('2026-07-01T23:00Z'), { meta: { gmtoffset: 3600 } }), at('2026-07-02T00:00Z') / 86400);
});

test('Börsenfeiertage wie im offiziellen Kalender', () => {
  const nyse = ['2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
    '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
    '2028-01-17', '2028-02-21', '2028-04-14', '2028-05-29', '2028-06-19', '2028-07-04', '2028-09-04', '2028-11-23', '2028-12-25'];
  const got = [], short = [];
  for (let d = Date.UTC(2026, 0, 1); d < Date.UTC(2029, 0, 1); d += 864e5) { const k = new Date(d).toISOString().slice(0, 10), wd = new Date(d).getUTCDay(); if (wd % 6 && usHoliday(k)) got.push(k); if (wd % 6 && usShort(k)) short.push(k); }
  assert.deepEqual(got, nyse); assert.deepEqual(short, ['2026-11-27', '2026-12-24', '2027-11-26', '2028-07-03', '2028-11-24']);
  assert.deepEqual(['2027-03-26', '2027-03-29', '2027-12-24', '2027-12-31', '2027-05-06'].map(xetraHoliday), [true, true, true, true, false]);
  const o = s => { const m = marketStatus(new Date(s)); return [m.xetra, m.us]; };
  assert.deepEqual(o('2026-12-23T15:00Z'), [true, true]);
  assert.deepEqual(o('2026-12-24T15:00Z'), [false, true]); assert.deepEqual(o('2026-12-24T18:30Z'), [false, false]);
  assert.deepEqual(o('2026-12-30T13:30Z'), [false, false]); assert.deepEqual(o('2026-12-30T12:30Z'), [true, false]);
  assert.deepEqual(o('2026-03-16T14:00Z'), [true, true]); // USA schon Sommerzeit: Start um 14:30 Uhr deutscher Zeit
  assert.deepEqual(o('2026-12-26T15:00Z'), [false, false]);
});

// ---------- App-Rechnungen mit fester Uhr ----------
mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T16:00:00Z') });
const files = {};
globalThis.fetch = async u => { const k = String(u).split('?')[0]; return { ok: k in files, status: k in files ? 200 : 404, json: async () => files[k] }; };
const { state } = await import('../../js/store.js');
const S = await import('../../js/services/stocks.js');
const D = await import('../../js/services/depotseries.js');
const dn = k => Math.floor(Date.parse(k + 'T12:00Z') / 864e5), T = s => Date.parse(s);
const days = (from, n) => Array.from({ length: n }, (_, i) => dn(from) + i);
files['data/universe.json'] = [['AAA.DE', 'Alpha', 'DE', 'Tech'], ['USA', 'Usa Inc', 'US', 'Tech'], ['EUNL.DE', 'MSCI World', 'ETF', 'ETF'], ['BTC-USD', 'Bitcoin', 'CRYPTO', 'Krypto']];
await S.getUniverse();
const reset = (quotes, holdings) => { state.stocks.quotes = { 'EURUSD=X': { price: 1.25, currency: 'USD', t: T('2026-12-22T15:55Z') }, ...quotes }; state.stocks.holdings = {}; for (const [k, l] of Object.entries(holdings)) S.setLots(k, l); };
const lot = (qty, price, date, x = {}) => ({ id: `${date}${qty}`, qty, price, eur: price, date, ...x });

test('„Heute“: Kauf von heute zählt ab Kaufkurs, alter US-Kurs nicht', () => {
  reset({
    'AAA.DE': { price: 110, change: 10, prevClose: 100, currency: 'EUR', t: T('2026-12-22T15:00Z') },
    USA: { price: 50, change: 5, currency: 'USD', t: T('2026-12-21T21:00Z') },
  }, { 'AAA.DE': [lot(1, 90, '2026-01-05'), lot(2, 108, '2026-12-22')], USA: [lot(10, 40, '2026-01-05', { eur: 32 })] });
  const d = S.depot();
  near(d.day, 10 + 2 * 2); assert.equal(d.dayTxt, 'heute'); near(d.total, 330 + 400); near(d.pl, 730 - 306 - 320);
  assert.equal(S.dayWord('2026-12-21'), 'gestern'); assert.equal(S.dayWord('2026-12-18'), 'am Freitag');
});

test('Freibetrag: FIFO, Dividenden nur für gehaltene Stücke, Verlusttopf, Krypto extra', () => {
  const q = { price: 100, change: 0, currency: 'EUR', t: T('2026-12-22T15:00Z') };
  reset({ 'AAA.DE': { ...q, divs: [[dn('2026-03-01'), 2], [dn('2026-11-01'), 2]] } },
    { 'AAA.DE': [lot(10, 50, '2026-02-01'), lot(10, 100, '2026-06-01'), lot(-10, 100, '2026-07-01')] });
  let r = S.taxYear(2026);
  near(r.stock, 500); near(r.div, 40); near(r.used, 540); // Durchschnitt wäre 250; Dividende 10 × 2 + 10 × 2
  reset({ 'AAA.DE': { ...q, divs: [[dn('2026-11-01'), 2]] } }, { 'AAA.DE': [lot(10, 100, '2026-06-01'), lot(-5, 60, '2026-07-01')] });
  r = S.taxYear(2026); near(r.stock, -200); near(r.div, 10); near(r.used, 10);
  reset({ 'AAA.DE': { ...q, divs: [[dn('2026-03-01'), 2]] } }, { 'AAA.DE': [lot(10, 100, '2026-06-01')] });
  near(S.taxYear(2026).div, 0); // erst nach dem Ex-Tag gekauft
  reset({ 'EUNL.DE': q, 'BTC-USD': { ...q, currency: 'USD' } }, { 'EUNL.DE': [lot(10, 50, '2026-01-01'), lot(-10, 100, '2026-07-01')], 'BTC-USD': [lot(2, 100, '2025-01-01'), lot(-1, 300, '2026-07-01'), lot(1, 200, '2026-08-01'), lot(-2, 300, '2026-09-01')] });
  r = S.taxYear(2026); near(r.used, 350); near(r.priv, 100);
});

test('Sparplan: Wochenende und Feiertag → nächster Handelstag, heute erst mit heutigem Kurs', async () => {
  const t = days('2026-10-01', 80).filter(d => ![0, 6].includes(new Date(d * 864e5).getUTCDay()));
  files['data/history/AAA.DE.json'] = { y1: { t, c: t.map(d => d - 20000) } };
  reset({ 'AAA.DE': { price: 100, change: 0, currency: 'EUR', t: T('2026-12-21T16:00Z') } }, {});
  state.stocks.plans = [{ id: 'p', sym: 'AAA.DE', amount: 100, day: 15, start: '2026-11-10', last: '2026-11-10' }];
  assert.equal(await S.runPlans(), 2); // 15.11. ist ein Sonntag
  assert.deepEqual(S.lotsOf('AAA.DE').map(l => [l.date, l.price]), [['2026-11-16', dn('2026-11-16') - 20000], ['2026-12-15', dn('2026-12-15') - 20000]]);
  state.stocks.plans = [{ id: 'h', sym: 'AAA.DE', amount: 100, day: 22, start: '2026-12-01', last: '2026-12-01' }];
  assert.equal(await S.runPlans(), 0);
  state.stocks.quotes['AAA.DE'].t = T('2026-12-22T09:00Z');
  assert.equal(await S.runPlans(), 1); assert.equal(await S.runPlans(), 0);
  state.stocks.plans = [];
});

test('Aktiensplit erkennen und anpassen', async () => {
  const t = days('2026-01-01', 350);
  files['data/history/USA.json'] = { y1: { t, c: t.map(() => 120) } };
  await S.loadHistory('USA');
  reset({ USA: { price: 120, change: 0, currency: 'USD', t: T('2026-12-22T15:00Z'), splits: [[dn('2026-06-10'), 10]] } }, { USA: [lot(5, 1200, '2026-03-02', { eur: 1000 }), lot(1, 121, '2026-08-03', { eur: 100 })] });
  const p = S.pendingSplit('USA'); assert.equal(p.factor, 10); assert.equal(p.ids.length, 1);
  S.applySplit(p);
  near(state.stocks.holdings.USA.qty, 51); near(state.stocks.holdings.USA.costE, 5100); assert.equal(S.pendingSplit('USA'), null);
});

test('Depot-Verlauf: Nachkauf ist keine Rendite, Verlauf beginnt mit dem Kauf', () => {
  const it = (moves, c) => ({ moves, px: d => c[d] });
  // Tag 0–3: 100, 110, 110, 121; Nachkauf von 9 Stück an Tag 2
  let s = D.twr([0, 1, 2, 3], d => d, [it([{ d: -Infinity, n: 1, e: null }, { d: 2, n: 9, e: 110 }], [100, 110, 110, 121])]);
  near(s.at(-1).v, 1.21, 1e-9);
  s = D.twr([0, 1, 2, 3], d => d, [it([{ d: 2, n: 1, e: 105 }], [100, 110, 110, 121])]);
  assert.equal(s[0].t, 1); near(s.at(-1).v, 121 / 105, 1e-9);
  s = D.twr([0, 1, 2], d => d, [it([{ d: -Infinity, n: 2, e: null }, { d: 1, n: -2, e: 120 }], [100, 118, 50])]);
  near(s.at(-1).v, 1.2, 1e-9); // Verkauf zu 120, danach zählt der Kurs nicht mehr
});

test('Finnhub fragt nur US-Aktien ab', () => {
  assert.deepEqual(['AAPL', 'SAP.DE', 'BTC-USD', '^GDAXI', 'EURUSD=X'].map(S.isFinnhubSymbol), [true, false, false, false, false]);
  assert.equal(S.roundPx(0.131249), 0.13125); assert.equal(S.roundPx(341.4249), 341.42);
});
