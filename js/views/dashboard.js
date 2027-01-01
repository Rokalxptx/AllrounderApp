import { state, save } from '../store.js';
import { esc, today, occursOn, fmtNum, timeAgo, on, dkey, addDays, relDay, fmtDate, nextOccurrence, daysUntil, DOW } from '../util.js';
import { holidayOn, nextHoliday } from '../services/holidays.js';
import { currentSeason, SEASONS } from '../seasons.js';
import { getWeather, peekWeather, wxIcon, wxText, fromToday, usingDefault } from '../services/weather.js';
import { todaysMeals, dayBalance, isEaten, toggleEaten } from '../services/meals.js';
import { senderName } from '../services/gmail.js';
import { refresh, quickAddType } from '../app.js';
import { openSheet, longPress, actionMenu, toast } from '../ui.js';
import { weekCard } from './review.js';
import { briefingHtml } from './briefingCard.js';
import { icon, badge } from '../icons.js';
import { paintSky, sunAltitude, wxArt } from '../sky.js';
import { openRecipe } from './meals.js';
import { editEvent, eventMenu } from './calendar.js';
import { toggleTodo, snoozeTodo } from './todos.js';
import { habitIcon } from './habits.js';
import { buildBriefing } from '../services/briefing.js';
import { myEarnings, earnTimeTxt } from '../services/stocks.js';
import { topNews, newsFeed, NEWS_LABELS } from '../services/news.js';
import { F, plannedFor, sessionOn, weekSessions, latestBody } from '../services/fitness.js';
import { muscleTags } from './exercises.js';
import { monthSummary, eur, M, nextCharge } from '../services/money.js';
import { upcoming as upcomingBdays, bdaysOn, turning } from '../services/birthdays.js';
import { G, pct, yearProgress } from '../services/goals.js';
import { expiringSoon } from '../services/pantry.js';
import { upcomingExams, ST, weekTotal, fmtMin, plan } from '../services/study.js';

function greeting() {
  const h = new Date().getHours();
  const cs = currentSeason(), season = SEASONS[cs];
  // „Guten Rutsch“ nur bis Silvester, ab Neujahr „Frohes neues Jahr“
  if (cs === 'newyear' && new Date().getMonth() === 0) return 'Frohes neues Jahr';
  if (season.greet) return season.greet;
  if (h < 5) return 'Gute Nacht';
  if (h < 11) return 'Guten Morgen';
  if (h < 17) return 'Hallo';
  if (h < 22) return 'Guten Abend';
  return 'Gute Nacht';
}

export function eventsOn(k) {
  return state.events.filter(e => occursOn(e, k)).sort((a, b) => (a.allDay ? '' : a.time || '').localeCompare(b.allDay ? '' : b.time || ''));
}

// Morgen-Briefing: der Tag in ein paar Sätzen
function briefCard() {
  const h = new Date().getHours();
  const evening = h >= 17;
  const k = evening ? dkey(addDays(new Date(), 1)) : today();
  const nowHm = new Date().toTimeString().slice(0, 5);
  const evs = eventsOn(k).filter(e => evening || e.allDay || !e.time || (e.endTime || e.time) >= nowHm);
  const tds = state.todos.filter(t => !t.done && (evening ? t.due === k : (!t.due || t.due <= k)));
  const over = state.todos.filter(t => !t.done && t.due && t.due < today()).length;
  const important = tds.filter(t => t.priority === 3).slice(0, 2);
  const title = h < 11 ? 'Dein Morgen-Briefing' : evening ? 'Ausblick auf morgen' : 'Dein Tag im Überblick';
  const lines = [];
  lines.push(`<li id="brief-wx">${icon('cloudsun', 16)}<span class="skel" aria-label="Wetter wird geladen"></span></li>`);
  const first = evs.find(e => !e.allDay && e.time);
  lines.push(`<li>${icon('calendar', 16)}<span>${evs.length ? `<b>${evs.length} Termin${evs.length > 1 ? 'e' : ''}</b>${first ? `, ${evening ? 'der erste' : 'als Nächstes'} um ${esc(first.time)}: ${esc(first.title)}` : `: ${esc(evs[0].title)}`}.` : `Keine Termine ${evening ? 'morgen' : 'mehr heute'}.`}</span></li>`);
  lines.push(`<li>${icon('check', 16)}<span>${tds.length ? `<b>${tds.length} Aufgabe${tds.length > 1 ? 'n' : ''}</b> ${evening ? 'für morgen' : 'offen'}${over ? `, davon ${over} überfällig` : ''}.${important.length ? ` Wichtig: ${important.map(t => esc(t.title)).join(', ')}.` : ''}` : evening ? 'Für morgen ist keine Aufgabe fällig.' : 'Keine offenen Aufgaben. Stark!'}</span></li>`);
  const f = F();
  if (f.workouts.length) {
    const d = evening ? addDays(new Date(), 1) : new Date();
    const w = plannedFor(d), done = !evening && sessionOn(today());
    lines.push(`<li>${icon('dumbbell', 16)}<span>${done ? `Training „${esc(done.name)}“ erledigt.` : w ? `Training ${evening ? 'morgen' : 'heute'}: <a href="#/fitness"><b>${esc(w.name)}</b></a>.` : `${evening ? 'Morgen' : 'Heute'} ist Ruhetag.`}</span></li>`);
  }
  const ex = upcomingExams(14);
  if (ex.length) { const e = ex[0], n = daysUntil(e.examDate); lines.push(`<li>${icon('grad', 16)}<span>Klausur <a href="#/study"><b>${esc(e.name)}</b></a> ${n === 0 ? `heute${e.examTime ? ` um ${esc(e.examTime)}` : ''}${e.room ? ` in ${esc(e.room)}` : ''}. Viel Erfolg!` : n === 1 ? `morgen${e.examTime ? ` um ${esc(e.examTime)}` : ''}.` : `in ${n} Tagen.`}${ex.length > 1 ? ` Danach: ${ex.slice(1, 3).map(x => esc(x.name)).join(', ')}.` : ''}</span></li>`); }
  if (!evening) {
    const todo = ST().subjects.map(x => ({ x, p: plan(x) })).filter(y => y.p?.perDay && y.p.todayMin < y.p.perDay && y.p.left > 0);
    if (todo.length) lines.push(`<li>${icon('target', 16)}<span>Heute lernen: <a href="#/study">${todo.slice(0, 3).map(y => `${esc(y.x.name)} ${fmtMin(y.p.perDay - y.p.todayMin)}`).join(', ')}</a>.</span></li>`);
  }
  const bd = bdaysOn(k);
  if (bd.length) lines.push(`<li>${icon('cake', 16)}<span><a href="#/birthdays"><b>${bd.map(x => esc(x.name)).join(', ')}</b></a> ${bd.length > 1 ? 'haben' : 'hat'} ${evening ? 'morgen' : 'heute'} Geburtstag${bd.length === 1 && turning(bd[0]) ? ` (wird ${turning(bd[0])})` : ''}.</span></li>`);
  const charges = M().subs.filter(x => nextCharge(x) === k);
  if (charges.length) lines.push(`<li>${icon('repeat', 16)}<span>${evening ? 'Morgen' : 'Heute'} abgebucht: <a href="#/money">${charges.map(x => `${esc(x.name)} ${eur(x.amount)}`).join(', ')}</a>.</span></li>`);
  const exp = expiringSoon(evening ? 2 : 1);
  if (exp.length) lines.push(`<li>${icon('pantry', 16)}<span>Bald verbrauchen: <a href="#/pantry">${exp.slice(0, 3).map(i => esc(i.name)).join(', ')}${exp.length > 3 ? ` und ${exp.length - 3} weitere` : ''}</a>.</span></li>`);
  const b = buildBriefing();
  const dax = state.stocks.quotes['^GDAXI'];
  { // Quartalszahlen deiner Aktien am betreffenden Tag
    const day = evening ? dkey(addDays(new Date(), 1)) : dkey();
    const er = myEarnings(2).filter(e => e.date === day);
    if (er.length) lines.push(`<li>${icon('calendar', 16)}<span>Quartalszahlen ${evening ? 'morgen' : 'heute'}: ${er.slice(0, 3).map(e => `<a href="#/stocks?s=${encodeURIComponent(e.sym)}"><b>${esc(state.stocks.quotes[e.sym]?.name || e.sym)}</b></a>${e.time ? ` ${earnTimeTxt(e.time)}` : ''}`).join(', ')}.</span></li>`);
  }
  if (b.items.length) lines.push(`<li>${icon('trend', 16)}<span>Börse: <a href="#/stocks">${esc(b.headline)}</a>${dax ? `, DAX <b class="${dax.pct >= 0 ? 'up' : 'down'}">${dax.pct >= 0 ? '+' : '−'}${fmtNum(Math.abs(dax.pct))} %</b>` : ''}.</span></li>`);
  const news = topNews(3);
  return `<section class="card brief-day" data-card="brief">
    <div class="card-head"><h2>${badge(h < 11 ? 'sunrise' : evening ? 'moon' : 'sun', 'amber')}${title}</h2><span class="muted small">${esc(new Date(k + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }))}</span></div>
    <ul class="brief-list">${lines.join('')}</ul>
    ${news.length ? `<div class="group-label">Schlagzeilen</div><ul class="brief-list news-mini">${news.map(n => `<li>${icon('news', 16)}<a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.title)}</a></li>`).join('')}</ul><div class="small" style="margin-top:6px"><a href="#/news" style="font-weight:600;text-decoration:none">Alle News ${icon('right', 13)}</a></div>` : ''}
  </section>`;
}

function fitnessCard() {
  const f = F();
  const b = latestBody();
  if (!f.workouts.length) return `<section class="card" data-card="fitness"><div class="card-head"><h2>${badge('dumbbell', 'indigo')}Fitness</h2><a href="#/fitness">Öffnen</a></div>
    <div class="empty empty-cta">Noch kein Trainingsplan. In einer Minute eingerichtet.<a class="btn ghost sm" href="#/fitness">Plan wählen</a></div></section>`;
  const done = sessionOn(today()), w = plannedFor();
  const week = weekSessions();
  return `<section class="card" data-card="fitness"><div class="card-head"><h2>${badge('dumbbell', 'indigo')}Fitness</h2><a href="#/fitness">Öffnen</a></div>
    <div class="row nowrap" style="gap:10px;margin-bottom:10px"><div class="grow"><div class="meta">Heute</div><div class="title" style="font-weight:600">${done ? `${esc(done.name)} erledigt` : w ? esc(w.name) : 'Ruhetag'}</div>${!done && w ? muscleTags(w.exercises) : ''}</div>
      ${!done && w ? `<a class="btn sm" href="#/fitness">Starten</a>` : done ? `<span class="chip green">${icon('check', 13)} Erledigt</span>` : ''}</div>
    <div class="fweek mini">${week.map(({ k: d, s }, i) => `<div class="fday ${s ? 'done' : ''} ${d === today() ? 'today' : ''}"><span class="meta">${DOW[i]}</span><span class="dot-lg">${s ? icon('check', 12) : ''}</span></div>`).join('')}</div>
    ${b?.weight ? `<div class="small muted" style="margin-top:8px">Gewicht ${fmtNum(b.weight, Number.isInteger(b.weight) ? 0 : 1)} kg · eingetragen ${esc(relDay(b.date))}</div>` : ''}
  </section>`;
}

function moneyCard() {
  const s = monthSummary();
  const nexts = M().subs.map(x => ({ x, d: nextCharge(x) })).filter(y => y.d && daysUntil(y.d) <= 7).sort((a, b) => a.d.localeCompare(b.d));
  const used = s.budget ? Math.min(100, (s.total + s.pendingSubs) / s.budget * 100) : 0;
  return `<section class="card" data-card="money"><div class="card-head"><h2>${badge('wallet', 'green')}Finanzen</h2><a href="#/money">Öffnen</a></div>
    <div class="money-mini"><span class="kpi">${eur(s.total)}</span><span class="small muted">im ${esc(new Date().toLocaleDateString('de-DE', { month: 'long' }))}${s.budget ? ` von ${eur(s.budget, 0)}` : ''}</span></div>
    ${s.budget ? `<div class="bar budget ${s.left < 0 ? 'over' : used > 85 ? 'warn' : ''}" style="margin-top:8px"><i style="width:${used}%"></i></div>
      <div class="small muted" style="margin-top:6px">${s.left < 0 ? `<b style="color:var(--bad)">${eur(-s.left)} drüber</b>` : `Noch ${eur(s.left)} frei · ${eur(s.perDay, 0)} pro Tag`}</div>` : ''}
    ${nexts.length ? `<div class="group-label">Nächste Abbuchungen</div><ul class="list">${nexts.slice(0, 3).map(({ x, d }) => `<li>${badge('repeat', 'violet')}<span class="grow title">${esc(x.name)}</span><span class="meta">${esc(relDay(d))}</span><b>${eur(x.amount)}</b></li>`).join('')}</ul>` : ''}
    <a class="btn ghost sm" href="#/money" style="margin-top:10px">${icon('plus', 15)} Ausgabe erfassen</a>
  </section>`;
}

function studyCard() {
  const links = ST().links, ex = upcomingExams()[0], wk = weekTotal();
  if (!links.length && !ST().subjects.length) return '';
  return `<section class="card" data-card="study"><div class="card-head"><h2>${badge('grad', 'indigo')}Studium</h2><a href="#/study">Öffnen</a></div>
    ${ex ? `<div class="row nowrap" style="gap:10px;margin-bottom:10px"><div class="grow"><div class="meta">Nächste Klausur</div><div class="title" style="font-weight:600">${esc(ex.name)}</div></div><span class="chip ${daysUntil(ex.examDate) <= 7 ? 'red' : ''}">${daysUntil(ex.examDate) === 0 ? 'heute' : `in ${daysUntil(ex.examDate)} Tagen`}</span></div>` : ''}
    ${ST().subjects.length ? `<div class="small muted" style="margin-bottom:10px">Diese Woche gelernt: <b style="color:var(--text)">${fmtMin(wk)}</b></div>` : ''}
    <div class="row">${links.slice(0, 2).map(l => `<a class="btn sm" href="${esc(/^https:\/\//i.test(l.url) ? l.url : '#')}" target="_blank" rel="noopener">${icon('grad', 15)} ${esc(l.name)}</a>`).join('')}</div>
  </section>`;
}

function goalsCard() {
  const y = new Date().getFullYear();
  const open = G().filter(g => g.year === y && !g.done).sort((a, b) => pct(b) - pct(a));
  const all = G().filter(g => g.year === y);
  if (!all.length) return '';
  const yp = yearProgress(y);
  return `<section class="card" data-card="goals"><div class="card-head"><h2>${badge('goal', 'green')}Ziele ${y}</h2><a href="#/goals">${all.length - open.length} / ${all.length} erreicht</a></div>
    ${open.length ? `<ul class="list">${open.slice(0, 4).map(g => `<li><a href="#/goals" class="grow" style="text-decoration:none;color:inherit"><div class="row nowrap"><span class="grow title">${esc(g.title)}</span><span class="meta">${g.kind === 'count' ? `${Math.round(pct(g) * 100)} %` : 'offen'}</span></div>
      ${g.kind === 'count' ? `<div class="bar goal-bar thin"><i style="width:${pct(g) * 100}%"></i><em style="left:${yp * 100}%"></em></div>` : ''}</a></li>`).join('')}</ul>` : '<div class="empty">Alle Ziele erreicht. Stark!</div>'}
  </section>`;
}

function newsCard() {
  const f = newsFeed();
  const items = (f?.cats?.top?.length ? f.cats.top : topNews(5)).slice(0, 4);
  return `<section class="card" data-card="news"><div class="card-head"><h2>${badge('news', 'red')}News</h2><a href="#/news">Alle</a></div>
    ${items.length ? `<ul class="list">${items.map(n => `<li><a class="grow news-link" href="${esc(n.url)}" target="_blank" rel="noopener"><div class="title">${esc(n.title)}</div><div class="meta">${esc(n.source || '')}${n.datetime ? ` · ${timeAgo(n.datetime)}` : ''}</div></a></li>`).join('')}</ul>` : '<div class="empty">News werden geladen …</div>'}
  </section>`;
}

// Erinnerung, die Daten zu sichern (nur ohne Sync und wenn schon etwas drin ist)
function backupHint() {
  const s = state.settings, DAY = 864e5;
  if (localStorage.getItem('hub.sync')?.includes('gistId')) return '';
  const items = state.todos.length + state.events.length + state.notes.length + state.shopping.length;
  if (items < 8) return '';
  const last = Math.max(s.lastBackup || 0, s.backupHintSnooze || 0);
  if (Date.now() - last < 30 * DAY) return '';
  return `<section class="card hint-card" style="margin-bottom:14px">${badge('download', 'violet')}<div class="grow"><b>Sichere deine Daten</b><div class="small muted">Alles liegt nur auf diesem Gerät. Ein Backup oder der Sync schützt vor Verlust, z. B. bei einem neuen Handy.</div>
    <div class="row" style="margin-top:8px"><a class="btn sm" href="#/settings">Jetzt sichern</a><button class="btn plain sm" data-snooze>Später</button></div></div></section>`;
}

export function render(el) {
  const k = today();
  const s = state.settings;
  const events = eventsOn(k);
  const openTodos = state.todos.filter(t => !t.done && (!t.due || t.due <= k)).sort((a, b) => (b.priority || 0) - (a.priority || 0)).slice(0, 6);
  const shopOpen = state.shopping.filter(i => !i.done);
  const meals = todaysMeals();
  const protein = meals.reduce((a, m) => a + m.recipe.protein, 0);
  const bal = dayBalance(k);
  const mails = state.mail.messages.filter(m => m.score >= 2).slice(0, 4);
  const water = state.water.log[k] || 0;
  const season = SEASONS[currentSeason()];
  const dateStr = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const hol = holidayOn(k);
  const upcoming = [];
  for (let i = 1; i <= 6 && upcoming.length < 5; i++) {
    const dk = dkey(addDays(new Date(), i));
    for (const e of eventsOn(dk)) if (upcoming.length < 5) upcoming.push({ e, dk });
  }
  const countdowns = state.events.filter(e => e.countdown).map(e => ({ title: e.title, date: nextOccurrence(e) })).filter(x => x.date);
  const nh = nextHoliday();
  if (nh) countdowns.push({ title: nh.name, date: nh.date, holiday: true });
  for (const e of upcomingExams(60).slice(0, 3)) countdowns.push({ title: e.name, date: e.examDate, exam: true });
  for (const { b, date } of upcomingBdays(45).slice(0, 3)) countdowns.push({ title: b.name, date, bday: true, age: turning(b) });
  countdowns.sort((a, b) => a.date.localeCompare(b.date));

  const dp = dayProgress();
  const nowHm = new Date().toTimeString().slice(0, 5);
  const next = events.find(e => !e.allDay && e.time && (e.endTime || e.time) >= nowHm);
  const inMin = next ? (Number(next.time.slice(0, 2)) * 60 + Number(next.time.slice(3))) - (new Date().getHours() * 60 + new Date().getMinutes()) : null;
  const nextTxt = next ? (inMin <= 0 ? 'läuft gerade' : inMin < 60 ? `in ${inMin} Min.` : `in ${Math.floor(inMin / 60)} Std.${inMin % 60 >= 10 ? ` ${inMin % 60} Min.` : ''}`) : '';
  el.innerHTML = `
    <section class="hero">
      <div class="sky" id="sky"></div>
      <div class="row nowrap" style="align-items:flex-start"><p class="sub">${esc(dateStr)}</p><span class="spacer"></span><div class="wx" id="wx"></div></div>
      <h1>${esc(greeting())}${s.name ? ', ' + esc(s.name) : ''}</h1>
      ${next ? `<button class="next-up" data-ev="${next.id}">${icon('clock', 15)} <span><b>${esc(next.title)}</b> · ${esc(next.time)} Uhr · ${nextTxt}</span></button>` : ''}
      <div class="stats">
        ${dp.total ? ringHtml(dp) : ''}
        <a class="stat" href="#/calendar">${icon('calendar', 14)} ${events.length ? `${events.length} Termin${events.length > 1 ? 'e' : ''}` : 'Keine Termine'}</a>
        <a class="stat" href="#/todos">${icon('check', 14)} ${openTodos.length} offen</a>
        <a class="stat" href="#/meals">${icon('utensils', 14)} ${bal.protein} / ${state.meals.goalProtein} g Protein</a>
      </div>
      ${season.deco ? `<div class="deco">${icon(season.deco, 130)}</div>` : ''}
    </section>

    <div class="quick-actions">${[['todo', 'check', 'Aufgabe'], ['event', 'calendar', 'Termin'], ['shop', 'cart', 'Einkauf'], ['note', 'note', 'Notiz']].map(([k, ic, l]) => `<button type="button" data-qa="${k}">${badge(ic, k === 'todo' ? 'green' : k === 'shop' ? 'blue' : k === 'note' ? 'amber' : 'red')}${l}</button>`).join('')}</div>
    ${backupHint()}
    <div class="grid cols-2" id="dash-grid">
      ${briefCard()}
      ${weekCard()}
      ${fitnessCard()}
      ${newsCard()}
      ${moneyCard()}
      ${goalsCard()}
      ${studyCard()}
      <section class="card" data-card="today">
        <div class="card-head"><h2>${badge('calendar', 'red')}Heute</h2><a href="#/calendar">Kalender</a></div>
        ${hol ? `<div class="chip green" style="margin-bottom:8px">${esc(hol.name)}</div>` : ''}
        ${events.length ? `<ul class="list">${events.map(e => `
          <li data-ev="${e.id}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')}"></span>
            <div class="grow"><div class="title">${esc(e.title)}</div><div class="meta">${e.allDay ? 'Ganztägig' : esc(e.time || '') + (e.endTime ? '–' + esc(e.endTime) : '') + ' Uhr'}</div></div></li>`).join('')}</ul>`
          : '<div class="empty">Keine Termine heute.</div>'}
        ${upcoming.length ? `<div class="group-label">Demnächst</div><ul class="list">${upcoming.map(({ e, dk }) => `
          <li data-ev="${e.id}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')};opacity:.55"></span>
            <div class="grow"><div class="title">${esc(e.title)}</div><div class="meta">${esc(relDay(dk))}${e.allDay || !e.time ? '' : ' · ' + esc(e.time) + ' Uhr'}</div></div></li>`).join('')}</ul>` : ''}
      </section>

      <section class="card" data-card="todos">
        <div class="card-head"><h2>${badge('check', 'green')}Aufgaben</h2><a href="#/todos">Alle</a></div>
        ${openTodos.length ? `<ul class="list">${openTodos.map(t => `
          <li><input type="checkbox" class="check" data-todo="${t.id}">
            <div class="grow"><div class="title">${esc(t.title)}</div>${t.due && t.due < k ? '<div class="meta" style="color:var(--bad)">überfällig</div>' : ''}</div>
            ${t.priority === 3 ? '<span class="chip red">Hoch</span>' : ''}<button class="snooze" data-later="${t.id}" aria-label="Auf morgen verschieben">Morgen</button></li>`).join('')}</ul>`
          : '<div class="empty">Alles erledigt.</div>'}
      </section>

      <section class="card" data-card="meals">
        <div class="card-head"><h2>${badge('utensils', 'orange')}Essen heute</h2><a href="#/meals">Öffnen</a></div>
        <ul class="list">${meals.map(m => `
          <li data-recipe="${m.recipe.id}" style="cursor:pointer">${badge(m.slot.icon, m.slot.tone)}
            <div class="grow"><div class="meta">${esc(m.slot.label)}</div><div class="title">${esc(m.recipe.name)}</div></div>
            <span class="chip">${m.recipe.protein} g</span>
            <input type="checkbox" class="check" data-eat="${m.slot.key}" ${isEaten(k, m.slot.key) ? 'checked' : ''} aria-label="Gegessen"></li>`).join('')}</ul>
        <div class="row small muted" style="margin-top:8px">Gegessen: <b style="color:var(--text)">${bal.protein} g Protein</b> von ${state.meals.goalProtein} g · geplant ${protein} g</div>
        <div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, bal.protein / state.meals.goalProtein * 100)}%"></i></div>
      </section>

      <section class="card" data-card="shopping">
        <div class="card-head"><h2>${badge('cart', 'blue')}Einkaufsliste</h2><a href="#/shopping">${shopOpen.length} offen</a></div>
        ${shopOpen.length ? `<div class="row" style="gap:6px">${shopOpen.slice(0, 14).map(i => `<span class="chip">${esc(i.name)}</span>`).join('')}${shopOpen.length > 14 ? `<span class="chip">+${shopOpen.length - 14}</span>` : ''}</div>`
          : '<div class="empty">Liste ist leer</div>'}
      </section>

      ${briefingHtml({ compact: true }).replace('<section class="card', '<section data-card="stocks" class="card')}

      <section class="card" data-card="mail">
        <div class="card-head"><h2>${badge('mail', 'blue')}Wichtige E-Mails</h2><a href="#/mail">Postfach</a></div>
        ${mails.length ? `<ul class="list">${mails.map(m => `<li><div class="grow"><div class="title"><b>${esc(senderName(m.from))}</b></div><div class="meta title">${esc(m.subject)}</div></div>${m.unread ? '<span class="badge">neu</span>' : ''}</li>`).join('')}</ul>`
          : `<div class="empty">${state.mail.clientId ? 'Keine wichtigen Mails. Im Postfach aktualisieren.' : 'Noch nicht verbunden. <a href="#/mail">Einrichten</a>'}</div>`}
      </section>

      ${countdowns.length ? `<section class="card" data-card="countdown">
        <div class="card-head"><h2>${badge('clock', 'pink')}Countdowns</h2></div>
        <div class="cd-grid">${countdowns.slice(0, 4).map(c => { const n = daysUntil(c.date); return `
          <div class="cd"><div class="cd-n">${n === 0 ? 'Heute' : n}</div><div class="cd-u">${n === 0 ? '' : n === 1 ? 'Tag' : 'Tage'}</div>
          <div class="cd-t title">${esc(c.title)}</div><div class="meta">${fmtDate(c.date, { day: 'numeric', month: 'short' })}${c.holiday ? ' · Feiertag' : c.bday ? ` · Geburtstag${c.age ? ` (${c.age})` : ''}` : c.exam ? ' · Klausur' : ''}</div></div>`; }).join('')}</div>
        <p class="small muted" style="margin:10px 0 0">Eigene Countdowns: beim Termin „Countdown auf der Startseite zeigen“ anhaken.</p>
      </section>` : ''}

      <section class="card" id="wx-card" data-card="weather"><div class="card-head"><h2>${badge('cloudsun', 'cyan')}Wetter</h2></div><div class="fc">${[...Array(5)].map(() => '<div class="fc-d skel"></div>').join('')}</div></section>

      <section class="card" data-card="water">
        <div class="card-head"><h2>${badge('drop', 'cyan')}Wasser</h2><span class="muted small">${water} / ${state.water.goal} Gläser</span></div>
        <div class="water">${[...Array(state.water.goal)].map((_, i) => `<button data-water="${i + 1}" class="${i < water ? 'on' : ''}" aria-label="${i + 1} Gläser"></button>`).join('')}</div>
      </section>

      ${state.habits.length ? `<section class="card" data-card="habits">
        <div class="card-head"><h2>${badge('habit', 'teal')}Gewohnheiten</h2><a href="#/habits">Alle</a></div>
        <ul class="list">${state.habits.map(h => `<li>${badge(habitIcon(h), 'gray')}<div class="grow title">${esc(h.name)}</div>
          <input type="checkbox" class="check" data-habit="${h.id}" ${h.log[k] ? 'checked' : ''}></li>`).join('')}</ul>
      </section>` : ''}
    </div>
    <div class="row" style="justify-content:center;margin-top:16px"><button class="btn plain sm" data-customize>${icon('settings', 15)} Startseite anpassen</button></div>`;

  arrange(el);
  drawSky(el);
  loadWeather(el);
  bind(el);
  setTimeout(maybeCelebrate, 250);
}

// Himmel im Kopf: nach Uhrzeit, Ort, Wetter und Jahreszeit
function drawSky(el, code) {
  if (document.documentElement.dataset.art === 'off') return;
  const s = state.settings, at = s.lat == null ? {} : { lat: s.lat, lon: s.lon };
  paintSky(el.querySelector('#sky'), { ...at, code, season: currentSeason() });
}
// Sonne und Farben wandern weiter, auch wenn die Startseite offen bleibt, und passen sich an, wenn das Handy gedreht wird
const reSky = () => { const sky = document.getElementById('sky'); if (sky && !document.hidden) { const w = peekWeather(); drawSky(sky.parentElement, w ? wxNow(w) : undefined); } };
setInterval(reSky, 5 * 60_000);
addEventListener('resize', reSky);
addEventListener('visibilitychange', reSky);
// Wetter jetzt; bei einem älteren Stand die Vorhersage für heute
function wxNow(w) { const d = fromToday(w); return w.stale && d.time.length ? d.weather_code[0] : w.data.current.weather_code; }

async function loadWeather(el) {
  const box = el.querySelector('#wx');
  if (!box) return;
  // Sofort den letzten Stand zeigen, dann frisch laden
  const quick = peekWeather();
  if (quick) paintWeather(el, quick);
  const w = await getWeather().catch(() => null);
  if (!box.isConnected) return;
  if (!w && quick) return;
  paintWeather(el, w);
}

function paintWeather(el, w) {
  const box = el.querySelector('#wx');
  const card = el.querySelector('#wx-card');
  if (!w) { el.querySelector('#brief-wx')?.remove(); if (card) card.innerHTML = `<div class="card-head"><h2>${badge('cloudsun', 'cyan')}Wetter</h2></div><div class="empty">Gerade keine Verbindung. Das Wetter erscheint, sobald du wieder online bist.</div>`; return; }
  const d = fromToday(w);
  const where = `${esc(w.city)}${usingDefault() ? ' · <a href="#/settings">Ort ändern</a>' : ''}`;
  const stand = w.stale ? `Stand ${timeAgo(w.at)}` : '';
  if (card && d.time.length) {
    const hi = Math.max(...d.temperature_2m_max), lo = Math.min(...d.temperature_2m_min), span = Math.max(1, hi - lo);
    card.innerHTML = `<div class="card-head"><h2>${badge('cloudsun', 'cyan')}Wetter</h2><span class="muted small">${where}</span></div>
      <div class="fc">${d.time.map((x, i) => `<div class="fc-d"><div class="meta">${i === 0 ? 'Heute' : DOW[(new Date(x + 'T12:00').getDay() + 6) % 7]}</div>
        ${wxArt(wxIcon(d.weather_code[i]), 36)}<b>${Math.round(d.temperature_2m_max[i])}°</b>
        <span class="rg" aria-hidden="true"><i style="top:${Math.round((hi - d.temperature_2m_max[i]) / span * 100)}%;bottom:${Math.round((d.temperature_2m_min[i] - lo) / span * 100)}%"></i></span><span class="muted">${Math.round(d.temperature_2m_min[i])}°</span>
        <div class="meta">${icon('drop', 11)} ${d.precipitation_probability_max?.[i] ?? 0} %</div></div>`).join('')}</div>
      ${stand ? `<p class="small muted" style="margin:8px 0 0">${stand}, wird automatisch aktualisiert, sobald eine Verbindung besteht.</p>` : ''}`;
  }
  const code = wxNow(w);
  drawSky(el, code);
  const bw = el.querySelector('#brief-wx');
  if (bw && d.time.length) {
    const i = new Date().getHours() >= 17 && d.time.length > 1 ? 1 : 0;
    const rain = d.precipitation_probability_max?.[i] ?? 0;
    bw.innerHTML = `${icon(wxIcon(d.weather_code[i]), 16)}<span>${i ? 'Morgen' : 'Heute'} ${esc(wxText(d.weather_code[i]).toLowerCase())}, ${Math.round(d.temperature_2m_min[i])} bis ${Math.round(d.temperature_2m_max[i])}°${rain >= 40 ? `, Regen wahrscheinlich (${rain} %). Schirm einpacken.` : rain >= 20 ? `, Regenrisiko ${rain} %.` : '.'}</span>`;
  } else if (bw) bw.remove();
  const temp = w.stale && d.time.length ? Math.round(d.temperature_2m_max[0]) : Math.round(w.data.current.temperature_2m);
  box.innerHTML = `<a href="#/settings" style="color:#fff;text-decoration:none;display:block">
    <div class="row nowrap" style="gap:8px;justify-content:flex-end">${wxArt(code <= 1 && sunAltitude(new Date(), w.lat ?? 52.52, w.lon ?? 13.41).alt < -1 ? 'moon' : wxIcon(code), 34)}<span class="t">${temp}°</span></div>
    <div class="small" style="opacity:.8;white-space:nowrap">${esc(wxText(code))} · ${esc(w.city)}</div></a>`;
}

export function dayProgress() {
  const k = today();
  let done = 0, total = 0;
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  for (const t of state.todos) {
    if (t.done) { if (t.doneAt && t.doneAt >= dayStart.getTime()) { done++; total++; } }
    else if (t.due && t.due <= k) total++;
  }
  for (const m of todaysMeals()) { total++; if (isEaten(k, m.slot.key)) done++; }
  if (state.water?.goal) { total++; if ((state.water.log[k] || 0) >= state.water.goal) done++; }
  for (const h of state.habits || []) { total++; if (h.log?.[k]) done++; }
  return { done, total, pct: total ? done / total : 0 };
}

function ringHtml(p) {
  const r = 9, c = 2 * Math.PI * r;
  return `<button type="button" class="stat day-ring" data-day aria-label="Tagesfortschritt: ${p.done} von ${p.total} erledigt"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><circle class="rb" cx="11" cy="11" r="${r}" fill="none" stroke-width="3"/><circle class="rf" cx="11" cy="11" r="${r}" fill="none" stroke-width="3" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - p.pct)).toFixed(2)}" transform="rotate(-90 11 11)"/></svg>${p.done} von ${p.total}</button>`;
}

// „Dein Tag“: alles, was heute zählt, an einem Ort abhaken
// Kleine Feier, wenn der Tag komplett abgehakt ist (einmal pro Tag)
export function maybeCelebrate() {
  const p = dayProgress();
  if (!p.total || p.done < p.total) return;
  const k = today();
  if (localStorage.getItem('hub.dayCelebrated') === k) return;
  localStorage.setItem('hub.dayCelebrated', k);
  if (document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  const cols = ['var(--accent)', '#f59e0b', '#22c55e', '#3b82f6', '#ec4899'];
  box.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${cols[i % 5]};animation-delay:${(i % 7) * 60}ms;--x:${((i * 53) % 120) - 60}px;--r:${(i * 97) % 360}deg"></i>`).join('');
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2200);
}

function daySheet() {
  const body = () => {
    const k = today(), p = dayProgress();
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const tds = state.todos.filter(t => t.done ? t.doneAt >= dayStart.getTime() : t.due && t.due <= k);
    const row = (attr, on, title, meta = '') => `<li><input type="checkbox" class="check" ${attr} ${on ? 'checked' : ''}><div class="grow"><div class="title">${esc(title)}</div>${meta ? `<div class="meta">${meta}</div>` : ''}</div></li>`;
    const water = state.water.log[k] || 0;
    return `<div class="day-head"><b>${p.done} von ${p.total}</b> geschafft<div class="bar"><i style="width:${Math.round(p.pct * 100)}%"></i></div></div>
      ${tds.length ? `<div class="group-label">Aufgaben</div><ul class="list">${tds.map(t => row(`data-dt="${t.id}"`, t.done, t.title, t.due && t.due < k && !t.done ? '<span style="color:var(--bad)">überfällig</span>' : '')).join('')}</ul>` : ''}
      ${todaysMeals().length ? `<div class="group-label">Essen</div><ul class="list">${todaysMeals().map(m => row(`data-dm="${m.slot.key}"`, isEaten(k, m.slot.key), m.recipe.name, esc(m.slot.label || ''))).join('')}</ul>` : ''}
      ${state.water?.goal ? `<div class="group-label">Wasser</div><div class="row nowrap" style="gap:10px"><button class="btn ghost sm" data-dw="-1" aria-label="Ein Glas weniger">${icon('minus', 15)}</button><b>${water} / ${state.water.goal} Gläser</b><button class="btn sm" data-dw="1" aria-label="Ein Glas mehr">${icon('plus', 15)}</button></div>` : ''}
      ${state.habits.length ? `<div class="group-label">Gewohnheiten</div><ul class="list">${state.habits.map(h => row(`data-dh="${h.id}"`, h.log?.[k], h.name)).join('')}</ul>` : ''}
      ${p.total && p.done === p.total ? `<p class="day-done">${icon('check', 16)} Alles geschafft. Starker Tag!</p>` : ''}`;
  };
  openSheet('Dein Tag', `<div data-daybox>${body()}</div>`, {
    onMount(el) {
      const box = el.querySelector('[data-daybox]');
      const redraw = () => { save(); box.innerHTML = body(); refresh(); };
      box.addEventListener('change', e => {
        const t = e.target, k = today();
        if (t.dataset.dt) toggleTodo(t.dataset.dt);
        else if (t.dataset.dm) toggleEaten(k, t.dataset.dm);
        else if (t.dataset.dh) { const h = state.habits.find(x => x.id === t.dataset.dh); if (h) { h.log ||= {}; if (h.log[k]) delete h.log[k]; else h.log[k] = true; } }
        redraw();
      });
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-dw]'); if (!b) return;
        const k = today(); state.water.log[k] = Math.max(0, Math.min(state.water.goal * 2, (state.water.log[k] || 0) + Number(b.dataset.dw))); redraw();
      });
    },
  });
}

export const CARDS = { brief: 'Dein Tag (Briefing)', review: 'Deine Woche (So & Mo)', today: 'Heute & Demnächst', fitness: 'Fitness', news: 'News', money: 'Finanzen', goals: 'Jahresziele', study: 'Studium', todos: 'Aufgaben', meals: 'Essen heute', shopping: 'Einkaufsliste', stocks: 'Börsen-Briefing', weather: 'Wetter', mail: 'Wichtige E-Mails', countdown: 'Countdowns', water: 'Wasser', habits: 'Gewohnheiten' };
const DEFAULT_ORDER = ['brief', 'review', 'today', 'todos', 'study', 'weather', 'fitness', 'meals', 'money', 'shopping', 'stocks', 'news', 'countdown', 'goals', 'mail', 'water', 'habits'];
const order = () => {
  const o = (state.settings.dashOrder || []).filter(k => CARDS[k]);
  if (o.length && !o.includes('brief')) o.unshift('brief'); // Briefing für bestehende Nutzer oben einfügen
  if (o.length && !o.includes('review')) o.splice(o.indexOf('brief') + 1, 0, 'review'); // Wochenkarte direkt darunter
  return [...o, ...DEFAULT_ORDER.filter(k => !o.includes(k))];
};

function arrange(el) {
  const grid = el.querySelector('#dash-grid'); if (!grid) return;
  const hidden = state.settings.dashHidden || [];
  for (const k of order()) {
    const c = grid.querySelector(`[data-card="${k}"]`);
    if (!c) continue;
    if (hidden.includes(k)) c.remove(); else grid.appendChild(c);
  }
}

// Schnellmenü für eine Karte: verschieben, ausblenden
function cardMenu(k) {
  if (!CARDS[k]) return;
  const vis = [...document.querySelectorAll('#dash-grid > [data-card]')].map(x => x.dataset.card);
  const i = vis.indexOf(k);
  const acts = [];
  if (i > 0) acts.push(['up', icon('arrowup', 18), 'Nach oben']);
  if (i >= 0 && i < vis.length - 1) acts.push(['down', icon('arrowdown', 18), 'Nach unten']);
  acts.push(['top', icon('arrowup', 18), 'Ganz nach oben'], ['hide', icon('eyeoff', 18), 'Ausblenden', true], ['all', icon('settings', 18), 'Startseite anpassen']);
  actionMenu(CARDS[k], acts, act => {
    if (act === 'all') return customize();
    const o = order(), before = [...o], hidBefore = [...(state.settings.dashHidden || [])];
    const move = other => { const a = o.indexOf(k), b = o.indexOf(other); o.splice(a, 1); o.splice(b, 0, k); };
    if (act === 'up') move(vis[i - 1]);
    else if (act === 'down') { const a = o.indexOf(k); o.splice(a, 1); o.splice(o.indexOf(vis[i + 1]) + 1, 0, k); }
    else if (act === 'top') { o.splice(o.indexOf(k), 1); o.unshift(k); }
    else if (act === 'hide') state.settings.dashHidden = [...hidBefore, k];
    state.settings.dashOrder = o; save(); refresh();
    if (act === 'hide') toast(`„${CARDS[k]}“ ausgeblendet`, { action: 'Rückgängig', onAction: () => { state.settings.dashHidden = hidBefore; state.settings.dashOrder = before; save(); refresh(); } });
  });
}

function customize() {
  let o = order(); const hidden = new Set(state.settings.dashHidden || []);
  const body = () => `<p class="small muted" style="margin-top:0">Wähle, was auf der Startseite erscheint. Zum Sortieren am Griff ziehen oder die Pfeile nutzen. Tipp: Langes Drücken auf eine Kartenüberschrift öffnet ein Schnellmenü.</p>
    <ul class="list dash-sort">${o.map((k, i) => `<li data-k="${k}"><span class="drag-h" data-drag aria-hidden="true">${icon('grip', 18)}</span><input type="checkbox" class="check" data-show="${k}" ${hidden.has(k) ? '' : 'checked'}><span class="grow">${CARDS[k]}</span>
      <button type="button" class="icon-btn" data-mv="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Nach oben">${icon('left', 16).replace('<svg', '<svg style="transform:rotate(90deg)"')}</button>
      <button type="button" class="icon-btn" data-mv="${i}:1" ${i === o.length - 1 ? 'disabled' : ''} aria-label="Nach unten">${icon('right', 16).replace('<svg', '<svg style="transform:rotate(90deg)"')}</button></li>`).join('')}</ul>
    <div class="actions"><button type="button" class="btn plain" data-resetdash>Standard</button><span class="spacer"></span><button type="button" class="btn" data-close>Fertig</button></div>`;
  openSheet('Startseite anpassen', '<div id="cust"></div>', {
    onMount(sh) {
      const box = sh.querySelector('#cust');
      const draw = () => { box.innerHTML = body(); box.querySelector('[data-close]').onclick = () => sh.closest('.sheet-backdrop').click(); };
      draw();
      // Ziehen zum Sortieren (Finger oder Maus)
      let drag = null;
      box.addEventListener('pointerdown', e => {
        const h = e.target.closest('[data-drag]'); if (!h) return;
        e.preventDefault(); drag = h.closest('li'); drag.classList.add('dragging'); h.setPointerCapture?.(e.pointerId);
      });
      box.addEventListener('pointermove', e => {
        if (!drag) return;
        const ul = drag.parentElement, items = [...ul.children].filter(x => x !== drag);
        const after = items.find(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
        if (after) { if (drag.nextElementSibling !== after) ul.insertBefore(drag, after); } else if (ul.lastElementChild !== drag) ul.appendChild(drag);
      });
      const drop = () => { if (!drag) return; drag.classList.remove('dragging'); drag = null; o = [...box.querySelectorAll('li[data-k]')].map(x => x.dataset.k); draw(); navigator.vibrate?.(6); };
      box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
      box.addEventListener('click', e => {
        const mv = e.target.closest('[data-mv]');
        if (mv) { const [i, d] = mv.dataset.mv.split(':').map(Number); [o[i], o[i + d]] = [o[i + d], o[i]]; draw(); }
        if (e.target.closest('[data-resetdash]')) { o = [...DEFAULT_ORDER]; hidden.clear(); draw(); }
      });
      box.addEventListener('change', e => { const c = e.target.closest('[data-show]'); if (c) { if (c.checked) hidden.delete(c.dataset.show); else hidden.add(c.dataset.show); } });
    },
    onClose: () => { state.settings.dashOrder = o; state.settings.dashHidden = [...hidden]; save(); refresh(); },
  });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-qa]', (e, t) => quickAddType(t.dataset.qa));
  on(el, 'click', '[data-customize]', customize);
  on(el, 'click', '[data-day]', daySheet);
  longPress(el, '[data-ev]', it => eventMenu(it.dataset.ev));
  longPress(el, '[data-card] > .card-head', it => cardMenu(it.closest('[data-card]').dataset.card));
  on(el, 'click', '[data-later]', (e, t) => { e.stopPropagation(); snoozeTodo(t.dataset.later); });
  on(el, 'change', '[data-todo]', (e, t) => { toggleTodo(t.dataset.todo); setTimeout(refresh, 250); });
  on(el, 'change', '[data-habit]', (e, t) => {
    const h = state.habits.find(x => x.id === t.dataset.habit); const k = today();
    if (h.log[k]) delete h.log[k]; else h.log[k] = true; save();
  });
  on(el, 'click', '[data-water]', (e, t) => {
    const n = Number(t.dataset.water), k = today();
    state.water.log[k] = (state.water.log[k] || 0) === n ? n - 1 : n; save(); refresh();
  });
  on(el, 'click', '[data-recipe]', (e, t) => { if (!e.target.closest('[data-eat]')) openRecipe(t.dataset.recipe); });
  on(el, 'change', '[data-eat]', (e, t) => { toggleEaten(today(), t.dataset.eat); refresh(); });
  on(el, 'click', '[data-snooze]', () => { state.settings.backupHintSnooze = Date.now(); save({ touch: false }); refresh(); });
  on(el, 'click', '[data-ev]', (e, t) => { editEvent(state.events.find(x => x.id === t.dataset.ev)); });
}
