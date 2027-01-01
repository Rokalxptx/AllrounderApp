import { state, save, uid } from '../store.js';
import { esc, fmtDate, today, dkey, addDays, DOW, on } from '../util.js';
import { formSheet, toast } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { goalOf, weekCount, streak } from '../services/habits.js';

const HABIT_ICONS = ['dumbbell', 'target', 'drop', 'note', 'moon', 'sun', 'apple', 'leaf', 'heart', 'flame', 'clock', 'star'];
export const habitIcon = h => HABIT_ICONS.includes(h.icon) ? h.icon : 'target';
import { requestNotifications } from '../services/reminders.js';

// Letzte 30 Tage als kleine Kacheln + Quote
function monthHtml(h) {
  const ds = [...Array(30)].map((_, i) => dkey(addDays(new Date(), i - 29)));
  const n = ds.filter(k => h.log[k]).length;
  return `<div class="habit-month" aria-label="${n} von 30 Tagen geschafft">${ds.map(k => `<i class="${h.log[k] ? 'on' : ''}${k === today() ? ' now' : ''}" title="${k}"></i>`).join('')}<span>${n}/30 · ${Math.round(n / 30 * 100)} %</span></div>`;
}

export function render(el) {
  const k = today();
  const days = [...Array(7)].map((_, i) => addDays(new Date(), i - 6));
  const w = state.water;
  const glasses = w.log[k] || 0;
  el.innerHTML = `
    <div class="page-head"><div><h1>Gewohnheiten</h1><p class="sub">Kleine Dinge, regelmäßig</p></div>
      <button class="btn" data-new>${icon('plus', 17)} Gewohnheit</button></div>
    <section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>${badge('drop', 'cyan')}Wasser heute</h2><span class="muted small">${glasses} / ${w.goal} Gläser (à 250 ml)</span></div>
      <div class="water">${[...Array(w.goal)].map((_, i) => `<button data-water="${i + 1}" class="${i < glasses ? 'on' : ''}" aria-label="${i + 1} Gläser"></button>`).join('')}</div>
      <div class="row" style="margin-top:12px">
        <label class="row nowrap small muted">Ziel <input type="number" min="1" max="20" value="${w.goal}" data-goal style="width:64px;padding:6px 8px"></label>
        <label class="row nowrap small"><input type="checkbox" data-remind ${w.remind ? 'checked' : ''}> Alle 2 Std. erinnern</label>
      </div>
    </section>
    <section class="card">
      ${state.habits.length ? `<ul class="list">${state.habits.map(h => `
        <li style="flex-wrap:wrap">
          ${badge(habitIcon(h), 'teal').replace('class="ib', 'class="ib lg')}
          <div class="grow" data-edit="${h.id}" style="cursor:pointer"><div class="title">${esc(h.name)}</div><div class="meta meta-ico">${icon('flame', 13)} ${(s => `${s.n} ${s.unit} in Folge`)(streak(h))}${goalOf(h) < 7 ? ` · diese Woche ${weekCount(h)} von ${goalOf(h)}` : ''}</div></div>
          <div class="habit-days">${days.map(d => { const dk = dkey(d); return `<button data-hday="${h.id}:${dk}" class="${h.log[dk] ? 'on' : ''}" title="${dk}" aria-pressed="${!!h.log[dk]}" aria-label="${esc(h.name)}, ${fmtDate(dk, { weekday: 'long', day: 'numeric', month: 'long' })}">${DOW[(d.getDay() + 6) % 7]}</button>`; }).join('')}</div>
          ${monthHtml(h)}
        </li>`).join('')}</ul>`
        : `<div class="empty empty-cta">Was möchtest du regelmäßig tun? Tippe auf eine Idee oder leg eine eigene an.
          <div class="chips" style="margin:0;flex-wrap:wrap">${IDEAS.map(([n], i) => `<button class="chip" data-hidea="${i}">${icon('plus', 13)} ${n}</button>`).join('')}</div></div>`}
    </section>`;
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-new]', () => editHabit(null));
  on(el, 'click', '[data-hidea]', (e, t) => editHabit(null, IDEAS[t.dataset.hidea]));
  on(el, 'click', '[data-edit]', (e, t) => editHabit(state.habits.find(h => h.id === t.dataset.edit)));
  on(el, 'click', '[data-hday]', (e, t) => {
    const [id, dk] = t.dataset.hday.split(':');
    const h = state.habits.find(x => x.id === id);
    if (h.log[dk]) delete h.log[dk]; else h.log[dk] = true;
    save(); refresh();
  });
  on(el, 'click', '[data-water]', (e, t) => {
    const n = Number(t.dataset.water), d = today();
    state.water.log[d] = (state.water.log[d] || 0) === n ? n - 1 : n; save(); refresh();
  });
  on(el, 'change', '[data-goal]', (e, t) => { state.water.goal = Math.max(1, Math.min(20, Number(t.value) || 8)); save(); refresh(); });
  on(el, 'change', '[data-remind]', async (e, t) => {
    state.water.remind = t.checked;
    if (t.checked) { try { await requestNotifications(); } catch (err) { toast(err.message); } }
    save();
  });
}

const IDEAS = [['Training', 'dumbbell', 3], ['10 Minuten lesen', 'note', 7], ['Spazieren gehen', 'leaf', 7], ['Früh schlafen', 'moon', 5], ['Vitamine', 'apple', 7]];
function editHabit(h, idea) {
  const isNew = !h;
  const cur = h ? habitIcon(h) : idea?.[1] || 'dumbbell';
  const picker = `<span class="small muted" style="display:block;margin-bottom:6px">Symbol</span><div class="icon-picker">${HABIT_ICONS.map(n => `<label><input type="radio" name="icon" value="${n}" ${n === cur ? 'checked' : ''}><span>${icon(n, 20)}</span></label>`).join('')}</div>`;
  formSheet(isNew ? 'Neue Gewohnheit' : 'Gewohnheit', [
    { name: 'name', label: 'Name', value: h?.name || idea?.[0] || '', autofocus: !idea, required: true, placeholder: 'z. B. Training' },
    { name: 'perWeek', label: 'Wie oft?', type: 'select', value: h ? goalOf(h) : idea?.[2] || 7, options: { 7: 'Jeden Tag', 6: '6-mal pro Woche', 5: '5-mal pro Woche', 4: '4-mal pro Woche', 3: '3-mal pro Woche', 2: '2-mal pro Woche', 1: 'Einmal pro Woche' } },
  ], (data, form) => {
    if (!data.name) return false;
    data.perWeek = Number(data.perWeek) || 7;
    data.icon = form.querySelector('input[name=icon]:checked')?.value || 'target';
    if (isNew) state.habits.push({ id: uid(), log: {}, ...data });
    else Object.assign(h, data);
    save(); refresh();
  }, { extra: picker, onDelete: isNew ? null : () => { state.habits = state.habits.filter(x => x !== h); save(); refresh(); } });
}
