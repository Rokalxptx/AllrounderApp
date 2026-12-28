import { state, save, uid } from '../store.js';
import { esc, today, dkey, addDays, fmtNum, DOW, DOW_LONG, on } from '../util.js';
import { openSheet, formSheet, toast, tip, ask } from '../ui.js';
import { refresh } from '../app.js';
import { pickExercises, muscleLine, muscleTags } from './exercises.js';
import { icon, badge } from '../icons.js';
import { F, PRESETS, applyPreset, workoutById, plannedFor, sessionOn, lastWeight, finishSession, undoSession, weekSessions, weekStreak, latestBody, bodySorted, addBody, bodyAgo, parseExercises, exercisesText } from '../services/fitness.js';

let tab = 'today';
// Kurzname für die Wochenleiste: "Ganzkörper A" → "Ganzk. A"
const short = n => n.split(' ').map((w, i) => i === 0 && w.length > 6 ? w.slice(0, 5) + '.' : w).join(' ');
let chartField = 'weight';
const FIELDS = { weight: ['Gewicht', 'kg'], waist: ['Taille', 'cm'], chest: ['Brust', 'cm'], arm: ['Oberarm', 'cm'], hips: ['Hüfte', 'cm'], bodyfat: ['Körperfett', '%'] };
const n1 = v => fmtNum(v, Number.isInteger(v) ? 0 : 1);
const signed = (v, unit) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${n1(Math.abs(v))} ${unit}`;

export function render(el) {
  const f = F();
  const head = `<div class="page-head"><div><h1>Fitness</h1><p class="sub">${f.workouts.length ? `${weekSessions().filter(x => x.s).length} Training${weekSessions().filter(x => x.s).length === 1 ? '' : 's'} diese Woche` : 'Training, Gewicht und Körpermaße'}</p></div></div>
    <div class="seg full" style="margin-bottom:14px">${[['today', 'Heute'], ['plan', 'Plan'], ['body', 'Körper']].map(([k, l]) => `<button data-ftab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  el.innerHTML = head + (tab === 'today' ? todayView() : tab === 'plan' ? planView() : bodyView());
  bind(el);
}

// ---------- Heute ----------
function presetPicker(title = 'Wähle einen Trainingsplan') {
  return `<section class="card"><div class="card-head"><h2>${badge('dumbbell', 'indigo')}${title}</h2></div>
    <p class="small muted" style="margin-top:0">Du kannst Übungen, Tage und Wiederholungen danach jederzeit anpassen.</p>
    <div class="preset-list">${Object.entries(PRESETS).map(([k, p]) => `<button class="preset-pick" data-preset="${k}"><b>${esc(p.label)}</b><span class="small muted">${esc(p.sub)}</span>
      <span class="small">${Object.values(p.workouts).map(([n]) => esc(n)).join(' · ')}</span></button>`).join('')}</div></section>`;
}

function todayView() {
  const f = F();
  if (!f.workouts.length) return tip('fitness', 'Wähle unten einen fertigen Plan. Im Bereich <b>Körper</b> trägst du Gewicht und Maße ein und siehst den Verlauf.') + presetPicker();
  const k = today();
  const done = sessionOn(k);
  const w = done ? workoutById(done.workoutId) || plannedFor() : plannedFor();
  const week = weekSessions();
  const wk = `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('calendar')}Diese Woche</h2><span class="muted small">${weekStreak() > 1 ? `${weekStreak()} Wochen in Folge aktiv` : ''}</span></div>
    <div class="fweek">${week.map(({ k: d, s }, i) => { const pw = workoutById(f.plan[(i + 1) % 7]); return `<div class="fday ${s ? 'done' : ''} ${d === k ? 'today' : ''}"><span class="meta">${DOW[i]}</span><span class="dot-lg">${s ? icon('check', 14) : ''}</span><span class="small">${esc(short(s ? s.name : pw ? pw.name : 'Ruhe'))}</span></div>`; }).join('')}</div></section>`;
  let main;
  if (done) {
    const wts = Object.entries(done.weights || {}).filter(([, v]) => v != null);
    main = `<section class="card done-card" style="margin-bottom:14px">${badge('check', 'green')}<div class="grow"><b>${esc(done.name)} erledigt</b><div class="small muted">Stark! ${wts.length ? wts.map(([n, v]) => `${esc(n)} ${n1(v)} kg`).join(' · ') : ''}</div></div><button class="btn plain sm" data-undo>Rückgängig</button></section>`;
  } else if (!w) {
    const nextIdx = [1, 2, 3, 4, 5, 6, 7].map(i => addDays(new Date(), i)).find(d => plannedFor(d));
    main = `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('moon', 'violet')}Ruhetag</h2></div>
      <p class="small muted" style="margin-top:0">Erholung gehört zum Training. ${nextIdx ? `Nächstes Training: <b>${esc(plannedFor(nextIdx).name)}</b> am ${DOW_LONG[(nextIdx.getDay() + 6) % 7]}.` : ''}</p>
      <div class="row">${f.workouts.map(x => `<button class="btn ghost sm" data-start="${x.id}">${icon('dumbbell', 15)} ${esc(x.name)} trotzdem</button>`).join('')}</div></section>`;
  } else main = workoutCard(w);
  return main + wk + statsCard();
}

let override = null; // gewähltes Training an einem Ruhetag
function workoutCard(w) {
  return `<section class="card" style="margin-bottom:14px">
    <div class="card-head"><h2>${badge('dumbbell', 'indigo')}${esc(w.name)}</h2><button type="button" class="btn ghost sm" data-expick="${w.id}">${icon('plus', 15)} Übungen</button></div>
    ${muscleTags(w.exercises)}
    <form data-session="${w.id}">
      <ul class="list ex-list">${w.exercises.map((x, i) => { const lw = lastWeight(x.name); return `<li>
        <div class="grow"><div class="title">${esc(x.name)}</div><div class="meta">${x.sets} × ${esc(x.reps)}${lw != null ? ` · zuletzt ${n1(lw)} kg` : ''}</div>${muscleLine(x.name)}</div>
        <label class="kg"><input type="number" inputmode="decimal" step="any" min="0" name="w${i}" placeholder="${lw != null ? n1(lw).replace('.', ',') : 'kg'}" aria-label="Gewicht für ${esc(x.name)} in kg"><span>kg</span></label></li>`; }).join('')}</ul>
      <p class="small muted" style="margin:8px 0 10px">Gewichte sind freiwillig. Leer lassen übernimmt nichts.</p>
      <button class="btn" style="width:100%;justify-content:center;padding:12px">${icon('check', 18)} Training abschließen</button>
    </form></section>`;
}

function statsCard() {
  const f = F();
  const month = f.sessions.filter(s => s.date >= dkey(addDays(new Date(), -29))).length;
  const total = f.sessions.length;
  const b = latestBody();
  return `<div class="kpi-tiles">
    <div class="card"><div class="meta">Letzte 30 Tage</div><div class="kpi">${month}</div><span class="small muted">Trainings</span></div>
    <div class="card"><div class="meta">Insgesamt</div><div class="kpi">${total}</div><span class="small muted">Trainings</span></div>
    <div class="card"><div class="meta">Gewicht</div><div class="kpi">${b?.weight ? `${n1(b.weight)} kg` : '–'}</div><span class="small muted">${b?.weight ? 'zuletzt eingetragen' : '<a href="#" data-ftab="body">eintragen</a>'}</span></div>
    <div class="card"><div class="meta">Proteinziel</div><div class="kpi">${state.meals.goalProtein} g</div><span class="small muted">${b?.weight ? `${fmtNum(state.meals.goalProtein / b.weight, 1)} g pro kg` : 'pro Tag'}</span></div>
  </div>`;
}

// ---------- Plan ----------
function planView() {
  const f = F();
  if (!f.workouts.length) return presetPicker();
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('calendar')}Wochenplan</h2><span class="muted small">Tippe einen Tag zum Ändern</span></div>
      <ul class="list">${[1, 2, 3, 4, 5, 6, 0].map(d => { const w = workoutById(f.plan[d]); return `<li data-pday="${d}" style="cursor:pointer"><div class="grow"><div class="row" style="justify-content:space-between"><b>${DOW_LONG[(d + 6) % 7]}</b><span class="${w ? '' : 'muted'}">${esc(w ? w.name : 'Ruhetag')}</span></div>${w ? muscleTags(w.exercises) : ''}</div>${icon('right', 16)}</li>`; }).join('')}</ul></section>
    <section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('dumbbell', 'indigo')}Trainings</h2><button class="btn ghost sm" data-wnew>${icon('plus', 15)} Neu</button></div>
      <ul class="list">${f.workouts.map(w => `<li data-wedit="${w.id}" style="cursor:pointer"><div class="grow"><div class="title">${esc(w.name)}</div>${muscleTags(w.exercises)}<div class="meta" style="margin-top:5px">${w.exercises.map(x => esc(x.name)).join(', ')}</div></div>${icon('right', 16)}</li>`).join('')}</ul></section>
    <details class="card"><summary class="small muted" style="cursor:pointer">Anderen fertigen Plan wählen</summary><div style="margin-top:10px">${presetPicker('Fertige Pläne').replace('<section class="card">', '<div>').replace(/<\/section>$/, '</div>')}</div></details>`;
}

function editWorkout(w) {
  const f = F(), isNew = !w;
  const { el } = formSheet(isNew ? 'Neues Training' : 'Training bearbeiten', [
    { name: 'name', label: 'Name', value: w?.name || '', placeholder: 'z. B. Oberkörper', required: true, autofocus: isNew },
    { name: 'ex', label: 'Übungen (eine pro Zeile, z. B. „Bankdrücken 3x8“)', type: 'textarea', value: w ? exercisesText(w.exercises) : '', placeholder: 'Bankdrücken 3x8\nRudern 3x10\nPlank 3x45 s' },
  ], d => {
    if (!d.name) return false;
    const exercises = parseExercises(d.ex || '');
    if (isNew) f.workouts.push({ id: uid(), name: d.name, exercises }); else Object.assign(w, { name: d.name, exercises });
    save(); refresh();
  }, { extra: `<button type="button" class="btn ghost" data-expick style="width:100%;justify-content:center">${icon('plus', 16)} Übungen aussuchen</button>`, onDelete: isNew ? null : () => { f.workouts = f.workouts.filter(x => x.id !== w.id); for (const k of Object.keys(f.plan)) if (f.plan[k] === w.id) delete f.plan[k]; save(); refresh(); } });
  const form = el.querySelector('form');
  form.querySelector('[data-expick]').onclick = () => pickExercises({ name: form.elements.name.value.trim(), exercises: parseExercises(form.elements.ex.value) }, list => { form.elements.ex.value = exercisesText(list); });
}

// Übungen direkt am heutigen Training ändern: nur die Karte neu zeichnen, eingetippte Gewichte bleiben stehen
function pickForToday(w, btn) {
  const card = btn.closest('section');
  pickExercises(w, list => {
    const typed = Object.fromEntries(w.exercises.map((x, i) => [x.name, card.querySelector(`[name=w${i}]`)?.value]));
    w.exercises = list; save();
    if (!card.isConnected) { refresh(); return; }
    const box = document.createElement('div'); box.innerHTML = workoutCard(w);
    list.forEach((x, i) => { if (typed[x.name]) box.querySelector(`[name=w${i}]`).value = typed[x.name]; });
    card.replaceWith(box.firstElementChild);
    toast('Training angepasst');
  });
}

function editDay(d) {
  const f = F();
  openSheet(DOW_LONG[(d + 6) % 7], `<ul class="list">${[{ id: '', name: 'Ruhetag' }, ...f.workouts].map(w => `<li data-pick="${w.id}" style="cursor:pointer"><span class="grow">${esc(w.name)}</span>${(f.plan[d] || '') === w.id ? icon('check', 18) : ''}</li>`).join('')}</ul>`, {
    onMount(el, close) {
      el.querySelectorAll('[data-pick]').forEach(li => li.onclick = () => { if (li.dataset.pick) f.plan[d] = li.dataset.pick; else delete f.plan[d]; save(); close(); refresh(); });
    },
  });
}

// ---------- Körper ----------
function lineChart(points, unit) {
  if (points.length < 2) return `<div class="empty">${points.length ? 'Ab dem zweiten Eintrag siehst du hier deinen Verlauf.' : 'Noch keine Einträge.'}</div>`;
  const W = 320, H = 130, P = 6;
  const ts = points.map(p => new Date(p.date + 'T12:00').getTime()), vs = points.map(p => p.v);
  const t0 = Math.min(...ts), t1 = Math.max(...ts), lo = Math.min(...vs), hi = Math.max(...vs), r = hi - lo || 1;
  const x = t => P + (t1 === t0 ? 0 : (t - t0) / (t1 - t0)) * (W - 2 * P);
  const y = v => H - P - (v - lo) / r * (H - 2 * P);
  const pts = points.map((p, i) => `${x(ts[i]).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const fmtD = k => new Date(k + 'T12:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
  return `<svg class="fchart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Verlauf">
      <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
      ${points.map((p, i) => `<circle cx="${x(ts[i]).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3" fill="var(--accent)" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
    <div class="row small muted" style="justify-content:space-between"><span>${fmtD(points[0].date)}</span><span>min ${n1(lo)} · max ${n1(hi)} ${unit}</span><span>${fmtD(points.at(-1).date)}</span></div>`;
}

function bodyView() {
  const f = F(), list = bodySorted(), b = latestBody();
  const has = Object.keys(FIELDS).filter(k => list.some(x => x[k] != null));
  if (!has.includes(chartField)) chartField = has[0] || 'weight';
  const [lbl, unit] = FIELDS[chartField];
  const pts = list.filter(x => x[chartField] != null).map(x => ({ date: x.date, v: x[chartField] }));
  const w = list.filter(x => x.weight != null).at(-1)?.weight;
  const w30 = bodyAgo('weight', 30);
  const lo = w ? Math.round(w * 1.6) : null, hi = w ? Math.round(w * 2.2) : null, rec = w ? Math.round(w * 2 / 5) * 5 : null;
  return `<section class="card" style="margin-bottom:14px">
      <div class="card-head"><h2>${badge('scale', 'blue')}Körperwerte</h2><button class="btn sm" data-body>${icon('plus', 15)} Eintragen</button></div>
      ${w ? `<div class="kpis"><div><div class="meta">Gewicht</div><div class="kpi">${n1(w)} kg</div></div>
        <div><div class="meta">30 Tage</div><div class="kpi">${w30 && w30.date !== list.at(-1).date ? signed(Math.round((w - w30.weight) * 10) / 10, 'kg') : '–'}</div></div>
        <div><div class="meta">Ziel</div><div class="kpi">${f.goalWeight ? `${n1(f.goalWeight)} kg` : '<a href="#" data-goalw class="small" style="font-weight:600">festlegen</a>'}</div></div></div>
        ${f.goalWeight ? `<p class="small muted" style="margin:-4px 0 10px">${Math.abs(w - f.goalWeight) < 0.3 ? 'Ziel erreicht.' : `Noch ${n1(Math.round(Math.abs(w - f.goalWeight) * 10) / 10)} kg bis zum Ziel. <a href="#" data-goalw>ändern</a>`}</p>` : ''}` : '<p class="small muted" style="margin-top:0">Trag dein Gewicht und wenn du magst Maße wie Taille oder Oberarm ein. Am besten immer zur selben Tageszeit, z. B. morgens.</p>'}
      ${has.length > 1 ? `<div class="chips">${has.map(k => `<button class="chip ${chartField === k ? 'on' : ''}" data-cf="${k}">${FIELDS[k][0]}</button>`).join('')}</div>` : ''}
      ${has.length ? `<div class="group-label" style="margin-top:4px">${lbl} (${unit})</div>${lineChart(pts, unit)}` : ''}
    </section>
    ${w ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('dumbbell', 'indigo')}Protein passend zum Gewicht</h2></div>
      <p class="small" style="margin-top:0">Für Muskelaufbau werden meist <b>1,6 bis 2,2 g Protein pro kg</b> Körpergewicht empfohlen, bei dir also etwa <b>${lo} bis ${hi} g</b> am Tag. Dein Ziel liegt bei <b>${state.meals.goalProtein} g</b>.</p>
      ${Math.abs(state.meals.goalProtein - rec) >= 5 ? `<button class="btn ghost sm" data-setprot="${rec}">Ziel auf ${rec} g setzen (2 g pro kg)</button>` : '<p class="small muted" style="margin:0">Dein Ziel passt gut.</p>'}</section>` : ''}
    ${list.length ? `<section class="card"><div class="card-head"><h2>${badge('note', 'gray')}Einträge</h2></div>
      <ul class="list">${[...list].reverse().slice(0, 20).map(x => `<li data-bedit="${x.date}" style="cursor:pointer"><div class="grow"><div class="title">${new Date(x.date + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</div>
        <div class="meta">${Object.entries(FIELDS).filter(([k]) => x[k] != null).map(([k, [l, u]]) => `${l} ${n1(x[k])} ${u}`).join(' · ')}</div></div>${icon('right', 16)}</li>`).join('')}</ul></section>` : ''}`;
}

function editBody(date) {
  const f = F();
  const x = f.body.find(b => b.date === date) || { date: today() };
  const last = latestBody() || {};
  formSheet(date ? 'Eintrag bearbeiten' : 'Körperwerte eintragen', [
    { name: 'date', label: 'Datum', type: 'date', value: x.date, required: true },
    { type: 'row', fields: [
      { name: 'weight', label: 'Gewicht (kg)', type: 'number', step: 'any', value: x.weight ?? '', placeholder: last.weight ?? '' },
      { name: 'bodyfat', label: 'Körperfett (%)', type: 'number', step: 'any', value: x.bodyfat ?? '', placeholder: last.bodyfat ?? '' } ] },
    { type: 'row', fields: [
      { name: 'waist', label: 'Taille (cm)', type: 'number', step: 'any', value: x.waist ?? '', placeholder: last.waist ?? '' },
      { name: 'hips', label: 'Hüfte (cm)', type: 'number', step: 'any', value: x.hips ?? '', placeholder: last.hips ?? '' } ] },
    { type: 'row', fields: [
      { name: 'chest', label: 'Brust (cm)', type: 'number', step: 'any', value: x.chest ?? '', placeholder: last.chest ?? '' },
      { name: 'arm', label: 'Oberarm (cm)', type: 'number', step: 'any', value: x.arm ?? '', placeholder: last.arm ?? '' } ] },
  ], d => {
    const e = { date: d.date || today() };
    for (const k of Object.keys(FIELDS)) { const v = num(d[k]); if (v != null && v > 0 && v < 700) e[k] = v; }
    if (Object.keys(e).length < 2) { toast('Bitte mindestens einen Wert eintragen'); return false; }
    if (date && date !== e.date) f.body = f.body.filter(b => b.date !== date);
    addBody(e); refresh(); toast('Gespeichert');
  }, { submitLabel: 'Speichern', onDelete: date ? () => { f.body = f.body.filter(b => b.date !== date); save(); refresh(); } : null });
}

const num = v => { if (v === '' || v == null) return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : Math.round(n * 10) / 10; };

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-ftab]', (e, t) => { e.preventDefault(); tab = t.dataset.ftab; refresh(); scrollTo({ top: 0 }); });
  on(el, 'click', '[data-preset]', async (e, t) => {
    const f = F();
    if (f.workouts.length && !(await ask('Dein aktueller Plan und deine Trainings werden ersetzt. Bisher erledigte Einheiten bleiben gespeichert.', { ok: 'Plan wechseln', title: 'Plan wechseln?' }))) return;
    applyPreset(t.dataset.preset); tab = 'today'; refresh(); toast(`Plan „${PRESETS[t.dataset.preset].label}“ übernommen`);
  });
  on(el, 'submit', '[data-session]', (e, t) => {
    e.preventDefault();
    const w = workoutById(t.dataset.session); if (!w) return;
    const fd = new FormData(t); const weights = {};
    w.exercises.forEach((x, i) => { const v = num(fd.get('w' + i)); if (v != null) weights[x.name] = v; });
    finishSession(w, weights); override = null; refresh(); toast('Training gespeichert. Stark!');
  });
  on(el, 'click', '[data-start]', (e, t) => { override = t.dataset.start; const w = workoutById(override); const card = el.querySelector('[data-start]').closest('section'); card.outerHTML = workoutCard(w); });
  on(el, 'click', '[data-undo]', () => { undoSession(); refresh(); });
  on(el, 'click', '[data-pday]', (e, t) => editDay(Number(t.dataset.pday)));
  on(el, 'click', '[data-wedit]', (e, t) => editWorkout(workoutById(t.dataset.wedit)));
  on(el, 'click', '[data-wnew]', () => editWorkout(null));
  on(el, 'click', '[data-expick]', (e, t) => pickForToday(workoutById(t.dataset.expick), t));
  on(el, 'click', '[data-body]', () => editBody(null));
  on(el, 'click', '[data-bedit]', (e, t) => editBody(t.dataset.bedit));
  on(el, 'click', '[data-cf]', (e, t) => { chartField = t.dataset.cf; refresh(); });
  on(el, 'click', '[data-setprot]', (e, t) => { state.meals.goalProtein = Number(t.dataset.setprot); save(); refresh(); toast(`Proteinziel: ${t.dataset.setprot} g`); });
  on(el, 'click', '[data-goalw]', e => {
    e.preventDefault();
    formSheet('Zielgewicht', [{ name: 'g', label: 'Zielgewicht (kg)', type: 'number', step: 'any', value: F().goalWeight ?? '', autofocus: true }], d => { F().goalWeight = num(d.g); save(); refresh(); }, { submitLabel: 'Speichern' });
  });
}
