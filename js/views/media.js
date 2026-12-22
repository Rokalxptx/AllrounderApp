// Anime & Serien: Gesehenes bewerten, Merkliste, Empfehlungen aus deinem Geschmack
import { save } from '../store.js';
import { esc, on, fmtNum } from '../util.js';
import { toast, openSheet } from '../ui.js';
import { refresh, refreshBg as refreshWhenIdle } from '../app.js';
import { icon } from '../icons.js';
import {
  KINDS, M, loadDb, dbNow, byKey, genreNames, tagNames, rate, unrate, toggleList, hide, unhide, seenOf, recommend, reason, similar,
  quickQueue, skipQuick, isLater, gName, chainOf, groupedRated, search, details, stats, ratedList, RATE_LABEL, STATUS,
} from '../services/media.js';

const TABS = [['for', 'Für dich'], ['seen', 'Gesehen'], ['list', 'Merkliste'], ['browse', 'Entdecken']];
const FACES = [[2, '😖', 'Schlecht'], [4, '😕', 'Mäh'], [6, '🙂', 'Okay'], [8, '😀', 'Gut'], [10, '🤩', 'Top']];
const FOR_F = [['all', 'Alle'], ['tv', 'Serien'], ['film', 'Filme'], ['short', 'Kurz'], ['air', 'Läuft gerade'], ['top', 'Top bewertet']];
const forOk = (x, f) => f === 'tv' ? x.k === 's' || ['TV', 'ONA'].includes(x.f) : f === 'film' ? x.f === 'Film' : f === 'short' ? (x.f === 'Film' || (x.e && x.e <= 13)) : f === 'air' ? x.st === 1 : f === 'top' ? (x.s || 0) >= 80 : true;
let forF = 'all', viewEl = null, browse = { g: null, sort: 'pop', n: 60 }, seenSort = 'date', q = '';

// Farben der Bewertung: 1–3 rot, 4–6 gelb, 7–9 grün, 10 blau
const rc = r => (r == null ? '' : r >= 10 ? 'top' : r >= 7 ? 'hi' : r >= 4 ? 'mid' : 'lo');
const kind = () => (M().kind === 's' ? 's' : 'a');
const metaLine = x => [x.f && x.k === 'a' ? x.f : x.ty, x.y ? (x.ye && x.ye !== x.y ? `${x.y}–${x.ye}` : x.st === 1 ? `seit ${x.y}` : x.y) : '', x.e ? `${x.e} Folgen` : '', x.k === 'a' ? x.sd : x.n].filter(Boolean).join(' · ');
const scoreBadge = x => (x.s ? `<span class="md-score">${icon('star', 11)} ${fmtNum(x.s / 10, 1)}</span>` : '');
const myBadge = x => { const s = seenOf(x.key); return s ? `<span class="md-mine ${s.st} ${rc(s.r)}">${s.st === 'dropped' ? '✕' : s.r != null ? s.r : '✓'}</span>` : M().list.includes(x.key) ? `<span class="md-mine list">${icon('pinned', 11)}</span>` : ''; };
const cover = (x, cls = '') => `<div class="md-cover ${cls}" style="--c:${esc(x.col || '#2a2f3a')}">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</div>`;
const card = (x, extra = '') => `<button type="button" class="md-card" data-md="${x.key}" aria-label="${esc(x.t)}">${cover(x)}${myBadge(x)}${extra}<b class="md-t">${esc(x.t)}</b><span class="md-m">${esc(x.y || '')}${x.s ? ` · ★ ${fmtNum(x.s / 10, 1)}` : ''}</span></button>`;
const row = (title, items, more = '') => (items.length ? `<section class="md-row"><div class="md-row-h"><h3>${title}</h3>${more}</div><div class="md-scroll">${items.map(x => card(x)).join('')}</div></section>` : '');

export function render(el) {
  viewEl = el;
  const k = kind(), m = M(), d = dbNow(k);
  const head = `<div class="page-head"><div><h1>Anime & Serien</h1><p class="sub">${d ? `${fmtNum(d.items.length, 0)} ${KINDS[k].plural} · ${ratedList(k).length} bewertet` : 'Deine Empfehlungen'}</p></div>
    <div class="seg sm" role="tablist">${Object.entries(KINDS).map(([kk, v]) => `<button data-mkind="${kk}" class="${k === kk ? 'on' : ''}" aria-pressed="${k === kk}">${v.plural}</button>`).join('')}</div></div>
    <label class="md-search">${icon('search', 18)}<input id="md-q" type="search" placeholder="${KINDS[k].label} suchen und bewerten …" value="${esc(q)}" autocomplete="off" enterkeyhint="search"></label>
    <div id="md-results"></div>
    <div class="seg full md-tabs" style="margin:12px 0 14px">${TABS.map(([t, l]) => `<button data-mtab="${t}" class="${m.tab === t ? 'on' : ''}">${l}${t === 'list' && m.list.filter(x => x[0] === k).length ? ` <span class="md-n">${m.list.filter(x => x[0] === k).length}</span>` : ''}</button>`).join('')}</div>`;
  if (!d) {
    el.innerHTML = `${head}<div class="md-grid">${'<div class="md-card skel-card"><div class="md-cover skel"></div></div>'.repeat(9)}</div>`;
    loadDb(k).then(() => { if (viewEl === el && el.isConnected) refreshWhenIdle('media'); }).catch(() => { if (viewEl === el) el.querySelector('.md-grid').outerHTML = '<div class="card"><div class="empty">Die Liste konnte nicht geladen werden. Bitte später nochmal versuchen.</div></div>'; });
    bind(el); return;
  }
  const body = m.tab === 'seen' ? seenHtml(k) : m.tab === 'list' ? listHtml(k) : m.tab === 'browse' ? browseHtml(k, d) : forHtml(k);
  const nh = m.tab === 'for' ? m.hidden.filter(x => x[0] === k).length : 0;
  el.innerHTML = head + body + (nh ? `<div style="text-align:center;margin:18px 0 4px"><button type="button" class="btn plain sm" data-mtab="list">${icon('eyeoff', 16)} ${nh} weggeklickt · ansehen</button></div>` : '');
  if (q) showResults(el);
  bind(el);
}

// ---------- Für dich ----------
function forHtml(k) {
  const res = recommend(k), L = KINDS[k];
  const quick = `<button type="button" class="md-quick" data-quick>${icon('sparkle', 20)}<div><b>Schnell bewerten</b><span class="small muted">${res.rated.length ? `${res.rated.length} bewertet. Je mehr, desto besser die Tipps.` : `Tippe bei bekannten ${L.plural} auf ein Gesicht, den Rest überspringst du.`}</span></div>${icon('right', 18)}</button>`;
  if (res.cold) {
    const pop = res.list.slice(0, 18).map(o => o.x);
    return `<section class="card md-intro"><h2>So funktioniert's</h2><p class="small muted" style="margin:4px 0 12px">Bewerte ein paar ${L.plural}, die du schon gesehen hast. Daraus lernt die App deinen Geschmack (Genres, Themen, Studios) und schlägt dir passende Titel vor. Ab 3 Bewertungen geht's los.</p>${quick}</section>
      ${row(`Beliebt bei allen`, pop)}`;
  }
  const L0 = forF === 'all' ? res.list : res.list.filter(o => forOk(o.x, forF)), top = L0.find(o => !o.isSeq) || L0[0];
  const seqs = L0.filter(o => o.isSeq && o !== top).slice(0, 14).map(o => o.x);
  const liked = res.rated.filter(e => (e.s.r ?? 0) >= 8).sort((a, b) => b.s.r - a.s.r || (b.s.d || '').localeCompare(a.s.d || ''));
  const because = liked.slice(0, 2).map(e => ({ e, items: similar(e.x, 14).filter(y => !seenOf(y.key) && !M().hidden.includes(y.key)) })).filter(b => b.items.length >= 3);
  const gems = L0.filter(o => !o.isSeq && (o.x.s || 0) >= 78 && o.x.rank > 800).slice(0, 12).map(o => o.x);
  const airing = L0.filter(o => o.x.st === 1 && !o.isSeq).slice(0, 12).map(o => o.x);
  const rest = L0.filter(o => o !== top && !o.isSeq).slice(0, 30);
  const chips = `<div class="md-chips md-forf">${FOR_F.filter(([f]) => k === 'a' || !['film'].includes(f)).map(([f, l]) => `<button type="button" class="chip ${forF === f ? 'on' : ''}" data-forf="${f}">${l}</button>`).join('')}</div>`;
  if (!top) return `${chips}<section class="card"><div class="empty">Dafür gibt es gerade keine Tipps. Probier einen anderen Filter.</div></section>`;
  return `${chips}${heroHtml(top, res)}
    ${forF === 'all' ? quick : ''}
    ${row('Weiterschauen: Fortsetzungen & Filme', seqs)}
    ${because.map(b => row(`Weil du <i>${esc(b.e.x.t)}</i> mochtest`, b.items)).join('')}
    ${row(k === 'a' ? 'Läuft gerade' : 'Laufende Serien', airing)}
    ${row('Versteckte Perlen', gems)}
    <div class="group-label">Mehr für dich</div>
    <ul class="md-list">${rest.map(o => listRow(o.x, `<span class="md-match">${o.match}\u00a0%</span><span class="small muted md-why">${esc(reason(o, res))}</span>`)).join('')}</ul>`;
}
function heroHtml(o, res) {
  if (!o) return '';
  const x = o.x, g = genreNames(x).slice(0, 3);
  return `<section class="md-hero" data-md="${x.key}" role="button" tabindex="0" style="--c:${esc(x.col || '#3a3f4a')}">
    <div class="md-hero-bg" style="background-image:url('${esc(x.img)}')"></div>
    ${cover(x, 'lg')}
    <div class="md-hero-txt"><span class="md-pill">${icon('sparkle', 12)} Top-Tipp · ${o.match}\u00a0% Match</span>
      <h2>${esc(x.t)}</h2><div class="small">${esc(metaLine(x))}</div>
      <div class="md-genres">${g.map(t => `<span>${esc(t)}</span>`).join('')}</div>
      <div class="small md-why">${esc(reason(o, res))}</div>
      <div class="md-hero-act"><button type="button" class="btn sm" data-mlist="${x.key}">${icon(M().list.includes(x.key) ? 'check' : 'plus', 15)} Merken</button><button type="button" class="btn plain sm" data-mseen="${x.key}">Schon gesehen</button><button type="button" class="btn plain sm" data-mhide="${x.key}" aria-label="Nicht interessiert">${icon('x', 15)}</button></div></div>
  </section>`;
}
const listRow = (x, extra = '') => `<li class="md-li" data-md="${x.key}" role="button" tabindex="0">${cover(x, 'sm')}<div class="grow"><b>${esc(x.t)}</b><span class="small muted">${esc(metaLine(x))}</span>${extra ? `<div class="md-li-x">${extra}</div>` : ''}</div>${myBadge(x)}</li>`;

// ---------- Gesehen ----------
function seenHtml(k) {
  const st = stats(k), L = KINDS[k];
  let G = groupedRated(k);
  if (!G.length) return `<section class="card"><div class="empty empty-cta">Noch nichts bewertet. Such oben nach einem Titel oder bewerte mehrere am Stück.<button class="btn ghost sm" data-quick>Schnell bewerten</button></div></section>`;
  G = G.sort(seenSort === 'rating' ? (a, b) => (b.avg ?? -1) - (a.avg ?? -1) : seenSort === 'az' ? (a, b) => a.root.t.localeCompare(b.root.t) : (a, b) => b.d.localeCompare(a.d));
  return `<div class="md-stats"><div><b>${st.n}</b><span>${L.plural}${st.seasons > st.n ? ` · ${st.seasons} Staffeln` : ''}</span></div><div><b>${st.avg != null ? fmtNum(st.avg, 1) : '–'}</b><span>Ø Bewertung</span></div><div><b>${fmtNum(st.hours, 0)}</b><span>Stunden ca.</span></div></div>
    ${st.topG.length ? `<p class="small muted" style="margin:10px 2px 0">Deine Lieblingsgenres: <b>${st.topG.map(esc).join(', ')}</b></p>` : ''}
    <div class="row" style="justify-content:space-between;align-items:center;margin:14px 0 8px"><button class="btn ghost sm" data-quick>${icon('sparkle', 15)} Schnell bewerten</button>
      <div class="seg sm">${[['date', 'Neu'], ['rating', 'Note'], ['az', 'A–Z']].map(([s2, l]) => `<button data-msort="${s2}" class="${seenSort === s2 ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <ul class="md-list">${G.map(groupRow).join('')}</ul>`;
}
// ein Eintrag je Reihe: bei mehreren Staffeln Ø-Bewertung und die einzelnen Staffeln als Punkte
function groupRow(g) {
  const x = g.root, multi = g.entries.length > 1 || g.chain.length > 1;
  const r = g.avg != null ? Math.round(g.avg * 10) / 10 : null, rr = r != null ? Math.round(r) : null;
  const meta = multi ? [x.k === 'a' ? x.sd : x.n, `${g.entries.length}${g.chain.length > g.entries.length ? ` von ${g.chain.length}` : ''} Staffeln`, g.eps ? `${g.eps} Folgen` : ''].filter(Boolean).join(' · ') : metaLine(g.entries[0].x);
  const badge = `<span class="md-mine ${g.st} ${rc(rr)}">${g.st === 'dropped' ? '✕' : r != null ? fmtNum(r, Number.isInteger(r) ? 0 : 1) : '✓'}</span>`;
  const seasons = multi ? `<div class="md-seasons">${g.chain.map((c, i) => { const s2 = g.entries.find(e => e.x.i === c.i)?.s; return `<span class="${s2 ? (s2.r != null ? rc(s2.r) : 'ok') : ''}" title="${esc(c.t)}">S${i + 1}${s2?.r != null ? ` ${s2.r}` : s2 ? ' ✓' : ''}</span>`; }).join('')}</div>` : '';
  const status = g.st !== 'done' ? `<span class="chip ${g.st === 'dropped' ? 'red' : 'amber'}">${STATUS[g.st]}</span>` : '';
  return `<li class="md-li" data-md="${(multi ? x : g.entries[0].x).key}" role="button" tabindex="0">${cover(x, 'sm')}<div class="grow"><b>${esc(x.t)}</b><span class="small muted">${esc(meta)}</span>
    <div class="md-li-x">${r != null ? `<span class="md-stars">${stars(r)} <b class="rt-${rc(rr)}">${fmtNum(r, Number.isInteger(r) ? 0 : 1)}</b> ${esc(RATE_LABEL[rr])}${multi ? ' <span class="muted">Ø</span>' : ''}</span>` : ''}${status}</div>${seasons}</div>${badge}</li>`;
}
const stars = r => { const n = r / 2; return `<span class="st5">${[0, 1, 2, 3, 4].map(i => `<i class="${n >= i + 1 ? 'f' : n >= i + 0.5 ? 'h' : ''}"></i>`).join('')}</span>`; };

// ---------- Merkliste ----------
function listHtml(k) {
  const items = M().list.filter(x => x[0] === k).map(byKey).filter(Boolean);
  // Weggeklickt („Nicht interessiert“): neueste zuerst, mit „Zurückholen“
  const hid = M().hidden.filter(x => x[0] === k).map(byKey).filter(Boolean).reverse();
  const L = KINDS[k];
  const list = items.length ? `<ul class="md-list">${items.map(x => listRow(x, `<button type="button" class="btn plain sm" data-mseen="${x.key}">Gesehen</button>`)).join('')}</ul>`
    : `<section class="card"><div class="empty">Deine Merkliste ist leer. Tippe bei einem Titel auf „Merken“, dann landet er hier.</div></section>`;
  const hidden = hid.length ? `<section class="md-hidden"><div class="md-row-h" style="margin-top:22px;display:flex;justify-content:space-between;align-items:center;gap:8px"><h3>Weggeklickt <span class="md-n">${hid.length}</span></h3>${hid.length > 1 ? `<button type="button" class="btn plain sm" data-munhideall>Alle zurückholen</button>` : ''}</div>
    <p class="small muted" style="margin:0 0 8px">Diese ${L.plural} hast du bei den Empfehlungen mit dem ✕ weggeklickt. Zurückholen zeigt sie wieder in den Tipps.</p>
    <ul class="md-list">${hid.map(x => listRow(x, `<button type="button" class="btn plain sm" data-munhide="${x.key}">Zurückholen</button>`)).join('')}</ul></section>` : '';
  return list + hidden;
}

// ---------- Entdecken ----------
function browseHtml(k, d) {
  const gs = d.genres.map((g, i) => [gName(g), i]).sort((a, b) => a[0].localeCompare(b[0], 'de'));
  let items = d.items.filter(x => !isLater(x, d) && x.st !== 2);
  if (browse.g != null) items = items.filter(x => (x.g || []).includes(browse.g));
  if (browse.sort === 'score') items = items.filter(x => (x.p || 0) > (k === 'a' ? 5000 : 85)).sort((a, b) => (b.s || 0) - (a.s || 0));
  else if (browse.sort === 'new') items = items.filter(x => x.y).sort((a, b) => b.y - a.y || a.rank - b.rank);
  return `<div class="md-chips">${[['', 'Alle'], ...gs.map(([g, i]) => [i, g])].map(([i, g]) => `<button type="button" class="chip ${String(browse.g ?? '') === String(i) ? 'on' : ''}" data-mg="${i}">${esc(g)}</button>`).join('')}</div>
    <div class="row" style="justify-content:space-between;align-items:center;margin:10px 0"><span class="small muted">${fmtNum(items.length, 0)} Titel</span>
      <div class="seg sm">${[['pop', 'Beliebt'], ['score', 'Top'], ['new', 'Neu']].map(([s, l]) => `<button data-mbsort="${s}" class="${browse.sort === s ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="md-grid">${items.slice(0, browse.n).map(x => card(x)).join('')}</div>
    ${items.length > browse.n ? `<div style="text-align:center;margin-top:14px"><button class="btn ghost" data-mmore>Mehr laden</button></div>` : ''}`;
}

// ---------- Suche ----------
function showResults(el) {
  const box = el.querySelector('#md-results'); if (!box) return;
  const k = kind(), r = search(k, q, 12);
  box.innerHTML = q.trim() ? (r.length ? `<ul class="md-list md-res">${r.map(x => listRow(x)).join('')}</ul>` : `<p class="small muted" style="margin:8px 4px">Nichts gefunden. Versuch den englischen oder japanischen Titel.</p>`) : '';
}

// ---------- Detail ----------
export function openDetail(key) {
  const x = byKey(key); if (!x) return;
  const g = genreNames(x), tg = x.k === 'a' ? tagNames(x).slice(0, 6) : [];
  const body = () => {
    const s = seenOf(x.key), inList = M().list.includes(x.key);
    return `<div class="md-detail">
      <div class="md-d-top">${cover(x, 'lg')}<div><div class="md-d-meta small muted">${esc(metaLine(x))}</div>
        ${x.r ? `<div class="small muted">${esc(x.r)}</div>` : ''}
        <div class="md-d-score">${x.s ? `${icon('star', 15)} <b>${fmtNum(x.s / 10, 1)}</b><span class="muted small">/10 Community</span>` : ''}</div>
        <div class="md-genres">${g.map(t => `<span>${esc(t)}</span>`).join('')}</div></div></div>
      <div class="md-d-rate"><div class="small muted">${s?.r != null ? `Deine Bewertung: <b class="rt-${rc(s.r)}">${s.r}/10 · ${RATE_LABEL[s.r]}</b>` : 'Wie fandest du es?'}</div>
        <div class="md-ten" role="radiogroup" aria-label="Bewertung 1 bis 10">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button type="button" data-mr="${n}" class="${s?.r === n ? 'on' : ''} ${rc(n)}" role="radio" aria-checked="${s?.r === n}">${n}</button>`).join('')}</div>
        <div class="md-d-st">${Object.entries(STATUS).map(([k2, l]) => `<button type="button" class="chip ${s?.st === k2 ? 'on' : ''}" data-mst="${k2}">${l}</button>`).join('')}</div></div>
      <div class="row" style="gap:8px;margin:12px 0"><button type="button" class="btn ${inList ? 'plain' : ''} grow" data-mdlist>${icon(inList ? 'check' : 'plus', 15)} ${inList ? 'Auf der Merkliste' : 'Merken'}</button>
        ${s ? '<button type="button" class="btn plain" data-mdunrate>Bewertung löschen</button>' : '<button type="button" class="btn plain" data-mdhide>Nicht interessiert</button>'}</div>
      ${seasonsHtml(x)}
      <div class="md-desc small" id="md-desc"><div class="skel" style="height:60px;border-radius:10px"></div></div>
      ${tg.length ? `<div class="md-tags small muted">${tg.map(esc).join(' · ')}</div>` : ''}
      <div id="md-sim"></div>
      <div class="md-links small">${x.k === 'a' ? `<a href="https://anilist.co/anime/${x.i}" target="_blank" rel="noopener">AniList ${icon('external', 12)}</a>${x.mal ? `<a href="https://myanimelist.net/anime/${x.mal}" target="_blank" rel="noopener">MyAnimeList ${icon('external', 12)}</a>` : ''}` : `<a href="https://www.tvmaze.com/shows/${x.i}" target="_blank" rel="noopener">TVmaze ${icon('external', 12)}</a>${x.imdb ? `<a href="https://www.imdb.com/title/${esc(x.imdb)}/" target="_blank" rel="noopener">IMDb ${icon('external', 12)}</a>` : ''}`}
        <a href="https://www.werstreamt.es/filme-serien/?q=${encodeURIComponent(x.t)}" target="_blank" rel="noopener">Wo streamen? ${icon('external', 12)}</a></div>
    </div>`;
  };
  openSheet(x.t, `<div id="md-d-wrap">${body()}</div>`, {
    onMount(sh, close) {
      const wrap = sh.querySelector('#md-d-wrap');
      const fill = () => {
        details(x).then(info => {
          const dd = sh.querySelector('#md-desc'); if (!dd) return;
          if (!info) { dd.innerHTML = '<span class="muted">Beschreibung gerade nicht erreichbar.</span>'; return; }
          const next = info.next ? `<p class="md-next">${icon('clock', 13)} Folge ${info.next.episode} kommt ${new Date(info.next.airingAt * 1000).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>` : '';
          dd.innerHTML = `${next}<p class="md-desc-t">${esc(info.desc || 'Keine Beschreibung vorhanden.').replace(/\n/g, '<br>')}</p>${info.desc && info.desc.length > 320 ? '<button type="button" class="btn plain sm" data-mdmore>Mehr lesen</button>' : ''}<span class="muted" style="font-size:11px">Beschreibung auf Englisch (${x.k === 'a' ? 'AniList' : 'TVmaze'})</span>${info.trailer ? `<a class="md-trailer" href="https://www.youtube.com/watch?v=${esc(info.trailer)}" target="_blank" rel="noopener">${icon('external', 14)} Trailer ansehen</a>` : ''}`;
        });
        const sim = similar(x, 12);
        const sb = sh.querySelector('#md-sim');
        if (sb) sb.innerHTML = sim.length ? `<section class="md-row"><div class="md-row-h"><h3>Ähnlich</h3></div><div class="md-scroll">${sim.map(y => card(y)).join('')}</div></section>` : '';
      };
      const redraw = () => { const y = sh.scrollTop; wrap.innerHTML = body(); fill(); sh.scrollTop = y; };
      fill();
      sh.addEventListener('click', e => {
        const t = e.target;
        const r = t.closest('[data-mr]'); if (r) { const n = Number(r.dataset.mr); rate(x.key, n); navigator.vibrate?.(8); toast(`${n}/10 · ${RATE_LABEL[n]}`); redraw(); return; }
        const s = t.closest('[data-mst]'); if (s) { rate(x.key, null, s.dataset.mst); redraw(); return; }
        if (t.closest('[data-mdlist]')) { const inL = toggleList(x.key); toast(inL ? 'Auf die Merkliste gesetzt' : 'Von der Merkliste genommen'); redraw(); return; }
        if (t.closest('[data-mdunrate]')) { const prev = seenOf(x.key); unrate(x.key); redraw(); toast('Bewertung gelöscht', { action: 'Rückgängig', onAction: () => { M().seen[x.key] = prev; save(); refreshBg(); } }); return; }
        if (t.closest('[data-mdhide]')) { hide(x.key); close(); refreshBg(); toast('Wird nicht mehr vorgeschlagen', { action: 'Rückgängig', onAction: () => { unhide(x.key); refreshBg(); } }); return; }
        if (t.closest('[data-mdmore]')) { sh.querySelector('.md-desc-t')?.classList.add('open'); t.closest('[data-mdmore]').remove(); return; }
        const same = t.closest('[data-mrsame]'); if (same) { const my = seenOf(x.key); rate(same.dataset.mrsame, my?.r ?? null, my?.st === 'dropped' ? 'done' : my?.st); redraw(); return; }
        const c = t.closest('[data-md]'); if (c && c.dataset.md !== x.key) { close(); setTimeout(() => openDetail(c.dataset.md), 60); }
      });
    },
    onClose: () => refreshBg(),
  });
}
const refreshBg = () => { if (viewEl?.isConnected) refresh(); };

function seasonsHtml(x) {
  if (x.k !== 'a') return '';
  const ch = chainOf(x); if (ch.length < 2) return '';
  return `<div class="md-chain"><div class="small muted">Alle Staffeln (${ch.length}) · zusammen als ein Anime gezählt</div><ul>${ch.map((c, i) => { const s = seenOf(c.key); return `<li class="${c.i === x.i ? 'cur' : ''}" data-md="${c.key}" role="button" tabindex="0"><span class="md-sn">${i + 1}</span><div class="grow"><b>${esc(c.t)}</b><span class="small muted">${esc([c.y, c.e ? `${c.e} Folgen` : ''].filter(Boolean).join(' · '))}</span></div>${s ? `<span class="md-mine ${s.st} ${rc(s.r)}">${s.st === 'dropped' ? '✕' : s.r ?? '✓'}</span>` : `<button type="button" class="btn plain sm" data-mrsame="${c.key}">${seenOf(x.key)?.r != null ? `Auch ${seenOf(x.key).r}` : 'Gesehen'}</button>`}</li>`; }).join('')}</ul></div>`;
}

// ---------- Schnell bewerten ----------
function quickRate() {
  const k = kind(); let queue = quickQueue(k, 60), n = 0;
  const one = () => {
    const x = queue[0];
    if (!x) return `<div class="empty">Fertig für den Moment. ${n ? `Du hast ${n} bewertet.` : ''}</div><button class="btn" data-close style="width:100%">Zu meinen Tipps</button>`;
    return `<div class="md-qr" data-swipe>
      <div class="md-qr-card">${cover(x, 'xl')}<div class="md-qr-t"><b>${esc(x.t)}</b><span class="small muted">${esc(metaLine(x))}</span><div class="md-genres">${genreNames(x).slice(0, 3).map(t => `<span>${esc(t)}</span>`).join('')}</div></div></div>
      <p class="small muted" style="text-align:center;margin:10px 0 6px">${x._next ? '<b>Nächste Staffel.</b> Auch gesehen?' : 'Gesehen? Wie fandest du es?'}</p>
      <div class="md-faces">${FACES.map(([v, e, l]) => `<button type="button" data-qr="${v}" aria-label="${l}"><span>${e}</span><small class="rt-${rc(v)}">${l}</small></button>`).join('')}</div>
      <div class="md-qr-act"><button type="button" class="btn plain" data-qlist>${icon('plus', 15)} Merken</button><button type="button" class="btn ghost grow" data-qskip>Nicht gesehen</button></div>
      <p class="small muted" style="text-align:center;margin:8px 0 0">${n ? `${n} bewertet · ` : ''}Genauer (1–10) bewertest du in der Detailansicht.</p></div>`;
  };
  openSheet('Schnell bewerten', `<div id="qr-wrap">${one()}</div>`, {
    onMount(sh, close) {
      const wrap = sh.querySelector('#qr-wrap');
      const next = () => { queue.shift(); if (queue.length < 5) queue = quickQueue(k, 60).filter(y => !queue.includes(y)).concat(queue); wrap.innerHTML = one(); const c = wrap.querySelector('.md-qr-card'); c?.classList.add('in'); wrap.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close)); };
      wrap.addEventListener('click', e => {
        const x = queue[0]; if (!x) return;
        const f = e.target.closest('[data-qr]');
        if (f) {
          rate(x.key, Number(f.dataset.qr)); n++; navigator.vibrate?.(6);
          // gleich die nächste Staffel fragen
          const nx = x.seq && byKey(x.k + x.seq);
          if (nx && isLater(nx) && nx.pre === x.i && !seenOf(nx.key)) { queue.splice(1, 0, nx); nx._next = true; }
          next(); return;
        }
        if (e.target.closest('[data-qskip]')) { skipQuick(x.key); next(); return; }
        if (e.target.closest('[data-qlist]')) { toggleList(x.key); skipQuick(x.key); toast('Gemerkt'); next(); }
      });
    },
    onClose: () => refreshBg(),
  });
}

function bind(el) {
  if (el.dataset.bound) return;
  el.dataset.bound = '1';
  on(el, 'click', '[data-mkind]', (e, t) => { M().kind = t.dataset.mkind; browse = { g: null, sort: 'pop', n: 60 }; save({ touch: false }); refresh(); });
  on(el, 'click', '[data-mtab]', (e, t) => { M().tab = t.dataset.mtab; save({ touch: false }); refresh(); if (t.classList.contains('btn')) el.querySelector('.md-hidden')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
  on(el, 'click', '[data-msort]', (e, t) => { seenSort = t.dataset.msort; refresh(); });
  on(el, 'click', '[data-mbsort]', (e, t) => { browse.sort = t.dataset.mbsort; browse.n = 60; refresh(); });
  on(el, 'click', '[data-mg]', (e, t) => { browse.g = t.dataset.mg === '' ? null : Number(t.dataset.mg); browse.n = 60; refresh(); });
  on(el, 'click', '[data-mmore]', () => { browse.n += 60; refresh(); });
  on(el, 'click', '[data-quick]', () => quickRate());
  on(el, 'click', '[data-forf]', (e, t) => { forF = t.dataset.forf; refresh(); });
  on(el, 'click', '[data-mlist]', (e, t) => { e.stopPropagation(); const inL = toggleList(t.dataset.mlist); toast(inL ? 'Auf die Merkliste gesetzt' : 'Von der Merkliste genommen'); refresh(); });
  on(el, 'click', '[data-mseen]', (e, t) => { e.stopPropagation(); openDetail(t.dataset.mseen); });
  on(el, 'click', '[data-munhide]', (e, t) => {
    e.stopPropagation(); const key = t.dataset.munhide; unhide(key); refresh();
    toast('Wieder in den Empfehlungen', { action: 'Rückgängig', onAction: () => { hide(key); refresh(); } });
  });
  on(el, 'click', '[data-munhideall]', () => {
    const k = kind(), keys = M().hidden.filter(x => x[0] === k);
    keys.forEach(unhide); refresh();
    toast(`${keys.length} wieder in den Empfehlungen`, { action: 'Rückgängig', onAction: () => { keys.forEach(hide); refresh(); } });
  });
  on(el, 'click', '[data-mhide]', (e, t) => { e.stopPropagation(); const key = t.dataset.mhide; hide(key); refresh(); toast('Wird nicht mehr vorgeschlagen', { action: 'Rückgängig', onAction: () => { unhide(key); refresh(); } }); });
  on(el, 'click', '[data-md]', (e, t) => { if (e.target.closest('[data-mlist],[data-mseen],[data-mhide]')) return; openDetail(t.dataset.md); });
  on(el, 'keydown', '[data-md]', (e, t) => { if (e.key === 'Enter' && e.target === t) openDetail(t.dataset.md); });
  let tmr = null;
  on(el, 'input', '#md-q', (e, t) => { q = t.value; clearTimeout(tmr); tmr = setTimeout(() => showResults(el), 120); });
}
