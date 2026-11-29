// -------------------------------------
// Anzeige-Optionen und Hörtest-Daten im Browser (localStorage).
// DSP-Einstellungen speichert NUR der ESP32.
// Schlüssel sind vollständig angegeben, damit gespeicherte Werte älterer Versionen weiter gelten.
// -------------------------------------

export const PREF_KEYS = {
    liveMeter: 'dsp.liveMeter',                    // Live-Messwerte an/aus
    rtaChannel: 'dsp.rtaChannel',                  // Diagnose: Kanal 'L' / 'R'
    rtaRemoveGains: 'dsp.rtaRemoveGains',          // Diagnose: Pre/PostGain herausrechnen
    micOffset: 'dsp.calMicOffset',                 // Mikrofon-Korrektur dieses Geräts (dB)
    hearingThresholds: 'hearingTestThresholds',    // Hörschwelle pro Frequenz (dBFS oder null)
    hearingMaxBoost: 'dsp.hearingMaxBoost',        // maximaler Boost (dB)
    hearingNoiseThreshold: 'dsp.hearingNoiseThreshold' // Hörschwelle Rauschen (dBFS)
};

export const preferences = {
    get(key, fallback = null) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return fallback;
            try {
                return JSON.parse(raw);
            } catch (err) {
                return raw; // ältere Werte wurden teils als reiner Text gespeichert
            }
        } catch (err) {
            return fallback; // localStorage nicht verfügbar
        }
    },
    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
        } catch (err) { /* localStorage nicht verfügbar -> ohne Speichern weiter */ }
    }
};
