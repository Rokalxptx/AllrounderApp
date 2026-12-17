// Gesetzliche Feiertage in Deutschland (bundesweit + je Bundesland)
import { state } from '../store.js';
import { easter } from '../seasons.js';
import { dkey, addDays } from '../util.js';

export const STATES = { '': 'Nur bundesweite', BW: 'Baden-Württemberg', BY: 'Bayern', BE: 'Berlin', BB: 'Brandenburg', HB: 'Bremen', HH: 'Hamburg', HE: 'Hessen', MV: 'Mecklenburg-Vorpommern', NI: 'Niedersachsen', NW: 'Nordrhein-Westfalen', RP: 'Rheinland-Pfalz', SL: 'Saarland', SN: 'Sachsen', ST: 'Sachsen-Anhalt', SH: 'Schleswig-Holstein', TH: 'Thüringen' };

const cache = {};
export function holidaysOf(y, region = state.settings.region || '') {
  const ck = y + region;
  if (cache[ck]) return cache[ck];
  const e = easter(y);
  const d = (m, day) => dkey(new Date(y, m - 1, day));
  const off = n => dkey(addDays(e, n));
  const list = [
    [d(1, 1), 'Neujahr'], [off(-2), 'Karfreitag'], [off(0), 'Ostersonntag'], [off(1), 'Ostermontag'], [d(5, 1), 'Tag der Arbeit'],
    [off(39), 'Christi Himmelfahrt'], [off(49), 'Pfingstsonntag'], [off(50), 'Pfingstmontag'], [d(10, 3), 'Tag der Deutschen Einheit'],
    [d(12, 24), 'Heiligabend', true], [d(12, 25), '1. Weihnachtstag'], [d(12, 26), '2. Weihnachtstag'], [d(12, 31), 'Silvester', true],
  ];
  const r = region;
  if (['BW', 'BY', 'ST'].includes(r)) list.push([d(1, 6), 'Heilige Drei Könige']);
  if (['BE', 'MV'].includes(r)) list.push([d(3, 8), 'Frauentag']);
  if (['BW', 'BY', 'HE', 'NW', 'RP', 'SL'].includes(r)) list.push([off(60), 'Fronleichnam']);
  if (r === 'SL') list.push([d(8, 15), 'Mariä Himmelfahrt']);
  if (r === 'TH') list.push([d(9, 20), 'Weltkindertag']);
  if (['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'].includes(r)) list.push([d(10, 31), 'Reformationstag']);
  if (['BW', 'BY', 'NW', 'RP', 'SL'].includes(r)) list.push([d(11, 1), 'Allerheiligen']);
  if (r === 'SN') { const nov23 = new Date(y, 10, 23); const wd = nov23.getDay(); list.push([dkey(addDays(nov23, -((wd + 4) % 7 || 7))), 'Buß- und Bettag']); }
  const map = {};
  for (const [k, name, informal] of list) map[k] = { name, informal: !!informal };
  return (cache[ck] = map);
}

export function holidayOn(k) {
  if (!state.settings.showHolidays && state.settings.showHolidays !== undefined) return null;
  return holidaysOf(Number(k.slice(0, 4)))[k] || null;
}

export function nextHoliday(fromKey = dkey()) {
  const y = Number(fromKey.slice(0, 4));
  const all = [...Object.entries(holidaysOf(y)), ...Object.entries(holidaysOf(y + 1))]
    .filter(([k, h]) => k > fromKey && !h.informal).sort((a, b) => a[0].localeCompare(b[0]));
  return all[0] ? { date: all[0][0], ...all[0][1] } : null;
}
