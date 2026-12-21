// Allgemeine Schlagzeilen aus data/news.json (wird auf GitHub alle 30 Min. aktualisiert)
const LS = 'hub.news';
let feed = null;
try { feed = JSON.parse(localStorage.getItem(LS)); } catch { feed = null; }
const listeners = new Set();

export const newsFeed = () => feed;
export const onNews = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export const NEWS_LABELS = { top: 'Top-Themen', inland: 'Deutschland', ausland: 'Welt', wirtschaft: 'Wirtschaft', tech: 'Tech', sport: 'Sport' };

let last = 0;
export async function loadNews(force = false) {
  if (!force && feed && Date.now() - last < 15 * 60 * 1000) return feed;
  try {
    const r = await fetch(`data/news.json?t=${Math.floor(Date.now() / 300000)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('News nicht erreichbar');
    const f = await r.json();
    if (f && f.cats && Object.values(f.cats).some(a => a?.length)) {
      feed = f; last = Date.now();
      try { localStorage.setItem(LS, JSON.stringify(f)); } catch { /* */ }
      listeners.forEach(fn => fn(feed));
    }
  } catch (e) { console.warn('News', e); }
  return feed;
}

// Die wichtigsten Meldungen über alle Rubriken (für Briefing und Startseite)
export function topNews(n = 5) {
  if (!feed?.cats) return [];
  const seen = new Set(), out = [];
  const order = ['top', 'inland', 'ausland', 'wirtschaft', 'tech', 'sport'];
  for (let i = 0; out.length < n && i < 15; i++) {
    for (const k of order) {
      const x = feed.cats[k]?.[i];
      if (x && !seen.has(x.url) && out.length < n) { seen.add(x.url); out.push({ ...x, cat: k }); }
    }
    if (i === 0 && feed.cats.top?.length) { /* zuerst Top-Themen bevorzugen */ }
  }
  return out;
}

// Gelesene Meldungen merken (nur Links, max. 300)
const RK = 'hub.newsRead';
export const isRead = url => { try { return (JSON.parse(localStorage.getItem(RK)) || []).includes(url); } catch { return false; } };
export function markRead(url) {
  try { const a = (JSON.parse(localStorage.getItem(RK)) || []).filter(x => x !== url); a.push(url); localStorage.setItem(RK, JSON.stringify(a.slice(-300))); } catch { /* */ }
}
