import { state, save } from '../store.js';
import { esc, today, occursOn, fmtNum, timeAgo, on } from '../util.js';
import { currentSeason, SEASONS } from '../seasons.js';
import { getWeather, wxIcon, wxText } from '../services/weather.js';
import { todaysMeals } from '../services/meals.js';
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
  const mails = state.mail.messages.filter(m => m.score >= 2).slice(0, 4);
  const water = state.water.log[k] || 0;
  const season = SEASONS[currentSeason()];
  const dateStr = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });

  el.innerHTML = `
    <section class="hero">
      <div class="row nowrap" style="align-items:flex-start"><p class="sub">${esc(dateStr)}</p><span class="spacer"></span><div class="wx" id="wx"></div></div>
      <h1>${esc(greeting())}${s.name ? ', ' + esc(s.name) : ''}</h1>
      <div class="stats">
        <span class="stat">${icon('calendar', 14)} ${events.length ? `${events.length} Termin${events.length > 1 ? 'e' : ''}` : 'Keine Termine'}</span>
        <span class="stat">${icon('check', 14)} ${openTodos.length} offen</span>
        <span class="stat">${icon('dumbbell', 14)} ${protein} g Protein geplant</span>
      </div>
      ${season.deco ? `<div class="deco">${icon(season.deco, 130)}</div>` : ''}
    </section>

    <div class="grid cols-2">
      <section class="card">
        <div class="card-head"><h2>${badge('calendar')}Heute</h2><a href="#/calendar">Kalender</a></div>
        ${events.length ? `<ul class="list">${events.map(e => `
          <li data-ev="${e.id}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')}"></span>
            <div class="grow"><div class="title">${esc(e.title)}</div><div class="meta">${e.allDay ? 'Ganztägig' : esc(e.time || '') + (e.endTime ? '–' + esc(e.endTime) : '') + ' Uhr'}</div></div></li>`).join('')}</ul>`
          : '<div class="empty">Keine Termine heute.</div>'}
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
        <div class="card-head"><h2>${badge('utensils', 'amber')}Essen heute</h2><a href="#/meals">Wochenplan</a></div>
        <ul class="list">${meals.map(m => `
          <li data-recipe="${m.recipe.id}" style="cursor:pointer">${badge(m.slot.icon, m.slot.tone)}
            <div class="grow"><div class="meta">${esc(m.slot.label)}</div><div class="title">${esc(m.recipe.name)}</div></div>
            <span class="chip">${m.recipe.protein} g</span></li>`).join('')}</ul>
        <div class="row small muted" style="margin-top:8px">Protein heute: <b style="color:var(--text)">${protein} g</b> von ${state.meals.goalProtein} g</div>
        <div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, protein / state.meals.goalProtein * 100)}%"></i></div>
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('cart', 'blue')}Einkaufsliste</h2><a href="#/shopping">${shopOpen.length} offen</a></div>
        ${shopOpen.length ? `<div class="row" style="gap:6px">${shopOpen.slice(0, 14).map(i => `<span class="chip">${esc(i.name)}</span>`).join('')}${shopOpen.length > 14 ? `<span class="chip">+${shopOpen.length - 14}</span>` : ''}</div>`
          : '<div class="empty">Liste ist leer</div>'}
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('trend', 'green')}Märkte</h2><a href="#/stocks">${state.stocks.lastUpdate ? 'Aktualisiert ' + timeAgo(state.stocks.lastUpdate) : 'Öffnen'}</a></div>
        ${state.stocks.apiKey ? `
          <div class="ticker">${state.stocks.watchlist.slice(0, 4).map(sym => { const q = state.stocks.quotes[sym]; return `
            <div class="tick"><div class="sym">${esc(sym)}</div><div class="px">${q ? fmtNum(q.price) : '–'}</div>
            <div class="small ${q && q.pct >= 0 ? 'up' : 'down'}">${q ? (q.pct >= 0 ? '▲ ' : '▼ ') + fmtNum(Math.abs(q.pct)) + ' %' : ''}</div></div>`; }).join('')}</div>
          ${state.stocks.news.slice(0, 3).map(n => `<a class="news-item" href="${esc(n.url)}" target="_blank" rel="noopener"><div><div class="h">${esc(n.headline)}</div><div class="meta small muted">${esc(n.source || '')} · ${timeAgo(n.datetime)}</div></div></a>`).join('')}`
          : '<div class="empty">Für Kurse und News einmal einen kostenlosen API-Schlüssel in den <a href="#/settings">Einstellungen</a> eintragen.</div>'}
      </section>

      <section class="card">
        <div class="card-head"><h2>${badge('mail', 'violet')}Wichtige E-Mails</h2><a href="#/mail">Postfach</a></div>
        ${mails.length ? `<ul class="list">${mails.map(m => `<li><div class="grow"><div class="title"><b>${esc(senderName(m.from))}</b></div><div class="meta title">${esc(m.subject)}</div></div>${m.unread ? '<span class="badge">neu</span>' : ''}</li>`).join('')}</ul>`
          : `<div class="empty">${state.mail.clientId ? 'Keine wichtigen Mails. Im Postfach aktualisieren.' : 'Noch nicht verbunden. <a href="#/mail">Einrichten</a>'}</div>`}
      </section>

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
  if (state.settings.lat == null) { box.innerHTML = `<a href="#/settings" class="small" style="color:#fff;opacity:.8;white-space:nowrap">${icon('pin', 15)} Ort festlegen</a>`; return; }
  try {
    const w = await getWeather();
    if (!w || !box.isConnected) return;
    box.innerHTML = `<div class="row nowrap" style="gap:8px;justify-content:flex-end">${icon(wxIcon(w.current.weather_code), 24)}<span class="t">${Math.round(w.current.temperature_2m)}°</span></div>
      <div class="small" style="opacity:.85;white-space:nowrap" title="${esc(wxText(w.current.weather_code))}">${Math.round(w.daily.temperature_2m_max[0])}° / ${Math.round(w.daily.temperature_2m_min[0])}° · ${esc(state.settings.city || '')}</div>`;
  } catch { box.innerHTML = ''; }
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
  on(el, 'click', '[data-recipe]', (e, t) => { openRecipe(t.dataset.recipe); });
  on(el, 'click', '[data-ev]', (e, t) => { editEvent(state.events.find(x => x.id === t.dataset.ev)); });
}
