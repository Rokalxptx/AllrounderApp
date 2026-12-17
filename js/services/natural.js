// Versteht deutsche Kurzangaben: "Zahnarzt Freitag 15 Uhr", "Miete jeden Monat am 1.", "Steuer in 3 Tagen !! #Finanzen"
import { dkey, addDays, today } from '../util.js';

const WD = { montag: 1, mo: 1, dienstag: 2, di: 2, mittwoch: 3, mi: 3, donnerstag: 4, do: 4, freitag: 5, fr: 5, samstag: 6, sa: 6, sonnabend: 6, sonntag: 0, so: 0 };
const WD_RE = 'montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag';
const MON = { januar: 1, jan: 1, februar: 2, feb: 2, märz: 3, maerz: 3, mär: 3, april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12 };
const MON_RE = Object.keys(MON).sort((a, b) => b.length - a.length).join('|');

export function parseNatural(text, now = new Date()) {
  let t = ` ${text} `;
  const out = { title: '', date: null, time: null, endTime: null, repeat: 'none', priority: 0, category: '' };
  const take = (re, fn) => { const m = t.match(re); if (!m) return false; fn(m); t = t.replace(m[0], ' '); return true; };
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Wiederholung
  take(/\s(täglich|jeden tag)\s/i, () => { out.repeat = 'daily'; });
  take(/\s(werktags|jeden werktag)\s/i, () => { out.repeat = 'weekdays'; });
  take(new RegExp(`\\s(?:jeden|immer)\\s+(${WD_RE})s?\\s`, 'i'), m => { out.repeat = 'weekly'; out.date = nextWd(base, WD[m[1].toLowerCase()], true); });
  take(/\s(wöchentlich|jede woche)\s/i, () => { out.repeat = 'weekly'; });
  take(/\s(alle (2|zwei) wochen)\s/i, () => { out.repeat = 'biweekly'; });
  take(/\s(monatlich|jeden monat)\s/i, () => { out.repeat = 'monthly'; });
  take(/\s(jährlich|jedes jahr)\s/i, () => { out.repeat = 'yearly'; });

  // Datum
  if (!out.date) {
    take(/\s(heute|heut)\s/i, () => { out.date = dkey(base); }) ||
    take(/\s(übermorgen)\s/i, () => { out.date = dkey(addDays(base, 2)); }) ||
    take(/\s(morgen)\s/i, () => { out.date = dkey(addDays(base, 1)); }) ||
    take(/\sin\s+(\d+|einer|einem|zwei|drei)\s+(tag|tagen|woche|wochen|monat|monaten)\s/i, m => {
      const n = { einer: 1, einem: 1, zwei: 2, drei: 3 }[m[1].toLowerCase()] || Number(m[1]);
      const u = m[2].toLowerCase();
      const d = new Date(base);
      if (u.startsWith('tag')) d.setDate(d.getDate() + n); else if (u.startsWith('woche')) d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n);
      out.date = dkey(d);
    }) ||
    take(/\s(nächste woche)\s/i, () => { out.date = nextWd(base, 1, true); }) ||
    take(/\s(wochenende|am wochenende)\s/i, () => { out.date = nextWd(base, 6, false); }) ||
    take(new RegExp(`\\s(?:am\\s+|nächsten\\s+|kommenden\\s+)?(${WD_RE})\\s`, 'i'), m => { out.date = nextWd(base, WD[m[1].toLowerCase()], false); }) ||
    take(/\s(?:am\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s)/, m => { out.date = fixDate(base, Number(m[1]), Number(m[2]), m[3]); }) ||
    take(new RegExp(`\\s(?:am\\s+)?(\\d{1,2})\\.?\\s+(${MON_RE})\\.?(\\s+\\d{4})?\\s`, 'i'), m => { out.date = fixDate(base, Number(m[1]), MON[m[2].toLowerCase()], m[3]?.trim()); });
  }
  // "am 1." bei monatlich
  if (!out.date && out.repeat === 'monthly') take(/\s(?:am\s+)?(\d{1,2})\.(?=\s)/, m => { const d = new Date(base.getFullYear(), base.getMonth(), Number(m[1])); if (d < base) d.setMonth(d.getMonth() + 1); out.date = dkey(d); });

  // Uhrzeit: "15 Uhr", "15:30", "um 9", "von 10 bis 11 Uhr", "14-15 Uhr"
  take(/\s(?:von\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr\s*)?(?:-|–|bis)\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:uhr)?\s/i, m => {
    if (Number(m[1]) < 24 && Number(m[3]) < 24) { out.time = hm(m[1], m[2]); out.endTime = hm(m[3], m[4]); } else return;
  }) ||
  take(/\s(?:um\s+)?(\d{1,2})[:.](\d{2})\s*(?:uhr)?\s/i, m => { out.time = hm(m[1], m[2]); }) ||
  take(/\s(?:um\s+)?(\d{1,2})\s*uhr\s/i, m => { out.time = hm(m[1]); }) ||
  take(/\sum\s+(\d{1,2})\s/i, m => { out.time = hm(m[1]); });
  if (/\s(abends|heute abend)\s/i.test(t) && !out.time) take(/\s(abends)\s/i, () => { out.time = '19:00'; });
  if (/\s(morgens|früh)\s/i.test(t) && !out.time) take(/\s(morgens|früh)\s/i, () => { out.time = '08:00'; });
  if (/\s(mittags)\s/i.test(t) && !out.time) take(/\s(mittags)\s/i, () => { out.time = '12:00'; });
  if (out.time && !out.date) {
    out.date = dkey(base);
    if (out.time < `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`) out.date = dkey(addDays(base, 1));
  }
  if (out.repeat !== 'none' && !out.date) out.date = dkey(base);

  // Priorität und Kategorie
  take(/\s(!{1,3})(hoch|wichtig)?(?=\s)/i, m => { out.priority = m[2] ? 3 : m[1].length; }) || take(/\s(wichtig|dringend)\s/i, () => { out.priority = 3; });
  take(/\s#(\S+)(?=\s)/, m => { out.category = m[1]; });

  out.title = t.replace(/\s+/g, ' ').replace(/\s(am|um|an)$/i, '').trim();
  out.title = out.title.charAt(0).toUpperCase() + out.title.slice(1);
  return out;
}

const hm = (h, m) => `${String(Number(h)).padStart(2, '0')}:${String(Number(m || 0)).padStart(2, '0')}`;

function nextWd(base, wd) {
  const d = new Date(base);
  let diff = (wd - d.getDay() + 7) % 7;
  if (diff === 0) diff = 7;
  d.setDate(d.getDate() + diff);
  return dkey(d);
}

function fixDate(base, day, month, yearStr) {
  let y = yearStr ? Number(yearStr) : base.getFullYear();
  if (y < 100) y += 2000;
  let d = new Date(y, month - 1, day);
  if (!yearStr && d < base) d = new Date(y + 1, month - 1, day);
  return dkey(d);
}

// Kurze Beschreibung für die Live-Vorschau
export function describe(p, relDay) {
  const bits = [];
  if (p.date) bits.push(relDay(p.date));
  if (p.time) bits.push(`${p.time}${p.endTime ? `–${p.endTime}` : ''} Uhr`);
  if (p.repeat !== 'none') bits.push({ daily: 'täglich', weekdays: 'werktags', weekly: 'wöchentlich', biweekly: 'alle 2 Wochen', monthly: 'monatlich', yearly: 'jährlich' }[p.repeat]);
  if (p.priority) bits.push(['', 'niedrig', 'mittel', 'hoch'][p.priority]);
  if (p.category) bits.push('#' + p.category);
  return bits;
}
export { today };
