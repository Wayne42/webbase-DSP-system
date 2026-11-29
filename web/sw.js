// Service Worker der PWA (nur über HTTPS aktiv, z. B. GitHub Pages; der ESP32 liefert http).
// Strategie "Netz zuerst": online gibt es immer die neueste Version, offline die zuletzt geladene.
// Neue Dateien der Weboberfläche hier eintragen, damit sie offline verfügbar sind.

const CACHE = 'dsp-hoergeraet-v2'; // erhöhen, wenn sich die Dateiliste ändert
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
        fetch(request)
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
