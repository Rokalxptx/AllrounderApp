import { state, save } from '../store.js';
import { esc, timeAgo, on, fmtDate } from '../util.js';
import { toast, formSheet, ask } from '../ui.js';
import { refresh } from '../app.js';
import { icon, badge } from '../icons.js';
import { fetchMail, isConnected, disconnect, score, findDate, gmailLink, senderName } from '../services/gmail.js';
import { editEvent } from './calendar.js';

let showAll = false;
let loading = false;

export function render(el) {
  const m = state.mail;
  const list = [...m.messages].sort((a, b) => b.date - a.date);
  const important = list.filter(x => x.score >= 2);
  const shown = showAll ? list.filter(x => x.score > -10) : important;

  el.innerHTML = `
    <div class="page-head"><div><h1>E-Mails</h1>
      <p class="sub">${m.lastUpdate ? `Abgerufen ${timeAgo(m.lastUpdate)}` : 'Nur lesen · Gmail'}</p></div>
      ${m.clientId ? `<button class="btn" data-fetch ${loading ? 'disabled' : ''}>${loading ? 'Lädt …' : `${icon('refresh', 17)} Abrufen`}</button>` : ''}</div>
    ${!m.clientId ? setupCard() : ''}
    ${m.clientId ? `
      <div class="chips"><button class="chip ${!showAll ? 'on' : ''}" data-all="0">Wichtig (${important.length})</button><button class="chip ${showAll ? 'on' : ''}" data-all="1">Alle der letzten 7 Tage</button>
        <button class="chip" data-rules>Regeln</button></div>
      <section class="card">
        ${shown.length ? `<ul class="list">${shown.map(x => { const d = findDate(x.subject + ' ' + x.snippet); return `
          <li class="mail-item" style="align-items:flex-start">
            <div class="grow">
              <div class="row nowrap"><span class="from title">${esc(senderName(x.from))}</span><span class="spacer"></span><span class="meta">${timeAgo(x.date)}</span></div>
              <div class="title" style="${x.unread ? 'font-weight:600' : ''}">${esc(x.subject)}</div>
              <div class="meta" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(x.snippet)}</div>
              <div class="row" style="gap:6px;margin-top:6px">
                ${(x.why || []).map(w => `<span class="chip">${esc(w)}</span>`).join('')}
                <a class="btn ghost sm" href="${gmailLink(x.id)}" target="_blank" rel="noopener">${icon('external', 15)} Öffnen</a>
                ${d ? `<button class="btn ghost sm" data-cal="${x.id}" data-date="${d}">${icon('calendar', 15)} ${fmtDate(d, { day: 'numeric', month: 'short' })} in Kalender</button>` : ''}
              </div>
            </div>
          </li>`; }).join('')}</ul>`
        : `<div class="empty">${m.lastUpdate ? 'Keine wichtigen Mails.' : 'Tippe auf „Abrufen“, um dich mit Gmail zu verbinden.'}</div>`}
      </section>
      <div class="row" style="margin-top:12px"><button class="btn plain sm" data-disconnect>Verbindung trennen</button></div>` : ''}`;
  bind(el);
}

function setupCard() {
  return `<section class="card">
    <h2>Gmail verbinden</h2>
    <p class="muted small">Die App liest deine Mails nur (kein Senden, kein Löschen). Dafür braucht es einmalig eine kostenlose „OAuth Client-ID“ von Google. Eine Schritt-für-Schritt-Anleitung steht in der README der App. Danach hier einfügen:</p>
    <form class="quick-add" data-client><input id="client-id" type="text" placeholder="xxxx.apps.googleusercontent.com" autocomplete="off"><button class="btn">Speichern</button></form>
  </section>`;
}

async function doFetch() {
  loading = true; refresh();
  try { await fetchMail(); toast('Postfach aktualisiert'); }
  catch (e) { toast(e.message); }
  loading = false;
  if (location.hash.startsWith('#/mail')) refresh();
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-fetch]', doFetch);
  on(el, 'click', '[data-all]', (e, t) => { showAll = t.dataset.all === '1'; refresh(); });
  on(el, 'submit', '[data-client]', e => {
    e.preventDefault();
    const v = el.querySelector('#client-id').value.trim();
    if (!/\.apps\.googleusercontent\.com$/.test(v)) { toast('Das sieht nicht wie eine Google Client-ID aus'); return; }
    state.mail.clientId = v; save(); refresh();
  });
  on(el, 'click', '[data-disconnect]', async () => { if (await ask('Die abgerufenen Mails werden aus der App entfernt.', { ok: 'Trennen', title: 'Gmail trennen?' })) { disconnect(); refresh(); } });
  on(el, 'click', '[data-cal]', (e, t) => {
    const msg = state.mail.messages.find(x => x.id === t.dataset.cal);
    editEvent(null, t.dataset.date, { title: msg.subject, allDay: true, note: `Aus E-Mail von ${senderName(msg.from)}` });
  });
  on(el, 'click', '[data-rules]', editRules);
}

function editRules() {
  const r = state.mail.rules;
  formSheet('Regeln für wichtige Mails', [
    { name: 'vip', label: 'VIP-Absender (Adresse oder Teil davon, eine pro Zeile)', type: 'textarea', value: r.vip.join('\n'), placeholder: 'chef@firma.de\n@schule.de' },
    { name: 'keywords', label: 'Schlagwörter im Betreff/Text', type: 'textarea', value: r.keywords.join('\n') },
    { name: 'ignore', label: 'Immer ignorieren (Absender)', type: 'textarea', value: r.ignore.join('\n') },
  ], data => {
    for (const k of ['vip', 'keywords', 'ignore']) r[k] = data[k].split('\n').map(x => x.trim()).filter(Boolean);
    state.mail.messages.forEach(m => { m.score = score(m); });
    save(); refresh();
  });
}

export { isConnected };
