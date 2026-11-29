// -------------------------------------
// Hörtest: Berechnungen ohne Darstellung und ohne Audio
// -------------------------------------

import { GAIN_LIMIT_DB, HEARING_TEST } from '../config.js';
import { clamp } from './numbers.js';

// Lautstärke der Rampe nach elapsedSec Sekunden (dBFS)
export function rampLevel(elapsedSec) {
    return clamp(HEARING_TEST.levelMinDb + elapsedSec * HEARING_TEST.rampDbPerSec,
        HEARING_TEST.levelMinDb, HEARING_TEST.levelMaxDb);
}

// Dauer der Rampe von leise bis laut in Sekunden
export const rampDuration = () => (HEARING_TEST.levelMaxDb - HEARING_TEST.levelMinDb) / HEARING_TEST.rampDbPerSec;

// Zufällige Pause vor jedem Ton (damit man nicht "mitzählt")
export const randomPauseMs = () => HEARING_TEST.pauseMinMs + Math.random() * (HEARING_TEST.pauseMaxMs - HEARING_TEST.pauseMinMs);

// Gain pro Frequenz: Differenz zur besten (leisesten) Hörschwelle, begrenzt auf maxBoost.
// thresholds: Hörschwelle pro Frequenz in dBFS oder null (nicht gemessen)
export function computeFilterGains(thresholds, maxBoostDb) {
    const measured = thresholds.filter(t => t !== null);
    const reference = measured.length ? Math.min(...measured) : 0;
    return thresholds.map(t => (t === null ? 0 : clamp(t - reference, 0, maxBoostDb)));
}

// Pre Gain aus der Hörschwelle des Rauschens: Die Schwelle soll nach dem Pre Gain bei
// noiseTargetDb liegen. Beispiel: gehört bei -40 dBFS, Ziel -60 dBFS -> +20 dB (in 0,5-dB-Schritten)
export function preGainFromThreshold(thresholdDb) {
    return clamp(Math.round((thresholdDb - HEARING_TEST.noiseTargetDb) * 2) / 2, -GAIN_LIMIT_DB, GAIN_LIMIT_DB);
}
