// Werkzeuge: Rechner, Umrechner, Rechnung teilen, Prozente, Sparrechner, Datum, Zufall, Stoppuhr & Timer, Passwort, Zähler
import { state, save } from '../store.js';
import { esc, on, today, fmtNum } from '../util.js';
import { toast } from '../ui.js';
import { icon, badge } from '../icons.js';
import { cameFrom } from '../app.js';
import { WORDS } from '../data/words.js';

const T = () => {
  const t = (state.tools ||= {});
  t.hist ||= []; t.counters ||= [{ id: 1, name: 'Zähler', n: 0 }]; t.dice ||= 1; t.pw ||= { len: 16, sym: true, num: true, words: false };
  return t;
};
const num = v => { const x = parseFloat(String(v ?? '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const f = (n, d = 2) => (n == null || !Number.isFinite(n) ? '–' : fmtNum(n, d));
const eur = n => (n == null || !Number.isFinite(n) ? '–' : `${fmtNum(n, 2)}\u00a0€`);

export const TOOLS = {
  calc: { t: 'Rechner', d: 'Mit Verlauf und Prozent', ico: 'plus', tone: 'blue' },
  conv: { t: 'Umrechner', d: 'Länge, Gewicht, °C, Dollar …', ico: 'scale', tone: 'green' },
  split: { t: 'Rechnung teilen', d: 'Mit Trinkgeld', ico: 'wallet', tone: 'amber' },
  pct: { t: 'Prozente', d: 'Rabatt, Aufschlag, Änderung', ico: 'chart', tone: 'violet' },
  save: { t: 'Sparrechner', d: 'Was wird aus deinem Sparplan?', ico: 'trend', tone: 'green' },
  date: { t: 'Datumsrechner', d: 'Tage zählen, KW, Wochentag', ico: 'calendar', tone: 'blue' },
  rand: { t: 'Zufall', d: 'Würfel, Münze, Auslosen', ico: 'shuffle', tone: 'pink' },
  watch: { t: 'Stoppuhr & Timer', d: 'Mit Runden und Alarm', ico: 'clock', tone: 'amber' },
  pw: { t: 'Passwort', d: 'Sichere Passwörter erzeugen', ico: 'eye', tone: 'gray' },
  count: { t: 'Zähler', d: 'Strichliste zum Antippen', ico: 'check', tone: 'violet' },
};
const toolOf = () => { const m = location.hash.match(/[?&]t=(\w+)/); return m && TOOLS[m[1]] ? m[1] : null; };
let viewEl = null;

// ---------- Rechner: eigener Ausdrucks-Parser (kein eval) ----------
export function calcEval(src) {
  const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/\s+/g, '');
  let i = 0;
  const peek = () => s[i];
  function factor() {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '+') { i++; return factor(); }
    let v;
    if (peek() === '(') { i++; v = expr(); if (peek() !== ')') throw new Error('Klammer fehlt'); i++; }
    else if (s.startsWith('√', i)) { i++; v = Math.sqrt(factor()); }
    else { const m = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(s.slice(i)); if (!m) throw new Error('Zahl erwartet'); i += m[0].length; v = parseFloat(m[0]); }
    while (peek() === '%' || peek() === '²' || peek() === '^') {
      if (peek() === '%') { i++; v /= 100; } else if (peek() === '²') { i++; v *= v; } else { i++; v = v ** factor(); }
    }
    return v;
  }
  function term() {
    let v = factor();
    while (peek() === '*' || peek() === '/') { const op = s[i++]; const r = factor(); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function expr() {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = s[i++], start = i, r = term();
      // „200 + 10 %“ = 220, wie beim Taschenrechner
      const pctTerm = s[i - 1] === '%' && /^[\d.]+%$/.test(s.slice(start, i));
      const rv = pctTerm ? v * r : r;
      v = op === '+' ? v + rv : v - rv;
    }
    return v;
  }
  if (!s) return null;
  const v = expr();
  if (i < s.length) throw new Error('Unerwartetes Zeichen');
  return v;
}
const fmtCalc = v => (v == null ? '' : !Number.isFinite(v) ? 'Fehler' : Math.abs(v) >= 1e15 || (Math.abs(v) < 1e-9 && v !== 0) ? v.toExponential(6).replace('.', ',') : (Math.round(v * 1e10) / 1e10).toLocaleString('de-DE', { maximumFractionDigits: 10 }));
let calcIn = '';
const CKEYS = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '%', '0', ',', '='];
function calcHtml() {
  let prev = ''; try { const v = calcEval(calcIn); prev = v == null ? '' : fmtCalc(v); } catch { prev = ''; }
  return `<div class="card tl-calc"><div class="tl-disp"><div class="tl-in" data-cin>${esc(calcIn) || '0'}</div><div class="tl-prev small muted" data-cprev>${prev && prev !== calcIn ? `= ${esc(prev)}` : '&nbsp;'}</div></div>
    <div class="tl-keys">${CKEYS.map(k => `<button type="button" class="tl-k ${'÷×−+='.includes(k) ? 'op' : ''} ${k === '=' ? 'eq' : ''} ${k === 'C' ? 'clr' : ''}" data-ck="${k}">${k}</button>`).join('')}
      <button type="button" class="tl-k fn" data-ck="√">√</button><button type="button" class="tl-k fn" data-ck="²">x²</button><button type="button" class="tl-k fn" data-ck="^">xʸ</button><button type="button" class="tl-k fn" data-ck="del" aria-label="Löschen">${icon('left', 18)}</button></div></div>
    ${T().hist.length ? `<section class="card" style="margin-top:12px"><div class="card-head"><h2>${badge('clock', 'gray')}Verlauf</h2><button class="btn plain sm" data-chclear>Leeren</button></div>
      <ul class="tl-hist">${T().hist.slice(0, 12).map(h => `<li data-cuse="${esc(h[1])}"><span class="muted">${esc(h[0])} =</span> <b>${esc(h[1])}</b></li>`).join('')}</ul></section>` : ''}`;
}
function calcKey(k) {
  if (k === 'C') calcIn = '';
  else if (k === 'del') calcIn = calcIn.slice(0, -1);
  else if (k === '=') {
    try { const v = calcEval(calcIn); if (v == null) return; const r = fmtCalc(v); if (r !== 'Fehler') { T().hist.unshift([calcIn, r]); T().hist.length = Math.min(T().hist.length, 30); save({ touch: false }); calcIn = r.replace(/\./g, ''); } else toast('Nicht berechenbar (z. B. durch 0 geteilt)'); }
    catch (e) { toast(e.message || 'Ausdruck unvollständig'); return; }
    draw(); return;
  } else calcIn += k;
  const el = viewEl; if (!el) return;
  el.querySelector('[data-cin]').textContent = calcIn || '0';
  let prev = ''; try { const v = calcEval(calcIn); prev = v == null ? '' : fmtCalc(v); } catch { /* unvollständig */ }
  el.querySelector('[data-cprev]').innerHTML = prev && prev !== calcIn ? `= ${esc(prev)}` : '&nbsp;';
}

// ---------- Umrechner ----------
const UNITS = {
  len: ['Länge', { mm: ['Millimeter', 0.001], cm: ['Zentimeter', 0.01], m: ['Meter', 1], km: ['Kilometer', 1000], in: ['Zoll', 0.0254], ft: ['Fuß', 0.3048], yd: ['Yard', 0.9144], mi: ['Meile', 1609.344], sm: ['Seemeile', 1852] }],
  mass: ['Gewicht', { mg: ['Milligramm', 1e-6], g: ['Gramm', 0.001], kg: ['Kilogramm', 1], t: ['Tonne', 1000], oz: ['Unze', 0.028349523125], lb: ['Pfund (lb)', 0.45359237], st: ['Stone', 6.35029318] }],
  temp: ['Temperatur', { c: ['Grad Celsius'], f: ['Grad Fahrenheit'], k: ['Kelvin'] }],
  vol: ['Volumen', { ml: ['Milliliter', 0.001], cl: ['Zentiliter', 0.01], l: ['Liter', 1], m3: ['Kubikmeter', 1000], tsp: ['Teelöffel', 0.005], tbsp: ['Esslöffel', 0.015], cup: ['Tasse (US)', 0.2365882365], floz: ['Flüssigunze (US)', 0.0295735295625], gal: ['Gallone (US)', 3.785411784] }],
  area: ['Fläche', { cm2: ['Quadratzentimeter', 1e-4], m2: ['Quadratmeter', 1], a: ['Ar', 100], ha: ['Hektar', 1e4], km2: ['Quadratkilometer', 1e6], ft2: ['Quadratfuß', 0.09290304], ac: ['Acre', 4046.8564224], fb: ['Fußballfeld (105 × 68 m)', 7140] }],
  speed: ['Tempo', { kmh: ['km/h', 1 / 3.6], ms: ['m/s', 1], mph: ['Meilen/h', 0.44704], kn: ['Knoten', 1852 / 3600] }],
  data: ['Daten', { b: ['Byte', 1], kb: ['Kilobyte', 1e3], mb: ['Megabyte', 1e6], gb: ['Gigabyte', 1e9], tb: ['Terabyte', 1e12], kib: ['Kibibyte', 1024], mib: ['Mebibyte', 1024 ** 2], gib: ['Gibibyte', 1024 ** 3] }],
  time: ['Zeit', { s: ['Sekunden', 1], min: ['Minuten', 60], h: ['Stunden', 3600], d: ['Tage', 86400], w: ['Wochen', 604800], y: ['Jahre (365 T.)', 31536000] }],
  cur: ['Währung', { eur: ['Euro'], usd: ['US-Dollar'] }],
};
const DEF = { len: ['km', 'mi'], mass: ['kg', 'lb'], temp: ['c', 'f'], vol: ['l', 'cup'], area: ['m2', 'ft2'], speed: ['kmh', 'mph'], data: ['gb', 'mb'], time: ['h', 'min'], cur: ['eur', 'usd'] };
const toC = (v, u) => (u === 'c' ? v : u === 'f' ? (v - 32) * 5 / 9 : v - 273.15);
const fromC = (v, u) => (u === 'c' ? v : u === 'f' ? v * 9 / 5 + 32 : v + 273.15);
const usdRate = () => state.stocks?.quotes?.['EURUSD=X']?.price || null;
function convert(cat, v, a, b) {
  if (v == null) return null;
  if (cat === 'temp') return fromC(toC(v, a), b);
  if (cat === 'cur') { const r = usdRate(); if (!r) return null; if (a === b) return v; return a === 'eur' ? v * r : v / r; }
  const U = UNITS[cat][1]; return v * U[a][1] / U[b][1];
}
const cv = () => (T().conv ||= { cat: 'len', a: 'km', b: 'mi', v: '1' });
const smart = x => (x == null ? '–' : Math.abs(x) >= 1e9 || (Math.abs(x) < 1e-4 && x !== 0) ? x.toExponential(4).replace('.', ',') : (Math.round(x * 1e6) / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 6 }));
function convHtml() {
  const c = cv(), U = UNITS[c.cat][1], opts = sel => Object.entries(U).map(([k, [n]]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${n}</option>`).join('');
  const res = convert(c.cat, num(c.v), c.a, c.b);
  const r = usdRate();
  return `<div class="md-chips">${Object.entries(UNITS).map(([k, [n]]) => `<button type="button" class="chip ${c.cat === k ? 'on' : ''}" data-ccat="${k}">${n}</button>`).join('')}</div>
    <div class="card tl-conv">
      <label class="field"><span>Wert</span><input type="text" inputmode="decimal" data-cv value="${esc(c.v)}" autocomplete="off"></label>
      <div class="tl-row"><select data-ca aria-label="Von">${opts(c.a)}</select><button type="button" class="icon-btn" data-cswap aria-label="Tauschen">${icon('repeat', 18)}</button><select data-cb aria-label="Nach">${opts(c.b)}</select></div>
      <div class="tl-res"><b data-cres>${smart(res)}</b><span class="muted" data-cunit>${esc(U[c.b][0])}</span></div>
      ${c.cat === 'cur' ? `<p class="small muted" style="margin:6px 0 0">${r ? `Kurs 1 € = ${fmtNum(r, 4)} $ aus deinen Marktdaten, ohne Gebühren.` : 'Kein Dollarkurs geladen. Öffne einmal die Aktien-Seite.'}</p>` : ''}
    </div>
    <section class="card" style="margin-top:12px"><div class="card-head"><h2>${badge('scale', 'green')}Alle Einheiten</h2></div><div class="tl-all" data-call>${allConv()}</div></section>`;
}
function allConv() {
  const c = cv(), v = num(c.v); if (v == null) return '<p class="small muted">Gib einen Wert ein.</p>';
  return Object.entries(UNITS[c.cat][1]).filter(([k]) => k !== c.a).map(([k, [n]]) => `<div class="tl-allr"><span class="muted">${esc(n)}</span><b>${smart(convert(c.cat, v, c.a, k))}</b></div>`).join('');
}
function convUpdate() {
  const c = cv(), el = viewEl; if (!el) return;
  const r = el.querySelector('[data-cres]'); if (r) r.textContent = smart(convert(c.cat, num(c.v), c.a, c.b));
  const u = el.querySelector('[data-cunit]'); if (u) u.textContent = UNITS[c.cat][1][c.b][0];
  const a = el.querySelector('[data-call]'); if (a) a.innerHTML = allConv();
}

// ---------- Rechnung teilen ----------
const sp = () => (T().split ||= { total: '', people: '2', tip: '10', round: true });
function splitCalc() {
  const s = sp(), tot = num(s.total), n = Math.max(1, Math.round(num(s.people) || 1)), tip = num(s.tip) || 0;
  if (tot == null) return null;
  let sum = tot * (1 + tip / 100);
  if (s.round) sum = Math.ceil(sum);
  return { sum, per: sum / n, tipEur: sum - tot, n, perRound: Math.ceil(sum / n * 2) / 2 };
}
function splitHtml() {
  const s = sp();
  return `<div class="card">
      <label class="field"><span>Rechnungsbetrag</span><input type="text" inputmode="decimal" data-sp="total" value="${esc(s.total)}" placeholder="z. B. 84,50" autocomplete="off"></label>
      <div class="tl-2"><label class="field"><span>Personen</span><input type="number" inputmode="numeric" min="1" max="99" data-sp="people" value="${esc(s.people)}"></label>
        <label class="field"><span>Trinkgeld in %</span><input type="number" inputmode="decimal" min="0" max="50" data-sp="tip" value="${esc(s.tip)}"></label></div>
      <div class="md-chips">${[0, 5, 10, 15, 20].map(p => `<button type="button" class="chip ${num(s.tip) === p ? 'on' : ''}" data-tip="${p}">${p}\u00a0%</button>`).join('')}</div>
      <label class="field row" style="margin-top:6px"><input type="checkbox" data-sp="round" ${s.round ? 'checked' : ''}><span>Gesamtsumme auf volle Euro aufrunden</span></label>
    </div><div class="card tl-out" data-spout style="margin-top:12px">${splitOut()}</div>`;
}
function splitOut() {
  const r = splitCalc(); if (!r) return '<p class="small muted" style="margin:0">Gib den Betrag ein, dann siehst du, was jeder zahlt.</p>';
  return `<div class="tl-big"><span class="small muted">Pro Person</span><b>${eur(r.per)}</b>${r.n > 1 && Math.abs(r.perRound - r.per) > 0.004 ? `<span class="small muted">gerundet ${eur(r.perRound)}</span>` : ''}</div>
    <div class="tl-allr"><span class="muted">Gesamt mit Trinkgeld</span><b>${eur(r.sum)}</b></div><div class="tl-allr"><span class="muted">Davon Trinkgeld</span><b>${eur(r.tipEur)}</b></div>`;
}

// ---------- Prozente ----------
const pc = () => (T().pct ||= { a: '', b: '', mode: 'of' });
const PMODES = { of: ['x % von y', 'Prozent', 'Grundwert'], disc: ['Rabatt', 'Preis', 'Rabatt in %'], add: ['Aufschlag', 'Betrag', 'Aufschlag in %'], chg: ['Veränderung', 'Alter Wert', 'Neuer Wert'], share: ['Anteil', 'Teil', 'Ganzes'], vat: ['MwSt.', 'Brutto-Preis', 'Steuersatz in %'] };
function pctOut() {
  const p = pc(), a = num(p.a), b = num(p.b);
  if (a == null || b == null) return '<p class="small muted" style="margin:0">Fülle beide Felder aus.</p>';
  const L = (l, v, big) => `<div class="${big ? 'tl-big' : 'tl-allr'}"><span class="${big ? 'small ' : ''}muted">${l}</span><b>${v}</b></div>`;
  switch (p.mode) {
    case 'of': return L(`${f(a)} % von ${f(b)}`, f(a / 100 * b), true);
    case 'disc': return L('Neuer Preis', f(a * (1 - b / 100)), true) + L('Du sparst', f(a * b / 100));
    case 'add': return L('Neuer Betrag', f(a * (1 + b / 100)), true) + L('Aufschlag', f(a * b / 100));
    case 'chg': return a ? L('Veränderung', `${b >= a ? '+' : '−'}${f(Math.abs((b - a) / a * 100))} %`, true) + L('Differenz', f(b - a)) : L('Veränderung', '–', true);
    case 'share': return b ? L(`${f(a)} von ${f(b)}`, `${f(a / b * 100)} %`, true) : L('Anteil', '–', true);
    case 'vat': return L('Netto', f(a / (1 + b / 100)), true) + L('Steuer', f(a - a / (1 + b / 100)));
  }
  return '';
}
function pctHtml() {
  const p = pc(), m = PMODES[p.mode];
  return `<div class="md-chips">${Object.entries(PMODES).map(([k, [n]]) => `<button type="button" class="chip ${p.mode === k ? 'on' : ''}" data-pm="${k}">${n}</button>`).join('')}</div>
    <div class="card"><div class="tl-2"><label class="field"><span>${m[1]}</span><input type="text" inputmode="decimal" data-pc="a" value="${esc(p.a)}" autocomplete="off"></label>
      <label class="field"><span>${m[2]}</span><input type="text" inputmode="decimal" data-pc="b" value="${esc(p.b)}" autocomplete="off"></label></div>
      ${p.mode === 'vat' ? `<div class="md-chips">${[19, 7].map(x => `<button type="button" class="chip" data-vat="${x}">${x}\u00a0%</button>`).join('')}</div>` : ''}</div>
    <div class="card tl-out" data-pcout style="margin-top:12px">${pctOut()}</div>`;
}

// ---------- Sparrechner (Zinseszins, monatlich) ----------
const sv = () => (T().save ||= { start: '0', rate: '100', years: '20', ret: '7' });
function saveCalc() {
  const s = sv(), P = num(s.start) || 0, R = num(s.rate) || 0, Y = Math.min(80, Math.max(1, Math.round(num(s.years) || 1))), r = (num(s.ret) || 0) / 100 / 12;
  let v = P; const pts = [P];
  for (let m = 1; m <= Y * 12; m++) { v = v * (1 + r) + R; if (m % 12 === 0) pts.push(v); }
  const paid = P + R * Y * 12;
  return { v, paid, gain: v - paid, pts, Y, paidPts: pts.map((_, i) => P + R * 12 * i) };
}
function saveOut() {
  const c = saveCalc(), max = Math.max(...c.pts, 1), W = 300, H = 110, x = i => i / Math.max(1, c.pts.length - 1) * W, y = v => H - v / max * (H - 6);
  const line = a => a.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return `<div class="tl-big"><span class="small muted">Nach ${c.Y} Jahren</span><b>${eur(c.v)}</b></div>
    <svg class="tl-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,${H} ${line(c.pts)} ${W},${H}" class="a"/><polyline points="${line(c.pts)}" class="l"/><polyline points="${line(c.paidPts)}" class="p"/></svg>
    <div class="tl-allr"><span class="muted"><i class="tl-dot p"></i>Eingezahlt</span><b>${eur(c.paid)}</b></div>
    <div class="tl-allr"><span class="muted"><i class="tl-dot l"></i>Erträge (Zinseszins)</span><b class="up">${eur(c.gain)}</b></div>
    <p class="small muted" style="margin:8px 0 0">Mit gleichbleibender Rendite pro Jahr, monatlich verzinst, vor Steuern, Kosten und Inflation. Echte Märkte schwanken.</p>`;
}
function saveHtml() {
  const s = sv(), F = (k, l, ph) => `<label class="field"><span>${l}</span><input type="text" inputmode="decimal" data-sv="${k}" value="${esc(s[k])}" placeholder="${ph}" autocomplete="off"></label>`;
  return `<div class="card"><div class="tl-2">${F('start', 'Startbetrag (€)', '0')}${F('rate', 'Pro Monat (€)', '100')}</div><div class="tl-2">${F('years', 'Jahre', '20')}${F('ret', 'Rendite pro Jahr (%)', '7')}</div>
      <div class="md-chips">${[[3, 'Tagesgeld'], [5, 'Vorsichtig'], [7, 'Welt-ETF (Schnitt)'], [9, 'Optimistisch']].map(([r, l]) => `<button type="button" class="chip ${num(s.ret) === r ? 'on' : ''}" data-ret="${r}">${l} ${r}\u00a0%</button>`).join('')}</div></div>
    <div class="card tl-out" data-svout style="margin-top:12px">${saveOut()}</div>`;
}

// ---------- Datumsrechner ----------
const dt = () => (T().date ||= { a: today(), b: '', add: '30' });
const parse = k => (k ? new Date(k + 'T12:00:00') : null);
const kw = d => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const dn = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - dn); const y0 = new Date(Date.UTC(x.getUTCFullYear(), 0, 1)); return Math.ceil(((x - y0) / 864e5 + 1) / 7); };
const longDate = d => d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
function workdays(a, b) { let n = 0; const s = a < b ? a : b, e = a < b ? b : a; for (const d = new Date(s); d < e; d.setDate(d.getDate() + 1)) { const w = d.getDay(); if (w && w !== 6) n++; } return n; }
function dateOut() {
  const d = dt(), A = parse(d.a), B = parse(d.b), n = num(d.add);
  let h = '';
  if (A) h += `<div class="tl-allr"><span class="muted">${esc(d.a === today() ? 'Heute' : 'Datum')}</span><b>${esc(longDate(A))}</b></div><div class="tl-allr"><span class="muted">Kalenderwoche</span><b>KW ${kw(A)}</b></div>`;
  if (A && B) {
    const days = Math.round((B - A) / 864e5);
    h += `<div class="tl-big"><span class="small muted">Abstand</span><b>${f(Math.abs(days), 0)} ${Math.abs(days) === 1 ? 'Tag' : 'Tage'}</b><span class="small muted">${f(Math.abs(days) / 7, 1)} Wochen · ${f(workdays(A, B), 0)} Werktage (Mo–Fr)</span></div>`;
  }
  if (A && n != null) { const C = new Date(A); C.setDate(C.getDate() + Math.round(n)); h += `<div class="tl-allr"><span class="muted">${n >= 0 ? '+' : '−'}${f(Math.abs(n), 0)} Tage</span><b>${esc(longDate(C))}</b></div>`; }
  return h || '<p class="small muted" style="margin:0">Wähle ein Datum.</p>';
}
function dateHtml() {
  const d = dt();
  return `<div class="card"><div class="tl-2"><label class="field"><span>Datum</span><input type="date" data-dt="a" value="${esc(d.a)}"></label><label class="field"><span>Bis (optional)</span><input type="date" data-dt="b" value="${esc(d.b)}"></label></div>
      <label class="field"><span>Tage dazurechnen (minus geht auch)</span><input type="number" inputmode="numeric" data-dt="add" value="${esc(d.add)}"></label></div>
    <div class="card tl-out" data-dtout style="margin-top:12px">${dateOut()}</div>`;
}

// ---------- Zufall ----------
const rnd = n => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; };
const DOTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = v => `<span class="tl-die">${Array.from({ length: 9 }, (_, i) => `<i class="${DOTS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</span>`;
let randOut = '';
function randHtml() {
  const t = T(), r = (t.rand ||= { min: '1', max: '100', list: '' });
  return `<section class="card"><div class="card-head"><h2>${badge('box', 'pink')}Würfel</h2><div class="seg sm">${[1, 2, 3, 4, 5].map(n => `<button data-dn="${n}" class="${t.dice === n ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      <div class="tl-dice" data-dice>${Array.from({ length: t.dice }, () => die(1 + rnd(6))).join('')}</div>
      <div class="row" style="gap:8px;justify-content:center"><button class="btn" data-roll>${icon('shuffle', 16)} Würfeln</button><button class="btn ghost" data-coin>Münze werfen</button></div></section>
    <section class="card" style="margin-top:12px"><div class="card-head"><h2>${badge('target', 'blue')}Zufallszahl</h2></div>
      <div class="tl-2"><label class="field"><span>Von</span><input type="number" data-rz="min" value="${esc(r.min)}"></label><label class="field"><span>Bis</span><input type="number" data-rz="max" value="${esc(r.max)}"></label></div>
      <button class="btn" data-rnum style="width:100%">Zahl ziehen</button></section>
    <section class="card" style="margin-top:12px"><div class="card-head"><h2>${badge('sparkle', 'violet')}Auslosen</h2></div>
      <label class="field"><span>Eine Option pro Zeile (z. B. Essen, Namen, Aufgaben)</span><textarea rows="4" data-rz="list" placeholder="Pizza&#10;Sushi&#10;Burger">${esc(r.list)}</textarea></label>
      <div class="tl-3"><button class="btn" data-pick>Eins wählen</button><button class="btn ghost" data-teams>2 Teams</button><button class="btn ghost" data-order>Reihenfolge</button></div></section>
    <div class="tl-rout card" data-rout style="margin-top:12px;${randOut ? '' : 'display:none'}">${randOut}</div>`;
}
function showRand(html) {
  randOut = html; const o = viewEl?.querySelector('[data-rout]'); if (!o) return;
  o.style.display = ''; o.innerHTML = html; o.classList.remove('pop'); void o.offsetWidth; o.classList.add('pop');
  try { navigator.vibrate?.(15); } catch { /* */ }
}
const listItems = () => (T().rand?.list || '').split('\n').map(s => s.trim()).filter(Boolean);

// ---------- Stoppuhr & Timer (laufen weiter, auch wenn du die Seite wechselst) ----------
const SW = { t0: 0, acc: 0, run: false, laps: [] };
const TM = { end: 0, left: 300000, run: false, total: 300000, done: false };
let tick = null;
const mmss = (ms, cs = true) => { const s = Math.max(0, ms) / 1000, h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = Math.floor(s % 60); return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}${cs ? `,${String(Math.floor((ms % 1000) / 10)).padStart(2, '0')}` : ''}`; };
const swNow = () => SW.acc + (SW.run ? Date.now() - SW.t0 : 0);
function beep() {
  try {
    const C = new (window.AudioContext || window.webkitAudioContext)(); let t = C.currentTime;
    for (let i = 0; i < 3; i++) { const o = C.createOscillator(), g = C.createGain(); o.frequency.value = 880; o.connect(g); g.connect(C.destination); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.start(t); o.stop(t + 0.3); t += 0.4; }
    setTimeout(() => C.close(), 1600);
  } catch { /* kein Ton möglich */ }
  try { navigator.vibrate?.([200, 100, 200, 100, 400]); } catch { /* */ }
}
function timerDone() {
  TM.run = false; TM.left = 0; TM.done = true; beep(); toast('Timer abgelaufen');
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification('Timer abgelaufen', { body: `${mmss(TM.total, false)} sind um.`, tag: 'hub-timer' }); } catch { /* */ }
}
function ensureTick() {
  if (tick) return;
  tick = setInterval(() => {
    if (TM.run && Date.now() >= TM.end) timerDone();
    const el = viewEl?.isConnected ? viewEl : null;
    if (el && toolOf() === 'watch') {
      const a = el.querySelector('[data-swt]'); if (a) a.textContent = mmss(swNow());
      const b = el.querySelector('[data-tmt]'); if (b) b.textContent = mmss(TM.run ? TM.end - Date.now() : TM.left, false);
      const r = el.querySelector('[data-tmring]'); if (r) r.style.setProperty('--p', String(1 - (TM.run ? TM.end - Date.now() : TM.left) / TM.total));
      if (TM.done) { TM.done = false; draw(); }
    }
    if (!SW.run && !TM.run) { clearInterval(tick); tick = null; }
  }, 50);
}
function watchHtml() {
  const left = TM.run ? TM.end - Date.now() : TM.left;
  return `<section class="card"><div class="card-head"><h2>${badge('clock', 'amber')}Stoppuhr</h2></div>
      <div class="tl-sw" data-swt>${mmss(swNow())}</div>
      <div class="row" style="gap:8px;justify-content:center"><button class="btn ${SW.run ? 'ghost' : ''}" data-sw="toggle">${SW.run ? 'Anhalten' : swNow() ? 'Weiter' : 'Start'}</button>
        <button class="btn ghost" data-sw="${SW.run ? 'lap' : 'reset'}" ${!SW.run && !swNow() ? 'disabled' : ''}>${SW.run ? 'Runde' : 'Zurücksetzen'}</button></div>
      ${SW.laps.length ? `<ol class="tl-laps">${SW.laps.map((l, i) => `<li><span class="muted">Runde ${SW.laps.length - i}</span><b>${mmss(l[0])}</b><span class="small muted">${mmss(l[1])}</span></li>`).join('')}</ol>` : ''}</section>
    <section class="card" style="margin-top:12px"><div class="card-head"><h2>${badge('bell', 'pink')}Timer</h2></div>
      <div class="tl-ring" data-tmring style="--p:${1 - left / TM.total}"><div class="tl-tm" data-tmt>${mmss(left, false)}</div></div>
      ${TM.run ? '' : `<div class="md-chips tl-wrap">${[1, 3, 5, 10, 15, 25, 45, 60].map(m => `<button type="button" class="chip ${TM.total === m * 60000 && !TM.run ? 'on' : ''}" data-tmset="${m}">${m} min</button>`).join('')}</div>
        <div class="row" style="gap:6px;justify-content:center;margin:6px 0 10px"><button class="btn plain sm" data-tmadd="-60">−1 min</button><button class="btn plain sm" data-tmadd="-10">−10 s</button><button class="btn plain sm" data-tmadd="10">+10 s</button><button class="btn plain sm" data-tmadd="60">+1 min</button></div>`}
      <div class="row" style="gap:8px;justify-content:center"><button class="btn ${TM.run ? 'ghost' : ''}" data-tm="toggle">${TM.run ? 'Pause' : TM.left < TM.total && TM.left > 0 ? 'Weiter' : 'Start'}</button><button class="btn ghost" data-tm="reset">Zurücksetzen</button></div>
      <p class="small muted" style="margin:10px 0 0;text-align:center">Läuft weiter, wenn du die Seite wechselst. Mit Ton und Vibration${'Notification' in window && Notification.permission === 'granted' ? ' und Mitteilung' : ''}, solange die App offen ist.</p></section>`;
}

// ---------- Passwort ----------
// Wörter für merkbare Passwörter (ohne Umlaute)
const WL = WORDS.filter(w => /^[A-Z]+$/.test(w)).map(w => w.toLowerCase());
let pwCur = '';
const pwWords = () => Math.max(4, Math.min(10, Math.round(T().pw.len / 3)));
function makePw() {
  const o = T().pw;
  if (o.words) { const n = pwWords(); const w = Array.from({ length: n }, () => { const x = WL[rnd(WL.length)]; return x[0].toUpperCase() + x.slice(1); }); return w.join('-') + (o.num ? `-${rnd(90) + 10}` : ''); }
  const lower = 'abcdefghijkmnopqrstuvwxyz', upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ', digs = '23456789', syms = '!?#%&*+-=@_';
  const sets = [lower, upper, ...(o.num ? [digs] : []), ...(o.sym ? [syms] : [])], all = sets.join('');
  const out = sets.map(s => s[rnd(s.length)]); // aus jeder Gruppe mindestens eins
  while (out.length < o.len) out.push(all[rnd(all.length)]);
  for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join('');
}
function pwStrength(p) {
  const o = T().pw; let pool = 0;
  if (o.words) return Math.round(pwWords() * Math.log2(WL.length) + (o.num ? Math.log2(90) : 0));
  pool = 25 + 24 + (o.num ? 8 : 0) + (o.sym ? 11 : 0); return Math.round(p.length * Math.log2(pool));
}
function pwHtml() {
  const o = T().pw; if (!pwCur) pwCur = makePw();
  const bits = pwStrength(pwCur), lvl = bits >= 90 ? ['Sehr stark', 'good', 100] : bits >= 70 ? ['Stark', 'good', 80] : bits >= 50 ? ['Mittel', 'mid', 55] : ['Schwach', 'bad', 30];
  return `<div class="card"><div class="tl-pw" data-pwv>${esc(pwCur)}</div>
      <div class="ds-bar tl-pwbar"><i class="${lvl[1]}" style="width:${lvl[2]}%"></i></div><p class="small muted" style="margin:4px 0 10px">${lvl[0]} · etwa ${bits} Bit Zufall</p>
      <div class="row" style="gap:8px"><button class="btn" data-pwnew style="flex:1">${icon('refresh', 16)} Neu</button><button class="btn ghost" data-pwcopy style="flex:1">Kopieren</button></div></div>
    <div class="card" style="margin-top:12px"><label class="field"><span>${o.words ? 'Anzahl Wörter' : 'Länge'}: <b data-pwlen>${o.words ? pwWords() : o.len}</b></span><input type="range" min="8" max="40" value="${o.len}" data-pwopt="len" style="width:100%;accent-color:var(--accent)"></label>
      <label class="field row"><input type="checkbox" data-pwopt="num" ${o.num ? 'checked' : ''}><span>Zahlen</span></label>
      <label class="field row"><input type="checkbox" data-pwopt="sym" ${o.sym ? 'checked' : ''} ${o.words ? 'disabled' : ''}><span>Sonderzeichen</span></label>
      <label class="field row"><input type="checkbox" data-pwopt="words" ${o.words ? 'checked' : ''}><span>Aus Wörtern (leichter zu merken, z. B. Wolke-Tiger-Brett)</span></label>
      <p class="small muted" style="margin:4px 0 0">Wird nur auf deinem Gerät mit echtem Zufall erzeugt und nirgends gespeichert. Ohne leicht verwechselbare Zeichen wie l, I, 0 und O.</p></div>`;
}

// ---------- Zähler ----------
function countHtml() {
  const c = T().counters;
  return `${c.map(x => `<div class="card tl-cnt" data-cid="${x.id}"><input class="tl-cname" data-cname value="${esc(x.name)}" aria-label="Name"><div class="tl-cnum" data-cnum>${x.n}</div>
      <div class="row nowrap" style="gap:8px"><button class="btn ghost tl-cb" data-cinc="-1" aria-label="Minus eins">${icon('minus', 20)}</button><button class="btn tl-cb big" data-cinc="1" aria-label="Plus eins">${icon('plus', 24)}</button>
        <button class="icon-btn" data-creset aria-label="Auf null">${icon('refresh', 18)}</button>${c.length > 1 ? `<button class="icon-btn" data-cdel aria-label="Löschen">${icon('trash', 18)}</button>` : ''}</div></div>`).join('')}
    <button class="btn ghost" data-cadd style="width:100%;margin-top:4px">${icon('plus', 16)} Weiterer Zähler</button>`;
}

// ---------- Seite ----------
const BODY = { calc: calcHtml, conv: convHtml, split: splitHtml, pct: pctHtml, save: saveHtml, date: dateHtml, rand: randHtml, watch: watchHtml, pw: pwHtml, count: countHtml };
export function render(el) {
  viewEl = el; T();
  const t = toolOf();
  if (!t) {
    el.innerHTML = `<div class="page-head"><div><h1>Werkzeuge</h1><p class="sub">Kleine Helfer für den Alltag, alles offline</p></div></div>
      <div class="fq-modes" style="margin-top:0">${Object.entries(TOOLS).map(([k, x]) => `<a class="fq-mode tl-tile" href="#/tools?t=${k}">${badge(x.ico, x.tone)}<b>${x.t}</b><span class="small muted">${x.d}</span>${k === 'watch' && (SW.run || TM.run) ? `<span class="fq-best small">${TM.run ? 'Timer läuft' : 'Stoppuhr läuft'}</span>` : ''}</a>`).join('')}</div>`;
  } else {
    const x = TOOLS[t];
    el.innerHTML = `<div class="page-head"><div><button class="btn plain sm fq-back" data-tback>${icon('left', 16)} Werkzeuge</button><h1>${x.t}</h1></div></div><div class="tl-body" data-tool="${t}">${BODY[t]()}</div>`;
  }
  bind(el);
}
const draw = () => { if (viewEl?.isConnected) render(viewEl); };
const saveSoon = (() => { let h; return () => { clearTimeout(h); h = setTimeout(() => save({ touch: false }), 400); }; })();

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-tback]', () => { if (cameFrom() === '#/tools') history.back(); else location.hash = '#/tools'; });
  // Rechner
  on(el, 'click', '[data-ck]', (e, t) => calcKey(t.dataset.ck));
  on(el, 'click', '[data-cuse]', (e, t) => { calcIn = t.dataset.cuse.replace(/\./g, ''); draw(); });
  on(el, 'click', '[data-chclear]', () => { T().hist = []; save({ touch: false }); draw(); });
  // Umrechner
  on(el, 'click', '[data-ccat]', (e, t) => { const k = t.dataset.ccat; Object.assign(cv(), { cat: k, a: DEF[k][0], b: DEF[k][1] }); saveSoon(); draw(); });
  on(el, 'input', '[data-cv]', (e, t) => { cv().v = t.value; saveSoon(); convUpdate(); });
  on(el, 'change', '[data-ca]', (e, t) => { cv().a = t.value; saveSoon(); convUpdate(); });
  on(el, 'change', '[data-cb]', (e, t) => { cv().b = t.value; saveSoon(); convUpdate(); });
  on(el, 'click', '[data-cswap]', () => { const c = cv(); [c.a, c.b] = [c.b, c.a]; saveSoon(); draw(); });
  // Rechnung teilen
  on(el, 'input', '[data-sp]', (e, t) => { sp()[t.dataset.sp] = t.type === 'checkbox' ? t.checked : t.value; saveSoon(); el.querySelector('[data-spout]').innerHTML = splitOut(); el.querySelectorAll('[data-tip]').forEach(b => b.classList.toggle('on', num(sp().tip) === Number(b.dataset.tip))); });
  on(el, 'click', '[data-tip]', (e, t) => { sp().tip = t.dataset.tip; saveSoon(); draw(); });
  // Prozente
  on(el, 'click', '[data-pm]', (e, t) => { pc().mode = t.dataset.pm; if (t.dataset.pm === 'vat' && !pc().b) pc().b = '19'; saveSoon(); draw(); });
  on(el, 'input', '[data-pc]', (e, t) => { pc()[t.dataset.pc] = t.value; saveSoon(); el.querySelector('[data-pcout]').innerHTML = pctOut(); });
  on(el, 'click', '[data-vat]', (e, t) => { pc().b = t.dataset.vat; draw(); });
  // Sparrechner
  on(el, 'input', '[data-sv]', (e, t) => { sv()[t.dataset.sv] = t.value; saveSoon(); el.querySelector('[data-svout]').innerHTML = saveOut(); });
  on(el, 'click', '[data-ret]', (e, t) => { sv().ret = t.dataset.ret; saveSoon(); draw(); });
  // Datum
  on(el, 'input', '[data-dt]', (e, t) => { dt()[t.dataset.dt] = t.value; saveSoon(); el.querySelector('[data-dtout]').innerHTML = dateOut(); });
  // Zufall
  on(el, 'click', '[data-dn]', (e, t) => { T().dice = Number(t.dataset.dn); saveSoon(); draw(); });
  on(el, 'click', '[data-roll]', () => {
    const v = Array.from({ length: T().dice }, () => 1 + rnd(6)), box = el.querySelector('[data-dice]');
    box.innerHTML = v.map(die).join(''); box.classList.remove('roll'); void box.offsetWidth; box.classList.add('roll');
    showRand(`<div class="tl-big"><span class="small muted">Gewürfelt</span><b>${v.join(' + ')}${v.length > 1 ? ` = ${v.reduce((a, b) => a + b, 0)}` : ''}</b></div>`);
  });
  on(el, 'click', '[data-coin]', () => showRand(`<div class="tl-big"><span class="small muted">Münze</span><b>${rnd(2) ? 'Kopf' : 'Zahl'}</b></div>`));
  on(el, 'input', '[data-rz]', (e, t) => { T().rand[t.dataset.rz] = t.value; saveSoon(); });
  on(el, 'click', '[data-rnum]', () => { let a = Math.round(num(T().rand.min) ?? 1), b = Math.round(num(T().rand.max) ?? 100); if (a > b) [a, b] = [b, a]; if (b - a > 1e9) { toast('Bereich zu groß'); return; } showRand(`<div class="tl-big"><span class="small muted">Zahl zwischen ${f(a, 0)} und ${f(b, 0)}</span><b>${f(a + rnd(b - a + 1), 0)}</b></div>`); });
  on(el, 'click', '[data-pick]', () => { const l = listItems(); if (l.length < 2) { toast('Mindestens 2 Optionen eintragen'); return; } showRand(`<div class="tl-big"><span class="small muted">Ausgewählt aus ${l.length}</span><b>${esc(l[rnd(l.length)])}</b></div>`); });
  const shuffled = () => { const l = listItems(); for (let i = l.length - 1; i > 0; i--) { const j = rnd(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  on(el, 'click', '[data-teams]', () => { const l = shuffled(); if (l.length < 2) { toast('Mindestens 2 Namen eintragen'); return; } const a = l.filter((_, i) => i % 2 === 0), b = l.filter((_, i) => i % 2); showRand(`<div class="tl-teams"><div><b>Team 1</b>${a.map(x => `<span>${esc(x)}</span>`).join('')}</div><div><b>Team 2</b>${b.map(x => `<span>${esc(x)}</span>`).join('')}</div></div>`); });
  on(el, 'click', '[data-order]', () => { const l = shuffled(); if (l.length < 2) { toast('Mindestens 2 Optionen eintragen'); return; } showRand(`<ol class="tl-order">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`); });
  // Stoppuhr & Timer
  on(el, 'click', '[data-sw]', (e, t) => {
    const k = t.dataset.sw;
    if (k === 'toggle') { if (SW.run) { SW.acc += Date.now() - SW.t0; SW.run = false; } else { SW.t0 = Date.now(); SW.run = true; ensureTick(); } }
    else if (k === 'lap') { const now = swNow(), prev = SW.laps[0]?.[0] || 0; SW.laps.unshift([now, now - prev]); }
    else { SW.acc = 0; SW.run = false; SW.laps = []; }
    draw();
  });
  on(el, 'click', '[data-tmset]', (e, t) => { TM.total = TM.left = Number(t.dataset.tmset) * 60000; draw(); });
  on(el, 'click', '[data-tmadd]', (e, t) => { TM.left = Math.max(10000, Math.min(24 * 3600000, TM.left + Number(t.dataset.tmadd) * 1000)); TM.total = TM.left; draw(); });
  on(el, 'click', '[data-tm]', (e, t) => {
    if (t.dataset.tm === 'toggle') {
      if (TM.run) { TM.left = TM.end - Date.now(); TM.run = false; }
      else { if (TM.left <= 0) TM.left = TM.total; TM.end = Date.now() + TM.left; TM.run = true; ensureTick(); try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* */ } }
    } else { TM.run = false; TM.left = TM.total; }
    draw();
  });
  // Passwort
  on(el, 'click', '[data-pwnew]', () => { pwCur = makePw(); draw(); });
  on(el, 'click', '[data-pwcopy]', async () => { try { await navigator.clipboard.writeText(pwCur); toast('Passwort kopiert'); } catch { toast('Kopieren nicht möglich, bitte markieren'); } });
  on(el, 'input', '[data-pwopt="len"]', (e, t) => { T().pw.len = Number(t.value); el.querySelector('[data-pwlen]').textContent = T().pw.words ? pwWords() : t.value; pwCur = makePw(); const v = el.querySelector('[data-pwv]'); if (v) v.textContent = pwCur; });
  on(el, 'change', '[data-pwopt]', (e, t) => { const k = t.dataset.pwopt; T().pw[k] = t.type === 'checkbox' ? t.checked : Number(t.value); save({ touch: false }); pwCur = makePw(); draw(); });
  // Zähler
  const cOf = t => T().counters.find(x => x.id === Number(t.closest('[data-cid]').dataset.cid));
  on(el, 'click', '[data-cinc]', (e, t) => { const c = cOf(t); c.n = Math.max(0, c.n + Number(t.dataset.cinc)); t.closest('[data-cid]').querySelector('[data-cnum]').textContent = c.n; saveSoon(); try { navigator.vibrate?.(8); } catch { /* */ } });
  on(el, 'click', '[data-creset]', (e, t) => { cOf(t).n = 0; save({ touch: false }); draw(); });
  on(el, 'click', '[data-cdel]', (e, t) => { const c = cOf(t); T().counters = T().counters.filter(x => x !== c); save({ touch: false }); draw(); });
  on(el, 'click', '[data-cadd]', () => { const c = T().counters; c.push({ id: Math.max(0, ...c.map(x => x.id)) + 1, name: `Zähler ${c.length + 1}`, n: 0 }); save({ touch: false }); draw(); });
  on(el, 'input', '[data-cname]', (e, t) => { cOf(t).name = t.value.slice(0, 40); saveSoon(); });
}
// Tastatur im Rechner
addEventListener('keydown', e => {
  if (toolOf() !== 'calc' || !viewEl?.isConnected || e.target.closest?.('input, textarea') || e.metaKey || e.ctrlKey) return;
  const map = { '*': '×', '/': '÷', '-': '−', Enter: '=', '=': '=', Backspace: 'del', Escape: 'C', '.': ',' };
  const k = map[e.key] || (/^[\d+()%,^]$/.test(e.key) ? e.key : null);
  if (k) { e.preventDefault(); calcKey(k); }
});
