// Service Worker: Die App startet sofort aus dem Speicher und läuft offline.
// VERSION, ASSETS und die Vorlade-Liste in index.html schreibt scripts/build-sw.mjs. Nach jeder Änderung an der App ausführen,
// sonst bekommen Geräte die neue Version nicht.
/* build:start */
const VERSION = 'hub-283987df11e8';
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'look.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/data/allowed5.js',
  'js/data/capitals.js',
  'js/data/exercises.js',
  'js/data/flags.js',
  'js/data/quiz.js',
  'js/data/recipes.js',
  'js/data/words.js',
  'js/design.js',
  'js/icons.js',
  'js/ptr.js',
  'js/seasons.js',
  'js/services/birthdays.js',
  'js/services/briefing.js',
  'js/services/capture.js',
  'js/services/depotscan.js',
  'js/services/depotscore.js',
  'js/services/fitness.js',
  'js/services/gmail.js',
  'js/services/goals.js',
  'js/services/holidays.js',
  'js/services/ics.js',
  'js/services/meals.js',
  'js/services/media.js',
  'js/services/money.js',
  'js/services/natural.js',
  'js/services/news.js',
  'js/services/pantry.js',
  'js/services/quizlevel.js',
  'js/services/reminders.js',
  'js/services/shopping.js',
  'js/services/stocks.js',
  'js/services/study.js',
  'js/services/sync.js',
  'js/services/weather.js',
  'js/sky.js',
  'js/store.js',
  'js/ui.js',
  'js/util.js',
  'js/views/birthdays.js',
  'js/views/briefingCard.js',
  'js/views/calendar.js',
  'js/views/cookmode.js',
  'js/views/dashboard.js',
  'js/views/exercises.js',
  'js/views/fitness.js',
  'js/views/flags.js',
  'js/views/focus.js',
  'js/views/games.js',
  'js/views/goals.js',
  'js/views/habits.js',
  'js/views/journal.js',
  'js/views/mail.js',
  'js/views/meals.js',
  'js/views/media.js',
  'js/views/money.js',
  'js/views/more.js',
  'js/views/news.js',
  'js/views/newsui.js',
  'js/views/notes.js',
  'js/views/pantry.js',
  'js/views/quiz.js',
  'js/views/review.js',
  'js/views/search.js',
  'js/views/settings.js',
  'js/views/shopping.js',
  'js/views/stocks.js',
  'js/views/study.js',
  'js/views/todos.js',
  'fonts/inter-latin-ext.woff2',
  'fonts/inter-latin.woff2',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'img/patterns/map.svg',
  'img/patterns/topo.svg',
  'img/worlds/birthdays.svg',
  'img/worlds/calendar.svg',
  'img/worlds/fitness.svg',
  'img/worlds/flags.svg',
  'img/worlds/focus.svg',
  'img/worlds/games.svg',
  'img/worlds/goals.svg',
  'img/worlds/habits.svg',
  'img/worlds/home.svg',
  'img/worlds/journal.svg',
  'img/worlds/mail.svg',
  'img/worlds/meals.svg',
  'img/worlds/media.svg',
  'img/worlds/money.svg',
  'img/worlds/more.svg',
  'img/worlds/news.svg',
  'img/worlds/notes.svg',
  'img/worlds/pantry.svg',
  'img/worlds/quiz.svg',
  'img/worlds/review.svg',
  'img/worlds/search.svg',
  'img/worlds/settings.svg',
  'img/worlds/shopping.svg',
  'img/worlds/stocks.svg',
  'img/worlds/study.svg',
  'img/worlds/todos.svg',
  'data/markets.json',
  'data/weather.json',
  'data/universe.json',
  'data/news.json',
];
/* build:end */
const STATIC = 'hub-static'; // ändert sich nie, bleibt über Versionen hinweg liegen (Flaggen, Umrisse, Texterkennung)
const isStatic = p => /\/(flags|vendor)\//.test(p) || p.endsWith('/data/shapes.json');
const ROOT = new URL('./', self.location).pathname;
const APP = new Set(ASSETS.filter(a => !a.startsWith('data/')).map(a => ROOT + (a === './' ? '' : a)));

self.addEventListener('install', e => {
  // reload: am Browser-Zwischenspeicher vorbei, sonst könnten alte und neue Dateien gemischt werden
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== STATIC).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const keep = (name, key, res) => { if (res.ok) { const c = res.clone(); caches.open(name).then(x => x.put(key, c)).catch(() => {}); } return res; };

async function cacheFirst(req, name) {
  const c = await caches.open(name);
  return (await c.match(req, { ignoreSearch: true })) || keep(name, req, await fetch(req));
}

// Kurse, News usw.: frisch vom Server. Bei schlechtem Netz nach 6 Sekunden der letzte bekannte Stand
async function networkFirst(req, url) {
  const key = url.origin + url.pathname; // ohne ?t=…, sonst sammelt sich jede Version einzeln im Speicher
  const net = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => keep(VERSION, key, res));
  net.catch(() => {});
  const old = () => caches.match(key, { ignoreSearch: true });
  try {
    const first = await Promise.race([net, new Promise(r => setTimeout(r, 6000))]);
    return first || (await old()) || await net;
  } catch (err) {
    const o = await old(); if (o) return o; throw err;
  }
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (isStatic(url.pathname)) e.respondWith(cacheFirst(e.request, STATIC));
  else if (APP.has(url.pathname)) e.respondWith(cacheFirst(e.request, VERSION));
  else e.respondWith(networkFirst(e.request, url));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0] ? list[0].focus() : self.clients.openWindow('./')));
});
