import { state, save } from '../store.js';
import { esc, today, occursOn, fmtNum, timeAgo, on, dkey, addDays, relDay, fmtDate, nextOccurrence, daysUntil, DOW } from '../util.js';
import { holidayOn, nextHoliday } from '../services/holidays.js';
import { currentSeason, SEASONS } from '../seasons.js';
import { getWeather, wxIcon, wxText, fromToday, usingDefault } from '../services/weather.js';
import { todaysMeals, dayBalance, isEaten, toggleEaten } from '../services/meals.js';
import { senderName } from '../services/gmail.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { openRecipe } from './meals.js';
import { editEvent } from './calendar.js';
import { toggleTodo } from './todos.js';
import { habitIcon } from './habits.js';

function greeting() {
  const h = new Date().getHours();
  const season = SEASONS[currentSeason()];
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
  countdowns.sort((a, b) => a.date.localeCompare(b.date));

  el.innerHTML = `
    <section class="hero">
      <div class="row nowrap" style="align-items:flex-start"><p class="sub">${esc(dateStr)}</p><span class="spacer"></span><div class="wx" id="wx"></div></div>
      <h1>${esc(greeting())}${s.name ? ', ' + esc(s.name) : ''}</h1>
      <div class="stats">
        <span class="stat">${icon('calendar', 14)} ${events.length ? `${events.length} Termin${events.length > 1 ? 'e' : ''}` : 'Keine Termine'}</span>
        <span class="stat">${icon('check', 14)} ${openTodos.length} offen</span>
        <span class="stat">${icon('dumbbell', 14)} ${bal.protein} / ${state.meals.goalProtein} g Protein</span>
      </div>
      ${season.deco ? `<div class="deco">${icon(season.deco, 130)}</div>` : ''}
    </section>

    <div class="grid cols-2">
      <section class="card">
        <div class="card-head"><h2>${badge('calendar')}Heute</h2><a href="#/calendar">Kalender</a></div>
        ${hol ? `<div class="chip green" style="margin-bottom:8px">${esc(hol.name)}</div>` : ''}
        ${events.length ? `<ul class="list">${events.map(e => `
          <li data-ev="${e.id}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')}"></span>
            <div class="grow"><div class="title">${esc(e.title)}</div><div class="meta">${e.allDay ? 'Ganztägig' : esc(e.time || '') + (e.endTime ? '–' + esc(e.endTime) : '') + ' Uhr'}</div></div></li>`).join('')}</ul>`
          : '<div class="empty">Keine Termine heute.</div>'}
        ${upcoming.length ? `<div class="group-label">Demnächst</div><ul class="list">${upcoming.map(({ e, dk }) => `
          <li data-ev="${e.id}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')};opacity:.55"></span>
            <div class="grow"><div class="title">${esc(e.title)}</div><div class="meta">${esc(relDay(dk))}${e.allDay || !e.time ? '' : ' · ' + esc(e.time) + ' Uhr'}</div></div></li>`).join('')}</ul>` : ''}
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('check', 'green')}Aufgaben</h2><a href="#/todos">Alle</a></div>
        ${openTodos.length ? `<ul class="list">${openTodos.map(t => `
          <li><input type="checkbox" class="check" data-todo="${t.id}">
            <div class="grow"><div class="title">${esc(t.title)}</div>${t.due && t.due < k ? '<div class="meta" style="color:var(--bad)">überfällig</div>' : ''}</div>
            ${t.priority === 3 ? '<span class="chip red">Hoch</span>' : ''}</li>`).join('')}</ul>`
          : '<div class="empty">Alles erledigt.</div>'}
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('utensils', 'amber')}Essen heute</h2><a href="#/meals">Öffnen</a></div>
        <ul class="list">${meals.map(m => `
          <li data-recipe="${m.recipe.id}" style="cursor:pointer">${badge(m.slot.icon, m.slot.tone)}
            <div class="grow"><div class="meta">${esc(m.slot.label)}</div><div class="title">${esc(m.recipe.name)}</div></div>
            <span class="chip">${m.recipe.protein} g</span>
            <input type="checkbox" class="check" data-eat="${m.slot.key}" ${isEaten(k, m.slot.key) ? 'checked' : ''} aria-label="Gegessen"></li>`).join('')}</ul>
        <div class="row small muted" style="margin-top:8px">Gegessen: <b style="color:var(--text)">${bal.protein} g Protein</b> von ${state.meals.goalProtein} g · geplant ${protein} g</div>
        <div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, bal.protein / state.meals.goalProtein * 100)}%"></i></div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('cart', 'blue')}Einkaufsliste</h2><a href="#/shopping">${shopOpen.length} offen</a></div>
        ${shopOpen.length ? `<div class="row" style="gap:6px">${shopOpen.slice(0, 14).map(i => `<span class="chip">${esc(i.name)}</span>`).join('')}${shopOpen.length > 14 ? `<span class="chip">+${shopOpen.length - 14}</span>` : ''}</div>`
          : '<div class="empty">Liste ist leer</div>'}
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('trend', 'green')}Märkte</h2><a href="#/stocks">${state.stocks.lastUpdate ? 'Stand ' + timeAgo(state.stocks.lastUpdate) : 'Öffnen'}</a></div>
          <div class="ticker">${[...state.stocks.watchlist.slice(0, 3), 'SPY'].map(sym => { const q = state.stocks.quotes[sym]; return `
            <div class="tick"><div class="sym">${esc(sym === 'SPY' ? 'S&P 500' : sym)}</div><div class="px">${q ? fmtNum(q.price) : '<span class="fc-d skel" style="display:block;height:22px;width:70%"></span>'}</div>
            <div class="small ${q && q.pct >= 0 ? 'up' : 'down'}">${q ? (q.pct >= 0 ? '▲ ' : '▼ ') + fmtNum(Math.abs(q.pct)) + ' %' : '&nbsp;'}</div></div>`; }).join('')}</div>
          ${state.stocks.news.length ? state.stocks.news.slice(0, 3).map(n => `<a class="news-item" href="${esc(n.url)}" target="_blank" rel="noopener"><div><div class="h">${esc(n.headline)}</div><div class="meta small muted">${n.sym ? esc(n.sym) + ' · ' : ''}${esc(n.source || '')} · ${timeAgo(n.datetime)}</div></div></a>`).join('') : '<div class="empty">News werden geladen …</div>'}
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('mail', 'violet')}Wichtige E-Mails</h2><a href="#/mail">Postfach</a></div>
        ${mails.length ? `<ul class="list">${mails.map(m => `<li><div class="grow"><div class="title"><b>${esc(senderName(m.from))}</b></div><div class="meta title">${esc(m.subject)}</div></div>${m.unread ? '<span class="badge">neu</span>' : ''}</li>`).join('')}</ul>`
          : `<div class="empty">${state.mail.clientId ? 'Keine wichtigen Mails. Im Postfach aktualisieren.' : 'Noch nicht verbunden. <a href="#/mail">Einrichten</a>'}</div>`}
      </section>

      ${countdowns.length ? `<section class="card">
        <div class="card-head"><h2>${badge('clock', 'pink')}Countdowns</h2></div>
        <div class="cd-grid">${countdowns.slice(0, 4).map(c => { const n = daysUntil(c.date); return `
          <div class="cd"><div class="cd-n">${n === 0 ? 'Heute' : n}</div><div class="cd-u">${n === 0 ? '' : n === 1 ? 'Tag' : 'Tage'}</div>
          <div class="cd-t title">${esc(c.title)}</div><div class="meta">${fmtDate(c.date, { day: 'numeric', month: 'short' })}${c.holiday ? ' · Feiertag' : ''}</div></div>`; }).join('')}</div>
        <p class="small muted" style="margin:10px 0 0">Eigene Countdowns: beim Termin „Countdown auf der Startseite zeigen“ anhaken.</p>
      </section>` : ''}

      <section class="card" id="wx-card"><div class="card-head"><h2>${badge('cloudsun', 'blue')}Wetter</h2></div><div class="fc">${[...Array(5)].map(() => '<div class="fc-d skel"></div>').join('')}</div></section>

      <section class="card">
        <div class="card-head"><h2>${badge('drop', 'blue')}Wasser</h2><span class="muted small">${water} / ${state.water.goal} Gläser</span></div>
        <div class="water">${[...Array(state.water.goal)].map((_, i) => `<button data-water="${i + 1}" class="${i < water ? 'on' : ''}" aria-label="${i + 1} Gläser"></button>`).join('')}</div>
      </section>

      ${state.habits.length ? `<section class="card">
        <div class="card-head"><h2>${badge('target', 'pink')}Gewohnheiten</h2><a href="#/habits">Alle</a></div>
        <ul class="list">${state.habits.map(h => `<li>${badge(habitIcon(h), 'gray')}<div class="grow title">${esc(h.name)}</div>
          <input type="checkbox" class="check" data-habit="${h.id}" ${h.log[k] ? 'checked' : ''}></li>`).join('')}</ul>
      </section>` : ''}
    </div>`;

  loadWeather(el);
  bind(el);
}

async function loadWeather(el) {
  const box = el.querySelector('#wx');
  if (!box) return;
  const w = await getWeather().catch(() => null);
  if (!box.isConnected) return;
  const card = el.querySelector('#wx-card');
  if (!w) { if (card) card.innerHTML = `<div class="card-head"><h2>${badge('cloudsun', 'blue')}Wetter</h2></div><div class="empty">Gerade keine Verbindung. Das Wetter erscheint, sobald du wieder online bist.</div>`; return; }
  const d = fromToday(w);
  const where = `${esc(w.city)}${usingDefault() ? ' · <a href="#/settings">Ort ändern</a>' : ''}`;
  const stand = w.stale ? `Stand ${timeAgo(w.at)}` : '';
  if (card && d.time.length) {
    card.innerHTML = `<div class="card-head"><h2>${badge('cloudsun', 'blue')}Wetter</h2><span class="muted small">${where}</span></div>
      <div class="fc">${d.time.map((x, i) => `<div class="fc-d"><div class="meta">${i === 0 ? 'Heute' : DOW[(new Date(x + 'T12:00').getDay() + 6) % 7]}</div>
        ${icon(wxIcon(d.weather_code[i]), 26)}<div><b>${Math.round(d.temperature_2m_max[i])}°</b> <span class="muted">${Math.round(d.temperature_2m_min[i])}°</span></div>
        <div class="meta">${icon('drop', 11)} ${d.precipitation_probability_max?.[i] ?? 0} %</div></div>`).join('')}</div>
      ${stand ? `<p class="small muted" style="margin:8px 0 0">${stand}, wird automatisch aktualisiert, sobald eine Verbindung besteht.</p>` : ''}`;
  }
  const code = d.time.length ? (w.stale ? d.weather_code[0] : w.data.current.weather_code) : w.data.current.weather_code;
  const temp = w.stale && d.time.length ? Math.round(d.temperature_2m_max[0]) : Math.round(w.data.current.temperature_2m);
  box.innerHTML = `<a href="#/settings" style="color:#fff;text-decoration:none;display:block">
    <div class="row nowrap" style="gap:8px;justify-content:flex-end">${icon(wxIcon(code), 24)}<span class="t">${temp}°</span></div>
    <div class="small" style="opacity:.8;white-space:nowrap">${esc(wxText(code))} · ${esc(w.city)}</div></a>`;
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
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
  on(el, 'click', '[data-ev]', (e, t) => { editEvent(state.events.find(x => x.id === t.dataset.ev)); });
}
