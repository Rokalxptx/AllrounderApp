// Holt allgemeine Schlagzeilen (Tagesschau, Sportschau, heise) und speichert sie in data/news.json
import { readFile, writeFile } from 'node:fs/promises';

const FEEDS = {
  top: ['Top-Themen', 'https://www.tagesschau.de/index~rss2.xml', 'tagesschau'],
  inland: ['Deutschland', 'https://www.tagesschau.de/inland/index~rss2.xml', 'tagesschau'],
  ausland: ['Welt', 'https://www.tagesschau.de/ausland/index~rss2.xml', 'tagesschau'],
  wirtschaft: ['Wirtschaft', 'https://www.tagesschau.de/wirtschaft/index~rss2.xml', 'tagesschau'],
  tech: ['Tech', 'https://www.heise.de/rss/heise-top-atom.xml', 'heise online'],
  sport: ['Sport', 'https://www.sportschau.de/index~rss2.xml', 'sportschau'],
  wissen: ['Wissen', 'https://www.tagesschau.de/wissen/index~rss2.xml', 'tagesschau'],
};
const PER_CAT = 20;

const decode = s => (s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const tag = (block, name) => { const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i')); return m ? m[1] : ''; };

export function parseFeed(xml, source) {
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map(m => m[0]);
  return blocks.map(b => {
    const title = decode(tag(b, 'title'));
    let url = decode(tag(b, 'link'));
    if (!url) url = (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
    const date = decode(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date'));
    const raw = b.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
    const image = (raw.match(/<enclosure[^>]*url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i) || raw.match(/<media:(?:content|thumbnail)[^>]*url="([^"]+)"/i) || raw.match(/<img[^>]*src="(https:[^"]+)"/i) || [])[1] || null;
    const t = Date.parse(date);
    const img = image ? image.replace(/&amp;/g, '&').replace(/([?&])width=\d+/, '$1width=640') : null;
    // kurzer Anreißer (erster Satz bzw. max. 220 Zeichen)
    let teaser = decode(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content'));
    if (teaser && teaser.toLowerCase().startsWith(title.toLowerCase().slice(0, 30))) teaser = '';
    if (teaser.length > 220) teaser = teaser.slice(0, 220).replace(/\s+\S*$/, '') + ' …';
    return { title, url: url.trim(), source, datetime: isNaN(t) ? null : t, image: img, ...(teaser ? { teaser } : {}) };
  }).filter(x => x.title && /^https:\/\//.test(x.url))
    // Sendungs-Videos (z. B. "tagesschau in 100 Sekunden") sind keine Schlagzeilen
    .filter(x => !/^(tagesschau|tagesthemen|nachtmagazin|wirtschaft vor acht|tagesschau in 100 sekunden|tagesschau24)\b/i.test(x.title) && !/\/video\/video-|tagesschau_in_100_sekunden/.test(x.url));
}

async function get(url) {
  const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Hub-App News)' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(to); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let old = { cats: {} };
  try { old = JSON.parse(await readFile('data/news.json', 'utf8')); } catch { /* erster Lauf */ }
  const out = { updated: Date.now(), labels: {}, cats: {} };
  const seen = new Set(), seenT = new Set();
  const normT = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 3).slice(0, 6).join(' ');
  for (const [k, [label, url, source]] of Object.entries(FEEDS)) {
    out.labels[k] = label;
    try {
      const items = parseFeed(await get(url), source)
        .filter(x => !seen.has(x.url) && !seenT.has(normT(x.title)))
        .sort((a, b) => (b.datetime || 0) - (a.datetime || 0)).slice(0, PER_CAT);
      items.forEach(x => { seen.add(x.url); seenT.add(normT(x.title)); });
      out.cats[k] = items.length ? items : (old.cats?.[k] || []);
      console.log(k, items.length);
    } catch (e) {
      console.warn(k, 'fehlgeschlagen:', e.message);
      out.cats[k] = old.cats?.[k] || [];
    }
  }
  await writeFile('data/news.json', JSON.stringify(out));
}
