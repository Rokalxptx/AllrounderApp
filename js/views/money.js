import { state, save, uid } from '../store.js';
import { esc, today, relDay, fmtDate, fmtNum, on, daysUntil } from '../util.js';
import { formSheet, toast, tip } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { M, CATS, CYCLES, parseExpense, addExpense, eur, ymOf, ymLabel, ymShift, monthSummary, subsTotal, nextCharge, monthlyOf, frequentExpenses, monthTotals } from '../services/money.js';

let tab = 'month', catF = ''; // catF: nur Buchungen dieser Kategorie zeigen
let ym = ymOf(), thisYm = ym;

export function render(el) {
  // Monatswechsel bei offener App: vom alten „jetzt“ aufs neue, sonst fehlt das Eingabefeld
  if (thisYm !== ymOf()) { if (ym === thisYm) ym = ymOf(); thisYm = ymOf(); }
  if (ym > ymOf()) ym = ymOf();
  const st = subsTotal();
  el.innerHTML = `<div class="page-head"><div><h1>Finanzen</h1><p class="sub">${tab === 'month' ? 'Ausgaben und Monatsbudget' : `${st.count} Abo${st.count === 1 ? '' : 's'} · ${eur(st.month)} im Monat`}</p></div></div>
    <div class="seg full" style="margin-bottom:14px">${[['month', 'Ausgaben'], ['subs', 'Abos & Verträge']].map(([k, l]) => `<button data-mtab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${tab === 'month' ? monthView() : subsView()}`;
  bind(el);
}

// ---------- Ausgaben ----------
function monthView() {
  const s = monthSummary(ym);
  const prev = monthSummary(ymShift(ym, -1));
  const used = s.budget ? Math.min(100, (s.total + s.pendingSubs) / s.budget * 100) : 0;
  const over = s.budget && s.left < 0;
  const cats = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]);
  const maxCat = Math.max(1, ...cats.map(c => c[1]));
  // Vergleich mit dem Vormonat bis zum gleichen Tag (sonst unfair mitten im Monat)
  const prevSame = s.isNow ? prev.ex.filter(x => Number(x.date.slice(8)) <= s.dayNo).reduce((a, x) => a + x.amount, 0) + prev.charged.filter(c => Number(c.date.slice(8)) <= s.dayNo).reduce((a, c) => a + c.sub.amount, 0) : prev.total;
  const diff = prevSame ? Math.round((s.total - prevSame) / prevSame * 100) : null;
  const days = {};
  if (catF && !s.byCat[catF]) catF = '';
  const only = catF && (CATS[catF] || CATS.other)[0];
  for (const x of s.ex) if (!catF || x.cat === catF) (days[x.date] ||= []).push(x);
  const subsHere = !catF || catF === 'subs' ? s.charged : [];
  return `${tip('money', 'Tippe einfach Betrag und Zweck ein, z. B. <b>„12,50 Döner“</b> oder <b>„Rewe 34,20“</b>. Die Kategorie wird erraten, mit <b>#Freizeit</b> legst du sie selbst fest. Abos zählen automatisch mit.')}
    <div class="month-nav"><button class="icon-btn" data-ym="-1" aria-label="Vorheriger Monat">${icon('left', 18)}</button><b>${esc(ymLabel(ym))}</b><button class="icon-btn" data-ym="1" ${s.isNow ? 'disabled' : ''} aria-label="Nächster Monat">${icon('right', 18)}</button></div>
    ${s.isNow ? `<form class="quick-add" data-exp><input id="exp-quick" type="text" inputmode="text" placeholder="z. B. „12,50 Döner“" autocomplete="off" enterkeyhint="done"><button class="btn" aria-label="Ausgabe speichern">${icon('plus', 18)}</button></form>
    <div class="nl-preview" id="exp-prev" style="margin:-4px 0 8px"></div>
    ${frequentExpenses().length ? `<div class="chips">${frequentExpenses().map(f => `<button class="chip" data-again-exp="${esc(f.note)}|${f.amount}|${f.cat}">${icon('plus', 13)} ${esc(f.note)} ${eur(f.amount)}</button>`).join('')}</div>` : ''}` : ''}
    <section class="card" style="margin-bottom:14px">
      <div class="row nowrap" style="align-items:flex-end;gap:10px">
        <div class="grow"><div class="meta">${s.isNow ? 'Bisher ausgegeben' : 'Ausgegeben'}</div><div class="kpi" style="font-size:30px">${eur(s.total)}</div>
          ${diff != null && isFinite(diff) ? `<div class="small ${diff === 0 ? 'muted' : diff < 0 ? 'up' : 'down'}">${diff === 0 ? 'Etwa so viel wie' : `${diff < 0 ? '▼' : '▲'} ${Math.abs(diff) > 200 ? eur(Math.abs(s.total - prevSame)) : `${Math.abs(diff)} %`} ${diff < 0 ? 'weniger' : 'mehr'} als`} im ${esc(ymLabel(ymShift(ym, -1)).split(' ')[0])}${s.isNow ? ' bis heute' : ''}</div>` : ''}</div>
        <button class="btn ghost sm" data-budget>${icon('target', 15)} ${s.budget ? 'Budget' : 'Budget setzen'}</button>
      </div>
      ${s.budget ? `<div class="bar budget ${over ? 'over' : used > 85 ? 'warn' : ''}" style="margin-top:12px"><i style="width:${used}%"></i></div>
        <div class="small muted" style="margin-top:6px">${over ? `<b style="color:var(--bad-t)">${eur(-s.left)} über dem Budget</b> von ${eur(s.budget)}` : `Noch <b style="color:var(--text)">${eur(s.left)}</b> von ${eur(s.budget)} frei${s.perDay != null ? ` · etwa ${eur(s.perDay, 0)} pro Tag` : ''}`}${s.pendingSubs ? ` · ${eur(s.pendingSubs)} Abos kommen noch` : ''}</div>` : `<p class="small muted" style="margin:10px 0 0">Mit einem Monatsbudget siehst du, wie viel noch frei ist und wie viel du pro Tag ausgeben kannst.</p>`}
    </section>
    ${trendCard()}
    ${cats.length ? `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('chart', 'violet')}Nach Kategorie</h2></div>
      <ul class="list cat-bars">${cats.map(([k, v]) => { const [l, ic, tone] = CATS[k] || CATS.other; return `<li data-catf="${esc(k)}" role="button" tabindex="0" style="cursor:pointer">${badge(ic, tone)}<div class="grow"><div class="row nowrap"><span class="grow title">${esc(l)}</span><b>${eur(v)}</b></div><div class="bar thin"><i style="width:${v / maxCat * 100}%"></i></div></div></li>`; }).join('')}</ul></section>` : ''}
    <section class="card" id="bookings"><div class="card-head"><h2>${badge('wallet', 'green')}Buchungen</h2><button class="btn ghost sm" data-expnew>${icon('plus', 15)} Neu</button></div>
      ${only ? `<div class="chips"><button class="chip on" data-catf="" aria-label="Filter ${esc(only)} aufheben">${esc(only)} ${eur(s.byCat[catF])} ${icon('x', 13)}</button></div>` : ''}
      ${s.ex.length || s.charged.length ? Object.keys(days).sort().reverse().map(d => `<div class="group-label">${esc(relDay(d))} · ${eur(days[d].reduce((a, x) => a + x.amount, 0))}</div>
        <ul class="list">${days[d].map(x => { const [l, ic, tone] = CATS[x.cat] || CATS.other; return `<li data-exp-edit="${x.id}" style="cursor:pointer">${badge(ic, tone)}<div class="grow"><div class="title">${esc(x.note || l)}</div><div class="meta">${esc(l)}</div></div><b>${eur(x.amount)}</b></li>`; }).join('')}</ul>`).join('')
        + (subsHere.length ? `<div class="group-label">Abos in diesem Monat</div><ul class="list">${subsHere.map(c => `<li>${badge('repeat', 'violet')}<div class="grow"><div class="title">${esc(c.sub.name)}</div><div class="meta">${esc(fmtDate(c.date))} · automatisch</div></div><b>${eur(c.sub.amount)}</b></li>`).join('')}</ul>` : '')
        : `<div class="empty">${s.isNow ? 'Noch keine Ausgaben in diesem Monat.' : 'Keine Ausgaben in diesem Monat.'}</div>`}
    </section>`;
}

// Letzte 6 Monate als Balken, antippen öffnet den Monat
function trendCard() {
  const now = ymOf(), until = ym > ymShift(now, -6) ? now : ymShift(ym, 2);
  const list = monthTotals(6, until), used = list.filter(m => m.total > 0);
  if (used.length < 2) return '';
  const top = Math.max(...list.map(m => m.total)), b = M().budget && M().budget <= top * 2.5 ? M().budget : null; // weit entferntes Budget würde die Balken plattdrücken
  const max = Math.max(top, b || 0);
  const past = used.filter(m => m.ym !== now), avg = past.length ? past.reduce((a, m) => a + m.total, 0) / past.length : null;
  return `<section class="card" style="margin-bottom:14px"><div class="card-head"><h2>${badge('chart', 'green')}Verlauf</h2>${avg != null ? `<span class="muted small">Schnitt ${eur(avg, 0)} im Monat</span>` : ''}</div>
    <div class="mtrend">${list.map(m => `<button type="button" data-ymgo="${m.ym}" class="${m.ym === ym ? 'on' : ''}" aria-label="${esc(ymLabel(m.ym))}: ${eur(m.total)}"><span class="v">${m.total ? fmtNum(m.total, 0) : ''}</span><span class="t"><i class="${b && m.total > b ? 'over' : ''}" style="height:${(m.total / max * 100).toFixed(1)}%"></i>${b ? `<em style="bottom:${(b / max * 100).toFixed(1)}%"></em>` : ''}</span><span class="m">${esc(ymLabel(m.ym).slice(0, 3))}</span></button>`).join('')}</div>
    ${b ? '<p class="small muted" style="margin:8px 0 0">Die gestrichelte Linie ist dein Budget.</p>' : ''}</section>`;
}

export function editExpense(x) {
  const isNew = !x;
  formSheet(isNew ? 'Neue Ausgabe' : 'Ausgabe bearbeiten', [
    { type: 'row', fields: [
      { name: 'amount', label: 'Betrag (€)', type: 'number', step: '0.01', value: x?.amount ?? '', required: true, autofocus: isNew },
      { name: 'date', label: 'Datum', type: 'date', value: x?.date || today() },
    ] },
    { name: 'note', label: 'Wofür?', value: x?.note || '', placeholder: 'z. B. Wocheneinkauf' },
    { name: 'cat', label: 'Kategorie', type: 'select', value: x?.cat || 'other', options: Object.fromEntries(Object.entries(CATS).map(([k, [l]]) => [k, l])) },
  ], d => {
    if (!(d.amount > 0)) { toast('Bitte einen Betrag über 0 eingeben'); return false; }
    const amount = Math.round(d.amount * 100) / 100;
    const cat = isNew && d.cat === 'other' && d.note ? parseExpense(`${amount} ${d.note}`)?.cat || 'other' : d.cat;
    if (isNew) addExpense({ amount, note: d.note, cat, date: d.date || today() });
    else { Object.assign(x, { amount, note: d.note, cat: d.cat, date: d.date || x.date }); save(); }
    refresh();
  }, { onDelete: isNew ? null : () => { M().expenses = M().expenses.filter(e => e.id !== x.id); save(); refresh(); } });
}

function editBudget() {
  formSheet('Monatsbudget', [
    { name: 'budget', label: 'Wie viel möchtest du im Monat höchstens ausgeben? (€, inkl. Abos)', type: 'number', step: '1', value: M().budget ?? '', placeholder: 'z. B. 800', autofocus: true },
  ], d => { M().budget = d.budget > 0 ? d.budget : null; save(); refresh(); }, { extra: '<p class="small muted">Leer lassen, um das Budget zu entfernen.</p>' });
}

// ---------- Abos ----------
function subsView() {
  const st = subsTotal();
  const list = M().subs.map(s => ({ s, next: nextCharge(s) })).sort((a, b) => (a.s.paused - b.s.paused) || (a.next || '9').localeCompare(b.next || '9'));
  return `${tip('subs', 'Trage Abos und Verträge einmal ein: Netflix, Handy, Fitnessstudio, Versicherungen. Die App rechnet sie in deine Monatsausgaben ein und zeigt dir, was als Nächstes abgebucht wird.')}
    <div class="kpi-tiles" style="margin-bottom:14px">
      <div class="card"><div class="meta">Pro Monat</div><div class="kpi">${eur(st.month)}</div><span class="small muted">${st.count} aktiv</span></div>
      <div class="card"><div class="meta">Pro Jahr</div><div class="kpi">${eur(st.year, 0)}</div><span class="small muted">hochgerechnet</span></div>
    </div>
    <section class="card"><div class="card-head"><h2>${badge('repeat', 'violet')}Abos & Verträge</h2><button class="btn ghost sm" data-subnew>${icon('plus', 15)} Neu</button></div>
      ${list.length ? `<ul class="list">${list.map(({ s, next }) => { const n = next ? daysUntil(next) : null; return `<li data-sub="${s.id}" style="cursor:pointer" class="${s.paused || !next ? 'muted-row' : ''}">${badge('repeat', s.paused ? 'gray' : 'violet')}
        <div class="grow"><div class="title">${esc(s.name)}</div><div class="meta">${esc(CYCLES[s.cycle] || '')}${s.paused ? ' · pausiert' : next ? ` · nächste Abbuchung ${n === 0 ? '<b>heute</b>' : n === 1 ? '<b>morgen</b>' : n <= 7 ? `<b>in ${n} Tagen</b>` : esc(fmtDate(next, { day: 'numeric', month: 'short' }))}` : ' · beendet'}</div></div>
        <div style="text-align:right"><b>${eur(s.amount)}</b>${s.cycle !== 'monthly' ? `<div class="meta">${eur(monthlyOf(s))}/Monat</div>` : ''}</div></li>`; }).join('')}</ul>`
        : '<div class="empty empty-cta">Noch keine Abos eingetragen.<button class="btn ghost sm" data-subnew>Erstes Abo hinzufügen</button></div>'}
    </section>`;
}

function editSub(s) {
  const isNew = !s;
  formSheet(isNew ? 'Neues Abo' : 'Abo bearbeiten', [
    { name: 'name', label: 'Name', value: s?.name || '', placeholder: 'z. B. Netflix', required: true, autofocus: isNew },
    { type: 'row', fields: [
      { name: 'amount', label: 'Betrag (€)', type: 'number', step: '0.01', value: s?.amount ?? '', required: true },
      { name: 'cycle', label: 'Abbuchung', type: 'select', value: s?.cycle || 'monthly', options: CYCLES },
    ] },
    { type: 'row', fields: [
      { name: 'start', label: 'Erste/nächste Abbuchung', type: 'date', value: s?.start || today() },
      { name: 'end', label: 'Läuft bis (optional)', type: 'date', value: s?.end || '' },
    ] },
    { name: 'note', label: 'Notiz (z. B. Kündigungsfrist)', value: s?.note || '' },
    { name: 'paused', label: 'Pausiert / gekündigt', type: 'checkbox', value: !!s?.paused },
  ], d => {
    if (!d.name || !(d.amount > 0)) { toast('Name und Betrag ausfüllen'); return false; }
    const data = { name: d.name, amount: Math.round(d.amount * 100) / 100, cycle: d.cycle, start: d.start || today(), end: d.end || '', note: d.note, paused: d.paused, pausedAt: d.paused ? s?.pausedAt || (s?.paused ? null : today()) : null };
    if (isNew) M().subs.push({ id: uid(), ...data }); else Object.assign(s, data);
    save(); refresh();
  }, { onDelete: isNew ? null : () => { M().subs = M().subs.filter(x => x.id !== s.id); save(); refresh(); } });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-mtab]', (e, t) => { tab = t.dataset.mtab; refresh(); });
  on(el, 'click', '[data-ym]', (e, t) => { ym = ymShift(ym, Number(t.dataset.ym)); refresh(); });
  on(el, 'click', '[data-ymgo]', (e, t) => { ym = t.dataset.ymgo; refresh(); });
  on(el, 'click', '[data-budget]', editBudget);
  on(el, 'click', '[data-catf]', (e, t) => { catF = t.dataset.catf; refresh(); if (catF) document.getElementById('bookings')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  on(el, 'click', '[data-expnew]', () => editExpense(null));
  on(el, 'click', '[data-exp-edit]', (e, t) => { const x = M().expenses.find(y => y.id === t.dataset.expEdit); if (x) editExpense(x); });
  on(el, 'click', '[data-subnew]', () => editSub(null));
  on(el, 'click', '[data-sub]', (e, t) => { const s = M().subs.find(y => y.id === t.dataset.sub); if (s) editSub(s); });
  on(el, 'input', '#exp-quick', (e, t) => {
    const pv = el.querySelector('#exp-prev'); if (!pv) return;
    const p = t.value.trim() ? parseExpense(t.value) : null;
    pv.innerHTML = !t.value.trim() ? '' : p ? `<span class="nl-kind">Ausgabe</span> <b>${eur(p.amount)}</b> ${p.note ? esc(p.note) : ''} <span class="nl-chip">${esc(CATS[p.cat][0])}</span>` : '<span class="muted small">Betrag fehlt, z. B. „12,50 Döner“</span>';
  });
  on(el, 'click', '[data-again-exp]', (e, t) => {
    const parts = t.dataset.againExp.split('|'), cat = parts.pop(), amount = parts.pop(), note = parts.join('|');
    const x = addExpense({ note, amount: Number(amount), cat: CATS[cat] ? cat : 'other' });
    refresh();
    toast(`${eur(x.amount)} · ${note} gespeichert`, { action: 'Rückgängig', onAction: () => { M().expenses = M().expenses.filter(y => y.id !== x.id); save(); refresh(); } });
  });
  on(el, 'submit', '[data-exp]', e => {
    e.preventDefault();
    const inp = el.querySelector('#exp-quick');
    const p = parseExpense(inp.value);
    if (!p) { toast('Bitte mit Betrag eingeben, z. B. „12,50 Döner“'); inp.focus(); return; }
    const x = addExpense(p);
    refresh();
    toast(`${eur(p.amount)} gespeichert · ${CATS[p.cat][0]}`, { action: 'Rückgängig', onAction: () => { M().expenses = M().expenses.filter(y => y.id !== x.id); save(); refresh(); } });
    el.querySelector('#exp-quick')?.focus();
  });
}
