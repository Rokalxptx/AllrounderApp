import { state, save, uid } from '../store.js';
import { esc, today, dkey, addDays, DOW, on } from '../util.js';
import { formSheet, toast } from '../ui.js';
import { refresh } from '../app.js';
import { requestNotifications } from '../services/reminders.js';

function streak(h) {
  let n = 0, d = new Date();
  if (!h.log[dkey(d)]) d = addDays(d, -1);
  while (h.log[dkey(d)]) { n++; d = addDays(d, -1); }
  return n;
}

export function render(el) {
  const k = today();
  const days = [...Array(7)].map((_, i) => addDays(new Date(), i - 6));
  const w = state.water;
  const glasses = w.log[k] || 0;
  el.innerHTML = `
    <div class="page-head"><div><h1>Gewohnheiten</h1><p class="sub">Kleine Dinge, jeden Tag</p></div>
      <button class="btn" data-new>＋ Gewohnheit</button></div>
    <section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>💧 Wasser heute</h2><span class="muted small">${glasses} / ${w.goal} Gläser (à 250 ml)</span></div>
      <div class="water">${[...Array(w.goal)].map((_, i) => `<button data-water="${i + 1}" class="${i < glasses ? 'on' : ''}" aria-label="${i + 1} Gläser"></button>`).join('')}</div>
      <div class="row" style="margin-top:12px">
        <label class="row nowrap small muted">Ziel <input type="number" min="1" max="20" value="${w.goal}" data-goal style="width:64px;padding:6px 8px"></label>
        <label class="row nowrap small"><input type="checkbox" data-remind ${w.remind ? 'checked' : ''}> Alle 2 Std. erinnern</label>
      </div>
    </section>
    <section class="card">
      ${state.habits.length ? `<ul class="list">${state.habits.map(h => `
        <li style="flex-wrap:wrap">
          <span style="font-size:24px">${esc(h.emoji || '⭐')}</span>
          <div class="grow" data-edit="${h.id}" style="cursor:pointer"><div class="title">${esc(h.name)}</div><div class="meta">🔥 ${streak(h)} Tage in Folge</div></div>
          <div class="habit-days">${days.map(d => { const dk = dkey(d); return `<button data-hday="${h.id}:${dk}" class="${h.log[dk] ? 'on' : ''}" title="${dk}">${DOW[(d.getDay() + 6) % 7]}</button>`; }).join('')}</div>
        </li>`).join('')}</ul>`
        : '<div class="empty">Lege Gewohnheiten an, z. B. „Training“, „10 Min. lesen“ oder „Vitamine“.</div>'}
    </section>`;
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-new]', () => editHabit(null));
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

function editHabit(h) {
  const isNew = !h;
  formSheet(isNew ? 'Neue Gewohnheit' : 'Gewohnheit', [
    { type: 'row', fields: [
      { name: 'emoji', label: 'Symbol', value: h?.emoji || '💪' },
      { name: 'name', label: 'Name', value: h?.name || '', autofocus: true, required: true },
    ] },
  ], data => {
    if (!data.name) return false;
    if (isNew) state.habits.push({ id: uid(), log: {}, ...data });
    else Object.assign(h, data);
    save(); refresh();
  }, { onDelete: isNew ? null : () => { state.habits = state.habits.filter(x => x !== h); save(); refresh(); } });
}
