// -------------------------------------
// Anzeige-Optionen und Hörtest-Daten im Browser (localStorage).
// DSP-Einstellungen speichert NUR der ESP32.
// Schlüssel sind vollständig angegeben, damit gespeicherte Werte älterer Versionen weiter gelten.
// -------------------------------------

export const PREF_KEYS = {
    collapsed: 'dsp.collapsed',                    // eingeklappte Karten: [id, ...]
    liveMeter: 'dsp.liveMeter',                    // Live-Messwerte an/aus
    rtaChannel: 'dsp.rtaChannel',                  // Diagnose: Kanal 'L' / 'R'
    rtaUnit: 'dsp.rtaView',                        // Diagnose: 'raw' / 'dbfs' / 'spl'
    testSignals: 'dsp.testSignals',                // Diagnose: Testsignale [{ type, freq, level }]
    micOffset: 'dsp.calMicOffset',                 // Mikrofon-Korrektur dieses Geräts (dB)
    fittingRoom: 'dsp.fittingRoom',                // Einmessen: { offset, bandOffsets, ambientSpl }
    fittingHearing: 'dsp.fittingHearing',          // Hörtest: { thresholds, repeatDiff, falseClicks }
    fittingNoise: 'dsp.fittingNoise',              // leiseste Lautstärke: { level, notHeard }
    fittingLoud: 'dsp.fittingLoud',                // Obergrenze: { bands: [{ level, atMax }] } oder { skipped: true }
    fittingHiss: 'dsp.fittingHiss',                // Grundrauschen: { bands: [dBFS] } oder { skipped: true }
    fittingLive: 'dsp.fittingLive',                // Live-Diagramm beim Ergebnis ein/aus
    fittingMode: 'dsp.fittingMode',                // Hörtest 'button' / 'slider'
    fittingStrength: 'dsp.fittingStrength',        // Anpassung 'weak' / 'medium' / 'strong'
    fittingBackup: 'dsp.fittingBackup'             // Einstellungen von vor dem Hörtest, zum Zurückholen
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
