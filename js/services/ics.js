// Kalender-Import/Export im iCalendar-Format (.ics)
import { state, save, uid } from '../store.js';
import { dkey, parseKey, addDays, spanOf, startOfWeek, pad } from '../util.js';

const FREQ_OUT = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', biweekly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const REMIND = [0, 5, 15, 30, 60];

const escText = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
const unescText = s => s.replace(/\\([nN,;\\])/g, (m, c) => (c === 'n' || c === 'N' ? '\n' : c));
const shift = (k, n) => dkey(addDays(parseKey(k), n));
const days = (a, b) => Math.round((parseKey(b) - parseKey(a)) / 864e5);

// Uhrzeit in einer anderen Zeitzone (z. B. ein Flug ab New York) in die Zeit hier umrechnen. Unbekannte Zonen: null
function fromZone(wall, timeZone) {
  try {
    const f = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    const off = t => { const p = Object.fromEntries(f.formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t; };
    return new Date(wall - off(wall - off(wall))); // zweimal, damit es auch am Tag der Zeitumstellung stimmt
  } catch { return null; }
}

function parseDt(value, params = '') {
  // 20261224 | 20261224T183000 | 20261224T173000Z
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  if (!m[4] || /VALUE=DATE(?!-)/.test(params)) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: '', allDay: true };
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), zone = !m[7] && params.match(/TZID="?([^";:]+)/)?.[1];
  const d = m[7] ? new Date(utc) : (zone && fromZone(utc, zone)) || new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // moved: liegt der Termin hier an einem anderen Tag, müssen die Wochentage einer Serie mitwandern
  return { date: dkey(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, allDay: false, moved: days(`${m[1]}-${m[2]}-${m[3]}`, dkey(d)) };
}

// ---------- Wiederholungen ----------
function parseRule(value) {
  const r = Object.fromEntries(value.toUpperCase().split(';').map(x => x.split('=')));
  return {
    freq: r.FREQ, int: Math.max(1, Number(r.INTERVAL) || 1), count: Number(r.COUNT) || 0, until: r.UNTIL ? parseDt(r.UNTIL)?.date || '' : '',
    byday: (r.BYDAY || '').split(',').map(x => x.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/)).filter(Boolean).map(m => ({ n: Number(m[1]) || 0, wd: WD.indexOf(m[2]) })),
    dom: (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number), month: (r.BYMONTH || '').split(',').filter(Boolean).map(Number), pos: Number(r.BYSETPOS) || 0,
  };
}
// Welche Tage eines Monats die Regel trifft (z. B. „2. Dienstag“, „letzter Werktag“)
function monthDays(r, y, m, startDom) {
  const last = new Date(y, m + 1, 0).getDate();
  if (r.byday.length) {
    let hits = [];
    for (let d = 1; d <= last; d++) {
      const wd = new Date(y, m, d).getDay();
      if (r.byday.some(b => b.wd === wd && (!b.n || (b.n > 0 ? Math.ceil(d / 7) === b.n : Math.ceil((last - d + 1) / 7) === -b.n)))) hits.push(d);
    }
    if (r.dom.length) hits = hits.filter(d => r.dom.includes(d));
    return r.pos ? [hits.at(r.pos > 0 ? r.pos - 1 : r.pos)].filter(Boolean) : hits;
  }
  return (r.dom.length ? r.dom.map(d => (d < 0 ? last + 1 + d : d)) : [startDom]).filter(d => d >= 1 && d <= last);
}
function matches(r, start, d) {
  const a = parseKey(start);
  if (r.month.length && !r.month.includes(d.getMonth() + 1)) return false;
  const months = (d.getFullYear() - a.getFullYear()) * 12 + d.getMonth() - a.getMonth();
  switch (r.freq) {
    case 'DAILY': return days(start, dkey(d)) % r.int === 0 && (!r.byday.length || r.byday.some(b => b.wd === d.getDay()));
    case 'WEEKLY': return Math.round((startOfWeek(d) - startOfWeek(a)) / 6048e5) % r.int === 0 && (r.byday.length ? r.byday.some(b => b.wd === d.getDay()) : d.getDay() === a.getDay());
    case 'MONTHLY': return months % r.int === 0 && monthDays(r, d.getFullYear(), d.getMonth(), a.getDate()).includes(d.getDate());
    case 'YEARLY': return (d.getFullYear() - a.getFullYear()) % r.int === 0 && (r.month.length || d.getMonth() === a.getMonth()) && monthDays(r, d.getFullYear(), d.getMonth(), a.getDate()).includes(d.getDate());
    default: return false;
  }
}
function* occurrences(r, start, to) {
  let n = 0;
  for (let d = parseKey(start), k = start; k <= to && (!r.until || k <= r.until); d = addDays(d, 1), k = dkey(d)) {
    if (k !== start && !matches(r, start, d)) continue;
    yield k;
    if (r.count && ++n >= r.count) return;
  }
}
// Regel in die Wiederholungen des Hub übersetzen. Was es hier nicht gibt, wird in einzelne Termine aufgelöst.
// Ergebnis: [{ key, date, repeat, until }]
function plan(start, r) {
  if (!r || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.freq)) return [{ key: '', date: start, repeat: 'none', until: '' }];
  const a = parseKey(start), wds = [...new Set(r.byday.map(b => b.wd))].sort();
  const work = wds.join() === '1,2,3,4,5', plainDom = !r.byday.length && !r.pos && (!r.dom.length || r.dom.join() === String(a.getDate()));
  const until = r.count ? [...occurrences(r, start, shift(start, 366 * 30))].at(-1) : r.until;
  const one = repeat => [{ key: '', date: start, repeat, until }];
  if (!r.month.length || r.freq === 'YEARLY' && r.month.join() === String(a.getMonth() + 1)) {
    if (r.freq === 'DAILY' && r.int === 1 && !wds.length) return one('daily');
    if ((r.freq === 'DAILY' || r.freq === 'WEEKLY') && r.int === 1 && work) return one('weekdays');
    if (r.freq === 'WEEKLY' && r.int <= 2) {
      const repeat = r.int === 1 ? 'weekly' : 'biweekly';
      if (wds.length <= 1 && (!wds.length || wds[0] === a.getDay())) return one(repeat);
      // Mehrere Wochentage: eine Serie pro Wochentag
      const seen = new Set(), out = [];
      for (const k of occurrences(r, start, shift(start, 7 * r.int))) {
        const wd = parseKey(k).getDay();
        if (!seen.has(wd)) { seen.add(wd); out.push({ key: out.length ? `~${WD[wd]}` : '', date: k, repeat, until }); }
      }
      return out;
    }
    if (r.freq === 'MONTHLY' && r.int === 1 && plainDom) return one('monthly');
    if (r.freq === 'YEARLY' && r.int === 1 && plainDom) return one('yearly');
  }
  const from = shift(dkey(), -366), out = [];
  for (const k of occurrences(r, start, shift(dkey(), 366 * 2))) if (k >= from && out.length < 120) out.push({ key: `~${k}`, date: k, repeat: 'none', until: '' });
  return out;
}

// ---------- Import ----------
function parseEvents(text) {
  const out = [];
  let cur = null, inner = 0;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line === 'BEGIN:VEVENT') { cur = { ex: [] }; inner = 0; continue; }
    if (!cur) continue;
    if (line === 'END:VEVENT') { if (cur.start) out.push(cur); cur = null; continue; }
    if (line.startsWith('BEGIN:')) { inner++; continue; }
    if (line.startsWith('END:')) { inner--; continue; }
    // Doppelpunkte in Anführungszeichen gehören noch zu den Angaben davor
    const m = line.match(/^([A-Za-z-]+)((?:;(?:"[^"]*"|[^":])*)?):([\s\S]*)$/);
    if (!m) continue;
    const name = m[1].toUpperCase(), p = m[2], value = m[3];
    if (inner) { // Erinnerung (VALARM): nur die Zeit übernehmen, nicht ihren Text
      const t = name === 'TRIGGER' && value.match(/^-?PT?(?:(\d+)H)?(?:(\d+)M)?(?:0S)?$/);
      if (t && cur.remind == null) { const min = (Number(t[1]) || 0) * 60 + (Number(t[2]) || 0); if (REMIND.includes(min)) cur.remind = String(min); }
      continue;
    }
    if (name === 'SUMMARY') cur.title = unescText(value).trim();
    else if (name === 'DESCRIPTION') cur.note = unescText(value).slice(0, 2000);
    else if (name === 'LOCATION') cur.place = unescText(value).replace(/\n/g, ', ').trim().slice(0, 300);
    else if (name === 'UID') cur.uid = value;
    else if (name === 'DTSTART') cur.start = parseDt(value, p);
    else if (name === 'DTEND') cur.end = parseDt(value, p);
    else if (name === 'DURATION') cur.dur = value.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/);
    else if (name === 'RRULE') cur.rule = parseRule(value);
    else if (name === 'EXDATE') cur.ex.push(...value.split(',').map(v => parseDt(v, p)?.date).filter(Boolean));
    else if (name === 'RECURRENCE-ID') cur.rid = parseDt(value, p)?.date;
    else if (name === 'STATUS') cur.cancelled = value.toUpperCase() === 'CANCELLED';
  }
  return out;
}
function endOf(c) {
  const s = c.start;
  let end = c.end;
  if (!end && c.dur) {
    const [, w, d, h, m] = c.dur.map(x => Number(x) || 0), x = parseKey(s.date);
    if (s.time) x.setHours(+s.time.slice(0, 2), +s.time.slice(3));
    x.setDate(x.getDate() + w * 7 + d); x.setMinutes(x.getMinutes() + h * 60 + m);
    end = { date: dkey(x), time: `${pad(x.getHours())}:${pad(x.getMinutes())}` };
  }
  if (!end) return { span: 0, endTime: '' };
  if (s.allDay) return { span: Math.max(0, days(s.date, end.date) - 1), endTime: '' }; // Ende ist der Tag danach
  let span = Math.max(0, days(s.date, end.date));
  if (span && end.time === '00:00') span--; // bis Mitternacht zählt nicht als neuer Tag
  return { span, endTime: end.time === s.time && !span ? '' : end.time || '' };
}

export function importIcs(text) {
  if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('Keine Kalenderdatei');
  const list = parseEvents(text), byUid = new Map(state.events.filter(e => e.uidExt).map(e => [e.uidExt, e]));
  for (const e of state.events) if (!byUid.has(`${e.id}@hub`)) byUid.set(`${e.id}@hub`, e); // eigener Export
  let added = 0, updated = 0, skipped = 0;
  // Einzelne geänderte oder abgesagte Termine einer Serie
  const moved = new Map();
  for (const c of list) if (c.rid && c.uid) moved.set(c.uid, [...(moved.get(c.uid) || []), c.rid]);
  for (const c of list) {
    if (c.cancelled) continue;
    const { span, endTime } = endOf(c), title = c.title || 'Ohne Titel';
    if (c.rule && c.start.moved) c.rule.byday = c.rule.byday.map(b => ({ ...b, wd: (b.wd + c.start.moved + 7) % 7 }));
    const skipAll = c.rid ? [] : [...new Set([...c.ex, ...(moved.get(c.uid) || [])])];
    for (const p of plan(c.start.date, c.rid ? null : c.rule)) {
      if (p.repeat === 'none' && skipAll.includes(p.date)) continue;
      const skip = p.repeat === 'none' ? [] : skipAll.sort();
      const data = { title, date: p.date, endDate: span ? shift(p.date, span) : '', time: c.start.time, endTime, allDay: c.start.allDay, place: c.place || '', note: c.note || '', repeat: p.repeat, until: p.until || '', skip };
      const key = c.uid ? `${c.uid}${c.rid ? `~r${c.rid}` : p.key}` : null, src = JSON.stringify(data), have = key && byUid.get(key);
      if (!have) {
        const ev = { id: uid(), ...data, remind: c.remind ?? '', color: '', ...(key ? { uidExt: key, src } : {}) };
        state.events.push(ev); if (key) byUid.set(key, ev);
        added++;
      } else if (have.src === src || Object.keys(data).every(x => String(have[x] ?? '') === String(data[x] ?? ''))) skipped++; // in der Datei unverändert: hier Bearbeitetes bleibt
      else { Object.assign(have, data, { src }); updated++; }
    }
  }
  save();
  return { added, updated, skipped };
}

// ---------- Export ----------
// Zeilen dürfen höchstens 75 Bytes lang sein, der Rest folgt eingerückt
function fold(line) {
  const enc = new TextEncoder(); let out = '', n = 0;
  for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 73) { out += '\r\n '; n = 1; } out += ch; n += b; }
  return out;
}
export function exportIcs(events = state.events) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hub//DE', 'CALSCALE:GREGORIAN'];
  const d8 = k => k.replace(/-/g, '');
  for (const e of events) {
    const allDay = e.allDay || !e.time, t6 = t => t.replace(':', '') + '00', span = spanOf(e);
    out.push('BEGIN:VEVENT', `UID:${e.uidExt || e.id + '@hub'}`, `DTSTAMP:${stamp}`, `SUMMARY:${escText(e.title)}`);
    if (allDay) out.push(`DTSTART;VALUE=DATE:${d8(e.date)}`, `DTEND;VALUE=DATE:${d8(shift(e.date, span + 1))}`);
    else {
      out.push(`DTSTART:${d8(e.date)}T${t6(e.time)}`);
      if (e.endTime) out.push(`DTEND:${d8(shift(e.date, span || (e.endTime <= e.time ? 1 : 0)))}T${t6(e.endTime)}`);
      else if (span) out.push(`DTEND:${d8(shift(e.date, span + 1))}T000000`);
    }
    if (e.repeat && e.repeat !== 'none') {
      out.push(`RRULE:${FREQ_OUT[e.repeat]}${e.until ? `;UNTIL=${d8(e.until)}${allDay ? '' : 'T235959'}` : ''}`);
      if (e.skip?.length) out.push(allDay ? `EXDATE;VALUE=DATE:${e.skip.map(d8).join(',')}` : `EXDATE:${e.skip.map(k => `${d8(k)}T${t6(e.time)}`).join(',')}`);
    }
    if (e.place) out.push(`LOCATION:${escText(e.place)}`);
    if (e.note) out.push(`DESCRIPTION:${escText(e.note)}`);
    if (!allDay && e.remind !== '' && e.remind != null) out.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escText(e.title)}`, `TRIGGER:-PT${Number(e.remind)}M`, 'END:VALARM');
    out.push('END:VEVENT');
  }
  out.push('END:VCALENDAR');
  return out.map(fold).join('\r\n') + '\r\n';
}

export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000); // das iPhone liest die Datei erst nach der Rückfrage
}
