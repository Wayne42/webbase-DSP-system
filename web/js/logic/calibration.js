// -------------------------------------
// Einmessen: Berechnungen und Plausibilitätsprüfungen
//   dB SPL am Mikrofon = Mikrofonpegel (dBFS) + Mikrofon-Korrektur
//   dB SPL am Hörplatz = Ausgangspegel des DSP (dBFS, L+R) + Versatz
//   je Band:    dB SPL = Pegel des Rauschbands (dBFS) + Versatz des Bands
// -------------------------------------

import { CALIBRATION } from '../config.js';
import { clamp } from './numbers.js';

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
