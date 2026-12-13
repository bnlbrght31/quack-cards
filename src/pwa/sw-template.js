// Service worker: keeps every file of the game on the device so it plays offline.
// Built by the `serviceWorker` plugin in vite.config.ts, which fills in the version and file list.
const VERSION = '__VERSION__';
const CACHE = `qk-${VERSION}`;
const FILES = __FILES__;

// Install: download the whole game into a fresh cache, then take over straight away.
// cache: 'reload' skips the browser's HTTP cache. GitHub Pages lets browsers keep a file for 10
// minutes, so without it a quick second deploy stored the previous index.html next to the new
// script; that page asked for a script that no longer exists and opened as a blank screen.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

// Activate: drop the caches of older versions.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('qk-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Fetch: answer from the cache first (instant, and works with no internet), else the network.
// ignoreVary: the page asks for its script with an Origin header (crossorigin) but install
// cached it without one; servers that send "Vary: Origin" would otherwise make that a miss.
const MATCH = { ignoreSearch: true, ignoreVary: true };
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Opening the game: the cached page. The browser checks for a newer sw.js on its own.
    event.respondWith(
      caches
        .match('./index.html', MATCH)
        .then((hit) => hit || caches.match('./', MATCH))
        .then((hit) => hit || fetch(request)),
    );
    return;
  }
  event.respondWith(caches.match(request, MATCH).then((hit) => hit || fetch(request)));
});
