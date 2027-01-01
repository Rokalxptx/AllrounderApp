// Börsenzeiten mit Feiertagen: Xetra (Frankfurt) und NYSE/Nasdaq (New York), jeweils in Ortszeit der Börse gerechnet
import { easter } from '../seasons.js';
import { dkey, addDays, parseKey } from '../util.js';

const FMT = {};
function zoned(d, tz) {
  const p = (FMT[tz] ||= new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })).formatToParts(d);
  const g = t => p.find(x => x.type === t).value;
  const key = `${g('year')}-${g('month')}-${g('day')}`;
  return { key, wd: parseKey(key).getDay(), mins: Number(g('hour')) * 60 + Number(g('minute')) };
}
const K = (y, m, d) => dkey(new Date(y, m - 1, d));
const nth = (y, m, wd, n) => { const f = new Date(y, m - 1, 1).getDay(); return K(y, m, 1 + (wd - f + 7) % 7 + (n - 1) * 7); };

const cache = {};
function calendar(y) {
  if (cache[y]) return cache[y];
  const e = easter(y), good = dkey(addDays(e, -2));
  const xetra = new Set([K(y, 1, 1), good, dkey(addDays(e, 1)), K(y, 5, 1), K(y, 12, 24), K(y, 12, 25), K(y, 12, 26), K(y, 12, 31)]);
  // letzter Handelstag des Jahres: nur bis 14 Uhr
  let last = new Date(y, 11, 30); while (last.getDay() % 6 === 0) last = addDays(last, -1);
  // USA: Samstag wird am Freitag nachgeholt, Sonntag am Montag (Neujahr am Samstag entfällt)
  const obs = (m, d) => { const x = new Date(y, m - 1, d), wd = x.getDay(); return dkey(addDays(x, wd === 6 ? -1 : wd === 0 ? 1 : 0)); };
  const lastMon = (() => { let x = new Date(y, 4, 31); while (x.getDay() !== 1) x = addDays(x, -1); return dkey(x); })();
  const thanks = nth(y, 11, 4, 4);
  const us = new Set([nth(y, 1, 1, 3), nth(y, 2, 1, 3), good, lastMon, obs(6, 19), obs(7, 4), nth(y, 9, 1, 1), thanks, obs(12, 25)]);
  if (new Date(y, 0, 1).getDay() !== 6) us.add(obs(1, 1));
  // 13 Uhr Schluss: Tag nach Thanksgiving, 3. Juli und Heiligabend (falls Handelstag)
  const early = new Set([dkey(addDays(parseKey(thanks), 1)), K(y, 7, 3), K(y, 12, 24)].filter(k => !us.has(k)));
  return (cache[y] = { xetra, xetraShort: dkey(last), us, early });
}
export const usHoliday = k => calendar(Number(k.slice(0, 4))).us.has(k);
export const usShort = k => calendar(Number(k.slice(0, 4))).early.has(k);
export const xetraHoliday = k => calendar(Number(k.slice(0, 4))).xetra.has(k);

// { weekend, xetra, us: offen?, xetraOff, usOff: heute Feiertag, xetraShort, usShort: heute verkürzt }
export function marketStatus(d = new Date()) {
  const b = zoned(d, 'Europe/Berlin'), n = zoned(d, 'America/New_York');
  const cb = calendar(Number(b.key.slice(0, 4)));
  const bWe = b.wd % 6 === 0, nWe = n.wd % 6 === 0;
  const xetraOff = !bWe && cb.xetra.has(b.key), xShort = !bWe && b.key === cb.xetraShort;
  const usOff = !nWe && usHoliday(n.key), uShort = !nWe && usShort(n.key);
  return {
    weekend: bWe && nWe, xetraOff, usOff, xetraShort: xShort, usShort: uShort,
    xetra: !bWe && !xetraOff && b.mins >= 540 && b.mins < (xShort ? 840 : 1050),
    us: !nWe && !usOff && n.mins >= 570 && n.mins < (uShort ? 780 : 960),
  };
}
export const marketOpen = d => marketStatus(d).us;
