// Service Worker der PWA (nur über HTTPS aktiv, z. B. GitHub Pages; der ESP32 liefert http).
// Strategie "Netz zuerst": online gibt es immer die neueste Version, offline die zuletzt geladene.
// Neue Dateien der Weboberfläche hier eintragen, damit sie offline verfügbar sind.

const CACHE = 'dsp-hoergeraet-v16'; // erhöhen, wenn sich die Dateiliste ändert
const FILES = [
    './',
    'index.html',
    'main.css',
    'js/config.js',
    'js/logic/benefit.js',
    'js/logic/calibration.js',
    'js/logic/compressor.js',
    'js/logic/dsp-levels.js',
    'js/logic/eq-design.js',
    'js/logic/fitting.js',
    'js/logic/levels.js',
    'js/logic/numbers.js',
    'js/logic/rta.js',
    'js/logic/signals.js',
    'js/logic/slider-scale.js',
    'js/logic/validation.js',
    'js/main.js',
    'js/services/audio.js',
    'js/services/ble-protocol.js',
    'js/services/ble-transport.js',
    'js/services/dsp-api.js',
    'js/services/fitting-sender.js',
    'js/services/room-measurement.js',
    'js/services/signal-generator.js',
    'js/services/slider-test.js',
    'js/services/wait.js',
    'js/state/fitting-data.js',
    'js/state/preferences.js',
    'js/state/store.js',
    'js/ui/calibration-table.js',
    'js/ui/charts/boost-chart.js',
    'js/ui/charts/compressor-chart.js',
    'js/ui/charts/live-levels.js',
    'js/ui/charts/rta-chart.js',
    'js/ui/collapsible.js',
    'js/ui/compressor.js',
    'js/ui/connection.js',
    'js/ui/diag-bypass.js',
    'js/ui/diagnosis.js',
    'js/ui/dom.js',
    'js/ui/filters.js',
    'js/ui/fitting-dynamics.js',
    'js/ui/fitting-explanation.js',
    'js/ui/fitting-hearing.js',
    'js/ui/fitting-measure.js',
    'js/ui/fitting-noise.js',
    'js/ui/fitting-result.js',
    'js/ui/fitting.js',
    'js/ui/gains.js',
    'js/ui/limiter.js',
    'js/ui/meter.js',
    'js/ui/mute-and-system.js',
    'js/ui/navigation.js',
    'js/ui/signal-generator.js',
    'js/ui/slider-panel.js',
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
