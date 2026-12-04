// -------------------------------------
// Kompressor + Expander: Kennlinie und Prüfung der Bandwerte.
// Die Formel muss zu GlobalData::Compressor::gainDb() in der Firmware passen. Hier dient sie nur der Anzeige,
// gerechnet wird für den DSP auf dem ESP32. Wer eine Seite ändert, muss die andere auch ändern!
//
// HERLEITUNG (alles in dBFS, x = Pegel am Eingang des Bands, y = Pegel am Ausgang, Verstärkung = y - x)
//   Kompressor, über der Schwelle T mit Ratio R: R dB mehr am Eingang ergeben nur 1 dB mehr am Ausgang.
//     y = T + (x - T) / R      ->   Verstärkung = -(x - T) * (1 - 1/R)
//     Beispiel T -40, R 2: Eingang -20 liegt 20 dB darüber, am Ausgang nur noch 10 dB -> Verstärkung -10 dB
//   Expander, unter der Schwelle E mit 1:N: 1 dB weniger am Eingang ergibt N dB weniger am Ausgang.
//     y = E - N * (E - x)      ->   Verstärkung = -(E - x) * (N - 1), höchstens -COMP_EXP_MAX_ATT_DB
//     Beispiel E -60, N 2: Eingang -70 liegt 10 dB darunter -> Verstärkung -10 dB, Ausgang -80
//   Dazwischen ist die Verstärkung 0 dB. Die Kurve hebt nie an: Lauter machen PreGain und EQ.
// -------------------------------------

import { COMP_BANDS, COMP_EXP_MAX_ATT_DB, COMP_EXP_RATIO, COMP_LIMITS } from '../config.js';
import { parseNumber } from './numbers.js';

// Felder eines Bands in der Eingabetabelle (Reihenfolge = Zeilen)
export const BAND_FIELDS = [
    { key: 'expThreshold', label: 'Expander-Schwelle', unit: 'dBFS' },
    { key: 'threshold', label: 'Kompressor-Schwelle', unit: 'dBFS' },
    { key: 'ratio', label: 'Ratio', unit: ': 1' }
];

// Verstärkung in dB bei Eingangspegel x. band = { expThreshold, threshold, ratio }
export function gainDb(band, x, compOn, expOn) {
    let gain = 0;
    if (compOn && x > band.threshold) gain -= (x - band.threshold) * (1 - 1 / band.ratio);
    if (expOn && x < band.expThreshold) gain -= Math.min((band.expThreshold - x) * (COMP_EXP_RATIO - 1), COMP_EXP_MAX_ATT_DB);
    return gain;
}

// Kennlinie als Punkte { x, y } (Ausgang über Eingang) im Bereich range = { min, max }
export function curvePoints(band, range, compOn, expOn, stepDb = 1) {
    const points = [];
    for (let x = range.min; x <= range.max; x += stepDb) {
        points.push({ x, y: x + gainDb(band, x, compOn, expOn) });
    }
    return points;
}

// Texte der Eingabetabelle -> Bänder.
// texts[bandIndex][fieldKey] = Text. strict = Grenzen prüfen.
// Liefert { value: [band, ...] } oder { error }.
export function parseBands(texts, strict) {
    const bands = [];
    for (let b = 0; b < COMP_BANDS.length; b++) {
        const name = COMP_BANDS[b].name;
        const band = {};
        for (const field of BAND_FIELDS) {
            const value = parseNumber(texts[b][field.key]);
            if (value === null) return { error: `${name}: ${field.label} ist keine gültige Zahl` };
            band[field.key] = value;
        }
        if (strict) {
            if (band.threshold < COMP_LIMITS.thrMin || band.threshold > COMP_LIMITS.thrMax) {
                return { error: `${name}: Kompressor-Schwelle ${COMP_LIMITS.thrMin} bis ${COMP_LIMITS.thrMax} dBFS` };
            }
            if (band.expThreshold < COMP_LIMITS.expMin || band.expThreshold > band.threshold) {
                return { error: `${name}: Expander-Schwelle ${COMP_LIMITS.expMin} dBFS bis zur Kompressor-Schwelle` };
            }
            if (band.ratio < COMP_LIMITS.ratioMin || band.ratio > COMP_LIMITS.ratioMax) {
                return { error: `${name}: Ratio ${COMP_LIMITS.ratioMin} bis ${COMP_LIMITS.ratioMax}` };
            }
        }
        bands.push(band);
    }
    return { value: bands };
}
