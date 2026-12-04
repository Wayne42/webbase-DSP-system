// -------------------------------------
// Einmessen: Wie laut ist es am Hörplatz, wenn der DSP einen bestimmten Pegel ausgibt?
//
// WARUM REICHT EINE ADDITION? Zwischen DSP und Ohr liegen Wandler, Verstärker, Lautsprecher und Raum. Alle zusammen
// verstärken mit einem festen Faktor. Ein Faktor wird in dB zu einer Addition, hier "Versatz" genannt:
//     dB SPL = dBFS + Versatz
// Deshalb gilt der Versatz nur, solange Verstärker und Hörplatz gleich bleiben. Dreht man den Verstärker 5 dB lauter,
// wächst auch der Versatz um 5 dB.
//
// HERLEITUNG
//   Mikrofon:  dB SPL = Mikrofonpegel (dBFS) + Mikrofon-Korrektur    (Korrektur: config.js, micOffsetDefaultDb)
//   DSP:       dB SPL = Ausgangspegel (dBFS) + Versatz
//   Beide messen denselben Schall, also gleichsetzen und umstellen:
//     Versatz = Mikrofonpegel + Mikrofon-Korrektur - Ausgangspegel
//   Beispiel: Mikrofon -47,4 dBFS, Korrektur 112,4 -> 65 dB SPL; der DSP gab dabei -30 dBFS aus -> Versatz 95 dB
//
// VERSATZ GIBT ES DREIMAL (nicht verwechseln), weil Lautsprecher und Raum nicht jede Frequenz gleich laut wiedergeben:
//   calibration.offset      gesamt, bezogen auf den Ausgangspegel L+R       -> Anzeige dB SPL, Kompressor, Expander
//   room.bandOffsets        je Band, bezogen auf den EINGESTELLTEN Pegel    -> Hörtest und "Laut"
//                           des Testtons (services/room-measurement.js)
//   bandOffsets() unten     je Band, bezogen auf den GEMESSENEN Bandpegel   -> Diagnose "dB am Hörplatz"
//                           der Diagnose (Mittel aus L und R)
// Genauigkeit: Handy-Mikrofone streuen um mehrere dB. Das trifft aber alle Messungen gleich.
// -------------------------------------

import { CALIBRATION, TEST_BANDS } from '../config.js';
import { dbToPower } from './levels.js';
import { clamp } from './numbers.js';

// Messtabelle: { level, mic, micOffset, bandLevels, bandMics, bandRaws }
//   level / bandLevels: Ausgangspegel im DSP (gesamt L+R / je Band wie in der Diagnose) in dBFS
//   bandRaws:           dabei der Rohwert der Diagnose (Mittel L/R), nur zur Anzeige
//   mic / bandMics:     dabei am Mikrofon in dBFS; dB SPL = Mikrofon + micOffset

// Kalibrierung vom ESP32 ({ valid, offset, level, ... }) -> { valid, offset, table }
export function normalizeCalibration(raw) {
    if (!raw || !raw.valid) return { valid: false, offset: 0, table: null };
    const isBands = values => Array.isArray(values) && values.length === TEST_BANDS.length;
    const { level, mic, micOffset, bandLevels, bandMics, bandRaws } = raw;
    return {
        valid: true,
        offset: Number(raw.offset) || 0,
        // ohne bandRaws: von einer älteren Version mit falscher Umrechnung, bitte neu einmessen
        table: [bandLevels, bandMics, bandRaws].every(isBands) ? { level, mic, micOffset, bandLevels, bandMics, bandRaws } : null
    };
}

// Versatz je Band für die Diagnose = Mikrofon + Korrektur - Bandpegel (Herleitung oben); null ohne Messtabelle
export function bandOffsets(calibration) {
    const { table } = calibration;
    return table && table.bandLevels.map((level, i) => table.bandMics[i] + table.micOffset - level);
}

// Zeilen für die Anzeige: erst die Bänder, dann gesamt. Während der Messung fehlende Werte sind undefined.
export function calibrationRows({ level, mic, micOffset, bandLevels, bandMics, bandRaws = [] }, hearing = null) {
    const row = (freq, raw, dsp, microphone, threshold) => ({
        freq, raw, level: dsp, mic: microphone, spl: microphone + micOffset, offset: microphone + micOffset - dsp, threshold
    });
    return [
        ...TEST_BANDS.map(({ freq }, i) => row(freq, bandRaws[i], bandLevels[i], bandMics[i], hearing ? hearing[i] : undefined)),
        row(null, dbToPower(level), level, mic) // der Ausgangspegel liegt im DSP als Leistung vor (hier L + R)
    ];
}

// Pegel, mit dem das Rauschen am Hörplatz etwa targetSpl erreicht (aus der leisen Probe)
//   1 dB mehr im DSP = 1 dB mehr am Hörplatz, also: neuer Pegel = Probepegel + (Ziel - gemessen)
//   Beispiel: Probe mit -40 dBFS ergab 55 dB SPL, Ziel 65 -> -40 + 10 = -30 dBFS. Begrenzt, damit es nie zu laut wird.
export const measurementLevel = (probeDb, probeSpl, maxDb) =>
    Math.round(clamp(probeDb + CALIBRATION.targetSpl - probeSpl, CALIBRATION.probeLevelDb, maxDb));

// Liefert einen Fehlertext oder null
export function checkMeasurement({ micDb, dspDb, offset }) {
    if (!Number.isFinite(micDb) || micDb < CALIBRATION.minMicLevelDb) {
        return 'Das Mikrofon liefert kein Signal. Bitte die Mikrofon-Erlaubnis prüfen und die Seite neu laden.';
    }
    if (dspDb === null) return 'Der ESP32 hat keine Messwerte geschickt. Bitte noch einmal versuchen.';
    if (dspDb < CALIBRATION.minDspLevelDb) return 'Am DSP kommt kein Rauschen an. Passt die Firmware zum Programm im DSP?';
    if (!(offset >= CALIBRATION.offsetMinDb && offset <= CALIBRATION.offsetMaxDb)) {
        return 'Die Messung ist unplausibel. Bitte noch einmal versuchen.';
    }
    return null;
}
