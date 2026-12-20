// Holt tausende Animes (AniList) und Serien (TVmaze) für die Empfehlungen und speichert sie kompakt in data/anime.json und data/series.json
import { writeFile } from 'node:fs/promises';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ANIME_MIN_POP = Number(process.env.ANIME_MIN_POP || 1500); // so viele Nutzer haben den Titel auf AniList in ihrer Liste
const SERIES_MAX = Number(process.env.SERIES_MAX || 5000);

// ---------- AniList ----------
const Q = `query($page:Int,$per:Int,$from:FuzzyDateInt,$to:FuzzyDateInt,$pop:Int){Page(page:$page,perPage:$per){pageInfo{hasNextPage}
media(type:ANIME,sort:POPULARITY_DESC,isAdult:false,popularity_greater:$pop,startDate_greater:$from,startDate_lesser:$to,format_in:[TV,TV_SHORT,MOVIE,ONA,OVA,SPECIAL]){
id idMal title{romaji english} synonyms format status episodes duration seasonYear startDate{year} meanScore popularity favourites genres
tags{name rank isMediaSpoiler} studios(isMain:true){nodes{name}} coverImage{large color}
relations{edges{relationType node{id type}}}
recommendations(perPage:6,sort:RATING_DESC){nodes{rating mediaRecommendation{id}}}}}}`;

async function anilist(page, per, vars = {}) {
  for (let t = 0; t < 8; t++) {
    const r = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query: Q, variables: { page, per, ...vars } }) });
    if (r.status === 429) { const w = Number(r.headers.get('retry-after') || 60); console.log(`AniList: warte ${w}s`); await sleep((w + 1) * 1000); continue; }
    const j = await r.json().catch(() => null);
    if (j?.errors?.length) { const m = j.errors.map(e => e.message).join('; '); if (/complexity/i.test(m)) return { complexity: true }; console.log('AniList Fehler', r.status, m); await sleep(5000); continue; }
    if (!r.ok || !j?.data) { console.log('AniList HTTP', r.status); await sleep(5000); continue; }
    return j.data.Page;
  }
  return null;
}

// AniList liefert pro Abfrage höchstens 5.000 Treffer, darum nach Zeiträumen aufteilen
const RANGES = [[null, 19900000], [19899999, 20000000], [19999999, 20060000], [20059999, 20100000], [20099999, 20130000], [20129999, 20160000], [20159999, 20180000], [20179999, 20200000], [20199999, 20220000], [20219999, 20240000], [20239999, null]];
async function loadAnime() {
  const out = new Map();
  for (const [from, to] of [[null, null], ...RANGES]) {
    let per = 50, page = 1, got = 0;
    const vars = { pop: from == null && to == null ? 7000 : ANIME_MIN_POP, ...(from ? { from } : {}), ...(to ? { to } : {}) };
    while (true) {
      const p = await anilist(page, per, vars);
      if (p?.complexity && per > 10) { per = Math.floor(per / 2); page = Math.floor(got / per) + 1; console.log('kleinere Seiten:', per); continue; }
      if (!p) break;
      for (const m of p.media) if (!out.has(m.id)) out.set(m.id, m);
      got += p.media.length;
      if (!p.pageInfo.hasNextPage || page >= 100) break;
      page++; await sleep(2200);
    }
    console.log(`Anime ${from || '…'}–${to || '…'}: ${got}, gesamt ${out.size}`);
    await sleep(2200);
  }
  return [...out.values()].sort((a, b) => b.popularity - a.popularity);
}

function packAnime(list) {
  const G = [], T = [], gi = n => { let i = G.indexOf(n); if (i < 0) { i = G.length; G.push(n); } return i; };
  const tagIdx = new Map(), ti = n => { if (!tagIdx.has(n)) { tagIdx.set(n, T.length); T.push(n); } return tagIdx.get(n); };
  const ids = new Set(list.map(m => m.id));
  const seen = new Set();
  const items = [];
  for (const m of list) {
    if (seen.has(m.id)) continue; seen.add(m.id);
    const rel = t => m.relations?.edges?.find(e => e.relationType === t && e.node?.type === 'ANIME' && ids.has(e.node.id))?.node.id;
    const it = {
      i: m.id, t: m.title.english || m.title.romaji, r: m.title.english && m.title.english !== m.title.romaji ? m.title.romaji : undefined,
      f: { TV: 'TV', TV_SHORT: 'TV', MOVIE: 'Film', ONA: 'ONA', OVA: 'OVA', SPECIAL: 'Special' }[m.format] || m.format,
      y: m.seasonYear || m.startDate?.year || undefined, e: m.episodes || undefined, du: m.duration || undefined,
      st: m.status === 'RELEASING' ? 1 : m.status === 'NOT_YET_RELEASED' ? 2 : undefined,
      s: m.meanScore || undefined, p: m.popularity || 0,
      g: (m.genres || []).map(gi),
      tg: (m.tags || []).filter(x => !x.isMediaSpoiler && x.rank >= 55).slice(0, 10).map(x => [ti(x.name), x.rank]),
      sd: m.studios?.nodes?.[0]?.name, c: m.coverImage?.large?.replace('https://s4.anilist.co/file/anilistcdn/media/anime/cover/', ''), col: m.coverImage?.color || undefined,
      rc: (m.recommendations?.nodes || []).filter(n => n.mediaRecommendation && n.rating > 0 && ids.has(n.mediaRecommendation.id)).map(n => n.mediaRecommendation.id),
      pre: rel('PREQUEL'), seq: rel('SEQUEL'), mal: m.idMal || undefined,
      sy: (m.synonyms || []).filter(s => /^[\x20-\x7E\u00C0-\u024F]+$/.test(s)).slice(0, 3),
    };
    if (!it.sy.length) delete it.sy;
    if (!it.rc.length) delete it.rc;
    if (!it.tg.length) delete it.tg;
    items.push(it);
  }
  return { updated: Date.now(), src: 'AniList', coverBase: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/', genres: G, tags: T, items };
}

// ---------- TVmaze ----------
async function loadSeries() {
  const all = [];
  for (let page = 0; page < 1000; page++) {
    let r;
    for (let t = 0; t < 6; t++) { r = await fetch(`https://api.tvmaze.com/shows?page=${page}`); if (r.status !== 429) break; await sleep(10000); }
    if (r.status === 404) break;
    if (!r.ok) { console.log('TVmaze', r.status); break; }
    const a = await r.json(); if (!a.length) break;
    for (const s of a) if (s.weight >= 80 && s.rating?.average && s.image?.medium) all.push(s);
    if (page % 25 === 0) console.log(`Serien: Seite ${page}, ${all.length} Kandidaten`);
    await sleep(550);
  }
  return all;
}
function packSeries(list) {
  const G = [], gi = n => { let i = G.indexOf(n); if (i < 0) { i = G.length; G.push(n); } return i; };
  // japanische Zeichentrickserien sind schon bei den Animes
  const items = list.filter(s => !(s.type === 'Animation' && s.language === 'Japanese') && !['Talk Show', 'News', 'Sports', 'Game Show', 'Award Show', 'Panel Show'].includes(s.type))
    .sort((a, b) => b.weight - a.weight || b.rating.average - a.rating.average).slice(0, SERIES_MAX)
    .map(s => ({
      i: s.id, t: s.name, y: Number((s.premiered || '').slice(0, 4)) || undefined, ye: s.ended ? Number(s.ended.slice(0, 4)) : undefined,
      st: s.status === 'Running' ? 1 : s.status === 'In Development' || s.status === 'To Be Determined' ? 2 : undefined,
      s: Math.round(s.rating.average * 10), p: s.weight, g: (s.genres || []).map(gi), ty: s.type, l: s.language,
      n: s.webChannel?.name || s.network?.name || undefined, du: s.averageRuntime || s.runtime || undefined,
      c: s.image.medium.replace('https://static.tvmaze.com/uploads/images/', ''), imdb: s.externals?.imdb || undefined,
    }));
  return { updated: Date.now(), src: 'TVmaze', coverBase: 'https://static.tvmaze.com/uploads/images/', genres: G, items };
}

const what = process.argv[2] || 'all';
if (what === 'all' || what === 'anime') {
  const raw = await loadAnime();
  if (raw.length > 500) { const d = packAnime(raw); await writeFile('data/anime.json', JSON.stringify(d)); console.log(`data/anime.json: ${d.items.length} Animes`); }
  else console.log('Zu wenige Animes geladen, alte Datei bleibt', raw.length);
}
if (what === 'all' || what === 'series') {
  const raw = await loadSeries();
  if (raw.length > 500) { const d = packSeries(raw); await writeFile('data/series.json', JSON.stringify(d)); console.log(`data/series.json: ${d.items.length} Serien`); }
  else console.log('Zu wenige Serien geladen, alte Datei bleibt', raw.length);
}
