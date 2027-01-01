// Sudoku: täglich ein Rätsel für alle Geräte gleich, dazu freie Rätsel in drei Stufen
import { state, save } from '../store.js';
import { on, today, parseKey } from '../util.js';
import { toast, ask } from '../ui.js';
import { icon, badge } from '../icons.js';
import { addXp, levelGain, xpOf } from '../services/quizlevel.js';
import { generate, hint, LEVELS, PEERS, rowOf, colOf, boxOf } from '../services/sudoku.js';

let ctx = null; // { rngOf, hashStr, markDay, dayStreak } aus games.js
export const setup = c => { ctx = c; };
const box = () => (state.games.sudoku ||= {});
let D = null, viewEl = null, sel = -1, pen = false, hist = [], tick = null, tipTxt = '';

const DAY_LEVEL = [3, 1, 1, 2, 2, 2, 3]; // So–Sa: Wochenanfang leicht, Wochenende schwer
export const dailyLevel = (k = today()) => DAY_LEVEL[parseKey(k).getDay()];
const arr = s => [...s].map(Number);
const make = (level, rnd, extra) => { const p = generate(level, rnd); return { ...extra, level, puz: p.puz.join(''), sol: p.sol.join(''), val: p.puz.join(''), notes: Array(81).fill(0), secs: 0, err: 0, tips: 0 }; };
const valid = d => d && d.puz?.length === 81 && d.val?.length === 81 && Array.isArray(d.notes);
const showErr = () => state.games.opt?.sdErr !== false;
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export const isDone = () => { const d = box().daily; return d?.date === today() && !!d.done; };
export function dayInfo() {
  const d = box().daily, l = LEVELS[dailyLevel() - 1];
  if (d?.date !== today()) return `${l}, jeden Tag ein neues Rätsel`;
  return d.done ? `Gelöst in ${clock(d.secs)} min` : `${l} · noch ${left(d)} Felder`;
}
const left = d => [...d.val].filter(c => c === '0').length;
export const freeOpen = level => { const d = box()['f' + level]; return valid(d) && !d.done ? d : null; };
export const freeInfo = level => { const d = freeOpen(level), b = state.games.best[`sudoku:${level}`]; return d ? `Weiter · noch ${left(d)} Felder` : b ? `Bestzeit ${clock(b.v)}` : ''; };

// mode: 'daily' oder Stufe 1–3
export function open(mode) {
  const b = box();
  if (mode === 'daily') {
    if (!valid(b.daily) || b.daily.date !== today()) b.daily = make(dailyLevel(), ctx.rngOf(ctx.hashStr('sudoku' + today())), { date: today() });
    D = b.daily;
  } else D = freeOpen(mode) || (b['f' + mode] = make(mode, Math.random, {}));
  sel = -1; pen = false; hist = []; tipTxt = ''; save({ touch: false });
  startClock();
}
function startClock() {
  clearInterval(tick);
  if (D.done) return;
  tick = setInterval(() => {
    if (!viewEl?.isConnected || !viewEl.querySelector('[data-sd]')) { leave(); return; }
    if (document.hidden || D.done) return;
    D.secs++; const t = viewEl.querySelector('[data-sdt]'); if (t) t.textContent = clock(D.secs);
    if (D.secs % 15 === 0) save({ touch: false });
  }, 1000);
}
export function leave() { if (tick) save({ touch: false }); clearInterval(tick); tick = null; }
export const ready = () => !!D;

const noteHtml = m => `<span class="sd-n">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<i>${m & (1 << (n - 1)) ? n : ''}</i>`).join('')}</span>`;
// Nur Klassen und Inhalte ändern, das Gitter selbst bleibt stehen (flüssig)
function paint() {
  const cells = viewEl?.querySelectorAll('[data-sc]'); if (!cells?.length) return;
  const sv = sel >= 0 ? D.val[sel] : '0', cnt = Array(10).fill(0);
  cells.forEach((el, i) => {
    const v = D.val[i], given = D.puz[i] !== '0', bad = v !== '0' && v !== D.sol[i];
    if (v !== '0' && (!bad || !showErr())) cnt[v]++;
    const c = ['sd-c']; // Reihenfolge: Grundzustand, Hervorhebung, Auswahl
    if (given) c.push('giv');
    if (sel >= 0 && i !== sel && (rowOf(i) === rowOf(sel) || colOf(i) === colOf(sel) || boxOf(i) === boxOf(sel))) c.push('peer');
    if (sv !== '0' && v === sv) c.push('same');
    if (i === sel) c.push('sel');
    if (bad && showErr()) c.push('bad');
    const cn = c.join(' '); if (el.className !== cn) el.className = cn;
    const key = v !== '0' ? v : 'n' + D.notes[i];
    if (el.dataset.k !== key) { el.dataset.k = key; el.innerHTML = v !== '0' ? v : D.notes[i] ? noteHtml(D.notes[i]) : ''; }
    el.setAttribute('aria-label', `Zeile ${rowOf(i) + 1}, Spalte ${colOf(i) + 1}: ${v === '0' ? 'leer' : v}`);
  });
  viewEl.querySelectorAll('[data-sn]').forEach(b => { const n = Number(b.dataset.sn), r = 9 - cnt[n]; b.querySelector('small').textContent = r > 0 ? r : ''; b.classList.toggle('full', r <= 0); });
  const p = viewEl.querySelector('[data-spen]'); if (p) { p.classList.toggle('on', pen); p.setAttribute('aria-pressed', pen); }
  viewEl.querySelector('.sd-pad')?.classList.toggle('pen', pen);
  const t = viewEl.querySelector('.sd-tip'); if (t) t.textContent = tipTxt;
  const e = viewEl.querySelector('[data-sderr]'); if (e) e.textContent = showErr() && D.err ? ` · ${D.err} Fehler` : '';
}
const setAt = (s, i, v) => s.slice(0, i) + v + s.slice(i + 1);
const remember = () => { hist.push({ val: D.val, notes: D.notes.slice() }); if (hist.length > 200) hist.shift(); };

function put(n) {
  if (D.done) return;
  if (sel < 0) { tipTxt = 'Tippe zuerst ein leeres Feld an.'; paint(); return; }
  if (D.puz[sel] !== '0' || D.val[sel] === D.sol[sel] && showErr()) return;
  tipTxt = '';
  if (pen) {
    if (D.val[sel] !== '0') return;
    remember(); D.notes[sel] ^= 1 << (n - 1);
  } else {
    remember();
    if (D.val[sel] === String(n)) D.val = setAt(D.val, sel, '0');
    else place(sel, n);
  }
  save({ touch: false }); paint(); check();
}
function place(i, n) {
  D.val = setAt(D.val, i, n);
  if (n !== Number(D.sol[i])) { D.err++; if (showErr()) try { navigator.vibrate?.(30); } catch { /* */ } }
  if (n === Number(D.sol[i]) || !showErr()) { D.notes[i] = 0; for (const j of PEERS[i]) D.notes[j] &= ~(1 << (n - 1)); }
}
function erase() {
  if (D.done || sel < 0 || D.puz[sel] !== '0' || (D.val[sel] === '0' && !D.notes[sel])) return;
  remember(); if (D.val[sel] !== '0') D.val = setAt(D.val, sel, '0'); else D.notes[sel] = 0;
  tipTxt = ''; save({ touch: false }); paint();
}
function undo() { const h = hist.pop(); if (!h || D.done) return; D.val = h.val; D.notes = h.notes; tipTxt = ''; save({ touch: false }); paint(); }
let tipAt = -1; // erster Tipp zeigt das Feld, der zweite trägt die Zahl ein
function tip() {
  if (D.done) return;
  const bad = [...D.val].findIndex((v, i) => v !== '0' && v !== D.sol[i]);
  if (bad >= 0) { sel = bad; tipAt = -1; tipTxt = 'Diese Zahl stimmt noch nicht.'; paint(); return; }
  if (tipAt >= 0 && tipAt === sel && D.val[sel] === '0') { remember(); place(sel, Number(D.sol[sel])); tipAt = -1; tipTxt = ''; save({ touch: false }); paint(); check(); return; }
  const h = hint(arr(D.val), arr(D.sol)); if (!h) return;
  sel = h.i; tipAt = h.i; D.tips++; tipTxt = `${h.why} Nochmal auf Tipp trägt sie ein.`;
  save({ touch: false }); paint();
}
function check() {
  if (D.val.includes('0')) return;
  if (D.val !== D.sol) { if (!showErr()) toast('Noch nicht ganz richtig'); return; }
  leave(); D.done = true;
  const g = state.games, xp0 = xpOf('games');
  let gain = Math.max(10, [30, 50, 80][D.level - 1] - D.tips * 5 - D.err * 2);
  if (D.date) { ctx.markDay('sudoku', D.date); gain += 20 + Math.min(7, ctx.dayStreak()) * 5; }
  // Bestzeit nur ohne Tipps
  const k = `sudoku:${D.level}`, old = g.best[k];
  D.rec = !D.tips && (!old || D.secs < old.v); if (D.rec) g.best[k] = { v: D.secs, d: Date.now(), low: true };
  D.gain = gain; D.xp0 = xp0; addXp('games', gain);
  g.played = (g.played || 0) + 1; save({ touch: false });
  sel = -1; paint(); viewEl.querySelector('[data-sd]')?.classList.add('win');
  setTimeout(() => { if (D?.done && viewEl?.isConnected && viewEl.querySelector('[data-sd]')) { viewEl.innerHTML = html(); paint(); viewEl.querySelector('.wj-end')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 900);
}

export function html() {
  const end = D.done ? `<div class="card wj-end"><b class="up">${D.rec ? 'Neue Bestzeit!' : 'Gelöst!'}</b>
      <p class="small" style="margin:4px 0 8px">${LEVELS[D.level - 1]} · ${clock(D.secs)} min · ${D.err} Fehler${D.tips ? ` · ${D.tips} ${D.tips === 1 ? 'Tipp' : 'Tipps'}` : ''}${D.date ? '<br>Morgen gibt es ein neues Rätsel.' : ''}</p>
      ${D.gain != null ? levelGain('games', D.gain, D.xp0) : ''}
      <div class="row" style="gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap"><button class="btn" data-snew="${D.level}">${icon('shuffle', 16)} Freies Rätsel</button><button class="btn plain" data-ghome>Zu den Spielen</button></div></div>` : '';
  const act = (attr, ic, l) => `<button type="button" ${attr}>${icon(ic, 20)}<span>${l}</span></button>`;
  return `<div class="gm-sub sd"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>Sudoku</h1>
      <p class="sub">${D.date ? 'Rätsel des Tages · ' : ''}${LEVELS[D.level - 1]} · <span data-sdt>${clock(D.secs)}</span><span data-sderr></span></p></div>
      ${D.done || D.date ? '' : `<button class="btn ghost sm" data-snew="${D.level}">${icon('refresh', 15)} Neu</button>`}</div>
    <div class="sd-grid ${D.done ? 'done' : ''}" data-sd>${Array.from({ length: 81 }, (_, i) => `<button type="button" class="sd-c" data-sc="${i}"></button>`).join('')}</div>
    ${end || `<p class="sd-tip small" aria-live="polite"></p>
    <div class="sd-act">${act('data-sundo', 'undo', 'Zurück')}${act('data-sdel', 'eraser', 'Löschen')}${act('data-spen', 'edit', 'Notizen')}${act('data-stip', 'bulb', 'Tipp')}</div>
    <div class="sd-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-sn="${n}" aria-label="${n}">${n}<small></small></button>`).join('')}</div>
    <button type="button" class="btn plain sm gm-skip" data-serr>Fehler sofort zeigen: ${showErr() ? 'an' : 'aus'}</button>`}</div>`;
}
export function setupHtml() {
  return `<div class="gm-sub"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>Sudoku</h1></div></div>
    <div class="fq-modes"><button type="button" class="fq-mode" data-sopen="daily">${badge('calendar', 'violet')}<b>Rätsel des Tages</b><span class="small muted">${dayInfo()}</span></button>
    ${LEVELS.map((l, i) => { const f = freeInfo(i + 1); return `<button type="button" class="fq-mode" data-sopen="${i + 1}">${badge('sudoku', ['green', 'amber', 'red'][i])}<b>${l}</b><span class="small muted">${['Zum Entspannen', 'Mit etwas Nachdenken', 'Für Geübte, mit Notizen'][i]}</span>${f ? `<span class="fq-best small">${f}</span>` : ''}</button>`; }).join('')}</div>
    <p class="small muted" style="margin:12px 2px 0">Jede Zeile, jede Spalte und jeder Block enthält die Zahlen 1 bis 9 genau einmal. Alle Rätsel sind ohne Raten lösbar, und dein Stand bleibt gespeichert.</p></div>`;
}
export function after(el) { viewEl = el; paint(); }
export function bind(el) {
  on(el, 'click', '[data-sc]', (e, t) => { if (D.done) return; const i = Number(t.dataset.sc); sel = sel === i ? -1 : i; tipTxt = ''; tipAt = -1; paint(); });
  on(el, 'click', '[data-sn]', (e, t) => put(Number(t.dataset.sn)));
  on(el, 'click', '[data-sundo]', undo);
  on(el, 'click', '[data-sdel]', erase);
  on(el, 'click', '[data-spen]', () => { pen = !pen; paint(); });
  on(el, 'click', '[data-stip]', tip);
  on(el, 'click', '[data-serr]', (e, t) => { (state.games.opt ||= {}).sdErr = !showErr(); save({ touch: false }); t.textContent = `Fehler sofort zeigen: ${showErr() ? 'an' : 'aus'}`; paint(); });
  on(el, 'click', '[data-snew]', async (e, t) => {
    const l = Number(t.dataset.snew);
    if (!D.done && D.val !== D.puz && !await ask('Dein aktueller Stand geht dabei verloren.', { ok: 'Neues Rätsel', title: 'Neues Sudoku?' })) return;
    if (!D.done) delete box()['f' + l];
    open(l); viewEl.innerHTML = html(); paint(); scrollTo(0, 0);
  });
}
export function key(e) {
  if (/^[1-9]$/.test(e.key)) put(Number(e.key));
  else if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') erase();
  else if (e.key.toLowerCase() === 'n') { pen = !pen; paint(); }
  else {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -9, ArrowDown: 9 }[e.key]; if (!d) return;
    e.preventDefault(); sel = sel < 0 ? 40 : (sel + d + 81) % 81; tipTxt = ''; paint();
  }
}
