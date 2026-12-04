// -------------------------------------
// Einstieg der Weboberfläche: verbindet die Schichten
//
//   config.js     feste Werte (Grenzen, Frequenzen, UUIDs)
//   logic/        Berechnungen, reine Funktionen ohne DOM und ohne Bluetooth
//   services/     Bluetooth-Verbindung, Befehle an den ESP32, Ton/Mikrofon
//   state/        zentraler Zustand (store) und Anzeige-Optionen im Browser
//   ui/           Darstellung: je Karte eine Datei, liest den Zustand und ruft Befehle auf
//
// Datenfluss: ESP32 -> services -> store -> ui (zeichnet neu);  Klick in ui -> api -> ESP32
// -------------------------------------

import { TEST_BANDS } from './config.js';
import { normalizeCalibration } from './logic/calibration.js';
import { createBleTransport } from './services/ble-transport.js';
import { calibrateLevels } from './services/level-calibration.js';
import { createDspApi } from './services/dsp-api.js';
import { createStore } from './state/store.js';
import { PREF_KEYS, preferences } from './state/preferences.js';
import { meanPowerDb, dbToPower, sumLevelsDb } from './logic/levels.js';

import { initConnection } from './ui/connection.js';
import { initMeter } from './ui/meter.js';
import { initGains } from './ui/gains.js';
import { addLevels, normalizeRtaScale } from './logic/level-fit.js';
import { initFilters } from './ui/filters.js';
import { initLimiter } from './ui/limiter.js';
import { initMute, initSystem } from './ui/mute-and-system.js';
import { initCompressor } from './ui/compressor.js';
import { initDiagnosis } from './ui/diagnosis.js';
import { initSignalGenerator } from './ui/signal-generator.js';
import { initDiagBypass } from './ui/diag-bypass.js';
import { initCollapsible } from './ui/collapsible.js';
import { initNavigation } from './ui/navigation.js';
import { initFitting } from './ui/fitting.js';

const NO_BYPASS = { pre: false, eq: false, comp: false, exp: false, limiter: false };

const transport = createBleTransport();
const api = createDspApi(transport);

const store = createStore({
    connection: transport.getStatus(),
    settings: null,
    loading: false,
    loadError: null,
    calibration: normalizeCalibration(null),
    hearing: null,
    rtaScale: null,
    diagBypass: { ...NO_BYPASS },
    rtaFreqs: null,
    liveMeter: preferences.get(PREF_KEYS.liveMeter, false) === true,
    meter: null,
    muted: false,
    view: 'viewEq'
});

// -------------------------------------
// Aktionen, die mehrere Teile betreffen
// -------------------------------------
const withLevels = data => addLevels(data, store.get().rtaScale); // Rohwerte behalten, dBFS ergänzen
let meterWatchers = 0; // wie viele Schritte gerade Messwerte brauchen
const actions = {
    isConnected: () => transport.isReady(),
    connect: () => transport.connect(),

    // Alle Einstellungen vom ESP32 holen (der ESP32 ist die einzige Quelle)
    async loadSettings() {
        store.set({ loading: true, loadError: null });
        try {
            const settings = await api.getSettings();
            store.set({
                loading: false,
                settings,
                muted: settings.mute === 0, // 0 = stumm
                calibration: normalizeCalibration(settings.calibration),
                rtaScale: normalizeRtaScale(settings.rtaScale),
                hearing: Array.isArray(settings.hearing) && settings.hearing.length === TEST_BANDS.length ? settings.hearing : null,
                diagBypass: { ...NO_BYPASS, ...settings.diagBypass },
                rtaFreqs: settings.rtaFreqs || null
            });
        } catch (err) {
            console.error('Einstellungen konnten nicht geladen werden:', err);
            store.set({ loading: false, loadError: err.message });
        }
    },

    // Klang zurücksetzen und die Anzeige auf den neuen Stand bringen
    async resetAll() {
        const text = await api.reset();
        await actions.loadSettings();
        return text;
    },

    reloadSettingsIfConnected() {
        if (transport.isReady()) actions.loadSettings();
    },

    // Live-Messwerte an/aus (aus = ESP32 liest den DSP gar nicht, kein Störgeräusch)
    setLiveMeter(on) {
        preferences.set(PREF_KEYS.liveMeter, on);
        store.set({ liveMeter: on, meter: null });
        if (meterWatchers === 0) transport.setMeterEnabled(on);
    },

    // Messwerte vorübergehend abonnieren, unabhängig vom Schalter "Live-Messwerte". Liefert eine Stopp-Funktion.
    watchMeter(onLevels) {
        const handler = data => onLevels(withLevels(data));
        transport.onMeter(handler);
        meterWatchers++;
        transport.setMeterEnabled(true);
        let active = true;
        return () => {
            if (!active) return;
            active = false;
            transport.offMeter(handler);
            meterWatchers--;
            if (meterWatchers === 0) transport.setMeterEnabled(store.get().liveMeter);
        };
    },

    stopTestSignal: () => api.stopTestSignal().catch(() => {}), // Verbindung weg: der ESP32 schaltet selbst ab

    // Pegel-Abgleich der Diagnose (spielt leise Töne über den DSP); optionen wie in services/level-calibration.js
    async calibrateLevels(options = {}) {
        const fit = await calibrateLevels({ api, ...options });
        if (fit) store.set({ rtaScale: fit });
        return fit;
    },

    // Mittlerer Ausgangspegel L+R (dBFS) über seconds Sekunden, null ohne Messwerte.
    // Schaltet die Messwerte dafür vorübergehend ein.
    async measureOutputLevel(seconds) {
        const powers = [];
        const stop = actions.watchMeter(data => powers.push(dbToPower(sumLevelsDb(data.Left, data.Right))));
        await new Promise(resolve => setTimeout(resolve, seconds * 1000));
        stop();
        return powers.length ? meanPowerDb(powers) : null;
    }
};

// -------------------------------------
// Bluetooth -> Zustand
// -------------------------------------
transport.onStatus(connection => store.set({ connection }));
transport.onReady(actions.loadSettings); // auch nach jedem Wiederverbinden
transport.onMeter(data => { if (store.get().liveMeter) store.set({ meter: withLevels(data) }); });
transport.setMeterEnabled(store.get().liveMeter);

// -------------------------------------
// Darstellung starten
// -------------------------------------
const deps = { api, store, actions, transport };
initConnection(deps);
initMeter(deps);
initGains(deps);
const filters = initFilters(deps);
initLimiter(deps);
initMute(deps);
initSystem(deps);
initCompressor(deps);
initDiagnosis(deps);
initSignalGenerator();
initDiagBypass({ ...deps, filterChips: filters.chips });
initFitting(deps);
initCollapsible(); // nach initFilters (Filter-Karten)
initNavigation(deps); // nach initFilters (Sprung-Chips)

// -------------------------------------
// PWA: Service Worker (nur über https oder localhost)
// -------------------------------------
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('Service Worker nicht registriert:', err));
}
