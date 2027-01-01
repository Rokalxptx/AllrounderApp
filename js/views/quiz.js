// Allgemeinwissen-Quiz: Kategorien, Schwierigkeit, Spielmodi, Bestwerte, Fehler üben
import { state, save } from '../store.js';
import { esc, on, dkey } from '../util.js';
import { toast } from '../ui.js';
import { icon, badge } from '../icons.js';
import { addXp, answerXp, levelCard, levelGain, xpOf, beatsBest } from '../services/quizlevel.js';
import { QUIZ, CATS, ESTIMATE } from '../data/quiz.js';

const Z = () => (state.quiz ||= { best: {}, seen: {}, wrong: [], wr: {}, opt: {} });
const opt = () => ({ cat: 'all', diff: 0, len: 10, ...(Z().opt || {}) });
const MODES = {
  classic: { t: 'Klassisch', d: 'Fragen in Ruhe beantworten', ico: 'check', tone: 'blue' },
  time: { t: 'Zeitrennen', d: '60 Sekunden, so viele wie geht', ico: 'clock', tone: 'pink' },
  survive: { t: 'Überleben', d: '3 Leben, wie weit kommst du?', ico: 'heart', tone: 'green' },
  guess: { t: 'Schätzfragen', d: 'Zahl schätzen, je näher desto mehr Punkte', ico: 'target', tone: 'amber' },
  daily: { t: 'Tagesquiz', d: '5 Fragen, jeden Tag neu', ico: 'calendar', tone: 'violet' },
  review: { t: 'Fehler üben', d: 'Nur Fragen, die du falsch hattest', ico: 'repeat', tone: 'gray' },
};
// Tagesquiz: jeden Tag dieselben 5 Fragen (2 leicht, 2 mittel, 1 schwer), aus dem Datum ausgewürfelt
const seeded = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const hashStr = t => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export function dailyList(day = dkey()) {
  const rnd = seeded(hashStr(day)), order = QUIZ.map((q, i) => [rnd(), i]).sort((a, b) => a[0] - b[0]).map(x => QUIZ[x[1]]);
  const pick = (d, n) => order.filter(q => q[1] === d).slice(0, n);
  return [...pick(1, 2), ...pick(2, 2), ...pick(3, 1)];
}
const yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dkey(d); };
const dailyStreak = () => { const d = Z().daily; return d && (d.date === dkey() || d.date === yesterday()) ? d.streak || 1 : 0; };
const DIFF = ['Alle', 'Leicht', 'Mittel', 'Schwer'];
const idOf = q => QUIZ.indexOf(q);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pool = o => QUIZ.filter(q => (o.cat === 'all' || q[0] === o.cat) && (!o.diff || q[1] === o.diff));
// Selten gestellte Fragen zuerst, damit sich nichts ständig wiederholt
const fresh = list => { const s = Z().seen; return shuffle(list.slice()).sort((a, b) => (s[idOf(a)] || 0) - (s[idOf(b)] || 0)); };

let G = null, viewEl = null, timer = null, advT = null, sub = 'home';
const stop = () => { clearInterval(timer); timer = null; clearTimeout(advT); advT = null; };

function start(mode) {
  stop();
  const o = opt();
  if (mode === 'guess') return startGuess();
  if (mode === 'daily' && Z().daily?.date === dkey()) { toast('Das Tagesquiz hast du heute schon gespielt. Morgen gibt es neue Fragen!'); return; }
  let list = mode === 'daily' ? dailyList() : mode === 'review' ? shuffle(Z().wrong.map(i => QUIZ[i]).filter(Boolean)) : fresh(pool(o));
  if (!list.length) { toast(mode === 'review' ? 'Keine Fehler zum Üben. Stark!' : 'Keine Fragen in dieser Auswahl'); return; }
  if (mode === 'classic' && o.len !== 'all') list = list.slice(0, o.len);
  G = { mode, o: { ...o }, list, i: -1, score: 0, total: 0, lives: 3, misses: [], streak: 0, bestStreak: 0, xp: 0, xp0: xpOf('quiz'), end: mode === 'time' ? Date.now() + 60_000 : null };
  sub = 'play'; next();
  if (mode === 'time') timer = setInterval(() => {
    if (!viewEl?.isConnected || sub !== 'play') { stop(); return; }
    const left = Math.max(0, G.end - Date.now()), t = viewEl.querySelector('.fq-time-t');
    if (t) t.textContent = `${Math.ceil(left / 1000)} s`;
    if (!left) finish();
  }, 200);
}
function next() {
  G.i++;
  if ((G.mode === 'time' || G.mode === 'survive') && G.i >= G.list.length) G.list = G.list.concat(fresh(G.list));
  if (G.i >= G.list.length) { finish(); return; }
  const q = G.list[G.i];
  G.q = { q, opts: shuffle(q.slice(3)) };
  G.answered = false; G.go = null;
  draw();
}
function answer(choice) {
  if (!G || G.answered || sub !== 'play') return;
  const q = G.q.q, ok = choice === q[3], id = idOf(q), z = Z();
  G.answered = true; G.at = Date.now(); G.total++;
  z.seen[id] = (z.seen[id] || 0) + 1;
  if (ok) {
    G.score++; G.streak++; G.bestStreak = Math.max(G.bestStreak, G.streak);
    G.lx = answerXp((q[1] - 1) * 5, G.streak); G.xp += G.lx; addXp('quiz', G.lx);
    if (z.wrong.includes(id)) { z.wr[id] = (z.wr[id] || 0) + 1; if (z.wr[id] >= 2) { z.wrong = z.wrong.filter(x => x !== id); delete z.wr[id]; } }
  } else {
    G.streak = 0; G.misses.push({ id, choice }); if (G.mode === 'survive') G.lives--;
    if (!z.wrong.includes(id)) z.wrong.push(id); z.wr[id] = 0;
  }
  save({ touch: false });
  viewEl.querySelectorAll('[data-qa]').forEach(b => {
    const c = b.dataset.qa; b.disabled = true;
    b.classList.add(c === q[3] ? 'right' : c === choice ? 'wrong' : 'dim');
  });
  const fb = viewEl.querySelector('.fq-fb');
  if (fb) fb.innerHTML = ok ? `<b class="up">Richtig!</b> <span class="lv-plus">+${G.lx} XP</span>${G.streak >= 3 ? ` · ${G.streak} in Folge` : ''}` : `<b class="down">Leider falsch.</b> Richtig ist <b>${esc(q[3])}</b>.<div class="small muted fq-tap">Tippen zum Weitermachen</div>`;
  const sc = viewEl.querySelector('.fq-score b'); if (sc) sc.textContent = G.score;
  if (G.mode === 'survive') { const h = viewEl.querySelector('.fq-lives'); if (h) h.innerHTML = lives(); }
  const over = G.mode === 'survive' && G.lives <= 0;
  G.go = () => { clearTimeout(advT); advT = null; G.go = null; if (sub !== 'play' || !viewEl?.isConnected) return; if (over) finish(); else next(); };
  advT = setTimeout(() => G?.go?.(), ok ? (G.mode === 'time' ? 380 : 750) : (G.mode === 'time' ? 1300 : 3200));
}
const key = (mode, o) => mode === 'guess' || mode === 'daily' ? mode : `${mode}:${mode === 'review' ? 'x' : o.cat}:${o.diff}${mode === 'classic' ? ':' + o.len : ''}`;
const val = g => (['classic', 'review', 'daily'].includes(g.mode) ? (g.total ? Math.round(g.score / g.total * 1000) / 10 : 0) : g.score);
function finish() {
  stop();
  const b = Z().best, k = key(G.mode, G.o), old = b[k], v = val(G);
  G.prevBest = old;
  G.newBest = beatsBest(old, v, { total: G.total, round: ['classic', 'review', 'daily'].includes(G.mode) ? G.list.length : 0, fixed: G.mode !== 'review' });
  if (G.newBest) b[k] = { v, s: G.score, n: G.total, d: Date.now() };
  // Bonus-XP: fehlerfreie Runde ab 10 Fragen, neuer Bestwert
  const perfect = ['classic', 'review'].includes(G.mode) && G.total >= 10 && G.score === G.total;
  const bonus = (perfect ? 50 : 0) + (G.newBest && G.total >= 5 && G.score > 0 ? 20 : 0);
  if (bonus) { G.xp += bonus; addXp('quiz', bonus); }
  G.bonus = bonus;
  if (G.mode === 'daily' && G.total >= G.list.length) {
    const z = Z(), streak = (z.daily?.date === yesterday() ? z.daily.streak || 1 : 0) + 1;
    z.daily = { date: dkey(), s: G.score, n: G.total, streak, days: (z.daily?.days || 0) + 1 };
    G.dailyBonus = 20 + 10 * Math.min(streak, 7) + (G.score === G.total ? 20 : 0);
    G.xp += G.dailyBonus; addXp('quiz', G.dailyBonus);
  }
  sub = 'done'; save({ touch: false }); draw();
}
const bestTxt = (mode, o) => { const b = Z().best[key(mode, o)]; return b ? (mode === 'classic' ? `Bestwert ${b.s}/${b.n}` : mode === 'guess' ? `Bestwert ${b.v} Punkte` : `Bestwert ${b.v}`) : ''; };
const lives = () => [0, 1, 2].map(i => `<span class="${i < G.lives ? 'on' : ''}">${icon('heart', 18)}</span>`).join('');

// Zeitbalken läuft per CSS-Animation (gleichmäßig, ohne Ruckeln), bei jeder Frage mit der Restzeit neu gestartet
const timeBar = () => { const left = Math.max(0, G.end - Date.now()); return `<div class="fq-time"><i class="drain" style="--from:${left / 60000};animation-duration:${left}ms"></i></div>`; };
export function render(el) {
  viewEl = el;
  if (sub !== 'home' && !G) sub = 'home';
  document.documentElement.classList.toggle('fq-playing', sub === 'play');
  el.innerHTML = sub === 'play' ? (G.mode === 'guess' ? guessHtml() : playHtml()) : sub === 'done' ? (G.mode === 'guess' ? guessDoneHtml() : doneHtml()) : homeHtml();
  if (sub === 'play' && G.mode === 'guess' && !G.answered) el.querySelector('#qz-g')?.focus({ preventScroll: true });
  bind(el);
}
const draw = () => { if (viewEl?.isConnected) render(viewEl); };

function homeHtml() {
  const o = opt(), z = Z(), n = pool(o).length, seenN = Object.keys(z.seen).filter(k => k[0] !== 'e').length; // „e…“ sind Schätzfragen
  const right = QUIZ.length ? Math.round((seenN / QUIZ.length) * 100) : 0;
  return `<div class="page-head"><div><h1>Allgemeinwissen</h1><p class="sub">${QUIZ.length} Fragen · ${seenN ? `${right}\u00a0% schon gesehen` : '9 Kategorien'}</p></div>
      <a class="btn ghost sm" href="#/flags">${icon('globe', 15)} Flaggen-Quiz</a></div>
    ${levelCard('quiz')}
    ${dailyCard()}
    <div class="qz-cats">${[['all', ['Alles gemischt', 'shuffle', 'blue']], ...Object.entries(CATS)].map(([k, [l, ic, tone]]) => `<button type="button" class="qz-cat ${o.cat === k ? 'on' : ''}" data-qcat="${k}">${badge(ic, tone)}<span>${l}</span></button>`).join('')}</div>
    <div class="fq-opts card">
      <div class="row nowrap" style="justify-content:space-between;align-items:center;gap:10px"><span class="small muted">Schwierigkeit</span>
        <div class="seg sm">${DIFF.map((l, i) => `<button data-qdiff="${i}" class="${o.diff === i ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="row nowrap" style="justify-content:space-between;align-items:center;gap:10px;margin-top:10px"><span class="small muted">Fragen pro Runde</span>
        <div class="seg sm">${[10, 20, 'all'].map(v => `<button data-qlen="${v}" class="${String(o.len) === String(v) ? 'on' : ''}">${v === 'all' ? 'Alle' : v}</button>`).join('')}</div></div>
      <p class="small muted" style="margin:8px 0 0">${n} Fragen in dieser Auswahl</p>
    </div>
    <div class="fq-modes">${Object.entries(MODES).filter(([k]) => k !== 'daily').map(([k, m]) => {
      const dis = k === 'review' && !z.wrong.length;
      const extra = k === 'review' ? (z.wrong.length ? `${z.wrong.length} offen` : 'Keine Fehler') : bestTxt(k, o);
      return `<button type="button" class="fq-mode ${dis ? 'dis' : ''}" data-qmode="${k}">${badge(m.ico, m.tone)}<b>${m.t}</b><span class="small muted">${m.d}</span>${extra ? `<span class="fq-best small">${extra}</span>` : ''}</button>`;
    }).join('')}</div>`;
}
function dailyCard() {
  const d = Z().daily, done = d?.date === dkey(), st = dailyStreak();
  return `<button type="button" class="card qz-daily ${done ? 'done' : ''}" data-qmode="daily">${badge(done ? 'check' : 'calendar', done ? 'green' : 'violet')}
    <span class="grow"><b>Tagesquiz</b><span class="small muted">${done ? `Heute ${d.s} von ${d.n} richtig · morgen gibt es neue Fragen` : '5 Fragen, jeden Tag neu · Bonus-XP für jeden Tag in Folge'}</span></span>
    ${st ? `<span class="qz-streak">${icon('flame', 15)} ${st}</span>` : ''}</button>`;
}
function playHtml() {
  const q = G.q.q, [cl] = CATS[q[0]];
  const head = `<div class="fq-top"><button class="icon-btn" data-qquit aria-label="Beenden">${icon('x', 20)}</button>
    <div class="grow">${G.mode === 'time' ? timeBar() : G.mode === 'survive' ? `<div class="fq-lives">${lives()}</div>` : `<div class="fq-prog"><i style="width:${G.i / G.list.length * 100}%"></i></div>`}</div>
    <span class="fq-score small">${G.mode === 'time' ? `<span class="fq-time-t">${Math.ceil(Math.max(0, G.end - Date.now()) / 1000)} s</span> · ` : ['classic', 'review', 'daily'].includes(G.mode) ? `${G.i + 1}/${G.list.length} · ` : ''}<b>${G.score}</b> ${icon('check', 14)}</span></div>`;
  return `<div class="fq-play ${G.answered ? '' : 'q-new'}">${head}
    <div class="qz-q card"><span class="qz-tag small">${esc(cl)} · ${['', 'leicht', 'mittel', 'schwer'][q[1]]}</span><h2>${esc(q[2])}</h2></div>
    <div class="qz-ans">${G.q.opts.map((a, i) => `<button type="button" class="fq-opt qz-opt" data-qa="${esc(a)}"><span class="qz-l">${'ABCD'[i]}</span>${esc(a)}</button>`).join('')}</div>
    <div class="fq-fb small" aria-live="polite"></div><p class="small muted fq-mode-l">${MODES[G.mode].t}</p></div>`;
}
function doneHtml() {
  const pct = G.total ? Math.round(G.score / G.total * 100) : 0, m = MODES[G.mode];
  const timed = G.mode === 'time' || G.mode === 'survive';
  const verdict = timed ? (G.newBest ? 'Neuer Bestwert!' : G.prevBest ? `Dein Bestwert: ${G.prevBest.v}` : '') : pct === 100 ? 'Perfekt!' : pct >= 80 ? 'Sehr gut!' : pct >= 50 ? 'Gut gemacht!' : 'Übung macht den Meister.';
  const miss = [...new Map(G.misses.map(x => [x.id, x])).values()];
  return `<div class="fq-done card">
      <div class="fq-trophy ${G.newBest ? 'best' : ''}">${icon(G.newBest ? 'star' : 'grad', 30)}</div>
      <h1>${timed ? `${G.score} richtig` : `${G.score} von ${G.total}`}</h1>
      <p class="muted" style="margin:4px 0 0">${m.t}${G.mode === 'daily' ? '' : ` · ${G.o.cat === 'all' ? 'Alles gemischt' : CATS[G.o.cat][0]}`}${G.total ? ` · ${pct}\u00a0% richtig` : ''}${G.bestStreak >= 3 ? ` · ${G.bestStreak} in Folge` : ''}</p>
      ${verdict ? `<p class="fq-verdict ${G.newBest ? 'up' : ''}">${G.newBest && !timed && G.prevBest ? 'Neuer Bestwert! ' : ''}${verdict}</p>` : ''}
      ${G.dailyBonus ? `<p class="small" style="margin:10px 0 0">${icon('flame', 14)} <b>${Z().daily.streak} ${Z().daily.streak === 1 ? 'Tag' : 'Tage'} in Folge</b> · Tagesbonus +${G.dailyBonus} XP</p>` : ''}
      ${levelGain('quiz', G.xp, G.xp0)}
      <div class="row" style="gap:8px;justify-content:center;margin-top:14px;flex-wrap:wrap">
        ${G.mode === 'daily' ? '' : `<button class="btn" data-qagain>${icon('refresh', 16)} Nochmal</button>`}
        ${Z().wrong.length ? `<button class="btn ghost" data-qmode="review">${icon('repeat', 16)} Fehler üben (${Z().wrong.length})</button>` : ''}
        <button class="btn plain" data-qhome>Zur Übersicht</button></div>
    </div>
    ${miss.length ? `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('repeat', 'pink')}Das merken wir uns</h2></div>
      <ul class="qz-miss">${miss.map(x => { const q = QUIZ[x.id]; return `<li><b>${esc(q[2])}</b><span class="small"><span class="up">${esc(q[3])}</span>${x.choice ? ` · <span class="muted">deine Antwort: ${esc(x.choice)}</span>` : ''}</span></li>`; }).join('')}</ul></section>` : ''}`;
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  const set = p => { Z().opt = { ...opt(), ...p }; save({ touch: false }); draw(); };
  on(el, 'click', '[data-qcat]', (e, t) => set({ cat: t.dataset.qcat }));
  on(el, 'click', '[data-qdiff]', (e, t) => set({ diff: Number(t.dataset.qdiff) }));
  on(el, 'click', '[data-qlen]', (e, t) => set({ len: t.dataset.qlen === 'all' ? 'all' : Number(t.dataset.qlen) }));
  on(el, 'click', '[data-qmode]', (e, t) => { if (t.classList.contains('dis')) { toast('Noch keine Fehler zum Üben'); return; } start(t.dataset.qmode); window.scrollTo(0, 0); });
  on(el, 'click', '[data-qa]', (e, t) => answer(t.dataset.qa));
  on(el, 'click', '[data-qquit]', () => { if (G?.total && sub === 'play') finish(); else { stop(); sub = 'home'; draw(); } });
  on(el, 'click', '[data-qagain]', () => start(G.mode));
  on(el, 'click', '[data-qhome]', () => { stop(); sub = 'home'; draw(); window.scrollTo(0, 0); });
  el.addEventListener('submit', e => {
    if (!e.target.matches('[data-qguess]')) return;
    e.preventDefault(); if (!G || G.answered) return;
    const v = parseNum(el.querySelector('#qz-g')?.value || '');
    if (v == null) { toast('Bitte eine Zahl eingeben'); return; }
    guessAnswer(v);
  });
  on(el, 'click', '[data-qnext]', () => G?.go?.());
  el.addEventListener('click', e => { if (sub === 'play' && G?.answered && G.go && !e.target.closest('[data-qquit]') && Date.now() - (G.at || 0) > 250) G.go(); });
}
addEventListener('keydown', e => {
  if (sub !== 'play' || !G || !viewEl?.isConnected || !location.hash.startsWith('#/quiz')) return;
  if (G.answered) { if ((e.key === 'Enter' || e.key === ' ') && G.go) { e.preventDefault(); G.go(); } return; }
  const n = Number(e.key) || 'abcd'.indexOf(e.key.toLowerCase()) + 1; if (n >= 1 && n <= 4) viewEl.querySelectorAll('[data-qa]')[n - 1]?.click();
});
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/quiz')) { stop(); if (sub === 'play') sub = 'home'; if (!location.hash.startsWith('#/flags')) document.documentElement.classList.remove('fq-playing'); } });

// ---------- Schätzfragen ----------
const eid = q => 'e' + ESTIMATE.indexOf(q);
// „8.849“, „8849“, „13,8“, „384 400“ → Zahl
export function parseNum(t) {
  let x = String(t).trim().replace(/\s/g, '');
  if (!x) return null;
  if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, '');
  const v = Number(x); return Number.isFinite(v) ? v : null;
}
// Punkte 0–100: Jahreszahlen nach Abstand in Jahren, sonst nach Verhältnis (10 % daneben ≈ 86 Punkte)
export function guessPoints(q, g) {
  const a = q[1];
  if (q[3] === 'y') return Math.max(0, Math.round(100 - Math.abs(g - a) * 4));
  if (g <= 0) return 0;
  return Math.max(0, Math.round(100 - Math.abs(Math.log(g / a)) * 150));
}
const fmtN = v => v.toLocaleString('de-DE', { maximumFractionDigits: 2 });
function startGuess() {
  const s = Z().seen;
  const list = shuffle(ESTIMATE.slice()).sort((a, b) => (s[eid(a)] || 0) - (s[eid(b)] || 0)).slice(0, 10);
  G = { mode: 'guess', o: { ...opt() }, list, i: -1, score: 0, total: 0, res: [], xp: 0, xp0: xpOf('quiz') };
  sub = 'play'; nextGuess();
}
function nextGuess() {
  G.i++;
  if (G.i >= G.list.length) { finish(); return; }
  G.q = { q: G.list[G.i] }; G.answered = false; G.go = null; G.last = null;
  draw();
}
function guessAnswer(v) {
  const q = G.q.q, pts = guessPoints(q, v);
  G.answered = true; G.at = Date.now(); G.total++; G.score += pts; G.last = { v, pts };
  G.res.push({ q, v, pts });
  const gx = Math.round(pts / 5); if (gx) { G.xp += gx; addXp('quiz', gx); }
  Z().seen[eid(q)] = (Z().seen[eid(q)] || 0) + 1; save({ touch: false });
  G.go = () => { G.go = null; if (sub !== 'play' || !viewEl?.isConnected) return; nextGuess(); };
  draw();
}
function guessHtml() {
  const q = G.q.q, [cl] = CATS[q[4]] || ['Schätzen'], L = G.last;
  const head = `<div class="fq-top"><button class="icon-btn" data-qquit aria-label="Beenden">${icon('x', 20)}</button>
    <div class="grow"><div class="fq-prog"><i style="width:${G.i / G.list.length * 100}%"></i></div></div>
    <span class="fq-score small">${G.i + 1}/${G.list.length} · <b>${G.score}</b> Pkt.</span></div>`;
  const res = L ? `<div class="qz-gres card">
      <div class="qz-gpts ${L.pts >= 80 ? 'up' : L.pts >= 40 ? '' : 'down'}">+${L.pts}<span class="small"> Punkte</span></div>
      <p style="margin:6px 0 2px">Richtig: <b>${fmtN(q[1])}${q[2] ? '\u00a0' + esc(q[2]) : ''}</b></p>
      <p class="small muted" style="margin:0">Dein Tipp: ${fmtN(L.v)}${q[2] ? '\u00a0' + esc(q[2]) : ''}${q[3] === 'y' ? ` · ${Math.abs(L.v - q[1])} Jahre daneben` : ` · ${Math.round(Math.abs(L.v / q[1] - 1) * 100)}\u00a0% daneben`}</p>
      <div class="qz-gbar"><i style="width:${L.pts}%"></i></div>
      <button class="btn" style="width:100%;margin-top:12px" data-qnext>${G.i + 1 < G.list.length ? 'Nächste Frage' : 'Ergebnis ansehen'}</button></div>`
    : `<form class="qz-gform" data-qguess><div class="qz-gin"><input id="qz-g" inputmode="decimal" autocomplete="off" placeholder="${q[3] === 'y' ? 'Jahr' : 'Deine Schätzung'}" enterkeyhint="done">${q[2] ? `<span>${esc(q[2])}</span>` : ''}</div>
      <button class="btn" style="width:100%">Schätzen</button></form>`;
  return `<div class="fq-play ${G.answered ? '' : 'q-new'}">${head}<div class="qz-q card"><span class="qz-tag small">Schätzfrage · ${esc(cl)}</span><h2>${esc(q[0])}</h2></div>${res}</div>`;
}
function guessDoneHtml() {
  const max = G.total * 100, pct = max ? Math.round(G.score / max * 100) : 0;
  const verdict = G.newBest ? 'Neuer Bestwert!' : pct >= 80 ? 'Super geschätzt!' : pct >= 55 ? 'Gutes Gespür!' : 'Schätzen ist schwer, nochmal?';
  return `<div class="fq-done card">
      <div class="fq-trophy ${G.newBest ? 'best' : ''}">${icon(G.newBest ? 'star' : 'target', 30)}</div>
      <h1>${G.score} Punkte</h1><p class="muted" style="margin:4px 0 0">von ${max} möglichen${G.prevBest && !G.newBest ? ` · Bestwert ${G.prevBest.v}` : ''}</p>
      <p class="fq-verdict ${G.newBest ? 'up' : ''}">${verdict}</p>
      ${levelGain('quiz', G.xp, G.xp0)}
      <div class="row" style="gap:8px;justify-content:center;margin-top:14px;flex-wrap:wrap"><button class="btn" data-qagain>${icon('refresh', 16)} Nochmal</button><button class="btn plain" data-qhome>Zur Übersicht</button></div></div>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('target', 'amber')}Deine Schätzungen</h2></div>
      <ul class="qz-miss">${G.res.map(r => `<li><b>${esc(r.q[0])}</b><span class="small">Richtig: <b>${fmtN(r.q[1])}${r.q[2] ? '\u00a0' + esc(r.q[2]) : ''}</b> · dein Tipp: ${fmtN(r.v)} · <span class="${r.pts >= 80 ? 'up' : r.pts >= 40 ? '' : 'down'}">${r.pts} Pkt.</span></span></li>`).join('')}</ul></section>`;
}
