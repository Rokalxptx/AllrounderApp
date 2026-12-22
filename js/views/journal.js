// Tagebuch: Stimmung pro Tag, Stichworte, ein paar Zeilen Text, Jahr in Pixeln und Auswertung
import { state, save } from '../store.js';
import { esc, fmtDate, on, today, dkey, addDays, parseKey, MONTHS, DOW } from '../util.js';
import { toast, formSheet, actionMenu } from '../ui.js';
import { icon, badge } from '../icons.js';
import { cameFrom } from '../app.js';

const J = () => { const j = (state.journal ||= {}); j.e ||= {}; j.tags ||= null; return j; };
export const MOODS = [
  [1, 'Mies', '#ef4444'], [2, 'Naja', '#f97316'], [3, 'Okay', '#eab308'], [4, 'Gut', '#22c55e'], [5, 'Super', '#06b6d4'],
];
const DEF_TAGS = ['Sport', 'Freunde', 'Familie', 'Arbeit', 'Schule/Uni', 'Gut geschlafen', 'Müde', 'Krank', 'Draußen', 'Kreativ', 'Entspannt', 'Stress', 'Gutes Essen', 'Gelernt'];
const tagList = () => J().tags || DEF_TAGS;
const PROMPTS = [
  'Was war heute das Beste?', 'Worüber hast du heute gelacht?', 'Was hast du heute gelernt?', 'Wofür bist du heute dankbar?',
  'Was würdest du heute anders machen?', 'Wer hat dir heute gutgetan?', 'Worauf freust du dich morgen?', 'Was hat dich heute überrascht?',
  'Was hast du heute geschafft, worauf du stolz bist?', 'Was hat dich heute Energie gekostet?', 'Welcher Moment heute war ruhig und schön?',
];
const promptOf = k => PROMPTS[Math.abs(Math.round(parseKey(k) / 864e5)) % PROMPTS.length];
const moodOf = m => MOODS.find(x => x[0] === m);
// Gesicht passend zur Stimmung (eigene, schlichte Zeichnung)
const face = (m, size = 30) => {
  const c = moodOf(m)?.[2] || 'var(--muted)', mouth = { 1: 'M9 17c1.5-2 4.5-2 6 0', 2: 'M9 16.5c1.6-1 4.4-1 6 0', 3: 'M9 16h6', 4: 'M9 15c1.6 1.4 4.4 1.4 6 0', 5: 'M8.5 14.5c1.8 2.6 5.2 2.6 7 0' }[m] || 'M9 16h6';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="${c}" opacity=".18"/><circle cx="12" cy="12" r="10" fill="none" stroke="${c}" stroke-width="1.8"/><circle cx="9" cy="10" r="1.2" fill="${c}"/><circle cx="15" cy="10" r="1.2" fill="${c}"/><path d="${mouth}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/></svg>`;
};
const dayOf = () => { const m = location.hash.match(/[?&]d=(\d{4}-\d\d-\d\d)/); return m ? m[1] : null; };
const entry = k => J().e[k];
const fmtLong = k => fmtDate(k, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
let viewEl = null, thisYear = new Date().getFullYear(), year = thisYear, q = '';

export function journalStreak() {
  let n = 0, d = new Date(); if (!entry(dkey(d))) d = addDays(d, -1);
  while (entry(dkey(d))) { n++; d = addDays(d, -1); }
  return n;
}
function stats(days = 30) {
  const from = dkey(addDays(new Date(), -days + 1)), list = Object.entries(J().e).filter(([k, e]) => k >= from && e.m);
  const avg = list.length ? list.reduce((a, [, e]) => a + e.m, 0) / list.length : null;
  const wd = Array.from({ length: 7 }, () => [0, 0]);
  const all = Object.entries(J().e).filter(([, e]) => e.m);
  for (const [k, e] of all) { const w = (parseKey(k).getDay() + 6) % 7; wd[w][0] += e.m; wd[w][1]++; }
  // Stichworte, die mit besserer oder schlechterer Stimmung zusammenfallen
  const base = all.length ? all.reduce((a, [, e]) => a + e.m, 0) / all.length : 0, tagS = {};
  for (const [, e] of all) for (const t of e.t || []) { (tagS[t] ||= [0, 0]); tagS[t][0] += e.m; tagS[t][1]++; }
  const tags = Object.entries(tagS).filter(([, v]) => v[1] >= 3).map(([t, v]) => [t, v[0] / v[1] - base, v[1]]).sort((a, b) => b[1] - a[1]);
  const dist = MOODS.map(([m]) => list.filter(([, e]) => e.m === m).length);
  return { avg, n: list.length, wd, tags, base, dist, total: all.length };
}

// ---------- Eintrag bearbeiten ----------
function editorHtml(k) {
  const e = entry(k) || {}, isToday = k === today();
  return `<section class="card jr-edit" data-jday="${k}">
    <div class="card-head"><h2>${badge('journal', 'amber')}${isToday ? 'Wie war dein Tag?' : esc(fmtLong(k))}</h2>${e.m ? `<span class="small muted" data-jsaved>Gespeichert</span>` : '<span class="small muted" data-jsaved></span>'}</div>
    <div class="jr-moods" role="radiogroup" aria-label="Stimmung">${MOODS.map(([m, l]) => `<button type="button" class="jr-mood ${e.m === m ? 'on' : ''}" data-jm="${m}" role="radio" aria-checked="${e.m === m}" style="--mc:${moodOf(m)[2]}">${face(m, 34)}<span>${l}</span></button>`).join('')}</div>
    <div class="jr-tags">${tagList().map(t => `<button type="button" class="chip ${(e.t || []).includes(t) ? 'on' : ''}" data-jt="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" class="chip jr-addtag" data-jtadd aria-label="Stichwort hinzufügen">${icon('plus', 13)}</button></div>
    <label class="field" style="margin-top:10px"><span>${esc(promptOf(k))}</span><textarea rows="4" data-jx placeholder="Ein paar Zeilen reichen …">${esc(e.x || '')}</textarea></label>
  </section>`;
}
function upd(k, patch) {
  const j = J(), e = { ...(j.e[k] || {}), ...patch };
  if (!e.m && !(e.t || []).length && !(e.x || '').trim()) delete j.e[k]; else j.e[k] = e;
  save();
  const s = viewEl?.querySelector('[data-jsaved]'); if (s) s.textContent = 'Gespeichert';
}

// ---------- Jahr in Pixeln ----------
function pixelsHtml() {
  const t = today(), rows = MONTHS.map((mn, mi) => {
    const dim = new Date(year, mi + 1, 0).getDate();
    return `<div class="jr-prow"><span class="jr-pm">${mn.slice(0, 3)}</span>${Array.from({ length: 31 }, (_, d) => {
      if (d >= dim) return '<i class="x"></i>';
      const k = `${year}-${String(mi + 1).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`, e = entry(k), c = e?.m ? moodOf(e.m)[2] : '';
      return `<i class="${k === t ? 'now' : ''} ${k > t ? 'fut' : ''} ${e && !e.m ? 'txt' : ''}" ${c ? `style="background:${c}"` : ''} ${k <= t ? `data-jopen="${k}"` : ''} title="${k}"></i>`;
    }).join('')}</div>`;
  }).join('');
  return `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('grid', 'violet')}Dein Jahr in Pixeln</h2>
      <div class="row nowrap" style="gap:4px"><button class="icon-btn" data-jy="-1" aria-label="Jahr zurück">${icon('left', 18)}</button><b>${year}</b><button class="icon-btn" data-jy="1" aria-label="Jahr vor" ${year >= new Date().getFullYear() ? 'disabled' : ''}>${icon('right', 18)}</button></div></div>
    <div class="jr-pix">${rows}</div>
    <div class="jr-leg small muted">${MOODS.map(([, l, c]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div></section>`;
}
function statsHtml() {
  const s = stats(30); if (!s.total) return '';
  const mx = Math.max(...s.dist, 1);
  const wd = s.wd.map(([a, n]) => (n ? a / n : null)), wmax = 5;
  return `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('chart', 'green')}Auswertung</h2><span class="small muted">letzte 30 Tage</span></div>
    <div class="hold-sum"><div><span class="meta">Schnitt</span><b>${s.avg != null ? s.avg.toLocaleString('de-DE', { maximumFractionDigits: 1 }) : '–'}</b></div>
      <div><span class="meta">Einträge</span><b>${s.n}</b></div><div><span class="meta">Serie</span><b>${journalStreak()} ${journalStreak() === 1 ? 'Tag' : 'Tage'}</b></div></div>
    <div class="group-label">Stimmungen</div>
    <div class="jr-dist">${MOODS.map(([m, l, c], i) => `<div><span class="jr-db"><i style="height:${s.dist[i] / mx * 100}%;background:${c}"></i></span>${face(m, 22)}<span class="small muted">${s.dist[i]}</span></div>`).join('')}</div>
    ${s.total >= 7 ? `<div class="group-label">Nach Wochentag (alle Einträge)</div><div class="jr-wd">${DOW.map((d, i) => `<div><span class="jr-db"><i style="height:${wd[i] ? wd[i] / wmax * 100 : 0}%;background:${wd[i] ? moodOf(Math.round(wd[i]))[2] : 'transparent'}"></i></span><span class="small muted">${d}</span></div>`).join('')}</div>` : ''}
    ${s.tags.length ? `<div class="group-label">Was deine Stimmung hebt oder drückt</div><ul class="jr-tagfx">${[...s.tags.slice(0, 3), ...s.tags.slice(-2).filter(x => !s.tags.slice(0, 3).includes(x))].filter(x => Math.abs(x[1]) >= 0.15).map(([t, d, n]) => `<li><span>${esc(t)}</span><b class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('de-DE', { maximumFractionDigits: 1 })}</b><span class="small muted">${n} Tage</span></li>`).join('') || '<li class="small muted">Noch keine klaren Muster.</li>'}</ul>
      <p class="small muted" style="margin:6px 0 0">Abweichung vom Schnitt an Tagen mit diesem Stichwort (ab 3 Tagen). Zeigt Zusammenhänge, keine Ursachen.</p>` : ''}</section>`;
}
function listHtml() {
  const qq = q.trim().toLowerCase();
  const all = Object.entries(J().e).filter(([, e]) => (e.x || '').trim() || (e.t || []).length).sort((a, b) => b[0].localeCompare(a[0]));
  const list = qq ? all.filter(([k, e]) => (e.x || '').toLowerCase().includes(qq) || (e.t || []).some(t => t.toLowerCase().includes(qq)) || fmtLong(k).toLowerCase().includes(qq)) : all;
  if (!all.length) return '';
  return `<section class="card" style="margin-top:14px"><div class="card-head"><h2>${badge('note', 'amber')}Einträge</h2><span class="small muted">${all.length}</span></div>
    <label class="md-search" style="margin-bottom:8px">${icon('search', 18)}<input id="jr-q" type="search" placeholder="Einträge durchsuchen …" value="${esc(q)}" autocomplete="off"></label>
    <ul class="jr-list" data-jlist>${listItems(list)}</ul></section>`;
}
const listItems = list => list.slice(0, 60).map(([k, e]) => `<li data-jopen="${k}" role="link" tabindex="0">${e.m ? face(e.m, 26) : `<span class="jr-nof">${icon('note', 16)}</span>`}<div class="grow"><b>${esc(fmtLong(k))}</b>${(e.t || []).length ? `<span class="small muted">${esc(e.t.join(' · '))}</span>` : ''}${e.x ? `<p class="small jr-x">${esc(e.x.slice(0, 160))}${e.x.length > 160 ? ' …' : ''}</p>` : ''}</div></li>`).join('') || '<li class="small muted">Nichts gefunden.</li>';

export function render(el) {
  viewEl = el; J();
  if (thisYear !== new Date().getFullYear()) { if (year === thisYear) year = new Date().getFullYear(); thisYear = new Date().getFullYear(); } // Silvester bei offener App
  const d = dayOf();
  if (d) {
    el.innerHTML = `<div class="page-head"><div><button class="btn plain sm fq-back" data-jback>${icon('left', 16)} Tagebuch</button><h1>${esc(parseKey(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }))}</h1><p class="sub">${esc(fmtLong(d))}</p></div></div>
      ${editorHtml(d)}
      ${entry(d) ? `<button class="btn plain" data-jdel style="margin-top:10px;color:var(--bad-t)">${icon('trash', 15)} Eintrag löschen</button>` : ''}`;
  } else {
    const st = journalStreak();
    el.innerHTML = `<div class="page-head"><div><h1>Tagebuch</h1><p class="sub">${st ? `${icon('flame', 13)} ${st} ${st === 1 ? 'Tag' : 'Tage'} in Folge` : 'Ein Tipp auf dein Gefühl reicht schon'}</p></div></div>
      ${editorHtml(today())}${statsHtml()}${pixelsHtml()}${listHtml()}
      <p class="small muted" style="margin:12px 2px 0">Bleibt auf deinen Geräten: in der App, in deinem Backup und, falls eingerichtet, verschlüsselt im Sync. Stichworte änderst du mit langem Druck auf eines davon.</p>`;
  }
  bind(el);
}
const draw = () => { txtFlush(); if (viewEl?.isConnected) render(viewEl); };
// Kurz nach dem Tippen speichern, beim Verlassen oder Tageswechsel sofort
let txtT = 0, txtP = null;
const txtFlush = () => { clearTimeout(txtT); if (!txtP) return; const [k, v] = txtP; txtP = null; upd(k, { x: v }); };
const txtSave = (k, v) => { if (txtP && txtP[0] !== k) txtFlush(); txtP = [k, v]; clearTimeout(txtT); txtT = setTimeout(txtFlush, 500); };
addEventListener('hashchange', txtFlush, true);
addEventListener('pagehide', txtFlush, true);
addEventListener('visibilitychange', () => { if (document.hidden) txtFlush(); }, true);

let lp = null;
function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  const kOf = t => t.closest('[data-jday]')?.dataset.jday;
  on(el, 'click', '[data-jm]', (e, t) => {
    const k = kOf(t), m = Number(t.dataset.jm), cur = entry(k)?.m;
    upd(k, { m: cur === m ? undefined : m });
    t.parentElement.querySelectorAll('[data-jm]').forEach(b => { const on = Number(b.dataset.jm) === entry(k)?.m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    try { navigator.vibrate?.(10); } catch { /* */ }
    if (!dayOf()) setTimeout(() => { const y = scrollY; draw(); scrollTo(0, y); }, 250);
  });
  on(el, 'click', '[data-jt]', (e, t) => {
    if (lp === 'done') { lp = null; return; } // war ein langer Druck
    const k = kOf(t), tg = t.dataset.jt, cur = new Set(entry(k)?.t || []);
    if (cur.has(tg)) cur.delete(tg); else cur.add(tg);
    upd(k, { t: [...cur] }); t.classList.toggle('on', cur.has(tg));
  });
  on(el, 'click', '[data-jtadd]', () => formSheet('Neues Stichwort', [{ name: 'tag', label: 'Stichwort', placeholder: 'z. B. Musik' }], d => {
    const n = String(d.tag || '').trim().slice(0, 24);
    if (!n) return; if (tagList().includes(n)) { toast('Gibt es schon'); return; }
    J().tags = [...tagList(), n]; save(); draw();
  }, { submitLabel: 'Hinzufügen' }));
  // langer Druck auf ein Stichwort: entfernen
  el.addEventListener('pointerdown', e => { const t = e.target.closest('[data-jt]'); if (!t) return; lp = setTimeout(() => { lp = 'done'; const tg = t.dataset.jt; actionMenu(`Stichwort „${tg}“`, [['del', icon('trash', 18), 'Aus der Liste entfernen (alte Einträge behalten es)', true]], () => { J().tags = tagList().filter(x => x !== tg); save(); draw(); }); }, 650); });
  const stopLp = () => { if (lp && lp !== 'done') { clearTimeout(lp); lp = null; } };
  el.addEventListener('pointerup', stopLp); el.addEventListener('pointercancel', stopLp); el.addEventListener('pointermove', e => { if (Math.abs(e.movementY) > 4) stopLp(); });
  on(el, 'input', '[data-jx]', (e, t) => { const s = el.querySelector('[data-jsaved]'); if (s) s.textContent = '…'; txtSave(kOf(t), t.value); });
  on(el, 'click', '[data-jopen]', (e, t) => { location.hash = `#/journal?d=${t.dataset.jopen}`; });
  on(el, 'click', '[data-jback]', () => { if (cameFrom() === '#/journal') history.back(); else location.hash = '#/journal'; });
  on(el, 'click', '[data-jdel]', () => { const d = dayOf(); if (!d) return; txtFlush(); const old = J().e[d]; delete J().e[d]; save(); toast('Eintrag gelöscht', { action: 'Rückgängig', onAction: () => { J().e[d] = old; save(); draw(); } }); if (cameFrom() === '#/journal') history.back(); else location.hash = '#/journal'; });
  on(el, 'click', '[data-jy]', (e, t) => { year += Number(t.dataset.jy); draw(); });
  on(el, 'input', '#jr-q', (e, t) => { q = t.value; const l = el.querySelector('[data-jlist]'); if (!l) return; const qq = q.trim().toLowerCase(); const all = Object.entries(J().e).filter(([, x]) => (x.x || '').trim() || (x.t || []).length).sort((a, b) => b[0].localeCompare(a[0])); l.innerHTML = listItems(qq ? all.filter(([k, x]) => (x.x || '').toLowerCase().includes(qq) || (x.t || []).some(tg => tg.toLowerCase().includes(qq)) || fmtLong(k).toLowerCase().includes(qq)) : all); });
}
