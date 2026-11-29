// -------------------------------------
// Kalibrierung dBFS <-> dB SPL: Berechnungen und Plausibilitätsprüfungen
//   dB SPL am Hörplatz = Ausgangspegel des DSP (dBFS, L+R) + Versatz
//   dB SPL am Mikrofon = Mikrofonpegel (dBFS) + Mikrofon-Korrektur
// -------------------------------------

import { CALIBRATION } from '../config.js';
import { formatDe } from './numbers.js';

// Versatz aus einer Messung. referenceSpl (optional): Wert eines Schallpegelmessers.
// Liefert { offset, spl, withReference }
export function computeOffset({ micDb, dspDb, micOffset, referenceSpl = null }) {
    if (referenceSpl !== null) return { offset: referenceSpl - dspDb, spl: referenceSpl, withReference: true };
    const spl = micDb + micOffset;
    return { offset: spl - dspDb, spl, withReference: false };
}

// Mikrofon-Korrektur aus einem Referenzwert: so, dass das Mikrofon genau den Referenzwert zeigt
export const micOffsetFromReference = (referenceSpl, micDb) => referenceSpl - micDb;

export const isPlausibleOffset = offset =>
    Number.isFinite(offset) && offset >= CALIBRATION.offsetMinDb && offset <= CALIBRATION.offsetMaxDb;

// Messung prüfen. Liefert { error } (Messung unbrauchbar) oder { warnings: [Text, ...] }
export function checkMeasurement({ micDb, dspDb, noiseDb, micPeak }) {
    if (dspDb === null) return { error: 'Keine Messwerte vom ESP32 erhalten.' };
    if (!Number.isFinite(micDb) || micDb < CALIBRATION.minMicLevelDb) {
        return { error: 'Das Mikrofon liefert kein Signal. Mikrofon-Erlaubnis prüfen, ggf. Seite neu laden.' };
    }
    if (dspDb < CALIBRATION.minDspLevelDb) {
        return { error: `Am DSP-Ausgang liegt kein Signal an (${formatDe(dspDb)} dBFS). Läuft das Rauschen? Mute aus?` };
    }
    const warnings = [];
    if (micPeak > 0.98) warnings.push('Mikrofon übersteuert – leiser stellen oder weiter weg.');
    if (noiseDb !== null && micDb - noiseDb < CALIBRATION.minDistanceDb) {
        warnings.push(`Nur ${formatDe(micDb - noiseDb)} dB über dem Umgebungsgeräusch – lauter abspielen oder ruhiger messen.`);
    }
    return { warnings };
}
