import { state, save } from '../store.js';
import { esc, today, occursOn, fmtNum, timeAgo, on, dkey, addDays, relDay, fmtDate, nextOccurrence, daysUntil, DOW } from '../util.js';
import { holidayOn, nextHoliday } from '../services/holidays.js';
import { currentSeason, SEASONS } from '../seasons.js';
import { getWeather, wxIcon, wxText, fromToday, usingDefault } from '../services/weather.js';
import { todaysMeals, dayBalance, isEaten, toggleEaten } from '../services/meals.js';
import { senderName } from '../services/gmail.js';
import { refresh, quickAddType } from '../app.js';
import { openSheet } from '../ui.js';
import { briefingHtml } from './briefingCard.js';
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
  countdowns.sort((a, b) => a.date.localeCompare(b.date));

  const nowHm = new Date().toTimeString().slice(0, 5);
  const next = events.find(e => !e.allDay && e.time && (e.endTime || e.time) >= nowHm);
  const inMin = next ? (Number(next.time.slice(0, 2)) * 60 + Number(next.time.slice(3))) - (new Date().getHours() * 60 + new Date().getMinutes()) : null;
  const nextTxt = next ? (inMin <= 0 ? 'läuft gerade' : inMin < 60 ? `in ${inMin} Min.` : `in ${Math.floor(inMin / 60)} Std.${inMin % 60 >= 10 ? ` ${inMin % 60} Min.` : ''}`) : '';
  el.innerHTML = `
    <section class="hero">
      <div class="row nowrap" style="align-items:flex-start"><p class="sub">${esc(dateStr)}</p><span class="spacer"></span><div class="wx" id="wx"></div></div>
      <h1>${esc(greeting())}${s.name ? ', ' + esc(s.name) : ''}</h1>
      ${next ? `<button class="next-up" data-ev="${next.id}">${icon('clock', 15)} <span><b>${esc(next.title)}</b> · ${esc(next.time)} Uhr · ${nextTxt}</span></button>` : ''}
      <div class="stats">
        <a class="stat" href="#/calendar">${icon('calendar', 14)} ${events.length ? `${events.length} Termin${events.length > 1 ? 'e' : ''}` : 'Keine Termine'}</a>
        <a class="stat" href="#/todos">${icon('check', 14)} ${openTodos.length} offen</a>
        <a class="stat" href="#/meals">${icon('dumbbell', 14)} ${bal.protein} / ${state.meals.goalProtein} g Protein</a>
      </div>
      ${season.deco ? `<div class="deco">${icon(season.deco, 130)}</div>` : ''}
    </section>

    <div class="quick-actions">${[['todo', 'check', 'Aufgabe'], ['event', 'calendar', 'Termin'], ['shop', 'cart', 'Einkauf'], ['note', 'note', 'Notiz']].map(([k, ic, l]) => `<button type="button" data-qa="${k}">${badge(ic, k === 'todo' ? 'green' : k === 'shop' ? 'blue' : k === 'note' ? 'amber' : '')}${l}</button>`).join('')}</div>
    ${backupHint()}
    <div class="grid cols-2" id="dash-grid">
      <section class="card" data-card="today">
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

      <section class="card" data-card="todos">
        <div class="card-head"><h2>${badge('check', 'green')}Aufgaben</h2><a href="#/todos">Alle</a></div>
        ${openTodos.length ? `<ul class="list">${openTodos.map(t => `
          <li><input type="checkbox" class="check" data-todo="${t.id}">
            <div class="grow"><div class="title">${esc(t.title)}</div>${t.due && t.due < k ? '<div class="meta" style="color:var(--bad)">überfällig</div>' : ''}</div>
            ${t.priority === 3 ? '<span class="chip red">Hoch</span>' : ''}</li>`).join('')}</ul>`
          : '<div class="empty">Alles erledigt.</div>'}
      </section>

      <section class="card" data-card="meals">
        <div class="card-head"><h2>${badge('utensils', 'amber')}Essen heute</h2><a href="#/meals">Öffnen</a></div>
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
        <div class="card-head"><h2>${badge('mail', 'violet')}Wichtige E-Mails</h2><a href="#/mail">Postfach</a></div>
        ${mails.length ? `<ul class="list">${mails.map(m => `<li><div class="grow"><div class="title"><b>${esc(senderName(m.from))}</b></div><div class="meta title">${esc(m.subject)}</div></div>${m.unread ? '<span class="badge">neu</span>' : ''}</li>`).join('')}</ul>`
          : `<div class="empty">${state.mail.clientId ? 'Keine wichtigen Mails. Im Postfach aktualisieren.' : 'Noch nicht verbunden. <a href="#/mail">Einrichten</a>'}</div>`}
      </section>

      ${countdowns.length ? `<section class="card" data-card="countdown">
        <div class="card-head"><h2>${badge('clock', 'pink')}Countdowns</h2></div>
        <div class="cd-grid">${countdowns.slice(0, 4).map(c => { const n = daysUntil(c.date); return `
          <div class="cd"><div class="cd-n">${n === 0 ? 'Heute' : n}</div><div class="cd-u">${n === 0 ? '' : n === 1 ? 'Tag' : 'Tage'}</div>
          <div class="cd-t title">${esc(c.title)}</div><div class="meta">${fmtDate(c.date, { day: 'numeric', month: 'short' })}${c.holiday ? ' · Feiertag' : ''}</div></div>`; }).join('')}</div>
        <p class="small muted" style="margin:10px 0 0">Eigene Countdowns: beim Termin „Countdown auf der Startseite zeigen“ anhaken.</p>
      </section>` : ''}

      <section class="card" id="wx-card" data-card="weather"><div class="card-head"><h2>${badge('cloudsun', 'blue')}Wetter</h2></div><div class="fc">${[...Array(5)].map(() => '<div class="fc-d skel"></div>').join('')}</div></section>

      <section class="card" data-card="water">
        <div class="card-head"><h2>${badge('drop', 'blue')}Wasser</h2><span class="muted small">${water} / ${state.water.goal} Gläser</span></div>
        <div class="water">${[...Array(state.water.goal)].map((_, i) => `<button data-water="${i + 1}" class="${i < water ? 'on' : ''}" aria-label="${i + 1} Gläser"></button>`).join('')}</div>
      </section>

      ${state.habits.length ? `<section class="card" data-card="habits">
        <div class="card-head"><h2>${badge('target', 'pink')}Gewohnheiten</h2><a href="#/habits">Alle</a></div>
        <ul class="list">${state.habits.map(h => `<li>${badge(habitIcon(h), 'gray')}<div class="grow title">${esc(h.name)}</div>
          <input type="checkbox" class="check" data-habit="${h.id}" ${h.log[k] ? 'checked' : ''}></li>`).join('')}</ul>
      </section>` : ''}
    </div>
    <div class="row" style="justify-content:center;margin-top:16px"><button class="btn plain sm" data-customize>${icon('settings', 15)} Startseite anpassen</button></div>`;

  arrange(el);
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

export const CARDS = { today: 'Heute & Demnächst', todos: 'Aufgaben', meals: 'Essen heute', shopping: 'Einkaufsliste', stocks: 'Börsen-Briefing', weather: 'Wetter', mail: 'Wichtige E-Mails', countdown: 'Countdowns', water: 'Wasser', habits: 'Gewohnheiten' };
const DEFAULT_ORDER = ['today', 'todos', 'weather', 'meals', 'shopping', 'stocks', 'countdown', 'mail', 'water', 'habits'];
const order = () => { const o = (state.settings.dashOrder || []).filter(k => CARDS[k]); return [...o, ...DEFAULT_ORDER.filter(k => !o.includes(k))]; };

function arrange(el) {
  const grid = el.querySelector('#dash-grid'); if (!grid) return;
  const hidden = state.settings.dashHidden || [];
  for (const k of order()) {
    const c = grid.querySelector(`[data-card="${k}"]`);
    if (!c) continue;
    if (hidden.includes(k)) c.remove(); else grid.appendChild(c);
  }
}

function customize() {
  let o = order(); const hidden = new Set(state.settings.dashHidden || []);
  const body = () => `<p class="small muted" style="margin-top:0">Wähle, was auf der Startseite erscheint, und ändere die Reihenfolge mit den Pfeilen.</p>
    <ul class="list">${o.map((k, i) => `<li><input type="checkbox" class="check" data-show="${k}" ${hidden.has(k) ? '' : 'checked'}><span class="grow">${CARDS[k]}</span>
      <button type="button" class="icon-btn" data-mv="${i}:-1" ${i === 0 ? 'disabled' : ''} aria-label="Nach oben">${icon('left', 16).replace('<svg', '<svg style="transform:rotate(90deg)"')}</button>
      <button type="button" class="icon-btn" data-mv="${i}:1" ${i === o.length - 1 ? 'disabled' : ''} aria-label="Nach unten">${icon('right', 16).replace('<svg', '<svg style="transform:rotate(90deg)"')}</button></li>`).join('')}</ul>
    <div class="actions"><button type="button" class="btn plain" data-resetdash>Standard</button><span class="spacer"></span><button type="button" class="btn" data-close>Fertig</button></div>`;
  openSheet('Startseite anpassen', '<div id="cust"></div>', {
    onMount(sh) {
      const box = sh.querySelector('#cust');
      const draw = () => { box.innerHTML = body(); box.querySelector('[data-close]').onclick = () => sh.closest('.sheet-backdrop').click(); };
      draw();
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
