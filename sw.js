// Service Worker: App offline verfügbar machen. Externe Daten (Kurse, Wetter, Gmail) werden nicht gecacht.
const VERSION = 'hub-v75';
const ASSETS = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/design.js', 'js/ptr.js', 'js/services/natural.js', 'js/services/capture.js', 'js/data/recipes.js', 'js/icons.js', 'js/seasons.js', 'js/services/briefing.js', 'js/services/gmail.js', 'js/services/holidays.js', 'js/services/ics.js', 'js/services/meals.js', 'js/services/reminders.js', 'js/services/shopping.js', 'js/services/stocks.js', 'js/services/depotscan.js', 'js/services/depotscore.js', 'js/services/sync.js', 'js/services/weather.js', 'js/store.js', 'js/ui.js', 'js/util.js', 'js/views/briefingCard.js', 'js/views/calendar.js', 'js/views/dashboard.js', 'js/views/focus.js', 'js/views/habits.js', 'js/views/mail.js', 'js/views/meals.js', 'js/views/more.js', 'js/views/fitness.js', 'js/views/news.js', 'js/views/newsui.js', 'js/services/fitness.js', 'js/services/news.js', 'js/services/money.js', 'js/services/study.js', 'js/views/study.js', 'js/services/birthdays.js', 'js/services/goals.js', 'js/services/pantry.js', 'js/views/money.js', 'js/views/birthdays.js', 'js/views/goals.js', 'js/views/pantry.js', 'js/views/review.js', 'js/views/cookmode.js', 'js/views/notes.js', 'js/views/search.js', 'js/views/settings.js', 'js/views/shopping.js', 'js/views/stocks.js', 'js/views/todos.js', 'js/views/media.js', 'js/services/media.js', 'js/views/flags.js', 'js/data/flags.js', 'js/views/quiz.js', 'js/data/quiz.js', 'js/services/quizlevel.js', 'js/views/games.js', 'js/views/tools.js', 'js/views/journal.js', 'js/data/capitals.js', 'js/data/words.js', 'js/data/allowed5.js',
  'data/markets.json', 'data/weather.json', 'data/universe.json', 'data/news.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'img/patterns/map.svg', 'img/patterns/topo.svg',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// Netzwerk zuerst (damit Updates sofort ankommen), sonst Cache
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Flaggen ändern sich nie: aus dem Cache, sonst einmal laden und merken (schnell und offline)
  if (url.pathname.includes('/flags/') || url.pathname.endsWith('/data/shapes.json')) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(res => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); } return res; })));
    return;
  }
  e.respondWith(
    // no-cache: immer beim Server nachfragen (ETag), damit Updates sofort ankommen
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      // ohne ?t=… speichern, sonst sammelt sich jede Version einzeln im Cache
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(url.search ? url.origin + url.pathname : e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0] ? list[0].focus() : self.clients.openWindow('./')));
});
