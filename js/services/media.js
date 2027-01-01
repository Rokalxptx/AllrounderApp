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
    const all = items.map(x => feats(x)), df = new Map();
    for (const f of all) for (const [key] of f) df.set(key, (df.get(key) || 0) + 1);
    // seltene Merkmale (z. B. „Zeitreise“) sagen mehr über deinen Geschmack als häufige (z. B. „Action“)
    const N = items.length, idf = key => Math.min(2.2, Math.max(0.35, Math.log((N + 1) / ((df.get(key) || 0) + 1)) / 2.3));
    items.forEach((x, n) => {
      const f = all[n], fi = new Int32Array(f.length), fv = new Float32Array(f.length); let nn = 0;
      f.forEach(([key, v], j) => { let id = D.fidx.get(key); if (id == null) { id = D.fkeys.length; D.fidx.set(key, id); D.fkeys.push(key); } fi[j] = id; fv[j] = v * idf(key); nn += fv[j] * fv[j]; });
      x._fi = fi; x._fv = fv; x._n = Math.sqrt(nn) || 1;
    });
    // Suchtexte im Hintergrund vorbereiten
    // in kleinen Stücken, damit das Wischen dabei nicht stockt
    const later = window.requestIdleCallback || (fn => setTimeout(fn, 30));
    const prep = i => { const end = Math.min(items.length, i + 150); for (; i < end; i++) items[i].norm ||= normOf(items[i]); if (i < items.length) later(() => prep(i)); };
    later(() => prep(0));
    return db[k];
  }).catch(e => { loading[k] = null; throw e; });
}
export const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const normOf = x => norm([x.t, x.r, ...(x.sy || [])].filter(Boolean).join(' | '));
export const byKey = key => db[key[0]]?.byId.get(Number(key.slice(1)));
const GDE = { Adventure: 'Abenteuer', Comedy: 'Komödie', Music: 'Musik', Mystery: 'Mystery', Psychological: 'Psycho', Sports: 'Sport', Supernatural: 'Übernatürlich', 'Slice of Life': 'Alltag', 'Science-Fiction': 'Sci-Fi', Crime: 'Krimi', History: 'Geschichte', Medical: 'Medizin', Family: 'Familie', Espionage: 'Spionage', Legal: 'Justiz', War: 'Krieg', Nature: 'Natur', Food: 'Essen', Travel: 'Reisen', Children: 'Kinder', Adult: 'Erwachsene', 'Mahou Shoujo': 'Magical Girl' };
export const gName = g => GDE[g] || g;
export const genreNames = (x, d = db[x.k]) => (x.g || []).map(i => gName(d.genres[i]));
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
const weightOf = (s, mean = 5.5) => (s.st === 'dropped' ? -0.7 : s.r != null ? Math.max(-1, Math.min(1, 0.5 * (s.r - 5.5) / 4.5 + 0.5 * (s.r - mean) / 2.5)) : s.st === 'watching' ? 0.45 : 0.35);
// gehört zu einer Reihe (Fortsetzung, Film oder OVA nach etwas anderem)? Dann nur, wenn du den direkten Vorgänger kennst
const SIDE_F = new Set(['Film', 'OVA', 'Special']);
const ancestors = (x, d) => { const a = []; let c = x; while (c.pre && a.length < 8) { const p = d.byId.get(c.pre); if (!p || a.includes(p)) break; a.push(p); c = p; } return a; };
function needsPrev(x, d) {
  if (x.k !== 'a' || !x.pre) return false;
  const anc = ancestors(x, d); if (!anc.length) return false;
  return SIDE_F.has(x.f) || (SERIES_F.has(x.f) && anc.some(p => SERIES_F.has(p.f)));
}
// darf eine Fortsetzung vorgeschlagen werden? Ja, wenn du den direkten Vorgänger oder (bei Staffeln) die letzte Staffel davor gesehen hast
function prevSeen(x, d, seenOk) {
  if (seenOk.has(x.pre)) return true;
  if (!SERIES_F.has(x.f)) return false;
  const lastTv = ancestors(x, d).find(p => SERIES_F.has(p.f));
  return !!lastTv && seenOk.has(lastTv.i);
}
function feats(x) {
  const f = [];
  for (const g of x.g || []) f.push(['g' + g, 1]);
  for (const [t, rk] of x.tg || []) f.push(['t' + t, rk / 100 * 0.9]);
  if (x.sd) f.push(['s' + x.sd, 0.6]);
  if (x.ty) f.push(['y' + x.ty, 0.5]);
  if (x.l) f.push(['l' + x.l, 0.4]);
  if (x.n) f.push(['n' + x.n, 0.35]);
  if (x.f && x.k === 'a') f.push(['f' + x.f, 0.3]);
  if (x.y) f.push(['d' + Math.floor(x.y / 5) * 5, 0.25]);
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
  const rs = rated.filter(e => e.s.r != null), mean = rs.length >= 4 ? rs.reduce((a, e) => a + e.s.r, 0) / rs.length : 5.5;
  const seenOk = new Set(rated.filter(e => e.s.st !== 'dropped').map(e => e.x.i));
  const fmt = {}; for (const { x } of rated) fmt[x.f] = (fmt[x.f] || 0) + 1;
  for (const { x, s } of rated) {
    const w = weightOf(s, mean) / Math.sqrt(per.get(firstOf(x).i) || 1); wAbs += Math.abs(w);
    for (let j = 0; j < x._fi.length; j++) pref[x._fi[j]] += w * x._fv[j];
    // „Fans von X mögen auch Y“ (Empfehlungen der Community)
    (x.rc || []).forEach((id, i) => {
      const b = w * (1 - i * 0.12);
      recB.set(id, (recB.get(id) || 0) + b);
      if (w > 0.2) { const L = why.get(id) || []; L.push([x, b]); L.sort((p, q) => q[1] - p[1]); why.set(id, L.slice(0, 2)); }
    });
    if (x.seq && weightOf(s, mean) > -0.2 && s.st !== 'dropped') { const n2 = d.byId.get(x.seq); if (n2 && n2.pre === x.i && needsPrev(n2, d)) seq.set(x.seq, x); }
  }
  // „Nicht interessiert“ zählt als leichtes Nicht-Mögen
  for (const key of m.hidden) { if (key[0] !== k) continue; const x = d.byId.get(Number(key.slice(1))); if (!x) continue; wAbs += 0.25; for (let j = 0; j < x._fi.length; j++) pref[x._fi[j]] -= 0.25 * x._fv[j]; }
  const n = Math.max(1, wAbs);
  for (let j = 0; j < pref.length; j++) pref[j] /= n;
  const seenSet = new Set(Object.keys(m.seen)), hid = new Set(m.hidden);
  const nRated = Math.max(1, rated.length), filmShare = (fmt.Film || 0) / nRated;
  const famT = [...new Set(rated.map(e => norm(firstOf(e.x).t)).filter(t => t.length >= 6).map(t => t.split(' ').slice(0, 3).join(' ')))];
  const out = [];
  for (const x of d.items) {
    if (seenSet.has(x.key) || hid.has(x.key) || x.st === 2) continue;
    const isSeq = seq.has(x.i);
    // spätere Staffeln, Filme und OVAs einer Reihe nur, wenn du den direkten Vorgänger gesehen hast
    const np = needsPrev(x, d);
    if (np && !(isSeq || prevSeen(x, d, seenOk))) continue;
    // Filme, OVAs und Specials mit gleichem Titelanfang wie etwas Gesehenem gehören zur Reihe (z. B. Zusammenfassungs-Filme)
    const fam = !np && SIDE_F.has(x.f) && famT.some(t => (x.norm ||= norm([x.t, x.r, ...(x.sy || [])].filter(Boolean).join(' | '))).startsWith(t));
    const isSide = !isSeq && (np || fam);
    let dot = 0; const fi = x._fi, fv = x._fv;
    for (let j = 0; j < fi.length; j++) dot += pref[fi[j]] * fv[j];
    const sim = dot / x._n;
    const quality = ((x.s || 65) - 70) / 100;
    const pop = Math.log10((x.p || 1) + 10) / 6;
    const rb = Math.max(-0.6, Math.min(1.6, recB.get(x.i) || 0));
    // Specials/OVAs sind meist Beiwerk; Filme nur, wenn du auch Filme schaust
    const fmtAdj = x.f === 'Special' ? -0.5 : x.f === 'OVA' ? -0.3 : x.f === 'Film' ? (filmShare > 0.2 ? 0 : -0.08) : 0;
    const weak = (x.s || 0) && x.s < 62 && rb < 0.5 ? -0.4 : 0;
    const score = sim * 1.7 + rb * 0.55 + quality * 0.9 + pop * 0.22 + (isSeq ? 1.2 : isSide ? (SERIES_F.has(x.f) ? 0.9 : 0.3) : 0) + fmtAdj + weak;
    out.push({ x, score, sim, rb, isSeq: isSeq || isSide });
  }
  out.sort((a, b) => b.score - a.score);
  // Abwechslung: sehr ähnliche Titel nicht direkt hintereinander (Top 80 neu sortieren)
  const head = out.slice(0, 80), picked = [], recent = [];
  const vec = x => { const m2 = new Map(); for (let j = 0; j < x._fi.length; j++) m2.set(x._fi[j], x._fv[j]); m2.n = x._n; return m2; };
  while (head.length) {
    let bi = 0, bv = -1e9;
    for (let i = 0; i < Math.min(head.length, 25); i++) {
      const o = head[i]; let maxSim = 0;
      for (const p of recent) { let dd = 0; const A = o.x; for (let a = 0; a < A._fi.length; a++) dd += (p.get(A._fi[a]) || 0) * A._fv[a]; maxSim = Math.max(maxSim, dd / (A._n * p.n)); }
      const v = o.score - (o.isSeq ? 0 : Math.max(0, maxSim - 0.55) * 0.9);
      if (v > bv) { bv = v; bi = i; }
    }
    const pk = head.splice(bi, 1)[0]; picked.push(pk); recent.push(vec(pk.x)); if (recent.length > 6) recent.shift();
  }
  out.splice(0, picked.length, ...picked);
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
  if (o.isSeq) {
    const seenA = ancestors(o.x, d).find(p => M().seen[p.key]) || d.byId.get(o.x.pre);
    const what = o.x.f === 'Film' ? 'Film' : o.x.f === 'OVA' ? 'OVA' : o.x.f === 'Special' ? 'Special' : 'Fortsetzung';
    if (seenA) return `${what} zu ${firstOf(seenA).t}`;
    const fr = res.rated.map(e => firstOf(e.x)).find(r => o.x.norm?.startsWith(norm(r.t).split(' ').slice(0, 3).join(' ')));
    return fr ? `${what} zu ${fr.t}` : `${what} zu einer Reihe, die du kennst`;
  }
  const w = res.why.get(o.x.i);
  if (w && o.rb > 0.25) return w.length > 1 && w[1][1] > 0.25 ? `Weil dir ${w[0][0].t} und ${w[1][0].t} gefallen haben` : `Weil dir ${w[0][0].t} gefallen hat`;
  const hits = []; for (let j = 0; j < o.x._fi.length; j++) { const v = res.pref[o.x._fi[j]] * o.x._fv[j]; if (v > 0.08) hits.push([d.fkeys[o.x._fi[j]], v]); }
  const names = hits.sort((a, b) => b[1] - a[1]).slice(0, 2).map(([f]) => f[0] === 'g' ? gName(d.genres[f.slice(1)]) : f[0] === 't' ? d.tags[f.slice(1)] : f[0] === 's' ? `Studio ${f.slice(1)}` : f[0] === 'n' ? f.slice(1) : null).filter(Boolean);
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
