import { state, save, uid } from '../store.js';
import { esc, today, dkey, parseKey, addDays, startOfWeek, occurrenceStart, DOW, MONTHS, REPEAT_LABELS, fmtDate, relDay, on } from '../util.js';
import { formSheet, toast, openSheet, tip, longPress, actionMenu, withUndo } from '../ui.js';
import { holidayOn } from '../services/holidays.js';
import { bdaysOn } from '../services/birthdays.js';
import { examsOn } from '../services/study.js';
import { myEarnings, earnTimeTxt, divOn } from '../services/stocks.js';
// Quartalszahlen deiner Aktien (Watchlist und Depot) als Hinweis im Kalender
const earnOn = k => myEarnings(60).filter(e => e.date === k);
const bdayTxt = (b, k) => `${b.name}${b.year ? ` (${Number(k.slice(0, 4)) - b.year})` : ''}`;
import { eventsOn, whenText, fullWhen, mapsUrl, isSeries, atDate, changeOne, changeAll, deleteOne, deleteFrom, moveBy } from '../services/events.js';
import { importIcs, exportIcs, download } from '../services/ics.js';
import { refresh } from '../app.js';
import { addFromText, previewHtml } from '../services/capture.js';
import { icon, badge } from '../icons.js';
import { editTodo, toggleTodo } from './todos.js';

let sel = today();
let mode = state.settings.calMode || 'month';
let cursor = new Date();

const COLORS = { '': 'Standard', '#ef4444': 'Rot', '#f59e0b': 'Orange', '#10b981': 'Grün', '#0ea5e9': 'Blau', '#8b5cf6': 'Lila', '#ec4899': 'Pink' };

const todosOn = k => state.todos.filter(t => t.due === k);

// Die App bleibt oft tagelang offen: Stand der Kalender auf „heute“, wandert er mit, sonst landet „+“ auf gestern
let day = today();
function followToday() {
  const k = today(); if (k === day) return;
  if (sel === day) { sel = k; cursor = new Date(); }
  day = k;
}

export function render(el) {
  followToday();
  const head = `<div class="page-head"><div><h1>Kalender</h1></div>
    <div class="row nowrap"><div class="seg">${[['month', 'Monat'], ['week', 'Woche'], ['list', 'Liste']].map(([k, l]) => `<button data-mode="${k}" class="${mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <button class="btn ghost" data-ics aria-label="Import und Export">${icon('download', 17)}</button>
    <button class="btn" data-add aria-label="Neuer Termin">${icon('plus', 17)}<span class="hide-sm"> Termin</span></button></div></div>`;
  const quick = `<form class="quick-add" data-qev style="margin-bottom:4px"><input id="ev-quick" type="text" autocomplete="off" placeholder="Termin eintippen … z. B. „Friseur Samstag 10 Uhr“"><button class="btn" aria-label="Termin speichern">${icon('plus', 18)}</button></form><div class="nl-preview inline" id="ev-prev"></div>`;
  el.innerHTML = head + quick + tip('calendar', 'Tippe auf einen Tag, um seine Termine zu sehen, und auf <b>+</b>, um dort etwas einzutragen. Aufgaben mit Datum erscheinen automatisch. Termine aus Google oder Apple importierst du über das Download-Symbol.') + (mode === 'month' ? monthView() : mode === 'week' ? weekView() : listView());
  bind(el);
}

function monthView() {
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const first = startOfWeek(new Date(y, m, 1));
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(first, i), k = dkey(d);
    if (i === 35 && d.getMonth() !== m) break;
    const evs = eventsOn(k), tds = todosOn(k).filter(t => !t.done), hol = holidayOn(k), bds = bdaysOn(k), exs = examsOn(k);
    const dots = [...evs.slice(0, 3).map(e => e.color || 'var(--accent)'), ...(exs.length ? ['var(--warn)'] : []), ...(bds.length ? ['#db2777'] : []), ...(tds.length ? ['var(--muted)'] : []), ...(earnOn(k).length ? ['#8b5cf6'] : []), ...(divOn(k).length ? ['#16a34a'] : [])];
    cells.push(`<button class="cal-day ${d.getMonth() !== m ? 'out' : ''} ${k === today() ? 'today' : ''} ${k === sel ? 'sel' : ''} ${hol && !hol.informal ? 'hol' : ''}" data-day="${k}" ${hol ? `title="${esc(hol.name)}"` : ''}>
      <span class="n">${d.getDate()}</span>
      <span class="dots">${dots.slice(0, 4).map(c => `<i class="dot" style="background:${esc(c)}"></i>`).join('')}</span>
      ${hol ? `<span class="lbl hol-lbl">${esc(hol.name)}</span>` : ''}${exs.slice(0, 1).map(s => `<span class="lbl exam-lbl">${esc(s.name)}</span>`).join('')}${bds.slice(0, 1).map(b => `<span class="lbl bday-lbl">${esc(b.name)}</span>`).join('')}${evs.slice(0, (hol ? 1 : 2) - Math.min(1, bds.length)).map(e => `<span class="lbl"${e.color ? ` style="background:color-mix(in srgb, ${esc(e.color)} 16%, transparent);color:color-mix(in srgb, ${esc(e.color)} 75%, var(--text))"` : ''}>${esc(e.title)}</span>`).join('')}
    </button>`);
  }
  return `<section class="card">
      <div class="card-head"><button class="icon-btn" data-nav="-1" aria-label="Zurück">${icon('left')}</button>
        <h2>${MONTHS[m]} ${y}</h2>
        <div class="row nowrap"><button class="btn plain sm" data-today>Heute</button><button class="icon-btn" data-nav="1" aria-label="Weiter">${icon('right')}</button></div></div>
      <div class="cal-grid">${DOW.map(d => `<div class="dow">${d}</div>`).join('')}${cells.join('')}</div>
    </section>
    <section class="card" style="margin-top:14px">${dayAgenda(sel)}</section>`;
}

function weekView() {
  const start = startOfWeek(cursor);
  const days = [...Array(7)].map((_, i) => dkey(addDays(start, i)));
  return `<section class="card" style="margin-bottom:14px">
      <div class="card-head"><button class="icon-btn" data-nav="-1" aria-label="Zurück">${icon('left')}</button>
      <h2>${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}</h2>
      <div class="row nowrap"><button class="btn plain sm" data-today>Heute</button><button class="icon-btn" data-nav="1" aria-label="Weiter">${icon('right')}</button></div></div></section>
    <div class="grid cols-2">${days.map(k => `<section class="card">${dayAgenda(k, true)}</section>`).join('')}</div>`;
}

// Liste: alles der nächsten 60 Tage, nur Tage mit Einträgen
function listView() {
  const start = new Date();
  const days = [];
  for (let i = 0; i < 60; i++) {
    const k = dkey(addDays(start, i));
    if (eventsOn(k).length || todosOn(k).some(t => !t.done) || holidayOn(k) || bdaysOn(k).length || examsOn(k).length || earnOn(k).length || divOn(k).length) days.push(k);
  }
  return days.length ? `<div class="agenda">${days.map(k => `<section class="card" style="margin-bottom:10px">${dayAgenda(k, true, true)}</section>`).join('')}</div>`
    : '<section class="card"><div class="empty">In den nächsten 60 Tagen ist nichts geplant.</div></section>';
}

function dayAgenda(k, compact = false, hideDone = false) {
  const evs = eventsOn(k), tds = todosOn(k), hol = holidayOn(k), bds = bdaysOn(k);
  const title = compact ? `${['Heute', 'Morgen'].includes(relDay(k)) ? relDay(k) + ', ' : ''}${fmtDate(k, { weekday: 'long', day: 'numeric', month: 'short' })}` : `${relDay(k)}${relDay(k) !== fmtDate(k) ? ' · ' + fmtDate(k) : ''}`;
  return `<div class="card-head"><h2 style="${k === today() ? 'color:var(--accent-t)' : ''}">${esc(title)}</h2><button class="icon-btn" data-add="${k}" aria-label="Termin hinzufügen">${icon('plus', 18)}</button></div>
    ${hol ? `<div class="chip ${hol.informal ? '' : 'green'}" style="margin-bottom:6px">${esc(hol.name)}</div>` : ''}
    ${examsOn(k).map(s => `<a class="chip amber" href="#/study" style="margin:0 6px 6px 0;text-decoration:none">${icon('grad', 13)} Klausur: ${esc(s.name)}${s.examTime ? ` · ${esc(s.examTime)}` : ''}${s.room ? ` · ${esc(s.room)}` : ''}</a>`).join('')}
    ${bds.map(b => `<a class="chip pink" href="#/birthdays" style="margin:0 6px 6px 0;text-decoration:none">${icon('cake', 13)} Geburtstag: ${esc(bdayTxt(b, k))}</a>`).join('')}
    ${earnOn(k).map(e => `<a class="chip violet" href="#/stocks?s=${encodeURIComponent(e.sym)}" style="margin:0 6px 6px 0;text-decoration:none">${icon('trend', 13)} Quartalszahlen: ${esc(state.stocks.quotes[e.sym]?.name || e.sym)}${e.time ? ` · ${esc(earnTimeTxt(e.time))}` : ''}</a>`).join('')}
    ${divOn(k).map(e => `<a class="chip green" href="#/stocks?s=${encodeURIComponent(e.sym)}" style="margin:0 6px 6px 0;text-decoration:none">${icon('wallet', 13)} Dividende (ca.): ${esc(state.stocks.quotes[e.sym]?.name || e.sym)}${e.eur != null && !state.stocks.privacy ? ` · ${e.eur.toFixed(2).replace('.', ',')} €` : ''}</a>`).join('')}
    ${!evs.length && !tds.length && !bds.length && !examsOn(k).length && !earnOn(k).length && !divOn(k).length ? `<div class="empty">Nichts geplant. <a href="#" data-add="${k}" onclick="return false">Termin eintragen</a></div>` : ''}
    <ul class="list">
      ${evs.map(e => `<li data-ev="${e.id}" data-k="${k}" style="cursor:pointer"><span class="timebar" style="background:${esc(e.color || 'var(--accent)')}"></span>
        <div class="grow"><div class="title">${esc(e.title)}</div>
        <div class="meta">${esc(whenText(e, k))}${isSeries(e) ? ' · ' + REPEAT_LABELS[e.repeat] : ''}${e.remind !== '' && e.remind != null && !e.allDay ? ' · Erinnerung' : ''}</div>
        ${e.place ? `<div class="meta">${esc(e.place)}</div>` : ''}</div>${e.place ? `<a class="icon-btn" href="${esc(mapsUrl(e.place))}" target="_blank" rel="noopener" aria-label="${esc(e.place)} in Karten öffnen">${icon('pin', 18)}</a>` : ''}</li>`).join('')}
      ${tds.filter(t => !hideDone || !t.done).map(t => `<li class="${t.done ? 'done' : ''}"><input type="checkbox" class="check" data-todo="${t.id}" ${t.done ? 'checked' : ''} aria-label="${esc(t.title)}">
        <div class="grow" data-edittodo="${t.id}" style="cursor:pointer"><div class="title">${esc(t.title)}</div><div class="meta">Aufgabe</div></div></li>`).join('')}
    </ul>`;
}

function bind(el) {
  if (!el.dataset.qbound) {
    el.dataset.qbound = '1';
    on(el, 'input', '#ev-quick', (e, t) => { const pv = el.querySelector('#ev-prev'); if (pv) pv.innerHTML = t.value.trim() ? previewHtml(t.value, 'event') : ''; });
    on(el, 'submit', '[data-qev]', e => {
      e.preventDefault();
      const inp = el.querySelector('#ev-quick'); if (!inp.value.trim()) return;
      const r = addFromText(inp.value, 'event'); if (!r) return;
      sel = r.item.date; cursor = parseKey(r.item.date);
      refresh(); toast(`„${r.item.title}“ · ${relDay(r.item.date)}${r.item.time ? ' ' + r.item.time : ''}`, { action: 'Bearbeiten', onAction: () => editEvent(r.item) });
    });
  }
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-mode]', (e, t) => { mode = t.dataset.mode; state.settings.calMode = mode; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-nav]', (e, t) => {
    const n = Number(t.dataset.nav);
    if (mode === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + n, 1);
    else cursor = addDays(cursor, 7 * n);
    refresh();
  });
  // Wischen über Monat/Woche: links = weiter, rechts = zurück
  let sw = null;
  el.addEventListener('touchstart', e => {
    const card = e.target.closest('section');
    sw = card && card.querySelector('[data-nav]') && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, card } : null;
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (!sw) return;
    const t = e.changedTouches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) sw.card.querySelector(`[data-nav="${dx < 0 ? 1 : -1}"]`)?.click();
    sw = null;
  }, { passive: true });
  longPress(el, '[data-ev]', it => eventMenu(it.dataset.ev, it.dataset.k));
  on(el, 'click', '[data-today]', () => { cursor = new Date(); sel = today(); refresh(); });
  on(el, 'click', '[data-day]', (e, t) => { sel = t.dataset.day; refresh(); });
  on(el, 'click', '[data-add]', (e, t) => editEvent(null, t.dataset.add || sel));
  on(el, 'click', '[data-ics]', icsMenu);
  on(el, 'click', '[data-ev]', (e, t) => { if (!e.target.closest('a')) openEvent(t.dataset.ev, t.dataset.k); });
  on(el, 'change', '[data-todo]', (e, t) => { toggleTodo(t.dataset.todo); refresh(); });
  on(el, 'click', '[data-edittodo]', (e, t) => editTodo(state.todos.find(x => x.id === t.dataset.edittodo)));
}

// Erster Tag des angetippten Termins (bei Serien der gewählte, nicht der allererste)
const startOf = (e, k) => (k && occurrenceStart(e, k)) || e.date;

// Schnellmenü für Termine (lange drücken / Rechtsklick)
export function eventMenu(id, day) {
  const e = state.events.find(x => x.id === id);
  if (!e) return;
  const k = startOf(e, day), series = isSeries(e);
  actionMenu(e.title, [
    ['tomorrow', icon('sunrise', 18), 'Einen Tag später'], ['week', icon('right', 18), 'Eine Woche später'],
    ['dup', icon('repeat', 18), 'Duplizieren'], ['share', icon('share', 18), 'Teilen'], ...(e.place ? [['map', icon('pin', 18), 'In Karten öffnen']] : []), ['edit', icon('note', 18), 'Bearbeiten'], ['del', icon('trash', 18), 'Löschen', true],
  ], a => {
    if (a === 'tomorrow' || a === 'week') {
      const n = a === 'week' ? 7 : 1;
      withUndo(`${series ? 'Nur dieser Termin: v' : 'V'}erschoben auf ${relDay(dkey(addDays(parseKey(k), n)))}`, () => { moveBy(e, k, n); }); refresh();
    }
    else if (a === 'dup') { const { uidExt, src, ...rest } = atDate(e, k); state.events.push({ ...rest, id: uid(), repeat: 'none', until: '', skip: [], countdown: false }); save(); refresh(); toast('Termin dupliziert'); }
    else if (a === 'map') window.open(mapsUrl(e.place), '_blank', 'noopener');
    else if (a === 'share') {
      const text = `${e.title} – ${fullWhen(e, k)}${e.place ? '\n' + e.place : ''}${e.note ? '\n' + e.note : ''}`;
      if (navigator.share) navigator.share({ title: e.title, text }).catch(() => {});
      else navigator.clipboard?.writeText(text).then(() => toast('In die Zwischenablage kopiert'), () => toast(fullWhen(e, k)));
    }
    else if (a === 'edit') openEvent(id, k);
    else if (a === 'del') askDelete(e, k);
  });
}

function askDelete(e, k) {
  const gone = (msg, fn) => { withUndo(msg, fn); refresh(); };
  const all = () => { state.events = state.events.filter(x => x.id !== e.id); };
  if (!isSeries(e)) return gone('Termin gelöscht', all);
  actionMenu(`„${e.title}“ löschen`, [['one', icon('calendar', 18), `Nur ${fmtDate(k)}`], ['from', icon('right', 18), 'Diesen und alle danach'], ['all', icon('trash', 18), 'Ganze Serie', true]], a => {
    if (a === 'one') gone('Ein Termin gelöscht', () => deleteOne(e, k));
    else if (a === 'from') gone('Termine ab hier gelöscht', () => deleteFrom(e, k));
    else gone('Serie gelöscht', all);
  });
}

// Termin öffnen. Bei einer Serie zuerst fragen, was geändert werden soll
export function openEvent(id, day) {
  const e = state.events.find(x => x.id === id);
  if (!e) return;
  if (!isSeries(e)) return editEvent(e);
  const k = startOf(e, day);
  actionMenu(e.title, [['one', icon('calendar', 18), `Nur ${fmtDate(k)} bearbeiten`], ['all', icon('repeat', 18), 'Alle Termine bearbeiten'], ['del', icon('trash', 18), 'Löschen', true]],
    a => (a === 'del' ? askDelete(e, k) : editEvent(e, k, {}, a)));
}

// scope: 'one' = nur der Termin am Tag date, 'all' = ganze Serie
export function editEvent(ev, date = ev?.date || today(), preset = {}, scope = 'all') {
  const isNew = !ev, one = !isNew && scope === 'one';
  const e = ev ? atDate(ev, date) : { title: '', date, endDate: '', time: '', endTime: '', allDay: false, place: '', repeat: 'none', until: '', remind: '15', color: '', note: '', ...preset };
  formSheet(isNew ? 'Neuer Termin' : one ? 'Diesen Termin bearbeiten' : 'Termin bearbeiten', [
    { name: 'title', label: 'Titel', value: e.title, placeholder: 'z. B. Zahnarzt', autofocus: true, required: true },
    { type: 'row', fields: [
      { name: 'date', label: 'Datum', type: 'date', value: e.date, required: true },
      { name: 'endDate', label: 'Bis (mehrere Tage)', type: 'date', value: e.endDate || '' },
    ] },
    { type: 'qdates', for: 'date', required: true },
    { name: 'allDay', label: 'Ganztägig', type: 'checkbox', value: e.allDay },
    { type: 'row', when: { field: 'allDay', is: 'false' }, fields: [
      { name: 'time', label: 'Beginn', type: 'time', value: e.time },
      { name: 'endTime', label: 'Ende', type: 'time', value: e.endTime },
    ] },
    { name: 'place', label: 'Ort', value: e.place || '', placeholder: 'z. B. Praxis Dr. Meier, Hauptstr. 5' },
    { type: 'row', fields: [
      ...(one ? [] : [{ name: 'repeat', label: 'Wiederholen', type: 'select', value: e.repeat || 'none', options: REPEAT_LABELS }]),
      { name: 'remind', label: 'Erinnerung', type: 'select', value: e.remind ?? '', options: { '': 'Keine', '0': 'Zum Beginn', '5': '5 Min. vorher', '15': '15 Min. vorher', '30': '30 Min. vorher', '60': '1 Std. vorher' } },
    ] },
    ...(one ? [] : [{ name: 'until', label: 'Wiederholen bis (leer = ohne Ende)', type: 'date', value: e.until || '', when: { field: 'repeat', not: 'none' } }]),
    { name: 'color', label: 'Farbe', type: 'select', value: e.color || '', options: COLORS },
    { name: 'countdown', label: 'Countdown auf der Startseite zeigen', type: 'checkbox', value: !!e.countdown },
    { name: 'note', label: 'Notiz', type: 'textarea', value: e.note },
  ], data => {
    if (!data.title) return false;
    if (data.endDate && data.endDate < data.date) { toast('„Bis“ liegt vor dem Datum'); return false; }
    if (data.endDate === data.date) data.endDate = '';
    if (data.repeat === 'none') data.until = '';
    if (data.until && data.until < data.date) { toast('„Wiederholen bis“ liegt vor dem Datum'); return false; }
    if (isNew) state.events.push({ id: uid(), ...data });
    else if (one) changeOne(ev, date, data);
    else changeAll(ev, date, data);
    save(); refresh();
  }, { onDeleteAsk: isNew ? null : () => (one ? (withUndo('Ein Termin gelöscht', () => deleteOne(ev, date)), refresh()) : askDelete(ev, date)) });
}

function icsMenu() {
  openSheet('Kalender importieren / exportieren', `
    <p class="small muted" style="margin-top:0">Termine aus Google Kalender, Apple Kalender oder Outlook als .ics-Datei importieren, oder alle Termine hier als .ics exportieren. Dieselbe Datei nochmal zu importieren ist kein Problem: Bekanntes wird nur aktualisiert.</p>
    <div class="row">
      <label class="btn ghost" style="cursor:pointer">${icon('upload', 17)} .ics importieren<input type="file" accept=".ics,text/calendar" hidden data-icsfile></label>
      <button type="button" class="btn ghost" data-icsexport>${icon('download', 17)} Alle exportieren</button>
    </div>
    <div class="actions"><button type="button" class="btn ghost" data-close>Schließen</button></div>`, {
    onMount(el, close) {
      el.querySelector('[data-icsfile]').onchange = async ev => {
        const f = ev.target.files[0]; if (!f) return;
        try { const r = await importIcs(await f.text()); toast([`${r.added} importiert`, r.updated && `${r.updated} aktualisiert`, r.skipped && `${r.skipped} schon vorhanden`].filter(Boolean).join(', ')); close(); refresh(); }
        catch { toast('Datei konnte nicht gelesen werden'); }
      };
      el.querySelector('[data-icsexport]').onclick = () => { download('hub-kalender.ics', exportIcs(), 'text/calendar'); };
    },
  });
}
