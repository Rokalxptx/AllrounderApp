// Service Worker: App offline verfügbar machen. Externe Daten (Kurse, Wetter, Gmail) werden nicht gecacht.
const VERSION = 'hub-v2';
const ASSETS = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/icons.js', 'js/store.js', 'js/util.js', 'js/ui.js', 'js/seasons.js',
  'js/data/recipes.js',
  'js/services/stocks.js', 'js/services/weather.js', 'js/services/reminders.js', 'js/services/gmail.js', 'js/services/meals.js', 'js/services/shopping.js',
  'js/views/dashboard.js', 'js/views/calendar.js', 'js/views/todos.js', 'js/views/shopping.js', 'js/views/meals.js', 'js/views/stocks.js',
  'js/views/mail.js', 'js/views/notes.js', 'js/views/habits.js', 'js/views/settings.js', 'js/views/more.js', 'js/views/search.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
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
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0] ? list[0].focus() : self.clients.openWindow('./')));
});
