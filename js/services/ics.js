// Kalender-Import/Export im iCalendar-Format (.ics)
import { state, save, uid } from '../store.js';

const FREQ_IN = { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', YEARLY: 'yearly' };
const FREQ_OUT = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', biweekly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };

const pad = n => String(n).padStart(2, '0');
const escText = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
const unescText = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function parseDt(value, params) {
  // 20261224 | 20261224T183000 | 20261224T173000Z
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  if (!m[4] || /VALUE=DATE/.test(params)) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: '', allDay: true };
  let d;
  if (m[7]) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  else d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, allDay: false };
}

export function importIcs(text) {
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const existing = new Set(state.events.map(e => e.uidExt).filter(Boolean));
  let cur = null, added = 0, skipped = 0;
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
    if (line === 'END:VEVENT') {
      if (cur && cur.start && cur.title) {
        if (cur.uidExt && existing.has(cur.uidExt)) skipped++;
        else {
          state.events.push({ id: uid(), title: cur.title, date: cur.start.date, time: cur.start.time, endTime: cur.end && !cur.end.allDay ? cur.end.time : '', allDay: cur.start.allDay,
            repeat: cur.repeat || 'none', remind: '', color: '', note: cur.note || '', uidExt: cur.uidExt });
          added++;
        }
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const [name, ...params] = line.slice(0, i).split(';');
    const value = line.slice(i + 1);
    const p = params.join(';');
    if (name === 'SUMMARY') cur.title = unescText(value);
    else if (name === 'DESCRIPTION') cur.note = unescText(value).slice(0, 2000);
    else if (name === 'UID') cur.uidExt = value;
    else if (name === 'DTSTART') cur.start = parseDt(value, p);
    else if (name === 'DTEND') cur.end = parseDt(value, p);
    else if (name === 'RRULE') {
      const f = value.match(/FREQ=(\w+)/)?.[1];
      const interval = Number(value.match(/INTERVAL=(\d+)/)?.[1] || 1);
      if (f === 'WEEKLY' && interval === 2) cur.repeat = 'biweekly';
      else if (interval === 1) cur.repeat = FREQ_IN[f] || 'none';
    }
  }
  save();
  return { added, skipped };
}

export function exportIcs() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hub//DE', 'CALSCALE:GREGORIAN'];
  for (const e of state.events) {
    const d = e.date.replace(/-/g, '');
    out.push('BEGIN:VEVENT', `UID:${e.uidExt || e.id + '@hub'}`, `DTSTAMP:${stamp}`, `SUMMARY:${escText(e.title)}`);
    if (e.allDay || !e.time) out.push(`DTSTART;VALUE=DATE:${d}`);
    else {
      out.push(`DTSTART:${d}T${e.time.replace(':', '')}00`);
      if (e.endTime) out.push(`DTEND:${d}T${e.endTime.replace(':', '')}00`);
    }
    if (e.repeat && e.repeat !== 'none') out.push(`RRULE:${FREQ_OUT[e.repeat]}`);
    if (e.note) out.push(`DESCRIPTION:${escText(e.note)}`);
    out.push('END:VEVENT');
  }
  out.push('END:VCALENDAR');
  return out.join('\r\n');
}

export function download(name, text, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
