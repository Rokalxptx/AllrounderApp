// Versteht deutsche Kurzangaben: "Zahnarzt Freitag 15 Uhr", "Miete jeden Monat am 1.", "Steuer in 3 Tagen !! #Finanzen"
import { dkey, addDays, parseKey, today } from '../util.js';

const WD = { montag: 1, mo: 1, dienstag: 2, di: 2, mittwoch: 3, mi: 3, donnerstag: 4, do: 4, freitag: 5, fr: 5, samstag: 6, sa: 6, sonnabend: 6, sonntag: 0, so: 0 };
const WD_RE = 'montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag';
const MON = { januar: 1, jan: 1, februar: 2, feb: 2, märz: 3, maerz: 3, mär: 3, april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12 };
const MON_RE = Object.keys(MON).sort((a, b) => b.length - a.length).join('|');

export function parseNatural(text, now = new Date()) {
  let t = ` ${text} `;
  const out = { title: '', date: null, time: null, endTime: null, repeat: 'none', priority: 0, category: '' };
  // Gibt fn false zurück, bleibt der Text stehen (z. B. „31.4.“ ist kein Datum)
  const take = (re, fn) => { const m = t.match(re); if (!m || fn(m) === false) return false; t = t.replace(m[0], ' '); return true; };
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Abkürzungen und Wortzahlen vereinheitlichen
  t = t.replace(/\s(mo|di|mi|do|fr|sa|so)\.?(?=\s+(?:um\s+|ab\s+|von\s+)?\d{1,2}(?:[:.]\d{2}|\s*uhr|\s*-\s*\d|\s+bis)|\s+$)/gi, (m, d) => ` ${longWd(d)}`);

  t = t.replace(/^\s+(Mo|Di|Mi|Fr|Sa)\.?\s+(?=[A-ZÄÖÜ])|\s+am\s+(mo|di|mi|do|fr|sa|so)\.?(?=\s)/, (m, a, b) => ` ${longWd(a || b)} `);
  // „Montagmorgen“, „Montag morgen“, „heute morgen“ und „jeden Morgen“ meinen die Tageszeit, nicht den nächsten Tag
  t = t.replace(new RegExp(`\\s(${WD_RE})(morgen|vormittag|mittag|nachmittag|abend)s?(?=\\s)`, 'gi'), ' $1 $2');
  t = t.replace(new RegExp(`\\s(${WD_RE}|heute|jeden)\\s+morgen(?=\\s)`, 'gi'), ' $1 morgens');
  t = t.replace(/\sjeden\s+(morgens|vormittag|mittag|nachmittag|abend)(?=\s)/i, ' täglich $1');

  // „in 30 Minuten“, „in 2 Stunden“, „in einer halben Stunde“
  take(/\sin\s+(\d+|einer|zwei|drei|vier|fünf|sechs)\s+(halben\s+stunde|minuten?|min\.?|stunden?|std\.?)(?=\s)/i, m => {
    const n = { einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6 }[m[1].toLowerCase()] || Number(m[1]);
    const d = new Date(now.getTime() + n * (/^halb/i.test(m[2]) ? 30 : /^m/i.test(m[2]) ? 1 : 60) * 6e4);
    out.date = dkey(d); out.time = hm(d.getHours(), d.getMinutes());
  });

  // Wiederholung
  take(/\s(täglich|jeden tag)\s/i, () => { out.repeat = 'daily'; });
  take(/\s(werktags|jeden werktag)\s/i, () => { out.repeat = 'weekdays'; });
  take(new RegExp(`\\s(?:jeden|immer|jeden\\s+)\\s*(${WD_RE})s?\\s`, 'i'), m => { out.repeat = 'weekly'; const wd = WD[m[1].toLowerCase()]; out.date = wd === base.getDay() ? dkey(base) : nextWd(base, wd); });
  take(/\s(wöchentlich|jede woche)\s/i, () => { out.repeat = 'weekly'; });
  take(/\s(alle (2|zwei) wochen)\s/i, () => { out.repeat = 'biweekly'; });
  take(/\s(monatlich|jeden monat)\s/i, () => { out.repeat = 'monthly'; });
  take(/\s(jährlich|jedes jahr)\s/i, () => { out.repeat = 'yearly'; });

  // Datum
  if (!out.date) {
    take(/\s(heute|heut)(?=\s)/i, () => { out.date = dkey(base); }) ||
    take(/\s(übermorgen)\s/i, () => { out.date = dkey(addDays(base, 2)); }) ||
    take(/\s(morgen)\s/i, () => { out.date = dkey(addDays(base, 1)); }) ||
    take(/\sin\s+(\d+|einer|einem|zwei|drei|vier|fünf|sechs)\s+(tag|tagen|woche|wochen|monat|monaten)\s/i, m => {
      const n = { einer: 1, einem: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6 }[m[1].toLowerCase()] || Number(m[1]);
      const u = m[2].toLowerCase();
      const d = new Date(base);
      if (u.startsWith('tag')) d.setDate(d.getDate() + n); else if (u.startsWith('woche')) d.setDate(d.getDate() + 7 * n); else { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
      out.date = dkey(d);
    }) ||
    take(new RegExp(`\\s(?:nächste|kommende)\\s+woche\\s+(?:am\\s+)?(${WD_RE})\\s|\\s(${WD_RE})\\s+(?:nächste|kommende)\\s+woche\\s`, 'i'), m => { const wd = WD[(m[1] || m[2]).toLowerCase()]; out.date = dkey(addDays(parseKey(nextWd(base, 1)), (wd + 6) % 7)); }) ||
    take(/\s(?:nächste|kommende) woche\s/i, () => { out.date = nextWd(base, 1); }) ||
    take(/\s(?:nächsten|kommenden) monat\s/i, () => { out.date = dkey(new Date(base.getFullYear(), base.getMonth() + 1, 1)); }) ||
    take(/\s(?:am |dieses |nächstes )?wochenende\s/i, () => { out.date = nextWd(base, 6, false); }) ||
    take(new RegExp(`\\s(?:am\\s+|diesen\\s+|nächsten\\s+|kommenden\\s+)?(${WD_RE})\\s`, 'i'), m => { out.date = nextWd(base, WD[m[1].toLowerCase()], false); }) ||
    take(/\s(?:am\s+)?(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s)/, m => !!(out.date = fixDate(base, Number(m[1]), Number(m[2]), m[3]))) ||
    take(new RegExp(`\\s(?:am\\s+)?(\\d{1,2})\\.?\\s+(${MON_RE})\\.?(\\s+\\d{4})?\\s`, 'i'), m => !!(out.date = fixDate(base, Number(m[1]), MON[m[2].toLowerCase()], m[3]?.trim())));
  }
  // "am 1." bei monatlich
  if (!out.date && out.repeat === 'monthly') take(/\s(?:am\s+)?(\d{1,2})\.(?=\s)/, m => {
    const at = n => { const last = new Date(base.getFullYear(), base.getMonth() + n + 1, 0).getDate(); return new Date(base.getFullYear(), base.getMonth() + n, Math.min(Number(m[1]) || 1, last)); };
    out.date = dkey(at(0) < base ? at(1) : at(0));
  });

  // "Miete am 5." ohne Monat: der nächste 5. („am 3. Advent“ ist kein Tag im Monat)
  if (!out.date) take(/\sam\s+(\d{1,2})\.(?=\s)(?!\s+(?:advent|weihnacht|stock|platz|semester))/i, m => {
    const day = Number(m[1]); if (day < 1 || day > 31) return false;
    for (let i = 0; ; i++) { const d = new Date(base.getFullYear(), base.getMonth() + i, day); if (d.getDate() === day && d >= base) { out.date = dkey(d); return true; } }
  });

  // Uhrzeit: "15 Uhr", "15:30", "um 9", "ab 18 Uhr", "halb 8", "viertel nach 3", "von 10 bis 11 Uhr", "14-15 Uhr".
  // Eine Spanne ohne „Uhr“, „von“ oder Doppelpunkt ist keine Uhrzeit: „Kapitel 3-4 lesen“
  const ok = (h, m = 0) => Number(h) < 25 && Number(m || 0) < 60;
  const evening = /\s(abends?|nachmittags?|heute abend)\s/i.test(t) || /\s(abend|nachmittag)\s/i.test(t);
  const range = t.match(/\s(?:(von|ab|um)\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(uhr\s*)?(?:-|–|bis)\s*(\d{1,2})(?:[:.](\d{2}))?(\s*uhr)?\s/i);
  if (range && ok(range[2], range[3]) && ok(range[5], range[6]) && (range[1] || range[4] || range[7] || range[3] && range[6])) {
    out.time = hm(range[2], range[3]); out.endTime = hm(range[5], range[6]); t = t.replace(range[0], ' ');
  }
  const pm = h => (evening && Number(h) >= 1 && Number(h) < 12 ? Number(h) + 12 : h);
  if (!out.time) take(/\s(?:um\s+|ab\s+)?halb\s+(\d{1,2})\s/i, m => { if (ok(m[1])) out.time = hm((Number(pm(m[1])) + 23) % 24, 30); });
  if (!out.time) take(/\s(?:um\s+|ab\s+)?viertel\s+(nach|vor)\s+(\d{1,2})\s/i, m => { const h = Number(pm(m[2])); if (ok(h)) out.time = m[1].toLowerCase() === 'nach' ? hm(h, 15) : hm((h + 23) % 24, 45); });
  if (!out.time) for (const re of [/\s(?:um\s+|ab\s+)?(\d{1,2}):(\d{2})\s*(?:uhr)?\s/i, /\s(?:um\s+|ab\s+)?(\d{1,2})\.(\d{2})\s*uhr\s/i, /\s(?:um|ab)\s+(\d{1,2})\.(\d{2})\s/i, /\s(?:um\s+|ab\s+)?(\d{1,2})\s*uhr(?:\s*(\d{2}))?\s/i, /\s(?:um|ab)\s+(\d{1,2})\s/i]) {
    const m = t.match(re); if (!m || !ok(m[1], m[2])) continue;
    out.time = hm(pm(m[1]), m[2]); t = t.replace(m[0], ' '); break;
  }
  for (const [re, h] of [[/\s(?:am\s+)?(?:abends?)\s/i, '19:00'], [/\s(?:am\s+)?nachmittags?\s/i, '15:00'], [/\s(?:morgens|früh)\s/i, '08:00'], [/\s(?:am\s+)?mittags?\s/i, '12:00'], [/\s(?:am\s+)?vormittags?\s/i, '10:00']])
    take(re, () => { out.time ||= h; });
  if (out.time && !out.date) {
    out.date = dkey(base);
    if (out.time < `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`) out.date = dkey(addDays(base, 1));
  }
  if (out.repeat !== 'none' && !out.date) out.date = dkey(base);

  // Priorität und Kategorie
  take(/\s(!{1,3})(hoch|wichtig)?(?=\s)/i, m => { out.priority = m[2] ? 3 : m[1].length; }) || take(/\s(wichtig|dringend)\s/i, () => { out.priority = 3; });
  take(/\s#(\S+)(?=\s)/, m => { out.category = m[1]; });

  out.title = t.replace(/\s+/g, ' ').replace(/\s(am|um|an|ab|von|bis)$/i, '').trim();
  out.title = out.title.charAt(0).toUpperCase() + out.title.slice(1);
  return out;
}

const hm = (h, m) => `${String(Number(h) % 24).padStart(2, '0')}:${String(Number(m || 0)).padStart(2, '0')}`;

const longWd = d => Object.keys(WD).find(k => k.length > 2 && WD[k] === WD[d.toLowerCase()]);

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
  // Tage, die es nicht gibt (31.4.), sind kein Datum. Der 29.2. ohne Jahr meint das nächste Schaltjahr
  for (const last = yearStr ? y : y + 8; y <= last; y++) {
    const d = new Date(y, month - 1, day);
    if (d.getMonth() === month - 1 && d.getDate() === day && (yearStr || d >= base)) return dkey(d);
  }
  return null;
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
