// Spiele: Tagesrätsel (Wortjagd, Sudoku, Zielzahl, Denk-Test), 2048 und Quiz-Spiele (Hauptstädte, Länderumrisse, Kopfrechnen, Denksport)
import { state, save } from '../store.js';
import { esc, on, today, dkey, addDays, startOfWeek, DOW } from '../util.js';
import { toast } from '../ui.js';
import { cameFrom } from '../app.js';
import { icon, badge } from '../icons.js';
import { FLAGS } from '../data/flags.js';
import { capitalOf, capitalAlts } from '../data/capitals.js';
import { WORDS } from '../data/words.js';
import { nameOf, REGIONS, norm, lev, TWIN, srcOf } from './flags.js';
import { addXp, answerXp, levelCard, levelGain, xpOf } from '../services/quizlevel.js';
import * as sudoku from './sudoku.js';
import * as merge from './merge.js';

const S = () => {
  const g = (state.games ||= {});
  g.xp ||= 0; g.best ||= {}; g.daily ||= {}; g.opt ||= {}; g.days ||= {};
  return g;
};
const opt = () => ({ region: 'all', level: 1, ...(S().opt || {}) });

// ---------- Zufall: für Tagesrätsel fest pro Tag ----------
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
function rngOf(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let R = Math.random;
const ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const pick = a => a[Math.floor(R() * a.length)];
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const dayIdx = (k = today()) => Math.round((new Date(k + 'T12:00:00') - new Date('2026-01-01T12:00:00')) / 864e5);
const fmt = n => Number(n).toLocaleString('de-DE');

// Tagesrätsel erledigt → Serie
function markDay(kind, k = today()) {
  const d = S().days;
  (d[k] ||= {})[kind] = 1;
  const keys = Object.keys(d).sort(); if (keys.length > 120) keys.slice(0, keys.length - 120).forEach(x => delete d[x]);
}
export function dayStreak() {
  const d = S().days; let n = 0, x = new Date();
  if (!d[dkey(x)]) x = addDays(x, -1);
  while (d[dkey(x)]) { n++; x = addDays(x, -1); }
  return n;
}
export function dailyOpen() {
  const k = today(), dl = S().daily;
  return ['word', 'target', 'think'].filter(x => dl[x]?.date !== k || !dl[x]?.done).length + (sudoku.isDone() ? 0 : 1);
}
const thinkToday = () => { const d = S().daily.think; return d?.date === today() ? d : null; };
// Eigenständige Spiele in eigenen Dateien
sudoku.setup({ rngOf, hashStr, markDay, dayStreak });
const EXT = { sudoku, merge };
function openExt(k, ...a) { stopTimers(); pushSub(); S(); EXT[k].open(...a); sub = k; draw(); window.scrollTo(0, 0); }

// ---------- Länder ----------
const STATES = FLAGS.filter(f => !f[2]);
const inRegion = (f, r) => r === 'all' || f[1] === r;
let SHAPES = null, shapesP = null;
function loadShapes() {
  if (SHAPES) return Promise.resolve(SHAPES);
  const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  return (shapesP ||= get('data/shapes.json').catch(() => get('https://rokalxptx.github.io/AllrounderApp/data/shapes.json'))
    .then(j => (SHAPES = j)).catch(e => { shapesP = null; throw e; }));
}
const shapeSvg = (c, cls = '') => `<svg class="gm-shape ${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="${SHAPES?.[c] || ''}"/></svg>`;
function others(f, list, n = 3, near = true) {
  let cand = list.filter(x => x[0] !== f[0]);
  if (near) { const same = cand.filter(x => x[1] === f[1]); if (same.length >= 6) cand = same; }
  return shuffle(cand.slice()).slice(0, n);
}

// ---------- Spiele mit Fragen ----------
const GAMES = {
  cap: {
    t: 'Hauptstädte', d: '197 Länder', ico: 'landmark', tone: 'blue', region: true,
    modes: {
      classic: { t: 'Land → Stadt', d: '10 Fragen, 4 Antworten', n: 10 },
      reverse: { t: 'Stadt → Land', d: 'Zu welchem Land gehört sie?', n: 10 },
      type: { t: 'Eintippen', d: 'Hauptstadt selbst schreiben', n: 10 },
      time: { t: 'Zeitrennen', d: '60 Sekunden', time: 60 },
      learn: { t: 'Fehler üben', d: 'Nur Länder, die du verfehlt hast', n: 10, learn: true },
    },
  },
  shape: {
    t: 'Länderumrisse', d: '182 Länder', ico: 'map', tone: 'green', region: true,
    modes: {
      classic: { t: 'Klassisch', d: '10 Umrisse erkennen', n: 10 },
      time: { t: 'Zeitrennen', d: '60 Sekunden', time: 60 },
      survive: { t: 'Überleben', d: '3 Leben', lives: 3 },
      learn: { t: 'Fehler üben', d: 'Nur Umrisse, die du verfehlt hast', n: 10, learn: true },
    },
  },
  pairs: {
    t: 'Paare', d: 'Flaggen-Memory', ico: 'cards', tone: 'pink', region: true, levels: ['6 Paare', '8 Paare', '10 Paare'],
    modes: {
      flag: { t: 'Flagge & Flagge', d: 'Zwei gleiche Flaggen finden', pairs: true },
      name: { t: 'Flagge & Name', d: 'Flagge zum Ländernamen finden', pairs: true },
    },
  },
  mem: {
    t: 'Zahlen merken', d: 'Wie viele Ziffern?', ico: 'digits', tone: 'teal',
    modes: {
      classic: { t: 'Vorwärts', d: 'Jede Runde eine Ziffer mehr, 3 Leben', lives: 3 },
      rev: { t: 'Rückwärts', d: 'Ziffern rückwärts eintippen, 3 Leben', lives: 3 },
    },
  },
  math: {
    t: 'Kopfrechnen', d: '3 Stufen', ico: 'math', tone: 'orange', levels: ['Leicht', 'Mittel', 'Schwer'],
    modes: {
      classic: { t: '10 Aufgaben', d: 'Ruhig rechnen', n: 10 },
      time: { t: 'Zeitrennen', d: '60 Sekunden', time: 60 },
      survive: { t: 'Überleben', d: '3 Leben, wird schwerer', lives: 3 },
    },
  },
  think: {
    t: 'Denksport', d: 'Reihen & Logik', ico: 'puzzle', tone: 'violet',
    modes: {
      classic: { t: 'Training', d: '10 gemischte Aufgaben', n: 10 },
      survive: { t: 'Überleben', d: '3 Leben, wird schwerer', lives: 3 },
      daily: { t: 'Denk-Test', d: 'Täglich 10 Aufgaben', n: 10, daily: true },
    },
  },
};

// Hauptstädte
function genCap(G) {
  const pool = STATES.filter(f => inRegion(f, G.o.region));
  const f = G.next ? G.next() : pick(pool);
  if (G.mode === 'reverse') {
    const opts = shuffle([f, ...others(f, pool)]);
    return { diff: 0, html: `<div class="fq-q"><span class="small muted">Welches Land hat die Hauptstadt</span><h2 class="fq-name">${esc(capitalOf(f[0]))}</h2></div>`,
      opts: opts.map(x => ({ k: x[0], l: esc(nameOf(x[0])) })), ans: f[0], sol: nameOf(f[0]), id: f[0] };
  }
  const q = { diff: G.mode === 'type' ? 6 : 0, html: `<div class="fq-q"><span class="small muted">Was ist die Hauptstadt von</span><h2 class="fq-name">${esc(nameOf(f[0]))}</h2></div>`, ans: f[0], sol: capitalOf(f[0]), id: f[0] };
  if (G.mode === 'type') { q.type = 'text'; q.check = v => { const x = norm(v); return !!x && capitalAlts(f[0]).some(c => { const n = norm(c); return n === x || (n.length >= 5 && lev(n, x) <= (n.length > 9 ? 2 : 1)); }); }; return q; }
  q.opts = shuffle([f, ...others(f, pool)]).map(x => ({ k: x[0], l: esc(capitalOf(x[0])) }));
  return q;
}
// Länderumrisse
function genShape(G) {
  const pool = STATES.filter(f => SHAPES?.[f[0]] && inRegion(f, G.o.region));
  const f = G.next ? G.next() : pick(pool);
  return { diff: 2, html: `<div class="gm-shapebox">${shapeSvg(f[0], 'big')}</div>`, opts: shuffle([f, ...others(f, pool)]).map(x => ({ k: x[0], l: esc(nameOf(x[0])) })), ans: f[0], sol: nameOf(f[0]), id: f[0] };
}
// Kopfrechnen: Stufe 1–3, im Überleben-Modus steigt sie mit
function genMath(G) {
  const L = Math.min(3, (G.o.level || 1) + (G.mode === 'survive' ? Math.floor(G.score / 8) : 0));
  const kinds = L === 1 ? ['+', '-', '*', '/'] : L === 2 ? ['+', '-', '*', '/', '%'] : ['+', '-', '*', '/', '%', 'sq', 'mix'];
  const k = pick(kinds); let a, b, c, ans, txt;
  if (k === '+') { [a, b] = L === 1 ? [ri(2, 20), ri(2, 20)] : L === 2 ? [ri(12, 99), ri(12, 99)] : [ri(120, 899), ri(45, 599)]; ans = a + b; txt = `${a} + ${b}`; }
  else if (k === '-') { [a, b] = L === 1 ? [ri(5, 30), 0] : L === 2 ? [ri(30, 150), 0] : [ri(200, 999), 0]; b = ri(2, a - 1); ans = a - b; txt = `${a} − ${b}`; }
  else if (k === '*') { [a, b] = L === 1 ? [ri(2, 10), ri(2, 10)] : L === 2 ? [ri(3, 12), ri(6, 19)] : [ri(12, 39), ri(4, 19)]; ans = a * b; txt = `${a} × ${b}`; }
  else if (k === '/') { b = L === 1 ? ri(2, 10) : L === 2 ? ri(3, 12) : ri(6, 25); ans = L === 1 ? ri(2, 10) : L === 2 ? ri(4, 20) : ri(8, 40); a = ans * b; txt = `${a} ÷ ${b}`; }
  else if (k === '%') { const p = L === 2 ? pick([10, 20, 25, 50]) : pick([5, 15, 20, 30, 40, 75]); const base = L === 2 ? pick([20, 40, 60, 80, 120, 200, 300, 400]) : ri(2, 40) * 20; ans = base * p / 100; txt = `${p}\u00a0% von ${base}`; }
  else if (k === 'sq') { a = ri(11, 25); ans = a * a; txt = `${a}²`; }
  else { a = ri(3, 12); b = ri(3, 12); c = ri(5, 60); ans = a * b + c; txt = `${a} × ${b} + ${c}`; }
  if (!Number.isInteger(ans)) return genMath(G);
  return { type: 'num', diff: (L - 1) * 4, html: `<div class="fq-q gm-math"><span class="small muted">Rechne im Kopf</span><h2 class="gm-eq">${txt} = <span class="gm-inp" data-ginp>?</span></h2></div>`, ans: String(ans), sol: `${txt} = ${fmt(ans)}` };
}

// Zahlen merken: Ziffern kurz zeigen, dann eintippen (vorwärts oder rückwärts)
function genMem(G) {
  const len = Math.min(16, 3 + G.score), rev = G.mode === 'rev';
  const d = Array.from({ length: len }, () => String(ri(0, 9))).join('');
  const ans = rev ? [...d].reverse().join('') : d;
  return { type: 'num', mem: true, len, hide: 700 + len * 520, diff: Math.max(0, len - 4) * 2 + (rev ? 2 : 0),
    html: `<div class="fq-q gm-math"><span class="small muted">${rev ? 'Merke dir die Ziffern und tippe sie <b>rückwärts</b> ein' : 'Merke dir die Ziffern'} · ${len} Stück</span><div class="mm-show" data-mshow>${[...d].map(c => `<span>${c}</span>`).join('')}</div><h2 class="gm-eq mm-eq"><span class="gm-inp" data-ginp>?</span></h2></div>`,
    ans, sol: rev ? `${d} → rückwärts ${ans}` : d };
}

// Denksport: Zahlen- und Buchstabenreihen, Analogien, „Was passt nicht?“
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const isPrime = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
function numOpts(ans, spread) {
  const s = new Set([ans]);
  const cands = shuffle([ans + spread, ans - spread, ans + 1, ans - 1, ans + 2 * spread, ans - 2, ans + 2, ans * 2, Math.round(ans * 1.5)]).filter(x => x > 0 && x !== ans);
  for (const x of cands) { if (s.size >= 4) break; s.add(x); }
  while (s.size < 4) s.add(ans + s.size * 3);
  return shuffle([...s]).map(x => ({ k: String(x), l: fmt(x) }));
}
const seqHtml = (terms, label = 'Wie geht die Reihe weiter?') => `<div class="fq-q"><span class="small muted">${label}</span><div class="gm-seq">${terms.map(t => `<span>${t}</span>`).join('')}<span class="q">?</span></div></div>`;
function genThink(G, dOverride) {
  const d = dOverride || Math.min(3, 1 + Math.floor((G.mode === 'survive' ? G.score : G.i) / (G.mode === 'survive' ? 5 : 4)));
  const types = d === 1 ? ['arith', 'geo', 'letters', 'analog'] : d === 2 ? ['arith2', 'alt', 'grow', 'fib', 'letters2', 'odd', 'analog'] : ['grow2', 'ops', 'sq', 'alt', 'letters3', 'odd2', 'analog2'];
  const t = pick(types);
  let terms, ans, why, spread = 2;
  const mk = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  if (t === 'arith' || t === 'arith2') { const a = ri(1, 30), s = t === 'arith' ? ri(2, 9) : pick([-7, -4, 11, 12, 13, 15, 17, 19]); const a0 = s < 0 ? a + 60 : a; terms = mk(5, i => a0 + i * s); ans = a0 + 5 * s; why = `Immer ${s > 0 ? '+' : '−'}${Math.abs(s)}`; spread = Math.abs(s) > 3 ? 3 : 2; }
  else if (t === 'geo') { const a = ri(1, 5), m = pick([2, 3]); terms = mk(5, i => a * m ** i); ans = a * m ** 5; why = `Immer ×${m}`; spread = a * m ** 3; }
  else if (t === 'alt') { const a = ri(2, 20), b = ri(30, 60), s1 = ri(2, 6), s2 = -ri(2, 5); terms = mk(6, i => (i % 2 ? b + (i >> 1) * s2 : a + (i >> 1) * s1)); ans = a + 3 * s1; why = `Zwei Reihen im Wechsel: ${s1 > 0 ? '+' : ''}${s1} und ${s2}`; }
  else if (t === 'grow') { const a = ri(1, 20), s = ri(1, 3); let v = a; terms = mk(5, i => { const r = v; v += s + i; return r; }); ans = v; why = `Abstand wächst: +${s}, +${s + 1}, +${s + 2} …`; }
  else if (t === 'grow2') { const a = ri(2, 6); let v = a, m = 2; terms = mk(5, i => { const r = v; v = v * m - (i % 2); return r; }); ans = v; why = 'Abwechselnd ×2 und ×2 − 1'; spread = 3; }
  else if (t === 'fib') { let a = ri(1, 4), b = ri(2, 6); terms = [a, b]; for (let i = 0; i < 4; i++) { [a, b] = [b, a + b]; terms.push(b); } ans = terms[terms.length - 1] + terms[terms.length - 2]; terms = terms.slice(0, 6); ans = terms[4] + terms[5]; why = 'Jede Zahl ist die Summe der beiden davor'; spread = 3; }
  else if (t === 'ops') { const p = ri(2, 3), q = ri(1, 9); let v = ri(1, 5); terms = mk(5, i => { const r = v; v = i % 2 ? v + q : v * p; return r; }); ans = v; why = `Abwechselnd ×${p} und +${q}`; spread = q; }
  else if (t === 'sq') { const c = ri(-2, 3), s = ri(1, 4); terms = mk(5, i => (i + s) ** 2 + c); ans = (5 + s) ** 2 + c; why = `Quadratzahlen${c ? ` ${c > 0 ? '+' : '−'} ${Math.abs(c)}` : ''}: ${s}², ${s + 1}², …`; spread = 2; }
  if (terms) return { diff: d * 3, html: seqHtml(terms.map(fmt)), opts: numOpts(ans, spread), ans: String(ans), sol: `${fmt(ans)} · ${why}` };
  if (t.startsWith('letters')) {
    let idx, why2;
    if (t === 'letters') { const s = ri(1, 3), a = ri(0, 25 - 5 * s); idx = mk(6, i => a + i * s); why2 = `Immer ${s} weiter im Alphabet`; }
    else if (t === 'letters2') { const a = ri(0, 6); let v = a; idx = mk(6, i => { const r = v; v += i + 1; return r; }); why2 = 'Abstand wächst: +1, +2, +3 …'; }
    else { const a = ri(0, 8), s1 = 3, s2 = -1; let v = a; idx = mk(6, i => { const r = v; v += i % 2 ? s2 : s1; return r; }); why2 = 'Abwechselnd 3 vor und 1 zurück'; }
    if (idx.some(x => x < 0 || x > 25)) return genThink(G, d);
    const shown = idx.slice(0, 5), a2 = idx[5], set = new Set([a2]);
    for (const x of [...shuffle([a2 + 1, a2 - 1, a2 + 2, a2 - 2]), a2 + 3, a2 - 3, a2 + 4, a2 - 4]) if (x >= 0 && x <= 25 && set.size < 4) set.add(x);
    return { diff: d * 3, html: seqHtml(shown.map(i => ABC[i])), opts: shuffle([...set]).map(i => ({ k: ABC[i], l: ABC[i] })), ans: ABC[a2], sol: `${ABC[a2]} · ${why2}` };
  }
  if (t === 'odd' || t === 'odd2') {
    const rules = t === 'odd'
      ? [['gerade', n => n % 2 === 0, () => ri(2, 49) * 2, () => ri(2, 49) * 2 + 1], ['durch 5 teilbar', n => n % 5 === 0, () => ri(2, 19) * 5, () => ri(2, 19) * 5 + ri(1, 4)], ['durch 3 teilbar', n => n % 3 === 0, () => ri(4, 33) * 3, () => ri(4, 33) * 3 + ri(1, 2)]]
      : [['Quadratzahlen', n => Number.isInteger(Math.sqrt(n)), () => ri(3, 15) ** 2, () => ri(3, 15) ** 2 + ri(2, 5)], ['Primzahlen', isPrime, () => { let n; do n = ri(11, 97); while (!isPrime(n)); return n; }, () => { let n; do n = ri(4, 49) * 2 + 1; while (isPrime(n)); return n; }], ['durch 7 teilbar', n => n % 7 === 0, () => ri(3, 14) * 7, () => ri(3, 14) * 7 + ri(1, 3)]];
    const [name, , good, bad] = pick(rules);
    const s = new Set(); while (s.size < 3) s.add(good());
    let odd; do odd = bad(); while (s.has(odd));
    const opts = shuffle([...s, odd]);
    return { diff: d * 3, html: `<div class="fq-q"><span class="small muted">Welche Zahl passt nicht dazu?</span></div>`, opts: opts.map(x => ({ k: String(x), l: fmt(x) })), ans: String(odd), sol: `${fmt(odd)} · die anderen sind ${name}` };
  }
  // Analogien: a → f(a)
  const fs = t === 'analog' ? [[x => x * 2, 'verdoppeln'], [x => x + 5, '+5'], [x => x * 10, '×10'], [x => x * x, 'hoch 2']] : [[x => x * 2 + 1, '×2 + 1'], [x => x * 3 - 1, '×3 − 1'], [x => x * x - 1, 'hoch 2, dann −1'], [x => (x + 1) * (x + 1), '+1, dann hoch 2']];
  const [f, w] = pick(fs); const xs = shuffle([2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 3);
  const ans2 = f(xs[2]);
  return { diff: d * 3, html: `<div class="fq-q"><span class="small muted">Nach welcher Regel? Ergänze.</span><div class="gm-ana"><span>${xs[0]} → ${fmt(f(xs[0]))}</span><span>${xs[1]} → ${fmt(f(xs[1]))}</span><span>${xs[2]} → <b>?</b></span></div></div>`, opts: numOpts(ans2, 3), ans: String(ans2), sol: `${fmt(ans2)} · Regel: ${w}` };
}
const GEN = { cap: genCap, shape: genShape, math: genMath, think: genThink, mem: genMem };

// ---------- Ablauf ----------
let G = null, viewEl = null, sub = 'home', cur = 'cap', timer = null, advT = null, memT = null, pT = null;
// Unterseiten bekommen einen eigenen Verlaufseintrag: Zurück (Wischgeste, Zurück-Knopf) führt zur Spiele-Übersicht
const inSub = () => location.hash.includes('?');
const pushSub = () => { if (!inSub()) location.hash = '#/games?s=1'; };
function goHome() {
  stopTimers(); sub = 'home';
  if (inSub()) { if (cameFrom() === '#/games') history.back(); else location.replace('#/games'); } else draw();
  window.scrollTo(0, 0);
}
const stopTimers = () => { clearInterval(timer); timer = null; clearTimeout(advT); advT = null; clearTimeout(memT); memT = null; Object.values(EXT).forEach(x => x.leave()); };
const draw = () => { if (viewEl?.isConnected) render(viewEl); };

const missOf = g => ((S().miss ||= {})[g] ||= []);
function addMiss(g, code) { const m = missOf(g); if (!m.includes(code)) { m.push(code); if (m.length > 80) m.shift(); } }
function dropMiss(g, code) { const m = missOf(g), i = m.indexOf(code); if (i >= 0) m.splice(i, 1); }
async function start(game, mode) {
  stopTimers();
  if (game === 'pairs') return pairsStart(mode);
  let M = GAMES[game].modes[mode], o = opt();
  if (M.daily && thinkToday()?.done) { toast('Den Denk-Test von heute hast du schon gemacht'); return; }
  if (game === 'shape') { try { await loadShapes(); } catch { toast('Umrisse konnten nicht geladen werden'); return; } }
  if (M.learn) {
    const miss = missOf(game).filter(c => STATES.some(f => f[0] === c) && (game !== 'shape' || SHAPES[c]));
    if (!miss.length) { toast('Keine Fehler zum Üben. Stark!'); return; }
    M = { ...M, n: Math.min(10, miss.length) }; o = { ...o, region: 'all' };
  }
  pushSub();
  R = M.daily ? rngOf(hashStr('think' + today())) : Math.random;
  G = { game, mode, M, o: { ...o }, i: 0, score: 0, total: 0, lives: M.lives || 0, streak: 0, xp: 0, xp0: xpOf('games'), misses: [], pts: 0, max: 0, start: Date.now(), end: M.time ? Date.now() + M.time * 1000 : 0 };
  // Länder ohne direkte Wiederholung
  if (game === 'cap' || game === 'shape') {
    const pool = shuffle(STATES.filter(f => (M.learn ? missOf(game).includes(f[0]) : inRegion(f, o.region)) && (game !== 'shape' || SHAPES[f[0]])));
    if (pool.length < (M.learn ? 1 : 4)) { toast('Zu wenige Länder in dieser Auswahl'); G = null; return; }
    let j = 0; G.next = () => { if (j >= pool.length) { shuffle(pool); j = 0; } return pool[j++]; };
  }
  if (M.daily) {
    G.dl = [1, 1, 1, 2, 2, 2, 2, 3, 3, 3]; G.day = today();
    // Angefangenen Test fortsetzen: beantwortete Aufgaben überspringen, der Zufall bleibt dabei gleich
    const pr = thinkToday()?.prog;
    if (pr) { for (let j = 0; j < pr.i; j++) genThink(G, G.dl[j]); const { secs, ...rest } = pr; Object.assign(G, rest); G.misses = [...rest.misses]; G.xp0 -= G.xp; G.start = Date.now() - secs * 1000; }
  }
  sub = 'play';
  if (M.time) { G.cd = 3; draw(); timer = setInterval(() => { if (!viewEl?.isConnected || sub !== 'play' || !G) { stopTimers(); return; } if (--G.cd > 0) { const c = viewEl.querySelector('.gm-cd b'); if (c) { c.textContent = G.cd; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; } return; } clearInterval(timer); G.cd = 0; G.start = Date.now(); G.end = G.start + M.time * 1000; nextQ(true); runClock(); }, 800); return; }
  nextQ(true);
}
function runClock() {
  timer = setInterval(() => {
    if (!viewEl?.isConnected || sub !== 'play') { stopTimers(); return; }
    const left = Math.max(0, G.end - Date.now()), t = viewEl.querySelector('.fq-time-t');
    if (t) t.textContent = `${Math.ceil(left / 1000)} s`;
    if (!left) finish();
  }, 200);
}
function nextQ(first) {
  if (!first) G.i++;
  if (G.M.n && G.i >= G.M.n) { finish(); return; }
  G.q = G.game === 'think' && G.dl ? genThink(G, G.dl[G.i]) : GEN[G.game](G);
  G.q.d = G.dl ? G.dl[G.i] : 1;
  G.answered = false; G.typed = ''; G.qAt = Date.now();
  draw();
  if (G.q.hide) { clearTimeout(memT); memT = setTimeout(memHide, G.q.hide); }
}
function memHide() {
  clearTimeout(memT); memT = null;
  if (!G?.q.mem || G.q.hidden) return;
  G.q.hidden = true; viewEl?.querySelector('[data-mshow]')?.classList.add('hid');
}
function answer(ok, chosen, label = chosen) {
  if (!G || G.answered || sub !== 'play') return;
  G.answered = true; G.at = Date.now(); G.total++;
  if (G.dl) { G.max += G.q.d; if (ok) G.pts += G.q.d; }
  if (G.game === 'cap' || G.game === 'shape') { if (G.M.learn) { if (ok) dropMiss(G.game, G.q.id); } else if (!ok) addMiss(G.game, G.q.id); }
  if (ok && G.q.mem) G.maxLen = Math.max(G.maxLen || 0, G.q.len);
  if (G.q.mem) { memHide(); const sh = viewEl?.querySelector('[data-mshow]'); if (sh) sh.classList.remove('hid'); }
  if (ok) { G.score++; G.streak++; G.lx = answerXp(G.q.diff || 0, G.streak); G.xp += G.lx; addXp('games', G.lx); }
  else { G.streak = 0; G.misses.push({ sol: G.q.sol, chosen: label }); if (G.M.lives) G.lives--; }
  if (G.M.daily) S().daily.think = { date: G.day, prog: { i: G.i + 1, score: G.score, total: G.total, pts: G.pts, max: G.max, streak: G.streak, xp: G.xp, misses: G.misses, secs: Math.round((Date.now() - G.start) / 1000) } };
  save({ touch: false });
  const el = viewEl;
  el.querySelectorAll('[data-ga]').forEach(b => { b.disabled = true; const k = b.dataset.ga; b.classList.add(k === G.q.ans ? 'right' : k === chosen ? 'wrong' : 'dim'); });
  const inp = el.querySelector('[data-ginp]'); if (inp) inp.classList.add(ok ? 'right' : 'wrong');
  const fb = el.querySelector('.fq-fb');
  if (fb) fb.innerHTML = ok ? `<b class="up">Richtig!</b> <span class="lv-plus">+${G.lx} XP</span>${G.streak >= 3 ? ` · ${G.streak} in Folge` : ''}${G.game === 'think' ? `<div class="small muted">${esc(G.q.sol.split(' · ')[1] || '')}</div>` : ''}`
    : `<b class="down">Leider falsch.</b> Richtig: <b>${esc(G.q.sol)}</b><div class="small muted fq-tap">Tippen zum Weitermachen</div>`;
  const sc = el.querySelector('.fq-score b'); if (sc) sc.textContent = G.score;
  if (G.M.lives) { const h = el.querySelector('.fq-lives'); if (h) h.innerHTML = livesHtml(); }
  if (!ok) try { navigator.vibrate?.(30); } catch { /* */ }
  const over = G.M.lives && G.lives <= 0;
  G.go = () => { clearTimeout(advT); advT = null; G.go = null; if (sub !== 'play' || !viewEl?.isConnected) return; if (over) finish(); else nextQ(); };
  const fast = G.M.time ? 330 : G.game === 'think' && ok ? 1300 : 650;
  advT = setTimeout(() => G?.go?.(), ok ? fast : (G.M.time ? 1300 : 2800));
}
const bestKey = g => `${g.game}:${g.mode}:${GAMES[g.game].region ? g.o.region : ''}:${GAMES[g.game].levels ? g.o.level : ''}`;
function finish() {
  stopTimers(); R = Math.random;
  const b = S().best, key = bestKey(G), old = b[key], val = G.M.n ? G.score : G.score;
  G.newBest = G.total > 0 && (!old || val > old.v); G.prevBest = old;
  if (G.M.learn) G.newBest = false;
  if (G.newBest && !G.M.daily) b[key] = { v: val, n: G.total, d: Date.now() };
  if (G.total) S().played = (S().played || 0) + 1;
  let bonus = 0;
  if (G.M.n && G.total >= 10 && G.score === G.total) bonus += 40;
  if (G.M.daily) {
    G.dscore = Math.round(G.pts / Math.max(1, G.max) * 100);
    G.secs = Math.round((Date.now() - G.start) / 1000);
    S().daily.think = { date: G.day, done: 1, s: G.score, n: G.total, score: G.dscore, secs: G.secs };
    markDay('think', G.day); bonus += 30 + Math.min(7, dayStreak()) * 5;
  }
  if (bonus) { G.xp += bonus; addXp('games', bonus); }
  sub = 'done'; save({ touch: false }); draw();
}
const livesHtml = () => Array.from({ length: G.M.lives }, (_, i) => `<span class="${i < G.lives ? 'on' : ''}">${icon('heart', 18)}</span>`).join('');
const timeBar = () => { const left = Math.max(0, G.end - Date.now()); return `<div class="fq-time"><i class="drain" style="--from:${left / (G.M.time * 1000)};animation-duration:${left}ms"></i></div>`; };
const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];

function playHtml() {
  if (G.cd) return `<div class="fq-play gm-play"><div class="fq-top"><button class="icon-btn" data-gquit aria-label="Beenden">${icon('x', 20)}</button><div class="grow"></div></div>
    <div class="gm-cd"><span class="small muted">${esc(GAMES[G.game].t)} · ${esc(G.M.t)}</span><b>${G.cd}</b><span class="small muted">Mach dich bereit</span></div></div>`;
  const q = G.q, M = G.M;
  const head = `<div class="fq-top"><button class="icon-btn" data-gquit aria-label="Beenden">${icon('x', 20)}</button>
    <div class="grow">${M.time ? timeBar() : M.lives ? `<div class="fq-lives">${livesHtml()}</div>` : `<div class="fq-prog"><i style="width:${G.i / M.n * 100}%"></i></div>`}</div>
    <span class="fq-score small">${M.time ? `<span class="fq-time-t">${Math.ceil(Math.max(0, G.end - Date.now()) / 1000)} s</span> · ` : M.n ? `${G.i + 1}/${M.n} · ` : ''}<b>${G.score}</b> ${icon('check', 14)}</span></div>`;
  let body;
  if (q.type === 'num') body = `<div class="gm-pad">${KEYPAD.map(k => `<button type="button" data-gk="${k}" class="${k === 'ok' ? 'ok' : k === 'del' ? 'del' : ''}" aria-label="${k === 'del' ? 'Löschen' : k === 'ok' ? 'Prüfen' : k}">${k === 'del' ? icon('left', 20) : k === 'ok' ? icon('check', 22) : k}</button>`).join('')}</div>
      <button type="button" class="btn plain sm gm-skip" data-gskip>Weiß nicht</button>`;
  else if (q.type === 'text') body = `<form class="fq-type" data-gtype><input id="gm-in" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" placeholder="Hauptstadt eintippen">
      <div class="row nowrap" style="gap:8px"><button type="button" class="btn plain" data-gskip>Weiß nicht</button><button type="button" class="btn plain" data-ghint>Tipp</button><button class="btn" style="flex:1">Prüfen</button></div></form>`;
  else body = `<div class="fq-grid">${q.opts.map(x => `<button type="button" class="fq-opt" data-ga="${esc(x.k)}">${x.l}</button>`).join('')}</div>`;
  return `<div class="fq-play gm-play ${G.answered ? '' : 'q-new'}">${head}${q.html}${body}<div class="fq-fb small" aria-live="polite"></div>
    <p class="small muted fq-mode-l">${GAMES[G.game].t} · ${M.t}${GAMES[G.game].region ? ` · ${REGIONS[G.o.region]}` : ''}${GAMES[G.game].levels && !M.daily ? ` · ${GAMES[G.game].levels[G.o.level - 1]}` : ''}</p></div>`;
}
function doneHtml() {
  const M = G.M, gm = GAMES[G.game];
  const headline = M.daily ? `Denk-Score ${G.dscore}` : G.game === 'mem' ? `${G.maxLen || 0} Ziffern` : M.n ? `${G.score} von ${G.total}` : `${G.score} richtig`;
  const pct = G.total ? Math.round(G.score / G.total * 100) : 0;
  const verdict = M.daily ? `${G.score} von ${G.total} richtig in ${Math.floor(G.secs / 60)}:${String(G.secs % 60).padStart(2, '0')} min · morgen gibt es neue Aufgaben`
    : G.newBest ? 'Neuer Bestwert!' : G.prevBest ? `Dein Bestwert: ${G.prevBest.v}` : pct === 100 ? 'Perfekt!' : '';
  const miss = G.misses.slice(0, 12);
  return `<div class="fq-done card"><div class="fq-trophy ${G.newBest || M.daily ? 'best' : ''}">${icon(G.newBest ? 'star' : gm.ico, 30)}</div>
      <h1>${headline}</h1><p class="muted" style="margin:4px 0 0">${gm.t} · ${M.t}${G.game === 'mem' ? ` · ${G.score} Runden geschafft` : G.total && !M.daily ? ` · ${pct}\u00a0% richtig` : ''}</p>
      ${M.learn ? `<p class="small muted" style="margin:6px 0 0">${missOf(G.game).length ? `Noch ${missOf(G.game).length} ${missOf(G.game).length === 1 ? 'Land' : 'Länder'} zum Üben` : 'Alle Fehler ausgebügelt!'}</p>` : ''}
      ${verdict ? `<p class="fq-verdict ${G.newBest ? 'up' : ''}">${verdict}</p>` : ''}
      ${M.daily ? '<p class="small muted" style="margin:6px 0 0">Der Denk-Score (0–100) misst nur diese Aufgaben, schwere zählen mehr. Er ist kein IQ-Wert.</p>' : ''}
      ${levelGain('games', G.xp, G.xp0)}
      <div class="row" style="gap:8px;justify-content:center;margin-top:14px;flex-wrap:wrap">
        ${M.daily || (M.learn && !missOf(G.game).length) ? '' : `<button class="btn" data-gagain>${icon('refresh', 16)} Nochmal</button>`}
        ${!M.learn && (G.game === 'cap' || G.game === 'shape') && G.misses.length ? `<button class="btn plain" data-glearn>${icon('repeat', 16)} Fehler üben</button>` : ''}
        <button class="btn plain" data-ghome>Zu den Spielen</button></div></div>
    ${miss.length ? `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('repeat', 'pink')}Lösungen</h2></div>
      <ul class="gm-miss">${miss.map(x => `<li><b>${esc(x.sol)}</b>${x.chosen ? `<span class="small muted">Deine Antwort: ${esc(x.chosen)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}`;
}

// ---------- Wortjagd: tägliches Wort mit 5 Buchstaben, 6 Versuche ----------
let W = null; // { word, guesses, cur, done, win, daily, hint }
const wordOfDay = (k = today()) => { const n = WORDS.length, i = dayIdx(k); const r = rngOf(hashStr('wortjagd' + Math.floor(i / n))); const order = WORDS.map((_, j) => j); for (let j = n - 1; j > 0; j--) { const x = Math.floor(r() * (j + 1)); [order[j], order[x]] = [order[x], order[j]]; } return WORDS[order[((i % n) + n) % n]]; };
function wordStart(daily) {
  loadAllowed(); pushSub();
  if (daily) {
    const d = S().daily.word;
    const same = d?.date === today();
    W = { word: wordOfDay(), guesses: same ? d.guesses.slice() : [], cur: '', done: same && d.done, win: same && d.win, daily: true, day: today(), hints: same ? (d.hints || []) : [] };
  } else if (S().wfree?.guesses?.length) W = { ...S().wfree, cur: '', done: false, win: false, daily: false };
  else W = { word: WORDS[Math.floor(Math.random() * WORDS.length)], guesses: [], cur: '', done: false, win: false, daily: false, hints: [] };
  sub = 'word'; draw();
}
function score(guess, word) {
  const g = [...guess], w = [...word], res = Array(5).fill('x'), left = {};
  g.forEach((c, i) => { if (c === w[i]) res[i] = 'g'; else left[w[i]] = (left[w[i]] || 0) + 1; });
  g.forEach((c, i) => { if (res[i] !== 'g' && left[c]) { res[i] = 'y'; left[c]--; } });
  return res;
}
function wordSave() {
  if (!W.daily) { S().wfree = W.done ? null : { word: W.word, guesses: W.guesses, hints: W.hints }; save({ touch: false }); return; }
  S().daily.word = { date: W.day, guesses: W.guesses, done: W.done, win: W.win, hints: W.hints };
  save({ touch: false });
}
// Wörterbuch (ca. 4.000 echte Wörter mit 5 Buchstaben) erst beim Spielen laden
let ALLOWED = null, allowedP = null;
const loadAllowed = () => (allowedP ||= import('../data/allowed5.js').then(m => { ALLOWED = new Set(m.ALLOWED.split(' ')); WORDS.forEach(w => ALLOWED.add(w)); }).catch(() => { allowedP = null; }));
async function wordSubmit() {
  if (W.done || W.busy) return;
  if ([...W.cur].length !== 5) { shake('Das Wort braucht 5 Buchstaben'); return; }
  if (W.guesses.includes(W.cur)) { shake('Das Wort hattest du schon'); return; }
  if (!ALLOWED) { W.busy = true; await loadAllowed(); W.busy = false; }
  if (ALLOWED && !ALLOWED.has(W.cur)) { shake(`„${W.cur[0]}${W.cur.slice(1).toLowerCase()}“ steht nicht im Wörterbuch`); return; }
  W.guesses.push(W.cur); W.cur = ''; W.flip = W.guesses.length - 1;
  const last = W.guesses[W.guesses.length - 1];
  if (last === W.word) { W.done = true; W.win = true; }
  else if (W.guesses.length >= 6) W.done = true;
  if (W.done) {
    const n = W.guesses.length;
    W.xp0 = xpOf('games');
    W.gain = W.win ? Math.max(15, 70 - (n - 1) * 10 - W.hints.length * 10) + (W.daily ? 20 + Math.min(7, dayStreak()) * 5 : 0) : 5;
    if (W.daily) markDay('word', W.day);
    addXp('games', W.gain);
    if (W.daily) { const st = (S().wstat ||= { played: 0, won: 0, dist: [0, 0, 0, 0, 0, 0] }); st.played++; if (W.win) { st.won++; st.dist[n - 1]++; } }
  }
  wordSave(); draw(); W.flip = -1;
}
function shake(msg) {
  const row = viewEl?.querySelector('.wj-row.cur'); if (row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
  toast(msg);
}
function wordKey(k) {
  if (!W || W.done) return;
  if (k === 'enter') return wordSubmit();
  if (k === 'del') W.cur = [...W.cur].slice(0, -1).join('');
  else if ([...W.cur].length < 5) W.cur += k;
  // nur die aktuelle Zeile neu zeichnen (flüssig)
  const row = viewEl?.querySelector('.wj-row.cur');
  if (row) [...row.children].forEach((c, i) => { const ch = [...W.cur][i] || ''; c.textContent = ch; c.classList.toggle('on', !!ch); });
  else draw();
}
function wordHint() {
  if (!W || W.done) return;
  const known = new Set(W.hints);
  W.guesses.forEach(g => score(g, W.word).forEach((r, i) => { if (r === 'g') known.add(i); }));
  const free = [0, 1, 2, 3, 4].filter(i => !known.has(i));
  if (!free.length || W.hints.length >= 2) { toast(W.hints.length >= 2 ? 'Mehr als 2 Tipps gibt es nicht' : 'Du kennst schon alle Buchstaben'); return; }
  const i = free[Math.floor(Math.random() * free.length)];
  W.hints.push(i); wordSave(); draw();
}
function wordHtml() {
  const rows = [];
  for (let r = 0; r < 6; r++) {
    const g = W.guesses[r];
    if (g) { const sc = score(g, W.word); rows.push(`<div class="wj-row done${r === W.flip ? ' flip' : ''}">${[...g].map((c, i) => `<span class="wj-c ${sc[i]}" style="--i:${i}">${c}</span>`).join('')}</div>`); }
    else if (r === W.guesses.length && !W.done) rows.push(`<div class="wj-row cur">${[0, 1, 2, 3, 4].map(i => `<span class="wj-c ${[...W.cur][i] ? 'on' : ''}">${[...W.cur][i] || ''}</span>`).join('')}</div>`);
    else rows.push(`<div class="wj-row">${'<span class="wj-c"></span>'.repeat(5)}</div>`);
  }
  // Tastenfarben: bester bekannter Stand je Buchstabe
  const st = {};
  const rank = { x: 0, y: 1, g: 2 };
  W.guesses.forEach(g => score(g, W.word).forEach((r, i) => { const c = [...g][i]; if (!st[c] || rank[r] > rank[st[c]]) st[c] = r; }));
  const KB = ['QWERTZUIOPÜ', 'ASDFGHJKLÖÄ', '+YXCVBNM-'];
  const kb = KB.map(row => `<div class="wj-kr">${[...row].map(c => c === '+' ? `<button type="button" class="wj-k wide" data-wk="enter">Prüfen</button>` : c === '-' ? `<button type="button" class="wj-k wide" data-wk="del" aria-label="Löschen">${icon('left', 18)}</button>` : `<button type="button" class="wj-k ${st[c] || ''}" data-wk="${c}">${c}</button>`).join('')}</div>`).join('');
  const n = W.guesses.length;
  const hintTxt = W.hints.length ? `<p class="small muted wj-hints">Tipp: ${W.hints.map(i => `${i + 1}. Buchstabe ist <b>${[...W.word][i]}</b>`).join(', ')}</p>` : '';
  const st2 = S().wstat;
  const end = W.done ? `<div class="card wj-end"><b class="${W.win ? 'up' : 'down'}">${W.win ? ['Wahnsinn!', 'Stark!', 'Sehr gut!', 'Gut gemacht!', 'Geschafft!', 'Knapp!'][n - 1] : 'Diesmal nicht.'}</b>
      <p class="small" style="margin:4px 0 8px">Das Wort war <b>${esc(W.word)}</b>${W.win ? ` · ${n} von 6 Versuchen` : ''}.</p>
      ${W.gain != null ? levelGain('games', W.gain, W.xp0 ?? xpOf('games')) : ''}
      ${W.daily && st2 ? `<p class="small muted" style="margin:8px 0 0">${st2.played} gespielt · ${Math.round(st2.won / st2.played * 100)}\u00a0% gelöst · morgen gibt es ein neues Wort</p>
        <div class="wj-dist">${st2.dist.map((v, i) => `<div class="${W.win && n === i + 1 ? 'me' : ''}"><span>${i + 1}</span><i style="width:${Math.max(6, v / Math.max(1, ...st2.dist) * 100)}%">${v}</i></div>`).join('')}</div>` : ''}
      <div class="row" style="gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap"><button class="btn plain" data-wshare>${icon('share', 16)} Teilen</button><button class="btn" data-wfree>${icon('shuffle', 16)} Freies Spiel</button><button class="btn plain" data-ghome>Zu den Spielen</button></div></div>` : '';
  return `<div class="gm-sub"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>Wortjagd</h1>
      <p class="sub">${W.daily ? 'Wort des Tages' : 'Freies Spiel'} · 5 Buchstaben, 6 Versuche, nur echte Wörter</p></div>
      ${W.done ? '' : `<button class="btn ghost sm" data-whint>${icon('bulb', 15)} Tipp</button>`}</div>
    <div class="wj-grid">${rows.join('')}</div>${hintTxt}
    ${end || `<div class="wj-kb">${kb}</div><p class="small muted wj-legend"><i class="g"></i>richtig <i class="y"></i>kommt vor <i class="x"></i>nicht drin</p>`}</div>`;
}

// ---------- Zielzahl: aus 6 Zahlen mit + − × ÷ die Zielzahl bauen ----------
let Z = null; // { target, nums:[{v,used}], hist, sel, op, done, win, sol, daily, best }
function makeTarget(r) {
  for (let tries = 0; tries < 400; tries++) {
    const big = [25, 50, 75, 100], small = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const nb = r() < 0.5 ? 1 : 2, nums = [];
    const bp = big.slice(); for (let i = 0; i < nb; i++) nums.push(bp.splice(Math.floor(r() * bp.length), 1)[0]);
    while (nums.length < 6) nums.push(small[Math.floor(r() * small.length)]);
    // Lösung durch zufällige Rechenschritte erzeugen
    let pool = nums.map(v => ({ v, e: String(v) })); const steps = 3 + Math.floor(r() * 2); const parts = [];
    for (let s = 0; s < steps && pool.length > 1; s++) {
      const i = Math.floor(r() * pool.length); const a = pool.splice(i, 1)[0];
      const j = Math.floor(r() * pool.length); const b = pool.splice(j, 1)[0];
      const ops = ['+', '×', '−', '÷'].filter(o => (o !== '−' || a.v > b.v) && (o !== '÷' || (b.v > 1 && a.v % b.v === 0)) && (o !== '×' || (a.v > 1 && b.v > 1)));
      const o = ops[Math.floor(r() * ops.length)];
      const v = o === '+' ? a.v + b.v : o === '−' ? a.v - b.v : o === '×' ? a.v * b.v : a.v / b.v;
      parts.push(`${fmt(a.v)} ${o} ${fmt(b.v)} = ${fmt(v)}`);
      pool.push({ v, e: '' });
      if (s === steps - 1 || pool.length === 1) {
        if (v >= 101 && v <= 999 && !nums.includes(v)) return { target: v, nums: nums.sort((x, y) => x - y), sol: parts };
      }
    }
  }
  return { target: 100, nums: [100, 1, 2, 3, 4, 5], sol: ['100 = 100'] };
}
function targetStart(daily) {
  pushSub();
  const fr = !daily && S().zfree?.hist?.length ? S().zfree : null; // angefangenes freies Rätsel
  const p = fr ? { target: fr.target, nums: fr.nums.map(x => x.v), sol: fr.sol } : makeTarget(daily ? rngOf(hashStr('zielzahl' + today())) : Math.random);
  const d = fr || S().daily.target, same = !!fr || (daily && d?.date === today());
  const okSaved = same && Array.isArray(d.nums) && d.nums.length === 6 && d.target === p.target;
  Z = { ...p, nums: okSaved ? d.nums.map(x => ({ v: x.v, used: !!x.used })) : p.nums.map(v => ({ v, used: false })), hist: okSaved && Array.isArray(d.hist) ? d.hist : [], sel: null, op: null, done: same && d.done, win: same && d.win, gaveUp: same && d.gaveUp, daily, day: today(), best: same ? d.best : null };
  sub = 'target'; draw();
}
function targetSave() {
  if (!Z.daily && Z.done) { S().zfree = null; save({ touch: false }); return; }
  const st = { date: Z.day, target: Z.target, done: Z.done, win: Z.win, gaveUp: Z.gaveUp, best: Z.best, nums: Z.nums.map(x => ({ v: x.v, used: x.used })), hist: Z.hist.map(h => ({ txt: h.txt, nums: h.nums.map(x => ({ v: x.v, used: x.used })) })) };
  if (Z.daily) S().daily.target = st; else S().zfree = { ...st, sol: Z.sol };
  save({ touch: false });
}
function closest() { let b = null; Z.nums.forEach(n => { if (!n.used && (b == null || Math.abs(n.v - Z.target) < Math.abs(b - Z.target))) b = n.v; }); return b; }
function targetTap(i) {
  if (Z.done) return;
  const n = Z.nums[i]; if (!n || n.used) return;
  if (Z.sel == null || Z.op == null) { Z.sel = Z.sel === i ? null : i; drawZ(); return; }
  if (i === Z.sel) { Z.sel = null; Z.op = null; drawZ(); return; }
  const a = Z.nums[Z.sel].v, b = n.v, o = Z.op;
  let v = o === '+' ? a + b : o === '−' ? a - b : o === '×' ? a * b : a / b;
  if (o === '−' && v <= 0) { toast('Nur positive Ergebnisse'); return; }
  if (o === '÷' && !Number.isInteger(v)) { toast('Geht nicht glatt auf'); return; }
  Z.hist.push({ nums: Z.nums.map(x => ({ ...x })), txt: `${fmt(a)} ${o} ${fmt(b)} = ${fmt(v)}` });
  Z.nums[Z.sel] = { v: 0, used: true }; Z.nums[i] = { v, used: false, fresh: true };
  Z.sel = i; Z.op = null;
  const c = closest(); if (Z.best == null || Math.abs(c - Z.target) < Math.abs(Z.best - Z.target)) Z.best = c;
  if (v === Z.target) {
    Z.done = true; Z.win = true; Z.sel = null; Z.xp0 = xpOf('games');
    Z.gain = 40 + (Z.daily ? 20 + Math.min(7, dayStreak()) * 5 : 0);
    if (Z.daily) markDay('target', Z.day);
    addXp('games', Z.gain); targetSave(); draw(); return;
  }
  targetSave(); drawZ();
}
function drawZ() {
  const box = viewEl?.querySelector('[data-zbox]');
  if (box) box.outerHTML = zBoxHtml(); else draw();
}
const zBoxHtml = () => `<div data-zbox><div class="zz-nums">${Z.nums.map((n, i) => `<button type="button" class="zz-n ${n.used ? 'used' : ''} ${Z.sel === i ? 'sel' : ''} ${n.fresh ? 'fresh' : ''}" data-zn="${i}" ${n.used ? 'disabled aria-hidden="true"' : ''}>${n.used ? '' : fmt(n.v)}</button>`).join('')}</div>
    <div class="zz-ops">${['+', '−', '×', '÷'].map(o => `<button type="button" class="zz-op ${Z.op === o ? 'on' : ''}" data-zop="${o}" ${Z.sel == null || Z.done ? 'disabled' : ''}>${o}</button>`).join('')}</div>
    <div class="zz-hist small muted">${Z.hist.map(h => `<span>${esc(h.txt)}</span>`).join('') || 'Tippe eine Zahl, dann ein Rechenzeichen, dann die zweite Zahl.'}</div></div>`;
function targetHtml() {
  const end = Z.done ? `<div class="card wj-end"><b class="${Z.win ? 'up' : 'down'}">${Z.win ? 'Zielzahl erreicht!' : 'Aufgelöst'}</b>
      ${Z.win ? '' : `<p class="small" style="margin:4px 0 0">Dein bestes Ergebnis: <b>${Z.best != null ? fmt(Z.best) : '–'}</b>${Z.best != null ? ` (${fmt(Math.abs(Z.best - Z.target))} daneben)` : ''}</p>`}
      <p class="small muted" style="margin:6px 0 8px">Ein möglicher Weg: ${Z.sol.map(esc).join(' · ')}</p>
      ${Z.gain != null ? levelGain('games', Z.gain, Z.xp0 ?? xpOf('games')) : ''}
      <div class="row" style="gap:8px;justify-content:center;margin-top:10px"><button class="btn" data-zfree>${icon('shuffle', 16)} Neues Rätsel</button><button class="btn plain" data-ghome>Zu den Spielen</button></div></div>` : '';
  return `<div class="gm-sub"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>Zielzahl</h1>
      <p class="sub">${Z.daily ? 'Rätsel des Tages' : 'Freies Spiel'} · nicht jede Zahl muss benutzt werden</p></div></div>
    <div class="zz-target"><span class="small muted">Ziel</span><b>${fmt(Z.target)}</b>${Z.best != null && !Z.win ? `<span class="small muted">beste: ${fmt(Z.best)}</span>` : ''}</div>
    ${end || `${zBoxHtml()}<div class="row" style="gap:8px;justify-content:center;margin-top:12px"><button class="btn ghost sm" data-zundo>${icon('left', 15)} Zurück</button><button class="btn ghost sm" data-zreset>${icon('refresh', 15)} Neu anfangen</button><button class="btn plain sm" data-zgive>Auflösen</button></div>`}</div>`;
}

// ---------- Paare: Flaggen-Memory ----------
let P = null; // { mode, n, cards:[{c,f}], open:[i], ok:Set, moves, t0, done, o }
const PAIRS_N = [6, 8, 10];
const pairsKey = p => `pairs:${p.mode}:${p.o.region}:${p.o.level}`;
function pairsStart(mode) {
  const o = opt(), n = PAIRS_N[(o.level || 1) - 1] || 8;
  R = Math.random;
  // fast gleiche Flaggen (z. B. Indonesien und Monaco) nie zusammen auslegen
  const pool = shuffle(STATES.filter(f => inRegion(f, o.region))).filter((f, i, a) => !a.slice(0, i).some(x => x[0] === TWIN[f[0]]));
  if (pool.length < n) { toast('Zu wenige Länder in dieser Auswahl'); return; }
  const codes = pool.slice(0, n).map(f => f[0]);
  codes.forEach(c => { const i = new Image(); i.src = srcOf(c); });
  clearTimeout(pT);
  P = { mode, n, cards: shuffle(codes.flatMap(c => [{ c, f: 'f' }, { c, f: mode === 'name' ? 'n' : 'f' }])), open: [], ok: new Set(), moves: 0, t0: 0, done: false, o: { ...o } };
  pushSub(); sub = 'pairs'; draw(); window.scrollTo(0, 0);
}
function pairsClose() {
  clearTimeout(pT); pT = null; if (!P) return;
  P.open.forEach(j => viewEl?.querySelector(`[data-pc="${j}"]`)?.classList.remove('up'));
  P.open = []; P.busy = false;
}
function pairsTap(i) {
  if (!P || P.done || P.ok.has(i) || P.open.includes(i)) return;
  if (P.busy) pairsClose();
  if (!P.t0) P.t0 = Date.now();
  P.open.push(i); viewEl.querySelector(`[data-pc="${i}"]`)?.classList.add('up');
  if (P.open.length < 2) return;
  P.moves++; const m = viewEl.querySelector('[data-pmoves]'); if (m) m.textContent = P.moves;
  const [a, b] = P.open;
  if (P.cards[a].c === P.cards[b].c) {
    P.ok.add(a); P.ok.add(b); P.open = [];
    [a, b].forEach(j => viewEl.querySelector(`[data-pc="${j}"]`)?.classList.add('ok'));
    const nm = viewEl.querySelector('.pr-last'); if (nm) nm.textContent = nameOf(P.cards[a].c);
    try { navigator.vibrate?.(12); } catch { /* */ }
    if (P.ok.size === P.cards.length) pairsDone();
  } else { P.busy = true; pT = setTimeout(pairsClose, 900); }
}
function pairsDone() {
  P.done = true; P.secs = Math.round((Date.now() - P.t0) / 1000);
  const b = S().best, key = pairsKey(P), old = b[key];
  P.newBest = !old || P.moves < old.v; P.prev = old;
  if (P.newBest) b[key] = { v: P.moves, n: P.n, d: Date.now(), low: true };
  P.xp0 = xpOf('games');
  P.gain = Math.max(10, 15 + P.n * 5 - Math.max(0, P.moves - P.n) * 2) + (P.mode === 'name' ? 10 : 0);
  addXp('games', P.gain); S().played = (S().played || 0) + 1; save({ touch: false });
  setTimeout(() => { if (sub === 'pairs' && P?.done) draw(); }, 650);
}
function pairsHtml() {
  const cols = P.n === 6 ? 3 : 4, t = P.secs || 0;
  const flag = c => `<img class="pr-flag" src="${srcOf(c)}" alt="" draggable="false">`;
  const end = P.done ? `<div class="card wj-end"><b class="up">${P.moves === P.n ? 'Perfekt, kein einziger Fehlgriff!' : P.newBest ? 'Neuer Bestwert!' : 'Geschafft!'}</b>
      <p class="small" style="margin:4px 0 8px">${P.moves} Züge · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} min${!P.newBest && P.prev ? ` · Bestwert ${P.prev.v} Züge` : ''}</p>
      ${levelGain('games', P.gain, P.xp0)}
      <div class="row" style="gap:8px;justify-content:center;margin-top:10px"><button class="btn" data-pagain>${icon('refresh', 16)} Nochmal</button><button class="btn plain" data-ghome>Zu den Spielen</button></div></div>` : '';
  return `<div class="gm-sub"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>Paare</h1>
      <p class="sub">${P.mode === 'name' ? 'Flagge und Ländername' : 'Zwei gleiche Flaggen'} · Züge: <span data-pmoves>${P.moves}</span> · ${REGIONS[P.o.region]}</p></div></div>
    <div class="pr-grid" style="--cols:${cols}">${P.cards.map((x, i) => `<button type="button" class="pr-c ${P.ok.has(i) ? 'up ok' : P.open.includes(i) ? 'up' : ''}" data-pc="${i}" aria-label="Karte ${i + 1}"><span class="pr-in"><span class="pr-b">${icon('logo', 22)}</span><span class="pr-f ${x.f === 'n' ? 'nm' : ''}">${x.f === 'f' ? flag(x.c) : `<b>${esc(nameOf(x.c))}</b>`}</span></span></button>`).join('')}</div>
    ${end || `<p class="small muted pr-last" aria-live="polite">${P.mode === 'name' ? 'Finde zu jeder Flagge den passenden Namen.' : 'Decke zwei Karten auf. Gleiche Flaggen bleiben offen.'}</p>`}</div>`;
}
// Wortjagd teilen: Ergebnis als Farbkästchen, ohne das Wort zu verraten
async function wordShare() {
  if (!W?.done) return;
  const grid = W.guesses.map(g => score(g, W.word).map(r => r === 'g' ? '🟩' : r === 'y' ? '🟨' : '⬜').join('')).join('\n');
  const txt = `Wortjagd ${W.daily ? new Date().toLocaleDateString('de-DE') : '(frei)'} · ${W.win ? W.guesses.length : 'X'}/6${W.hints.length ? ` · ${W.hints.length} Tipp${W.hints.length > 1 ? 's' : ''}` : ''}\n${grid}`;
  try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch (e) { if (e?.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(txt); toast('Ergebnis kopiert'); } catch { toast('Teilen geht hier leider nicht'); }
}

function dailyCard(kind) {
  const d = S().daily[kind], k = today(), done = kind === 'sudoku' ? sudoku.isDone() : d?.date === k && d.done;
  const C = {
    word: () => ['Wortjagd', 'letter', 'green', done ? (d.win ? `Gelöst in ${d.guesses.length} Versuchen` : 'Heute nicht gelöst') : d?.date === k && d.guesses?.length ? `${d.guesses.length} von 6 Versuchen` : 'Finde das Wort des Tages'],
    target: () => ['Zielzahl', 'target', 'amber', done ? (d.win ? 'Zielzahl erreicht' : 'Aufgelöst') : 'Rechne dich zur Zielzahl'],
    think: () => ['Denk-Test', 'puzzle', 'violet', done ? `Denk-Score ${d.score} · ${d.s}/${d.n} richtig` : thinkToday()?.prog ? `Weiter bei Aufgabe ${Math.min(10, d.prog.i + 1)} von 10` : '10 Aufgaben, jeden Tag neu'],
    sudoku: () => ['Sudoku', 'sudoku', 'blue', sudoku.dayInfo()],
  }[kind]();
  return `<button type="button" class="gm-day ${done ? 'done' : ''}" data-gday="${kind}">${badge(C[1], C[2])}<div class="grow"><b>${C[0]}</b><span class="small muted">${esc(C[3])}</span></div>${done ? `<span class="gm-ok">${icon('check', 16)}</span>` : `<span class="gm-go">${icon('right', 16)}</span>`}</button>`;
}
// Diese Woche: ein Ring je Tag, gefüllt nach gelösten Tagesrätseln
function weekHtml() {
  const d = S().days, mo = startOfWeek(new Date()), k0 = today();
  return `<div class="gm-week card">${DOW.map((l, i) => { const k = dkey(addDays(mo, i)), n = Math.min(4, Object.keys(d[k] || {}).length);
    return `<div class="${k === k0 ? 'now' : k > k0 ? 'fut' : ''}" aria-label="${l}: ${n} von 4 Tagesrätseln"><i style="--p:${n * 25}%">${n === 4 ? icon('check', 14) : n || ''}</i><span>${l}</span></div>`; }).join('')}</div>`;
}
// ---------- Übersicht ----------
function homeHtml() {
  const st = dayStreak(), open = dailyOpen(), qd = state.quiz?.daily?.date === today();
  const tile = (k, href) => { const g = GAMES[k], low = k === 'pairs', vals = Object.entries(S().best).filter(([x]) => x.startsWith(k + ':')).map(([, v]) => v.v);
    const b = vals.length ? (low ? Math.min(...vals) : Math.max(...vals)) : 0, mc = (k === 'cap' || k === 'shape') ? missOf(k).length : 0;
    return `<button type="button" class="fq-mode" ${href ? `data-ghref="${href}"` : `data-gopen="${k}"`}>${badge(g.ico, g.tone)}<b>${g.t}</b><span class="small muted">${g.d}</span>${b ? `<span class="fq-best small">Bestwert ${b}${low ? ' Züge' : k === 'mem' ? ' Runden' : ''}</span>` : mc ? `<span class="fq-best small">${mc} zum Üben</span>` : ''}</button>`; };
  const own = (attr, ic, tone, t, d, extra) => `<button type="button" class="fq-mode" ${attr}>${badge(ic, tone)}<b>${t}</b><span class="small muted">${d}</span>${extra ? `<span class="fq-best small">${extra}</span>` : ''}</button>`;
  const played = S().played || 0;
  return `<div class="page-head"><div><h1>Spiele</h1><p class="sub">${open ? `${open} Tagesrätsel offen` : 'Alle Tagesrätsel gelöst'}${st ? ` · ${icon('flame', 13)} ${st} ${st === 1 ? 'Tag' : 'Tage'} in Folge` : ''}${played ? ` · ${fmt(played)} Spiele` : ''}</p></div></div>
    ${levelCard('games')}
    <div class="group-label">Heute</div>
    ${weekHtml()}
    <div class="gm-days">${dailyCard('word')}${dailyCard('sudoku')}${dailyCard('target')}${dailyCard('think')}
      <a class="gm-day ${qd ? 'done' : ''}" href="#/quiz">${badge('quiz', 'orange')}<div class="grow"><b>Tagesquiz</b><span class="small muted">${qd ? 'Heute erledigt' : '5 Fragen Allgemeinwissen'}</span></div>${qd ? `<span class="gm-ok">${icon('check', 16)}</span>` : `<span class="gm-go">${icon('right', 16)}</span>`}</a></div>
    <div class="group-label">Knobeln</div>
    <div class="fq-modes four" style="margin-top:0">${own('data-gsud', 'sudoku', 'blue', 'Sudoku', '3 Stufen, mit Notizen', [1, 2, 3].some(sudoku.freeOpen) ? 'Weiterspielen' : '')}${own('data-gmerge', 'tiles', 'orange', '2048', 'Zahlen zusammenschieben', merge.info())}
      ${own('data-wfree', 'letter', 'green', 'Wortjagd frei', 'Beliebig viele Wörter', S().wfree?.guesses?.length ? 'Weiterspielen' : '')}${own('data-zfree', 'target', 'amber', 'Zielzahl frei', 'Neues Rätsel', S().zfree?.hist?.length ? 'Weiterspielen' : '')}</div>
    <div class="group-label">Kopf trainieren</div>
    <div class="fq-modes four" style="margin-top:0">${tile('math')}${tile('think')}${tile('mem')}${tile('pairs')}</div>
    <div class="group-label">Wissen</div>
    <div class="fq-modes four" style="margin-top:0">${tile('cap')}${tile('shape')}
      <button type="button" class="fq-mode" data-ghref="#/flags">${badge('globe', 'blue')}<b>Flaggen</b><span class="small muted">6 Spielmodi</span></button>
      <button type="button" class="fq-mode" data-ghref="#/quiz">${badge('quiz', 'orange')}<b>Allgemeinwissen</b><span class="small muted">Quiz & Schätzfragen</span></button></div>
    <p class="small muted" style="margin:14px 2px 0">Jedes Spiel bringt XP für dein Spiele-Level. Tagesrätsel geben Extra-XP, mehr noch mit Serie. Länderumrisse: Natural Earth (gemeinfrei).</p>`;
}
function setupHtml() {
  const g = GAMES[cur], o = opt();
  const best = m => {
    if (GAMES[cur].modes[m].learn) { const c = missOf(cur).length; return c ? `${c} offen` : ''; }
    const b = S().best[cur === 'pairs' ? pairsKey({ mode: m, o }) : bestKey({ game: cur, mode: m, o })];
    return b ? `Bestwert ${b.v}${cur === 'pairs' ? ' Züge' : cur === 'mem' ? ' Runden' : GAMES[cur].modes[m].n ? `/${b.n}` : ''}` : '';
  };
  return `<div class="gm-sub"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>${g.t}</h1></div></div>
    ${g.region ? `<div class="md-chips fq-regions">${Object.entries(REGIONS).map(([k, l]) => `<button type="button" class="chip ${o.region === k ? 'on' : ''}" data-greg="${k}">${l}</button>`).join('')}</div>` : ''}
    ${g.levels ? `<div class="seg" style="margin:4px 0 6px">${g.levels.map((l, i) => `<button data-glvl="${i + 1}" class="${o.level === i + 1 ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
    <div class="fq-modes">${Object.entries(g.modes).map(([k, m]) => { const dd = m.daily && thinkToday()?.done;
      return `<button type="button" class="fq-mode ${dd ? 'dis' : ''}" data-gmode="${k}">${badge(m.daily ? 'calendar' : m.time ? 'clock' : m.lives ? 'heart' : g.ico, m.daily ? 'violet' : m.time ? 'pink' : m.lives ? 'green' : g.tone)}<b>${m.t}</b><span class="small muted">${m.d}</span>${dd ? `<span class="fq-best small">Heute: ${S().daily.think.score}</span>` : best(k) ? `<span class="fq-best small">${best(k)}</span>` : ''}</button>`; }).join('')}</div>
    ${cur === 'think' ? '<p class="small muted" style="margin:12px 2px 0">Zahlen- und Buchstabenreihen, Regeln erkennen und „Was passt nicht?“, wie in IQ-Tests. Der Denk-Score ist ein Spielwert, kein echter IQ.</p>' : ''}
    ${cur === 'math' ? '<p class="small muted" style="margin:12px 2px 0">Tippe die Lösung über das Zahlenfeld. Richtig wird sofort erkannt.</p>' : ''}
    ${cur === 'mem' ? '<p class="small muted" style="margin:12px 2px 0">Die Ziffern verschwinden nach kurzer Zeit. Jede richtige Runde bringt eine Ziffer mehr. Die meisten Menschen schaffen vorwärts 7 und rückwärts 5 Ziffern.</p>' : ''}
    ${cur === 'pairs' ? '<p class="small muted" style="margin:12px 2px 0">Weniger Züge sind besser. Ein Zug sind zwei aufgedeckte Karten.</p>' : ''}
    ${(cur === 'cap' || cur === 'shape') ? '<p class="small muted" style="margin:12px 2px 0">Falsche Antworten merkt sich die App. Unter „Fehler üben“ kommen genau diese Länder wieder, bis du sie kannst.</p>' : ''}</div>`;
}

export function render(el) {
  viewEl = el; S();
  // per Zurück auf der Übersicht gelandet: laufendes Spiel beenden
  if (sub !== 'home' && !inSub()) { stopTimers(); sub = 'home'; }
  else if (sub === 'home' && inSub()) { location.replace('#/games'); return; }
  if (sub === 'play' && !G) sub = 'home';
  if (sub === 'word' && !W) sub = 'home';
  if (sub === 'target' && !Z) sub = 'home';
  if (sub === 'pairs' && !P) sub = 'home';
  if (sub === 'sudoku' && !sudoku.ready()) sub = 'home';
  document.documentElement.classList.toggle('fq-playing', sub === 'play' || sub === 'word' || sub === 'target' || sub === 'pairs' || sub in EXT);
  try {
    el.innerHTML = sub === 'play' ? playHtml() : sub === 'done' ? doneHtml() : sub === 'setup' ? setupHtml() : sub === 'word' ? wordHtml() : sub === 'target' ? targetHtml() : sub === 'pairs' ? pairsHtml() : sub === 'sudsetup' ? sudoku.setupHtml() : EXT[sub] ? EXT[sub].html() : homeHtml();
    EXT[sub]?.after(el);
  } catch (e) {
    // Notfall: nie eine leere Seite zeigen, beschädigten Spielstand von heute verwerfen
    console.error(e); stopTimers(); G = W = Z = P = null;
    if (sub !== 'home') { sub = 'home'; try { el.innerHTML = homeHtml(); } catch { S().daily = {}; el.innerHTML = homeHtml(); } }
    else { S().daily = {}; el.innerHTML = homeHtml(); }
    save({ touch: false });
  }
  bind(el);
  if (sub === 'play' && G?.q?.type === 'text') el.querySelector('#gm-in')?.focus({ preventScroll: true });
}

function typeNum(k) {
  if (!G || G.answered || G.q.type !== 'num') return;
  const inp = viewEl?.querySelector('[data-ginp]');
  if (k === 'del') G.typed = G.typed.slice(0, -1);
  else if (k === 'ok') { if (G.typed) answer(G.typed === G.q.ans, G.typed); return; }
  else if (G.typed.length < Math.max(7, G.q.ans.length)) { G.typed += k; if (G.q.mem) memHide(); }
  if (inp) inp.textContent = G.typed || '?';
  if (G.typed === G.q.ans) answer(true, G.typed);
  else if (G.q.mem && G.typed.length >= G.q.ans.length) answer(false, G.typed);
  else if (G.typed.length >= G.q.ans.length + 1) { /* zu lang: mit OK prüfen */ }
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  Object.values(EXT).forEach(x => x.bind(el));
  const setOpt = p => { S().opt = { ...opt(), ...p }; save({ touch: false }); draw(); };
  on(el, 'click', '[data-ghome]', () => goHome());
  on(el, 'click', '[data-gsud]', () => { pushSub(); sub = 'sudsetup'; draw(); window.scrollTo(0, 0); });
  on(el, 'click', '[data-sopen]', (e, t) => openExt('sudoku', t.dataset.sopen === 'daily' ? 'daily' : Number(t.dataset.sopen)));
  on(el, 'click', '[data-gmerge]', () => openExt('merge'));
  on(el, 'click', '[data-gopen]', (e, t) => { cur = t.dataset.gopen; pushSub(); sub = 'setup'; draw(); window.scrollTo(0, 0); if (cur === 'shape') loadShapes().catch(() => {}); });
  on(el, 'click', '[data-ghref]', (e, t) => { location.hash = t.dataset.ghref; });
  on(el, 'click', '[data-greg]', (e, t) => setOpt({ region: t.dataset.greg }));
  on(el, 'click', '[data-glvl]', (e, t) => setOpt({ level: Number(t.dataset.glvl) }));
  on(el, 'click', '[data-gmode]', (e, t) => { start(cur, t.dataset.gmode); window.scrollTo(0, 0); });
  on(el, 'click', '[data-gday]', (e, t) => { const k = t.dataset.gday; window.scrollTo(0, 0); if (k === 'word') wordStart(true); else if (k === 'sudoku') openExt('sudoku', 'daily'); else if (k === 'target') targetStart(true); else { cur = 'think'; if (thinkToday()?.done) { pushSub(); sub = 'setup'; draw(); } else start('think', 'daily'); } });
  on(el, 'click', '[data-ga]', (e, t) => { if (G && !G.answered) answer(t.dataset.ga === G.q.ans, t.dataset.ga, t.textContent.trim()); });
  on(el, 'click', '[data-gk]', (e, t) => typeNum(t.dataset.gk));
  on(el, 'click', '[data-gskip]', () => { if (!G || G.answered) return; answer(false, G.typed || el.querySelector('#gm-in')?.value.trim() || ''); });
  on(el, 'click', '[data-ghint]', () => { if (!G || G.answered) return; const n = G.q.sol, fb = el.querySelector('.fq-fb'); if (fb) fb.innerHTML = `Tipp: beginnt mit <b>${esc(n[0])}</b>, ${n.replace(/[^A-Za-zÄÖÜäöüßéèáíóúãõâêôç]/g, '').length} Buchstaben`; });
  on(el, 'click', '[data-gquit]', () => { if (G && G.total && sub === 'play' && !G.M.daily) finish(); else { if (G?.M.daily && G.total) toast('Dein Stand ist gespeichert');  stopTimers(); sub = cur ? 'setup' : 'home'; draw(); } });
  on(el, 'click', '[data-gagain]', () => start(G.game, G.mode));
  on(el, 'click', '[data-glearn]', () => { const g = G.game; start(g, 'learn'); window.scrollTo(0, 0); });
  on(el, 'click', '[data-pc]', (e, t) => pairsTap(Number(t.dataset.pc)));
  on(el, 'click', '[data-pagain]', () => pairsStart(P.mode));
  on(el, 'click', '[data-wshare]', () => wordShare());
  el.addEventListener('click', e => { if (sub === 'play' && G?.answered && G.go && !e.target.closest('[data-gquit]') && Date.now() - (G.at || 0) > 250) G.go(); });
  el.addEventListener('submit', e => {
    if (!e.target.matches('[data-gtype]')) return;
    e.preventDefault(); if (!G || G.answered) return;
    const inp = el.querySelector('#gm-in'), v = inp?.value || ''; if (!v.trim()) return;
    const ok = G.q.check(v); inp.classList.add(ok ? 'right' : 'wrong'); inp.readOnly = true; answer(ok, v.trim());
  });
  // Wortjagd
  on(el, 'click', '[data-wk]', (e, t) => wordKey(t.dataset.wk));
  on(el, 'click', '[data-whint]', () => wordHint());
  on(el, 'click', '[data-wfree]', () => { wordStart(false); window.scrollTo(0, 0); });
  // Zielzahl
  on(el, 'click', '[data-zn]', (e, t) => targetTap(Number(t.dataset.zn)));
  on(el, 'click', '[data-zop]', (e, t) => { if (Z.sel == null) return; Z.op = Z.op === t.dataset.zop ? null : t.dataset.zop; drawZ(); });
  on(el, 'click', '[data-zundo]', () => { const h = Z.hist.pop(); if (!h) return; Z.nums = h.nums; Z.sel = null; Z.op = null; targetSave(); drawZ(); });
  on(el, 'click', '[data-zreset]', () => { if (!Z.hist.length) return; Z.nums = Z.hist[0].nums; Z.hist = []; Z.sel = null; Z.op = null; targetSave(); drawZ(); });
  on(el, 'click', '[data-zgive]', () => { Z.done = true; Z.gaveUp = true; Z.xp0 = xpOf('games'); Z.gain = Z.best != null && Math.abs(Z.best - Z.target) <= 10 ? 15 : 5; addXp('games', Z.gain); if (Z.daily) markDay('target', Z.day); targetSave(); draw(); });
  on(el, 'click', '[data-zfree]', () => { targetStart(false); window.scrollTo(0, 0); });
}

// Tastatur: Zahlen beim Rechnen, Buchstaben bei Wortjagd, 1–4 bei Antworten
addEventListener('keydown', e => {
  if (!viewEl?.isConnected || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.target.closest?.('input, textarea')) return;
  if (document.querySelector('.sheet-backdrop')) return;
  if (EXT[sub]) { EXT[sub].key(e); return; }
  if (sub === 'word' && W && !W.done) {
    const k = e.key.toUpperCase();
    if (e.key === 'Enter') { e.preventDefault(); wordKey('enter'); } else if (e.key === 'Backspace') wordKey('del'); else if (/^[A-ZÄÖÜ]$/.test(k)) wordKey(k);
    return;
  }
  if (sub !== 'play' || !G?.q) return;
  if (G.answered) { if ((e.key === 'Enter' || e.key === ' ') && G.go) { e.preventDefault(); G.go(); } return; }
  if (G.q.type === 'num') { if (/^\d$/.test(e.key)) typeNum(e.key); else if (e.key === 'Backspace') typeNum('del'); else if (e.key === 'Enter') typeNum('ok'); return; }
  const n = Number(e.key); if (n >= 1 && n <= 4) viewEl.querySelectorAll('[data-ga]')[n - 1]?.click();
});
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/games')) { stopTimers(); clearTimeout(pT); if (sub === 'play') sub = 'setup'; document.documentElement.classList.remove('fq-playing'); } });
export const _test = { genThink, genMath, makeTarget, score, wordOfDay, genMem };
