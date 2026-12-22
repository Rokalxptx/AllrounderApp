// Wochenrückblick: was du in den letzten 7 Tagen geschafft hast
import { state } from '../store.js';
import { esc, dkey, addDays, DOW, occurrenceStart, on } from '../util.js';
import { badge } from '../icons.js';
import { refresh } from '../app.js';
import { dayBalance, weekKey } from '../services/meals.js';
import { weekSpend, eur } from '../services/money.js';
import { goalOf } from '../services/habits.js';
import { depot } from '../services/stocks.js';

let back = 0; // Wochen zurück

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

export function render(el) {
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
      <div class="row nowrap"><button class="icon-btn lg" data-wk="1" aria-label="Woche davor">‹</button><button class="icon-btn lg" data-wk="-1" ${back ? '' : 'disabled'} aria-label="Woche danach">›</button></div></div>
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
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-wk]', (e, t) => { back = Math.max(0, back + Number(t.dataset.wk)); refresh(); });
}
