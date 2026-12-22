// 2048: gleiche Zahlen zusammenschieben. Der Stand bleibt gespeichert, bis das Spiel vorbei ist.
import { state, save } from '../store.js';
import { on } from '../util.js';
import { ask } from '../ui.js';
import { icon } from '../icons.js';
import { addXp, levelGain, xpOf } from '../services/quizlevel.js';
import { slide, spawn, stuck, SIZE } from '../services/merge.js';

const UNDOS = 3;
const XP = { 128: 5, 256: 10, 512: 20, 1024: 40, 2048: 80, 4096: 120, 8192: 160 };
const fmt = n => Number(n).toLocaleString('de-DE');
const M = () => state.games.merge;
const best = () => state.games.best.merge?.v || 0;
let viewEl = null, prev = null, nextId = 1, busyT = null;

function fresh() {
  const tiles = []; nextId = 1;
  for (let i = 0; i < 2; i++) tiles.push(spawn(tiles, nextId++));
  state.games.merge = { tiles, score: 0, undos: UNDOS, top: 0, xp: 0, over: false, won: false };
  prev = null; save({ touch: false });
}
export function open() {
  const m = M();
  if (!Array.isArray(m?.tiles) || !m.tiles.length || m.over) fresh();
  else { nextId = Math.max(...m.tiles.map(t => t.id)) + 1; prev = null; }
}
export const info = () => { const m = state.games.merge; return m && !m.over && m.score ? `Weiter · ${fmt(m.score)} Punkte` : best() ? `Bestwert ${fmt(best())}` : ''; };
export function leave() { clearTimeout(busyT); busyT = null; }

const pos = p => `--x:${p % SIZE};--y:${Math.floor(p / SIZE)}`;
const cls = v => `v${Math.min(v, 4096)}${v > 999 ? ' l4' : v > 99 ? ' l3' : ''}`;
const tileHtml = (t, extra = '') => `<div class="mg-t ${cls(t.v)} ${extra}" data-mid="${t.id}" style="${pos(t.p)}"><span>${t.v}</span></div>`;

function move(dir) {
  const m = M(); if (!m || m.over || !viewEl?.isConnected) return;
  const r = slide(m.tiles, dir); if (!r.moved) return;
  settle();
  prev = { tiles: m.tiles, score: m.score };
  const neu = spawn(r.tiles, nextId++);
  m.tiles = r.tiles.map(({ id, v, p }) => ({ id, v, p })); if (neu) m.tiles.push(neu);
  m.score += r.gain;
  if (m.score > best()) state.games.best.merge = { v: m.score, d: Date.now() };
  const top = Math.max(...m.tiles.map(t => t.v));
  // XP je Spiel nur einmal pro erreichter Kachel (auch nach „Zurück“)
  if (top > m.top) { m.top = top; if (XP[top]) { m.xp += XP[top]; addXp('games', XP[top]); } }
  const firstWin = top >= 2048 && !m.won; if (firstWin) m.won = true;
  if (stuck(m.tiles)) { m.over = true; state.games.played = (state.games.played || 0) + 1; }
  save({ touch: false });

  const box = viewEl.querySelector('[data-mg]'); if (!box) return;
  const el = id => box.querySelector(`[data-mid="${id}"]`);
  for (const t of [...r.tiles, ...r.gone]) el(t.id)?.style.setProperty('--x', t.p % SIZE), el(t.id)?.style.setProperty('--y', Math.floor(t.p / SIZE));
  r.gone.forEach(t => el(t.id)?.classList.add('gone'));
  r.tiles.filter(t => t.merged).forEach(t => { const e = el(t.id); if (!e) return; e.className = `mg-t ${cls(t.v)} pop`; e.firstChild.textContent = t.v; });
  if (neu) box.insertAdjacentHTML('beforeend', tileHtml(neu, 'new'));
  numbers();
  if (r.gain) try { navigator.vibrate?.(8); } catch { /* */ }
  busyT = setTimeout(() => { settle(); if (m.over || firstWin) redraw(); }, m.over ? 700 : 160);
}
// Verschmolzene Kacheln entfernen und Animationen zurücksetzen (auch bei sehr schnellem Wischen)
function settle() {
  clearTimeout(busyT); busyT = null;
  viewEl?.querySelectorAll('.mg-t').forEach(e => { if (e.classList.contains('gone')) e.remove(); else e.classList.remove('pop', 'new'); });
}
function numbers() {
  const m = M(), set = (q, v) => { const e = viewEl.querySelector(q); if (e) e.textContent = v; };
  set('[data-mscore]', fmt(m.score)); set('[data-mbest]', fmt(best())); set('[data-mun]', m.undos);
  const u = viewEl.querySelector('[data-mundo]'); if (u) u.disabled = !prev || !m.undos;
}
const redraw = () => { if (viewEl?.isConnected && viewEl.querySelector('[data-mg]')) { viewEl.innerHTML = html(); } };

export function html() {
  const m = M(), top = Math.max(...m.tiles.map(t => t.v));
  const end = m.over ? `<div class="card wj-end"><b>${m.score >= best() ? 'Neuer Bestwert!' : 'Kein Zug mehr möglich'}</b>
      <p class="small" style="margin:4px 0 8px">${fmt(m.score)} Punkte · größte Kachel ${fmt(top)}</p>
      ${m.xp ? levelGain('games', m.xp, Math.max(0, xpOf('games') - m.xp)) : ''}
      <div class="row" style="gap:8px;justify-content:center;margin-top:10px;flex-wrap:wrap"><button class="btn" data-mnew>${icon('refresh', 16)} Nochmal</button><button class="btn plain" data-ghome>Zu den Spielen</button></div></div>` : '';
  return `<div class="gm-sub mg"><div class="page-head"><div><button class="btn plain sm fq-back" data-ghome>${icon('left', 16)} Spiele</button><h1>2048</h1></div>
      <div class="mg-scores"><div><span>Punkte</span><b data-mscore>${fmt(m.score)}</b></div><div><span>Bestwert</span><b data-mbest>${fmt(best())}</b></div></div></div>
    <div class="mg-board ${m.over ? 'over' : ''}" data-mg data-swipe role="application" aria-label="Spielfeld, 4 mal 4 Felder">${'<i></i>'.repeat(16)}${m.tiles.map(t => tileHtml(t)).join('')}</div>
    ${end || `<div class="row" style="gap:8px;justify-content:center;margin-top:14px"><button class="btn ghost sm" data-mundo ${!prev || !m.undos ? 'disabled' : ''}>${icon('left', 15)} <span>Zurück (<span data-mun>${m.undos}</span>)</span></button><button class="btn ghost sm" data-mnew>${icon('refresh', 15)} Neues Spiel</button></div>
    <p class="small muted" style="text-align:center;margin:12px 0 0">${m.won ? '2048 geschafft! Wie weit kommst du noch?' : 'Wische in eine Richtung. Gleiche Zahlen verschmelzen, bis du 2048 erreichst.'}</p>`}</div>`;
}
export function after(el) { viewEl = el; }
export function bind(el) {
  viewEl = el;
  on(el, 'click', '[data-mnew]', async () => { const m = M(); if (!m.over && m.score > 200 && !await ask('Dein aktueller Stand geht dabei verloren.', { ok: 'Neu starten', title: 'Neues Spiel?' })) return; leave(); fresh(); redraw(); });
  on(el, 'click', '[data-mundo]', () => { const m = M(); if (!prev || !m.undos) return; leave(); m.tiles = prev.tiles; m.score = prev.score; m.undos--; prev = null; save({ touch: false }); redraw(); });
  el.addEventListener('pointerdown', e => { if (e.isPrimary && e.target.closest('[data-mg]')) { sx = e.clientX; sy = e.clientY; } });
}
// Schon während des Wischens auslösen, das fühlt sich direkter an
let sx = null, sy = 0;
addEventListener('pointermove', e => {
  if (sx == null || !e.isPrimary) return;
  const dx = e.clientX - sx, dy = e.clientY - sy, ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) < 24) return;
  sx = null; move(ax > ay ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
}, { passive: true });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { sx = null; });
export function key(e) {
  const d = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
  if (d) { e.preventDefault(); move(d); }
}
