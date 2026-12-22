// Flaggen-Quiz: alle Länder der Welt, mehrere Spielmodi, Kontinente, Bestwerte, Fehler üben, Lexikon
import { state, save } from '../store.js';
import { esc, on } from '../util.js';
import { openSheet, toast } from '../ui.js';
import { icon, badge } from '../icons.js';
import { FLAGS } from '../data/flags.js';
import { addXp, answerXp, levelCard, levelGain, xpOf, beatsBest } from '../services/quizlevel.js';

const F = () => (state.flags ||= { best: {}, st: {}, wrong: [], opt: {} });
const opt = () => ({ region: 'all', len: 20, hard: false, terr: false, ...(F().opt || {}) });

export const REGIONS = { all: 'Alle Welt', EU: 'Europa', AS: 'Asien', AF: 'Afrika', NA: 'Nordamerika', SA: 'Südamerika', OC: 'Ozeanien' };
const MODES = {
  classic: { t: 'Klassisch', d: 'Flagge sehen, Land wählen', ico: 'flag', tone: 'blue' },
  reverse: { t: 'Umgekehrt', d: 'Land lesen, Flagge wählen', ico: 'shuffle', tone: 'violet' },
  type: { t: 'Eintippen', d: 'Namen selbst schreiben', ico: 'edit', tone: 'amber' },
  time: { t: 'Zeitrennen', d: '60 Sekunden, so viele wie geht', ico: 'clock', tone: 'pink' },
  survive: { t: 'Überleben', d: '3 Leben, wie weit kommst du?', ico: 'heart', tone: 'green' },
  review: { t: 'Fehler üben', d: 'Nur Flaggen, die du verwechselt hast', ico: 'repeat', tone: 'gray' },
};

// ---------- Namen ----------
const DN = (() => { try { return new Intl.DisplayNames('de', { type: 'region' }); } catch { return null; } })();
const NAME_FIX = {
  PS: 'Palästina', HK: 'Hongkong', MO: 'Macau', CD: 'Demokratische Republik Kongo', CG: 'Republik Kongo', VA: 'Vatikanstadt',
  'GB-ENG': 'England', 'GB-SCT': 'Schottland', 'GB-WLS': 'Wales', US: 'Vereinigte Staaten', GB: 'Vereinigtes Königreich', XK: 'Kosovo', TW: 'Taiwan',
  UM: 'Amerikanische Überseeinseln', SH: 'St. Helena', MF: 'Saint-Martin', BL: 'Saint-Barthélemy', PM: 'Saint-Pierre und Miquelon',
};
const NAMES = new Map();
export const nameOf = code => {
  if (!NAMES.has(code)) { let n = NAME_FIX[code]; if (!n) { try { n = DN?.of(code); } catch { /* */ } } NAMES.set(code, n || code); }
  return NAMES.get(code);
};
const ALIAS = {
  US: ['usa', 'amerika', 'vereinigte staaten von amerika', 'us'], GB: ['grossbritannien', 'uk', 'united kingdom', 'britannien'], CI: ['elfenbeinkuste', 'cote divoire'],
  CZ: ['tschechische republik'], BY: ['weissrussland'], MM: ['burma', 'birma'], SZ: ['swasiland'], TL: ['osttimor', 'timor'], CV: ['kap verde', 'kapverden'],
  NL: ['holland'], CD: ['dr kongo', 'kongo kinshasa', 'drk'], CG: ['kongo', 'kongo brazzaville'], MK: ['mazedonien'], AE: ['vae', 'emirate', 'arabische emirate'],
  VA: ['vatikan'], BA: ['bosnien', 'bosnien herzegowina'], VC: ['st vincent'], KN: ['st kitts'], DO: ['dom rep', 'dominikanische rep'], CF: ['zentralafrika', 'zentralafrikanische republik'],
  PS: ['palastinensische autonomiegebiete'], KP: ['nordkorea'], KR: ['sudkorea', 'korea'], RU: ['russische foderation'], VN: ['viet nam'], LA: ['laos'], FM: ['mikronesien'],
  NR: ['naoero'], GQ: ['aquatorial guinea'], ST: ['sao tome'], TT: ['trinidad'], AG: ['antigua'], HK: ['hong kong'], DE: ['brd'], CH: ['schweiz'],
};
export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/\bsankt\b/g, 'st').replace(/[^a-z0-9]+/g, ' ').trim();
export function lev(a, b) {
  const p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let prev = p[0]; p[0] = i; for (let j = 1; j <= b.length; j++) { const t = p[j]; p[j] = Math.min(p[j] + 1, p[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return p[b.length];
}
const namesOf = code => [norm(nameOf(code)), ...(ALIAS[code] || [])];
// Eingetippten Namen prüfen: kleine Tippfehler sind erlaubt, der richtige Name eines anderen Landes aber nicht (Irland/Island, Gambia/Sambia)
export function nameMatches(code, input) {
  const x = norm(input); if (!x) return false;
  const cands = namesOf(code);
  if (cands.includes(x)) return true;
  if (FLAGS.some(f => f[0] !== code && namesOf(f[0]).includes(x))) return false;
  return cands.some(c => c.length >= 5 && lev(c, x) <= (c.length > 9 ? 2 : 1));
}

// ---------- Auswahl ----------
// Diese Gebiete führen offiziell die französische Flagge: nur im Lexikon, im Quiz wären sie nicht zu unterscheiden
const SAME = { GF: 'FR', GP: 'FR', RE: 'FR', YT: 'FR', MF: 'FR', BL: 'FR', PM: 'FR', WF: 'FR' };
// Staaten mit (fast) gleicher Flagge: nie zusammen als Antwort, beim Eintippen zählt beides
export const TWIN = { ID: 'MC', MC: 'ID', RO: 'TD', TD: 'RO' };
const FILE = { SH: 'sh-hl' };
// Im Artifact ist kein Platz für 242 Einzelbilder. Dort liegen alle in flags/all.json ({ "de": "<svg …>" }), im Repository wird die Datei nicht gebraucht.
let bundle = null, bundleP = null;
const fileOf = code => FILE[code] || code.toLowerCase();
export const srcOf = code => bundle?.[fileOf(code)] || `flags/${fileOf(code)}.svg`;
const loadBundle = () => (bundleP ||= fetch('flags/all.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(o => { bundle = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, URL.createObjectURL(new Blob([v], { type: 'image/svg+xml' }))])); })
  .catch(() => { bundleP = null; }));
// Lädt eine Flagge nicht: einmal aus der Sammeldatei nachladen
addEventListener('error', async e => {
  const i = e.target, k = i?.tagName === 'IMG' && !i.dataset.f && i.getAttribute('src')?.match(/^flags\/([\w-]+)\.svg$/)?.[1];
  if (!k) return;
  i.dataset.f = 1; await loadBundle(); if (bundle?.[k]) i.src = bundle[k];
}, true);
const flagImg = (code, cls = '', sync = false) => `<img class="flg ${cls}" src="${srcOf(code)}" alt="" decoding="${sync ? 'sync' : 'async'}" draggable="false">`;
const pool = o => FLAGS.filter(f => !SAME[f[0]] && (o.terr || !f[2]) && (o.region === 'all' || f[1] === o.region));
const byCode = new Map(FLAGS.map(f => [f[0], f]));
const wrongs = () => F().wrong.filter(c => byCode.has(c) && !SAME[c]);
const pop = m => { let n = 0; while (m) { n += m & 1; m >>= 1; } return n; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function distractors(f, o) {
  const no = x => x[0] === f[0] || x[0] === TWIN[f[0]];
  let cand = pool(o).filter(x => !no(x));
  if (cand.length < 6) cand = pool({ ...o, region: 'all' }).filter(x => !no(x));
  if (!o.hard) return shuffle(cand).slice(0, 3);
  // schwer: ähnliche Farben, gleicher Kontinent
  const sc = x => pop(x[3] & f[3]) / Math.max(1, pop(x[3] | f[3])) + (x[1] === f[1] ? 0.3 : 0) + Math.random() * 0.25;
  return shuffle(cand.map(x => [x, sc(x)]).sort((a, b) => b[1] - a[1]).slice(0, 7).map(x => x[0])).slice(0, 3);
}
const preload = codes => codes.forEach(c => { const i = new Image(); i.src = srcOf(c); });

// ---------- Spiel ----------
let G = null, viewEl = null, timer = null, advanceT = null, sub = 'home', lexQ = '', lexR = 'all';
const stopTimers = () => { clearInterval(timer); timer = null; clearTimeout(advanceT); advanceT = null; };

function start(mode) {
  stopTimers();
  const o = opt();
  let list;
  if (mode === 'review') list = shuffle(wrongs().map(c => byCode.get(c)));
  else list = shuffle(pool(o).slice());
  if (!list.length) { toast(mode === 'review' ? 'Keine Fehler zum Üben. Stark!' : 'Keine Flaggen in dieser Auswahl'); return; }
  if (['classic', 'reverse', 'type'].includes(mode) && o.len !== 'all') list = list.slice(0, o.len);
  G = { mode, o: { ...o }, list, i: 0, score: 0, total: 0, lives: 3, misses: [], answered: false, streak: 0, xp: 0, xp0: xpOf('flags'), end: mode === 'time' ? Date.now() + 60_000 : null, started: Date.now() };
  sub = 'play'; next(true);
  if (mode === 'time') timer = setInterval(() => {
    if (!viewEl?.isConnected || sub !== 'play') { stopTimers(); return; }
    const left = Math.max(0, G.end - Date.now()), txt = viewEl.querySelector('.fq-time-t');
    if (txt) txt.textContent = `${Math.ceil(left / 1000)} s`;
    if (!left) finish();
  }, 200);
}
function next(first) {
  if (!first) G.i++;
  if (G.mode === 'time' || G.mode === 'survive') {
    // Liste endlos verlängern, ohne dass dieselbe Flagge direkt wieder kommt
    if (G.i + 1 >= G.list.length) { const more = shuffle(G.list.slice(0, G.list.length)); if (more[0] === G.list[G.list.length - 1]) more.push(more.shift()); G.list = G.list.concat(more); }
  }
  else if (G.i >= G.list.length) { finish(); return; }
  const f = G.list[G.i];
  G.q = G.nq?.f === f ? G.nq : makeQ(f);
  G.answered = false;
  draw();
  // nächste Frage schon vorbereiten und ihre Bilder laden, damit nichts nachruckelt
  const nf = G.list[G.i + 1];
  G.nq = nf ? makeQ(nf) : null;
  if (G.nq) preload(G.mode === 'reverse' ? G.nq.opts.map(x => x[0]) : [nf[0]]);
}
const makeQ = f => ({ f, opts: shuffle([f, ...distractors(f, G.o)]) });
function record(code, ok) {
  const st = F().st, s = (st[code] ||= [0, 0]); s[ok ? 0 : 1]++;
  const w = F().wrong;
  if (!ok && !w.includes(code)) w.push(code);
  const wr = (F().wr ||= {});
  if (!ok) wr[code] = 0;
  else if (w.includes(code)) { wr[code] = (wr[code] || 0) + 1; if (wr[code] >= 2) { F().wrong = w.filter(c => c !== code); delete wr[code]; } }
}
function answer(ok, chosen) {
  if (G.answered || sub !== 'play') return;
  G.answered = true; G.at = Date.now(); G.total++;
  const f = G.q.f;
  record(f[0], ok);
  if (ok) { G.score++; G.streak = (G.streak || 0) + 1; G.lx = answerXp((G.o.hard ? 5 : 0) + (G.mode === 'type' ? 5 : 0), G.streak); G.xp = (G.xp || 0) + G.lx; addXp('flags', G.lx); } else {
    G.streak = 0; G.misses.push({ code: f[0], chosen }); if (G.mode === 'survive') G.lives--; }
  save({ touch: false });
  // Rückmeldung zeigen
  const el = viewEl;
  el.querySelectorAll('[data-fa]').forEach(b => {
    const c = b.dataset.fa; b.disabled = true;
    if (c === f[0]) b.classList.add('right'); else if (c === chosen) b.classList.add('wrong'); else b.classList.add('dim');
  });
  const fb = el.querySelector('.fq-fb');
  if (fb) fb.innerHTML = ok ? `<b class="up">Richtig!</b> <span class="lv-plus">+${G.lx} XP</span>${G.streak >= 3 ? ` · ${G.streak} in Folge` : ''}` : `<b class="down">Leider falsch.</b> Das ist <b>${esc(nameOf(f[0]))}</b>.`;
  el.querySelector('.fq-score b') && (el.querySelector('.fq-score b').textContent = G.score);
  if (G.mode === 'survive') { const h = el.querySelector('.fq-lives'); if (h) h.innerHTML = livesHtml(); }
  if ('vibrate' in navigator && !ok) try { navigator.vibrate(30); } catch { /* */ }
  const over = G.mode === 'survive' && G.lives <= 0;
  G.go = () => { clearTimeout(advanceT); advanceT = null; G.go = null; if (sub !== 'play' || !viewEl?.isConnected) return; if (over) finish(); else next(); };
  if (!ok && fb) fb.insertAdjacentHTML('beforeend', `<div class="small muted fq-tap">Tippen zum Weitermachen</div>`);
  advanceT = setTimeout(() => G?.go?.(), ok ? (G.mode === 'time' ? 330 : 600) : (G.mode === 'time' ? 1100 : 2600));
}
function finish() {
  stopTimers();
  const key = bestKey(G.mode, G.o), b = F().best, old = b[key];
  const val = scoreVal(G);
  G.newBest = beatsBest(old, val, { total: G.total, round: ['time', 'survive'].includes(G.mode) ? 0 : G.list.length, fixed: G.mode !== 'review' });
  if (G.newBest) b[key] = { v: val, s: G.score, n: G.total, d: Date.now() };
  G.prevBest = old;
  const perfect = ['classic', 'reverse', 'type', 'review'].includes(G.mode) && G.total >= 10 && G.score === G.total;
  const bonus = (perfect ? 50 : 0) + (G.newBest && G.total >= 5 && G.score > 0 ? 20 : 0);
  if (bonus) { G.xp = (G.xp || 0) + bonus; addXp('flags', bonus); }
  sub = 'done'; save({ touch: false }); draw();
}
const bestKey = (mode, o) => `${mode}:${mode === 'review' ? 'x' : o.region}:${o.terr ? 1 : 0}${o.hard ? 'h' : ''}${['classic', 'reverse', 'type'].includes(mode) ? ':' + o.len : ''}`;
const scoreVal = g => (['time', 'survive'].includes(g.mode) ? g.score : g.total ? Math.round(g.score / g.total * 1000) / 10 : 0);
const bestTxt = (mode, o) => {
  const b = F().best[bestKey(mode, o)]; if (!b) return '';
  return ['time', 'survive'].includes(mode) ? `Bestwert ${b.v}` : `Bestwert ${b.s}/${b.n}`;
};
const livesHtml = () => [0, 1, 2].map(i => `<span class="${i < G.lives ? 'on' : ''}">${icon('heart', 18)}</span>`).join('');

// ---------- Ansichten ----------
// Zeitbalken läuft per CSS-Animation (gleichmäßig, ohne Ruckeln), bei jeder Frage mit der Restzeit neu gestartet
const timeBar = () => { const left = Math.max(0, G.end - Date.now()); return `<div class="fq-time"><i class="drain" style="--from:${left / 60000};animation-duration:${left}ms"></i></div>`; };
export function render(el) {
  viewEl = el;
  if (sub === 'play' && !G) sub = 'home';
  // Beim Spielen: keine Deko über der Flagge, kein Plus-Knopf
  document.documentElement.classList.toggle('fq-playing', sub === 'play');
  el.innerHTML = sub === 'play' ? playHtml() : sub === 'done' ? doneHtml() : sub === 'lex' ? lexHtml() : homeHtml();
  bind(el);
  if (sub === 'play' && G?.mode === 'type') el.querySelector('#fq-in')?.focus({ preventScroll: true });
  if (sub === 'lex' && lexQ) filterLex(el);
}
const draw = () => { if (viewEl?.isConnected) render(viewEl); };

function mastered(code) { const s = F().st[code]; return !!s && s[0] >= 3 && s[0] >= s[1] * 3; }
function homeHtml() {
  const o = opt(), p = pool(o), nW = wrongs().length;
  const states = FLAGS.filter(f => !f[2]);
  const mAll = states.filter(f => mastered(f[0])).length;
  const chip = (k, l) => `<button type="button" class="chip ${o.region === k ? 'on' : ''}" data-freg="${k}">${l}</button>`;
  const prog = Object.entries(REGIONS).filter(([k]) => k !== 'all').map(([k, l]) => {
    const all = states.filter(f => f[1] === k), m = all.filter(f => mastered(f[0])).length;
    return `<div class="fq-prow"><span>${l}</span><div class="bar"><i style="width:${m / all.length * 100}%"></i></div><span class="small muted">${m}/${all.length}</span></div>`;
  }).join('');
  return `<div class="page-head"><div><h1>Flaggen-Quiz</h1><p class="sub">${states.length} Länder · ${mAll} gemeistert</p></div>
      <div class="row" style="gap:6px"><button class="btn ghost sm" data-flex>${icon('grid', 15)} Alle Flaggen</button><a class="btn ghost sm" href="#/quiz">${icon('quiz', 15)} Allgemeinwissen</a></div></div>
    ${levelCard('flags')}
    <div class="md-chips fq-regions">${Object.entries(REGIONS).map(([k, l]) => chip(k, l)).join('')}</div>
    <div class="fq-opts card">
      <div class="row nowrap" style="justify-content:space-between;align-items:center;gap:10px"><span class="small muted">Fragen pro Runde</span>
        <div class="seg sm">${[10, 20, 50, 'all'].map(n => `<button data-flen="${n}" class="${String(o.len) === String(n) ? 'on' : ''}">${n === 'all' ? 'Alle' : n}</button>`).join('')}</div></div>
      <label class="fq-tg"><input type="checkbox" data-fopt="hard" ${o.hard ? 'checked' : ''}><span><b>Schwer</b><span class="small muted">Antworten mit ähnlichen Flaggen</span></span></label>
      <label class="fq-tg"><input type="checkbox" data-fopt="terr" ${o.terr ? 'checked' : ''}><span><b>Mit Gebieten</b><span class="small muted">z. B. Grönland, Hongkong, Puerto Rico, England</span></span></label>
      <p class="small muted" style="margin:6px 0 0">${p.length} Flaggen in dieser Auswahl</p>
    </div>
    <div class="fq-modes">${Object.entries(MODES).map(([k, m]) => {
      const dis = k === 'review' && !nW;
      const extra = k === 'review' ? (nW ? `${nW} offen` : 'Keine Fehler') : bestTxt(k, o);
      return `<button type="button" class="fq-mode ${dis ? 'dis' : ''}" data-fmode="${k}" ${dis ? 'aria-disabled="true"' : ''}>${badge(m.ico, m.tone)}<b>${m.t}</b><span class="small muted">${m.d}</span>${extra ? `<span class="fq-best small">${extra}</span>` : ''}</button>`;
    }).join('')}</div>
    <section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('chart', 'green')}Dein Fortschritt</h2></div>
      <p class="small muted" style="margin:-4px 0 10px">Gemeistert = mindestens 3× richtig und kaum verwechselt.</p>${prog}</section>`;
}

function playHtml() {
  const f = G.q.f, m = MODES[G.mode];
  const head = `<div class="fq-top"><button class="icon-btn" data-fquit aria-label="Beenden">${icon('x', 20)}</button>
    <div class="grow">${G.mode === 'time' ? timeBar() : G.mode === 'survive' ? `<div class="fq-lives">${livesHtml()}</div>` : `<div class="fq-prog"><i style="width:${G.i / G.list.length * 100}%"></i></div>`}</div>
    <span class="fq-score small">${G.mode === 'time' ? `<span class="fq-time-t">${Math.ceil(Math.max(0, G.end - Date.now()) / 1000)} s</span> · ` : ['classic', 'reverse', 'type', 'review'].includes(G.mode) ? `${G.i + 1}/${G.list.length} · ` : ''}<b>${G.score}</b> ${icon('check', 14)}</span></div>`;
  let body;
  if (G.mode === 'reverse') {
    body = `<div class="fq-q"><span class="small muted">Welche Flagge gehört zu</span><h2 class="fq-name">${esc(nameOf(f[0]))}</h2></div>
      <div class="fq-grid fq-flags">${G.q.opts.map(x => `<button type="button" class="fq-opt fq-fopt" data-fa="${x[0]}" aria-label="Flagge">${flagImg(x[0])}</button>`).join('')}</div>`;
  } else {
    body = `<div class="fq-flagbox">${flagImg(f[0], 'big', true)}</div>
      ${G.mode === 'type' ? `<form class="fq-type" data-ftype><input id="fq-in" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" placeholder="Welches Land ist das?">
          <div class="row nowrap" style="gap:8px"><button type="button" class="btn plain" data-fskip>Weiß nicht</button><button type="button" class="btn plain" data-fhint>Tipp</button><button class="btn" style="flex:1">Prüfen</button></div></form>`
        : `<div class="fq-grid">${G.q.opts.map(x => `<button type="button" class="fq-opt" data-fa="${x[0]}">${esc(nameOf(x[0]))}</button>`).join('')}</div>`}`;
  }
  return `<div class="fq-play ${G.answered ? '' : 'q-new'}">${head}${body}<div class="fq-fb small" aria-live="polite"></div><p class="small muted fq-mode-l">${m.t} · ${REGIONS[G.o.region]}${G.o.hard ? ' · schwer' : ''}</p></div>`;
}

function doneHtml() {
  const pct = G.total ? Math.round(G.score / G.total * 100) : 0, m = MODES[G.mode];
  const headline = ['time', 'survive'].includes(G.mode) ? `${G.score} richtig` : `${G.score} von ${G.total}`;
  const verdict = ['time', 'survive'].includes(G.mode) ? (G.newBest ? 'Neuer Bestwert!' : G.prevBest ? `Dein Bestwert: ${G.prevBest.v}` : '') : pct === 100 ? 'Perfekt!' : pct >= 80 ? 'Sehr gut!' : pct >= 50 ? 'Gut gemacht!' : 'Übung macht den Meister.';
  const miss = [...new Map(G.misses.map(x => [x.code, x])).values()];
  return `<div class="fq-done card">
      <div class="fq-trophy ${G.newBest ? 'best' : ''}">${icon(G.newBest ? 'star' : 'flag', 30)}</div>
      <h1>${headline}</h1>
      <p class="muted" style="margin:4px 0 0">${m.t} · ${REGIONS[G.o.region]}${G.total ? ` · ${pct}\u00a0% richtig` : ''}</p>
      ${verdict ? `<p class="fq-verdict ${G.newBest ? 'up' : ''}">${G.newBest && !['time', 'survive'].includes(G.mode) && G.prevBest ? 'Neuer Bestwert! ' : ''}${verdict}</p>` : ''}
      ${levelGain('flags', G.xp || 0, G.xp0 ?? xpOf('flags'))}
      <div class="row" style="gap:8px;justify-content:center;margin-top:14px;flex-wrap:wrap">
        <button class="btn" data-fagain>${icon('refresh', 16)} Nochmal</button>
        ${wrongs().length ? `<button class="btn ghost" data-fmode="review">${icon('repeat', 16)} Fehler üben (${wrongs().length})</button>` : ''}
        <button class="btn plain" data-fhome>Zur Übersicht</button></div>
    </div>
    ${miss.length ? `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('repeat', 'pink')}Verwechselt</h2></div>
      <ul class="fq-miss">${miss.map(x => `<li data-finfo="${x.code}">${flagImg(x.code, 'sm')}<div class="grow"><b>${esc(nameOf(x.code))}</b>${x.chosen && x.chosen !== x.code && byCode.has(x.chosen) ? `<span class="small muted">Du hast „${esc(nameOf(x.chosen))}“ gewählt</span>` : x.chosen ? `<span class="small muted">Deine Antwort: „${esc(x.chosen)}“</span>` : ''}</div></li>`).join('')}</ul></section>` : ''}`;
}

function lexHtml() {
  const o = opt();
  const list = FLAGS.filter(f => (o.terr || !f[2]) && (lexR === 'all' || f[1] === lexR))
    .sort((a, b) => nameOf(a[0]).localeCompare(nameOf(b[0]), 'de'));
  return `<div class="page-head"><div><button class="btn plain sm fq-back" data-fhome>${icon('left', 16)} Quiz</button><h1>Alle Flaggen</h1><p class="sub">${list.length} Flaggen</p></div></div>
    <label class="md-search">${icon('search', 18)}<input id="fq-lq" type="search" placeholder="Land suchen …" value="${esc(lexQ)}" autocomplete="off"></label>
    <div class="md-chips fq-regions" style="margin-top:10px">${Object.entries(REGIONS).map(([k, l]) => `<button type="button" class="chip ${lexR === k ? 'on' : ''}" data-flr="${k}">${l}</button>`).join('')}</div>
    <div class="fq-lex">${list.map(f => `<button type="button" class="fq-lexi" data-finfo="${f[0]}">${flagImg(f[0])}<span>${esc(nameOf(f[0]))}${mastered(f[0]) ? ` <i class="fq-ok">${icon('check', 12)}</i>` : ''}</span></button>`).join('') || '<p class="muted">Nichts gefunden.</p>'}</div>`;
}

// Lexikon filtern, ohne alle Bilder neu zu bauen (flüssig beim Tippen)
function filterLex(el) {
  const q = norm(lexQ); let n = 0;
  el.querySelectorAll('.fq-lexi').forEach(b => { const c = b.dataset.finfo, hit = !q || norm(nameOf(c)).includes(q) || (ALIAS[c] || []).some(a => a.includes(q)); b.hidden = !hit; if (hit) n++; });
  const sb = el.querySelector('.page-head .sub'); if (sb) sb.textContent = `${n} Flaggen`;
}
function infoSheet(code) {
  const f = byCode.get(code); if (!f) return;
  const s = F().st[code] || [0, 0];
  openSheet(nameOf(code), `<div class="fq-info">${flagImg(code, 'big')}
    <p class="muted" style="margin:10px 0 4px">${REGIONS[f[1]]}${f[2] ? ' · Gebiet' : ''}</p>
    ${SAME[code] ? `<p class="small muted">Führt offiziell die Flagge von ${esc(nameOf(SAME[code]))} und kommt deshalb im Quiz nicht vor.</p>` : TWIN[code] ? `<p class="small muted">Sieht fast genauso aus wie die Flagge von ${esc(nameOf(TWIN[code]))}.</p>` : ''}
    <p class="small">${s[0] + s[1] ? `${s[0]}× richtig, ${s[1]}× falsch${mastered(code) ? ' · gemeistert' : ''}` : 'Noch nicht im Quiz gehabt.'}</p>
    ${wrongs().includes(code) ? '<p class="small muted">Steht auf deiner Liste „Fehler üben“.</p>' : ''}</div>`);
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  const setOpt = patch => { F().opt = { ...opt(), ...patch }; save({ touch: false }); draw(); };
  on(el, 'click', '[data-freg]', (e, t) => setOpt({ region: t.dataset.freg }));
  on(el, 'click', '[data-flen]', (e, t) => setOpt({ len: t.dataset.flen === 'all' ? 'all' : Number(t.dataset.flen) }));
  on(el, 'change', '[data-fopt]', (e, t) => setOpt({ [t.dataset.fopt]: t.checked }));
  on(el, 'click', '[data-fmode]', (e, t) => { if (t.classList.contains('dis')) { toast('Noch keine Fehler zum Üben'); return; } start(t.dataset.fmode); window.scrollTo(0, 0); });
  on(el, 'click', '[data-fa]', (e, t) => { if (!G || G.answered) return; answer(t.dataset.fa === G.q.f[0], t.dataset.fa); });
  // Nach einer Antwort: irgendwo hintippen geht sofort weiter
  el.addEventListener('click', e => { if (sub === 'play' && G?.answered && G.go && !e.target.closest('[data-fquit]') && Date.now() - (G.at || 0) > 250) G.go(); });
  on(el, 'click', '[data-fquit]', () => { if (G && G.total && sub === 'play') finish(); else { stopTimers(); sub = 'home'; draw(); } });
  on(el, 'click', '[data-fagain]', () => start(G.mode));
  on(el, 'click', '[data-fhome]', () => { stopTimers(); sub = 'home'; draw(); window.scrollTo(0, 0); });
  on(el, 'click', '[data-flex]', () => { sub = 'lex'; lexR = opt().region; draw(); window.scrollTo(0, 0); });
  on(el, 'click', '[data-flr]', (e, t) => { lexR = t.dataset.flr; draw(); });
  on(el, 'click', '[data-finfo]', (e, t) => infoSheet(t.dataset.finfo));
  on(el, 'input', '#fq-lq', (e, t) => { lexQ = t.value; filterLex(el); });
  on(el, 'click', '[data-fskip]', () => { if (!G || G.answered) return; const inp = el.querySelector('#fq-in'); answer(false, inp?.value.trim() || ''); });
  on(el, 'click', '[data-fhint]', () => {
    if (!G || G.answered) return; const n = nameOf(G.q.f[0]), fb = el.querySelector('.fq-fb');
    if (fb) fb.innerHTML = `Tipp: beginnt mit <b>${esc(n[0])}</b>, ${n.replace(/[^A-Za-zÄÖÜäöüß]/g, '').length} Buchstaben`;
  });
  el.addEventListener('submit', e => {
    if (!e.target.matches('[data-ftype]')) return;
    e.preventDefault(); if (!G || G.answered) return;
    const v = el.querySelector('#fq-in')?.value || ''; if (!v.trim()) return;
    const c = G.q.f[0], exact = nameMatches(c, v), ok = exact || (!!TWIN[c] && nameMatches(TWIN[c], v));
    el.querySelector('#fq-in').classList.add(ok ? 'right' : 'wrong'); el.querySelector('#fq-in').readOnly = true;
    answer(ok, v.trim());
    if (ok && !exact) {
      el.querySelector('.fq-fb')?.insertAdjacentHTML('beforeend', ` · Gesucht war ${esc(nameOf(c))}, die Flaggen sind fast gleich.`);
      clearTimeout(advanceT); advanceT = setTimeout(() => G?.go?.(), 2200); // Zeit zum Lesen
    }
  });
}

// Tastatur: 1–4 wählt eine Antwort
addEventListener('keydown', e => {
  if (sub !== 'play' || !G || !viewEl?.isConnected) return;
  if (G.answered) { if ((e.key === 'Enter' || e.key === ' ') && G.go) { e.preventDefault(); G.go(); } return; }
  if (e.target.closest?.('input, textarea')) return;
  const n = Number(e.key); if (n >= 1 && n <= 4) viewEl.querySelectorAll('[data-fa]')[n - 1]?.click();
});
// Seite verlassen: Zeit-Timer anhalten
addEventListener('hashchange', () => { if (!location.hash.startsWith('#/flags')) { stopTimers(); if (sub === 'play') sub = 'home'; document.documentElement.classList.remove('fq-playing'); } });
