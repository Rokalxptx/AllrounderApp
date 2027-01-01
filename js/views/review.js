// Wochenrückblick: was du in den letzten 7 Tagen geschafft hast
import { state } from '../store.js';
import { esc, dkey, addDays, DOW, MONTHS, occurrenceStart, on, fmtNum } from '../util.js';
import { badge, icon } from '../icons.js';
import { toast } from '../ui.js';
import { yearStats, reviewYears } from '../services/yearreview.js';
import { MOODS } from './journal.js';
import { refresh } from '../app.js';
import { dayBalance, weekKey } from '../services/meals.js';
import { weekSpend, eur } from '../services/money.js';
import { goalOf } from '../services/habits.js';
import { depot } from '../services/stocks.js';

let back = 0; // Wochen zurück
let mode = 'week', year = null; // Jahr: null = das laufende (im Januar das letzte)

function stats(endOffset) {
  const end = addDays(new Date(), -7 * endOffset);
  const days = [...Array(7)].map((_, i) => addDays(end, i - 6));
  const keys = days.map(d => dkey(d));
  const todos = keys.map(k => state.todos.filter(t => t.done && t.doneAt && dkey(new Date(t.doneAt)) === k).length);
  const protein = keys.map(k => state.meals.plans[weekKey(new Date(k + 'T12:00'))] ? dayBalance(k).protein : 0);
  const water = keys.map(k => state.water.log[k] || 0);
  const habits = state.habits.map(h => ({ h, n: keys.filter(k => h.log?.[k]).length }));
  const trainings = (state.fitness?.sessions || []).filter(x => keys.includes(x.date)).length;
  const events = keys.reduce((a, k) => a + state.events.filter(e => occurrenceStart(e, k) === k).length, 0);
  const spend = weekSpend(keys);
  const study = keys.map(k => Object.values(state.study?.log?.[k] || {}).reduce((a, b) => a + b, 0));
  const focus = keys.reduce((a, k) => a + (state.focus?.sessions?.[k] || 0), 0);
  return { days, keys, todos, protein, water, habits, events, trainings, spend, study, focus };
}

const hm = m => m >= 60 ? `${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}` : `${m} Min.`;
const sum = a => a.reduce((x, y) => x + y, 0);

function bars(vals, goal, unit, tone) {
  if (!vals.some(v => v)) return '<div class="empty">In dieser Woche nichts eingetragen.</div>'; // leere Achsen sagen nichts
  const max = Math.max(goal || 0, ...vals, 1);
  return `<div class="bars">${vals.map((v, i) => `<div class="b"><span class="v">${v || ''}</span><i class="${tone}" style="height:${Math.round(v / max * 100)}%"></i></div>`).join('')}
    ${goal ? `<em style="bottom:${Math.round(goal / max * 100)}%"><span>Ziel ${goal}${unit}</span></em>` : ''}</div>`;
}

function buildLines(s, prev, now = true) {
  const td = sum(s.todos), tdPrev = sum(prev.todos);
  const wAvg = Math.round(sum(s.water) / 7 * 10) / 10;
  const goalDays = s.protein.filter(p => p >= state.meals.goalProtein).length;
  const best = [...s.habits].sort((a, b) => b.n / goalOf(b.h) - a.n / goalOf(a.h))[0];
  const lines = [];
  if (td) lines.push(`Du hast <b>${td} Aufgabe${td > 1 ? 'n' : ''}</b> erledigt${tdPrev ? (td > tdPrev ? ', mehr als in der Woche davor' : td === tdPrev ? ', genauso viele wie in der Woche davor' : ', etwas weniger als in der Woche davor') : ''}.`);
  if (s.trainings) lines.push(`Du hast <b>${s.trainings}× trainiert</b>${prev.trainings ? (s.trainings >= prev.trainings ? ', mindestens so oft wie in der Woche davor' : ', etwas seltener als in der Woche davor') : ''}.`);
  if (goalDays) lines.push(`An <b>${goalDays} von 7 Tagen</b> hast du dein Proteinziel erreicht.`);
  if (best?.n) lines.push(`Am besten lief „${esc(best.h.name)}“ mit <b>${goalOf(best.h) === 7 ? `${best.n} von 7 Tagen` : `${best.n}-mal bei einem Ziel von ${goalOf(best.h)}-mal`}</b>.`);
  const stu = sum(s.study), stuPrev = sum(prev.study);
  if (stu) lines.push(`Du hast <b>${hm(stu)}</b> gelernt${stuPrev ? (stu === stuPrev ? ', genauso viel wie in der Woche davor' : stu > stuPrev ? ', mehr als in der Woche davor' : ', weniger als in der Woche davor') : ''}.`);
  if (s.focus) lines.push(`<b>${s.focus} Fokus-Runde${s.focus === 1 ? '' : 'n'}</b> mit dem Timer.`);
  const sp = sum(s.spend), spPrev = sum(prev.spend);
  if (sp) lines.push(`Du hast <b>${eur(sp)}</b> ausgegeben${spPrev ? (Math.abs(sp - spPrev) < 0.005 ? ', genauso viel wie in der Woche davor' : sp < spPrev ? `, ${eur(spPrev - sp)} weniger als in der Woche davor` : `, ${eur(sp - spPrev)} mehr als in der Woche davor`) : ''}.`);
  if (wAvg) lines.push(`Im Schnitt <b>${String(wAvg).replace('.', ',')} Gläser</b> Wasser am Tag.`);
  const dp = now ? depotWeek() : null; // Kurse gibt es nur für die laufende Woche
  if (dp != null) lines.push(`Dein Depot hat sich in den letzten 7 Tagen um <b class="${dp >= 0 ? 'up' : 'down'}">${dp >= 0 ? '+' : '−'}${Math.abs(dp).toFixed(1).replace('.', ',')} %</b> entwickelt.`);
  if (!lines.length) lines.push('Für diese Woche gibt es noch nicht viel zu zeigen. Hake Aufgaben, Mahlzeiten und Gewohnheiten ab, dann füllt sich der Rückblick von selbst.');
  return { lines, stu, sp };
}
// Depot-Entwicklung der letzten 7 Tage (gewichtet nach Wert)
function depotWeek() {
  const d = depot(); if (!d.pos.length) return null;
  let now = 0, then = 0;
  for (const p of d.pos) { const w = state.stocks.quotes[p.sym]?.weekPct; if (w == null) continue; now += p.value; then += p.value / (1 + w / 100); }
  return then ? (now / then - 1) * 100 : null;
}
// Karte für die Startseite (sonntags und montags)
export function weekCard() {
  const wd = new Date().getDay();
  if (wd !== 0 && wd !== 1) return '';
  const { lines } = buildLines(stats(0), stats(1));
  return `<section class="card week-card" data-card="review"><div class="card-head"><h2>${badge('chart', 'green')}Deine Woche</h2><a href="#/review">Rückblick</a></div>
    ${lines.slice(0, 5).map(l => `<p class="small" style="margin:0 0 6px">${l}</p>`).join('')}</section>`;
}

// ---------- Jahr ----------
const defYear = () => { const d = new Date(), y = d.getFullYear() - (d.getMonth() === 0 ? 1 : 0); return reviewYears().includes(y) ? y : d.getFullYear(); };
const plural = (n, one, many) => `${fmtNum(n, 0)} ${n === 1 ? one : many}`;
const kg = n => fmtNum(n, 1);
// Die Sätze des Jahres, auch zum Teilen (html = false: ohne Auszeichnung)
function yearLines(y) {
  const b = x => `<b>${x}</b>`, L = [];
  if (y.todos.n) L.push(['check', 'green', `${b(plural(y.todos.n, 'Aufgabe', 'Aufgaben'))} erledigt${y.todos.n > 11 && y.todos.top != null ? `, die meisten im ${MONTHS[y.todos.top]}` : ''}.`]);
  if (y.goals.n) L.push(['goal', 'green', `${b(`${y.goals.done.length} von ${y.goals.n} Zielen`)} erreicht${y.goals.done.length ? `: ${y.goals.done.slice(0, 3).map(esc).join(', ')}${y.goals.done.length > 3 ? ' und mehr' : ''}` : ''}.`]);
  if (y.trainings.n) L.push(['dumbbell', 'indigo', `${b(plural(y.trainings.n, 'Training', 'Trainings'))}${y.trainings.n > 11 && y.trainings.top != null ? `, am fleißigsten im ${MONTHS[y.trainings.top]}` : ''}.`]);
  if (y.weight && y.weight.from !== y.weight.to) L.push(['target', 'teal', `Gewicht von ${kg(y.weight.from)} auf ${b(`${kg(y.weight.to)} kg`)}.`]);
  if (y.habits.best) L.push(['habit', 'teal', `Beste Gewohnheit: „${esc(y.habits.best.name)}“ an ${b(plural(y.habits.best.n, 'Tag', 'Tagen'))}.`]);
  if (y.journal.mood) L.push(['journal', 'amber', `Stimmung im Schnitt ${b(MOODS.find(m => m[0] === Math.round(y.journal.mood))[1])} (${fmtNum(y.journal.mood, 1)} von 5)${y.journal.best != null ? `, am besten im ${MONTHS[y.journal.best]}` : ''}.`]);
  if (y.journal.n) L.push(['note', 'amber', `${b(plural(y.journal.n, 'Tag', 'Tage'))} im Tagebuch${y.journal.streak > 2 ? `, bis zu ${y.journal.streak} in Folge` : ''}${y.journal.topTag ? `. Häufigstes Stichwort: ${esc(y.journal.topTag.name)}` : ''}.`]);
  if (y.study) L.push(['grad', 'indigo', `${b(hm(y.study))} gelernt.`]);
  if (y.focus) L.push(['clock', 'red', `${b(plural(y.focus, 'Fokus-Runde', 'Fokus-Runden'))} mit dem Timer.`]);
  if (y.water) L.push(['drop', 'cyan', `${b(`${fmtNum(y.water, 0)} Liter`)} Wasser getrunken.`]);
  if (y.media) L.push(['tv', 'pink', `${b(plural(y.media, 'Titel', 'Titel'))} bei Anime und Serien eingetragen.`]);
  if (y.money.n) L.push(['wallet', 'green', `${b(eur(y.money.n, 0))} ausgegeben, im Schnitt ${eur(y.money.avg, 0)} im Monat${y.money.topCat ? `. Am meisten für ${esc(y.money.topCat.name)} (${eur(y.money.topCat.sum, 0)})` : ''}.`, true]);
  return L;
}
const monthBars = (vals, tone) => `<div class="bars y12">${vals.map(v => `<div class="b"><span class="v">${v ? fmtNum(v, 0) : ''}</span><i class="${tone}" style="height:${Math.round(v / Math.max(...vals, 1) * 100)}%"></i></div>`).join('')}</div>
  <div class="bars-x y12">${MONTHS.map(m => `<span>${m[0]}</span>`).join('')}</div>`;
const modeSeg = () => `<div class="seg full" style="margin-bottom:14px">${[['week', 'Woche'], ['year', 'Jahr']].map(([k, l]) => `<button data-rmode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;

function yearView() {
  const list = reviewYears(), y = list.includes(year) ? year : defYear(), i = list.indexOf(y), s = yearStats(y), lines = yearLines(s);
  const running = y === new Date().getFullYear();
  return `<div class="page-head"><div><h1>Dein Jahr ${y}</h1><p class="sub">${running ? 'Bis heute' : 'Das ganze Jahr'}</p></div>
      ${list.length < 2 ? '' : `<div class="row nowrap"><button class="icon-btn lg" data-ry="${list[i - 1] || ''}" ${i > 0 ? '' : 'disabled'} aria-label="Jahr davor">${icon('left', 18)}</button><button class="icon-btn lg" data-ry="${list[i + 1] || ''}" ${i < list.length - 1 ? '' : 'disabled'} aria-label="Jahr danach">${icon('right', 18)}</button></div>`}</div>
    ${modeSeg()}
    ${lines.length ? `<section class="card"><ul class="list year-lines">${lines.map(([ic, tone, t]) => `<li>${badge(ic, tone)}<span class="grow">${t}</span></li>`).join('')}</ul>
      <button class="btn ghost" data-ryshare="${y}" style="margin-top:12px">${icon('share', 16)} Teilen (ohne Ausgaben)</button></section>
    <div class="grid cols-2" style="margin-top:14px">
      ${s.todos.n ? `<section class="card"><div class="card-head"><h2>${badge('check', 'green')}Aufgaben pro Monat</h2></div>${monthBars(s.todos.months, 'g')}</section>` : ''}
      ${s.trainings.n ? `<section class="card"><div class="card-head"><h2>${badge('dumbbell', 'indigo')}Trainings pro Monat</h2></div>${monthBars(s.trainings.months, 'b')}</section>` : ''}
      ${s.money.n ? `<section class="card"><div class="card-head"><h2>${badge('wallet', 'green')}Ausgaben pro Monat</h2><span class="muted small">in €</span></div>${monthBars(s.money.months, 'a')}</section>` : ''}
    </div>
    <p class="small muted" style="margin:12px 2px 0">Gezählt wird, was in der App gespeichert ist. Gelöschte Aufgaben fehlen.</p>`
    : '<section class="card"><div class="empty">Für dieses Jahr ist noch nichts gespeichert.</div></section>'}`;
}
// Karte für die Startseite: rund um den Jahreswechsel
export function yearCard() {
  const d = new Date(), m = d.getMonth(), t = d.getDate();
  if (!(m === 11 && t >= 27 || m === 0 && t <= 6)) return '';
  const y = d.getFullYear() - (m === 0 ? 1 : 0), lines = yearLines(yearStats(y));
  if (lines.length < 2) return '';
  return `<section class="card week-card" data-card="review"><div class="card-head"><h2>${badge('sparkle', 'amber')}Dein Jahr ${y}</h2><a href="#/review?y=${y}">Rückblick</a></div>
    ${lines.slice(0, 4).map(([, , t2]) => `<p class="small" style="margin:0 0 6px">${t2}</p>`).join('')}</section>`;
}

function bindMode(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-wk]', (e, t) => { back = Math.max(0, back + Number(t.dataset.wk)); refresh(); });
  on(el, 'click', '[data-rmode]', (e, t) => { mode = t.dataset.rmode; refresh(); });
  on(el, 'click', '[data-ry]', (e, t) => { year = Number(t.dataset.ry) || null; refresh(); });
  on(el, 'click', '[data-ryshare]', async (e, t) => {
    const tmp = document.createElement('div');
    const text = `Mein Jahr ${t.dataset.ryshare}\n` + yearLines(yearStats(Number(t.dataset.ryshare))).filter(l => !l[3]).map(l => { tmp.innerHTML = l[2]; return `• ${tmp.textContent}`; }).join('\n');
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('In die Zwischenablage kopiert'); }
    } catch { /* abgebrochen */ }
  });
}

let fromLink = '';
export function render(el) {
  // Von der Startseite direkt zum Jahr (#/review?y=2026), einmal je Aufruf
  const link = location.hash.match(/[?&]y=(\d{4})/)?.[1] || '';
  if (link && link !== fromLink) { mode = 'year'; year = Number(link); }
  fromLink = link;
  bindMode(el);
  if (mode === 'year') { el.innerHTML = yearView(); return; }
  const s = stats(back), prev = stats(back + 1);
  const dayLbl = `<div class="bars-x">${s.days.map(d => `<span>${DOW[(d.getDay() + 6) % 7]}</span>`).join('')}</div>`;
  const td = sum(s.todos), tdPrev = sum(prev.todos);
  const pAvg = Math.round(sum(s.protein) / 7), wAvg = Math.round(sum(s.water) / 7 * 10) / 10;
  const goalDays = s.protein.filter(p => p >= state.meals.goalProtein).length;
  const delta = (a, b) => b && a === b ? '<span class="small muted">wie in der Vorwoche</span>' : b ? `<span class="${a >= b ? 'up' : 'down'} small">${a >= b ? '▲' : '▼'} ${Math.abs(a - b)} zur Vorwoche</span>` : '';
  const fmt = d => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  const { lines, stu, sp } = buildLines(s, prev, !back);
  el.innerHTML = `
    <div class="page-head"><div><h1>Rückblick</h1><p class="sub">${fmt(s.days[0])} – ${fmt(s.days[6])}</p></div>
      <div class="row nowrap"><button class="icon-btn lg" data-wk="1" aria-label="Woche davor">${icon('left', 18)}</button><button class="icon-btn lg" data-wk="-1" ${back ? '' : 'disabled'} aria-label="Woche danach">${icon('right', 18)}</button></div></div>
    ${modeSeg()}
    <section class="card review-sum" style="margin-bottom:14px">${lines.map(l => `<p>${l}</p>`).join('')}</section>
    <div class="kpi-tiles">
      <div class="card"><div class="meta">Erledigt</div><div class="kpi">${td}</div>${delta(td, tdPrev)}</div>
      <div class="card"><div class="meta">Ø Protein</div><div class="kpi">${pAvg} g</div><span class="small muted">Ziel ${state.meals.goalProtein} g</span></div>
      <div class="card"><div class="meta">Trainings</div><div class="kpi">${s.trainings}</div>${delta(s.trainings, prev.trainings)}</div>
      <div class="card"><div class="meta">Ø Wasser</div><div class="kpi">${String(wAvg).replace('.', ',')}</div><span class="small muted">Gläser am Tag</span></div>
    </div>
    <div class="grid cols-2" style="margin-top:14px">
      <section class="card"><div class="card-head"><h2>${badge('check', 'green')}Erledigte Aufgaben</h2></div>${bars(s.todos, 0, '', 'g')}${dayLbl}</section>
      <section class="card"><div class="card-head"><h2>${badge('utensils', 'orange')}Protein gegessen</h2></div>${bars(s.protein, state.meals.goalProtein, ' g', 'a')}${dayLbl}</section>
      <section class="card"><div class="card-head"><h2>${badge('drop', 'blue')}Wasser</h2></div>${bars(s.water, state.water.goal, '', 'b')}${dayLbl}</section>
      ${stu ? `<section class="card"><div class="card-head"><h2>${badge('grad', 'indigo')}Lernzeit</h2><span class="muted small">${hm(stu)}</span></div>${bars(s.study, 0, '', 'b')}${dayLbl}</section>` : ''}
      ${sp ? `<section class="card"><div class="card-head"><h2>${badge('wallet', 'green')}Ausgaben</h2><span class="muted small">${eur(sp)}</span></div>${bars(s.spend.map(v => Math.round(v)), 0, '', 'g')}${dayLbl}</section>` : ''}
      <section class="card"><div class="card-head"><h2>${badge('habit', 'teal')}Gewohnheiten</h2></div>
        ${s.habits.length ? `<ul class="list">${s.habits.map(({ h, n }) => `<li><div class="grow"><div class="title">${esc(h.name)}</div><div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, Math.round(n / goalOf(h) * 100))}%"></i></div></div><span class="muted small">${n}/${goalOf(h)}</span></li>`).join('')}</ul>` : '<div class="empty">Noch keine Gewohnheiten. <a href="#/habits">Anlegen</a></div>'}
      </section>
    </div>`;
}
