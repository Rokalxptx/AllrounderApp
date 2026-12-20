// Anime & Serien: Daten laden, Bewertungen speichern, Empfehlungen aus deinen Bewertungen berechnen (ohne KI, feste Regeln)
import { state, save } from '../store.js';
import { dkey } from '../util.js';

export const KINDS = { a: { file: 'data/anime.json', label: 'Anime', plural: 'Animes' }, s: { file: 'data/series.json', label: 'Serie', plural: 'Serien' } };
export const M = () => (state.media ||= { seen: {}, list: [], hidden: [], kind: 'a', tab: 'for' });

const db = { a: null, s: null }, loading = {};
export const dbNow = k => db[k];
export function loadDb(k) {
  if (db[k]) return Promise.resolve(db[k]);
  const get = url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  // Fallback: Daten direkt von der App-Seite auf GitHub
  return loading[k] ||= get(KINDS[k].file).catch(() => get('https://rokalxptx.github.io/AllrounderApp/' + KINDS[k].file)).then(d => {
    const items = d.items.map((x, rank) => ({ ...x, k, key: k + x.i, rank, img: x.c ? (/^https?:/.test(x.c) ? x.c : d.coverBase + x.c) : '' }));
    const byId = new Map(items.map(x => [x.i, x]));
    db[k] = { ...d, items, byId, fkeys: [], fidx: new Map() };
    const D = db[k];
    // Merkmale einmal vorberechnen (als Zahlen-Arrays), damit Empfehlungen schnell bleiben
    for (const x of items) {
      const f = feats(x), fi = new Int32Array(f.length), fv = new Float32Array(f.length); let nn = 0;
      f.forEach(([key, v], j) => { let id = D.fidx.get(key); if (id == null) { id = D.fkeys.length; D.fidx.set(key, id); D.fkeys.push(key); } fi[j] = id; fv[j] = v; nn += v * v; });
      x._fi = fi; x._fv = fv; x._n = Math.sqrt(nn) || 1;
    }
    // Suchtexte im Hintergrund vorbereiten
    (window.requestIdleCallback || setTimeout)(() => { for (const x of items) x.norm ||= norm([x.t, x.r, ...(x.sy || [])].filter(Boolean).join(' | ')); });
    return db[k];
  }).catch(e => { loading[k] = null; throw e; });
}
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const byKey = key => db[key[0]]?.byId.get(Number(key.slice(1)));
export const genreNames = (x, d = db[x.k]) => (x.g || []).map(i => d.genres[i]);
export const tagNames = (x, d = db[x.k]) => (x.tg || []).map(([i]) => d.tags[i]);

// spätere Staffel? Nur echte Serien-Ketten zählen (OVAs, Specials oder Filme als „Vorgänger“ blenden nichts aus)
const SERIES_F = new Set(['TV', 'ONA']);
export function isLater(x, d = db[x.k]) {
  if (!x.pre || x.k !== 'a') return false;
  const p = d?.byId.get(x.pre);
  return !!p && SERIES_F.has(p.f) && SERIES_F.has(x.f) && (!p.y || !x.y || p.y <= x.y);
}

// ---------- Bewertungen & Listen ----------
export const RATE_LABEL = { 1: 'Furchtbar', 2: 'Sehr schlecht', 3: 'Schlecht', 4: 'Mäh', 5: 'Geht so', 6: 'Okay', 7: 'Gut', 8: 'Sehr gut', 9: 'Großartig', 10: 'Meisterwerk' };
export const STATUS = { done: 'Gesehen', watching: 'Schaue ich gerade', dropped: 'Abgebrochen' };
export const seenOf = key => M().seen[key];
export function rate(key, r, status) {
  const m = M(), prev = m.seen[key];
  m.seen[key] = { r: r ?? prev?.r ?? null, st: status || prev?.st || 'done', d: prev?.d || dkey() };
  m.list = m.list.filter(x => x !== key);
  m.hidden = m.hidden.filter(x => x !== key);
  save(); bust();
}
export function unrate(key) { delete M().seen[key]; save(); bust(); }
export function toggleList(key) { const m = M(); m.list = m.list.includes(key) ? m.list.filter(x => x !== key) : [key, ...m.list]; save(); bust(); return m.list.includes(key); }
export function hide(key) { const m = M(); if (!m.hidden.includes(key)) m.hidden.push(key); m.list = m.list.filter(x => x !== key); save(); bust(); }
export function unhide(key) { const m = M(); m.hidden = m.hidden.filter(x => x !== key); save(); bust(); }

// ---------- Empfehlungen ----------
// Gewicht einer Bewertung: 10 → +1, 5,5 → 0, 1 → −1; „schaue ich“ zählt als leichtes Mögen, „abgebrochen“ als Nicht-Mögen
const weightOf = s => (s.st === 'dropped' ? -0.7 : s.r != null ? (s.r - 5.5) / 4.5 : s.st === 'watching' ? 0.45 : 0.35);
function feats(x) {
  const f = [];
  for (const g of x.g || []) f.push(['g' + g, 1]);
  for (const [t, rk] of x.tg || []) f.push(['t' + t, rk / 100 * 0.9]);
  if (x.sd) f.push(['s' + x.sd, 0.6]);
  if (x.ty) f.push(['y' + x.ty, 0.5]);
  if (x.l) f.push(['l' + x.l, 0.4]);
  if (x.n) f.push(['n' + x.n, 0.35]);
  if (x.f && x.k === 'a') f.push(['f' + x.f, 0.3]);
  return f;
}
let cache = { key: '', res: null };
const bust = () => { cache = { key: '', res: null }; };
export function ratedList(k) {
  const d = db[k]; if (!d) return [];
  return Object.entries(M().seen).filter(([key]) => key[0] === k).map(([key, s]) => ({ x: d.byId.get(Number(key.slice(1))), s, key })).filter(e => e.x);
}
// erste Staffel einer Reihe (über die Vorgänger)
export function firstOf(x) { const d = db[x.k]; let c = x, n = 0; while (isLater(c, d) && n++ < 20) c = d.byId.get(c.pre); return c; }

export function recommend(k) {
  const d = db[k]; if (!d) return null;
  const m = M(), key = k + JSON.stringify(m.seen).length + ':' + Object.keys(m.seen).length + ':' + m.hidden.length + ':' + Object.values(m.seen).reduce((a, s) => a + (s.r || 0) * 7 + s.st.length, 0);
  if (cache.key === key) return cache.res;
  const rated = ratedList(k);
  const pref = new Float32Array(d.fkeys.length); let wAbs = 0;
  const recB = new Map(), why = new Map(), seq = new Map();
  // mehrere Staffeln einer Reihe zählen zusammen wie ein Titel (sonst würde AoT 1–4 den Geschmack vierfach prägen)
  const per = new Map(); for (const { x } of rated) { const r = firstOf(x).i; per.set(r, (per.get(r) || 0) + 1); }
  for (const { x, s } of rated) {
    const w = weightOf(s) / Math.sqrt(per.get(firstOf(x).i) || 1); wAbs += Math.abs(w);
    for (let j = 0; j < x._fi.length; j++) pref[x._fi[j]] += w * x._fv[j];
    // „Fans von X mögen auch Y“ (Empfehlungen der Community)
    (x.rc || []).forEach((id, i) => {
      const b = w * (1 - i * 0.12);
      recB.set(id, (recB.get(id) || 0) + b);
      if (w > 0.2 && (!why.has(id) || why.get(id)[1] < b)) why.set(id, [x, b]);
    });
    if (x.seq && weightOf(s) > -0.2 && s.st !== 'dropped') { const n2 = d.byId.get(x.seq); if (n2 && isLater(n2, d) && n2.pre === x.i) seq.set(x.seq, x); }
  }
  const n = Math.max(1, wAbs);
  for (let j = 0; j < pref.length; j++) pref[j] /= n;
  const seenSet = new Set(Object.keys(m.seen)), hid = new Set(m.hidden);
  const out = [];
  for (const x of d.items) {
    if (seenSet.has(x.key) || hid.has(x.key) || x.st === 2) continue;
    const isSeq = seq.has(x.i);
    // spätere Staffeln nur, wenn du die vorherige gesehen hast
    if (!isSeq && isLater(x, d)) continue;
    let dot = 0; const fi = x._fi, fv = x._fv;
    for (let j = 0; j < fi.length; j++) dot += pref[fi[j]] * fv[j];
    const sim = dot / x._n;
    const quality = ((x.s || 65) - 70) / 100;
    const pop = Math.log10((x.p || 1) + 10) / 6;
    const rb = Math.max(-0.6, Math.min(1.6, recB.get(x.i) || 0));
    const score = sim * 1.6 + rb * 0.5 + quality * 0.9 + pop * 0.25 + (isSeq ? 1.2 : 0);
    out.push({ x, score, sim, rb, isSeq });
  }
  out.sort((a, b) => b.score - a.score);
  // Passung in % (relativ zur besten Empfehlung, damit die Zahl greifbar ist)
  const top = out[0]?.score || 1, low = out[Math.min(out.length - 1, 300)]?.score ?? 0;
  for (const o of out) o.match = Math.max(50, Math.min(99, Math.round(60 + (o.score - low) / Math.max(0.01, top - low) * 38)));
  const res = { list: out, rated, why, seq, pref, d, cold: rated.filter(e => e.s.r != null || e.s.st === 'done').length < 3 };
  cache = { key, res };
  return res;
}
// Begründung für eine Empfehlung in einem Satz
export function reason(o, res) {
  const d = db[o.x.k];
  if (o.isSeq) return `Fortsetzung von ${res.seq.get(o.x.i).t}`;
  const w = res.why.get(o.x.i);
  if (w && o.rb > 0.25) return `Weil dir ${w[0].t} gefallen hat`;
  const hits = []; for (let j = 0; j < o.x._fi.length; j++) { const v = res.pref[o.x._fi[j]] * o.x._fv[j]; if (v > 0.08) hits.push([d.fkeys[o.x._fi[j]], v]); }
  const names = hits.sort((a, b) => b[1] - a[1]).slice(0, 2).map(([f]) => f[0] === 'g' ? d.genres[f.slice(1)] : f[0] === 't' ? d.tags[f.slice(1)] : f[0] === 's' ? `Studio ${f.slice(1)}` : f[0] === 'n' ? f.slice(1) : null).filter(Boolean);
  if (names.length) return `Passt zu deinem Geschmack: ${names.join(' & ')}`;
  return (o.x.s || 0) >= 80 ? 'Sehr gut bewertet' : 'Beliebt';
}
// ähnliche Titel zu einem bestimmten (Community-Empfehlungen zuerst, dann Merkmale)
const simCache = new Map();
export function similar(x, max = 12) {
  const d = db[x.k]; if (!d) return [];
  if (simCache.has(x.key)) return simCache.get(x.key).slice(0, max);
  const fx = new Float32Array(d.fkeys.length); for (let j = 0; j < x._fi.length; j++) fx[x._fi[j]] = x._fv[j];
  const out = new Map();
  (x.rc || []).forEach((id, i) => { const y = d.byId.get(id); if (y) out.set(y.i, { y, s: 3 - i * 0.2 }); });
  const fam = new Set(chainOf(x).map(c => c.i));
  const lim = Math.min(d.items.length, 4000);
  for (let i = 0; i < lim; i++) {
    const y = d.items[i];
    if (fam.has(y.i) || out.has(y.i)) continue;
    let dot = 0; for (let j = 0; j < y._fi.length; j++) dot += fx[y._fi[j]] * y._fv[j];
    if (dot < 0.9) continue;
    if (isLater(y, d)) continue;
    const s2 = dot / y._n + ((y.s || 65) - 70) / 200;
    if (s2 > 0.9) out.set(y.i, { y, s: s2 - 0.6 });
  }
  const res = [...out.values()].sort((a, b) => b.s - a.s).slice(0, 24).map(e => e.y);
  simCache.set(x.key, res);
  return res.slice(0, max);
}
// ganze Reihe (Staffel 1, 2, 3 …) zu einem Titel
export function chainOf(x) {
  const d = db[x.k]; if (!d) return [x];
  const root = firstOf(x), out = [root]; let c = root, n = 0;
  while (c.seq && n++ < 30) { const nx = d.byId.get(c.seq); if (!nx || nx.pre !== c.i || !isLater(nx, d)) break; out.push(nx); c = nx; }
  if (!out.includes(x)) out.push(x);
  return out;
}
// Gesehenes nach Reihen gruppiert: AoT Staffel 1–4 = ein Eintrag
export function groupedRated(k) {
  const g = new Map();
  for (const e of ratedList(k)) {
    const root = firstOf(e.x);
    let G = g.get(root.key); if (!G) g.set(root.key, G = { root, entries: [] });
    G.entries.push(e);
  }
  for (const G of g.values()) {
    const chain = chainOf(G.root), order = new Map(chain.map((c, i) => [c.i, i]));
    G.entries.sort((a, b) => (order.get(a.x.i) ?? 99) - (order.get(b.x.i) ?? 99));
    G.chain = chain;
    const rs = G.entries.filter(e => e.s.r != null);
    G.avg = rs.length ? rs.reduce((a, e) => a + e.s.r, 0) / rs.length : null;
    G.st = G.entries.some(e => e.s.st === 'watching') ? 'watching' : G.entries.every(e => e.s.st === 'dropped') ? 'dropped' : 'done';
    G.d = G.entries.reduce((a, e) => (e.s.d || '') > a ? e.s.d : a, '');
    G.eps = G.entries.reduce((a, e) => a + (e.x.e || 0), 0);
  }
  return [...g.values()];
}

// Titel zum schnellen Bewerten: bekannte, noch unbewertete erste Staffeln
export function quickQueue(k, n = 40) {
  const d = db[k]; if (!d) return [];
  const m = M(), skip = new Set([...Object.keys(m.seen), ...m.hidden, ...(m.skipped || [])]);
  return d.items.filter(x => !skip.has(x.key) && !isLater(x, d) && x.st !== 2).slice(0, n);
}
export function skipQuick(key) { const m = M(); (m.skipped ||= []).push(key); if (m.skipped.length > 3000) m.skipped.splice(0, 500); save({ touch: false }); }

export function search(k, q, max = 30) {
  const d = db[k]; if (!d || !q.trim()) return [];
  const n = norm(q), words = n.split(' ');
  const res = [];
  for (const x of d.items) {
    const t = x.norm ||= norm([x.t, x.r, ...(x.sy || [])].filter(Boolean).join(' | ')); if (!words.every(w => t.includes(w))) continue;
    const exact = t.startsWith(n) ? 0 : t.includes(' ' + n) ? 1 : 2;
    res.push([exact, x.rank, x]);
    if (res.length > 400) break;
  }
  return res.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map(r => r[2]);
}

// Beschreibung & Extras live nachladen (AniList / TVmaze), im Speicher zwischengespeichert
const info = new Map();
export function details(x) {
  if (info.has(x.key)) return info.get(x.key);
  const p = (x.k === 'a'
    ? fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: 'query($id:Int){Media(id:$id){description(asHtml:false) bannerImage nextAiringEpisode{episode airingAt} trailer{id site} siteUrl}}', variables: { id: x.i } }) })
      .then(r => r.json()).then(j => { const m = j.data.Media; return { desc: clean(m.description), banner: m.bannerImage, next: m.nextAiringEpisode, trailer: m.trailer?.site === 'youtube' ? m.trailer.id : null, url: m.siteUrl }; })
    : fetch(`https://api.tvmaze.com/shows/${x.i}`).then(r => r.json()).then(s => ({ desc: clean(s.summary), url: s.url, official: s.officialSite })))
    .catch(() => { info.delete(x.key); return null; });
  info.set(x.key, p);
  return p;
}
const clean = s => String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\(Source:[^)]*\)\s*$/i, '').replace(/\n{3,}/g, '\n\n').trim();

// Statistik für „Gesehen“
export function stats(k) {
  const r = ratedList(k), d = db[k]; if (!d) return null;
  const rs = r.filter(e => e.s.r != null);
  const mins = r.filter(e => e.s.st !== 'dropped').reduce((a, { x }) => a + (x.e || (x.f === 'Film' ? 1 : 12)) * (x.du || (k === 'a' ? 24 : 45)), 0);
  const gc = {}; for (const { x, s } of r) if (s.st !== 'dropped') for (const g of x.g || []) gc[g] = (gc[g] || 0) + 1 + (s.r ? (s.r - 5) / 5 : 0);
  const topG = Object.entries(gc).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => d.genres[g]);
  return { n: groupedRated(k).length, seasons: r.length, avg: rs.length ? rs.reduce((a, e) => a + e.s.r, 0) / rs.length : null, hours: Math.round(mins / 60), topG };
}
