// Service Worker der PWA (nur über HTTPS aktiv, z. B. GitHub Pages; der ESP32 liefert http).
// Strategie "Netz zuerst": online gibt es immer die neueste Version, offline die zuletzt geladene.
// Neue Dateien der Weboberfläche hier eintragen, damit sie offline verfügbar sind.

const CACHE = 'dsp-hoergeraet-v3'; // erhöhen, wenn sich die Dateiliste ändert
const FILES = [
    './',
    'index.html',
    'main.css',
    'transport.js',
    'app.js',
    'hoertest.js',
    'calibrate.js',
    'manifest.webmanifest',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    // alte Cache-Versionen entfernen
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

    event.respondWith(
        // cache: 'no-cache' -> beim Server nachfragen statt bis zu 10 min alte Dateien aus dem
        // Browser-Cache zu nehmen (GitHub Pages sendet max-age=600)
        // (Seitenaufrufe = mode 'navigate' dürfen nicht mit Optionen neu verpackt werden -> über die URL)
        (request.mode === 'navigate' ? fetch(request.url, { cache: 'no-cache' }) : fetch(request, { cache: 'no-cache' }))
            .then(response => {
                if (response.ok) {
                    const copy = response.clone();
                    caches.open(CACHE).then(cache => cache.put(request, copy));
                }
                return response;
            })
            .catch(() => caches.match(request, { ignoreSearch: true })
                .then(cached => cached || caches.match('index.html')))
    );
});
