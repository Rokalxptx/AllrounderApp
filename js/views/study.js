import { state, save, uid } from '../store.js';
import { esc, on, daysUntil, fmtDate, fmtNum, today } from '../util.js';
import { formSheet, toast, tip } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { ST, upcomingExams, logMinutes, weekMinutes, totalMinutes, weekTotal, average, fmtMin, plan } from '../services/study.js';

let tab = 'overview';
const COLORS = ['#2b55d9', '#0b8468', '#c92f66', '#b85f0c', '#8a5cf0', '#1d7f95', '#d99a12', '#566273'];
const color = s => s.color || COLORS[ST().subjects.indexOf(s) % COLORS.length];
const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '#';

export function render(el) {
  const next = upcomingExams()[0];
  el.innerHTML = `<div class="page-head"><div><h1>Studium</h1><p class="sub">${next ? `Nächste Klausur: ${esc(next.name)} ${countTxt(next.examDate)}` : 'Lernen, Klausuren und Noten'}</p></div></div>
    <div class="seg full" style="margin-bottom:14px">${[['overview', 'Übersicht'], ['grades', 'Noten']].map(([k, l]) => `<button data-stab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${tab === 'overview' ? overview() : grades()}`;
  bind(el);
}

const countTxt = d => { const n = daysUntil(d); return n === 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`; };

function overview() {
  const links = ST().links;
  const subs = ST().subjects;
  const exams = upcomingExams();
  const wk = weekTotal();
  return `${tip('study', 'Hier startest du deine <b>Klausur-Arena</b> mit einem Tipp. Trag deine Fächer mit Klausurtermin ein: Die App zählt die Tage runter, zeigt Klausuren im Kalender und im Briefing und merkt sich, wie lange du pro Fach gelernt hast.')}
    ${links.map(l => `<a class="card study-launch" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener" data-link="${l.id}">
        <span class="ib lg indigo">${icon('grad', 24)}</span><div class="grow"><b>${esc(l.name)}</b><span class="small muted">Lernen, Quiz, Karteikarten · öffnet in Claude</span></div>${icon('external', 18)}</a>`).join('')}
    <div class="row" style="margin:-4px 0 14px;justify-content:flex-end"><button class="btn plain sm" data-links>${icon('settings', 14)} Lern-Links verwalten</button></div>
    ${todayPlan()}
    ${exams.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('clock', 'pink')}Klausuren</h2><span class="muted small">${exams.length} anstehend</span></div>
      <div class="cd-grid">${exams.slice(0, 4).map(s => { const n = daysUntil(s.examDate); return `<div class="cd" data-sedit="${s.id}" style="cursor:pointer;border-top:3px solid ${color(s)}"><div class="cd-n">${n === 0 ? 'Heute' : n}</div><div class="cd-u">${n === 0 ? '' : n === 1 ? 'Tag' : 'Tage'}</div>
        <div class="cd-t title">${esc(s.name)}</div><div class="meta">${esc(fmtDate(s.examDate, { weekday: 'short', day: 'numeric', month: 'short' }))}${s.examTime ? ` · ${esc(s.examTime)}` : ''}</div></div>`; }).join('')}</div></section>` : ''}
    <section class="card"><div class="card-head"><h2>${badge('note', 'blue')}Fächer</h2><button class="btn ghost sm" data-snew>${icon('plus', 15)} Fach</button></div>
      ${subs.length ? `<p class="small muted" style="margin-top:0">Diese Woche gelernt: <b style="color:var(--text)">${fmtMin(wk)}</b> · nach dem Lernen auf +30 tippen</p>
      <ul class="list">${subs.map(s => { const w = weekMinutes(s.id); return `<li>
        <span class="subj-dot" style="background:${color(s)}"></span>
        <div class="grow" data-sedit="${s.id}" style="cursor:pointer"><div class="title">${esc(s.name)}</div>${(p => p ? `<div class="bar thin" style="margin:5px 0 3px"><i style="width:${p.pct * 100}%;background:${color(s)}"></i></div><div class="meta">${fmtMin(p.done)} von ${p.goal / 60} Std.${p.left <= 0 ? ' · Lernziel erreicht' : p.perDay ? ` · <b>${fmtMin(p.perDay)} pro Tag</b> bis zur Klausur` : ''}</div>` : '')(plan(s))}
          <div class="meta">${s.grade != null ? `Note ${fmtNum(s.grade, 1)}` : s.examDate ? `${s.examDate < today() ? 'Klausur vorbei · Note eintragen' : `Klausur ${countTxt(s.examDate)}`}` : 'Kein Klausurtermin'} · ${w ? `${fmtMin(w)} diese Woche` : 'diese Woche noch nicht gelernt'}</div></div>
        <div class="stepper"><button class="icon-btn" data-learn="${s.id}:-15" aria-label="15 Minuten abziehen" ${w ? '' : 'disabled'}>${icon('minus', 16)}</button><button class="icon-btn add wide" data-learn="${s.id}:30" aria-label="30 Minuten gelernt">+30</button></div></li>`; }).join('')}</ul>`
      : `<div class="empty empty-cta">Noch keine Fächer. Leg deine Module an, z. B. Mathe oder Marketing, mit Klausurtermin.<button class="btn ghost sm" data-snew>Erstes Fach anlegen</button></div>`}
    </section>
    <div class="row" style="margin-top:12px"><a class="btn ghost sm" href="#/focus">${icon('clock', 15)} Fokus-Timer zum Lernen</a></div>`;
}

// Was heute ansteht: Fächer mit Lernziel und Klausur, nach Dringlichkeit
function todayPlan() {
  const items = ST().subjects.map(s => ({ s, p: plan(s), w: 0 })).filter(x => x.p && x.p.perDay && x.p.left > 0)
    .map(x => ({ ...x, today: ST().log[today()]?.[x.s.id] || 0 }))
    .sort((a, b) => a.p.days - b.p.days);
  if (!items.length) return '';
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('target', 'green')}Heute lernen</h2></div>
    <ul class="list">${items.map(({ s, p, today: t }) => `<li><span class="subj-dot" style="background:${color(s)}"></span><div class="grow"><div class="title">${esc(s.name)}</div><div class="meta">${t >= p.perDay ? '<span class="up">Tagesziel geschafft</span>' : `noch ${fmtMin(p.perDay - t)} heute`} · Klausur in ${p.days} Tag${p.days === 1 ? '' : 'en'}</div></div>
      <span class="chip ${t >= p.perDay ? 'green' : ''}" style="white-space:nowrap">${t} / ${p.perDay} Min.</span></li>`).join('')}</ul></section>`;
}

function grades() {
  const a = average();
  const graded = ST().subjects.filter(s => s.grade != null);
  return `<div class="kpi-tiles" style="margin-bottom:14px">
      <div class="card"><div class="meta">Notenschnitt</div><div class="kpi">${a ? fmtNum(a.avg, 2) : '–'}</div><span class="small muted">${a ? `aus ${a.n} Fach${a.n === 1 ? '' : 'ern'}${graded.some(s => s.ects) ? ', nach ECTS gewichtet' : ''}` : 'noch keine Noten'}</span></div>
      <div class="card"><div class="meta">ECTS bestanden</div><div class="kpi">${a ? fmtNum(a.ects, 0) : 0}</div><span class="small muted">Leistungspunkte</span></div></div>
    <section class="card"><div class="card-head"><h2>${badge('star', 'amber')}Noten</h2></div>
      ${ST().subjects.length ? `<ul class="list">${ST().subjects.map(s => `<li data-sedit="${s.id}" style="cursor:pointer"><span class="subj-dot" style="background:${color(s)}"></span>
        <div class="grow"><div class="title">${esc(s.name)}</div><div class="meta">${s.ects ? `${fmtNum(s.ects, 0)} ECTS · ` : ''}${fmtMin(totalMinutes(s.id))} gelernt</div></div>
        ${s.grade != null ? `<span class="chip ${s.grade <= 2 ? 'green' : s.grade <= 4 ? '' : 'red'}">${fmtNum(s.grade, 1)}</span>` : '<span class="meta">offen</span>'}</li>`).join('')}</ul>`
      : '<div class="empty">Leg zuerst unter Übersicht deine Fächer an.</div>'}
    </section>`;
}

export function editSubject(s) {
  const isNew = !s;
  formSheet(isNew ? 'Neues Fach' : 'Fach bearbeiten', [
    { name: 'name', label: 'Fach / Modul', value: s?.name || '', placeholder: 'z. B. Mathematik', required: true, autofocus: isNew },
    { type: 'row', fields: [
      { name: 'examDate', label: 'Klausur am', type: 'date', value: s?.examDate || '' },
      { name: 'examTime', label: 'Uhrzeit', type: 'time', value: s?.examTime || '' },
    ] },
    { type: 'row', fields: [
      { name: 'room', label: 'Raum', value: s?.room || '', placeholder: 'optional' },
      { name: 'ects', label: 'ECTS', type: 'number', step: '0.5', value: s?.ects ?? '' },
    ] },
    { name: 'goalHours', label: 'Lernziel in Stunden (optional, z. B. 30)', type: 'number', step: '1', value: s?.goalHours ?? '' },
    { name: 'grade', label: 'Note (wenn schon da, z. B. 1,7)', type: 'number', step: '0.1', value: s?.grade ?? '' },
  ], d => {
    if (!d.name) return false;
    if (d.grade != null && (d.grade < 1 || d.grade > 5)) { toast('Die Note muss zwischen 1,0 und 5,0 liegen'); return false; }
    const data = { name: d.name, examDate: d.examDate || '', examTime: d.examTime || '', room: d.room, ects: d.ects > 0 ? d.ects : null, grade: d.grade ?? null, goalHours: d.goalHours > 0 ? d.goalHours : null };
    if (isNew) ST().subjects.push({ id: uid(), ...data }); else Object.assign(s, data);
    save(); refresh();
  }, { onDelete: isNew ? null : () => { ST().subjects = ST().subjects.filter(x => x.id !== s.id); save(); refresh(); } });
}

function editLinks() {
  const L = ST().links;
  formSheet('Lern-Links', [
    { name: 'list', label: 'Ein Link pro Zeile: Name | https://…', type: 'textarea', value: L.map(l => `${l.name} | ${l.url}`).join('\n') },
  ], d => {
    const next = (d.list || '').split('\n').map(x => x.trim()).filter(Boolean).map(line => {
      const i = line.lastIndexOf('|');
      const name = (i > 0 ? line.slice(0, i) : line).trim(), url = (i > 0 ? line.slice(i + 1) : line).trim();
      return { id: L.find(l => l.url === url)?.id || uid(), name: name || url, url };
    });
    const bad = next.find(l => !/^https:\/\/\S+$/i.test(l.url));
    if (bad) { toast(`Ungültiger Link: ${bad.url}`); return false; }
    ST().links = next; save(); refresh();
  }, { extra: '<p class="small muted">Zum Beispiel deine Klausur-Arena, Moodle oder Vorlesungsfolien. Leer lassen entfernt alle Links.</p>' });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-stab]', (e, t) => { tab = t.dataset.stab; refresh(); });
  on(el, 'click', '[data-snew]', () => editSubject(null));
  on(el, 'click', '[data-sedit]', (e, t) => { const s = ST().subjects.find(x => x.id === t.dataset.sedit); if (s) editSubject(s); });
  on(el, 'click', '[data-links]', editLinks);
  on(el, 'click', '[data-learn]', (e, t) => {
    const [id, m] = t.dataset.learn.split(':');
    logMinutes(id, Number(m));
    const s = ST().subjects.find(x => x.id === id);
    refresh();
    if (Number(m) > 0) toast(`${s?.name}: ${fmtMin(weekMinutes(id))} diese Woche`, { action: 'Rückgängig', onAction: () => { logMinutes(id, -Number(m)); refresh(); } });
  });
  on(el, 'click', '[data-link]', () => { state.study.lastOpen = Date.now(); save({ touch: false }); });
}
