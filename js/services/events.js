// Termine: Abfrage pro Tag, Anzeige der Uhrzeit und Änderungen an Serien
import { state, uid } from '../store.js';
import { dkey, parseKey, addDays, occurrenceStart, spanOf, fmtDate, relDay } from '../util.js';

export const isSeries = e => !!e.repeat && e.repeat !== 'none';
const shiftKey = (k, n) => dkey(addDays(parseKey(k), n));
const diff = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 864e5);

// Uhrzeit, zu der ein Termin an Tag k beginnt ('' = ganztägig oder er läuft schon seit gestern)
export const startHm = (e, k) => (e.allDay || !e.time || occurrenceStart(e, k) !== k ? '' : e.time);
// Bis wann er an Tag k läuft ('24:00' = über Mitternacht oder bis Tagesende)
export function endHm(e, k) {
  if (e.allDay || !e.time) return '24:00';
  const s = occurrenceStart(e, k), span = spanOf(e);
  if (span) return s && diff(s, k) === span && e.endTime ? e.endTime : '24:00';
  return !e.endTime ? e.time : e.endTime > e.time ? e.endTime : '24:00';
}

export const eventsOn = k => state.events.filter(e => occurrenceStart(e, k) !== null)
  .sort((a, b) => startHm(a, k).localeCompare(startHm(b, k)) || a.title.localeCompare(b.title));

// „10:00–11:00 Uhr“, „Ganztägig“, „Tag 2 von 5“, „Tag 1 von 3 · ab 18:00 Uhr“
export function whenText(e, k) {
  const span = spanOf(e);
  if (!span) return e.allDay || !e.time ? 'Ganztägig' : `${e.time}${e.endTime ? '–' + e.endTime : ''} Uhr`;
  const n = diff(occurrenceStart(e, k) || e.date, k) + 1;
  const t = e.allDay || !e.time ? '' : n === 1 ? ` · ab ${e.time} Uhr` : n === span + 1 && e.endTime ? ` · bis ${e.endTime} Uhr` : '';
  return `Tag ${n} von ${span + 1}${t}`;
}
// Ganze Angabe zum Teilen: „Fr., 1. Jan. bis So., 3. Jan., 10:00 Uhr“
export function fullWhen(e, k = e.date) {
  const span = spanOf(e), time = e.allDay || !e.time ? '' : `, ${e.time}${!span && e.endTime ? '–' + e.endTime : ''} Uhr`;
  return `${fmtDate(k)}${span ? ` bis ${fmtDate(shiftKey(k, span))}` : ''}${time}`;
}
export const mapsUrl = place => `https://maps.apple.com/?q=${encodeURIComponent(place)}`;

// Werte fürs Bearbeiten: der angetippte Termin einer Serie mit seinem eigenen Datum
export const atDate = (e, k) => ({ ...e, date: k, endDate: spanOf(e) ? shiftKey(k, spanOf(e)) : '' });

// Nur diesen Termin der Serie ändern: aus der Serie nehmen und als eigenen Termin ablegen
export function changeOne(ev, k, data) {
  ev.skip = [...new Set([...(ev.skip || []), k])].sort();
  const { id, skip, until, uidExt, src, ...rest } = ev;
  const own = { ...rest, ...data, id: uid(), repeat: 'none', until: '' };
  state.events.push(own);
  return own;
}
// Alle Termine ändern: wurde das Datum verschoben, verschiebt sich die ganze Serie mit
export function changeAll(ev, k, data) {
  const n = diff(k, data.date), span = data.endDate && data.endDate > data.date ? diff(data.date, data.endDate) : 0;
  const date = shiftKey(ev.date, n);
  Object.assign(ev, data, { date, endDate: span ? shiftKey(date, span) : '' });
  if (n && ev.skip) ev.skip = ev.skip.map(x => shiftKey(x, n));
}
export function deleteOne(ev, k) { ev.skip = [...new Set([...(ev.skip || []), k])].sort(); }
export function deleteFrom(ev, k) {
  if (k <= ev.date) state.events = state.events.filter(x => x.id !== ev.id);
  else ev.until = shiftKey(k, -1);
}
// Verschieben um n Tage, bei Serien nur diesen einen. Gibt den neuen Tag zurück
export function moveBy(ev, k, n) {
  const to = shiftKey(k, n);
  if (isSeries(ev)) changeOne(ev, k, atDate(ev, to));
  else Object.assign(ev, { date: to, endDate: spanOf(ev) ? shiftKey(to, spanOf(ev)) : '' });
  return relDay(to);
}
