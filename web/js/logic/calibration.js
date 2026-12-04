// -------------------------------------
// Einmessen: Berechnungen und Plausibilitätsprüfungen
//   dB SPL am Mikrofon = Mikrofonpegel (dBFS) + Mikrofon-Korrektur
//   dB SPL am Hörplatz = Ausgangspegel des DSP (dBFS, L+R) + Versatz
//   je Band:    dB SPL = Pegel des Rauschbands (dBFS) + Versatz des Bands
// -------------------------------------

import { CALIBRATION, TEST_BANDS } from '../config.js';
import { dbToPower } from './levels.js';
import { clamp } from './numbers.js';

// Messtabelle: { level, mic, micOffset, bandLevels, bandMics, bandRaws }
//   level / bandLevels: Ausgangspegel im DSP (gesamt L+R / je Band wie in der Diagnose) in dBFS
//   bandRaws:           dabei der Rohwert der Diagnose (Mittel L/R), nur zur Anzeige; fehlt bei älteren Messungen
//   mic / bandMics:     dabei am Mikrofon in dBFS; dB SPL = Mikrofon + micOffset

// Kalibrierung vom ESP32 ({ valid, offset, level, ... }) -> { valid, offset, table }
export function normalizeCalibration(raw) {
    if (!raw || !raw.valid) return { valid: false, offset: 0, table: null };
    const isBands = values => Array.isArray(values) && values.length === TEST_BANDS.length;
    const { level, mic, micOffset, bandLevels, bandMics, bandRaws } = raw;
    return {
        valid: true,
        offset: Number(raw.offset) || 0,
        table: isBands(bandLevels) && isBands(bandMics) ? { level, mic, micOffset, bandLevels, bandMics, bandRaws: isBands(bandRaws) ? bandRaws : [] } : null
    };
}

// Versatz je Band: dB SPL am Hörplatz = Pegel der Diagnose in dBFS + Versatz; null ohne Messtabelle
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
