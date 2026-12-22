// Fokus-Timer (Pomodoro)
import { state, save } from '../store.js';
import { esc, today, dkey, on } from '../util.js';
import { toast } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { notify } from '../services/reminders.js';
import { logMinutes, fmtMin, weekMinutes } from '../services/study.js';

const MODES = { focus: ['Fokus', 'focusMin'], short: ['Kurze Pause', 'shortMin'], long: ['Lange Pause', 'longMin'] };
const f = () => (state.focus ||= { mode: 'focus', running: false, endAt: null, remaining: null, focusMin: 25, shortMin: 5, longMin: 15, sessions: {}, task: '' });

const total = () => f()[MODES[f().mode][1]] * 60;
export function remaining() {
  const s = f();
  if (s.running) return Math.max(0, Math.round((s.endAt - Date.now()) / 1000));
  return s.remaining ?? total();
}
const mmss = sec => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

// Das iPhone lässt Ton nur zu, wenn er beim Tippen freigeschaltet wurde: deshalb schon beim Start vorbereiten
let ctx = null;
function unlockSound() {
  try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state !== 'running') ctx.resume(); } catch { /* kein Ton */ }
}
function beep() {
  try {
    unlockSound();
    [0, .25, .5].forEach(t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + t + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + t + .2);
      o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .22);
    });
  } catch { /* kein Ton */ }
}

function finish() {
  const s = f(), k = dkey(new Date(s.endAt || Date.now())); // zählt für den Tag, an dem die Runde zu Ende war
  s.running = false; s.endAt = null; s.remaining = null;
  if (s.mode === 'focus') {
    s.sessions[k] = (s.sessions[k] || 0) + 1;
    s.mode = s.sessions[k] % 4 === 0 ? 'long' : 'short';
    const subj = s.subject && state.study?.subjects.find(x => x.id === s.subject);
    if (subj) { logMinutes(subj.id, s.focusMin, k); toast(`Fokus-Runde geschafft · ${subj.name}: ${fmtMin(weekMinutes(subj.id))} diese Woche`); }
    else toast('Fokus-Runde geschafft. Zeit für eine Pause.');
  } else { s.mode = 'focus'; toast('Pause vorbei. Weiter geht’s.'); }
  if (state.settings.notifications && 'Notification' in window && Notification.permission === 'granted') notify('Fokus-Timer', s.mode === 'focus' ? 'Pause vorbei' : 'Fokus-Runde geschafft');
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  beep();
  save();
}

// Weiter zur nächsten Phase, ohne die Runde zu zählen
function skip() {
  const s = f();
  s.running = false; s.endAt = null; s.remaining = null;
  s.mode = s.mode === 'focus' ? 'short' : 'focus';
  save();
}

let ticker = null;
export function startFocusTicker() {
  clearInterval(ticker);
  ticker = setInterval(() => {
    const s = f();
    if (s.running && Date.now() >= s.endAt) { finish(); if (location.hash.startsWith('#/focus')) refresh(); }
    const t = document.getElementById('focus-time');
    if (t) {
      const r = remaining();
      t.textContent = mmss(r);
      const ring = document.getElementById('focus-ring');
      if (ring) ring.style.strokeDashoffset = String(ring.dataset.c * (r / total()));
    }
    if (s.running) document.title = `${mmss(remaining())} · ${MODES[s.mode][0]}`;
    else if (/^\d\d:\d\d · /.test(document.title)) document.title = 'Hub';
  }, 1000);
}

export function render(el) {
  const s = f();
  const r = remaining(), c = 2 * Math.PI * 120;
  const done = s.sessions[today()] || 0;
  el.innerHTML = `
    <div class="page-head"><div><h1>Fokus</h1><p class="sub">${done} Fokus-Runde${done === 1 ? '' : 'n'} heute · ${done * s.focusMin} Min. konzentriert</p></div></div>
    <section class="card focus-card">
      <div class="seg" style="margin-bottom:18px">${Object.entries(MODES).map(([k, [l]]) => `<button data-mode="${k}" class="${s.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="focus-ring">
        <svg viewBox="0 0 260 260" width="260" height="260"><circle cx="130" cy="130" r="120" class="ring-bg" style="stroke-width:10"/>
          <circle id="focus-ring" data-c="${c}" cx="130" cy="130" r="120" class="ring-fg" style="stroke-width:10;transition:stroke-dashoffset 1s linear" stroke-dasharray="${c}" stroke-dashoffset="${c * (r / total())}"/></svg>
        <div class="focus-time"><div id="focus-time">${mmss(r)}</div><div class="meta">${esc(MODES[s.mode][0])}</div></div>
      </div>
      ${state.study?.subjects.length ? `<label class="field focus-subj"><span>Lernzeit zählen für</span><select id="focus-subj"><option value="">Kein Fach</option>${state.study.subjects.map(x => `<option value="${x.id}" ${s.subject === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}
      <input id="focus-task" type="text" placeholder="Woran arbeitest du? (optional)" value="${esc(s.task || '')}" style="max-width:360px;text-align:center;margin:6px auto 16px;display:block">
      <div class="row" style="justify-content:center">
        <button class="btn ghost" data-reset aria-label="Zurücksetzen">${icon('refresh', 18)}</button>
        <button class="btn focus-main" data-toggle>${s.running ? 'Pause' : r < total() ? 'Weiter' : 'Start'}</button>
        <button class="btn ghost" data-skip aria-label="Überspringen">${icon('right', 18)}</button>
      </div>
    </section>
    <section class="card" style="margin-top:14px">
      <div class="card-head"><h2>${badge('settings', 'gray')}Dauer in Minuten</h2></div>
      <div class="row nowrap" style="gap:10px">
        ${Object.entries(MODES).map(([k, [l, key]]) => `<label class="field" style="flex:1"><span>${l}</span><input type="number" min="1" max="120" value="${s[key]}" data-dur="${key}"></label>`).join('')}
      </div>
      <p class="small muted" style="margin:0">Nach 4 Fokus-Runden gibt es automatisch eine lange Pause.</p>
    </section>`;
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-toggle]', () => {
    unlockSound();
    const s2 = f();
    if (s2.running) { s2.remaining = remaining(); s2.running = false; s2.endAt = null; }
    else { s2.endAt = Date.now() + remaining() * 1000; s2.running = true; s2.remaining = null; }
    save(); refresh();
  });
  on(el, 'click', '[data-reset]', () => { const s2 = f(); s2.running = false; s2.endAt = null; s2.remaining = null; save(); refresh(); });
  on(el, 'click', '[data-skip]', () => { skip(); refresh(); });
  on(el, 'click', '[data-mode]', (e, t) => { const s2 = f(); s2.mode = t.dataset.mode; s2.running = false; s2.endAt = null; s2.remaining = null; save(); refresh(); });
  on(el, 'change', '[data-dur]', (e, t) => { const s2 = f(); s2[t.dataset.dur] = Math.max(1, Math.min(120, Number(t.value) || 25)); if (!s2.running) s2.remaining = null; save(); refresh(); });
  on(el, 'change', '#focus-subj', (e, t) => { f().subject = t.value; save(); });
  on(el, 'input', '#focus-task', (e, t) => { f().task = t.value; save(); });
}

export const focusRunning = () => f().running;
